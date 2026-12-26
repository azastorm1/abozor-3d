import * as THREE from 'three';
import { CARS, BASES, DECOR, TEASER, CONTACT, I18N, SOUND_CREDITS } from './data.js';
import { buildShowroom, buildInteriorEnv, buildSkyEnv, HALL, ZONES } from './showroom.js';
import { buildPortals } from './portals.js';
import { planExit } from './hall-exit.js';
import { ALLEY, DOORS, MAIN_DOOR, ROAD, ROOMS, SERVICE, VIP, WALK } from './layout.js';
import { createReflectionTwins } from './reflect.js';
import { buildCar, setCarColor, setupTwoTone, tonePlanes } from './cars.js';
import { WalkControls } from './controls.js';
import { createTravel } from './travel.js';
import { initMinimap } from './minimap.js';
import { initTour } from './tour.js';
import { createDayNight } from './daynight.js';
import { createSound } from './sound.js';
import { logoSVG } from './textures.js';
import { loadManifest, loadGLB, loadFar, buildModelCar } from './models.js';
import { createPrimer } from './primer.js';
import { createLod } from './lod.js';
import { createSunlight } from './sunlight.js';
import { createWeather, WEATHER } from './weather.js';
import { createHall4k, crashed4k, fit4k, fitMid, STAGE } from './hall4k.js';
import { createLook } from './look.js';
import { captureEnv, disposeCar4k, loadMid4k, loadMidIndex, setEnv4k, setStrip4k } from './car4k.js';
import { createLamps } from './lamps4k.js';
import { load4kIndex } from './car4k.js';
import { flare } from './flare.js';

const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => [...r.querySelectorAll(s)];
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const touch = matchMedia('(pointer: coarse)').matches;
const mobile = touch || Math.min(innerWidth, innerHeight) < 600;
document.body.classList.toggle('touch', touch);

const storage = { get(k) { try { return localStorage.getItem(k); } catch { return null; } }, set(k,v) { try { localStorage.setItem(k,v); } catch {} } };
let lang = storage.get('abozor-lang') === 'ru' ? 'ru' : 'uz';
const bi = (ru, uz) => lang === 'ru' ? ru : uz;
let pendingCar = -1;
let favorites = new Set();
try { const saved = JSON.parse(storage.get('abozor-favorites') || '[]'); if (Array.isArray(saved)) favorites = new Set(saved.filter(Number.isInteger)); } catch {}
let onlyFavorites = false;
const t = (k) => I18N[lang][k] ?? k;
// Поле данных может быть строкой или { uz, ru }.
const loc = (v) => (v && typeof v === 'object' ? v[lang] : v);

// ---------- Рендер ----------
const canvas = $('#scene');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, mobile ? 1.5 : 1.75));
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;
renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug'); // проверка каждого шейдера останавливает кадр; для отладки — ?debug

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x9fb8d0);
// Как в three.js, но материал, который удалили во время сборки (посетитель уже ушёл), просто пропускаем: иначе ожидание не кончится никогда.
renderer.compileAsync = (what, cam, target = null) => {
  const wait = renderer.compile(what, cam, target);
  return new Promise((ok) => {
    const check = () => {
      for (const m of wait) { const p = renderer.properties.get(m).currentProgram; if (!p || p.isReady()) wait.delete(m); }
      if (wait.size) setTimeout(check, 10); else ok(what);
    };
    check();
  });
};
const camera = new THREE.PerspectiveCamera(60, innerWidth / innerHeight, 0.05, 1200);
const INTRO_POS = new THREE.Vector3(0, 2.0, 19.5);
const FACADE = new THREE.Vector3(-1, 4.6, 0);
camera.position.copy(INTRO_POS);

let state = 'intro'; // intro | entering | walk | card | drive | look
let current = -1;
let target = -1;
const colliders = [];
const carObjs = [];
const hotspots = [];
let showroom, controls, travel, minimap, tour, dayNight, sound, reflection, weather;
let teaserRoot = null;
let hall4k = null; // машины «4K» (js/hall4k.js)
let fleet = false; // все машины зала — «4K» (js/lod.js)
let fleetUntil = 0;
// Где посетитель: зал автосалона, улица (вместе с переулком за восточным углом) или одно из помещений Toyota.
let space = 'hall';
let portals = null;
let warping = false;
let afterWarp = null;

// ---------- Столкновения ----------
function insideCollider(x, z, c, r) {
  if (c.type === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r + r;
  const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rot), si = Math.sin(c.rot);
  const lx = dx * co - dz * si, lz = dx * si + dz * co;
  return Math.abs(lx) < c.hx + r && Math.abs(lz) < c.hz + r;
}

// Не выпускать точку из области, составленной из прямоугольников: вышла из всех — ставим на ближайший край.
function keepInside(p, rects, m) {
  let best = null, bd = Infinity;
  for (const [x0, z0, x1, z1] of rects) {
    const x = clamp(p.x, x0 + m, x1 - m), z = clamp(p.z, z0 + m, z1 - m);
    const d = Math.hypot(x - p.x, z - p.z);
    if (d === 0) return;
    if (d < bd) { bd = d; best = [x, z]; }
  }
  [p.x, p.z] = best;
}

function collide(p) {
  const r = 0.35;
  const walk = WALK[space];
  if (walk) keepInside(p, walk, r + 0.1);
  else {
    const room = ROOMS[space];
    p.x = clamp(p.x, room.minX + r + 0.1, room.maxX - r - 0.1);
    p.z = clamp(p.z, room.minZ + r + 0.1, room.maxZ - r - 0.25);
  }
  for (const c of colliders) {
    if (c.type === 'circle') {
      const dx = p.x - c.x, dz = p.z - c.z, d = Math.hypot(dx, dz), m = c.r + r;
      if (d < m && d > 1e-4) {
        p.x = c.x + (dx / d) * m;
        p.z = c.z + (dz / d) * m;
      }
      continue;
    }
    const dx = p.x - c.x, dz = p.z - c.z, co = Math.cos(c.rot), si = Math.sin(c.rot);
    let lx = dx * co - dz * si, lz = dx * si + dz * co;
    const hx = c.hx + r, hz = c.hz + r;
    if (Math.abs(lx) < hx && Math.abs(lz) < hz) {
      if (hx - Math.abs(lx) < hz - Math.abs(lz)) lx = Math.sign(lx || 1) * hx;
      else lz = Math.sign(lz || 1) * hz;
      p.x = c.x + lx * co + lz * si;
      p.z = c.z - lx * si + lz * co;
    }
  }
}

function isFree(x, z, skip) {
  if (x < HALL.minX + 1 || x > HALL.maxX - 1 || z < HALL.minZ + 1 || z > HALL.maxZ - 1) return false;
  return !colliders.some((c) => c !== skip && insideCollider(x, z, c, 0.5));
}

