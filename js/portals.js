// Ворота и двери в восточной стене зала, переулок за ней и два помещения в нём
// (по одну сторону Toyota Service, по другую Toyota Salon). Где что стоит и что с чем соединено — ALLEY, ROOMS и DOORS
// в layout.js. Переулок и сервис стоят на своих местах: с улицы в них входят и въезжают. Toyota Salon внутри — отдельно,
// далеко в стороне; в него и через восточную стену зала проходят через затемнение (main.js).
// Сам переулок, двор и задний проезд — в yard.js (по видео настоящего места). Помещения Toyota — заготовки: внутри съёмки не было.
import * as THREE from 'three';
import * as T from './textures.js';
import { ALLEY, DOORS, MAIN_DOOR, ROOMS, SERVICE } from './layout.js';
import { buildYard } from './yard.js';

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

export function buildPortals(scene, { buildCar, skyEnv, pavingMat, asphaltMat, mobile }) {
  const colliders = [];
  const hotspots = [];
  const picks = [];
  const cars = []; // машины на улице и в помещениях: модели подставит общий загрузчик в main.js
  const doors = [];
  const evening = []; // что меняется вечером: функции от k (0 — день, 1 — вечер)
  const groups = { hall: new THREE.Group() }, service = new THREE.Group(); // сервис рисуем вместе с улицей, когда туда есть взгляд
  service.visible = false;
  scene.add(groups.hall, service);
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
    const target = def.real ? def.space : spaceOf(def.pair);
    const w = to - from, mid = (from + to) / 2, alongX = wall === 'x';
    const g = new THREE.Group();
    g.position.set(alongX ? at : mid, 0, alongX ? mid : at);
    g.rotation.y = alongX ? (into * Math.PI) / 2 : into > 0 ? 0 : Math.PI;
    groups[space].add(g);
    const pick = { type: 'portal', door: def.id };

    if (!def.real) plane(w, h, new THREE.MeshBasicMaterial({ map: glimpse[target]() }), 0, h / 2, 0.03, g);
    const headH = kind === 'gate' ? 0.5 : 0.2;
    for (const s of [-1, 1]) box(0.16, h, 0.14, frameMat, s * (w / 2 + 0.08), h / 2, 0.09, g);
    box(w + 0.32, headH, kind === 'gate' ? 0.34 : 0.16, headMat, 0, h + headH / 2, kind === 'gate' ? 0.19 : 0.1, g);

    if (!def.noSign) {
      const sw = Math.min(Math.max(w + 0.3, 2.3), 3.8);
      const signY = h + headH + 0.38;
      box(sw + 0.08, sw * (160 / 1024) + 0.08, 0.05, frameMat, 0, signY, 0.05, g);
      plane(sw, sw * (160 / 1024), textSign(def.sign, sw), 0, signY, 0.095, g);
    }

    const d = { id: def.id, space, kind, real: !!def.real, x: alongX ? at : mid, z: alongX ? mid : at, open: 0, reach: kind === 'gate' ? 6.5 : 4, lamp: null };
    if (kind === 'gate') {
      // секционные электрические ворота: полотно уезжает вверх, под перемычку
      const tone = def.dark ? ['#2f323a', '#454954', '#16181c'] : ['#b9bdc3', '#e4e7ea', '#6b7076'];
      const slats = canvasTexture(64, 128, (c, cw, ch) => {
        c.fillStyle = tone[0];
        c.fillRect(0, 0, cw, ch);
        for (let y = 0; y < ch; y += 32) {
          c.fillStyle = tone[1];
          c.fillRect(0, y + 2, cw, 9);
          c.fillStyle = tone[2];
          c.fillRect(0, y + 28, cw, 4);
        }
      });
      slats.wrapS = slats.wrapT = THREE.RepeatWrapping;
      const rows = h / 1.2;
      slats.repeat.set(1, rows);
      const panel = plane(w, h, std(0xffffff, 0.45, 0.45, { map: slats, side: def.real ? THREE.DoubleSide : THREE.FrontSide }), 0, h / 2, 0.09, g);
      panel.userData.pick = pick;
      picks.push(panel);
      d.panel = panel;
      d.apply = (k) => {
        const s = 1 - 0.93 * k;
        panel.scale.y = s;
        panel.position.y = h - (h * s) / 2;
        slats.repeat.y = rows * s;
      };
      if (def.dark) { // светящиеся окошки в полотне: едут вверх вместе с ним
        const eye = new THREE.MeshBasicMaterial({ color: 0xdfe6f2, toneMapped: false });
        evening.push((k) => eye.color.setScalar(0.75 + 0.9 * k));
        for (const e of [-0.62, 0.62]) plane(0.42, 0.3, eye, e, -0.1, 0.012, panel);
      }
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
    if (space === 'salon') spot.i18n = 'street';
    hotspots.push(spot);
    if (def.real) hotspots.push({ type: 'portal', space, door: def.id, name: '', i18n: 'street', inside: true, pos: new THREE.Vector3(at - into * 0.5, h - 0.7, mid) }); // выход, если зашли внутрь
  }
  DOORS.forEach(doorway);
  // Главная дверь (сама она в showroom.js): метки по обе стороны. Метка у въезда в переулок видна издалека —
  // по ней его находят, выйдя на улицу; метки самих дверей переулка появляются, только когда до него дошли.
  hotspots.push(
    { type: 'portal', space: 'hall', door: 'main', name: '', i18n: 'street', arrow: false, pos: new THREE.Vector3(MAIN_DOOR.x, 2.35, -0.1) },
    { type: 'portal', space: 'street', door: 'main', name: '← Abozor Premium', pos: new THREE.Vector3(MAIN_DOOR.x, 2.5, 1.0) },
    { type: 'portal', space: 'street', door: 'alley', name: 'Toyota Service · Toyota Salon', maxD: 60, pos: new THREE.Vector3((ALLEY.x0 + ALLEY.gapX) / 2, 3.1, 0.2) },
  );

  // ---------- Переулок, двор и задний проезд ----------
  const yard = buildYard({ group: groups.street, car, box, plane, solid, textSign, buildCar, skyEnv, asphaltMat, pavingMat, frameMat, evening, mobile });

  // ---------- Помещения ----------
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const ceilMat = std(0x1c1e22, 0.95);

  // Сервис: свет ламп запечён в рисунок — бетон темнеет к стенам, стены — к полу и потолку, низ окрашен тёмным
  const css = (hex, k) => `rgb(${[16, 8, 0].map((s) => Math.min(255, Math.round(((hex >> s) & 255) * k)))})`;
  const speck = (c, w, h, n, a) => { for (let i = 0; i < n; i++) { const x = (i * 7919 + ((i * i) % 613)) % w, y = (i * 104729 + ((i * 37) % 911)) % h, r = 4 + ((i * 31) % 46); c.fillStyle = i % 2 ? `rgba(255,255,255,${a})` : `rgba(0,0,0,${a * 1.5})`; c.beginPath(); c.ellipse(x, y, r, r * (0.4 + (i % 5) * 0.12), i, 0, 7); c.fill(); } };
  function garageWall(hex) {
    const t = canvasTexture(1024, 640, (c, w, h) => {
      const m = h / 5; // пикселей в метре по высоте
      c.fillStyle = css(hex, 1.12); c.fillRect(0, 0, w, h);
      c.fillStyle = css(0x3c4047, 1); c.fillRect(0, h - 1.35 * m, w, 1.35 * m);
      c.fillStyle = '#c4202b'; c.fillRect(0, h - 1.43 * m, w, 0.08 * m);
      speck(c, w, h, 260, 0.004);
      for (let k = 0; k < 4; k++) { c.fillStyle = 'rgba(0,0,0,.32)'; c.fillRect(k * 256, 0, 3, h); c.fillStyle = 'rgba(255,255,255,.16)'; c.fillRect(k * 256 + 3, 0, 2, h); }
      const v = c.createLinearGradient(0, 0, 0, h);
      for (const [at, a] of [[0, 0.5], [0.12, 0.12], [0.35, 0], [0.7, 0.06], [0.93, 0.25], [1, 0.6]]) v.addColorStop(at, `rgba(8,10,14,${a})`);
      c.fillStyle = v; c.fillRect(0, 0, w, h);
    });
    t.wrapS = THREE.RepeatWrapping; t.anisotropy = 8;
    return t;
  }
  function garageFloor(hex, W, D, gate) { // gate — на каком метре от дальней стены стоят ворота: от них тянутся следы шин
    const t = canvasTexture(1408, 1024, (c, w, h) => {
      const X = w / W, Y = h / D;
      c.fillStyle = css(hex, 1.2); c.fillRect(0, 0, w, h);
      speck(c, w, h, 900, 0.014);
      for (let z = 2; z < D; z += 3.2) { const y = z * Y, b = c.createLinearGradient(0, y - 60, 0, y + 60); b.addColorStop(0, 'rgba(255,255,255,0)'); b.addColorStop(0.5, 'rgba(255,255,255,.13)'); b.addColorStop(1, 'rgba(255,255,255,0)'); c.fillStyle = b; c.fillRect(1.5 * X, y - 60, w - 3 * X, 120); }
      c.fillStyle = 'rgba(0,0,0,.4)';
      for (let x = 4.5; x < W; x += 4.5) c.fillRect(x * X, 0, 2, h);
      for (let z = 4; z < D; z += 4) c.fillRect(0, z * Y, w, 2);
      for (const [s, a, l] of [[-0.8, 0.1, 13], [0.8, 0.1, 13], [-0.62, 0.07, 9], [0.95, 0.07, 10]]) { const b = c.createLinearGradient(0, 0, l * X, 0); b.addColorStop(0, `rgba(0,0,0,${a * 2})`); b.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = b; c.fillRect(0, (gate + s) * Y - 6, l * X, 13); }
      for (const [x0, y0, x1, y1, len] of [[0, 0, 0, 1, D], [0, 1, 0, 0, D], [0, 0, 1, 0, W], [1, 0, 0, 0, W]]) { const k = 1.6 / len, b = c.createLinearGradient(x0 * w, y0 * h, (x0 + (x1 - x0) * k) * w, (y0 + (y1 - y0) * k) * h); b.addColorStop(0, 'rgba(0,0,0,.5)'); b.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = b; c.fillRect(0, 0, w, h); }
    });
    t.anisotropy = 16;
    return t;
  }

  function room(R, g, title, { floor, floorRough, wall, open = false }) {
    const W = R.maxX - R.minX, D = R.maxZ - R.minZ, cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
    const wallMat = std(wall, 0.92);
    const floorMat = std(floor, floorRough, 0.15);
    if (open) { // помещение на улице: солнце внутрь не попадает, светят лампы под потолком
      for (const [m, map, k] of [[wallMat, garageWall(wall), 0.42], [floorMat, garageFloor(floor, W, D, (open.gate[0] + open.gate[1]) / 2 - R.minZ), 0.34]]) {
        m.color.set(0xffffff); m.emissive.set(0xffffff);
        m.map = m.emissiveMap = map; m.emissiveIntensity = k;
      }
    }
    // развёртка стены в метрах: рисунок повторяется каждые 8 м, по высоте — от пола до потолка
    const inMetres = (o, w, y0, y1) => { const uv = o.geometry.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 8, (y0 + uv.getY(i) * (y1 - y0)) / R.H); };
    plane(W, D, floorMat, cx, open ? 0.006 : 0, cz, g, -Math.PI / 2);
    const long = [plane(W, R.H, wallMat, cx, R.H / 2, R.minZ, g), plane(W, R.H, wallMat, cx, R.H / 2, R.maxZ, g, 0, Math.PI)];
    if (open) for (const o of long) inMetres(o, W, 0, R.H);
    if (open) { // стена с проёмом ворот
      const [a, b] = open.gate, top = open.gateH, side = (z0, z1, y0, y1) => inMetres(plane(z1 - z0, y1 - y0, wallMat, R.minX, (y0 + y1) / 2, (z0 + z1) / 2, g, 0, Math.PI / 2), z1 - z0, y0, y1);
      side(R.minZ, a, 0, R.H); side(b, R.maxZ, 0, R.H); side(a, b, top, R.H);
    } else plane(D, R.H, wallMat, R.minX, R.H / 2, cz, g, 0, Math.PI / 2);
    const end = plane(D, R.H, wallMat, R.maxX, R.H / 2, cz, g, 0, -Math.PI / 2);
    if (open) inMetres(end, D, 0, R.H);
    plane(W, D, ceilMat, cx, R.H, cz, g, Math.PI / 2);
    for (let z = R.minZ + 2; z < R.maxZ - 1; z += 3.2) box(W - 3, 0.04, 0.14, ledMat, cx, R.H - 0.04, z, g);
    // большая вывеска на дальней стене
    plane(8, 8 * (160 / 1024), textSign(title, 8, { size: 86, spacing: 12 }), R.maxX - 0.04, R.H - 1.3, cz, g, 0, -Math.PI / 2);
    return { g, R, cx, cz, W, D };
  }

  // Салон: светлый пол, красная полоса, три машины, стойка администратора
  {
    const { g, R, cz, D } = room(ROOMS.salon, groups.salon, 'Toyota Salon', { floor: 0xc9c6c0, floorRough: 0.14, wall: 0xe4e2de });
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
    const { g, R } = room(SERVICE, service, 'Toyota Service', { floor: 0x55585d, floorRough: 0.45, wall: 0x8e9298, open: SERVICE });
    const yellow = new THREE.MeshBasicMaterial({ color: 0xd9a92b });
    const post = std(TOYOTA_RED, 0.5, 0.3);
    const steel = std(0x2a2c30, 0.4, 0.7);
    // первый подъёмник — за вторыми воротами, с машиной; второй — в глубине, прямо напротив въезда: на него можно заехать
    for (const [x, z, up] of [[R.minX + 8.5, -26.1, true], [R.minX + 15.2, -17.5, false]]) {
      for (const s of [-1, 1]) {
        box(6.4, 0.012, 0.12, yellow, x, 0.012, z + s * 2.3, g);
        box(0.12, 0.012, 4.72, yellow, x + s * 3.2, 0.012, z, g);
        box(0.28, 3.4, 0.28, post, x, 1.7, z + s * 1.45, g);
        solid(x, z + s * 1.45, 0.16, 0.16, 3.4);
      }
      const armY = up ? 1.62 : 0.1;
      for (const s of [-1, 1]) for (const e of [-1, 1]) box(1.5, 0.09, 0.14, steel, x + e * 0.75, armY, z + s * 0.75, g);
      for (const s of [-1, 1]) box(0.14, 0.09, 0.8, steel, x, armY, z + s * 1.05, g);
    }
    car(g, 'camry', '#e9e9e7', 4.89, 1.84, R.minX + 8.5, -26.1, Math.PI / 2, { y: 1.66 });
    const cab = std(0xb5232c, 0.45, 0.35);
    for (let z = R.minZ + 2; z <= R.maxZ - 2; z += 1.5) {
      box(0.6, 1.1, 1.3, cab, R.maxX - 0.42, 0.55, z, g);
      box(0.64, 0.05, 1.34, steel, R.maxX - 0.42, 1.125, z, g);
    }
    solid(R.maxX - 0.42, (R.minZ + R.maxZ) / 2, 0.34, (R.maxZ - R.minZ) / 2 - 1.3, 1.15);
    const tyre = std(0x151517, 0.9);
    for (const x of [R.minX + 14.5, R.minX + 15.6, R.minX + 16.7]) {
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
    group: (id) => groups[id],
    doors,
    // Показывать только то место, где стоит посетитель. Переулок из зала не виден: он за глухой стеной,
    // а перед фасадом его частей нет. Проёмы зала с улицы видны сквозь витраж.
    show(space) {
      if (space !== 'street') service.visible = false;
      for (const [id, g] of Object.entries(groups)) g.visible = id === space || (id === 'hall' && space === 'street');
    },
    street: groups.street,
    service,
    gate: doors.find((d) => d.real),
    yard,
    setTime(k) {
      for (const f of evening) f(k);
    },
    // car — машина в поездке: ворота сервиса открываются и ей
    update(dt, time, cam, space, car = null) {
      if (space === 'street') {
        yard.update(cam);
        // внутрь видно из переулка, когда ворота приоткрыты, и изнутри
        const g = doors.find((d) => d.real), inside = cam.x > SERVICE.minX - 0.6 && cam.x < SERVICE.maxX && cam.z > SERVICE.minZ && cam.z < SERVICE.maxZ;
        service.visible = inside || (g.open > 0.01 && cam.x > ALLEY.x0 - 2 && cam.x < SERVICE.maxX && cam.z < 6);
      }
      for (const d of doors) {
        if (d.space !== space) continue;
        const by = (p, r) => Math.hypot(p.x - d.x, p.z - d.z) < r, target = by(cam, d.reach) || (car && d.real && by(car, 15)) ? 1 : 0;
        const before = d.open;
        d.open += (target - d.open) * Math.min(1, dt * 2.4);
        if (Math.abs(target - d.open) < 0.002) d.open = target;
        if (d.open !== before) d.apply(d.open);
        if (d.lamp) d.lamp.visible = d.open !== before && time % 0.5 < 0.25;
      }
    },
  };
}
