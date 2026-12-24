// AR: «поставить машину у себя во дворе». Подключается только на телефонах. Три способа, от лучшего к запасному:
//   iPhone и iPad в Safari — Quick Look. Файлы USDZ собраны заранее (tools/ar-build.mjs) и лежат в models/ar/:
//     телефону ничего не надо собирать самому. Другой цвет кузова — это замена нескольких чисел в скачанном файле.
//     Размер меняется щипком (это делает сам Quick Look).
//   Android с ARCore (Chrome) — WebXR: камера ищет пол, нажатие ставит машину; размер — щипком или кнопками.
//   Остальные телефоны (без ARCore, встроенный браузер мессенджера) — режим камеры: машина рисуется поверх
//     изображения с камеры. Это не настоящая AR (пол не ищется), зато работает везде, где есть камера.
// WebXR и камера требуют https (или localhost). На настоящих телефонах всё это не проверялось — см. README.
import * as THREE from 'three';
import { buildSkyEnv } from './showroom.js';

// Пределы размера: от игрушки на столе до чуть больше настоящей.
const MIN_SCALE = 0.05;
const MAX_SCALE = 2;
const STEP = 1.25; // во сколько раз меняют кнопки «−» и «+»

// ---------- iPhone: готовые USDZ ----------

let index = null;
// models/ar/ar.json: «модель:длина» → файл и места, где в нём записана краска.
export function loadArIndex() {
  index ??= fetch('models/ar/ar.json')
    .then((r) => (r.ok ? r.json() : {}))
    .catch(() => ({}));
  return index;
}

// Числа краски так, как они записаны в файле: цвет (линейный), металлик, шероховатость, лак.
// Параметры лака тут свои, не из зала: в файлах (tools/ar-build.mjs) записаны именно они, а настройка блеска в зале
// (cars.js paintMaterial) меняется отдельно. Если брать их из зала, «краска по умолчанию» перестаёт совпадать с файлом
// и на iPhone вместо готовой ссылки AR остаётся кнопка с перекраской на лету.
export function paintValues(color) {
  const c = new THREE.Color(color.hex);
  const metalness = color.metal ? 0.75 : color.matte ? 0.2 : 0.3;
  const roughness = color.matte ? 0.55 : color.metal ? 0.3 : 0.32;
  return [c.r, c.g, c.b, metalness, roughness, color.matte ? 0 : 1].map((x) => Math.min(1, Math.max(0, x)).toFixed(6));
}

export const isDefaultPaint = (entry, color) => !entry.patch.length || paintValues(color).join() === entry.values.join();