// ---------- Сцена ----------
async function init() {
  // Лёгкие копии машин: зал сразу открывается с ними. На медленной связи не ждём: постоят простые машины из кода, копии встанут по одной (lod.start).
  const farPack = Promise.race([loadFar(), new Promise((ok) => setTimeout(ok, 1000, null))]);
  loadManifest().then((list) => (modelCredits = list));
  await Promise.race([
    Promise.all([document.fonts.load('700 100px Montserrat'), document.fonts.load('600 100px Montserrat')]),
    new Promise((r) => setTimeout(r, 2500)),
  ]).catch(() => {});

  const pack = await farPack;
  const buildStand = (spec, opts) => { // место машины: лёгкую копию ставит js/lod.js
    if (!pack) return buildCar(spec, opts);
    const root = new THREE.Group();
    root.userData = { spec, paints: [], lowers: [] };
    return root;
  };
  const pickOf = (root, pick) => { root.userData.pick = pick; root.traverse((o) => (o.userData.pick = pick)); };

  const interiorEnv = buildInteriorEnv(renderer);
  const skyEnv = buildSkyEnv(renderer);
  scene.environment = interiorEnv;

  const hemi = new THREE.HemisphereLight(0xf2f4f8, 0x3a3936, 0.75);
  scene.add(hemi);
  const sun = new THREE.DirectionalLight(0xfff2de, 1.2);
  scene.add(sun);

  showroom = buildShowroom(scene, renderer, { mobile, skyEnv });
  reflection = createReflectionTwins(showroom.floor, scene, renderer, camera);
  colliders.push(...showroom.colliders);
  // вечер: здание и город вокруг зала — в showroom, фонари и окна на улице Toyota — в portals
  const outside = { setTime: (k) => { showroom.setTime(k); portals?.setTime(k); }, prepareSky: () => showroom.prepareSky() };
  dayNight = createDayNight({ renderer, scene, hemi, sun, showroom: outside, interiorDay: interiorEnv, skyDay: skyEnv, onSkyEnv: (e) => { skyEnvMap = e; mirrorStreet(); } });

  CARS.forEach((spec, i) => {
    const root = buildStand(spec);
    root.rotation.y = spec.heading - Math.PI / 2;
    let collider = null;
    if (spec.podium) {
      root.position.set(0, 0.16, 0);
      showroom.podium.add(root);
      setupTwoTone(root);
    } else {
      root.position.set(spec.pos[0], 0, spec.pos[1]);
      scene.add(root);
      setupTwoTone(root);
      collider = { type: 'box', x: spec.pos[0], z: spec.pos[1], hx: spec.L / 2 + 0.05, hz: spec.W / 2 + 0.05, rot: root.rotation.y, h: spec.H };
      colliders.push(collider);
    }
    pickOf(root, { type: 'car', index: i });
    carObjs.push({ spec, root, collider, colorIndex: 0 });
    hotspots.push({ type: 'car', index: i, name: `${spec.brand} ${spec.model}`, height: spec.H + (spec.podium ? 0.16 : 0) + 0.45, root });
  });

  // Машина под чехлом — «скоро в салоне»
  const teaserSpec = { type: 'sedan', style: 'generic', L: 5.0, W: 1.95, H: 1.5, colors: [{ hex: '#dddddd' }] };
  const teaser = buildCar(teaserSpec, { covered: true });
  teaser.position.set(TEASER.pos[0], 0, TEASER.pos[1]);
  teaser.rotation.y = TEASER.heading - Math.PI / 2;
  scene.add(teaser);
  teaser.traverse((o) => (o.userData.pick = { type: 'teaser' }));
  colliders.push({ type: 'box', x: TEASER.pos[0], z: TEASER.pos[1], hx: 2.55, hz: 1.0, rot: teaser.rotation.y, h: 1.5 });
  hotspots.push({ type: 'teaser', name: '', height: 1.95, root: teaser });
  teaserRoot = teaser;

  // Остальные машины зала (как стоят на фото): такие же, как главные, — с меткой, карточкой, цветами и столкновением.
  // Они идут в списке после восьми главных; пока грузится модель, стоит простая машина из кода.
  for (const d of DECOR) {
    const base = BASES.find((c) => c.id === d.model);
    if (!base || (d.heavy && (mobile || lowQuality))) continue;
    const { L: bL, W: bW, H: bH } = base;
    const spec = {
      ...base, ...d.card,
      L: d.L ?? bL, W: d.W ?? bW, H: d.H ?? bH,
      pos: d.pos, heading: d.heading, decor: true,
      // клон на подиум не ставим; две краски — вторая копия кузова, поэтому только там, где они есть в палитре (Maybach)
      podium: false, twoTone: d.twoTone ? base.twoTone : 0,
    };
    const colorIndex = clamp(d.color ?? 0, 0, spec.colors.length - 1);
    const car = buildStand({ ...spec, colors: [spec.colors[colorIndex]] });
    car.position.set(d.pos[0], 0, d.pos[1]);
    car.rotation.y = d.heading - Math.PI / 2;
    scene.add(car);
    if (spec.twoTone) setupTwoTone(car);
    const collider = { type: 'box', x: d.pos[0], z: d.pos[1], hx: spec.L / 2 + 0.05, hz: spec.W / 2 + 0.05, rot: car.rotation.y, h: spec.H };
    colliders.push(collider);
    const index = carObjs.length;
    pickOf(car, { type: 'car', index });
    const obj = { spec, root: car, collider, colorIndex, decor: true, model: d.model, sky: false };
    carObjs.push(obj);
    decorObjs.push(obj);
    hotspots.push({ type: 'car', decor: true, index, name: `${spec.brand} ${spec.model}`, height: spec.H + 0.45, root: car });
  }

  // Стойка менеджера
  hotspots.push({ type: 'desk', name: 'Sales Manager', pos: showroom.deskPos.clone().setY(2.2) });

  // Машины на парковке у входа
  const parked = [
    [{ type: 'sedan', style: 'generic', L: 4.99, W: 1.93, H: 1.46, colors: [{ hex: '#efefec' }] }, 9.2, 7.2, 'bmw5', 0], // вдоль бордюра: путь от двери налево свободен
    [{ type: 'sedan', style: 'generic', L: 4.92, W: 1.84, H: 1.45, colors: [{ hex: '#121214' }] }, -7.6, 4.7, 'bmw5'],
    [{ type: 'pickup', style: 'ram', L: 5.92, W: 2.08, H: 1.97, colors: [{ hex: '#141416' }] }, -12.5, 13.6, 'ram'],
  ];
  for (const [spec, x, z, model, rot = Math.PI / 2] of parked) {
    const car = buildStand(spec, { envMap: skyEnv });
    car.position.set(x, 0, z);
    car.rotation.y = rot;
    scene.add(car);
    parkedObjs.push({ spec, root: car, model, sky: true });
    colliders.push({ type: 'box', x, z, hx: spec.L / 2 + 0.05, hz: spec.W / 2 + 0.05, rot: car.rotation.y, h: spec.H });
  }
  skyEnvMap = skyEnv;

  // Переулок и помещения Toyota за восточной стеной; машины там грузятся вместе с парковочными.
  portals = buildPortals(scene, { buildCar: buildStand, skyEnv, pavingMat: showroom.pavingMat, asphaltMat: showroom.asphaltMat, mobile });
  reflection.skip(portals.yard.parts);
  portals.show('street'); // на заставке камера стоит на улице; внутрь переключит enter()
  colliders.push(...portals.colliders);
  hotspots.push(...portals.hotspots);
  parkedObjs.push(...portals.cars);
  primer = createPrimer({ renderer, scene, camera });
  lod = createLod({
    renderer, scene, primer, reflection, mobile, lo: mobile || lowQuality, groundY: showroom.groundY,
    sky: () => skyEnvMap, level: () => governor.level,
    free: () => (state !== 'drive' || roaming >= 0) && state !== 'look' && !(hall4k?.loading >= 0), // подготовка модели в это время дала бы рывок
    hd: { get on() { return fleet && !!hall4k && !hall4k.off; }, env: () => hall4k.env4k(), fresh: (car) => hall4k.fresh(car) },
    ready(c) { if (state === 'card' && carObjs[current]?.root === c.root) doorControl(c.root); },
  });
  for (const o of carObjs) lod.add(o, o.model || o.spec.id);
  for (const p of parkedObjs) { // на улице — цвет свой, модель та же
    const base = BASES.find((c) => c.id === p.model);
    if (base) lod.add({ ...p, spec: { ...base, L: p.spec.L, W: p.spec.W, twoTone: 0, colors: p.spec.colors } }, p.model);
  }
  const sunlight = createSunlight({ renderer, scene, sun, street: portals.group('street'), skyEnv, floor: showroom.floor, mobile });
  if (pack) lod.place(pack);
  reflection.stand = lod.pairs;
  $('#btn-back').addEventListener('click', () => warp('hall'));

  controls = new WalkControls(camera, canvas, { collide, joystick: $('#joystick') });
  controls.onTap = onTap;
  controls.lookAt(FACADE);

  travel = createTravel({ controls, camera, colliders, insideCollider, fade: $('#fade') });
  minimap = initMinimap({
    root: $('#minimap'),
    getLang: () => lang,
    colliders: showroom.colliders,
    podium: showroom.podium,
    camera,
    controls,
    // idx — номер машины в carObjs (по нажатию откроется карточка); num — цифра на схеме, она только у восьми главных
    cars: [
      ...carObjs.map((o, i) => ({ root: o.root, L: o.spec.L, W: o.spec.W, idx: i, num: o.decor ? 0 : i + 1, kind: o.decor ? 'decor' : 'car', podium: !!o.spec.podium })),
      { root: teaserRoot, L: 5.0, W: 1.95, kind: 'teaser' },
    ],
    onCar: (i) => { closeMapIfSmall(); openCar(i); },
    onZone: (id) => goZone(id),
    onPoint: (x, z) => goPoint(x, z),
    onPortal: (id) => { closeMapIfSmall(); goPortal(id); },
  });

  tour = initTour({
    count: () => CARS.length,
    openCar: (i, done) => openCar(i, { done }),
    colorCount: (i) => carObjs[i].spec.colors.length,
    colorIndex: (i) => carObjs[i].colorIndex,
    setColor: (i, j) => setColorIndex(i, j),
    goHome,
    closeCard,
    cancelFlight: () => travel.cancel(),
    canAuto: () =>
      space === 'hall' && // не выдёргивать посетителя из Toyota Service и Toyota Salon
      (state === 'walk' || state === 'card') && controls.enabled && !document.hidden &&
      !$('#modal').classList.contains('show') && !$('#carlist').classList.contains('show'),
    closeOverlays: () => { closeModal(); closeDrawer(); },
    onChange(on) {
      document.body.classList.toggle('touring', on);
      $('#tool-tour').setAttribute('aria-pressed', String(on));
    },
  });
  $('#tool-tour').addEventListener('click', () => tour.toggle());
  $('#tour-cap').addEventListener('click', () => tour.stop());
  $('#tool-time').addEventListener('click', () => setNight(!dayNight.night));
  sound = createSound();
  weather = createWeather({ renderer, scene, camera, sun, mobile, sound });
  sound.onEngineEnd = syncEngine;
  $('#tool-sound').addEventListener('click', () => setSound(!sound.enabled));
  // Браузер пускает звук только после жеста посетителя: сохранённое «звук включён» применяем на первое нажатие.
  if (soundStored.get()) {
    const arm = (e) => {
      removeEventListener('pointerdown', arm, true);
      removeEventListener('keydown', arm, true);
      if (!e.target.closest?.('#tool-sound')) setSound(true, false);
    };
    addEventListener('pointerdown', arm, true);
    addEventListener('keydown', arm, true);
  }
  // AR: кнопка появляется, только если устройство его умеет и модуль загрузился.
  detectAR().then(async (kind) => {
    if (kind) {
      try {
        arLib = await arLoad();
        if (kind === 'quicklook') arFiles = await arLib.loadArIndex();
        arKind = kind;
      } catch (e) { console.warn('AR недоступен:', e); }
    }
    if (state === 'card') renderCard();
  });
  $('#ar-ui').addEventListener('click', (e) => {
    const b = e.target.closest('[data-ar]');
    if (!b || !arSession) return;
    const action = b.dataset.ar;
    if (action === 'again') arSession.again();
    else if (action === 'exit') arSession.exit();
    else arSession.zoom({ smaller: -1, full: 0, bigger: 1 }[action]);
  });
  // ?night — открыть сразу вечером (для скриншотов и показа)
  if (new URLSearchParams(location.search).has('night')) setNight(true, true);

  const query = new URLSearchParams(location.search);
  // Сильный компьютер: все машины зала в «4K», открытая — в полном качестве. Телефон и слабый компьютер: «4K» по одной, облегчённая.
  let lost = query.has('no4k') || (mobile && crashed4k) ? 2 : 0; // 1 — видеопамяти уже не хватило на полные, 2 — и на облегчённые
  try { lost = Math.max(lost, +sessionStorage.getItem('abozor-no4k') || 0); } catch {}
  const strong = !mobile && !lost && fit4k(renderer);
  fleet = strong;
  if (!lowQuality && lost < 2 && (strong || fitMid(renderer))) {
    hall4k = createHall4k({ light: !strong, mobile, weather, renderer, scene, camera, hall: showroom, reflection, primer, lod, dayNight, carObjs, teaser: teaserRoot, governor, changed: lookChip });
  }

  buildLabels();
  buildUI();
  applyLang();
  addEventListener('resize', onResize);
  onResize();

  // Шейдеры собираем под заставкой загрузки и ждём видеодрайвер (не дольше 6 с): иначе первые кадры зала и улицы стоят по полсекунды.
  // Два набора: для экрана и для прохода отражения в полу.
  const shaders = [renderer.compileAsync(scene, camera), reflection.withTwins(scene, () => reflection.compile(scene))];
  await Promise.race([Promise.all(shaders), new Promise((ok) => setTimeout(ok, 6000))]);
  renderer.render(scene, camera);
  $('#loader').classList.add('done');
  $('#intro').classList.add('show');
  renderer.setAnimationLoop(loop);
  sunlight.refresh(lod.cars);
  lod.start().then(() => { if (!pack) sunlight.refresh(lod.cars); mirrorStreet(); dayNight.prepare(primer.step); });

  // ?tour — для телевизора: сразу войти и крутить показ, не дожидаясь нажатия.
  if (new URLSearchParams(location.search).has('tour')) {
    enter();
    const wait = setInterval(() => {
      if (state === 'walk' && !controls.tween) {
        clearInterval(wait);
        tour.start();
      }
    }, 300);
  }
}

// Стекло фасада отражает улицу напротив: снимок с тротуара на шесть сторон, отдельно днём и вечером. Готовится по кускам.
const streetShots = [null, null];
let shootingStreet = false;
const glassProbes = []; // держим копии: пока они живы, шейдер не выбрасывается
async function mirrorStreet() {
  if (!primer || !dayNight) return;
  const night = dayNight.shown, glass = showroom.glassOut;
  if (streetShots[+night]) { glass.envMap = streetShots[+night]; return; }
  glass.envMap = skyEnvMap;
  if (shootingStreet) return;
  shootingStreet = true;
  while (dayNight.moving) await new Promise((ok) => setTimeout(ok, 200)); // посреди перехода не снимаем: каждый кусок перекрашивал бы небо
  try {
    const rt = await captureEnv(renderer, scene, new THREE.Vector3(1, 3.2, 7.5), {
      size: mobile ? 256 : 512, lamp: 1, sky: 1, day: 1, floor: showroom.floor, hide: () => [...carObjs.map((o) => o.root), teaserRoot],
      step: (fn) => primer.step(() => dayNight.peek(night, () => { const was = portals.group('street').visible; portals.group('street').visible = true; try { return weather.still(night, fn); } finally { portals.group('street').visible = was; } })),
    });
    // Резкая карта требует своего шейдера стекла: собираем его в фоне на копии материала, потом подставляем карту
    const probe = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), glass.clone());
    probe.material.envMap = rt.texture;
    await primer.step(() => renderer.compileAsync(probe, camera, scene));
    await primer.step(() => reflection.withTwins(probe, () => reflection.compile(probe)));
    glassProbes.push(probe);
    streetShots[+night] = rt.texture;
  } catch (e) { console.warn('Отражение улицы не снято:', e); }
  shootingStreet = false;
  if (dayNight.shown !== night) mirrorStreet(); // пока снимали, сменилось время суток
  else if (streetShots[+night]) glass.envMap = streetShots[+night];
}

// ---------- Настоящие 3D-модели ----------
// Подгружаются после открытия сайта и заменяют процедурные машины по мере загрузки.
let skyEnvMap = null;
let primer = null, lod = null; // подготовка моделей по кускам и выбор «лёгкая или полная» для каждой машины
const parkedObjs = [];
const decorObjs = [];
let modelCredits = [];
// Ещё и «?lo» в адресе — облегчённые модели и без тяжёлой массовки, как на телефоне.
const lowQuality = new URLSearchParams(location.search).has('lo');

function swapIn(root, built, extra = {}) {
  for (const old of [...root.children]) {
    root.remove(old);
    old.traverse((n) => n.geometry?.dispose());
  }
  root.add(built.group);
  root.motion=built.motion;
  Object.assign(root.userData, { paints: built.paints, lowers: built.lowers, paint: built.paints[0] || root.userData.paint }, extra);
}

// ---------- Метки над машинами ----------
function buildLabels() {
  const box = $('#labels');
  hotspots.forEach((h, i) => {
    const b = document.createElement('button');
    b.className = `hs hs-${h.type}${h.decor ? ' hs-decor' : ''}`;
    b.innerHTML = '<span class="dot"></span><span class="hs-name"></span><span class="hs-hint"></span>';
    b.addEventListener('click', () => activate(h));
    box.appendChild(b);
    h.el = b;
    h.world = new THREE.Vector3();
  });
}

function hotspotWorld(h) {
  if (h.pos) return h.world.copy(h.pos);
  h.root.getWorldPosition(h.world);
  h.world.y = h.height;
  return h.world;
}

