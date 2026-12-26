// Виртуальный тест-драйв: камера, приборы и управление. Мест два: «двор» — тот же мир, где ходят пешком (переулок, улица,
// задний проезд с неровностями — маршрут ROUTE в layout.js), и «кольцо» — отдельная сцена с трассой.
// Расчёт движения — в drive-core.js. Модуль грузится только по кнопке «Тест-драйв».
import * as THREE from 'three';
import * as T from './textures.js';
import * as C from './drive-core.js';
import { fieldFromScene, makeField, touchAll } from './drive-solid.js';
import { dressCar } from './drive-cabin.js';
import { buildStrobes } from './drive-strobe.js';
import { createKit } from './drive-kit.js';
import { createDriveFx } from './drive-fx.js';
import { createLamps } from './lamps4k.js';
import { setEnv4k, setStrip4k } from './car4k.js';
import { ALLEY, BUMPS, DOORS, EDGE, FURNITURE, HALL, MAIN_DOOR, RAISED, ROUTE, SERVICE, STONE, STONES, TOYOTA } from './layout.js';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const lerp = (a, b, k) => a + (b - a) * k;
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const rng = (seed) => {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
};
const timeText = (s) => (s === null || s === undefined ? '—' : `${Math.floor(s / 60)}:${(s % 60).toFixed(1).padStart(4, '0')}`);

// ---------- Геометрия вдоль трассы ----------

