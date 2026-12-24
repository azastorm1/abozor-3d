// Ворота и двери в восточной стене зала, переулок за ней и два помещения в нём
// (по одну сторону Toyota Service, по другую Toyota Salon). Где что стоит и что с чем соединено — ALLEY, ROOMS и DOORS
// в layout.js. Переулок стоит на своём месте: с главной улицы в него входят пешком. Помещения Toyota — отдельно,
// далеко в стороне; в них и через восточную стену зала проходят через затемнение (main.js).
// Пока это заготовки: вид улицы, обстановку и машины нужно переделать по фотографиям настоящего места.
import * as THREE from 'three';
import * as T from './textures.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ALLEY, DOORS, MAIN_DOOR, ROAD, ROOMS } from './layout.js';
import { boxGeo, groundGeo } from './outdoor.js';

const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const TOYOTA_RED = 0xc8102e;

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Что «видно» в открытом проёме: намёк на то место, куда он ведёт.
const glimpse = {
  street: () => canvasTexture(512, 512, (g, w, h) => {
    const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
    sky.addColorStop(0, '#8fb3d9');
    sky.addColorStop(1, '#d9e4ee');
    g.fillStyle = sky;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#8d9096';
    g.fillRect(0, 150, 150, 170);
    g.fillStyle = '#e9e7e3';
    g.fillRect(362, 150, 150, 170);
    g.fillStyle = '#c8102e';
    g.fillRect(362, 168, 150, 12);
    g.fillStyle = '#c3b8a2';
    g.fillRect(196, 210, 120, 110);
    g.fillStyle = '#b5b2ac';
    g.fillRect(0, 318, w, h - 318);
    g.fillStyle = '#4b4e53';
    g.beginPath();
    g.moveTo(232, 318); g.lineTo(280, 318); g.lineTo(440, h); g.lineTo(72, h);
    g.fill();
    g.strokeStyle = '#e8e8e4';
    g.lineWidth = 7;
    g.setLineDash([30, 26]);
    g.beginPath(); g.moveTo(256, 326); g.lineTo(256, h); g.stroke();
  }),
  service: () => canvasTexture(512, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#17191c');
    bg.addColorStop(0.62, '#5a5e64');
    bg.addColorStop(0.63, '#3a3c40');
    bg.addColorStop(1, '#6a6d72');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#eef4ff';
    for (let i = 0; i < 4; i++) g.fillRect(40 + i * 120, 70, 70, 8);
    g.strokeStyle = '#d9b23a';
    g.lineWidth = 7;
    for (const x of [-60, 150, 362, 572]) { g.beginPath(); g.moveTo(256 + (x - 256) * 0.45, h * 0.63); g.lineTo(x, h); g.stroke(); }
    g.fillStyle = '#b5232c';
    g.fillRect(56, 250, 88, 72);
    g.fillRect(368, 250, 88, 72);
  }),
  salon: () => canvasTexture(384, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fbfaf7');
    bg.addColorStop(0.66, '#e3e0da');
    bg.addColorStop(0.67, '#bdb9b2');
    bg.addColorStop(1, '#d6d2cc');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8102e';
    g.fillRect(0, 92, w, 22);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) g.fillRect(40 + i * 120, 34, 66, 10);
  }),
  hall: () => canvasTexture(512, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0b0c0e');
    bg.addColorStop(0.65, '#3a3d42');
    bg.addColorStop(0.66, '#26272a');
    bg.addColorStop(1, '#55575b');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) g.fillRect(20 + (i % 3) * 180 + (i % 2) * 40, 30 + Math.floor(i / 3) * 62, 74, 6);
  }),
};