const proj = new THREE.Vector3();
const fwd = new THREE.Vector3();
function updateLabels() {
  const walking = state === 'walk';
  camera.getWorldDirection(fwd);
  fwd.y = 0;
  fwd.normalize();
  let best = -1, bestScore = Infinity;
  const nearAlley = inAlley() || (camera.position.x > ALLEY.x0 - 1 && camera.position.z < 4);
  hotspots.forEach((h, i) => {
    h.here = (h.space || 'hall') === space;
    // метки видны сквозь стены: двери переулка показываем, когда до него дошли, а его общую метку — пока не дошли
    if (h.here && space === 'street' && h.door !== 'main') h.here = (h.door === 'alley') !== nearAlley;
    if (h.here && space === 'street' && camera.position.x > SERVICE.minX) h.here = !!h.inside; // внутри сервиса — только выход из него
    else if (h.inside) h.here = false;
    if (!h.here) return;
    const p = hotspotWorld(h);
    const dx = p.x - camera.position.x, dz = p.z - camera.position.z;
    const dist = Math.hypot(dx, dz);
    const ang = Math.acos(clamp((dx * fwd.x + dz * fwd.z) / (dist || 1), -1, 1));
    h.dist = dist;
    if (walking && dist < 9 && ang < 0.45) {
      const sc = dist * (0.6 + ang);
      if (sc < bestScore) { bestScore = sc; best = i; }
    }
  });
  target = best;
  const w = innerWidth, hgt = innerHeight;
  hotspots.forEach((h, i) => {
    const el = h.el;
    if (!h.here) { el.classList.remove('on', 'target'); return; }
    const maxD = h.maxD ?? (h.type === 'portal' ? 34 : h.type === 'car' && !h.decor ? 17 : 11);
    proj.copy(h.world).project(camera);
    const vis = walking && h.dist < maxD && proj.z < 1 && Math.abs(proj.x) < 1.1 && Math.abs(proj.y) < 1.1;
    el.classList.toggle('on', vis);
    el.classList.toggle('target', vis && i === target);
    if (!vis) return;
    const x = (proj.x * 0.5 + 0.5) * w, y = (-proj.y * 0.5 + 0.5) * hgt;
    el.style.transform = `translate(${x.toFixed(1)}px, ${y.toFixed(1)}px) translate(-50%, -100%)`;
    el.style.opacity = String(clamp(1.25 - h.dist / maxD, 0.35, 1));
  });
}

function activate(h) {
  if (state === 'intro' || state === 'entering') return;
  if (h.type === 'car') openCar(h.index);
  else if (h.type === 'desk') openContact();
  else if (h.type === 'teaser') toast(t('teaser'));
  else if (h.type === 'portal') goPortal(h.door);
}

// ---------- Клик по сцене ----------
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
function onTap(e) {
  if (state === 'intro' || state === 'entering' || state === 'drive' || state === 'look' || tour?.justStopped()) return;
  ndc.set((e.clientX / innerWidth) * 2 - 1, -(e.clientY / innerHeight) * 2 + 1);
  ray.setFromCamera(ndc, camera);
  ray.far = 30;
  // Только то, что в том месте, где стоит посетитель: стены луч не останавливают, а переулок теперь сразу за стеной зала.
  const objs = portals.picks.filter((o) => doorById(o.userData.pick.door).space === space);
  if (space === 'hall') objs.push(...carObjs.map((o) => o.root), teaserRoot);
  if (space === 'hall' || space === 'street') objs.push(showroom.doorPick);
  const hit = ray.intersectObjects(objs, true)[0];
  if (!hit) return;
  const pick = hit.object.userData.pick;
  if (!pick) return;
  if (pick.type === 'car') openCar(pick.index);
  else if (pick.type === 'teaser') toast(t('teaser'));
  else if (pick.type === 'portal') goPortal(pick.door);
}

// ---------- Карточка машины ----------
function viewpoint(i) {
  const o = carObjs[i], { L, W, H } = o.spec;
  const center = new THREE.Vector3();
  o.root.getWorldPosition(center);
  const q = new THREE.Quaternion();
  o.root.getWorldQuaternion(q);
  const fx = new THREE.Vector3(1, 0, 0).applyQuaternion(q);
  const sz = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
  const skip = o.collider || colliders.find((c) => c.kind === 'podium');
  // На узком экране горизонтальный угол обзора мал — отходим дальше, если позволяет зал.
  const scales = innerWidth < innerHeight ? [1.75, 1.4, 1] : innerWidth < 720 ? [1.3, 1] : [1];
  // Машину не должны загораживать соседние машины, колонны и мебель.
  const clear = (p) => {
    const d = Math.hypot(center.x - p.x, center.z - p.z), stop = d - Math.max(L, W) * 0.5;
    for (let t = 0.6; t < stop; t += 0.3) {
      const x = p.x + ((center.x - p.x) * t) / d, z = p.z + ((center.z - p.z) * t) / d;
      if (colliders.some((cl) => cl !== skip && insideCollider(x, z, cl, 0.05))) return false;
    }
    return true;
  };
  let c = null, first = null, fallback = null;
  // Поиск по кольцу вокруг машины: от «спереди-сбоку» к бокам, сначала на привычном расстоянии, потом ближе и дальше.
  // Лучше ракурс спереди-сбоку и подальше от стен, чем вплотную к стене или сзади.
  const ring = (maxDeg) => {
    let best = null;
    for (const k of scales) {
      for (const m of [1, 1.25, 1.55, 0.85, 0.7]) {
        for (const deg of [35, -35, 0, 60, -60, 90, -90, 125, -125, 180]) {
          if (Math.abs(deg) > maxDeg) continue;
          const th = (deg * Math.PI) / 180;
          const a = (L * 0.5 + 2.2) * k * m, b = (W * 0.5 + 2.5) * k * m;
          const lx = Math.cos(th) * a, lz = Math.sin(th) * b;
          const p = { x: center.x + fx.x * lx + sz.x * lz, z: center.z + fx.z * lx + sz.z * lz };
          if (!isFree(p.x, p.z, skip) || !clear(p)) continue;
          const wall = Math.min(p.x - HALL.minX, HALL.maxX - p.x, p.z - HALL.minZ, HALL.maxZ - p.z);
          const cost = Math.abs(deg) / 30 + Math.abs(m - 1) * 2 + Math.hypot(p.x, p.z + 12) * 0.01 + (k === scales[0] ? 0 : 0.3) + Math.max(0, 2.5 - wall) * 0.5;
          if (!best || cost < best.cost) best = { ...p, cost };
        }
      }
      if (best) break; // на самом широком масштабе нашлось — дальше не ищем
    }
    return best;
  };
  // Порядок: 1) пять обычных точек спереди-сбоку; 2) кольцо в пределах ±90° от носа; 3) обычные точки сзади; 4) кольцо целиком.
  for (const front of [true, false]) {
    for (const k of scales) {
      const a = (L * 0.5 + 2.2) * k, b = (W * 0.5 + 2.5) * k;
      const cands = [[a, b], [a, -b], [-a * 0.9, b], [-a * 0.9, -b], [a + 1, 0]].map(([lx, lz], n) => ({
        n,
        x: center.x + fx.x * lx + sz.x * lz,
        z: center.z + fx.z * lx + sz.z * lz,
      }));
      first = first || cands[0];
      const free = cands.filter((p) => (!front || (p.n !== 2 && p.n !== 3)) && isFree(p.x, p.z, skip));
      // Среди ракурсов спереди-сбоку — ближе к центру зала.
      free.sort((p, q2) => (q2.n < 2) - (p.n < 2) || Math.hypot(p.x, p.z + 12) - Math.hypot(q2.x, q2.z + 12));
      fallback = fallback || free[0];
      const ok = free.filter(clear);
      if (ok.length) { c = ok[0]; break; }
    }
    if (c) break;
    if (front) { c = ring(90); if (c) break; }
  }
  if (!c) c = ring(180);
  const ok = !!c; // false — свободного и ничем не загороженного места не нашлось, взято запасное
  c = c || fallback || first;
  return { pos: new THREE.Vector3(c.x, 1.55, c.z), target: center.clone().setY(H * 0.42 + center.y), ok };
}

function openCar(i, { done } = {}) {
  if (!Number.isInteger(i) || !carObjs[i]) return;
  if (state === 'intro' || state === 'entering') { pendingCar = i; closeDrawer(); if (state === 'intro') enter(); return; }
  if (state === 'drive') endDrive();
  if (state === 'look') endLook();
  if (space !== 'hall') return warp('hall', () => openCar(i, { done })); // машины с карточками — только в зале
  if (i !== current) sound?.stopEngine();
  current = i;
  state = 'card';
  closeDrawer();
  renderCard();
  $('#card').classList.add('show');
  minimap?.setCurrent(i);
  const vp = viewpoint(i);
  const dx = vp.target.x - vp.pos.x, dz = vp.target.z - vp.pos.z;
  const yaw = Math.atan2(-dx, -dz), pitch = Math.atan2(vp.target.y - vp.pos.y, Math.hypot(dx, dz));
  // Карточка закрывает левый низ (на телефоне — низ): сдвигаем машину вправо / вверх.
  const narrow = innerWidth < 720;
  // В режиме показа летим медленнее, как камера оператора.
  travel.travel(vp.pos, yaw + (narrow ? 0 : 0.16), pitch - (narrow ? 0.2 : 0.03), { dur: tour?.active ? 2.2 : 1.4, done });
}

function setColorIndex(i, j) {
  const o = carObjs[i];
  o.colorIndex = j;
  setCarColor(o.root, o.spec.colors[j]);
  hall4k?.setColor(i);
  lod.color(o.root);
  if (state === 'card' && current === i) renderCard();
  if (state === 'look' && current === i) { lookSwatches(); look?.redraw(); }
}

// Общий вид от входа вглубь зала.
function goHome(done) {
  if (space !== 'hall') return warp('hall', () => goHome(done));
  const zone = ZONES.find((q) => q.id === 'entry');
  const pos = new THREE.Vector3(zone.at[0], 1.65, zone.at[1]);
  const a = lookAngles(pos, zone.look);
  closeCard();
  travel.travel(pos, a.yaw, a.pitch, { dur: 2.2, done });
}

function closeCard() {
  if (state !== 'card') return;
  state = 'walk';
  sound?.stopEngine();
  $('#card').classList.remove('show');
  minimap?.setCurrent(-1);
}

// ---------- Ворота и двери: зал ↔ улица ↔ помещения Toyota ----------
const doorById = (id) => DOORS.find((d) => d.id === id);
// Где встать после прохода: в 2,6 м от двери d, спиной к ней.
function arrival(d) {
  const mid = (d.from + d.to) / 2, off = d.at + d.into * 2.6;
  const alongX = d.wall === 'x'; // стена поперёк x: отходим от неё по x
  return { x: alongX ? off : mid, z: alongX ? mid : off, yaw: Math.atan2(alongX ? -d.into : 0, alongX ? 0 : -d.into) };
}

// Сменить место: что рисовать, где кнопка возврата и схема, докуда видит камера.
function setSpace(to) {
  space = to;
  const far = ROOMS[to]?.far ?? 1200;
  if (camera.far !== far) {
    camera.far = far;
    camera.updateProjectionMatrix();
  }
  portals.show(to);
  document.body.classList.toggle('annex', to !== 'hall');
}

// Переулок, двор или задний проезд: всё, что за углами здания.
// eye — чьими глазами смотрим: посетителя или камеры поездки по двору (roaming — номер машины, на которой едем).
let eye = camera, roaming = -1;
let cleared = new Set(); // машины, убранные с дороги на время выезда из зала
const hideCar = (i) => hallHidden || cleared.has(i);
const onStreet = () => space === 'street' || roaming >= 0;
const inAlley = () => onStreet() && eye.position.z < 0 && (eye.position.x > ALLEY.x0 || eye.position.z < HALL.minZ || eye.position.x < HALL.minX);
// Поездка по двору начинается и кончается: показываем улицу, а сама машина на это время уезжает из зала.
function roam(i) {
  const was = roaming;
  roaming = i;
  portals.show(i >= 0 ? 'street' : space);
  if (i >= 0) { for (const j of cleared) carObjs[j].root.visible = false; return; }
  eye = camera;
  const back = [...cleared, was];
  cleared.clear();
  cullHall();
  thinFromStreet();
  for (const j of back) if (j >= 0) carObjs[j].root.visible = !hallHidden;
  reflection.invalidate();
}
function seeStreet(cam) {
  if (roaming < 0) return; // уже вышли, а загрузка ещё не знает
  eye = cam;
  cullHall();
  thinFromStreet();
  portals.yard.update(cam.position);
  carObjs[roaming].root.visible = false;
}

// Главная дверь: переступили порог — сменилось место. Без затемнения: улица и зал стоят рядом.
let greeted = false;
function crossMainDoor() {
  if (warping || state === 'intro' || state === 'entering' || state === 'drive') return;
  const { x, z } = camera.position;
  if (Math.abs(x - MAIN_DOOR.x) > MAIN_DOOR.half) return;
  if (space === 'hall' && z > MAIN_DOOR.z + 0.3) {
    setSpace('street');
    if (!greeted) { greeted = true; toast(t('streetHint')); }
  } else if (space === 'street' && z < MAIN_DOOR.z - 0.3 && z > -4) setSpace('hall');
}

