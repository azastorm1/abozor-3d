// Два вида каждой машины. Вдалеке, в отражении пола и сразу после открытия сайта рисуется лёгкая копия (models/far.glb: три детали,
// около 26 тысяч граней, без картинок — цвета и блеск в вершинах; делает её tools/far-build.mjs). Полная модель загружается, когда
// посетитель подходит, и встаёт на место лёгкой. С открытой карточкой машина всегда полная.
// На компьютере с нормальной видеокартой полная модель — сразу «4K» (облегчённая, models/4k/mid), и стоят такими все машины зала.
import * as THREE from 'three';
import { loadFar, loadGLB, loadManifest, buildFarCar, buildModelCar } from './models.js';
import { setCarColor, setupTwoTone, tonePlanes } from './cars.js';
import { loadMid4k, loadMidIndex, setEnv4k, setPaint4k, setStrip4k } from './car4k.js';

// o: { renderer, scene, primer, reflection, mobile, lo, groundY(x, z), sky() — карта неба сейчас, level() — ступень плавности, free() — можно ли сейчас готовить модели, ready(car),
//      hd: { on, env() → карта отражений зала (обещание) } — ставить машины «4K» }
export function createLod({ renderer, scene, primer, reflection, mobile, lo, groundY, sky, level, free, ready, hd = null }) {
  const NEAR = mobile ? 6.5 : 12, LOAD = NEAR + (mobile ? 1.5 : 5);
  const cars = []; // { root, spec, id, sky, obj, far, near, failed }
  const at = new THREE.Vector3();
  let files = null, busy = false, own = null, forced = null, warmed = false;

  let mids; // какие машины есть в «4K»; пока список не пришёл — undefined
  if (hd) loadMidIndex().then((x) => (mids = x));
  const mid = (c) => !!hd?.on && !!mids?.has(c.id) && !c.plain;
  // Докуда видны «4K» (по ступеням плавности) и докуда — их мелкие детали: значки, строчки, кнопки салона издали меньше точки на экране.
  const rings = [27, 21, 15, 10, 7], close = [7, 6, 5, 4.5, 4];
  const BIG = new Set(['paint', 'paint2', 'gloss', 'glass', 'glassfront', 'glassrear', 'roofglass', 'headglass', 'tailglass', 'signalglass', 'lens', 'chrome', 'darkchrome', 'satin', 'alu', 'rim', 'rimlip', 'tyre', 'tread', 'whitewall', 'rotor', 'caliper', 'drl', 'lampW', 'lampred', 'lampR', 'lampO', 'lampblack', 'lampclear', 'tail', 'tail1', 'reflector', 'plate', 'honey', 'honeymetal', 'radmesh', 'mesh', 'mirror', 'rubber', 'plast', 'plastin', 'leather', 'fabric', 'headliner', 'quilt', 'under', 'emblem', 'exhaust']);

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

  // Машина «4K» для зала: двери (где они открываются) ведёт такой же переключатель, как у обычной модели
  const jobs = new Set(), known = new Set(); // что грузится сейчас; какие машины видеокарта уже видела
  const kindOf = (c) => `${c.id} ${!!c.sky} ${!!c.spec.twoTone}`;
  async function loadMid(c) {
    const kind = kindOf(c), first = !known.has(kind);
    jobs.add(c.id);
    c.loading = true;
    try {
      const env = c.sky ? sky() : await hd.env();
      const car = await loadMid4k(c.id, { L: c.spec.L, tone: c.spec.twoTone && tonePlanes(c.spec), envMap: env, renderer, color: colorOf(c), step: primer.step, big: BIG, share: c.sky ? 'street' : 'hall' });
      let open = 0, angle = 0;
      const motion = car.setDoors ? { get angle() { return angle; }, doors: 4, wheels: 0, drive() {}, display(dt, to) {
        if (open === to) return false;
        open += Math.sign(to - open) * Math.min(Math.abs(to - open), dt * 1.4);
        car.setDoors((angle = open * open * (3 - 2 * open) * 0.94));
        return true;
      } } : undefined;
      const near = { group: car.group, paints: [], lowers: [], motion, car, fine: true };
      if (c.sky) car.group.traverse((o) => { if (o.isMesh && o.name !== 'shadow') o.receiveShadow = true; });
      if (first) await primer.compile(car.group); // у второй такой же машины всё уже готово
      if (motion && first) await primer.step(() => reflection.withTwins(car.group, () => reflection.compile(car.group)));
      if (first) await primer.prime(car.group);
      known.add(kind);
      car.fine(true); // после подготовки видно всё сразу
      sleepy(car.group);
      await primer.step(() => {
        if (c.sky) { setEnv4k(car, sky(), 1); setStrip4k(car, 0.12); } else hd.fresh(car);
        car.group.traverse((o) => { if (o !== car.group) o.matrixAutoUpdate = false; });
        for (const old of [...c.root.children]) if (old !== c.far?.group && !old.userData.k4) { c.root.remove(old); old.traverse((n) => n.geometry?.dispose()); }
        car.group.userData.k4 = true;
        if (c.far) car.group.raycast = () => false; // нажатие ищем по лёгкой копии
        c.near = near;
        near.group.visible = !c.far;
        join(c, near);
        setPaint4k(car, colorOf(c));
        c.root.motion = motion;
        c.root.userData.normal = near.group;
        c.obj.ready = true;
        ready(c);
      });
    } catch (e) {
      c.plain = true; // не вышло — будет обычная модель
      console.warn('4K-машина не загрузилась:', c.id, e);
    }
    jobs.delete(c.id);
    c.loading = false;
  }

  async function load(c) {
    if (mid(c)) return loadMid(c);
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
    if (mobile || hd?.on || navigator.connection?.saveData) return;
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
    // Машины «4K» зала: новая карта отражений, её яркость, цвет одной машины
    env(texture, k = 1) { for (const c of cars) if (c.near?.car && !c.sky) setEnv4k(c.near.car, texture, 1.1 * k); },
    color(root) { const c = cars.find((x) => x.root === root); if (c?.near?.car) setPaint4k(c.near.car, colorOf(c)); },
    // Сколько машин уже «4K» и сколько их будет
    get hd() { const list = cars.filter(mid); return [list.filter((c) => c.near?.car).length, list.length]; },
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
        const near = c.near ? !!c.near.car : mid(c), R = near ? rings[level()] * (mobile ? 0.4 : 1) : NEAR * k;
        if (c.near) {
          const on = !c.root.userData.hi && (!c.far || must || d < R * (c.near.group.visible ? 1.12 : 1));
          c.near.group.visible = on;
          if (c.far) c.far.group.visible = !on && !c.root.userData.hi;
          if (on && c.near.car) {
            const fine = must || d < close[level()] * (mobile ? 0.6 : 1) * (c.near.fine ? 1.15 : 1);
            if (fine !== c.near.fine) { c.near.fine = fine; c.near.car.fine(fine); }
          }
        // машины зала готовим заранее все: к какой ни подойди — она уже «4K»
        } else if (!c.failed && !c.loading && !(near && jobs.has(c.id)) && files?.has(c.id) && seen(c.root)) {
          const s = must ? -1 : d;
          if (s < (near ? (c.sky || mobile ? R : Math.max(R, 60)) : LOAD * k * reach) && s < score) { best = c; score = s; }
        }
      }
      if (busy || !files || !free() || (hd?.on && mids === undefined)) return;
      if (jobs.size && (jobs.size >= 3 || (best && !mid(best)))) return;
      if (best) load(best);
      else if (!warmed) warmCache();
    },
    get pending() { return busy || jobs.size > 0; },
    get cars() { return cars; },
  };
}

// Спрятанная машина не пересчитывает положение своих деталей: их несколько тысяч на весь зал
function sleepy(group) {
  let late = false;
  group.updateMatrixWorld = function (force) {
    if (!this.visible) { late ||= !!force; return; }
    THREE.Object3D.prototype.updateMatrixWorld.call(this, force || late);
    late = false;
  };
}

const seen = (o) => { for (; o; o = o.parent) if (!o.visible) return false; return true; };