export function buildPortals(scene, { buildCar, skyEnv, pavingMat, asphaltMat }) {
  const colliders = [];
  const hotspots = [];
  const picks = [];
  const cars = []; // машины на улице и в помещениях: модели подставит общий загрузчик в main.js
  const doors = [];
  const evening = []; // что меняется вечером: функции от k (0 — день, 1 — вечер)
  const groups = { hall: new THREE.Group() };
  scene.add(groups.hall);
  for (const id of Object.keys(ROOMS)) {
    groups[id] = new THREE.Group();
    groups[id].visible = false;
    scene.add(groups[id]);
  }

  const mesh = (geo, m, x, y, z, parent) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const box = (w, h, d, m, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  const plane = (w, h, m, x, y, z, parent, rx = 0, ry = 0) => {
    const o = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, parent);
    o.rotation.set(rx, ry, 0);
    return o;
  };
  const solid = (x, z, hx, hz, h) => colliders.push({ type: 'box', x, z, hx, hz, rot: 0, h });
  const textSign = (text, w, opts = {}) => new THREE.MeshBasicMaterial({ map: T.textSignTexture(text.toUpperCase(), { w: 1024, h: 160, size: 74, spacing: 8, ...opts }) });

  function car(group, id, hex, L, W, x, z, heading, { y = 0, sky = false, block = true } = {}) {
    const spec = { type: 'sedan', style: 'generic', L, W, H: 1.45, colors: [{ hex }] };
    const root = buildCar(spec, sky ? { envMap: skyEnv } : undefined);
    root.position.set(x, y, z);
    root.rotation.y = heading - Math.PI / 2;
    group.add(root);
    cars.push({ spec, root, model: id, sky });
    if (!block) return;
    // столкновение — прямоугольник по осям вокруг повёрнутой машины
    const c = Math.abs(Math.sin(heading)), s = Math.abs(Math.cos(heading));
    solid(x, z, (L * c + W * s) / 2, (L * s + W * c) / 2, 1.6 + y);
  }

  // ---------- Ворота и двери ----------
  const frameMat = std(0x141518, 0.45, 0.6);
  const headMat = std(0x26282c, 0.6, 0.4);
  const lampOn = new THREE.MeshBasicMaterial({ color: 0xffa22e, toneMapped: false });
  const spaceOf = (id) => DOORS.find((d) => d.id === id).space;

  // Местные оси проёма: x — вдоль стены, y — вверх, z — от стены в помещение. Всё не ближе 2 см к стене.
  function doorway(def) {
    const { space, kind, wall, at, into, from, to, h } = def;
    const target = spaceOf(def.pair);
    const w = to - from, mid = (from + to) / 2, alongX = wall === 'x';
    const g = new THREE.Group();
    g.position.set(alongX ? at : mid, 0, alongX ? mid : at);
    g.rotation.y = alongX ? (into * Math.PI) / 2 : into > 0 ? 0 : Math.PI;
    groups[space].add(g);
    const pick = { type: 'portal', door: def.id };

    plane(w, h, new THREE.MeshBasicMaterial({ map: glimpse[target]() }), 0, h / 2, 0.03, g);
    const headH = kind === 'gate' ? 0.5 : 0.2;
    for (const s of [-1, 1]) box(0.16, h, 0.14, frameMat, s * (w / 2 + 0.08), h / 2, 0.09, g);
    box(w + 0.32, headH, kind === 'gate' ? 0.34 : 0.16, headMat, 0, h + headH / 2, kind === 'gate' ? 0.19 : 0.1, g);

    if (!def.noSign) {
      const sw = Math.min(Math.max(w + 0.3, 2.3), 3.8);
      const signY = h + headH + 0.38;
      box(sw + 0.08, sw * (160 / 1024) + 0.08, 0.05, frameMat, 0, signY, 0.05, g);
      plane(sw, sw * (160 / 1024), textSign(def.sign, sw), 0, signY, 0.095, g);
    }

    const d = { space, kind, x: alongX ? at : mid, z: alongX ? mid : at, open: 0, reach: kind === 'gate' ? 6.5 : 4, lamp: null };
    if (kind === 'gate') {
      // секционные электрические ворота: полотно уезжает вверх, под перемычку
      const slats = canvasTexture(64, 128, (c, cw, ch) => {
        c.fillStyle = '#b9bdc3';
        c.fillRect(0, 0, cw, ch);
        for (let y = 0; y < ch; y += 32) {
          c.fillStyle = '#e4e7ea';
          c.fillRect(0, y + 2, cw, 9);
          c.fillStyle = '#6b7076';
          c.fillRect(0, y + 28, cw, 4);
        }
      });
      slats.wrapS = slats.wrapT = THREE.RepeatWrapping;
      const rows = h / 1.2;
      slats.repeat.set(1, rows);
      const panel = plane(w, h, std(0xffffff, 0.45, 0.45, { map: slats }), 0, h / 2, 0.09, g);
      panel.userData.pick = pick;
      picks.push(panel);
      d.apply = (k) => {
        const s = 1 - 0.93 * k;
        panel.scale.y = s;
        panel.position.y = h - (h * s) / 2;
        slats.repeat.y = rows * s;
      };
      // пульт с двумя кнопками и проблесковая лампа
      box(0.24, 0.36, 0.08, headMat, w / 2 + 0.5, 1.35, 0.06, g);
      for (const [y, c] of [[1.43, 0x2fbf5b], [1.27, 0xd33a3a]]) {
        const b = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 16), std(c, 0.4), w / 2 + 0.5, y, 0.115, g);
        b.rotation.x = Math.PI / 2;
      }
      d.lamp = mesh(new THREE.SphereGeometry(0.09, 12, 8), lampOn, w / 2 + 0.3, h + 0.25, 0.16, g);
      d.lamp.visible = false;
    } else {
      // стеклянная раздвижная дверь
      const glass = std(0xcfdbe2, 0.1, 0.5, { transparent: true, opacity: 0.5, depthWrite: false });
      const pair = [-1, 1].map((s) => {
        const leaf = new THREE.Group();
        const lw = w / 2 - 0.01;
        const pane = box(lw, h - 0.06, 0.02, glass, 0, (h - 0.06) / 2, 0, leaf);
        pane.userData.pick = pick;
        picks.push(pane);
        for (const e of [-1, 1]) box(0.045, h - 0.06, 0.04, frameMat, e * (lw / 2 - 0.022), (h - 0.06) / 2, 0, leaf);
        box(lw, 0.09, 0.04, frameMat, 0, 0.045, 0, leaf);
        box(0.03, 0.5, 0.07, headMat, -s * (lw / 2 - 0.13), 1.1, 0.02, leaf);
        leaf.position.set((s * w) / 4, 0, 0.09);
        g.add(leaf);
        return { leaf, s };
      });
      d.apply = (k) => {
        for (const { leaf, s } of pair) leaf.position.x = s * (w / 4 + k * (w / 2 - 0.12));
      };
    }
    doors.push(d);
    if (def.noSpot) return;
    const off = at + into * 0.35;
    const spotY = h + headH + (def.noSign ? 0.45 : 1.0); // под крупной вывеской здания или над своей табличкой
    const spot = { type: 'portal', space, door: def.id, name: target === 'hall' ? `← ${def.sign}` : def.sign, pos: new THREE.Vector3(alongX ? off : mid, spotY, alongX ? mid : off) };
    if (space === 'service' || space === 'salon') spot.i18n = 'street';
    hotspots.push(spot);
  }
  DOORS.forEach(doorway);
  // Главная дверь (сама она в showroom.js): метки по обе стороны. Метка у въезда в переулок видна издалека —
  // по ней его находят, выйдя на улицу; метки самих дверей переулка появляются, только когда до него дошли.
  hotspots.push(
    { type: 'portal', space: 'hall', door: 'main', name: '', i18n: 'street', arrow: false, pos: new THREE.Vector3(MAIN_DOOR.x, 2.35, -0.1) },
    { type: 'portal', space: 'street', door: 'main', name: '← Abozor Premium', pos: new THREE.Vector3(MAIN_DOOR.x, 2.5, 1.0) },
    { type: 'portal', space: 'street', door: 'alley', name: 'Toyota Service · Toyota Salon', maxD: 60, pos: new THREE.Vector3((ALLEY.x0 + ALLEY.gapX) / 2, 3.1, 0.2) },
  );

  // ---------- Переулок за восточным углом Abozor: слева его стена, прямо Toyota Service, справа Toyota Salon ----------
  // С улицы сюда ведёт проезд между Abozor и Toyota Salon; всё стоит на настоящих местах, затемнения нет.
  {
    const g = groups.street;
    const { x0, gapX, x1, z0: zs, z1: zn } = ALLEY;
    const L = x1 - x0, cx = (x0 + x1) / 2, cz = (zs + zn) / 2;
    const merged = (geos, m) => {
      const o = new THREE.Mesh(mergeGeometries(geos), m);
      g.add(o);
      return o;
    };

    // земля: асфальт проезда и переулка, тротуары с бордюром по краям, прерывистая разметка
    const [d0, d1] = [x0 + 1.5, gapX - 1.5], r0 = cz - 2.5, r1 = cz + 2.5; // края асфальта
    merged([groundGeo(x0, r0, x1, r1, 0, 4), groundGeo(d0, r1, d1, ROAD.parking, -0.005, 4)], asphaltMat);
    const top = 0.08;
    merged([
      groundGeo(x0, zs, x1, r0, top), // вдоль Toyota Service
      groundGeo(x0, r1, d0, 0.1, top), // вдоль стены Abozor
      groundGeo(d1, r1, gapX, 0.1, top), // вдоль торца Toyota Salon
      groundGeo(gapX, r1, x1, zn, top),
    ], pavingMat);
    const kerb = std(0xb9b6b0, 0.8);
    merged([
      boxGeo(L, 0.16, 0.14, cx, 0.02, r0 - 0.07),
      boxGeo(x1 - d1, 0.16, 0.14, (d1 + x1) / 2, 0.02, r1 + 0.07),
      boxGeo(d0 - x0, 0.16, 0.14, (x0 + d0) / 2, 0.02, r1 + 0.07),
      ...[d0 - 0.07, d1 + 0.07].map((x) => boxGeo(0.14, 0.16, 0.1 - r1, x, 0.02, (0.1 + r1) / 2)),
      ...[[x0, d0], [d1, gapX]].map(([a, b]) => boxGeo(b - a, 0.16, 0.14, (a + b) / 2, 0.02, 0.1)),
    ], kerb);
    const paint = new THREE.MeshBasicMaterial({ color: 0xd9d9d6 });
    const dashes = [];
    for (let x = gapX + 0.6; x < x1 - 1.5; x += 3.2) dashes.push(groundGeo(x, cz - 0.07, x + 1.6, cz + 0.07, 0.012));
    merged(dashes, paint);

    // восточная стена Abozor (сама стена — в showroom.js): светлый пояс заворачивает с фасада, над воротами — вывеска
    box(0.1, 0.9, 28.5, std(0xb9b6b0, 0.75), x0 + 0.05, 6.45, -14.0, g);
    const word = T.wordmarkTexture({ size: 220, text: '#f2f2f0' });
    plane(1.05 * word.aspect, 1.05, new THREE.MeshBasicMaterial({ map: word.texture, transparent: true }), x0 + 0.05, 7.95, -12.9, g, 0, Math.PI / 2);

    // северная сторона: Toyota Service — серые панели, высокие окна, красная полоса, столбики у ворот
    box(L - 0.04, 6.6, 10, std(0x9a9ea4, 0.85), cx + 0.02, 3.3, zs - 5, g);
    const seams = [];
    for (let x = x0 + 3; x < x1 - 1; x += 3) if (x < x0 + 10.5 || x > x0 + 16) seams.push(boxGeo(0.03, 6.2, 0.02, x, 3.1, zs + 0.01));
    seams.push(boxGeo(L, 0.03, 0.02, cx, 4.35, zs + 0.01), boxGeo(L, 0.35, 0.05, cx, 0.17, zs + 0.03));
    merged(seams, std(0x6f7379, 0.8));
    const win = std(0x1d2a33, 0.08, 0.8, { envMap: skyEnv });
    const wins = [3.6, 7.2, 20, 23.6, 27.2, 30.8];
    merged(wins.map((x) => boxGeo(2.6, 1.2, 0.04, x0 + x, 3.0, zs + 0.04)), frameMat);
    merged(wins.map((x) => new THREE.PlaneGeometry(2.45, 1.05).translate(x0 + x, 3.0, zs + 0.09)), win);
    const red = std(TOYOTA_RED, 0.5);
    box(L, 0.2, 0.08, red, cx, 6.4, zs + 0.03, g);
    plane(7, 7 * (160 / 1024), textSign('Toyota Service', 7), x0 + 13.2, 5.5, zs + 0.05, g);
    const hazard = std(0xe0a526, 0.6);
    for (const x of [10.55, 15.85]) {
      box(0.2, 1.1, 0.2, hazard, x0 + x, 0.62, zs + 0.3, g);
      solid(x0 + x, zs + 0.3, 0.12, 0.12, 1.2);
    }
    // напротив проезда — указатель для тех, кто заходит с улицы: ворота сервиса правее
    plane(3.4, 3.4 * (160 / 1024), textSign('Service  →', 3.4, { bg: '#c8102e', color: '#ffffff', size: 84 }), x0 + 3.6, 4.95, zs + 0.05, g);

    // южная сторона: Toyota Salon — стеклянный павильон: витрины в переулок, в проезд и на главную улицу
    const gx = x1 - 3, D = -zn, wall = 0.02; // gx — где кончается стекло и начинается глухая часть
    const room = std(0xe4e2de, 0.9, 0, { emissive: 0xfff6ea, emissiveIntensity: 0 });
    const floor = std(0xc9c6c0, 0.25, 0.1, { emissive: 0xfff6ea, emissiveIntensity: 0 });
    evening.push((k) => { room.emissiveIntensity = 0.45 * k; floor.emissiveIntensity = 0.25 * k; });
    merged([groundGeo(gapX, zn, gx, 0, top + 0.02)], floor);
    plane(gx - gapX, D, room, (gapX + gx) / 2, 4.24, zn / 2, g, Math.PI / 2);
    plane(D, 4.3, room, gx - wall, 2.15, zn / 2, g, 0, -Math.PI / 2);
    plane(D, 0.25, red, gx - wall - 0.02, 3.3, zn / 2, g, 0, -Math.PI / 2);
    const leds = [];
    for (const z of [-6.2, -3.95, -1.7]) leds.push(boxGeo(gx - gapX - 3, 0.03, 0.1, (gapX + gx) / 2, 4.21, z));
    merged(leds, new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    car(g, 'camry', '#7a1f24', 4.63, 1.78, x0 + 10.3, -3.5, 1.95, { block: false, y: top + 0.02 });
    car(g, 'camry', '#f2f2f0', 4.89, 1.84, x0 + 20.2, -3.9, -1.95, { block: false, y: top + 0.02 });
    car(g, 'bz4x', '#9fa3a8', 4.69, 1.86, x0 + 27.4, -4.1, -1.2, { block: false, y: top + 0.02 });
    const pane = std(0x9fb4c2, 0.05, 0.7, { transparent: true, opacity: 0.16, depthWrite: false, envMap: skyEnv, side: THREE.DoubleSide, forceSinglePass: true });
    plane(gx - gapX, 4.3, pane, (gapX + gx) / 2, 2.15, zn, g, 0, Math.PI);
    plane(gx - gapX, 4.3, pane, (gapX + gx) / 2, 2.15, 0, g);
    plane(D, 4.3, pane, gapX, 2.15, zn / 2, g, 0, -Math.PI / 2);
    const bars = [];
    for (let x = gapX; x <= gx + 0.01; x += (gx - gapX) / 9) {
      if (!(x > x0 + 11.4 && x < x0 + 15.0)) bars.push(boxGeo(0.08, 4.3, 0.12, x, 2.15, zn)); // здесь дверь
      bars.push(boxGeo(0.08, 4.3, 0.12, x, 2.15, 0));
    }
    for (const z of [zn / 3, (zn * 2) / 3]) bars.push(boxGeo(0.12, 4.3, 0.08, gapX, 2.15, z));
    for (const z of [zn, 0]) bars.push(boxGeo(gx - gapX, 0.16, 0.13, (gapX + gx) / 2, 0.12, z));
    bars.push(boxGeo(0.13, 0.16, D, gapX, 0.12, zn / 2));
    merged(bars, frameMat);
    const white = std(0xecebe7, 0.6);
    merged([
      boxGeo(3, 4.4, D, gx + 1.5, 2.2, zn / 2), // глухая часть
      boxGeo(x1 - gapX + 0.3, 1.3, D + 0.3, (gapX + x1) / 2, 5.05, zn / 2), // фриз и крыша
    ], white);
    box(x1 - gapX + 0.34, 0.14, D + 0.34, red, (gapX + x1) / 2, 4.33, zn / 2, g);
    const sign = textSign('Toyota Salon', 6.4), sh = 160 / 1024;
    plane(6.4, 6.4 * sh, sign, x0 + 13.2, 5.05, zn - 0.18, g, 0, Math.PI);
    plane(6.4, 6.4 * sh, sign, x0 + 13.2, 5.05, 0.18, g);
    plane(5.6, 5.6 * sh, sign, gapX - 0.18, 5.05, zn / 2, g, 0, -Math.PI / 2);

    // дальний конец переулка: забор, за ним дома; дома есть и за Toyota Service
    box(0.25, 2.2, zn - zs, std(0x6b6e73, 0.85), x1 + 0.12, 1.1, cz, g);
    const city = [
      [x1 + 17, cz - 3, 14, 18, 16, 3, '#c2b59f'],
      [x1 + 12, zs - 26, 16, 24, 14, 2, '#d8d2c6'],
      [x0 + 12, zs - 26, 18, 16, 12, 1, '#cbbfa9'],
      [x0 + 32, zs - 30, 14, 22, 12, 6, '#cfc6b6'],
    ];
    for (const [x, z, w, h, d, seed, base] of city) {
      const map = T.windowsTexture(seed, { base });
      const lit = T.litWindowsTexture(seed);
      map.repeat.set(w / 24, h / 48);
      lit.repeat.set(w / 24, h / 48);
      const m = std(0xffffff, 0.9, 0, { map, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0 });
      evening.push((k) => { m.emissiveIntensity = 1.5 * k * k; });
      box(w, h, d, m, x, h / 2, z, g);
    }

    // фонари: вечером горят
    const head = new THREE.MeshBasicMaterial({ color: 0x9aa0a6, toneMapped: false });
    const halo = new THREE.SpriteMaterial({ map: T.glowTexture(), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const day = new THREE.Color(0x9aa0a6), eve = new THREE.Color(2.6, 2.1, 1.5);
    evening.push((k) => { head.color.lerpColors(day, eve, k); halo.opacity = 0.85 * k; });
    const poles = [], heads = [];
    for (const [x, z, s] of [[19, zs + 1.7, 1], [30, zs + 1.7, 1], [20.5, zn - 1.7, -1], [31.5, zn - 1.7, -1]]) {
      poles.push(boxGeo(0.1, 4.6, 0.1, x0 + x, 2.3, z), boxGeo(0.08, 0.08, 0.7, x0 + x, 4.6, z + s * 0.35));
      heads.push(boxGeo(0.3, 0.08, 0.5, x0 + x, 4.54, z + s * 0.75));
      const glow = new THREE.Sprite(halo);
      glow.position.set(x0 + x, 4.5, z + s * 0.75);
      glow.scale.set(2.2, 2.2, 1);
      g.add(glow);
      solid(x0 + x, z, 0.08, 0.08, 4.6);
    }
    merged(poles, frameMat);
    merged(heads, head);
    // припаркованная машина у дальнего конца
    car(g, 'camry', '#1b1d21', 4.89, 1.84, x0 + 29, r0 + 1.1, Math.PI / 2, { sky: true });
  }

  // ---------- Помещения ----------
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const ceilMat = std(0x1c1e22, 0.95);

  function room(id, title, { floor, floorRough, wall }) {
    const R = ROOMS[id], W = R.maxX - R.minX, D = R.maxZ - R.minZ, cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
    const g = groups[id];
    const wallMat = std(wall, 0.92);
    plane(W, D, std(floor, floorRough, 0.15), cx, 0, cz, g, -Math.PI / 2);
    plane(W, R.H, wallMat, cx, R.H / 2, R.minZ, g);
    plane(W, R.H, wallMat, cx, R.H / 2, R.maxZ, g, 0, Math.PI);
    plane(D, R.H, wallMat, R.minX, R.H / 2, cz, g, 0, Math.PI / 2);
    plane(D, R.H, wallMat, R.maxX, R.H / 2, cz, g, 0, -Math.PI / 2);
    plane(W, D, ceilMat, cx, R.H, cz, g, Math.PI / 2);
    for (let z = R.minZ + 2; z < R.maxZ - 1; z += 3.2) box(W - 3, 0.04, 0.14, ledMat, cx, R.H - 0.04, z, g);
    // большая вывеска на дальней стене
    plane(8, 8 * (160 / 1024), textSign(title, 8, { size: 86, spacing: 12 }), R.maxX - 0.04, R.H - 1.3, cz, g, 0, -Math.PI / 2);
    return { g, R, cx, cz, W, D };
  }

  // Салон: светлый пол, красная полоса, три машины, стойка администратора
  {
    const { g, R, cz, D } = room('salon', 'Toyota Salon', { floor: 0xc9c6c0, floorRough: 0.14, wall: 0xe4e2de });
    plane(D, 0.3, std(TOYOTA_RED, 0.5), R.maxX - 0.03, 2.55, cz, g, 0, -Math.PI / 2);
    car(g, 'camry', '#f2f2f0', 4.89, 1.84, R.minX + 8.6, -3.4, -1.15);
    car(g, 'bz4x', '#9fa3a8', 4.69, 1.86, R.minX + 8.6, -10.6, -1.95);
    car(g, 'camry', '#7a1f24', 4.63, 1.78, R.minX + 15.0, -7.0, -Math.PI / 2);
    const desk = std(0xf6f5f2, 0.4);
    box(2.4, 1.05, 0.8, desk, R.minX + 4.0, 0.525, R.minZ + 1.6, g);
    box(2.42, 0.1, 0.82, std(TOYOTA_RED, 0.45), R.minX + 4.0, 0.8, R.minZ + 1.6, g);
    solid(R.minX + 4.0, R.minZ + 1.6, 1.2, 0.4, 1.1);
  }

  // Сервис: серый пол, разметка постов, два подъёмника (на одном машина), шкафы с инструментом и стопки шин
  {
    const { g, R } = room('service', 'Toyota Service', { floor: 0x55585d, floorRough: 0.45, wall: 0x8e9298 });
    const yellow = new THREE.MeshBasicMaterial({ color: 0xd9a92b });
    const post = std(TOYOTA_RED, 0.5, 0.3);
    const steel = std(0x2a2c30, 0.4, 0.7);
    for (const z of [-4.4, -13.6]) {
      const x = R.minX + 10;
      for (const s of [-1, 1]) {
        box(6.4, 0.012, 0.12, yellow, x, 0.012, z + s * 2.3, g);
        box(0.12, 0.012, 4.72, yellow, x + s * 3.2, 0.012, z, g);
        box(0.28, 3.4, 0.28, post, x, 1.7, z + s * 1.45, g);
        solid(x, z + s * 1.45, 0.16, 0.16, 3.4);
      }
      const armY = z === -4.4 ? 1.62 : 0.14;
      for (const s of [-1, 1]) for (const e of [-1, 1]) box(1.5, 0.09, 0.14, steel, x + e * 0.75, armY, z + s * 0.75, g);
      for (const s of [-1, 1]) box(0.14, 0.09, 0.8, steel, x, armY, z + s * 1.05, g);
    }
    car(g, 'camry', '#e9e9e7', 4.89, 1.84, R.minX + 10, -4.4, Math.PI / 2, { y: 1.66 });
    const cab = std(0xb5232c, 0.45, 0.35);
    for (let z = R.minZ + 2; z <= R.maxZ - 2; z += 1.5) {
      box(0.6, 1.1, 1.3, cab, R.maxX - 0.42, 0.55, z, g);
      box(0.64, 0.05, 1.34, steel, R.maxX - 0.42, 1.125, z, g);
    }
    solid(R.maxX - 0.42, (R.minZ + R.maxZ) / 2, 0.34, (R.maxZ - R.minZ) / 2 - 1.3, 1.15);
    const tyre = std(0x151517, 0.9);
    for (const x of [R.minX + 15.5, R.minX + 16.6, R.minX + 17.7]) {
      for (let k = 0; k < 4; k++) {
        const t = mesh(new THREE.TorusGeometry(0.3, 0.13, 10, 24), tyre, x, 0.14 + k * 0.25, R.minZ + 0.7, g);
        t.rotation.x = Math.PI / 2;
      }
      solid(x, R.minZ + 0.7, 0.45, 0.45, 1.1);
    }
    box(3.4, 0.08, 0.8, steel, R.minX + 5.5, 0.92, R.minZ + 0.5, g);
    for (const s of [-1.6, 1.6]) box(0.08, 0.9, 0.7, steel, R.minX + 5.5 + s, 0.45, R.minZ + 0.5, g);
    solid(R.minX + 5.5, R.minZ + 0.5, 1.7, 0.4, 0.96);
  }

  return {
    colliders,
    hotspots,
    picks,
    cars,
    doors,
    // Показывать только то место, где стоит посетитель. Переулок из зала не виден: он за глухой стеной,
    // а перед фасадом его частей нет. Проёмы зала с улицы видны сквозь витраж.
    show(space) {
      for (const [id, g] of Object.entries(groups)) g.visible = id === space || (id === 'hall' && space === 'street');
    },
    street: groups.street,
    setTime(k) {
      for (const f of evening) f(k);
    },
    update(dt, time, cam, space) {
      for (const d of doors) {
        if (d.space !== space) continue;
        const target = Math.hypot(cam.x - d.x, cam.z - d.z) < d.reach ? 1 : 0;
        const before = d.open;
        d.open += (target - d.open) * Math.min(1, dt * 2.4);
        if (Math.abs(target - d.open) < 0.002) d.open = target;
        if (d.open !== before) d.apply(d.open);
        if (d.lamp) d.lamp.visible = d.open !== before && time % 0.5 < 0.25;
      }
    },
  };
}