// В переулке зал закрыт глухой стеной: машины и зеркальный пол не рисуем вовсе.
let hallHidden = false;
function cullHall() {
  const hide = inAlley() && (state !== 'drive' || roaming >= 0);
  if (hide === hallHidden) return;
  hallHidden = hide;
  carObjs.forEach((o, i) => { o.root.visible = !hideCar(i); });
  teaserRoot.visible = showroom.floor.visible = !hide;
}

// С улицы зал виден только сквозь стекло: отражение в его полу плавно гаснет к проезжей части и дальше не считается,
// а на телефоне через дорогу не рисуются и машины в глубине зала.
const FLOOR_REFLECTION = 0.36;
let reflEvery = 1, reflNear = 1, deepHidden = false;
function applyReflection() {
  if (!reflection || !showroom) return;
  const k = reflEvery ? reflNear : 0;
  reflection.every = k ? reflEvery : 0;
  showroom.floor.material.uniforms.reflMul.value = FLOOR_REFLECTION * k;
}
function thinFromStreet() {
  const z = onStreet() && (state !== 'drive' || roaming >= 0) ? eye.position.z : 0;
  const near = clamp((ROAD.z0 - z) / (ROAD.z0 - ROAD.parking), 0, 1);
  if (near !== reflNear) {
    if (!reflNear) reflection?.invalidate();
    reflNear = near;
    applyReflection();
  }
  const deep = mobile && !hallHidden && z > (deepHidden ? ROAD.z0 : ROAD.z0 + 2);
  if (deep === deepHidden || hallHidden) return;
  deepHidden = deep;
  carObjs.forEach((o, i) => { if (o.root.position.z < -12) o.root.visible = !deep && !cleared.has(i); });
}

// Выйти через главную дверь или войти в неё по метке или нажатию: сначала к порогу, потом сквозь проём.
function goMainDoor() {
  const out = space === 'hall';
  if (inAlley() || (space !== 'hall' && space !== 'street')) return warp('hall');
  const [a, b] = out ? [MAIN_DOOR.inside, MAIN_DOOR.outside] : [MAIN_DOOR.outside, MAIN_DOOR.inside];
  const yaw = out ? Math.PI : 0;
  closeCard();
  travel.travel(new THREE.Vector3(a[0], 1.65, a[1]), yaw, 0, {
    done: () => controls.flyTo(new THREE.Vector3(b[0], 1.65, b[1]), yaw, 0, 1.8),
  });
}

// К переулку: вдоль фасада до угла, потом внутрь, лицом к баннеру (слева стена Abozor, справа Toyota Salon и Toyota Service).
function goAlley() {
  const x = (ALLEY.x0 + ALLEY.gapX) / 2 - 0.4, z = -5;
  if (space !== 'street') return warp('street');
  const into = () => controls.flyTo(new THREE.Vector3(x, 1.65, z), 0, 0, 3);
  if (inAlley()) return into();
  closeCard();
  travel.travel(new THREE.Vector3(x, 1.65, 3), 0, 0, { done: into });
}

// Переход через затемнение: места стоят отдельно, лететь между ними камере некуда.
// via — дверь, через которую идём (появимся у парной); без неё (кнопка возврата, карточка) берётся дверь по умолчанию.
function warp(to, then, via) {
  if (warping) { afterWarp = () => warp(to, then, via); return; } // выполнится, когда закончится текущий переход
  if (to === space) return then?.();
  warping = true;
  travel.cancel();
  closeCard();
  closeDrawer();
  const fade = $('#fade');
  fade.classList.add('on');
  setTimeout(() => {
    // без двери: с главной улицы — к главному входу, из сервиса — к воротам зала, из остальных мест — к его двери;
    // вне зала — первая дверь этого места
    const front = !via && to === 'hall' && space === 'street' && !inAlley();
    const exit = via ? doorById(via.pair) : to === 'hall' ? doorById('hall-door') : DOORS.find((d) => d.space === to);
    const a = front ? { x: MAIN_DOOR.inside[0], z: MAIN_DOOR.inside[1], yaw: 0 } : arrival(exit);
    camera.position.set(a.x, 1.65, a.z);
    controls.yaw = a.yaw;
    controls.pitch = 0;
    controls.vel.x = controls.vel.z = 0;
    controls.apply();
    setSpace(to); // в помещениях Toyota дальняя граница близко: зал и город вокруг него не рисуются вовсе
    fade.classList.remove('on');
    warping = false;
    then?.();
    const next = afterWarp;
    afterWarp = null;
    next?.();
  }, 260);
}

// Настоящий проём (ворота сервиса): подойти, дождаться, пока полотно поднимется, и войти — или выйти, если уже внутри
function goInside(d) {
  const z = (d.from + d.to) / 2, inside = camera.position.x > SERVICE.minX, yaw = inside ? Math.PI / 2 : -Math.PI / 2;
  const a = d.at + (inside ? 3 : -3), b = d.at + (inside ? -3.6 : 5.5);
  closeCard();
  travel.travel(new THREE.Vector3(a, 1.65, z), yaw, 0, { done: () => setTimeout(() => { if (state === 'walk') controls.flyTo(new THREE.Vector3(b, 1.65, z), yaw, 0, 2.6); }, 900) });
}

// Пройти через дверь по метке, нажатию на неё или значку на схеме (в зале — сначала подлететь к ней).
function goPortal(id) {
  if ((id === 'main' || id === 'alley') && (state === 'walk' || state === 'card')) return id === 'main' ? goMainDoor() : goAlley();
  const d = doorById(id);
  if (!d || (state !== 'walk' && state !== 'card')) return;
  if (d.space !== space) return warp(d.space, () => goPortal(id));
  if (d.real) return goInside(d);
  const to = doorById(d.pair).space;
  if (space !== 'hall') return warp(to, null, d);
  const a = arrival(d);
  const pos = new THREE.Vector3(a.x, 1.65, a.z);
  closeCard();
  travel.travel(pos, a.yaw + Math.PI, 0, {
    // даём воротам доехать; если посетитель за это время ушёл, не переносим
    done: () => setTimeout(() => { if (camera.position.distanceTo(pos) < 1.2 && state === 'walk') warp(to, null, d); }, 550),
  });
}

// Пешком: упёрся в открытую дверь, идя в неё, — прошёл.
function walkThrough() {
  if (warping || state !== 'walk' || controls.tween || !controls.moving) return;
  const { x, z } = camera.position;
  for (const d of DOORS) {
    if (d.space !== space || d.real) continue;
    const alongX = d.wall === 'x';
    const along = alongX ? z : x;
    const dist = ((alongX ? x : z) - d.at) * d.into; // сколько до стены
    if (dist < -0.5) continue; // по другую сторону стены (Toyota Salon с главной улицы)
    const speed = (alongX ? controls.vel.x : controls.vel.z) * d.into; // меньше нуля — идём в стену
    if (along > d.from + 0.1 && along < d.to - 0.1 && dist < 0.8 && speed < -0.3) return warp(doorById(d.pair).space, null, d);
  }
}

// ---------- Переходы по схеме зала ----------
// Ближайшая свободная точка к (x, z): сама точка или рядом, не дальше maxR метров.
function nearestFree(x, z, maxR = 2.6) {
  if (isFree(x, z)) return { x, z };
  for (let r = 0.3; r <= maxR; r += 0.3) {
    for (let k = 0; k < 16; k++) {
      const a = (k / 16) * Math.PI * 2;
      const px = x + Math.cos(a) * r, pz = z + Math.sin(a) * r;
      if (isFree(px, pz)) return { x: px, z: pz };
    }
  }
  return null;
}

function lookAngles(pos, [tx, ty, tz]) {
  const dx = tx - pos.x, dz = tz - pos.z;
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.atan2(ty - pos.y, Math.hypot(dx, dz)) };
}

function closeMapIfSmall() {
  if (mobile || innerWidth < 721) setMap(false);
}

// Встать в точку (x, z) и, если она внутри зоны, посмотреть на зону; иначе взгляд не меняется.
function goPoint(x, z) {
  if (state !== 'walk' && state !== 'card') return;
  if (space !== 'hall') return warp('hall', () => goPoint(x, z));
  const spot = nearestFree(x, z);
  if (!spot) return toast(t('noSpot'));
  const pos = new THREE.Vector3(spot.x, 1.65, spot.z);
  const zone = ZONES.find((q) => x >= q.rect[0] && x <= q.rect[2] && z >= q.rect[1] && z <= q.rect[3]);
  const a = zone ? lookAngles(pos, zone.look) : { yaw: controls.yaw, pitch: controls.pitch };
  closeCard();
  travel.travel(pos, a.yaw, a.pitch);
  closeMapIfSmall();
}

function goZone(id) {
  if (state !== 'walk' && state !== 'card') return;
  if (space !== 'hall') return warp('hall', () => goZone(id));
  const zone = ZONES.find((q) => q.id === id);
  const spot = zone && nearestFree(zone.at[0], zone.at[1]);
  if (!spot) return toast(t('noSpot'));
  const pos = new THREE.Vector3(spot.x, 1.65, spot.z);
  const a = lookAngles(pos, zone.look);
  closeCard();
  travel.travel(pos, a.yaw, a.pitch);
  closeMapIfSmall();
}

function setMap(on) {
  if (!minimap) return;
  minimap.setOpen(on);
  $('#tool-map').setAttribute('aria-pressed', String(on));
}

// ---------- AR: «поставить машину у себя во дворе» ----------
// Android с ARCore — WebXR; iPhone и iPad в Safari — Quick Look (готовые файлы из models/ar/); остальные телефоны —
// режим камеры (машина поверх изображения). На компьютере кнопки нет. Модуль ar.js грузится в фоне и только там,
// где AR есть; на настоящих телефонах всё это не проверялось (см. README).
let arKind = null;
let arMod = null;
let arLib = null; // сам модуль: нужен, чтобы поставить ссылку на карточке сразу, без ожидания
let arFiles = {}; // «модель:длина» → готовый USDZ (models/ar/ar.json)
let arSession = null;
const arCache = new Map(); // «модель:длина:краска» → ссылка на перекрашенный USDZ
const arLoad = () => (arMod ??= import('./ar.js'));
const ios = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const hasCamera = () => !!navigator.mediaDevices?.getUserMedia;

async function detectAR() {
  try {
    if (navigator.xr && (await navigator.xr.isSessionSupported('immersive-ar'))) return 'webxr';
  } catch {}
  if (ios && document.createElement('a').relList?.supports?.('ar')) return 'quicklook';
  // iPhone во встроенном браузере мессенджера: камера может быть закрыта, но кнопка всё равно подскажет про Safari.
  return touch && (hasCamera() || ios) ? 'camera' : null;
}

// Машина для AR: файл модели тот же, что в зале (на телефоне — облегчённый), но краска отдельная и одним цветом
// (двухцветный верх Maybach для двора не нужен). Упрощённая версия для AR портила кузов и колёса, поэтому её нет.
async function buildArCar(i) {
  const o = carObjs[i], spec = { ...o.spec, twoTone: 0 };
  const m = (await loadManifest()).find((x) => x.id === spec.id);
  let root;
  if (m) {
    const src = await loadGLB((mobile || lowQuality) && m.lo ? m.lo : m.file);
    root = new THREE.Group();
    swapIn(root, buildModelCar(src, spec));
  } else {
    root = buildCar(spec);
  }
  setCarColor(root, { ...spec.colors[o.colorIndex], lower: undefined });
  return root;
}

// Пока идёт AR, зал не рисуем (телефон не должен греться) и звук зала выключаем.
function pauseForAR() {
  renderer.setAnimationLoop(null);
  const soundWasOn = sound.enabled;
  if (soundWasOn) { sound.setEnabled(false); syncSound(); }
  return () => {
    renderer.setAnimationLoop(loop);
    if (soundWasOn) { sound.setEnabled(true); syncSound(); }
    tour.touch();
  };
}

