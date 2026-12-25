// Виртуальный тест-драйв: камера, приборы и управление. Мест два: «двор» — тот же мир, где ходят пешком (переулок, улица,
// задний проезд с неровностями — маршрут ROUTE в layout.js), и «кольцо» — отдельная сцена с трассой.
// Расчёт движения — в drive-core.js. Модуль грузится только по кнопке «Тест-драйв».
import * as THREE from 'three';
import * as T from './textures.js';
import * as C from './drive-core.js';
import { BUMPS, HALL, ROUTE, STONE, STONES, TOYOTA, ALLEY } from './layout.js';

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
    scene.fog.color.lerpColors(fogColor[0], fogColor[1], k);
    scene.environmentIntensity = lerp(1, 0.75, k);
  });

  return { setNight: (k) => night.forEach((f) => f(k)) };
}

// ---------- Тест-драйв ----------

// yard: { scene, solids, prepare(camera) } — сцена сайта, предметы в ней и отбор видимого под нашу камеру
export function createDrive({ renderer, ui, skyTex, sound, t, yard }) {
  const $ = (s) => ui.querySelector(s);
  const camera = new THREE.PerspectiveCamera(60, 1, 0.1, 1500);
  const places = {
    ring() { const scene = new THREE.Scene(), track = C.makeTrack(); return { scene, track, world: buildWorld(scene, track, skyTex) }; },
    yard: () => ({ scene: yard.scene, track: C.makeRoute(ROUTE, { solids: yard.solids, bumps: BUMPS, stones: STONES, stone: STONE }), world: null }),
  };
  const built = {};
  let place = 'yard', scene = null, track = null, world = null;
  function go(name) {
    place = name;
    ({ scene, track, world } = built[name] ??= places[name]());
    scene.add(carRoot);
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
  const [x0, x1, z0, z1] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  const pad = place === 'yard' ? 9 : 14;
  map.setAttribute('viewBox', `${x0 - pad} ${z0 - pad} ${x1 - x0 + pad * 2} ${z1 - z0 + pad * 2}`);
  map.style.setProperty('--u', ((x1 - x0) / 340).toFixed(2)); // толщина линий одинаковая при любом размере трассы
  $('.dm-road').setAttribute('d', 'M' + track.pts.map((p) => `${p.x.toFixed(1)} ${p.z.toFixed(1)}`).join('L') + 'Z');
  const rect = (a, b, c, d) => `M${a} ${b}H${c}V${d}H${a}Z`;
  $('.dm-house').setAttribute('d', place === 'yard' ? rect(HALL.minX, HALL.minZ, HALL.maxX, HALL.maxZ) + rect(ALLEY.gapX, TOYOTA.service[0], ALLEY.x1, 0) : '');
  $('.dm-test').setAttribute('d', place === 'yard' ? `M${Math.max(...STONES.map((s) => s.x))} ${BUMPS.at(-1).z}H${BUMPS.at(-1).x}` : '');
  dot.setAttribute('r', 9 * ((x1 - x0) / 340));
  }

  let car = null, params = null, spec = null, model = null;
  let running = false, view = 0, camYaw = 0, roll = 0, pitch = 0, lastK = -1, engine = null;
  let override = null; // для автотестов
  let hood = { x: 1, y: 1.4 }; // место камеры «с капота» для выбранной машины
  let hintTimer = 0;
  let shownHud = '';

  // ----- управление -----
  const keys = new Set();
  const pads = { left: new Set(), right: new Set(), gas: new Set(), brake: new Set() };
  const clearInput = () => {
    keys.clear();
    for (const [name, set] of Object.entries(pads)) { set.clear(); $(`[data-pad="${name}"]`).classList.remove('on'); }
  };
  const KEYS = ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space'];
  addEventListener('keydown', (e) => {
    if (!running) return;
    if (KEYS.includes(e.code)) { e.preventDefault(); keys.add(e.code); }
    else if (e.code === 'KeyC' && !e.repeat) cycleView();
    else if (e.code === 'KeyR' && !e.repeat) reset();
  });
  addEventListener('keyup', (e) => {
    if (running && e.code === 'Space') e.preventDefault(); // чтобы пробел не «нажал» кнопку на экране
    keys.delete(e.code);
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
      brake: k('KeyS', 'ArrowDown', 'Space') || pads.brake.size ? 1 : 0,
      steer: (k('KeyA', 'ArrowLeft') || pads.left.size ? 1 : 0) - (k('KeyD', 'ArrowRight') || pads.right.size ? 1 : 0),
    };
  }

  function cycleView() {
    view = (view + 1) % 3;
  }

  function reset() {
    if (!car) return;
    const fresh = C.newCar(track, car.i);
    for (const k of ['time', 'lapFrom', 'lap', 'last', 'best', 'half']) fresh[k] = car[k];
    car = fresh;
    camYaw = car.yaw;
    roll = pitch = 0;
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
  function light({ k, env }) {
    if (k !== lastK) {
      lastK = k;
      world?.setNight(k);
      headlight.material.opacity = k * 0.55;
      headlight.visible = k > 0.01;
    }
    if (world) scene.environment = env; // во дворе свет и отражения ведёт сам сайт
  }

  // Всё готовим, пока экран закрыт: шейдеры и пробный кадр со всей трассой (иначе они собирались бы на ходу — рывками).
  async function warm() {
    const mine = model; // вышли из поездки, не дождавшись, — дальше не рисуем, чтобы трасса не мелькнула поверх зала
    if (place === 'yard') { // мир большой: смотрим на него с четырёх углов маршрута, как увидит водитель
      const n = track.pts.length, keep = [camera.position.clone(), camera.quaternion.clone()];
      yard.prepare(camera);
      try { await renderer.compileAsync(scene, camera); } catch (e) { console.warn('compile:', e); }
      for (const f of [0, 0.12, 0.2, 0.52, 0.66, 0.8, 0.97]) {
        if (model !== mine) return;
        const p = track.pts[Math.floor(f * n)];
        camera.position.set(p.x, 2, p.z);
        camera.lookAt(p.x + p.tx * 20, 1, p.z + p.tz * 20);
        camera.updateMatrixWorld();
        yard.prepare(camera);
        renderer.render(scene, camera);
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
  function clearDist(yaw, dist, dt, snap) {
    if (place !== 'yard') return dist;
    const cx = Math.cos(yaw), cz = Math.sin(yaw);
    let d = 1.5;
    while (d < dist && !ROUTE.blocks.some((b) => { const x = car.x - cx * (d + 0.3), z = car.z + cz * (d + 0.3); return x > b[0] && x < b[2] && z > b[1] && z < b[3]; })) d += 0.25;
    const want = Math.min(1, d / dist);
    reach = snap ? want : reach + (want - reach) * Math.min(1, dt * (want < reach ? 14 : 2.5));
    return dist * reach;
  }
  function pose(dt, input) {
    model?.motion?.drive(car.v*dt,car.steer);
    carRoot.position.set(car.x, Math.max(0, car.lift) * SHAKE, car.z);
    carRoot.rotation.y = car.yaw;
    const soft = Math.min(1, dt * 7);
    const lean = params.moto ? -clamp(Math.atan(car.accLat / 9.81), -0.6, 0.6) : clamp(car.accLat * 0.006, -0.055, 0.055);
    roll += (lean - roll) * soft;
    pitch += (clamp(car.accLong * 0.004, -0.04, 0.04) - pitch) * soft;
    body.rotation.set(roll - car.sway * SHAKE, 0, pitch + car.nod * SHAKE);
    tailMat.opacity = input.brake > 0 && car.v > 0.3 ? 1 : lastK * 0.45;
    tails.forEach((s) => (s.visible = tailMat.opacity > 0.01));
  }

  function aim(dt, snap) {
    const L = spec.L, H = spec.H;
    const narrow = camera.aspect < 1;
    camYaw = snap ? car.yaw : camYaw + wrap(car.yaw - camYaw) * Math.min(1, dt * 3.8);
    const fx = Math.cos(car.yaw), fz = -Math.sin(car.yaw);
    if (view === 2) { // с капота
      const { x, y } = hood;
      camera.position.set(car.x + fx * x, y, car.z + fz * x);
      camera.lookAt(car.x + fx * 24, y - 1.9, car.z + fz * 24);
    } else {
      const dist = clearDist(camYaw, (view === 0 ? L * 0.85 + 3.4 : L * 1.2 + 7.5) * (narrow ? 1.12 : 1), dt, snap);
      const up = (view === 0 ? H * 0.75 + 1.15 : H + 3.1) + (1 - (place === 'yard' ? reach : 1)) * 1.2; // ближе — значит, выше
      camera.position.set(car.x - Math.cos(camYaw) * dist, up, car.z + Math.sin(camYaw) * dist);
      camera.lookAt(car.x + fx * 3.2, H * 0.55, car.z + fz * 3.2);
    }
    const fov = (narrow ? 70 : 58) + 11 * Math.pow(Math.min(1, Math.abs(car.v) / 60), 1.4);
    if (Math.abs(camera.fov - fov) > 0.05) { camera.fov = fov; camera.updateProjectionMatrix(); }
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
    C.stepCar(car, input, dt, track, params);
    light(now);
    fit();
    pose(dt, input);
    aim(dt, false);
    const es = C.engineState(car.v, input.throttle, params);
    hud(es);
    if (!engine && sound.enabled) engine = sound.driveStart(spec.sound || null);
    engine?.set(es.rpm, input.throttle, Math.abs(car.v) / params.vmax, Math.max(car.hit, car.jolt));
    if (place === 'yard') yard.prepare(camera);
    renderer.render(scene, camera);
  }

  return {
    // root — готовая машина (группа с моделью), carSpec — её данные из data.js, now — { k, env } как в frame
    async show(root, carSpec, now, where = 'yard') {
      go(where);
      spec = carSpec;
      model = root;
      params = C.carParams(spec);
      car = C.newCar(track, -6); // в 12 м до стартовой черты
      const shadow = root.getObjectByName('shadow'); // тень лежит на дороге и не кренится вместе с кузовом
      model.userData.shadow = shadow;
      if (shadow) shadow.removeFromParent();
      hood = hoodPoint(root);
      if (shadow) { carRoot.add(shadow); shadow.updateMatrixWorld(true); }
      body.add(root);
      headlight.position.set(spec.L / 2 + 6, 0.05, 0);
      tails.forEach((s, i) => {
        s.position.set(-spec.L / 2 - 0.06, spec.H * 0.5, params.moto ? 0 : (i ? 1 : -1) * spec.W * 0.34);
        s.scale.setScalar(params.moto ? 0.28 : 0.42);
      });
      roll = pitch = 0;
      lastK = -1;
      view = 0;
      shownHud = '';
      override = null;
      carRoot.position.set(car.x, 0, car.z);
      carRoot.rotation.y = car.yaw;
      light(now);
      fit();
      aim(0, true);
      tails.forEach((s) => (s.visible = true));
      await warm();
    },
    start() {
      running = true;
      clearInput();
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
      carRoot.removeFromParent();
      if (model) {
        const shadow = model.userData.shadow;
        if (shadow) { carRoot.remove(shadow); shadow.geometry.dispose(); }
        body.remove(model);
        const { paints = [], lowers = [] } = model.userData;
        [...paints, ...lowers].forEach((m) => m.dispose());
        model = null;
      }
    },
    frame,
    cycleView,
    reset,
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
    autoSteer: (offset, ahead) => C.autoSteer(car, track, offset, ahead),
  };
}