function crc32(bytes) {
  let c = ~0;
  for (let i = 0; i < bytes.length; i++) {
    c ^= bytes[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

// Скачанный файл с другой краской: переписываем числа на месте и пересчитываем контрольную сумму этой части.
export async function paintedUSDZ(entry, color) {
  const res = await fetch(entry.file);
  if (!res.ok) throw new Error(`${entry.file}: ${res.status}`);
  const buf = new Uint8Array(await res.arrayBuffer());
  const values = paintValues(color);
  const text = new TextEncoder();
  for (const [offset, i] of entry.patch) buf.set(text.encode(values[i]), offset);
  const sum = crc32(buf.subarray(entry.data[0], entry.data[0] + entry.data[1]));
  const view = new DataView(buf.buffer);
  for (const offset of entry.crc) view.setUint32(offset, sum, true);
  return URL.createObjectURL(new Blob([buf], { type: 'model/vnd.usdz+zip' }));
}

// Ссылка rel="ar" с картинкой внутри — именно такую Safari открывает в Quick Look. Других элементов внутри не добавлять.
export function quickLookLink(url, label) {
  const a = document.createElement('a');
  a.rel = 'ar';
  a.href = url;
  a.className = 'chip';
  const img = document.createElement('img');
  img.alt = '';
  img.width = img.height = 1;
  img.style.cssText = 'position:absolute;opacity:0;width:1px;height:1px';
  a.append(img, label);
  return a;
}

// ---------- Общее для WebXR и режима камеры ----------

// Свет и отражения для машины поверх настоящей картинки.
function lit(renderer) {
  const scene = new THREE.Scene();
  scene.environment = buildSkyEnv(renderer);
  scene.add(new THREE.HemisphereLight(0xffffff, 0x8a8a86, 1.1));
  const sun = new THREE.DirectionalLight(0xffffff, 1.6);
  sun.position.set(2.5, 6, 3.5);
  scene.add(sun);
  return scene;
}

// Размер машины: щипок и кнопки меняют одно и то же, проценты видны на средней кнопке.
function sizer(holder, overlay) {
  const label = overlay.querySelector('.ar-pct');
  // wanted копит щипок как есть, а на машину идёт значение с «прилипанием» к настоящему размеру: если округлять
  // само накопленное, мелкие шаги пальцев каждый раз сбрасывались бы обратно в 100%.
  let wanted = 1;
  const set = (s) => {
    wanted = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
    holder.scale.setScalar(Math.abs(wanted - 1) < 0.04 ? 1 : wanted);
    label.textContent = `${Math.round(holder.scale.x * 100)}%`;
  };
  set(1);
  return {
    by: (k) => set(wanted * k),
    zoom: (dir) => set(dir === 0 ? 1 : holder.scale.x * (dir > 0 ? STEP : 1 / STEP)),
  };
}

// Жесты пальцами поверх камеры. drag(x, y, прежний x, прежний y) — одним пальцем,
// pinch(во сколько раз, на какой угол) — двумя. Нажатия на кнопки не считаются.
function gestures(overlay, { drag, pinch }) {
  const points = new Map();
  const pair = () => {
    const [a, b] = [...points.values()];
    return { d: Math.hypot(b.x - a.x, b.y - a.y), a: Math.atan2(b.y - a.y, b.x - a.x) };
  };
  const down = (e) => {
    if (e.target.closest('button')) return;
    points.set(e.pointerId, { x: e.clientX, y: e.clientY });
  };
  const move = (e) => {
    const p = points.get(e.pointerId);
    if (!p) return;
    if (points.size === 1) {
      drag?.(e.clientX, e.clientY, p.x, p.y);
      p.x = e.clientX;
      p.y = e.clientY;
      return;
    }
    const before = pair();
    p.x = e.clientX;
    p.y = e.clientY;
    const after = pair();
    if (before.d > 8) pinch?.(after.d / before.d, Math.atan2(Math.sin(after.a - before.a), Math.cos(after.a - before.a)));
  };
  const up = (e) => points.delete(e.pointerId);
  const events = { pointerdown: down, pointermove: move, pointerup: up, pointercancel: up };
  for (const [k, f] of Object.entries(events)) overlay.addEventListener(k, f);
  return {
    get fingers() { return points.size; },
    stop() { for (const [k, f] of Object.entries(events)) overlay.removeEventListener(k, f); },
  };
}

function makeRenderer() {
  const canvas = document.createElement('canvas');
  const renderer = new THREE.WebGLRenderer({ canvas, alpha: true, antialias: true });
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  return renderer;
}

// ---------- Android: WebXR ----------

// Сцена AR: машина, свет, кольцо-прицел на найденной поверхности.
export async function buildArScene(renderer, build) {
  const scene = lit(renderer);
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
  const renderer = makeRenderer();
  const canvas = renderer.domElement;
  canvas.style.cssText = 'position:fixed;left:0;top:0;width:1px;height:1px;opacity:0;pointer-events:none';
  document.body.appendChild(canvas);
  await renderer.getContext().makeXRCompatible?.();
  renderer.xr.enabled = true;
  renderer.xr.setReferenceSpaceType('local');

  let hitSource = null;
  let touch = null;
  let ended = false;
  const finish = () => {
    if (ended) return;
    ended = true;
    renderer.setAnimationLoop(null);
    hitSource?.cancel?.();
    touch?.stop();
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
    const size = sizer(holder, overlay);
    const camPos = new THREE.Vector3();
    const place = () => {
      if (placed || !reticle.visible || touch.fingers > 1) return;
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

    // Кнопки поверх камеры и щипок не должны ставить машину.
    overlay.addEventListener('beforexrselect', (e) => { if (e.target.closest('button') || touch.fingers > 1) e.preventDefault(); });
    touch = gestures(overlay, {
      drag: (x, y, px) => { if (placed) holder.rotation.y += (x - px) * 0.012; },
      pinch: (k, turn) => { if (!placed) return; size.by(k); holder.rotation.y -= turn; },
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
      zoom: size.zoom,
      exit() { session.end(); },
    };
  } catch (e) {
    try { await session.end(); } catch {}
    finish();
    throw e;
  }
}

// ---------- Режим камеры: для телефонов, где нет ни Quick Look, ни WebXR ----------

// Поворот телефона (датчики) → поворот камеры three.js. Углы в радианах, screen — поворот экрана.
const Z = new THREE.Vector3(0, 0, 1);
const BACK = new THREE.Quaternion(-Math.SQRT1_2, 0, 0, Math.SQRT1_2); // камера смотрит из задней крышки
function fromSensor(q, alpha, beta, gamma, screen) {
  q.setFromEuler(new THREE.Euler(beta, alpha, -gamma, 'YXZ'));
  return q.multiply(BACK).multiply(new THREE.Quaternion().setFromAxisAngle(Z, -screen));
}

export async function startCamera({ build, overlay, onStart, onEnd }) {
  if (!navigator.mediaDevices?.getUserMedia) throw new Error('камера недоступна');
  // iPhone спрашивает разрешение на датчики только сразу после нажатия — поэтому до камеры.
  const motion = window.DeviceOrientationEvent?.requestPermission?.().catch(() => 'denied');
  const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' }, width: { ideal: 1920 } }, audio: false });
  const stopStream = () => stream.getTracks().forEach((t) => t.stop());

  let renderer = null, touch = null, ended = false, onOrient = null, resize = null;
  const video = document.createElement('video');
  video.className = 'ar-video';
  video.muted = true;
  video.playsInline = true;
  video.setAttribute('playsinline', '');
  video.srcObject = stream;
  const finish = () => {
    if (ended) return;
    ended = true;
    renderer?.setAnimationLoop(null);
    touch?.stop();
    if (onOrient) removeEventListener('deviceorientation', onOrient);
    if (resize) removeEventListener('resize', resize);
    stopStream();
    video.remove();
    renderer?.domElement.remove();
    renderer?.dispose();
    renderer?.forceContextLoss();
    overlay.hidden = true;
    overlay.classList.remove('placed', 'camera');
    onEnd?.();
  };

  try {
    overlay.prepend(video);
    overlay.classList.add('camera');
    overlay.hidden = false;
    onStart?.();
    await video.play().catch(() => {});

    renderer = makeRenderer();
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.domElement.className = 'ar-canvas';
    video.after(renderer.domElement);
    const scene = lit(renderer);
    const camera = new THREE.PerspectiveCamera(60, 1, 0.05, 200);
    camera.position.set(0, 1.5, 0);
    const holder = new THREE.Group();
    holder.add(await build());
    scene.add(holder);
    const size = sizer(holder, overlay);

    // Машина в нескольких метрах впереди, повёрнута вполоборота.
    const front = () => {
      const f = new THREE.Vector3(0, 0, -1).applyQuaternion(camera.quaternion);
      const yaw = Math.atan2(-f.x, -f.z);
      holder.position.set(-Math.sin(yaw) * 8, 0, -Math.cos(yaw) * 8);
      holder.rotation.y = yaw - 2.3;
      size.zoom(0);
    };

    let yaw0 = null; // направление, в которое телефон смотрел в начале, считаем «вперёд»
    camera.rotation.set(-0.12, 0, 0);
    front();
    if ((await motion) !== 'denied' && window.DeviceOrientationEvent) {
      const q = new THREE.Quaternion(), turn = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0);
      onOrient = (e) => {
        if (e.alpha == null || e.beta == null) return;
        const rad = THREE.MathUtils.degToRad;
        fromSensor(q, rad(e.alpha), rad(e.beta), rad(e.gamma), rad(screen.orientation?.angle ?? window.orientation ?? 0));
        if (yaw0 === null) {
          const f = new THREE.Vector3(0, 0, -1).applyQuaternion(q);
          yaw0 = Math.atan2(-f.x, -f.z);
        }
        camera.quaternion.copy(turn.setFromAxisAngle(up, -yaw0).multiply(q));
      };
      addEventListener('deviceorientation', onOrient);
    }

    resize = () => {
      const w = innerWidth, h = innerHeight;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.fov = h > w ? 66 : 46;
      camera.updateProjectionMatrix();
    };
    addEventListener('resize', resize);
    resize();

    // Палец ведёт машину по «полу»: куда на полу показывает палец, туда она и сдвигается.
    const ray = new THREE.Raycaster(), ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), 0), ndc = new THREE.Vector2();
    const onFloor = (x, y) => {
      ray.setFromCamera(ndc.set((x / innerWidth) * 2 - 1, -(y / innerHeight) * 2 + 1), camera);
      const hit = ray.ray.intersectPlane(ground, new THREE.Vector3());
      return hit && hit.distanceTo(camera.position) < 60 ? hit : null;
    };
    touch = gestures(overlay, {
      drag: (x, y, px, py) => {
        const a = onFloor(px, py), b = onFloor(x, y);
        if (a && b) holder.position.add(b.sub(a));
        else holder.rotation.y += (x - px) * 0.012; // палец выше горизонта — поворачиваем
        const d = Math.hypot(holder.position.x, holder.position.z);
        if (d > 40) holder.position.multiplyScalar(40 / d);
        overlay.classList.add('placed');
      },
      pinch: (k, turn) => {
        size.by(k);
        holder.rotation.y -= turn;
        overlay.classList.add('placed');
      },
    });

    renderer.setAnimationLoop(() => renderer.render(scene, camera));
    return {
      again() { front(); overlay.classList.remove('placed'); },
      zoom: size.zoom,
      exit: finish,
    };
  } catch (e) {
    finish();
    throw e;
  }
}