async function startAR(i) {
  const chip = $('[data-act="ar"]', $('#card'));
  if (chip.disabled || arSession) return;
  chip.disabled = true;
  try {
    const mod = await arLoad();
    if (arKind === 'quicklook' && arEntry(i)) await openQuickLook(mod, i, chip);
    else if (arKind === 'webxr') {
      try {
        await runAR(mod.startWebXR, i, 'arHint');
      } catch (e) {
        if (!hasCamera()) throw e;
        console.warn('WebXR не запустился, включаем камеру:', e); // например, не установлен ARCore
        await runAR(mod.startCamera, i, 'arHintCam');
      }
    } else await runAR(mod.startCamera, i, 'arHintCam');
  } catch (e) {
    console.warn('AR:', e);
    toast(t(ios && arKind === 'camera' ? 'arSafari' : 'arFail'));
  } finally {
    chip.disabled = false;
    // Ссылку AR, по которой уже открывается Quick Look, не пересоздаём — Safari держится за этот элемент.
    if (state === 'card' && !$('[data-act="ar-link"]', $('#card'))) renderCard();
  }
}

// WebXR и режим камеры: пока они идут, зал стоит на паузе.
async function runAR(start, i, hint) {
  let resume = () => {}, ended = false;
  $('.ar-hint', $('#ar-ui')).textContent = t(hint);
  const session = await start({
    build: () => buildArCar(i),
    overlay: $('#ar-ui'),
    onStart: () => { resume = pauseForAR(); },
    onEnd: () => { ended = true; arSession = null; resume(); },
  });
  if (!ended) arSession = session;
}

const arEntry = (i) => arFiles[`${carObjs[i].spec.id}:${carObjs[i].spec.L}`];

// iPhone: ссылка на готовый USDZ. Цвет по умолчанию — сам файл; другой цвет — скачанный и перекрашенный.
function arUrl(i) {
  const o = carObjs[i], entry = arEntry(i), color = o.spec.colors[o.colorIndex];
  if (arLib.isDefaultPaint(entry, color)) return entry.file;
  return arCache.get(`${entry.file}:${o.colorIndex}:${color.hex}`);
}

async function openQuickLook(mod, i, chip) {
  const o = carObjs[i], j = o.colorIndex, color = o.spec.colors[j], entry = arEntry(i);
  $('span', chip).textContent = t('arPrep');
  const url = await mod.paintedUSDZ(entry, color);
  arCache.set(`${entry.file}:${j}:${color.hex}`, url);
  // Пока скачивался файл, посетитель мог перейти к другой машине или цвету — тогда ничего не открываем.
  if (state !== 'card' || current !== i || o.colorIndex !== j) return;
  renderCard();
  $('[data-act="ar-link"]', $('#card'))?.click(); // не открылось само — ссылка уже на карточке, достаточно коснуться
}

// Звук
const audioOk = !!(window.AudioContext || window.webkitAudioContext);
const soundStored = {
  get: () => { try { return localStorage.getItem('abozor-sound') === '1'; } catch { return false; } },
  set: (on) => { try { on ? localStorage.setItem('abozor-sound', '1') : localStorage.removeItem('abozor-sound'); } catch {} },
};
async function setSound(on, remember = true) {
  const p = sound.setEnabled(on);
  syncSound();
  const now = await p;
  if (remember) soundStored.set(now);
  syncSound();
}
function syncSound() {
  if (!sound) return;
  const on = sound.enabled;
  const b = $('#tool-sound');
  b.hidden = !audioOk;
  b.classList.toggle('muted', !on);
  b.setAttribute('aria-pressed', String(on));
  const text = `${t(on ? 'soundOff' : 'soundOn')} (O)`;
  b.setAttribute('aria-label', text);
  b.title = text;
  const d = $('#drive-ui [data-drive="sound"]');
  d.classList.toggle('muted', !on);
  d.hidden = !audioOk;
  d.setAttribute('aria-label', text);
  d.title = text;
  syncEngine();
}
// Кнопка «Звук двигателя» в карточке: подпись и состояние.
function syncEngine() {
  const chip = $('[data-act="engine"]', $('#card'));
  const run = !!sound?.engineOn;
  chip.classList.toggle('on', run);
  $('span', chip).textContent = t(run ? 'engineStop' : 'engineStart');
}

// День / вечер
function setNight(on, instant = false) {
  dayNight.set(on, instant);
  document.body.classList.toggle('eve', on);
  $('#tool-time').setAttribute('aria-pressed', String(on));
  timeTip();
}
function timeTip() {
  if (!dayNight) return;
  const text = `${t(dayNight.night ? 'toDay' : 'toEve')} (N)`;
  for (const b of [$('#tool-time'), $('#drive-ui [data-drive="time"]'), $('#look-ui [data-look="time"]')]) {
    b.setAttribute('aria-label', text);
    b.title = text;
  }
}

// Погода: одна на прогулку и на поездку
const SKIES = {
  clear: '<circle cx="12" cy="12" r="4" /><path d="M12 2.5v2M12 19.5v2M4.6 4.6 6 6M18 18l1.4 1.4M2.5 12h2M19.5 12h2M4.6 19.4 6 18M18 6l1.4-1.4" />',
  cloudy: '<path d="M7 18.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 11.6 3.5 3.5 0 0 0 7 18.5z" />',
  rain: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7.6 3.5 3.5 0 0 0 7 14.5zM8.5 17.5l-1 3M12.5 17.5l-1 3M16.5 17.5l-1 3" />',
  storm: '<path d="M7 14.5h10a4 4 0 0 0 .6-7.95A6 6 0 0 0 6.1 7.6 3.5 3.5 0 0 0 7 14.5zM12.8 12.5l-2.6 4.4h3.4l-2.2 4.4" />',
  snow: '<path d="M12 3v18M4.2 7.5l15.6 9M19.8 7.5l-15.6 9M9.8 4.6 12 6.6l2.2-2M9.8 19.4l2.2-2 2.2 2" />',
  fog: '<path d="M4 8h13M7 12h13M4 16h11M18 16h2M4 20h13" />',
};
function setWeather(kind, instant = false) {
  weather.set(kind, instant);
  weatherTip();
}
const nextWeather = () => { setWeather(WEATHER[(WEATHER.indexOf(weather.kind) + 1) % WEATHER.length]); toast(t(`w_${weather.kind}`)); };
function weatherTip() {
  if (!weather) return;
  const text = `${t('weather')}: ${t(`w_${weather.kind}`)} (P)`;
  for (const b of [$('#tool-weather'), $('#drive-ui [data-drive="weather"]')]) {
    b.setAttribute('aria-label', text);
    b.title = text;
    $('svg', b).innerHTML = SKIES[weather.kind];
  }
  for (const b of $$('#weather-menu [data-weather]')) { b.setAttribute('aria-checked', String(b.dataset.weather === weather.kind)); $('span', b).textContent = t(`w_${b.dataset.weather}`); }
}
// Меню открывается рядом с нажатой кнопкой; без аргумента — закрыть
function weatherMenu(from) {
  const m = $('#weather-menu');
  if (!from || !m.hidden) { m.hidden = true; return; }
  const r = from.getBoundingClientRect(), side = from.id === 'tool-weather';
  m.hidden = false;
  const w = m.offsetWidth, h = m.offsetHeight;
  m.style.left = `${clamp(side ? r.left - w - 10 : r.right - w, 8, innerWidth - w - 8)}px`;
  m.style.top = `${clamp(side ? r.top : r.bottom + 8, 8, innerHeight - h - 8)}px`;
}

