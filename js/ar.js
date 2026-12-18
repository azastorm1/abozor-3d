// AR: «поставить машину у себя во дворе». Подключается только при нажатии кнопки.
//   Android (Chrome с ARCore): WebXR immersive-ar. Камера телефона ищет пол, нажатие ставит машину в натуральную величину,
//     один палец поворачивает. Для этого отдельный лёгкий рендерер: зал и зеркальный пол в нём не рисуются.
//   iPhone и iPad: Quick Look. Из той же собранной машины делается файл USDZ, который открывается ссылкой rel="ar".
// Кнопка показывается только там, где AR работает. WebXR требует https (или localhost): по адресу из локальной сети
// http://192.168… браузер его отключает. На настоящих телефонах это не проверялось — см. README.
import * as THREE from 'three';
import { USDZExporter } from 'three/addons/exporters/USDZExporter.js';
import { buildSkyEnv } from './showroom.js';

// Что умеет устройство, определяет main.js (там же решается, показывать ли кнопку), чтобы не грузить этот файл зря.

// ---------- iPhone: USDZ для Quick Look ----------

// build() возвращает Group с машиной (нос по +x, колёса на y=0, метры). Для Quick Look нос нужно повернуть к +z.
export async function prepareUSDZ(build) {
  const car = await build();
  // Пятно-тень под машиной в USDZ не нужно: Quick Look рисует свою тень.
  car.traverse((o) => { if (o.name === 'shadow') o.visible = false; });
  const holder = new THREE.Group();
  holder.add(car);
  holder.rotation.y = -Math.PI / 2;
  holder.updateMatrixWorld(true);
  const data = await new USDZExporter().parseAsync(holder, { maxTextureSize: 1024, quickLookCompatible: true });
  const blob = new Blob([data], { type: 'model/vnd.usdz+zip' });
  return { url: URL.createObjectURL(blob), bytes: blob.size };
}

// Ссылка rel="ar" с картинкой внутри — именно такую Safari открывает в Quick Look.
export function quickLookLink(url, label) {
  const a = document.createElement('a');
  a.rel = 'ar';
  a.href = `${url}#allowsContentScaling=0`;
  a.className = 'chip';
  const img = document.createElement('img');
  img.alt = '';
  img.width = img.height = 1;
  img.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px';
  a.append(img, label);
  return a;
}

// ---------- Android: WebXR ----------

// Сцена AR: машина, свет, кольцо-прицел на найденной поверхности.
export async function buildArScene(renderer, build) {
  const scene = new THREE.Scene();
  scene.environment = buildSkyEnv(renderer);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a86, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2.5, 6, 3.5);
  scene.add(sun);
  const holder = new THREE.Group();
  holder.visible = false;
  holder.add(await build());
  scene.add(holder);
  const reticle = new THREE.Mesh(
    new THREE.RingGeometry(0.16, 0.2, 40).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.9 }),
  );
  reticle.matrixAutoUpdate = false;
  reticle.visible = false;
  scene.add(reticle);
  return { scene, holder, reticle };
}

// opts: { build, overlay, onStart, onEnd }. Бросает исключение, если сессию начать не удалось.
// onStart вызывается, когда браузер дал сессию; onEnd — когда она закончилась (в том числе при ошибке после старта).
export async function startWebXR({ build, overlay, onStart, onEnd }) {
  // Сначала сессия: браузер разрешает её только сразу после нажатия.
  const session = await navigator.xr.requestSession('immersive-ar', {
    requiredFeatures: ['hit-test'],
    optionalFeatures: ['dom-overlay'],
    domOverlay: { root: overlay },
  });
  overlay.hidden = false;
  onStart?.();
  const canvas = document.createElement('canvas');
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.appendChild(canvas);
  const gl = canvas.getContext('webgl2', { alpha: true, antialias: true, xrCompatible: true });
  const renderer = new THREE.WebGLRenderer({ canvas, context: gl, alpha: true, antialias: true });
  renderer.xr.enabled = true;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.xr.setReferenceSpaceType('local');

  let hitSource = null;
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    renderer.setAnimationLoop(null);
    hitSource?.cancel?.();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
    overlay.hidden = true;
    overlay.classList.remove('placed');
    onEnd?.();
  };
  // Уборку делаем после того, как three.js закончит собственную (его обработчик 'end' стоит позже нашего).
  session.addEventListener('end', () => setTimeout(finish, 0));

  try {
    const { scene, holder, reticle } = await buildArScene(renderer, build);
    const camera = new THREE.PerspectiveCamera();
    await renderer.xr.setSession(session);
    const viewer = await session.requestReferenceSpace('viewer');
    hitSource = await session.requestHitTestSource({ space: viewer });

    let placed = false;
    const camPos = new THREE.Vector3();
    const place = () => {
      if (placed || !reticle.visible) return;
      placed = true;
      holder.position.setFromMatrixPosition(reticle.matrix);
      // Машина смотрит носом на человека.
      camPos.setFromMatrixPosition(camera.matrixWorld);
      holder.rotation.y = Math.atan2(-(camPos.z - holder.position.z), camPos.x - holder.position.x);
      holder.visible = true;
      reticle.visible = false;
      overlay.classList.add('placed');
    };
    const ctrl = renderer.xr.getController(0);
    ctrl.addEventListener('select', place);
    scene.add(ctrl);

    // Кнопки поверх камеры не должны ставить машину; перетаскивание поворачивает её.
    overlay.addEventListener('beforexrselect', (e) => { if (e.target.closest('button')) e.preventDefault(); });
    let lastX = null;
    const onDown = (e) => { if (!e.target.closest('button')) lastX = e.clientX; };
    const onMove = (e) => {
      if (lastX == null || !placed) return;
      holder.rotation.y += (e.clientX - lastX) * 0.012;
      lastX = e.clientX;
    };
    const onUp = () => { lastX = null; };
    overlay.addEventListener('pointerdown', onDown);
    overlay.addEventListener('pointermove', onMove);
    overlay.addEventListener('pointerup', onUp);
    overlay.addEventListener('pointercancel', onUp);
    session.addEventListener('end', () => {
      overlay.removeEventListener('pointerdown', onDown);
      overlay.removeEventListener('pointermove', onMove);
      overlay.removeEventListener('pointerup', onUp);
      overlay.removeEventListener('pointercancel', onUp);
      overlay.classList.remove('placed');
    });

    renderer.compile(scene, new THREE.PerspectiveCamera());
    renderer.setAnimationLoop((time, frame) => {
      if (frame && !placed) {
        const hits = frame.getHitTestResults(hitSource);
        if (hits.length) {
          reticle.visible = true;
          reticle.matrix.fromArray(hits[0].getPose(renderer.xr.getReferenceSpace()).transform.matrix);
        } else reticle.visible = false;
      }
      renderer.render(scene, camera);
    });
    return {
      again() { placed = false; holder.visible = false; overlay.classList.remove('placed'); },
      exit() { session.end(); },
    };
  } catch (e) {
    try { await session.end(); } catch {}
    finish();
    throw e;
  }
}
