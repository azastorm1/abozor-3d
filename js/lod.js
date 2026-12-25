// Два вида каждой машины. Вдалеке, в отражении пола и сразу после открытия сайта рисуется лёгкая копия (models/far.glb: три детали,
// около 26 тысяч граней, без картинок — цвета и блеск в вершинах; делает её tools/far-build.mjs). Полная модель загружается, когда
// посетитель подходит, и встаёт на место лёгкой. С открытой карточкой машина всегда полная.
import * as THREE from 'three';
import { loadFar, loadGLB, loadManifest, buildFarCar, buildModelCar } from './models.js';
import { setCarColor, setupTwoTone } from './cars.js';

// o: { renderer, scene, primer, reflection, mobile, lo, groundY(x, z), sky() — карта неба сейчас, level() — ступень плавности, free() — можно ли сейчас готовить модели, ready(car) }
export function createLod({ renderer, scene, primer, reflection, mobile, lo, groundY, sky, level, free, ready }) {
  const NEAR = mobile ? 6.5 : 12, LOAD = NEAR + (mobile ? 1.5 : 5);
  const cars = []; // { root, spec, id, sky, obj, far, near, failed }
  const at = new THREE.Vector3();
  let files = null, busy = false, own = null, forced = null, warmed = false;

  loadManifest().then((list) => (files = new Map(list.map((m) => [m.id, lo && m.lo ? m.lo : m.file]))));

  const colorOf = (c) => c.spec.colors[c.obj.colorIndex ?? 0];
  function lift(c, group) { // на ковре тень машины должна лежать поверх него
    const up = c.root.parent === scene ? groundY(c.root.position.x, c.root.position.z) : 0;
    if (up) group.traverse((o) => { if (o.name === 'shadow') { o.position.y += up; o.updateMatrix(); } });
  }
  function join(c, built) {
    const u = c.root.userData, parts = [c.far, c.near].filter(Boolean);
    u.paints = parts.flatMap((b) => b.paints);
    u.lowers = parts.flatMap((b) => b.lowers);
    u.paint = u.paints[0] || u.paint;
    u.spec = c.spec;
    lift(c, built.group);
    if (c.sky) built.group.traverse((o) => { if (o.isMesh && o.name !== 'shadow') o.receiveShadow = true; }); // на улице — солнце и тень зданий
    if (u.pick) built.group.traverse((o) => (o.userData.pick = u.pick));
    setCarColor(c.root, colorOf(c));
    if (c.spec.twoTone) setupTwoTone(c.root);
    c.root.add(built.group);
    built.group.updateMatrixWorld(true);
  }

  // Лёгкая копия — сразу, вместо простой машины из кода (если та успела встать)
  const build = (c, pack) => buildFarCar(pack, c.id, c.spec, { color: colorOf(c), envMap: c.sky ? sky() : null });
  function addFar(c, pack, built = null) {
    if (c.far || !pack?.has(c.id)) return;
    for (const old of [...c.root.children]) if (old !== c.near?.group) { c.root.remove(old); old.traverse((n) => n.geometry?.dispose()); }
    c.far = built ?? build(c, pack);
    join(c, c.far);
    if (c.near) c.near.group.raycast = () => false;
  }

  async function load(c) {
    busy = true;
    try {
      const src = await loadGLB(files.get(c.id));
      await primer.textures(src);
      c.near = await primer.step(() => buildModelCar(src, c.spec, { ...(c.sky && { envMap: sky() }), color: colorOf(c) }));
      const near = c.near;
      c.near = null;
      if (c.spec.twoTone) { c.root.userData.spec = c.spec; setupTwoTone(c.root, near); }
      await primer.compile(near.group);
      if (near.motion?.doors) await primer.step(() => reflection.withTwins(near.group, () => reflection.compile(near.group))); // с открытыми дверями в полу отражается она сама
      await primer.prime(near.group);
      await primer.step(() => {
        if (c.sky) near.group.traverse((o) => { if (o.material?.envMap) o.material.envMap = sky(); });
        if (!c.far) for (const old of [...c.root.children]) { c.root.remove(old); old.traverse((n) => n.geometry?.dispose()); }
        c.near = near;
        near.group.visible = !c.far;
        if (c.far) near.group.raycast = () => false; // нажатие ищем по лёгкой копии: у полной сотни тысяч граней
        join(c, near);
        c.root.motion = near.motion;
        c.root.userData.normal = near.group;
        c.obj.ready = true;
        ready(c);
      });
    } catch (e) {
      c.failed = true;
      console.warn('3D-модель не загрузилась:', c.id, e);
    }
    busy = false;
  }

  // Полные модели остальных машин заранее кладём в кэш браузера: когда посетитель подойдёт, ждать не придётся
  async function warmCache() {
    warmed = true;
    if (mobile || navigator.connection?.saveData) return;
    for (const id of new Set(cars.map((c) => c.id))) {
      if (cars.some((c) => c.id === id && c.near)) continue;
      while (busy || !free()) await new Promise((r) => setTimeout(r, 500));
      await fetch(files.get(id), { priority: 'low' }).then((r) => r.arrayBuffer()).catch(() => {});
    }
  }

  // Какие машины в проходе отражения заменить лёгкой копией. Открытые двери видны и в полу — там остаётся полная.
  const pairs = [];
  function swap() {
    pairs.length = 0;
    for (const c of cars) {
      const u = c.root.userData, hi = u.hi ?? null;
      if (!c.root.visible || own === c.root || (!hi && !c.near?.group.visible)) continue;
      const lo = c.near && c.root.motion?.angle ? c.near.group : c.far?.group ?? c.near?.group, now = hi || c.near.group;
      if (lo && lo !== now) pairs.push(now, lo);
    }
    return pairs;
  }

  return {
    add(obj, id) { cars.push({ obj, root: obj.root, spec: obj.spec, id, sky: !!obj.sky, far: null, near: null, failed: false }); },
    async start() {
      const pack = await loadFar(), shaded = new Set();
      for (const c of cars) { // файл опоздал: заменяем простые машины по одной, шейдеры собираем заранее, чтобы сайт не замирал
        if (c.far || !pack?.has(c.id)) continue;
        const built = await primer.step(() => build(c, pack)), kind = `${!!c.sky} ${!!c.spec.twoTone}`;
        if (!shaded.has(kind)) {
          shaded.add(kind);
          if (c.spec.twoTone) { c.root.userData.spec = c.spec; setupTwoTone(c.root, built); }
          if (c.sky) built.group.traverse((o) => { if (o.isMesh && o.name !== 'shadow') o.receiveShadow = true; });
          await primer.compile(built.group);
          await primer.step(() => reflection.withTwins(built.group, () => reflection.compile(built.group)));
        }
        await primer.step(() => addFar(c, pack, built));
      }
      reflection.invalidate();
    },
    // Поставить лёгкие копии немедленно, если файл уже пришёл (на заставке)
    place(pack) { for (const c of cars) addFar(c, pack); },
    pairs: swap,
    // Эту машину отражать как есть (осмотр вплотную); null — как обычно
    own(root) { own = root; },
    // Подождать, пока все машины рядом с eye станут полными (не дольше ms)
    async settle(eye, ms) {
      const end = performance.now() + ms;
      const waits = () => cars.some((c) => !c.near && !c.failed && files?.has(c.id) && seen(c.root) && c.root.getWorldPosition(at).distanceTo(eye) < NEAR);
      while (waits() && performance.now() < end) await new Promise((r) => setTimeout(r, 60));
    },
    // eye — откуда смотрим, open — корень машины с открытой карточкой, reach — во сколько раз дальше обычного начинать загрузку
    update(eye, open, reach = 1) {
      const k = level() >= 2 ? 0.7 : 1;
      let best = null, score = Infinity;
      for (const c of cars) {
        c.root.getWorldPosition(at);
        const d = Math.hypot(at.x - eye.x, at.y - eye.y, at.z - eye.z), must = c.root === open || !!c.root.motion?.angle;
        if (c.near) {
          const on = !c.root.userData.hi && (!c.far || must || d < NEAR * k * (c.near.group.visible ? 1.12 : 1));
          c.near.group.visible = on;
          if (c.far) c.far.group.visible = !on && !c.root.userData.hi;
        } else if (!c.failed && files?.has(c.id) && seen(c.root)) {
          const s = must ? -1 : d;
          if (s < LOAD * k * reach && s < score) { best = c; score = s; }
        }
      }
      if (busy || !files || !free()) return;
      if (best) load(best);
      else if (!warmed) warmCache();
    },
    get pending() { return busy; },
    get cars() { return cars; },
  };
}

const seen = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