function doorControl(root,toggle=false){
  const button=$('[data-act="doors"]');
  button.hidden=!root.motion?.doors;
  if(toggle && !button.hidden) root.doorsOpen=!root.doorsOpen;
  button.setAttribute('aria-pressed',String(!!root.doorsOpen));
  button.textContent=root.doorsOpen?bi('Закрыть двери','Eshiklarni yopish'):bi('Открыть двери','Eshiklarni ochish');
}
function renderCard() {
  if (current < 0) return;
  doorControl(carObjs[current].root);
  const o = carObjs[current], s = o.spec, c = s.colors[o.colorIndex];
  const card = $('#card');
  $('.card-brand', card).textContent = s.brand;
  $('.card-title', card).textContent = s.model;
  $('.card-num', card).textContent = `${current + 1} / ${carObjs.length}`;
  const num = (v) => v.toFixed(2).replace('.', ',');
  const rows = [
    [t('body'), loc(s.body)],
    [t('length'), `${num(s.L)} ${t('m')}`],
    [t('height'), `${num(s.H)} ${t('m')}`],
    [t('engine'), loc(s.engine)],
    [t('power'), s.power ? `${s.power} ${t('hp')}` : '—'],
    [t('seats'), s.seats],
  ];
  $('.card-specs', card).innerHTML = rows.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd>${esc(v)}</dd></div>`).join('');
  $('.swatches', card).innerHTML = s.colors
    .map((col, j) => {
      const bg = col.lower ? `linear-gradient(180deg, ${col.hex} 50%, ${col.lower} 50%)` : col.hex;
      return `<button class="sw${j === o.colorIndex ? ' on' : ''}" data-j="${j}" style="background:${bg}" aria-label="${esc(col.name[lang])}" title="${esc(col.name[lang])}"></button>`;
    })
    .join('');
  $('.color-name', card).textContent = `${t('color')}: ${c.name[lang]}`;
  $('.card-price', card).textContent = t('price');
  const fav = $('[data-act="favorite"]', card);
  fav.textContent = favorites.has(current) ? bi('★ В избранном', '★ Saralangan') : bi('☆ В избранное', '☆ Saralash');
  fav.setAttribute('aria-pressed', String(favorites.has(current)));
  $('.spec-note', card).textContent = bi('Характеристики примерные · демонстрация', 'Xususiyatlar taxminiy · namoyish');
  $('[data-act="back"]', card).textContent = t('back');
  $('[data-act="next"]', card).textContent = t('next');
  $('[data-act="cta"]', card).textContent = t('cta');
  lookChip();
  $('[data-act="engine"]', card).hidden = !s.sound || !audioOk;
  if (s.sound) sound?.preload(s.sound.fam);
  syncEngine();
  card.querySelectorAll('[data-act="ar-link"]').forEach((a) => a.remove());
  const arChip = $('[data-act="ar"]', card);
  arChip.hidden = !arKind;
  $('span', arChip).textContent = t('ar');
  // iPhone: если файл нужного цвета уже есть, вместо кнопки сразу настоящая ссылка — Safari открывает её с одного касания.
  const url = arKind === 'quicklook' && arEntry(current) && arUrl(current);
  if (url) {
    const link = arLib.quickLookLink(url, t('ar'));
    link.dataset.act = 'ar-link';
    arChip.after(link);
    arChip.hidden = true;
  }
}

// ---------- Тест-драйв ----------
// Едем либо по двору — в этом же мире, вокруг салона, либо по кольцу в отдельной сцене (js/drive.js). После выхода всё на месте.
let drive = null;
let drivePlace = 'yard';
let driveJob = 0; // номер запуска: выход во время загрузки отменяет его
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

// Машина «4K» для поездки. На сильном компьютере берём ту самую, полную, что стоит в зале (догружаем под шторкой); на остальных — облегчённую.
async function drive4k(i, job) {
  if (!hall4k?.has(i)) return null;
  const o = carObjs[i], id = o.model || o.spec.id;
  let car = null;
  if (!hall4k.light) {
    const end = performance.now() + 20000;
    while (job === driveJob && hall4k.has(i) && !hall4k.ready(i) && performance.now() < end) {
      $('#drive-cover span').textContent = `${t('driveLoading')} ${Math.round(hall4k.progress * 100)}%`;
      await wait(60);
    }
    hall4k.cancel();
    if (job !== driveJob) return null;
    car = hall4k.lend(i);
  }
  if (!car && (await loadMidIndex())?.has(id)) {
    car = await loadMid4k(id, { L: o.spec.L, tone: o.spec.twoTone && tonePlanes(o.spec), envMap: skyEnvMap, renderer, color: o.spec.colors[o.colorIndex], step: primer.step, onProgress: (k) => { if (job === driveJob) $('#drive-cover span').textContent = `${t('driveLoading')} ${Math.round(k * 100)}%`; } });
  }
  return car;
}

// Отдельная копия машины для поездки, в выбранном цвете (геометрия модели общая с залом).
async function buildDriveCar(i, job) {
  const o = carObjs[i];
  const car = await drive4k(i, job).catch((e) => { console.warn('4K-машина для тест-драйва не загрузилась:', e); return null; });
  if (car) {
    const root = new THREE.Group();
    root.userData = { k4: car, spec: o.spec, paints: [], lowers: [], sun: drivePlace === 'yard' };
    root.add(car.group);
    car.group.traverse((n) => { n.matrixAutoUpdate = false; if (n.isMesh && n.name !== 'shadow') n.receiveShadow = drivePlace === 'yard'; });
    setEnv4k(car, skyEnvMap, 1);
    return root;
  }
  const sky = drivePlace === 'yard' ? { envMap: skyEnvMap } : {}; // в общей сцене небо отражают только машины на улице
  const root = buildCar({ ...o.spec, colors: [o.spec.colors[o.colorIndex]] }, sky);
  const id = o.model || o.spec.id;
  const m = (await loadManifest()).find((x) => x.id === id);
  if (m) {
    try {
      const src = await loadGLB(new URLSearchParams(location.search).has('lo') && m.lo ? m.lo : m.file);
      swapIn(root, buildModelCar(src, o.spec, { ...sky, color: o.spec.colors[o.colorIndex] }));
    } catch (e) { console.warn('3D-модель для тест-драйва не загрузилась:', id, e); }
  }
  setCarColor(root, o.spec.colors[o.colorIndex]);
  if (o.spec.twoTone) setupTwoTone(root);
  if (drivePlace === 'yard') root.traverse((n) => { if (n.isMesh && n.name !== 'shadow') n.receiveShadow = true; }); // во дворе — то же солнце, что у стоящих рядом машин
  return root;
}

// Откуда едем: машина трогается со своего места в зале, соседи, стоящие на пути к двери, на время поездки убраны.
// Главная машина — с подиума: её ставим на пол перед ним.
function hallStart(i) {
  const o = carObjs[i], spec = o.spec, start = spec.podium ? { x: VIP.podium.x, z: VIP.podium.z + VIP.podium.r + spec.L / 2 + 0.8, yaw: -Math.PI / 2 } : { x: o.root.position.x, z: o.root.position.z, yaw: o.root.rotation.y };
  const ids = [], rects = [];
  carObjs.forEach((c, j) => { if (j !== i && c.collider) { ids.push(j); rects.push(c.collider); } });
  const pod = VIP.podium, plan = planExit(start, spec, [...rects], [{ x: pod.x, z: pod.z, hx: pod.r - 0.3, hz: pod.r - 0.3 }, colliders.find((c) => !c.kind && c.hx === 2.55 && c.x === teaserRoot.position.x)].filter(Boolean));
  if (!plan) return null;
  cleared = new Set(plan.hide.map((k) => ids[k]));
  return { ...start, path: plan.path };
}
// Что стоит в зале, пока едем: мебель, колонны, подиум и оставшиеся машины
const inHall = () => {
  const gone = new Set([...cleared, roaming].map((i) => carObjs[i]?.collider).filter(Boolean));
  return colliders.filter((c) => !gone.has(c) && c.x > HALL.minX - 1 && c.x < HALL.maxX + 1 && c.z > HALL.minZ - 1 && c.z < HALL.maxZ + 0.2);
};

async function startDrive(i) {
  if (state !== 'card' || i < 0) return;
  state = 'drive';
  const job = ++driveJob;
  tour.stop();
  closeModal();
  closeDrawer();
  controls.enabled = false;
  controls.keys.clear();
  sound.stopEngine();
  document.activeElement?.blur?.();
  const cover = $('#drive-cover');
  coverText('driveLoading');
  cover.classList.add('on');
  try {
    const [lib, root] = await Promise.all([import('./drive.js'), buildDriveCar(i, job), wait(240)]);
    if (job !== driveJob) { freeDriveCar(root); return; }
    drive ??= lib.createDrive({ renderer, ui: $('#drive-ui'), skyTex: showroom.skyTex, sound, t, weather, yard: { scene, cars: () => [...carObjs.map((o) => ({ root: o.root, spec: o.spec })), ...lod.cars.filter((c) => c.sky)], prepare: seeStreet, inHall, env: () => hall4k?.env ?? scene.environment, opens: [portals.gate.panel, ...showroom.leaves, showroom.doorPick] }, mobile, needSound: async () => { if (!audioOk) return false; await setSound(true); return sound.enabled; } });
    reflection.skip([...portals.yard.parts, drive.root]);
    const from = drivePlace === 'yard' && !new URLSearchParams(location.search).has('alley') ? hallStart(i) : null;
    if (drivePlace === 'yard') roam(i);
    await drive.show(root, carObjs[i].spec, { k: dayNight.k, env: skyEnvMap }, drivePlace, carObjs[i].model || carObjs[i].spec.id, from);
    if (job !== driveJob) return;
    if (roaming >= 0) await lod.settle(eye.position, 4000); // машины у старта — сразу полные
    if (job !== driveJob) return;
    $('#drive-ui .dh-keys').textContent = t(touch ? 'driveHintTouch' : 'driveHint');
    document.body.classList.add('driving');
    syncSound();
    drive.start();
  } catch (e) {
    console.warn('Тест-драйв не открылся:', e);
    if (job === driveJob) {
      endDrive();
      toast(t('driveFail'));
    }
  }
  if (job === driveJob) cover.classList.remove('on');
}

// Машину «4K» после поездки: полная возвращается на своё место в зале, облегчённая удаляется (геометрия и картинки общие и остаются)
function freeDriveCar(root) {
  const car = root?.userData.k4;
  if (!car) return;
  car.group.traverse((n) => { if (n.isMesh) n.receiveShadow = false; });
  setStrip4k(car, 1);
  car.group.removeFromParent();
  if (car.shared) setTimeout(() => disposeCar4k(car), 6000);
  else hall4k.giveBack();
}

// Мгновенный выход (без затемнения): обратно в зал, к той же карточке.
function endDrive() {
  if (state !== 'drive') return;
  weatherMenu();
  driveJob++;
  freeDriveCar(drive?.stop());
  if (roaming >= 0) roam(-1);
  document.body.classList.remove('driving');
  controls.enabled = true;
  controls.keys.clear();
  state = 'card';
  renderCard();
  tour.touch();
  $('#drive-cover').classList.remove('on');
}

// Кнопка «Кольцо / Двор»: та же машина, другое место.
function switchDrive() {
  if (state !== 'drive' || !drive?.ready) return;
  drivePlace = drivePlace === 'yard' ? 'ring' : 'yard';
  endDrive();
  startDrive(current);
}

async function stopDrive() {
  if (state !== 'drive') return;
  const job = driveJob;
  $('#drive-cover').classList.add('on');
  await wait(230);
  if (job === driveJob) endDrive();
}

function coverText(key) {
  const el = $('#drive-cover span');
  el.dataset.i18n = key;
  el.textContent = t(key);
}

// ---------- Машина вплотную (4K) ----------
// Зал тот же, но пустой: остальные машины спрятаны, а эта стоит на свободном месте, откуда сняты отражения.
// Камера летает вокруг неё или смотрит из салона (js/look.js). После выхода всё на своих местах.
let look = null;
let lookJob = 0;
let lookBack = null; // что вернуть после выхода
let lamps = null; // фары машины вплотную (js/lamps4k.js)
// Фары обычной модели: у неё нет размеченных ламп, поэтому свечение ставим туда, куда смотрит ракурс «Фара».
function plainLamps(root, [x, y, z]) {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d'), q = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  q.addColorStop(0, 'rgba(255,255,255,1)'); q.addColorStop(0.18, 'rgba(235,243,255,.75)'); q.addColorStop(0.5, 'rgba(200,220,255,.16)'); q.addColorStop(1, 'rgba(200,220,255,0)');
  g.fillStyle = q; g.fillRect(0, 0, 128, 128);
  const map = new THREE.CanvasTexture(c), material = flare(new THREE.SpriteMaterial({ map, blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false })), group = new THREE.Group();
  for (const side of Math.abs(z) < 0.05 ? [0] : [-1, 1]) {
    const s = new THREE.Sprite(material);
    s.position.set(x + 0.12, y, side * Math.abs(z));
    group.add(s);
  }
  group.visible = false;
  root.add(group);
  return {
    get on() { return group.visible; },
    set(on, k) { group.visible = !!on; for (const s of group.children) s.scale.setScalar(0.45 + 0.35 * k); },
    dispose() { group.removeFromParent(); material.dispose(); map.dispose(); },
  };
}
function setLamps(on) {
  if (!lamps) return;
  lamps.set(on, dayNight.k);
  look?.redraw();
  lampTip();
}
function lampTip() {
  const text = `${t(lamps?.on ? 'lampsOff' : 'lampsOn')} (L)`, b = $('#look-ui [data-look="lights"]');
  b.setAttribute('aria-pressed', String(!!lamps?.on));
  b.setAttribute('aria-label', text);
  b.title = text;
}

// Кнопка в карточке: пока машина «4K» грузится, на ней проценты.
function lookChip() {
  const b = $('#card [data-act="look"]'), on = current >= 0 && !!hall4k?.has(current);
  const pct = `${Math.round((hall4k?.progress ?? 0) * 100)}%`, busy = on && hall4k.loading === current;
  b.hidden = current < 0; // «4K» не потянет — покажем вплотную обычную модель
  $('span', b).textContent = busy ? `4K · ${pct}` : t(on ? 'look' : 'lookPlain');
  if (state === 'look' && !lookBack) $('#drive-cover span').textContent = busy ? `${t('lookLoading')} ${pct}` : t('lookLoading');
}

function lookSwatches() {
  const o = carObjs[current];
  $('#look-ui .swatches').innerHTML = o.spec.colors
    .map((c, j) => `<button class="sw${j === o.colorIndex ? ' on' : ''}" type="button" data-j="${j}" style="background:${c.lower ? `linear-gradient(180deg, ${c.hex} 50%, ${c.lower} 50%)` : c.hex}" aria-pressed="${j === o.colorIndex}" aria-label="${esc(c.name[lang])}" title="${esc(c.name[lang])}"></button>`)
    .join('');
}

async function startLook(i) {
  if (state !== 'card' || !carObjs[i]) return;
  state = 'look';
  const job = ++lookJob;
  tour.stop();
  closeModal();
  closeDrawer();
  controls.enabled = false;
  controls.keys.clear();
  sound.stopEngine();
  document.activeElement?.blur?.();
  coverText('lookLoading');
  $('#drive-cover').classList.add('on');
  governor.hold = true; // кадры здесь идут не подряд: картинка готова — видеокарта отдыхает
  await wait(240);
  const o = carObjs[i], root = o.root, s = o.spec, asked = !!hall4k?.has(i);
  while (job === lookJob && hall4k?.has(i) && !hall4k.ready(i)) await wait(60);
  const fine = !!hall4k?.ready(i), entry = (await load4kIndex())[o.model || s.id];
  while (job === lookJob && !fine && !root.userData.paints) await wait(60); // обычная модель ещё едет по сети
  if (job !== lookJob) return;
  if (!entry) {
    endLook();
    toast(t('lookFail'));
    return;
  }
  if (asked && !fine) toast(t('lookFail'));
  lookBack = {
    pos: camera.position.clone(), parent: root.parent, at: root.position.clone(), ry: root.rotation.y,
    vis: [...carObjs.map((c) => c.root), teaserRoot].map((r) => [r, r.visible]),
  };
  for (const [r] of lookBack.vis) r.visible = r === root;
  scene.add(root);
  root.position.set(STAGE.x, 0, STAGE.z);
  root.rotation.y = STAGE.ry;
  hall4k?.ground(0);
  scene.updateMatrixWorld(true);
  reflection.invalidate();
  const views = { ...entry.views };
  if (!fine) { delete views.dash; delete views.seats; } // салон обычной модели вблизи не годится
  look ??= createLook({
    renderer, scene, camera, canvas, mats: () => hall4k?.car?.mats ?? [], frames: mobile ? 20 : 48,
    onView: (k) => $$('#look-ui .look-views button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.view === k))),
  });
  $('#look-ui .look-car').textContent = `${s.brand} ${s.model}`;
  $('#look-ui .look-views').innerHTML = Object.keys(views).map((k) => `<button class="pill" type="button" data-view="${k}">${esc(t('lookViews')[k])}</button>`).join('');
  lookSwatches();
  $('#look-ui').hidden = false;
  document.body.classList.add('looking');
  hall4k?.mirror(true);
  lamps = fine ? createLamps(hall4k.car, s) : plainLamps(root, entry.views.head.t);
  setLamps(dayNight.night);
  look.start(root, views);
  look.frame(0); // первый кадр долгий (собираются шейдеры отражения) — рисуем его под шторкой
  await wait(60);
  if (job === lookJob) $('#drive-cover').classList.remove('on');
}

function endLook() {
  if (state !== 'look') return;
  lookJob++;
  if (look?.active) look.stop();
  lamps?.dispose();
  lamps = null;
  if (lookBack) {
    const o = carObjs[current], { pos, parent, at, ry, vis } = lookBack;
    parent.add(o.root);
    o.root.position.copy(at);
    o.root.rotation.y = ry;
    for (const [r, v] of vis) r.visible = v;
    hall4k?.ground(showroom.groundY(at.x, at.z));
    hall4k?.mirror(false);
    camera.position.copy(pos);
    lookBack = null;
    scene.updateMatrixWorld(true);
    reflection.invalidate();
  }
  camera.fov = innerWidth < innerHeight ? 72 : 60;
  camera.updateProjectionMatrix();
  $('#look-ui').hidden = true;
  document.body.classList.remove('looking');
  governor.hold = false;
  controls.enabled = true;
  controls.keys.clear();
  controls.apply();
  state = 'card';
  renderCard();
  tour.touch();
  $('#drive-cover').classList.remove('on');
}

async function stopLook() {
  if (state !== 'look') return;
  const job = lookJob;
  coverText('lookLoading');
  $('#drive-cover').classList.add('on');
  await wait(230);
  if (job === lookJob) endLook();
}

// ---------- Окна ----------
let modalFocus;
function openModal(html) {
  modalFocus = document.activeElement;
  $('#modal').inert = false;
  controls?.keys.clear();
  $('#modal .modal-body').innerHTML = html;
  $('#modal').classList.add('show');
  $('#modal .modal-close').setAttribute('aria-label', t('close'));
  $('#modal .modal-close').focus();
}
function closeModal() {
  $('#modal').classList.remove('show');
  $('#modal').inert = true;
  modalFocus?.focus();
}

function openContact(carName) {
  const links = [];
  if (CONTACT.telegram) links.push(`<a class="btn accent" href="${esc(CONTACT.telegram)}" target="_blank" rel="noopener">${esc(t('telegram'))}</a>`);
  if (CONTACT.phone) links.push(`<a class="btn ghost" href="tel:${esc(CONTACT.phone.replace(/\s/g, ''))}">${esc(t('call'))} · ${esc(CONTACT.phone)}</a>`);
  if (CONTACT.instagram) links.push(`<a class="btn ghost" href="${esc(CONTACT.instagram)}" target="_blank" rel="noopener">${esc(t('instagram'))}</a>`);
  const none = !links.length;
  if (none) links.push(`<button class="btn accent" disabled>${esc(t('telegram'))}</button>`, `<button class="btn ghost" disabled>${esc(t('call'))}</button>`);
  openModal(`
    <div class="modal-logo">${logoSVG()}</div>
    <h3>${esc(t('contactTitle'))}</h3>
    ${carName ? `<p class="modal-car">${esc(carName)}</p>` : ''}
    <p>${esc(t('contactText'))}</p>
    <div class="contact-btns">${links.join('')}</div>
    ${none ? `<p class="muted">${esc(t('contactMissing'))}</p>` : ''}`);
}

function openAbout() {
  const credits = modelCredits.length
    ? `<div class="credits"><h4>${esc(t('creditsTitle'))}</h4><ul>${modelCredits
        .map((m) => `<li><a href="${esc(m.url)}" target="_blank" rel="noopener">${esc(m.title || m.id)}</a> — ${esc(m.author || '')}${m.license ? `, <span>${esc(m.license)}</span>` : ''}</li>`)
        .join('')}</ul></div>`
    : '';
  const soundCredits = audioOk
    ? `<div class="credits"><h4>${esc(t('soundCreditsTitle'))}</h4><p class="muted">${esc(t('soundNote'))}</p><ul>${SOUND_CREDITS
        .map((c) => `<li><a href="${esc(c.url)}" target="_blank" rel="noopener">${esc(c.title)}</a> — ${esc(c.author)}, <span>${esc(c.license)}</span></li>`)
        .join('')}</ul></div>`
    : '';
  openModal(`<div class="modal-logo">${logoSVG()}</div><h3>${esc(t('aboutTitle'))}</h3><p>${esc(t('aboutText'))}</p>${credits}${soundCredits}`);
}

let toastTimer = 0;
function toast(msg) {
  const el = $('#toast');
  el.textContent = msg;
  el.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('show'), 2600);
}

function openDrawer() {
  const list = $('#carlist ul');
  const q = $('#car-search').value.trim().toLocaleLowerCase();
  let count = 0;
  // Сначала восемь главных (их номера 1–8 работают и как клавиши), потом остальные машины зала.
  list.innerHTML = carObjs
    .map((o, i) => {
      const s = o.spec;
      if ((onlyFavorites && !favorites.has(i)) || (q && !`${s.brand} ${s.model} ${loc(s.body)}`.toLocaleLowerCase().includes(q))) return '';
      count++;
      const sep = !q && !onlyFavorites && i === CARS.length ? `<li class="sep">${esc(t('alsoInHall'))}</li>` : '';
      const dot = `<i class="cdot" style="background:${esc(s.colors[o.colorIndex].hex)}"></i>`;
      const on = state === 'card' && i === current ? ' class="on"' : '';
      return `${sep}<li><button data-i="${i}"${on}><span class="n">${i + 1}</span><span class="nm"><b>${esc(s.brand)}</b> ${esc(s.model)}</span><span class="bd">${dot}${esc(loc(s.body))}</span></button></li>`;
    })
    .join('');
  $('#car-count').textContent = `${count} / ${carObjs.length}`;
  if (!count) list.innerHTML = `<li class="sep">${esc(bi('Ничего не найдено', 'Hech narsa topilmadi'))}</li>`;
  $('#carlist').inert = false;
  $('#btn-cars').setAttribute('aria-expanded', 'true');
  $('#carlist').classList.add('show');
}
function closeDrawer() {
  $('#carlist').classList.remove('show');
  $('#carlist').inert = true;
  $('#btn-cars').setAttribute('aria-expanded', 'false');
}

function toggleFullscreen() {
  if (document.fullscreenElement) document.exitFullscreen();
  else document.documentElement.requestFullscreen?.().catch(() => {});
}

function enter() {
  if (state !== 'intro') return;
  state = 'entering';
  $('#intro').classList.remove('show');
  const inside = new THREE.Vector3(0, 1.65, -2.6);
  const look = new THREE.Vector3(-6, 1.45, -20);
  controls.flyToLook(new THREE.Vector3(0, 1.7, 3.2), look, 2.6, () => {
    controls.flyToLook(inside, look, 1.3, () => {
      state = 'walk';
      controls.enabled = true;
      setSpace('hall');
      document.body.classList.add('inside');
      tour.touch();
      // На компьютере схема сразу открыта, на телефоне — по кнопке.
      if (!mobile && innerWidth >= 900) setMap(true);
      if (pendingCar >= 0) { const i = pendingCar; pendingCar = -1; openCar(i); }
    });
  });
}

function buildUI() {
  $('#car-search').addEventListener('input', openDrawer);
  $('#fav-filter').addEventListener('click', () => { onlyFavorites = !onlyFavorites; $('#fav-filter').setAttribute('aria-pressed', String(onlyFavorites)); openDrawer(); });
  $('#car-search').addEventListener('focus', () => controls.keys.clear());
  $$('.logo-slot').forEach((el) => (el.innerHTML = logoSVG()));
  $('#btn-enter').addEventListener('click', enter);
  $('#btn-about').addEventListener('click', openAbout);
  $('#btn-manager').addEventListener('click', () => openContact());
  $('#btn-fs').addEventListener('click', toggleFullscreen);
  $('#tool-map').addEventListener('click', () => setMap(!minimap.open));
  $('#btn-cars').addEventListener('click', () => ($('#carlist').classList.contains('show') ? closeDrawer() : openDrawer()));
  $('#carlist').addEventListener('click', (e) => {
    const b = e.target.closest('button[data-i]');
    if (b) {
      openCar(+b.dataset.i);
    }
    if (e.target.closest('.drawer-close')) closeDrawer();
  });
  $$('[data-lang]').forEach((b) => b.addEventListener('click', () => setLang(b.dataset.lang)));
  $('#modal').addEventListener('click', (e) => {
    if (e.target.id === 'modal' || e.target.closest('.modal-close')) closeModal();
  });
  const card = $('#card');
  card.addEventListener('click', (e) => {
    const sw = e.target.closest('.sw');
    if (sw) {
      setColorIndex(current, +sw.dataset.j);
      return;
    }
    const act = e.target.closest('[data-act]')?.dataset.act;
    if (act === 'favorite' && current >= 0) { favorites.has(current) ? favorites.delete(current) : favorites.add(current); storage.set('abozor-favorites', JSON.stringify([...favorites])); renderCard(); }
    if (act === 'back') closeCard();
    if (act === 'next') openCar((current + 1) % carObjs.length);
    if (act === 'cta') {
      const s = carObjs[current].spec;
      openContact(`${s.brand} ${s.model}`);
    }
    if (act === 'engine') sound.engineToggle(carObjs[current].spec.sound).then(syncSound);
    if (act === 'ar') startAR(current);
    if (act === 'doors') doorControl(carObjs[current].root,true);
    if (act === 'drive') startDrive(current);
    if (act === 'look') startLook(current);
  });
  $('#look-ui').addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    if (b.dataset.view) look?.setView(b.dataset.view);
    else if (b.dataset.j) setColorIndex(current, +b.dataset.j);
    else if (b.dataset.look === 'time') setNight(!dayNight.night);
    else if (b.dataset.look === 'lights') setLamps(!lamps?.on);
    else if (b.dataset.look === 'exit') stopLook();
    b.blur();
  });
  $('#drive-ui').addEventListener('click', (e) => {
    const b = e.target.closest('[data-drive]');
    if (!b) return;
    b.blur();
    const action = b.dataset.drive;
    if (action === 'exit') stopDrive();
    else if (action === 'camera') drive?.cycleView();
    else if (action === 'reset') drive?.reset();
    else if (action === 'strobe') drive?.setStrobes(!drive.strobe);
    else if (action === 'lights') drive?.setBeams(!drive.lit);
    else if (action === 'kit') drive?.kit.toggle();
    else if (action === 'place') switchDrive();
    else if (action === 'time') setNight(!dayNight.night);
    else if (action === 'weather') weatherMenu(b);
    else if (action === 'sound') setSound(!sound.enabled);
  });
  $('#tool-weather').addEventListener('click', (e) => weatherMenu(e.currentTarget));
  $('#weather-menu').innerHTML = WEATHER.map((k) => `<button type="button" role="menuitemradio" data-weather="${k}"><svg viewBox="0 0 24 24" aria-hidden="true">${SKIES[k]}</svg><span></span></button>`).join('');
  $('#weather-menu').addEventListener('click', (e) => {
    const b = e.target.closest('[data-weather]');
    if (!b) return;
    setWeather(b.dataset.weather);
    weatherMenu();
  });
  addEventListener('pointerdown', (e) => { if (!e.target.closest?.('#weather-menu, #tool-weather, [data-drive="weather"]')) weatherMenu(); }, true);

  addEventListener('keydown', (e) => {
    if ($('#modal').classList.contains('show')) {
      if (e.code === 'Escape') closeModal();
      if (e.code === 'Tab') { const items = $$('#modal button:not(:disabled), #modal a[href]'); const first = items[0], last = items.at(-1); if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last?.focus(); } else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first?.focus(); } }
      return;
    }
    if (e.code !== 'Escape' && e.target.closest?.('input, textarea, select')) return;
    // На кнопке, по которой щёлкнули, остаётся фокус: Enter и пробел — ей, а буквы и цифры работают как обычно.
    if (e.target.closest?.('button, a') && !/^(Escape|Key|Digit|Numpad\d)/.test(e.code)) return;
    if (state === 'drive') { // руль и педали слушает drive.js, здесь только общее
      if (e.code === 'Escape') stopDrive();
      else if (e.code === 'KeyF') toggleFullscreen();
      else if (e.code === 'KeyN') setNight(!dayNight.night);
      else if (e.code === 'KeyO') setSound(!sound.enabled);
      else if (e.code === 'KeyP') nextWeather();
      return;
    }
    if (state === 'look') {
      const n = /^(Digit|Numpad)([1-9])$/.exec(e.code);
      if (e.code === 'Escape') stopLook();
      else if (e.code === 'KeyF') toggleFullscreen();
      else if (e.code === 'KeyN') setNight(!dayNight.night);
      else if (e.code === 'KeyL') setLamps(!lamps?.on);
      else if (n && look?.active) look.setView(Object.keys(look.views)[+n[2] - 1]);
      return;
    }
    if (e.code === 'Escape') {
      if ($('#modal').classList.contains('show')) closeModal();
      else if ($('#carlist').classList.contains('show')) closeDrawer();
      else closeCard();
      return;
    }
    if (e.code === 'KeyF') return toggleFullscreen();
    if (e.code === 'KeyN') return setNight(!dayNight.night);
    if (e.code === 'KeyO') return setSound(!sound.enabled);
    if (e.code === 'KeyP') return nextWeather();
    if (state === 'intro' && (e.code === 'Enter' || e.code === 'Space')) return enter();
    if (state !== 'walk' && state !== 'card') return;
    if (state==='card' && e.code==='KeyH' && !e.repeat) {
      const root=carObjs[current].root;
      doorControl(root,true);
    }
    if (e.code === 'KeyM') return setMap(!minimap.open);
    if (e.code === 'KeyT') return tour.toggle();
    const d = /^(Digit|Numpad)([1-9])$/.exec(e.code);
    if (d && +d[2] <= CARS.length) return openCar(+d[2] - 1);
    if (e.code === 'KeyE' && state === 'walk' && target >= 0) activate(hotspots[target]);
  });
}

function setLang(l) {
  lang = l;
  storage.set('abozor-lang', l);
  applyLang();
}

function applyLang() {
  drive?.kit.lang();
  document.documentElement.lang = lang;
  $('#car-search').placeholder = bi('Марка или модель…', 'Marka yoki model…');
  $('#car-search').setAttribute('aria-label', $('#car-search').placeholder);
  $('#fav-filter').textContent = bi('★ Избранное', '★ Saralangan');
  $$('[data-i18n]').forEach((el) => (el.textContent = t(el.dataset.i18n)));
  $$('[data-lang]').forEach((b) => b.classList.toggle('on', b.dataset.lang === lang));
  $('#btn-fs').setAttribute('aria-label', t('fullscreen'));
  const tip = (id, text) => { $(id).setAttribute('aria-label', text); $(id).title = text; };
  tip('#tool-map', `${t('map')} (M)`);
  tip('#tool-tour', `${t('tour')} (T)`);
  timeTip();
  lampTip();
  weatherTip();
  syncSound();
  for (const [id, key] of [['camera', 'driveCam'], ['reset', 'driveReset'], ['place', 'drivePlace']]) {
    const b = $(`#drive-ui [data-drive="${id}"]`);
    b.setAttribute('aria-label', t(key));
    b.title = t(key);
  }
  minimap?.labels();
  $('#hint').textContent = touch ? t('hintTouch') : t('hintDesktop');
  if (touch) $('.look-hint').textContent = t('lookHintTouch');
  for (const h of hotspots) {
    $('.hs-name', h.el).textContent = h.type === 'teaser' ? t('teaser') : h.i18n ? `${h.arrow === false ? '' : '← '}${t(h.i18n)}` : h.name;
    $('.hs-hint', h.el).textContent = touch ? t('tap') : t('press');
  }
  if ($('#carlist').classList.contains('show')) openDrawer();
  renderCard();
}