// Плоская лента между отступами offA (левее) и offB (правее) от оси. keep(s) — какие участки рисовать.
function ribbon(track, offA, offB, y, { vScale = 4, uScale = 1, keep, color } = {}) {
  const P = track.pts, n = P.length;
  const pos = [], uv = [], col = [], idx = [];
  const tint = new THREE.Color();
  for (let i = 0; i < n; i++) {
    const a = P[i], b = P[(i + 1) % n];
    const s0 = a.s, s1 = i + 1 < n ? b.s : track.length;
    if (keep && !keep(s0)) continue;
    const k = pos.length / 3;
    for (const [p, s] of [[a, s0], [b, s1]]) {
      pos.push(p.x + p.nx * offA, y, p.z + p.nz * offA, p.x + p.nx * offB, y, p.z + p.nz * offB);
      uv.push(0, s / vScale, uScale, s / vScale);
      if (color) { tint.set(color(s0)); col.push(tint.r, tint.g, tint.b, tint.r, tint.g, tint.b); }
    }
    idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  if (color) g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// Вертикальная полоса ограждения на отступе off.
function band(track, off, y0, y1) {
  const P = track.pts, n = P.length, pos = [], idx = [];
  for (let i = 0; i <= n; i++) {
    const p = P[i % n];
    pos.push(p.x + p.nx * off, y0, p.z + p.nz * off, p.x + p.nx * off, y1, p.z + p.nz * off);
    if (i < n) { const k = i * 2; idx.push(k, k + 2, k + 1, k + 2, k + 3, k + 1); }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function canvasTex(w, h, draw, repeat = true) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

// Коробка дома: окна повторяются по этажам и пролётам, крыша — гладкая.
function houseBox(w, h, d) {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.attributes.uv;
  for (let face = 0; face < 6; face++) {
    const top = face === 2 || face === 3;
    const su = (face < 2 ? d : w) / 14, sv = h / 48;
    for (let v = face * 4; v < face * 4 + 4; v++) {
      if (top) uv.setXY(v, 0.002, 0.002);
      else uv.setXY(v, uv.getX(v) * su, uv.getY(v) * sv);
    }
  }
  g.translate(0, h / 2, 0);
  return g;
}

function instances(geo, mat, list) {
  const m = new THREE.InstancedMesh(geo, mat, list.length);
  const o = new THREE.Object3D();
  list.forEach((it, i) => {
    o.position.set(it.x, it.y || 0, it.z);
    o.rotation.set(0, it.rot || 0, 0);
    o.scale.setScalar(it.scale || 1);
    o.updateMatrix();
    m.setMatrixAt(i, o.matrix);
  });
  m.computeBoundingSphere();
  return m;
}

// ---------- Мир ----------

function buildWorld(scene, track, skyTex) {
  const P = track.pts, n = P.length;
  const r = rng(77);
  const night = []; // функции, которые меняют яркость вечером: k = 0 день … 1 вечер

  const sky = new THREE.Mesh(new THREE.SphereGeometry(900, 24, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);

  const grass = canvasTex(256, 256, (g, w, h) => {
    g.fillStyle = '#7b7c66';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 2600; i++) {
      g.fillStyle = r() > 0.5 ? 'rgba(96,108,70,0.35)' : 'rgba(150,140,112,0.3)';
      g.fillRect(r() * w, r() * h, 2 + r() * 4, 2 + r() * 4);
    }
  });
  grass.repeat.set(90, 90);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(1800, 1800), new THREE.MeshStandardMaterial({ map: grass, roughness: 1 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.set(25, -0.03, -70);
  scene.add(ground);

  const flat = (geo, mat) => { const m = new THREE.Mesh(geo, mat); scene.add(m); return m; };
  const asphalt = T.asphaltTexture();
  flat(ribbon(track, C.ROAD.half, -C.ROAD.half, 0, { vScale: 5, uScale: 2.4 }), new THREE.MeshStandardMaterial({ map: asphalt, roughness: 0.82 }));
  const line = new THREE.MeshStandardMaterial({ color: 0xe9e9e2, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
  for (const side of [1, -1]) flat(ribbon(track, side * 5.55 + 0.08, side * 5.55 - 0.08, 0.006), line);
  flat(ribbon(track, 0.08, -0.08, 0.006, { keep: (s) => Math.floor(s / 4) % 2 === 0 }), line);

  // поребрик: на поворотах красно-белый, на прямых серый
  const bend = P.map((p, i) => { const q = P[(i + 6) % n], o = P[(i - 6 + n) % n]; return Math.abs(wrap(Math.atan2(q.tz, q.tx) - Math.atan2(o.tz, o.tx))) > 0.22; });
  const curbColor = (s) => (bend[Math.round((s / track.length) * n) % n] ? (Math.floor(s / 2) % 2 ? '#c62839' : '#f0f0ea') : '#b7b5ae');
  const curbMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.7 });
  flat(ribbon(track, C.ROAD.curb, C.ROAD.half, 0.03, { color: curbColor }), curbMat);
  flat(ribbon(track, -C.ROAD.half, -C.ROAD.curb, 0.03, { color: curbColor }), curbMat);
  const paving = new THREE.MeshStandardMaterial({ map: T.pavingTexture(), roughness: 0.9 });
  flat(ribbon(track, C.ROAD.wall + 1.6, C.ROAD.curb, 0.012, { vScale: 3 }), paving);
  flat(ribbon(track, -C.ROAD.curb, -C.ROAD.wall - 1.6, 0.012, { vScale: 3 }), paving);

  // ограждение
  const rail = new THREE.MeshStandardMaterial({ color: 0xaeb2b7, metalness: 0.85, roughness: 0.35, side: THREE.DoubleSide });
  const posts = [];
  for (const side of [1, -1]) {
    flat(band(track, side * C.ROAD.wall, 0.42, 0.72), rail);
    for (let i = 0; i < n; i += 2) posts.push({ x: P[i].x + P[i].nx * side * (C.ROAD.wall + 0.06), z: P[i].z + P[i].nz * side * (C.ROAD.wall + 0.06), rot: Math.atan2(-P[i].tz, P[i].tx) });
  }
  scene.add(instances(new THREE.BoxGeometry(0.1, 0.7, 0.1).translate(0, 0.35, 0), new THREE.MeshStandardMaterial({ color: 0x5b5f66, metalness: 0.7, roughness: 0.5 }), posts));

  // ---------- салон Abozor у стартовой прямой (справа по ходу) ----------
  const salon = new THREE.Group();
  const front = C.ROAD.wall + 7.5; // фасад смотрит на дорогу (в сторону −z)
  salon.position.set(42, 0, front);
  const box = (w, h, d, color, x, y, z, extra = {}) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshStandardMaterial({ color, roughness: 0.55, ...extra }));
    m.position.set(x, y, z);
    salon.add(m);
    return m;
  };
  box(46, 8.4, 11, 0x2b2d31, 0, 4.2, 5.6);
  box(47, 0.5, 12.4, 0xf1f1ee, 0, 8.65, 5.2);
  box(46.2, 0.22, 0.3, 0xc62839, 0, 5.35, 0);
  const glassTex = canvasTex(1024, 192, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#5d6f80');
    grd.addColorStop(1, '#2a333d');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#e9eef2';
    for (let x = 0; x <= w; x += 64) g.fillRect(x - 2, 0, 4, h);
    g.fillRect(0, h - 6, w, 6);
  }, false);
  const glassLit = canvasTex(1024, 192, (g, w, h) => {
    const grd = g.createLinearGradient(0, 0, 0, h);
    grd.addColorStop(0, '#fff3dd');
    grd.addColorStop(1, '#8a755c');
    g.fillStyle = grd;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#000';
    for (let x = 0; x <= w; x += 64) g.fillRect(x - 3, 0, 6, h);
  }, false);
  const glassMat = new THREE.MeshStandardMaterial({ map: glassTex, emissiveMap: glassLit, emissive: 0xffffff, emissiveIntensity: 0, metalness: 0.4, roughness: 0.12 });
  const glass = new THREE.Mesh(new THREE.PlaneGeometry(44, 4.9), glassMat);
  glass.position.set(0, 2.6, 0.05);
  glass.rotation.y = Math.PI;
  salon.add(glass);
  const word = T.wordmarkTexture({ size: 200 });
  const signH = 2.1;
  const sign = new THREE.Mesh(new THREE.PlaneGeometry(signH * word.aspect, signH), new THREE.MeshBasicMaterial({ map: word.texture, transparent: true, toneMapped: false }));
  sign.position.set(0, 6.95, 0.06);
  sign.rotation.y = Math.PI;
  salon.add(sign);
  scene.add(salon);
  night.push((k) => (glassMat.emissiveIntensity = k * 0.9));
  flat(new THREE.PlaneGeometry(50, 8).rotateX(-Math.PI / 2).translate(42, 0.02, front - 3.6), paving);

  // щит с названием в конце стартовой прямой
  const board = T.wordmarkTexture({ size: 200, bg: '#17181b' });
  const bw = 3 * board.aspect;
  const bill = new THREE.Group();
  const face = new THREE.Mesh(new THREE.PlaneGeometry(bw, 3), new THREE.MeshBasicMaterial({ map: board.texture, toneMapped: false }));
  face.position.y = 9.2; // выше деревьев и фонарных кронштейнов
  bill.add(face);
  for (const x of [-bw * 0.35, bw * 0.35]) {
    const leg = new THREE.Mesh(new THREE.BoxGeometry(0.3, 7.8, 0.3), rail);
    leg.position.set(x, 3.9, -0.2);
    bill.add(leg);
  }
  bill.position.set(166, 0, 8);
  bill.rotation.y = -Math.PI / 2 + 0.35;
  scene.add(bill);

  // ---------- старт: клетчатая черта и арка ----------
  const checker = canvasTex(256, 64, (g, w, h) => {
    for (let x = 0; x < 16; x++) for (let y = 0; y < 4; y++) { g.fillStyle = (x + y) % 2 ? '#111' : '#f4f4f0'; g.fillRect(x * 16, y * 16, 16, 16); }
  }, false);
  const startLine = new THREE.Mesh(new THREE.PlaneGeometry(C.ROAD.half * 2, 2.4), new THREE.MeshStandardMaterial({ map: checker, roughness: 0.7, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }));
  startLine.rotation.set(-Math.PI / 2, 0, Math.PI / 2);
  startLine.position.set(0, 0.009, 0);
  scene.add(startLine);
  const steel = new THREE.MeshStandardMaterial({ color: 0x25272b, metalness: 0.6, roughness: 0.4 });
  const arch = (w, h, d, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), steel); m.position.set(x, y, z); scene.add(m); };
  for (const z of [C.ROAD.wall + 0.3, -C.ROAD.wall - 0.3]) arch(0.4, 6.6, 0.4, 0, 3.3, z);
  arch(0.5, 1.5, C.ROAD.wall * 2 + 1, 0, 5.95, 0);
  const banner = new THREE.MeshBasicMaterial({ map: T.textSignTexture('ABOZOR PREMIUM  ·  TEST-DRIVE', { w: 2048, h: 176, bg: '#c62839', color: '#ffffff', size: 92, weight: 700 }), toneMapped: false });
  for (const [x, ry] of [[-0.27, -Math.PI / 2], [0.27, Math.PI / 2]]) {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(C.ROAD.wall * 2 - 0.4, 1.4), banner);
    m.position.set(x, 5.95, 0);
    m.rotation.y = ry;
    scene.add(m);
  }

  // ---------- город вокруг ----------
  const clearOfRoad = (x, z, d) => !P.some((p) => Math.hypot(p.x - x, p.z - z) < d);
  const reserved = (x, z, d) => (x > 14 - d && x < 70 + d && z > -d && z < front + 14 + d) || Math.hypot(x - 166, z - 8) < d + 8;
  const kinds = [
    { w: 16, h: 13, d: 12, base: '#cdbda3', seed: 3 },
    { w: 13, h: 22, d: 13, base: '#b9bdc2', seed: 9 },
    { w: 24, h: 9, d: 11, base: '#c79f86', seed: 15 },
  ];
  const placed = [], lists = kinds.map(() => []);
  const place = (x, z, rot, k) => {
    const K = kinds[k], half = Math.hypot(K.w, K.d) / 2;
    if (!clearOfRoad(x, z, C.ROAD.wall + 3 + half) || reserved(x, z, half)) return;
    if (placed.some((q) => Math.hypot(q.x - x, q.z - z) < q.half + half + 1)) return;
    placed.push({ x, z, half });
    lists[k].push({ x, z, rot });
  };
  for (const row of [0, 1]) {
    for (let i = row * 7; i < n; i += 13) {
      for (const side of [1, -1]) {
        const k = Math.floor(r() * kinds.length);
        const off = C.ROAD.wall + 11 + kinds[k].d / 2 + r() * 7 + row * 30;
        place(P[i].x + P[i].nx * side * off, P[i].z + P[i].nz * side * off, Math.atan2(-P[i].tz, P[i].tx), k);
      }
    }
  }
  for (let i = 0; i < 90; i++) { // дальний ряд вокруг кольца — силуэт города
    const a = (i / 90) * Math.PI * 2 + r() * 0.05;
    place(25 + Math.cos(a) * (255 + r() * 70), -75 + Math.sin(a) * (175 + r() * 70), r() * Math.PI, 1);
  }
  kinds.forEach((K, k) => {
    const lit = T.litWindowsTexture(K.seed);
    const mat = new THREE.MeshStandardMaterial({ map: T.windowsTexture(K.seed, { base: K.base }), emissiveMap: lit, emissive: 0xffffff, emissiveIntensity: 0, roughness: 0.85 });
    scene.add(instances(houseBox(K.w, K.h, K.d), mat, lists[k]));
    night.push((v) => (mat.emissiveIntensity = v * 0.85));
  });

  const trees = [], lamps = [], pools = [], glows = [];
  for (let i = 3; i < n; i += 5) {
    for (const side of [1, -1]) {
      const off = C.ROAD.wall + 2.6 + r() * 1.4;
      const x = P[i].x + P[i].nx * side * off, z = P[i].z + P[i].nz * side * off;
      if (r() < 0.25 || reserved(x, z, 1) || !clearOfRoad(x, z, C.ROAD.wall + 1.8)) continue;
      trees.push({ x, z, rot: r() * 6, scale: 0.75 + r() * 0.55 });
    }
  }
  scene.add(instances(new THREE.CylinderGeometry(0.16, 0.22, 1.4, 7).translate(0, 0.7, 0), new THREE.MeshStandardMaterial({ color: 0x6a4e35, roughness: 1 }), trees));
  scene.add(instances(new THREE.ConeGeometry(1.05, 5.2, 9).translate(0, 3.8, 0), new THREE.MeshStandardMaterial({ color: 0x35522f, roughness: 0.95, flatShading: true }), trees));

  for (let i = 5, k = 0; i < n; i += 17, k++) {
    const side = k % 2 ? 1 : -1, p = P[i];
    const x = p.x + p.nx * side * (C.ROAD.wall + 0.9), z = p.z + p.nz * side * (C.ROAD.wall + 0.9);
    const rot = Math.atan2(p.nz * side, -p.nx * side); // плечо фонаря смотрит на дорогу
    lamps.push({ x, z, rot });
    const hx = x - p.nx * side * 2.2, hz = z - p.nz * side * 2.2;
    glows.push(hx, 6.85, hz);
    pools.push({ x: hx, y: 0.04, z: hz });
  }
  const poleMat = new THREE.MeshStandardMaterial({ color: 0x3a3d42, metalness: 0.8, roughness: 0.4 });
  scene.add(instances(new THREE.CylinderGeometry(0.08, 0.13, 7, 8).translate(0, 3.5, 0), poleMat, lamps));
  scene.add(instances(new THREE.BoxGeometry(2.4, 0.1, 0.12).translate(1.15, 6.98, 0), poleMat, lamps));
  const headMat = new THREE.MeshBasicMaterial({ color: 0xdedbd2 });
  scene.add(instances(new THREE.BoxGeometry(0.55, 0.16, 0.34).translate(2.2, 6.9, 0), headMat, lamps));
  const glow = T.glowTexture();
  const dots = new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(glows, 3));
  const dotMat = new THREE.PointsMaterial({ map: glow, size: 4.2, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const dotPoints = new THREE.Points(dots, dotMat);
  scene.add(dotPoints);
  const poolMat = new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
  const poolMesh = instances(new THREE.PlaneGeometry(13, 13).rotateX(-Math.PI / 2), poolMat, pools);
  scene.add(poolMesh);
  night.push((k) => {
    headMat.color.set(k > 0.5 ? 0xfff0cf : 0xdedbd2);
    dotMat.opacity = k;
    poolMat.opacity = k * 0.42;
    dotPoints.visible = poolMesh.visible = k > 0.01;
  });

  const hemi = new THREE.HemisphereLight(0xf2f4f8, 0x55544a, 1.0);
  const sun = new THREE.DirectionalLight(0xfff2de, 1.6);
  sun.position.set(-30, 40, 45);
  scene.add(hemi, sun);
  scene.fog = new THREE.Fog(0xc9d8e4, 160, 650);
  const C0 = (h) => new THREE.Color(h);
  const hemiSky = [C0(0xf2f4f8), C0(0x8d9ee0)], sunColor = [C0(0xfff2de), C0(0x9fb6ff)], fogColor = [C0(0xc9d8e4), C0(0x222a48)];
  night.push((k) => {
    hemi.color.lerpColors(hemiSky[0], hemiSky[1], k);
    hemi.intensity = lerp(1.0, 0.8, k);
    sun.color.lerpColors(sunColor[0], sunColor[1], k);
    sun.intensity = lerp(1.6, 0.45, k);
    lights.power = sun.intensity;
    lights.fog.lerpColors(fogColor[0], fogColor[1], k);
    scene.fog.color.copy(lights.fog);
    scene.environmentIntensity = lerp(1, 0.75, k);
  });
  const lights = { sun, power: 1.6, fog: C0(0xc9d8e4) }; // это солнце и дымку поверх времени суток меняет погода

  return { lights, setNight: (k) => night.forEach((f) => f(k)) };
}

// ---------- Тест-драйв ----------

// yard: { scene, cars(), prepare(camera) } — сцена сайта, стоящие машины { root, spec } и отбор видимого под нашу камеру
export function createDrive({ renderer, ui, skyTex, sound, t, yard, weather, mobile = false, needSound }) {
  const $ = (s) => ui.querySelector(s);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
  const places = {
    ring() { const scene = new THREE.Scene(), track = C.makeTrack(); return { scene, track, world: buildWorld(scene, track, skyTex) }; },
    yard: () => ({ scene: yard.scene, track: C.makeRoute(ROUTE, { field: yardField(), bumps: BUMPS, stones: STONES, stone: STONE, raised: RAISED }), world: null }),
  };
  // Зал: стены берём из плана улицы, а мебель, колонны и оставшиеся машины — прямоугольниками. Свой план на каждую поездку:
  // часть машин на это время убрана с дороги (js/hall-exit.js).
  let hallField = null;
  function hallPlan() {
    hallField = makeField([HALL.minX - 0.6, HALL.minZ - 0.6, HALL.maxX + 0.6, 1.2]);
    yard.inHall().forEach(hallField.solid);
    hallField.measure();
  }
  // Препятствия двора — видимые сетки улицы (drive-solid.js), стоящие машины и закрытые двери. Главная дверь и ворота сервиса открываются сами.
  function yardField() {
    const list = yard.cars();
    yard.scene.updateMatrixWorld(true);
    const solids = list.filter((c) => c.sky).map(({ root, spec }) => {
      const e = root.matrixWorld.elements;
      return { type: 'box', x: e[12], z: e[14], hx: spec.L / 2, hz: spec.W / 2, rot: Math.atan2(-e[2], e[0]) };
    });
    const lines = DOORS.filter((d) => d.space === 'street' && !d.real).map((d) => [d.at, d.from, d.at, d.to]);
    return fieldFromScene(yard.scene, { bounds: [-125, -64, 155, 64], skip: [carRoot, ...list.map((c) => c.root), ...yard.opens], solids, lines, hall: [HALL.minX + 0.1, HALL.minZ + 0.1, HALL.maxX - 0.1, HALL.maxZ - 0.9] });
  }
  const built = {};
  let place = 'yard', scene = null, track = null, world = null;
  function go(name) {
    place = name;
    const seen = built[name];
    ({ scene, track, world } = built[name] ??= places[name]());
    if (name === 'yard') {
      if (!seen) track.outside = track.touch;
      hallPlan();
      track.touch = touchAll({ x0: -1e4, z0: -1e4, w: 1e5, h: 1e5, cell: 1, touch: track.outside }, hallField);
    }
    scene.add(carRoot);
    weather?.follow(scene, world?.lights ?? null);
    drawMap();
  }

  const carRoot = new THREE.Group(); // место и курс машины
  const body = new THREE.Group(); // крен и клевок кузова
  carRoot.add(body);

  const glow = T.glowTexture();
  const headlight = new THREE.Mesh(
    new THREE.PlaneGeometry(13, 8).rotateX(-Math.PI / 2),
    new THREE.MeshBasicMaterial({ map: glow, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }),
  );
  carRoot.add(headlight);
  const redDot = canvasTex(64, 64, (g) => {
    const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,90,80,1)');
    grd.addColorStop(0.35, 'rgba(255,20,20,0.6)');
    grd.addColorStop(1, 'rgba(255,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(0, 0, 64, 64);
  }, false);
  const tailMat = new THREE.SpriteMaterial({ map: redDot, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending });
  const tails = [new THREE.Sprite(tailMat), new THREE.Sprite(tailMat)];
  body.add(...tails);

  // ----- схема трассы на приборах -----
  const map = $('.drive-map');
  const dot = $('.dm-car');
  function drawMap() {
  const xs = track.pts.map((p) => p.x), zs = track.pts.map((p) => p.z);
  if (place === 'yard') for (const [a, b, c, d] of EDGE) { xs.push(a, c); zs.push(b, d); } // ездить можно по всему кварталу
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const pad = place === 'yard' ? 5 : 14;
  map.setAttribute('viewBox', `${x0 - pad} ${z0 - pad} ${x1 - x0 + pad * 2} ${z1 - z0 + pad * 2}`);
  map.style.setProperty('--u', ((x1 - x0) / 340).toFixed(2)); // толщина линий одинаковая при любом размере трассы
  $('.dm-road').setAttribute('d', 'M' + track.pts.map((p) => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join('L') + 'Z');
  const rect = (a, b, c, d) => `M${a} ${b}H${c}V${d}H${a}Z`;
  $('.dm-house').setAttribute('d', place === 'yard' ? rect(HALL.minX, HALL.minZ, HALL.maxX, HALL.maxZ) + rect(ALLEY.gapX, TOYOTA.service[0], ALLEY.x1, 0) : '');
  $('.dm-test').setAttribute('d', place === 'yard' ? `M${Math.max(...STONES.map((s) => s.x))} ${BUMPS.at(-1).z}H${BUMPS.at(-1).x}` : '');
  dot.setAttribute('r', 9 * ((x1 - x0) / 340));
  }

  let car = null, params = null, spec = null, model = null, motor = null;
  const VIEWS = ['near', 'cabin', 'hood', 'far'];
  const kit = createKit({ ui, t, siren: async () => sound.siren?.() ?? ((await needSound?.()) ? sound.siren() : null), strobes: () => strobes, flash: (on) => setStrobes(on), lit: () => blue });
  const fx = createDriveFx({ mobile });
  let lamps = null, beams = null, lit = false; // фары: beams — true | false — выбрал водитель, null — сами вечером
  let cabin = null, strobes = null, blue = false; // тонировка и салон, мигалки (включённые остаются и на следующей машине)
  // Вышли посреди загрузки — видеокарта ещё собирает эти шейдеры: освобождаем с запасом
  const later = (fn) => setTimeout(fn, 6000);
  let running = false, view = 'near', camYaw = 0, roll = 0, pitch = 0, lastK = -1, engine = null;
  let override = null; // для автотестов
  let hood = { x: 1, y: 1.4 }; // место камеры «с капота» для выбранной машины
  let hintTimer = 0;
  let shownHud = '';

  // ----- управление -----
  const keys = new Set();
  const pads = { left: new Set(), right: new Set(), gas: new Set(), brake: new Set(), hand: new Set() };
  const clearInput = () => {
    keys.clear();
    kit.release();
    for (const [name, set] of Object.entries(pads)) { set.clear(); $(`[data-pad="${name}"]`).classList.remove('on'); }
  };
  const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  addEventListener('keydown', (e) => {
    if (!running) return;
    if (KEYS.includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    else if (e.code === 'KeyC' && !e.repeat) cycleView();
    else if (e.code === 'KeyR' && !e.repeat) reset();
    else if (e.code === 'KeyB' && !e.repeat) setStrobes(!blue);
    else if (e.code === 'KeyL' && !e.repeat) setBeams(!lit);
    else if (!e.ctrlKey && !e.metaKey && !e.altKey) kit.key(e.code, true, e.repeat);
  });
  addEventListener('keyup', (e) => {
    if (running && e.code === 'Space') e.preventDefault(); // чтобы пробел не «нажал» кнопку на экране
    keys.delete(e.code);
    if (running) kit.key(e.code, false, false);
  });
  addEventListener('blur', clearInput);
  document.addEventListener('visibilitychange', clearInput);
  for (const [name, set] of Object.entries(pads)) {
    const el = $(`[data-pad="${name}"]`);
    el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      try { el.setPointerCapture(e.pointerId); } catch {}
      set.add(e.pointerId);
      el.classList.add('on');
    });
    const up = (e) => { set.delete(e.pointerId); if (!set.size) el.classList.remove('on'); };
    for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) el.addEventListener(type, up);
    el.addEventListener('contextmenu', (e) => e.preventDefault());
  }

  function readInput() {
    if (override) return override;
    const k = (...c) => c.some((x) => keys.has(x));
    return {
      throttle: k('KeyW', 'ArrowUp') || pads.gas.size ? 1 : 0,
      brake: k('KeyS', 'ArrowDown') || pads.brake.size ? 1 : 0,
      hand: k('Space') || pads.hand.size ? 1 : 0,
      steer: (k('KeyA', 'ArrowLeft') || pads.left.size ? 1 : 0) - (k('KeyD', 'ArrowRight') || pads.right.size ? 1 : 0),
    };
  }

  function cycleView(name) {
    view = VIEWS.includes(name) ? name : VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
    orbit.yaw = orbit.pitch = 0;
    ui.dataset.view = view;
    $('.dv-name').textContent = t('view_' + view);
  }
  function setStrobes(on) {
    blue = on;
    strobes?.set(on);
    $('[data-drive="strobe"]').setAttribute('aria-pressed', String(on));
    kit.paint();
  }
  // Фары. Пока водитель сам не нажал, включаются вечером
  function setBeams(on) { beams = on; shine(); }
  function shine(brake = false) {
    lit = beams ?? lastK > 0.45;
    lamps?.set(lit, Math.max(0, lastK), brake);
    headlight.material.opacity = lit ? 0.14 + 0.66 * Math.max(0, lastK) : 0;
    headlight.visible = lit;
    const b = $('[data-drive="lights"]');
    if (b.getAttribute('aria-pressed') !== String(lit)) b.setAttribute('aria-pressed', String(lit));
    const text = `${t(lit ? 'lampsOff' : 'lampsOn')} (L)`;
    if (b.title !== text) { b.title = text; b.setAttribute('aria-label', text); }
  }

  // ----- осмотр на 360°: тянем мышью или пальцем, колесо или щипок — ближе и дальше -----
  const orbit = { yaw: 0, pitch: 0, zoom: 1, idle: 9, pts: new Map(), pinch: 0 };
  const canvas = renderer.domElement;
  canvas.addEventListener('pointerdown', (e) => {
    if (!running) return;
    try { canvas.setPointerCapture(e.pointerId); } catch {}
    orbit.pts.set(e.pointerId, [e.clientX, e.clientY]);
    orbit.pinch = 0;
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = orbit.pts.get(e.pointerId);
    if (!running || !p) return;
    const dx = e.clientX - p[0], dy = e.clientY - p[1];
    p[0] = e.clientX; p[1] = e.clientY;
    orbit.idle = 0;
    if (orbit.pts.size > 1) { // щипок
      const [a, b] = [...orbit.pts.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (orbit.pinch) orbit.zoom = clamp((orbit.zoom * orbit.pinch) / Math.max(20, d), 0.6, 2.4);
      orbit.pinch = d;
      return;
    }
    const k = (view === 'cabin' ? 0.0032 : 0.0055) * (e.pointerType === 'touch' ? 1.35 : 1);
    orbit.yaw = view === 'cabin' ? clamp(orbit.yaw + dx * k, -2.7, 2.7) : wrap(orbit.yaw - dx * k);
    orbit.pitch = clamp(orbit.pitch + dy * k * (view === 'cabin' ? 1 : 0.8), -0.85, view === 'cabin' ? 0.7 : 1.15);
  });
  const drop = (e) => { orbit.pts.delete(e.pointerId); orbit.pinch = 0; };
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) canvas.addEventListener(type, drop);
  canvas.addEventListener('wheel', (e) => { if (running) { e.preventDefault(); orbit.zoom = clamp(orbit.zoom * Math.exp(e.deltaY * 0.001), 0.6, 2.4); } }, { passive: false });
  // Отпустили и поехали — взгляд сам возвращается вперёд. На стоящей машине остаётся, где оставили.
  function settle(dt) {
    if (orbit.pts.size) { orbit.idle = 0; return; }
    orbit.idle += dt;
    if (orbit.idle < 1.6 || Math.abs(car.v) < 1.5) return;
    const k = Math.exp(-dt * 3);
    orbit.yaw *= k; orbit.pitch *= k;
  }

  // Начали в зале: где стояла машина и выехала ли она уже на улицу
  let origin = null, left = false, inside = null;
  let roof = null, lastNow = null; // roof — примерка: «как будто под крышей» или «как будто на улице»
  const within = (x, z, m = 0) => x > HALL.minX + m && x < HALL.maxX - m && z > HALL.minZ + m && z < HALL.maxZ - m;
  const indoors = () => place === 'yard' && within(car.x, car.z, -0.2);
  const inService = () => place === 'yard' && car.x > SERVICE.minX + 1.2 && car.x < SERVICE.maxX && car.z > SERVICE.minZ && car.z < SERVICE.maxZ;
  // Под крышей зала и сервиса машина отражает лампы, а не небо, и солнце её не освещает
  function dress(now) {
    if (!indoors()) left = true;
    const hall = roof ?? (indoors() || inService());
    lastNow = now;
    if (hall === inside && !(hall && yard.env() !== shownEnv)) return;
    if (hall !== inside) {
      const k4 = model?.userData.k4;
      k4?.group.traverse((n) => { if (n.isMesh && n.name !== 'shadow') n.receiveShadow = place === 'yard' && !hall; });
    }
    inside = hall;
    shownEnv = null;
    lastK = -1;
    light(now);
  }
  function reset() {
    if (!car) return;
    const fresh = C.newCar(track, car.i);
    for (const k of ['time', 'lapFrom', 'lap', 'last', 'best', 'half']) fresh[k] = car[k];
    if (origin && (indoors() || !left)) Object.assign(fresh, origin); // ещё в зале — обратно на своё место
    car = fresh;
    camYaw = car.yaw;
    orbit.yaw = orbit.pitch = 0;
    roll = pitch = rev = 0;
  }

  // Высота кузова над точкой x (вдоль машины): луч сверху по самой модели. Машина в этот момент стоит в нуле.
  const ray = new THREE.Raycaster();
  function topAt(root, x, halfW) {
    let top = 0;
    for (const z of [0, -halfW, halfW]) {
      ray.set(new THREE.Vector3(x, 12, z), new THREE.Vector3(0, -1, 0));
      const hit = ray.intersectObject(root, true)[0];
      if (hit) top = Math.max(top, hit.point.y);
    }
    return top;
  }
  // Точка камеры «с капота»: перед лобовым стеклом, чуть выше самого высокого места впереди неё.
  function hoodPoint(root) {
    root.updateMatrixWorld(true);
    const moto = params.moto, L = spec.L;
    const x = moto ? -L * 0.02 : L * 0.27; // на мотоцикле — глазами ездока, руль впереди
    let y = 0;
    for (const dx of moto ? [0, 0.2, 0.4] : [0, L * 0.07, L * 0.14]) y = Math.max(y, topAt(root, x + dx, moto ? 0.12 : spec.W * 0.22));
    return { x, y: (y || spec.H * 0.7) + (moto ? 0.3 : 0.34) };
  }

  // День или вечер: мир, фары и карта отражений.
  let shownEnv = null;
  function light({ k, env }) {
    if (inside) env = yard.env() ?? env;
    if (env !== shownEnv) {
      shownEnv = env;
      if (model?.userData.k4) { setEnv4k(model.userData.k4, env, inside ? 1.1 : 1); if (cabin) cabin.tint.envMap = env; }
    }
    if (k !== lastK) {
      lastK = k;
      if (model?.userData.k4) setStrip4k(model.userData.k4, inside ? 1 : 0.2 * (1 - k)); // подсветка зала на улице не нужна
      world?.setNight(k);
      shine();
    }
    if (world) scene.environment = env; // во дворе свет и отражения ведёт сам сайт
  }

  function sky(dt) {
    if (!weather) return;
    weather.shelter(car, spec);
    const c = camera.position, roof = place === 'yard' && (within(c.x, c.z) || (c.x > SERVICE.minX && c.x < SERVICE.maxX && c.z > SERVICE.minZ && c.z < SERVICE.maxZ));
    weather.update(dt, c, { indoor: roof, inCar: view === 'cabin' && !params.moto, k: lastK, lights: world?.lights ?? null });
  }

  // Всё готовим, пока экран закрыт: шейдеры и пробный кадр со всей трассой (иначе они собирались бы на ходу — рывками).
  async function warm() {
    cabin.look(true); // и вид изнутри, и мигалки — тоже заранее
    strobes.set(true);
    try { await warmUp(); } finally { cabin?.look(view === 'cabin'); strobes?.set(blue); }
  }
  async function warmUp() {
    const mine = model; // вышли из поездки, не дождавшись, — дальше не рисуем, чтобы трасса не мелькнула поверх зала
    if (place === 'yard') { // мир большой: смотрим на него с четырёх углов маршрута, как увидит водитель
      const n = track.pts.length, keep = [camera.position.clone(), camera.quaternion.clone()];
      yard.prepare(camera);
      try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compile:', e); }
      if (inside) { // начинаем в зале: примеряем и уличный свет, иначе его шейдеры собирались бы рывком прямо в дверях
        renderer.render(scene, camera); await new Promise((r) => setTimeout(r, 60));
        roof = false;
        try {
          dress(lastNow);
          await renderer.compileAsync(scene, camera).catch((e) => console.warn('compile:', e));
          if (model === mine) { renderer.render(scene, camera); await new Promise((r) => setTimeout(r, 60)); }
        } finally { roof = null; if (model === mine) dress(lastNow); }
      }
      for (const f of [0, 0.12, 0.2, 0.52, 0.66, 0.8, 0.97]) {
        if (model !== mine) return;
        const p = track.pts[Math.floor(f * n)];
        camera.position.set(p.x, 2, p.z);
        camera.lookAt(p.x + p.tx * 20, 1, p.z + p.tz * 20);
        camera.updateMatrixWorld();
        yard.prepare(camera);
        renderer.render(scene, camera);
        if (f > 0.15) cabin.look(false);
        await new Promise((r) => setTimeout(r, 60));
      }
      if (model !== mine) return;
      camera.position.copy(keep[0]);
      camera.quaternion.copy(keep[1]);
      yard.prepare(camera);
      return;
    }
    try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compile:', e); }
    const culled = [];
    scene.traverse((o) => { if (o.frustumCulled) { culled.push(o); o.frustumCulled = false; } });
    for (let i = 0; i < 3 && model === mine; i++) { // видеокарта доделывает подготовку не сразу — даём ей несколько кадров
      renderer.render(scene, camera);
      await new Promise((r) => setTimeout(r, 120));
    }
    culled.forEach((o) => (o.frustumCulled = true));
  }

  // ----- кадр -----
  const SHAKE = 1.7; // неровности на экране чуть заметнее настоящих: телом их зритель не чувствует
  // Камера позади машины не должна смотреть сквозь дом или забор: подтягиваем её ближе.
  let reach = 1;
  // Проёмы, сквозь которые камера может смотреть: главная дверь и ворота сервиса
  const between = (a, b, at) => (a - at) * (b - at) < 0;
  const near = (f, x, z, m) => Math.abs(x - f[1]) < f[3] + m && Math.abs(z - f[2]) < f[4] + m;
  const ROOMS_IN = FURNITURE.filter(([n]) => n === 'кабинеты' || n === 'ворота'), POSTS = FURNITURE.filter(([n]) => /^колонна|^ёлка/.test(n));
  function blocked(x, z) {
    if (ROOMS_IN.some((f) => near(f, x, z, 0.25))) return true; // перегородки кабинетов
    if (!ROUTE.blocks.some((b) => x > b[0] && x < b[2] && z > b[1] && z < b[3])) { // камера на улице
      if (indoors() && z > 0.1) { const c = car.x + ((x - car.x) * -car.z) / (z - car.z); return Math.abs(c - MAIN_DOOR.x) > MAIN_DOOR.half - 0.25; }
      if (indoors()) return true;
      if (car.x > SERVICE.minX && car.z > SERVICE.minZ && car.z < SERVICE.maxZ) { const c = car.z + ((z - car.z) * (ALLEY.gapX - car.x)) / (x - car.x); return x > ALLEY.gapX || c < SERVICE.gate[0] + 0.2 || c > SERVICE.gate[1] - 0.2; }
      return false;
    }
    if (within(x, z, 0.35)) { // камера в зале
      if (!between(car.z, z, 0)) return !indoors();
      const c = car.x + ((x - car.x) * -car.z) / (z - car.z);
      return Math.abs(c - MAIN_DOOR.x) > MAIN_DOOR.half - 0.25;
    }
    if (Math.abs(x - MAIN_DOOR.x) < MAIN_DOOR.half - 0.25 && Math.abs(z) < 0.4) return false; // в самом проёме
    const gate = z > SERVICE.gate[0] + 0.2 && z < SERVICE.gate[1] - 0.2;
    if (x > SERVICE.minX + 0.2 && x < SERVICE.maxX - 0.3 && z > SERVICE.minZ + 0.3 && z < SERVICE.maxZ - 0.3) { // камера в сервисе
      if (car.x > SERVICE.minX) return false;
      const c = car.z + ((z - car.z) * (ALLEY.gapX - car.x)) / (x - car.x);
      return c < SERVICE.gate[0] + 0.2 || c > SERVICE.gate[1] - 0.2;
    }
    return !(gate && x > ALLEY.gapX - 0.4 && x < SERVICE.minX + 0.3);
  }
  function clearDist(yaw, dist, dt, snap) {
    if (place !== 'yard') return dist;
    const cx = Math.cos(yaw), cz = Math.sin(yaw);
    let d = 1.5;
    while (d < dist && !blocked(car.x - cx * (d + 0.3), car.z + cz * (d + 0.3))) d += 0.25;
    const want = Math.min(1, d / dist);
    reach = snap ? want : reach + (want - reach) * Math.min(1, dt * (want < reach ? 14 : 2.5));
    return dist * reach;
  }
  function pose(dt, input) {
    const rear = (car.reverse && car.v < 0 ? car.v : car.spin) * dt;
    model?.motion?.drive(car.v * dt, car.steer, rear);
    cabin.roll(car.v * dt, car.steer, rear);
    carRoot.position.set(car.x, Math.max(0, car.lift) * SHAKE, car.z);
    carRoot.rotation.y = car.yaw;
    const soft = Math.min(1, dt * 7);
    const lean = params.moto ? -clamp(Math.atan(car.accLat / 9.81), -0.6, 0.6) : clamp(car.accLat * 0.006, -0.055, 0.055);
    roll += (lean - roll) * soft;
    pitch += (clamp(car.accLong * 0.004, -0.04, 0.04) - pitch) * soft;
    body.rotation.set(roll - car.sway * SHAKE, 0, pitch + car.nod * SHAKE);
    const stops = ((input.brake > 0 || input.hand > 0) && car.v > 0.3) || (input.throttle > 0 && (car.v < -0.3 || input.brake > 0));
    if (lamps) shine(stops);
    else { tailMat.opacity = stops ? 1 : lit ? 0.45 : 0; tails.forEach((s) => (s.visible = tailMat.opacity > 0.01)); }
  }

  let rev = 0, headTurn = 0; // насколько камера «задним ходом»; куда повёрнута голова в повороте
  const spot = new THREE.Vector3(), look = new THREE.Vector3();
  function aim(dt, snap) {
    const L = spec.L, H = spec.H, narrow = camera.aspect < 1;
    if (snap) { rev = headTurn = 0; }
    else settle(dt);
    const back = car.v < -0.6 && car.reverse;
    rev += ((back ? 1 : 0) - rev) * (1 - Math.exp(-dt * (back ? 5 : 8)));
    camYaw = snap ? car.yaw : camYaw + wrap(car.yaw - camYaw) * (1 - Math.exp(-dt * 13)); // отставание камеры глаз принимает за запаздывание руля
    const fx = Math.cos(car.yaw), fz = -Math.sin(car.yaw), near = view === 'cabin' ? 0.05 : 0.1;
    let fov = (narrow ? 70 : 58) + 11 * Math.pow(Math.min(1, Math.abs(car.v) / 60), 1.4);
    const eyes = view === 'cabin' && !(rev > 0.5); // задом из салона ничего не видно: на это время — камера снаружи
    cabin.look(eyes);
    if (eyes || view === 'hood') {
      carRoot.updateMatrixWorld(true);
      if (eyes && !params.moto) spot.copy(cabin.eye).applyMatrix4(body.matrixWorld);
      else carRoot.localToWorld(spot.set(hood.x, hood.y, 0));
      headTurn += (clamp(car.yawRate * 0.22, -0.3, 0.3) - headTurn) * Math.min(1, dt * 5);
      camera.position.copy(spot);
      camera.rotation.set((eyes ? -0.1 : -0.08) - orbit.pitch * (eyes ? 1 : 0.6) + body.rotation.z * 0.5, car.yaw - Math.PI / 2 + orbit.yaw * (eyes ? 1 : -1) + headTurn, -body.rotation.x * 0.5, 'YXZ');
      fov = narrow ? 84 : eyes ? 66 : fov;
      fov = clamp(fov * (eyes ? 0.4 + 0.6 * orbit.zoom : 1), 34, 92);
    } else {
      const far = view === 'far', yaw = camYaw + orbit.yaw, side = Math.min(1, Math.abs(orbit.yaw) * 1.6);
      const want = (far ? L * 1.2 + 7.5 : L * 0.85 + 3.4) * (narrow ? 1.12 : 1) * orbit.zoom * (1 + 0.22 * rev);
      const dist = clearDist(yaw, want, dt, snap), eyeH = H * 0.55;
      const base = Math.atan2((far ? H + 3.1 : H * 0.75 + 1.15) - eyeH, far ? L * 1.2 + 7.5 : L * 0.85 + 3.4);
      const lift = clamp(base + orbit.pitch + 0.2 * rev + (1 - (place === 'yard' ? reach : 1)) * 0.3, -0.12, 1.45), flat = dist * Math.cos(lift - base);
      camera.position.set(car.x - Math.cos(yaw) * flat, Math.max(0.35, eyeH + dist * Math.tan(base) * Math.cos(lift - base) + dist * Math.sin(lift - base)), car.z + Math.sin(yaw) * flat);
      const ahead = lerp(3.2 * (1 - side), -L * 0.35, rev);
      camera.lookAt(look.set(car.x + fx * ahead, eyeH, car.z + fz * ahead));
    }
    if (Math.abs(camera.fov - fov) > 0.05 || camera.near !== near) { camera.fov = fov; camera.near = near; camera.updateProjectionMatrix(); }
  }

  const size = new THREE.Vector2();
  function fit() {
    renderer.getSize(size);
    const a = size.x / Math.max(1, size.y);
    if (Math.abs(camera.aspect - a) > 1e-4) { camera.aspect = a; camera.updateProjectionMatrix(); }
  }

  function hud(es) {
    const speed = Math.round(Math.abs(car.v) * 3.6);
    const lap = car.lapFrom === null ? null : car.time - car.lapFrom;
    const text = `${speed}|${es.gear}|${timeText(lap)}|${timeText(car.best)}|${car.lap}|${document.documentElement.lang}`;
    dot.setAttribute('cx', car.x.toFixed(1));
    dot.setAttribute('cy', car.z.toFixed(1));
    if (text === shownHud) return;
    shownHud = text;
    $('.ds-num').textContent = speed;
    $('.ds-gear').textContent = es.gear;
    $('.dl-now').textContent = `${t('lap')} ${car.lap + 1} · ${timeText(lap)}`;
    $('.dl-best').textContent = `${t('best')} · ${timeText(car.best)}`;
  }

  function frame(dt, now) {
    const input = readInput();
    track.grip = weather?.grip ?? 1; // мокро или снег — шины держат хуже
    C.stepCar(car, input, dt, track, params);
    dress(now);
    light(now);
    fit();
    pose(dt, input);
    strobes.tick(dt, lastK);
    aim(dt, false);
    const es = motor.step(dt, car.v, car.reverse ? input.brake : input.throttle, car.reverse ? 0 : car.spin);
    hud(es);
    cabin.update(car.steer, Math.round(Math.abs(car.v) * 3.6), es.rpm, es.gear, blue);
    if (!engine && sound.enabled) engine = sound.driveStart(spec.sound || null);
    const [wet, snow] = weather?.road ?? [0, 0];
    renderer.getSize(size);
    fx.update(dt, car, params, { wet, snow, night: Math.max(0, lastK), camera, height: size.y * renderer.getPixelRatio() });
    kit.inside(view === 'cabin' && !params.moto);
    engine?.set({ ...es, speed: Math.abs(car.v), hit: Math.max(car.hit, car.jolt), slide: Math.max(car.slide, clamp(Math.abs(car.accLat) / (params.grip * track.grip) - 0.85, 0, 0.15) * 4), wet, snow, burn: car.burn, skid: car.skid, inside: view === 'cabin' && !params.moto });
    if (place === 'yard') yard.prepare(camera);
    sky(dt);
    renderer.render(scene, camera);
  }

  return {
    // root — готовая машина (группа с моделью), carSpec — её данные из data.js, now — { k, env } как в frame
    // from — где машина стоит в зале { x, z, yaw, path }; без него поездка начинается на трассе
    async show(root, carSpec, now, where = 'yard', id = carSpec.id, from = null) {
      go(where);
      origin = where === 'yard' && from ? { x: from.x, z: from.z, yaw: from.yaw } : null;
      left = !origin;
      inside = null;
      $('.dm-exit').setAttribute('d', origin && from.path ? 'M' + from.path.map(([x, z]) => `${x.toFixed(1)} ${z.toFixed(1)}`).join('L') : '');
      spec = carSpec;
      model = root;
      params = C.carParams(spec);
      motor = C.makeEngine(params);
      car = Object.assign(C.newCar(track, -6), origin); // в 12 м до стартовой черты или там, где стоит в зале
      const shadow = root.getObjectByName('shadow'); // тень лежит на дороге и не кренится вместе с кузовом
      model.userData.shadow = shadow;
      if (shadow) shadow.removeFromParent();
      const k4 = root.userData.k4, hush = k4?.group.raycast;
      if (k4) k4.group.raycast = () => {}; // в зале нажатия по ней ловит лёгкая копия, а здесь лучи нужны
      hood = hoodPoint(root);
      if (k4) k4.group.raycast = hush;
      strobes = buildStrobes(root, spec, glow, { zones: kit.zones, shift: kit.shift(id) });
      kit.use(id, strobes.moto);
      lamps = k4 ? createLamps(k4, spec, { pool: false }) : null;
      cabin = dressCar(root, spec, id);
      body.add(strobes.group);
      carRoot.add(...strobes.pools);
      scene.add(fx.group);
      fx.clear();
      if (shadow) { carRoot.add(shadow); shadow.updateMatrixWorld(true); }
      body.add(root);
      headlight.position.set(spec.L / 2 + 6, 0.05, 0);
      tails.forEach((s, i) => {
        s.position.set(-spec.L / 2 - 0.06, spec.H * 0.5, params.moto ? 0 : (i ? 1 : -1) * spec.W * 0.34);
        s.scale.setScalar(params.moto ? 0.28 : 0.42);
      });
      roll = pitch = 0;
      shownEnv = null;
      lastK = -1;
      orbit.yaw = orbit.pitch = 0;
      orbit.zoom = 1;
      orbit.pts.clear();
      shownHud = '';
      override = null;
      carRoot.position.set(car.x, 0, car.z);
      carRoot.rotation.y = car.yaw;
      if (origin) { // за кормой стена или соседи: смотрим оттуда, где есть место; поедем — камера сама встанет сзади
        let top = -1;
        for (const a of [0, 0.5, -0.5, 1, -1, 1.6, -1.6, 2.3, -2.3, 2.8]) {
          let d = 1.5;
          const cx = Math.cos(car.yaw + a), cz = Math.sin(car.yaw + a);
          while (d < 8 && !blocked(car.x - cx * (d + 0.3), car.z + cz * (d + 0.3)) && !POSTS.some((f) => near(f, car.x - cx * d, car.z + cz * d, 0.35))) d += 0.5;
          const score = Math.min(d, 7) - Math.abs(a) * 0.8;
          if (score > top + 0.01) { top = score; orbit.yaw = a; }
        }
      }
      dress(now);
      light(now);
      fit();
      aim(0, true);
      sky(0);
      tails.forEach((s) => (s.visible = !lamps));
      await warm();
    },
    start() {
      running = true;
      clearInput();
      const yaw = orbit.yaw; // ракурс, выбранный для старта в тесноте
      cycleView(view);
      orbit.yaw = yaw;
      setStrobes(blue);
      ui.hidden = false;
      ui.dataset.place = place;
      $('.drive-car').textContent = `${spec.brand} ${spec.model}`;
      ui.classList.add('fresh'); // подсказка об управлении первые секунды
      clearTimeout(hintTimer);
      hintTimer = setTimeout(() => ui.classList.remove('fresh'), 7000);
    },
    stop() {
      running = false;
      clearInput();
      clearTimeout(hintTimer);
      ui.hidden = true;
      engine?.stop();
      engine = null;
      kit.stop();
      fx.clear();
      fx.group.removeFromParent();
      lamps?.dispose();
      lamps = null;
      weather?.shelter(null);
      weather?.follow(yard.scene);
      carRoot.removeFromParent();
      if (strobes) { strobes.group.removeFromParent(); strobes.pools.forEach((p) => p.removeFromParent()); later(strobes.dispose); strobes = null; }
      cabin?.undress?.();
      if (cabin) later(cabin.dispose);
      cabin = null;
      const gone = model;
      if (model) {
        const shadow = model.userData.shadow;
        if (shadow && model.userData.k4) model.userData.k4.group.add(shadow);
        else if (shadow) { carRoot.remove(shadow); shadow.geometry.dispose(); }
        body.remove(model);
        const { paints = [], lowers = [] } = model.userData;
        later(() => [...paints, ...lowers].forEach((m) => m.dispose()));
        model = null;
      }
      return gone; // машину «4K» сайт поставит обратно в зал
    },
    frame,
    cycleView,
    setStrobes, setBeams, kit, fx,
    get lamps() { return lamps; }, get lit() { return lit; }, get strobes() { return strobes; },
    get strobe() { return blue; },
    reset,
    toRoute() { origin = null; left = true; reset(); car = Object.assign(C.newCar(track, -6)); camYaw = car.yaw; }, // к старту маршрута в переулке
    get inHall() { return !!car && indoors(); },
    get hallField() { return hallField; },
    get ready() { return running; },
    get place() { return place; },
    root: carRoot,
    // ----- для автотестов -----
    get car() { return car; },
    get view() { return view; },
    get engine() { return engine; },
    get track() { return track; },
    get camera() { return camera; },
    get scene() { return scene; },
    get input() { return readInput(); },
    set input(v) { override = v; },
    autoDrive: (vmax, offset) => C.autoDrive(car, track, params, vmax, offset),
    get params() { return params; },
    get cabin() { return cabin; },
    orbit,
  };
}
