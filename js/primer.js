// Подготовка тяжёлых вещей без рывков. Первый показ новой модели видеокарта готовит долго: картинки, геометрия, шейдеры.
// Делим это на куски и выполняем понемногу перед обычными кадрами. Очередь одна на весь сайт.
import * as THREE from 'three';

// Ждём сборку шейдеров, но не дольше 8 с: при нехватке видеопамяти драйвер может не ответить никогда, а очередь из-за этого стоять не должна
export const settled = (jobs) => Promise.race([Promise.all(jobs), new Promise((ok) => setTimeout(ok, 8000))]);

export function createPrimer({ renderer, scene, camera }) {
  const PRIME = 1; // слой, в котором новая модель рисуется первый раз (см. prime)
  const BUDGET = 4; // мс на кадр
  const steps = []; // { list, ok, no }
  const cam = new THREE.PerspectiveCamera();
  cam.layers.set(PRIME);

  // fn — одна функция или список; обещание выполнится с результатом последней
  const step = (fn) => new Promise((ok, no) => steps.push({ list: [fn].flat(), ok, no }));
  // Каждый кадр: сколько успеем за budget мс, но не больше n кусков (на заставке и под шторкой можно щедрее)
  function work(budget = BUDGET, most = 5) {
    const t = performance.now();
    for (let n = 0; steps.length && n < most && performance.now() - t < budget; n++) {
      const s = steps[0];
      try {
        const r = s.list.shift()?.();
        if (s.list.length) continue;
        s.ok(r);
      } catch (e) { s.no(e); }
      steps.shift();
    }
  }

  // Картинки модели — по одной
  async function textures(group, signal) {
    const all = new Set();
    group.traverse((o) => {
      for (const m of [o.material].flat()) if (m) for (const v of Object.values(m)) if (v?.isTexture && !v.isRenderTargetTexture && v.image) all.add(v);
    });
    for (const x of all) await step(() => { signal?.throwIfAborted(); renderer.initTexture(x); });
  }

  // Геометрия и шейдеры: рисуем куски модели в угол холста 2×2 пикселя перед обычным кадром — он всё закрашивает, посетитель этого не видит.
  async function prime(group, signal) {
    scene.traverse((o) => o.isLight && o.layers.enable(PRIME));
    const meshes = [], y = group.position.y;
    group.traverse((o) => o.isMesh && meshes.push(o));
    meshes.forEach((o) => { o.visible = true; o.layers.set(PRIME + 1); o.userData.cull = o.frustumCulled; o.frustumCulled = false; });
    const auto = group.matrixAutoUpdate;
    group.position.y = -50; // пока не готова — под полом
    group.updateMatrix();
    group.updateMatrixWorld(true);
    scene.add(group);
    try {
      while (meshes.length) {
        await step(() => {
          signal?.throwIfAborted();
          const part = [];
          for (let n = 0; meshes.length && n < 60000;) { const o = meshes.pop(); part.push(o); n += (o.geometry.index?.count ?? o.geometry.attributes.position.count) / 3; }
          part.forEach((o) => o.layers.set(PRIME));
          renderer.setScissorTest(true);
          renderer.setScissor(0, 0, 2, 2);
          renderer.render(scene, cam);
          renderer.setScissorTest(false);
          part.forEach((o) => { o.layers.set(0); o.frustumCulled = o.userData.cull; o.visible = false; });
        });
      }
      group.traverse((o) => (o.visible = true));
    } finally {
      group.removeFromParent();
      group.position.y = y;
      group.updateMatrix();
      group.matrixAutoUpdate = auto;
    }
  }

  // Шейдеры: по одному материалу за шаг, потом ждём, пока видеодрайвер их соберёт
  async function compile(group, signal) {
    const one = new Map();
    group.traverse((o) => { if (o.isMesh && !one.has(o.material)) one.set(o.material, o); });
    const seen = new Set(), jobs = [];
    for (const [m, o] of one) {
      const key = [m.type, m.customProgramCacheKey(), m.side, m.transparent, m.vertexColors, ...['map', 'normalMap', 'roughnessMap', 'metalnessMap', 'aoMap', 'emissiveMap', 'alphaMap'].map((k) => m[k]?.channel ?? '-'), m.clearcoat > 0, m.sheen > 0, m.iridescence > 0, m.anisotropy > 0].join();
      const heavy = !seen.has(key); // такой же материал уже собран — дёшево, ждать следующего кадра незачем
      seen.add(key);
      const run = () => { signal?.throwIfAborted(); jobs.push(renderer.compileAsync(o, camera, scene)); };
      if (heavy) await step(run); else run();
    }
    await settled(jobs);
  }

  return { step, work, textures, prime, compile, get busy() { return steps.length > 0; } };
}