function onResize() {
  const w = innerWidth, h = innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h;
  camera.fov = w < h ? 72 : 60;
  camera.updateProjectionMatrix();
  look?.redraw();
}

// ---------- Плавность ----------
// Если кадры идут медленно (слабая видеокарта, телефон, огромный экран), по ступеням упрощаем картинку:
// отражение в полу считается через кадр, потом реже, разрешение снижается, на самой слабой ступени отражения нет.
// Считаем среднюю длину кадра без самых коротких и самых длинных (10 % с каждой стороны): единичные подвисания
// (загрузка модели) не в счёт, а частые «через кадр» на 60 Гц — в счёт.
// «Плохо» — кадр в среднем дольше 19 мс, то есть меньше ~52 кадров/с (на телефоне — 24 мс, ~41 кадр/с).
// Ровные 60 Гц и любые 90–180 кадров/с трогать не нужно. Если долго было ровно, ступень осторожно возвращается (не больше трёх раз за сеанс).
const governor = (() => {
  const LEVELS = [ // [доля разрешения, отражение каждые n кадров (0 — выключено)]
    [1, 1], [1, 2], [0.85, 2], [0.72, 3], [0.6, 0],
  ];
  const maxRatio = renderer.getPixelRatio();
  const minRatio = mobile ? 0.55 : 0.7;
  const absSlow = mobile ? 24 : 19;
  const win = [];
  let hold = false; // пауза: во время загрузки машины «4K» и осмотра вплотную длина кадров ни о чём не говорит
  let level = 0, sinceChange = 0, calm = 0, slowRuns = 0, probes = 0, probing = false;
  const apply = () => {
    const [k, every] = LEVELS[level];
    const ratio = Math.max(minRatio, maxRatio * k);
    if (Math.abs(renderer.getPixelRatio() - ratio) > 0.01) {
      renderer.setPixelRatio(ratio);
      renderer.setSize(innerWidth, innerHeight);
    }
    reflEvery = every;
    applyReflection();
  };
  if (mobile) { level = 1; reflEvery = LEVELS[1][1]; } // телефон начинает с отражения через кадр: иначе первые секунды идут рывками
  return {
    get level() { return level; },
    get ratio() { return renderer.getPixelRatio(); },
    get hold() { return hold; },
    set hold(v) { hold = v; win.length = 0; },
    set level(n) { level = clamp(n | 0, 0, LEVELS.length - 1); apply(); },
    // ms — длина прошедшего кадра по часам браузера
    frame(ms) {
      if (hold || document.hidden || ms > 250) { win.length = 0; return; }
      win.push(ms);
      sinceChange += ms;
      if (win.length < 60) return;
      const s = [...win].sort((a, b) => a - b).slice(6, -6);
      win.length = 0;
      const avg = s.reduce((a, b) => a + b, 0) / s.length;
      if (sinceChange < 2500) return; // после смены дать картинке устояться
      if (avg > absSlow) {
        calm = 0;
        if (++slowRuns < 2) return; // нужно два плохих окна подряд
        slowRuns = 0;
        if (probing) { probing = false; probes = 99; } // проба вернуть качество не удалась — больше не пробуем
        if (level < LEVELS.length - 1) { level++; sinceChange = 0; apply(); }
      } else {
        slowRuns = 0;
        probing = false;
        if (level > 0 && ++calm >= 14 && probes < 3) {
          calm = 0;
          probes++;
          probing = true;
          level--;
          sinceChange = 0;
          apply();
        }
      }
    },
  };
})();

