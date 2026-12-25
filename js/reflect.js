// Ускорение отражения в полу.
//
// Пол рисует сцену ещё раз — зеркально и в текстуру (без тон-маппинга, в линейных цветах). three.js хранит у каждого
// материала одну текущую программу и «состояние», с которым она собрана. Когда один и тот же материал рисуется
// то на экран, то в текстуру, для каждого объекта в каждом проходе программа перепроверяется заново
// (getProgram → getParameters). На 500+ объектах это была половина времени кадра.
//
// Решение: в проходе отражения каждому материалу подставляется «двойник» — копия, которая рисуется только в этом проходе
// и потому ничего не перепроверяет. Двойник живой: цвета общие (тот же объект Color, правки видны сразу), яркость, непрозрачность,
// карту окружения и прочее, что меняется на ходу, копируем каждый кадр; а если у материала изменился version
// (сменили текстуру, включили лак и т. п.) — копируем его целиком.
// Сцена при этом одна, ничего не «замораживается»: вращающийся подиум, двери, смена цвета и день/вечер отражаются сразу.
import * as THREE from 'three';

// Поля, которые меняются во время работы сайта (см. cars.js applyColor, showroom.setTime, daynight.swapEnvs).
const LIVE = ['opacity', 'emissiveIntensity', 'metalness', 'roughness', 'envMapIntensity', 'clearcoat', 'clearcoatRoughness', 'transmission'];
const SHARED_COLORS = ['color', 'emissive', 'specularColor', 'sheenColor', 'attenuationColor'];

export function createReflectionTwins(floor, scene) {
  const twins = new Map(); // исходный материал → двойник
  let meshes = [];
  let dirty = true;
  let lastScan = 0;
  let every = 1; // отражение считаем в каждом n-м кадре (на слабых устройствах — через кадр)
  let tick = 0;
  const saved = [];
  let stand = null; // машина «4K»: в отражении вместо неё (hi) рисуется обычная (lo) — в полу разницы не видно, а считать вдвое меньше

  let unseen = []; // группы, которых в полу не видно: двор и переулок закрыты стенами зала

  function twinOf(src) {
    let t = twins.get(src);
    if (!t) {
      t = src.clone();
      for (const k of SHARED_COLORS) if (src[k]?.isColor) t[k] = src[k];
      t.userData = { ...t.userData, srcVersion: src.version };
      twins.set(src, t);
    } else if (t.userData.srcVersion !== src.version) {
      // изменилось что-то, из-за чего материал пересобирается: копируем всё заново
      t.copy(src);
      for (const k of SHARED_COLORS) if (src[k]?.isColor) t[k] = src[k];
      t.userData.srcVersion = src.version;
      t.needsUpdate = true;
    }
    for (const k of LIVE) if (k in src) t[k] = src[k];
    t.envMap = src.envMap;
    t.clippingPlanes = src.clippingPlanes;
    t.clipIntersection = src.clipIntersection;
    t.visible = src.visible;
    return t;
  }

  function scan() {
    meshes = [];
    scene.traverse((o) => {
      if (o.isMesh && o !== floor && !o.userData.hi) meshes.push(o);
    });
    dirty = false;
    lastScan = performance.now();
  }

  const original = floor.onBeforeRender;
  floor.onBeforeRender = function (renderer, scn, camera) {
    if (every === 0) return; // отражение выключено (самая слабая ступень качества)
    if (every > 1 && tick++ % every !== 0) return; // в пропущенных кадрах пол показывает прошлое отражение
    const now = performance.now();
    if (dirty || now - lastScan > 2000) scan();
    saved.length = 0;
    for (const o of meshes) {
      const m = o.material;
      saved.push(m);
      if (!o.visible) continue;
      o.material = Array.isArray(m) ? m.map(twinOf) : twinOf(m);
    }
    // Мировые матрицы уже посчитаны основным проходом этого кадра — второй раз обходить всю сцену не нужно.
    const auto = scn.matrixWorldAutoUpdate;
    scn.matrixWorldAutoUpdate = false;
    if (stand) { stand.hi.visible = false; stand.lo.visible = true; }
    const hid = unseen.filter((o) => o.visible);
    for (const o of hid) o.visible = false;
    try {
      original.call(this, renderer, scn, camera);
    } finally {
      for (const o of hid) o.visible = true;
      if (stand) { stand.hi.visible = true; stand.lo.visible = false; }
      scn.matrixWorldAutoUpdate = auto;
      for (let i = 0; i < meshes.length; i++) meshes[i].material = saved[i];
    }
  };

  return {
    // Вызывать, когда в сцене добавились или заменились объекты (загрузилась модель и т. п.)
    invalidate() { dirty = true; },
    // Машина hi видна в зале, lo — только в отражении; без аргументов — всё как обычно.
    stand(hi, lo) { stand = hi ? { hi, lo } : null; dirty = true; },
    // Эти группы в отражение не попадают.
    skip(list) { unseen = list; },
    // Выполнить fn(), пока у мешей root вместо материалов стоят двойники (чтобы прогреть шейдеры прохода отражения).
    withTwins(root, fn) {
      const list = [];
      root.traverse((o) => o.isMesh && o !== floor && list.push(o));
      const prev = list.map((o) => o.material);
      list.forEach((o, i) => (o.material = Array.isArray(prev[i]) ? prev[i].map(twinOf) : twinOf(prev[i])));
      try { return fn(); } finally { list.forEach((o, i) => (o.material = prev[i])); }
    },
    get twinCount() { return twins.size; },
    get every() { return every; },
    set every(n) { every = Math.max(0, n | 0); },
  };
}