// ---------- Цикл ----------
// Какой машине пора стать «4K»: карточка открыта, камера долетела и постояла полсекунды. −1 — ничего нового не нужно
// (показанная машина «4K» при этом остаётся на месте: к ней можно подойти вплотную). В показе для телевизора не грузим.
let settled = 0;
function want4k(dt) {
  if (state === 'look') return current;
  if (state !== 'card' || controls.tween || tour.active || (mobile && hall4k?.light)) { settled = 0; return -1; } // телефон качает «4K» только по кнопке
  return (settled += dt) > 0.5 ? current : -1;
}

const clock = new THREE.Clock();
let lastFrameAt = performance.now();
function loop() {
  if (document.hidden) { clock.getDelta(); lastFrameAt = performance.now(); return; }
  const nowMs = performance.now();
  // На заставке и пока зал впервые заполняется машинами «4K» (не дольше 25 с), длинные кадры — это загрузка, а не слабая видеокарта
  if (fleet && (state === 'intro' || state === 'entering' || (nowMs < fleetUntil && lod?.pending))) fleetUntil = Math.max(fleetUntil, nowMs + (state === 'intro' ? 25000 : 0));
  else governor.frame(nowMs - lastFrameAt);
  lastFrameAt = nowMs;
  const dt = Math.min(clock.getDelta(), 0.08);
  const time = clock.elapsedTime;
  if (state === 'intro' && !controls.tween) {
    camera.position.set(INTRO_POS.x + Math.sin(time * 0.18) * 2.2, INTRO_POS.y, INTRO_POS.z + Math.cos(time * 0.13) * 0.8);
    controls.lookAt(FACADE);
  }
  if (state === 'look') { // зал стоит на месте, рисует js/look.js
    dayNight.update(dt);
    primer.work();
    lod.update(camera.position, carObjs[current]?.root);
    hall4k?.update(current);
    if (dayNight.moving) { lamps?.set(lamps.on, dayNight.k); look?.redraw(); }
    if (look?.active) look.frame(dt);
    return;
  }
  if (state === 'card' && controls.moving && !controls.tween) closeCard();
  for(const [i,{root}] of carObjs.entries()){
    if(state!=='card' || current!==i) root.doorsOpen=false;
    if(root.motion?.display(dt,root.doorsOpen?1:0)) reflection?.invalidate();
  }
  controls.update(dt);
  walkThrough();
  crossMainDoor();
  cullHall();
  thinFromStreet();
  portals.update(dt, time, eye.position, onStreet() ? 'street' : space, roaming >= 0 ? drive?.car : null);
  if (state === 'drive') {
    dayNight.update(dt);
    sound.update(dt, { z: 10, speed: 0, walking: false });
    if (!drive?.ready) hall4k?.update(hall4k.light ? -1 : current); // под шторкой догружаем полную «4K»
    else hall4k?.update(-1);
    if (!drive?.ready) primer.work(24, 30); // экран закрыт шторкой
    if (roaming >= 0) { primer.work(); lod.update(eye.position, null, mobile ? 1.5 : 2.6); } // едем быстро — полные модели готовим издалека
    if (drive?.ready && roaming >= 0) { const c = drive.car; showroom.update(dt, time, { x: c.x * 0.6, z: 0.5 + (c.z - 0.5) * 0.6 }); } // главная дверь открывается машине заранее
    if (drive?.ready) drive.frame(dt, { k: dayNight.k, env: skyEnvMap });
    return;
  }
  dayNight.update(dt);
  sound.update(dt, { z: space === 'street' ? 10 : camera.position.z, speed: Math.hypot(controls.vel.x, controls.vel.z), walking: state === 'walk' && controls.enabled && controls.moving });
  tour.update(dt);
  if (state === 'intro' || state === 'entering') primer.work(11, 12); else primer.work(); // на заставке кадр короткий: готовим машины быстрее
  lod.update(eye.position, state === 'card' ? carObjs[current]?.root : null);
  hall4k?.update(want4k(dt));
  showroom.update(dt, time, camera.position);
  minimap.update();
  updateLabels();
  weather.update(dt, eye.position, { indoor: !onStreet(), k: dayNight.k });
  renderer.render(scene, camera);
}

init().catch((err) => {
  console.error(err);
  $('#loader').innerHTML = `<p class="err">WebGL error: ${esc(err.message || err)}</p>`;
});

// Для автотестов
window.__abozor = {
  get state() { return state; },
  enter, openCar, closeCard, camera, renderer, scene, carObjs,
  get decor() { return decorObjs; },
  get governor() { return governor; },
  get reflection() { return reflection; },
  get lod() { return lod; },
  viewpoint: (i) => viewpoint(i),
  colliders,
  ZONES, isFree, nearestFree, goPoint, goZone, setMap,
  goPortal, warp,
  get space() { return space; },
  get portals() { return portals; },
  get travel() { return travel; },
  get minimap() { return minimap; },
  get tour() { return tour; },
  get dayNight() { return dayNight; },
  get sound() { return sound; },
  get weather() { return weather; },
  setWeather,
  setNight,
  setSound,
  setArKind(k) { arKind = k; if (state === 'card') renderCard(); },
  buildArCar,
  get arSession() { return arSession; },
  startDrive, stopDrive,
  startLook, stopLook,
  get look() { return look; },
  get hall4k() { return hall4k; },
  setColorIndex,
  get drive() { return drive; },
  get controls() { return controls; },
  // Отладка: материалы машины i и подсветка тех, что подходят под выражение.
  mats(i) {
    const out = new Map();
    carObjs[i].root.traverse((o) => o.isMesh && out.set(o.material.name, (out.get(o.material.name) || 0) + 1));
    return [...out].map(([n, k]) => `${n} ×${k}`).join('\n');
  },
  highlight(i, pattern) {
    const rx = new RegExp(pattern, 'i');
    const hl = new THREE.MeshBasicMaterial({ color: 0xff00ff });
    carObjs[i].root.traverse((o) => o.isMesh && rx.test(o.material.name) && (o.material = hl));
  },
  // Отладка: камера вокруг машины i под углом ang (0 = спереди), на расстоянии dist.
  view(i, ang = 0.8, dist = 6.5, h = 1.4) {
    closeCard();
    state = 'walk';
    const o = carObjs[i];
    const c = new THREE.Vector3();
    o.root.getWorldPosition(c);
    const q = new THREE.Quaternion();
    o.root.getWorldQuaternion(q);
    const f = new THREE.Vector3(1, 0, 0).applyQuaternion(q), s = new THREE.Vector3(0, 0, 1).applyQuaternion(q);
    const p = c.clone().addScaledVector(f, Math.cos(ang) * dist).addScaledVector(s, Math.sin(ang) * dist);
    p.y = h;
    camera.position.copy(p);
    controls.lookAt(c.clone().setY(o.spec.H * 0.45 + c.y));
  },
};
