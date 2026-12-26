// Машина для поездки: чёрная тонировка всех стёкол, вид с места водителя и руль, который крутится.
// Модели в зале не трогаем: из общих вершин собираем свои наборы граней (они остаются в памяти и для следующей поездки).
import * as THREE from 'three';

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));

// Место водителя: eye — глаза [вперёд, вверх, вбок] в метрах (вбок: минус — слева), down — насколько опущен взгляд.
// tyre — колёса: где оси и какой радиус. wheel — руль модели: центр, радиус и наклон; его грани вырезаем и вращаем. own — салона у модели нет или он с дырами: ставим свой.
export const CABIN = {
  ram: { eye: [0.42, 1.57, -0.42], wheel: [0.877, 1.489, -0.387, 0.182, 0.29], tyre: [1.93, -1.79, 0.447] }, x7: {}, bmw5: { wheel: [0.363, 0.921, -0.403, 0.184, 0.49], tyre: [1.63, -1.4, 0.347] }, escalade: { eye: [0.16, 1.47, -0.42], wheel: [0.627, 1.352, -0.42, 0.16, 0.36], tyre: [1.7, -1.365, 0.418] }, g63: { wheel: [0.356, 1.284, -0.417, 0.202, 0.33], tyre: [1.52, -1.35, 0.427] },
  maybach: { own: true, opaque: true, tyre: [1.85, -1.525, 0.376] }, ghost: { eye: [-0.1, 1.22, 0.38] }, corniche: { eye: [-0.05, 1.2, 0.36] },
  e9: {}, moto: { tyre: [0.85, -0.87, 0.33, 0.31] }, mgls: { own: true, tyre: [1.69, -1.465, 0.423] }, gle: { own: true, tyre: [1.61, -1.39, 0.372] }, x5: { wheel: [0.37, 1.158, -0.394, 0.174, 0.43], tyre: [1.58, -1.39, 0.374] }, x6: { own: true, tyre: [1.59, -1.39, 0.412] }, defender: { own: true, tyre: [1.655, -1.36, 0.408] }, estate: { own: true, tyre: [1.565, -1.285, 0.326] },
  sclass: { wheel: [0.498, 0.927, -0.389, 0.178, 0.26], tyre: [1.71, -1.405, 0.352] }, bz4x: { wheel: [0.385, 1.03, -0.367, 0.178, 0.42], tyre: [1.42, -1.43, 0.378] }, lexus: { wheel: [0.49, 0.925, -0.385, 0.186, 0.27], tyre: [1.48, -1.38, 0.359] }, m8: { own: true, tyre: [1.57, -1.38, 0.352] }, camry: { wheel: [0.418, 0.828, -0.356, 0.212, 0.36], tyre: [1.39, -1.29, 0.322] },
};

const V = new THREE.Vector3(), M = new THREE.Matrix4();
const cuts = new Map(); // id машины и сетка → наборы граней
// Разложить грани сетки по корзинам: test(x, y, z центра в осях машины) → номер корзины. Вершины — общие.
// fits(корзина, x, y, z) — проверка каждой вершины: длинный треугольник днища с центром в колесе не должен крутиться вместе с ним.
function cut(o, inv, key, count, test, fits, rolls) {
  const g = o.geometry, name = `${key}:${g.uuid}`;
  if (cuts.has(name)) return cuts.get(name);
  const pos = g.attributes.position, idx = g.index, n = idx ? idx.count : pos.count, bins = Array.from({ length: count }, () => []);
  M.multiplyMatrices(inv, o.matrixWorld);
  const P = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { V.fromBufferAttribute(pos, i).applyMatrix4(M); V.toArray(P, i * 3); }
  for (let t = 0; t < n; t += 3) {
    const a = idx ? idx.getX(t) : t, b = idx ? idx.getX(t + 1) : t + 1, c = idx ? idx.getX(t + 2) : t + 2;
    let k = test((P[a * 3] + P[b * 3] + P[c * 3]) / 3, (P[a * 3 + 1] + P[b * 3 + 1] + P[c * 3 + 1]) / 3, (P[a * 3 + 2] + P[b * 3 + 2] + P[c * 3 + 2]) / 3);
    if (k && fits && ![a, b, c].every((v) => fits(k, P[v * 3], P[v * 3 + 1], P[v * 3 + 2]))) k = 0;
    bins[k].push(a, b, c);
  }
  if (rolls?.length && bins.slice(3).some((b) => b.length)) keepStill(P, idx ? idx.array : null, n, bins, rolls);
  const out = bins.map((list) => {
    if (!list.length) return null;
    const q = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(g.attributes)) q.setAttribute(k, v);
    q.setIndex(list);
    q.boundingSphere = g.boundingSphere?.clone() ?? null;
    return q;
  });
  cuts.set(name, out);
  return out;
}
// Что внутри колеса не крутится: куски днища и арок (деталь начинается в колесе, а продолжается снаружи) и тормозные суппорты
// (деталь сбоку от оси, и второй такой же в колесе нет — у спиц, гаек и шашек протектора всегда есть пары по кругу).
function keepStill(P, index, n, bins, rolls) {
  const up = new Uint32Array(P.length / 3).map((_, i) => i), weld = new Map(), at = (t) => (index ? index[t] : t);
  const root = (i) => { while (up[i] !== i) i = up[i] = up[up[i]]; return i; };
  const join = (a, b) => { a = root(a); b = root(b); if (a !== b) up[b] = a; };
  for (let i = 0; i < up.length; i++) { // одинаковые точки у колёс — одна точка
    const x = P[i * 3], y = P[i * 3 + 1], z = P[i * 3 + 2];
    if (!rolls.some((r) => Math.abs(x - r.x) < r.r * 1.3 && Math.abs(y - r.y) < r.r * 1.3 && z > r.z0 - 0.1 && z < r.z1 + 0.1)) continue;
    const id = (Math.round((x + 5) * 2000) * 16384 + Math.round((y + 1) * 2000)) * 16384 + Math.round((z + 2) * 2000);
    if (weld.has(id)) join(weld.get(id), i); else weld.set(id, i);
  }
  const all = new Map();
  for (let t = 0; t < n; t += 3) { join(at(t), at(t + 1)); join(at(t), at(t + 2)); }
  for (let t = 0; t < n; t += 3) { const k = root(at(t)); all.set(k, (all.get(k) || 0) + 1); }
  for (let b = 3; b < bins.length; b++) {
    const r = rolls[b - 3], list = bins[b], parts = new Map();
    for (let t = 0; t < list.length; t += 3) {
      const k = root(list[t]);
      let q = parts.get(k);
      if (!q) parts.set(k, (q = { count: 0, x0: 9, x1: -9, y0: 9, y1: -9, z0: 9, z1: -9 }));
      q.count++;
      for (let e = 0; e < 3; e++) { const i = list[t + e] * 3; q.x0 = Math.min(q.x0, P[i]); q.x1 = Math.max(q.x1, P[i]); q.y0 = Math.min(q.y0, P[i + 1]); q.y1 = Math.max(q.y1, P[i + 1]); q.z0 = Math.min(q.z0, P[i + 2]); q.z1 = Math.max(q.z1, P[i + 2]); }
    }
    for (const q of parts.values()) { q.d = Math.hypot((q.x0 + q.x1) / 2 - r.x, (q.y0 + q.y1) / 2 - r.y) / r.r; q.size = Math.hypot(q.x1 - q.x0, q.y1 - q.y0) / r.r; q.w = q.z1 - q.z0; }
    const still = new Set();
    for (const [k, q] of parts) {
      if (q.count < all.get(k) * 0.6 && q.size < 1.7) { still.add(k); continue; }
      if (q.d < 0.3 || q.d > 0.75 || q.size < 0.3 || q.size > 1.1 || q.w < 0.03) continue;
      let same = 0;
      for (const p of parts.values()) if (Math.abs(p.d - q.d) < 0.05 && Math.abs(p.size - q.size) < 0.12 && Math.abs(p.w - q.w) < 0.02) same++;
      if (same < 3) still.add(k);
    }
    if (!still.size) continue;
    const roll = [];
    for (let t = 0; t < list.length; t += 3) (still.has(root(list[t])) ? bins[0] : roll).push(list[t], list[t + 1], list[t + 2]);
    bins[b] = roll;
  }
}
const twin = (o, geometry, material) => { // ещё одна сетка на том же месте
  const m = new THREE.Mesh(geometry, material);
  m.position.copy(o.position); m.quaternion.copy(o.quaternion); m.scale.copy(o.scale);
  m.matrix.copy(o.matrix);
  m.matrixAutoUpdate = false;
  m.renderOrder = o.renderOrder;
  m.receiveShadow = o.receiveShadow;
  o.parent.add(m);
  m.updateMatrixWorld(true);
  return m;
};

// ---------- Свой салон ----------
function gauge() {
  const c = document.createElement('canvas');
  c.width = 768; c.height = 224;
  const g = c.getContext('2d'), tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  let last = '';
  return { tex, draw(kmh, rpm, gear, blue) {
    const key = `${kmh}|${Math.round(rpm * 40)}|${gear}|${blue}`;
    if (key === last) return;
    last = key;
    g.fillStyle = '#05070a'; g.fillRect(0, 0, 768, 224);
    const dial = (x, k, text, sub) => {
      g.lineWidth = 9; g.strokeStyle = '#1d242d'; g.beginPath(); g.arc(x, 118, 88, 2.36, 7.06); g.stroke();
      g.strokeStyle = k > 0.86 ? '#ff3b30' : '#4aa8ff'; g.beginPath(); g.arc(x, 118, 88, 2.36, 2.36 + 4.7 * clamp(k, 0.003, 1)); g.stroke();
      g.strokeStyle = '#8c97a5'; g.lineWidth = 2;
      for (let i = 0; i <= 10; i++) { const a = 2.36 + i * 0.47; g.beginPath(); g.moveTo(x + Math.cos(a) * 76, 118 + Math.sin(a) * 76); g.lineTo(x + Math.cos(a) * 66, 118 + Math.sin(a) * 66); g.stroke(); }
      g.textAlign = 'center'; g.fillStyle = '#fff'; g.font = '700 60px Montserrat, Arial, sans-serif'; g.fillText(text, x, 136); g.font = '500 20px Montserrat, Arial, sans-serif'; g.fillStyle = '#8c97a5'; g.fillText(sub, x, 170);
    };
    dial(236, kmh / 260, String(kmh), 'km/h');
    dial(532, rpm, (0.8 + rpm * 6.2).toFixed(1), 'x1000');
    g.fillStyle = '#e8eef5'; g.font = '700 58px Montserrat, Arial, sans-serif'; g.fillText(gear, 384, 100);
    if (blue) { g.fillStyle = '#2f7bff'; g.fillRect(354, 190, 60, 12); }
    tex.needsUpdate = true;
  } };
}
let kit = null; // общий для всех машин: размеры подгоняем растяжением
function cockpit() {
  if (kit) return kit;
  const std = (color, roughness, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
  const skin = std(0x15161a, 0.72), soft = std(0x24262b, 0.85), metal = std(0xb9bec6, 0.28, 0.9), wood = std(0x3b2417, 0.35, 0.1), black = std(0x050608, 0.25, 0.2);
  const led = new THREE.MeshBasicMaterial({ color: 0x2c6cff, toneMapped: false });
  const root = new THREE.Group(), add = (geo, mat, x = 0, y = 0, z = 0, parent = root) => { const m = new THREE.Mesh(geo, mat); m.position.set(x, y, z); parent.add(m); return m; };
  // Всё в единицах: начало — глаза водителя, z — вдоль салона поперёк машины растягивается под ширину (узел wide).
  const wide = new THREE.Group();
  root.add(wide);
  const prism = (pts, depth) => { const s = new THREE.Shape(pts.map(([a, b]) => new THREE.Vector2(a, b))); return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: false, curveSegments: 6 }).translate(0, 0, -depth / 2); };
  add(prism([[1.35, -0.26], [0.98, -0.225], [0.8, -0.235], [0.735, -0.27], [0.72, -0.36], [0.78, -0.5], [0.82, -0.75], [1.35, -0.75]], 2), skin, 0, 0, 0, wide);
  add(new THREE.BoxGeometry(0.02, 0.05, 1.96), wood, 0.725, -0.4, 0, wide);
  add(new THREE.BoxGeometry(0.012, 0.006, 1.96), metal, 0.717, -0.372, 0, wide);
  add(new THREE.BoxGeometry(0.012, 0.007, 1.96), led, 0.722, -0.43, 0, wide);
  for (const s of [-1, 1]) { // двери: карта, подлокотник, накладка, ручка
    add(prism([[-0.9, -0.24], [0.78, -0.25], [0.86, -0.9], [-0.9, -0.95]], 0.06), skin, 0, 0, s * 0.97, wide);
    add(new THREE.BoxGeometry(0.95, 0.07, 0.12), soft, 0.05, -0.47, s * 0.89, wide);
    add(new THREE.BoxGeometry(1.4, 0.03, 0.012), wood, 0.05, -0.33, s * 0.935, wide);
    add(new THREE.BoxGeometry(1.4, 0.006, 0.012), led, 0.05, -0.37, s * 0.935, wide);
    add(new THREE.BoxGeometry(0.16, 0.022, 0.02), metal, 0.32, -0.36, s * 0.925, wide);
  }
  add(new THREE.BoxGeometry(2.4, 0.03, 1.96), black, 0, -1.02, 0, wide);
  const beam = (xa, ya, za, xb, yb, zb, w, mat) => { // стойка от точки до точки
    const a = new THREE.Vector3(xa, ya, za), d = new THREE.Vector3(xb, yb, zb).sub(a), m = add(new THREE.BoxGeometry(w, d.length(), 0.05), mat, xa + d.x / 2, ya + d.y / 2, za + d.z / 2, wide);
    m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize());
  };
  for (const s of [-1, 1]) {
    beam(1.02, -0.27, s * 0.98, 0.26, 0.27, s * 0.86, 0.075, skin); // стойки крыши: передняя, средняя, задняя
    beam(-0.22, -0.26, s * 0.98, -0.3, 0.27, s * 0.86, 0.13, skin);
    beam(-1.42, -0.26, s * 0.96, -1.15, 0.27, s * 0.84, 0.2, skin);
  }
  for (const z of [-0.5, 0.5]) { // передние кресла и задний диван
    add(prism([[-0.2, -0.7], [-0.3, 0.02], [-0.42, 0.0], [-0.38, -0.7]], 0.52), soft, 0, 0, z, wide);
    add(new THREE.BoxGeometry(0.5, 0.14, 0.52), soft, 0.06, -0.72, z, wide);
    add(new THREE.BoxGeometry(0.09, 0.17, 0.27), soft, -0.37, 0.1, z, wide);
    add(new THREE.BoxGeometry(0.16, 0.55, 0.8), soft, -1.22, -0.42, z, wide).rotation.z = 0.2;
  }
  add(new THREE.BoxGeometry(0.45, 0.02, 1.9), skin, -1.5, -0.24, 0, wide);
  add(new THREE.BoxGeometry(0.04, 0.8, 1.9), skin, -1.7, -0.64, 0, wide);
  const mid = new THREE.Group(); // середина машины: консоль и экран
  root.add(mid);
  add(prism([[-0.35, -0.6], [0.4, -0.56], [0.74, -0.44], [0.8, -1.0], [-0.35, -1.0]], 0.26), soft, 0, 0, 0, mid);
  add(new THREE.BoxGeometry(0.42, 0.012, 0.2), black, 0.18, -0.565, 0, mid).rotation.z = 0.05;
  add(new THREE.CylinderGeometry(0.022, 0.03, 0.09, 14), metal, 0.24, -0.52, 0, mid);
  add(new THREE.BoxGeometry(0.018, 0.2, 0.36), black, 0.715, -0.24, 0, mid).rotation.z = -0.1;
  const info = document.createElement('canvas');
  info.width = 512; info.height = 288;
  { const g = info.getContext('2d'), q = g.createLinearGradient(0, 0, 512, 288); q.addColorStop(0, '#16202e'); q.addColorStop(1, '#0a0d12'); g.fillStyle = q; g.fillRect(0, 0, 512, 288); g.fillStyle = '#fff'; g.textAlign = 'center'; g.font = '700 52px Montserrat, Arial, sans-serif'; g.fillText('ABOZOR', 256, 128); g.font = '500 24px Montserrat, Arial, sans-serif'; g.fillStyle = '#c62839'; g.fillText('P R E M I U M', 256, 166); g.fillStyle = 'rgba(255,255,255,.14)'; for (let i = 0; i < 5; i++) g.fillRect(58 + i * 84, 222, 60, 36); }
  const it = new THREE.CanvasTexture(info); it.colorSpace = THREE.SRGBColorSpace;
  const screen = (w, h, map, x, y, z, parent) => { const m = add(new THREE.PlaneGeometry(w, h).rotateY(-Math.PI / 2), new THREE.MeshBasicMaterial({ map, toneMapped: false }), x, y, z, parent); m.rotation.z = -0.1; return m; };
  screen(0.33, 0.18, it, 0.704, -0.24, 0, mid);
  for (const z of [-0.09, 0.09]) for (let i = 0; i < 4; i++) add(new THREE.BoxGeometry(0.01, 0.006, 0.15), metal, 0.716, -0.4 - i * 0.017, z, mid);
  const dash = gauge();
  add(prism([[0.98, -0.19], [0.72, -0.128], [0.68, -0.133], [0.7, -0.142], [0.715, -0.3], [0.98, -0.3]], 0.44), skin); // козырёк приборов
  screen(0.38, 0.111, dash.tex, 0.69, -0.196, 0, root);
  const wheel = new THREE.Group(), rim = new THREE.Group(); // руль
  wheel.position.set(0.47, -0.345, 0);
  wheel.rotation.z = -0.4;
  wheel.add(rim);
  root.add(wheel);
  add(new THREE.TorusGeometry(0.182, 0.0165, 14, 56).rotateY(Math.PI / 2), skin, 0, 0, 0, rim);
  add(new THREE.CylinderGeometry(0.062, 0.068, 0.045, 28).rotateZ(Math.PI / 2), soft, 0.01, 0, 0, rim);
  add(new THREE.TorusGeometry(0.045, 0.0035, 8, 32).rotateY(Math.PI / 2), metal, -0.014, 0, 0, rim);
  for (const [y, z, w, h] of [[0, 0.115, 0.13, 0.034], [0, -0.115, 0.13, 0.034], [-0.115, 0, 0.032, 0.13]]) { add(new THREE.BoxGeometry(0.02, h, w), soft, 0.008, y, z, rim); add(new THREE.BoxGeometry(0.004, h * 0.6, w * 0.7), metal, -0.004, y, z, rim); }
  add(new THREE.BoxGeometry(0.006, 0.03, 0.02), new THREE.MeshBasicMaterial({ color: 0xc62839 }), -0.013, 0.18, 0, rim); // метка «прямо»
  add(new THREE.CylinderGeometry(0.03, 0.04, 0.3, 12).rotateZ(Math.PI / 2), skin, 0.17, 0, 0, wheel);
  const top = new THREE.Group(); // потолок и зеркало
  root.add(top);
  add(new THREE.BoxGeometry(1.7, 0.02, 1.7), soft, -0.52, 0, 0, top);
  const glass = add(new THREE.BoxGeometry(0.02, 0.062, 0.24), black, 0.5, -0.075, 0, top);
  glass.rotation.y = 0.18;
  add(new THREE.BoxGeometry(0.004, 0.05, 0.225), std(0xaab4c0, 0.05, 1), -0.012, 0, 0, glass);
  return (kit = { root, wide, mid, top, rim, dash });
}

// ---------- Колёса ----------
// tyre — [ось передних, ось задних, радиус, радиус задних]: измерено по моделям. Ширину берём по пятну контакта — вершинам у самой земли.
function findWheels(meshes, inv, W, tyre, moto) {
  if (!tyre) return [];
  const feet = [];
  for (const o of meshes) {
    if (o.material.transparent || o.material.userData.paint) continue;
    const pos = o.geometry.attributes.position;
    M.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) { V.fromBufferAttribute(pos, i).applyMatrix4(M); if (V.y < 0.05) feet.push([V.x, V.z]); }
  }
  const out = [], [front, rear, r, r2 = r] = tyre;
  for (const [x, R] of [[front, r], [rear, r2]]) for (const side of moto ? [0] : [-1, 1]) {
    const zs = feet.filter((p) => Math.abs(p[0] - x) < 0.12 && (moto || p[1] * side > W * 0.22)).map((p) => p[1]);
    if (zs.length < 3) continue;
    const pad = moto ? 0.01 : 0.07, z0 = Math.min(...zs) - pad, z1 = Math.max(...zs) + pad;
    out.push({ x, y: R, r: R, z: (z0 + z1) / 2, z0, z1, r2: (R + 0.005) ** 2, front: x > 0 });
  }
  return out;
}

// ---------- Сборка ----------
// root — машина в нуле, носом в +x. Возвращает переключатель «снаружи / изнутри».
export function dressCar(root, spec, id) {
  if (root.userData.k4) return dress4k(root, spec, root.userData.k4);
  const cfg = CABIN[id] || {}, L = spec.L, W = spec.W, H = spec.H, moto = L < 3;
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), meshes = [], windows = [], swaps = [];
  root.traverse((o) => { if (o.isMesh && o.name !== 'shadow' && !Array.isArray(o.material)) meshes.push(o); });
  const eye = new THREE.Vector3(...(cfg.eye || [-L * 0.02, H * 0.79, -W * 0.19]));
  // «200 %»: снаружи стёкла чёрные и блестящие, изнутри — слегка тёмные, чтобы видеть дорогу.
  const env = meshes.find((o) => o.material.envMap)?.material.envMap ?? null;
  const tint = new THREE.MeshPhysicalMaterial({ name: 'drive-tint', color: 0x020304, roughness: 0.045, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.52, transparent: true, opacity: 0.985, side: THREE.DoubleSide, forceSinglePass: true, envMap: env, envMapIntensity: 0.5 });
  const isPane = (x, y, z) => Math.abs(z) < W * 0.49 && ((y > H * 0.52 && Math.abs(x) < L * 0.36) || y > H * 0.68);
  const inCabin = (x, y, z) => x > -L * 0.4 && x < eye.x + 1.3 && y > 0.16 && y < H * 0.975 && Math.abs(z) < W * 0.49;
  if (!moto) for (const o of [...meshes]) {
    const m = o.material, clear = m.transparent && (m.name === 'window-glass' || m.opacity < 0.9 || /^PaletteMaterial/.test(m.name));
    if (!clear) continue;
    const [pane, rest] = cut(o, inv, 'pane', 2, (x, y, z) => (isPane(x, y, z) ? 0 : 1));
    if (!pane) continue;
    windows.push(twin(o, pane, tint));
    if (rest) twin(o, rest, m);
    o.visible = false;
    meshes.splice(meshes.indexOf(o), 1);
  }

  // Колёса и руль в большинстве моделей слиты с кузовом: вырезаем их грани и вешаем на свои оси.
  const rolls = root.motion?.wheels >= (moto ? 2 : 4) ? [] : findWheels(meshes, inv, W, cfg.tyre, moto);
  const [cx, cy, cz, cr, tilt] = (!cfg.own && cfg.wheel) || [0, 0, 0, 0, 0], axis = new THREE.Vector3(-Math.cos(tilt), Math.sin(tilt), 0), q = new THREE.Vector3();
  const atRim = (x, y, z) => { if (!cr) return false; q.set(x - cx, y - cy, z - cz); const h = q.dot(axis); return h > -0.06 && h < 0.1 && q.addScaledVector(axis, -h).length() < cr * 1.16; };
  const pivots = [new THREE.Group(), ...rolls.map(() => new THREE.Group())];
  pivots[0].position.set(cx, cy, cz);
  rolls.forEach((r, i) => { pivots[i + 1].position.set(r.x, r.y, r.z); pivots[i + 1].rotation.order = 'YZX'; });
  root.add(...pivots);
  if (rolls.length || cr || cfg.own) for (const o of meshes) {
    const m = o.material, paint = m.userData.paint, still = m.transparent || paint || /caliper|brake.?pad|support|under.?(body|carriage|side)|suspension|chassis|axle/i.test(m.name + o.name);
    const bins = cut(o, inv, 'parts', 3 + rolls.length, (x, y, z) => {
      if (!still) for (let i = 0; i < rolls.length; i++) { const r = rolls[i]; if (z > r.z0 && z < r.z1 && (x - r.x) ** 2 + (y - r.y) ** 2 < r.r2) return 3 + i; }
      if (cfg.own) return !m.transparent && (!paint || cfg.opaque) && inCabin(x, y, z) && !paint ? 1 : 0;
      return !m.transparent && atRim(x, y, z) ? 2 : 0;
    }, (k, x, y, z) => { const r = rolls[k - 3]; return !r || (z > r.z0 - 0.04 && z < r.z1 + 0.04 && Math.hypot(x - r.x, y - r.y) < r.r * 1.03); }, rolls);
    if (bins.filter(Boolean).length < 2 && bins[0]) continue; // вырезать нечего
    if (bins[0]) twin(o, bins[0], m);
    if (bins[1]) swaps.push(twin(o, bins[1], m));
    for (let i = 2; i < bins.length; i++) {
      if (!bins[i]) continue;
      const pivot = pivots[i - 2], part = new THREE.Mesh(bins[i], m);
      part.receiveShadow = o.receiveShadow;
      part.matrixAutoUpdate = false;
      part.matrix.makeTranslation(-pivot.position.x, -pivot.position.y, -pivot.position.z).multiply(M.multiplyMatrices(inv, o.matrixWorld));
      pivot.add(part);
    }
    o.visible = false;
  }
  const own = cfg.own ? cockpit() : null;
  if (own) {
    own.root.position.copy(eye);
    own.wide.position.z = own.mid.position.z = own.top.position.z = -eye.z;
    own.wide.scale.z = W * 0.45;
    own.top.position.y = H * 0.945 - eye.y;
    own.root.visible = false;
    root.add(own.root);
  }
  let inside = false;
  return {
    eye, tint, moto, get inside() { return inside; },
    look(on) {
      if (on === inside) return;
      inside = on;
      tint.opacity = on ? 0.2 : 0.985;
      tint.envMapIntensity = on ? 0.12 : 0.5;
      tint.clearcoat = on ? 0.05 : 1;
      if (own) own.root.visible = on;
      for (const o of swaps) o.visible = !on; // свой салон вместо того, что в модели
    },
    wheels: rolls,
    // distance — сколько проехали за кадр, steer — угол передних колёс
    // rear — то же для задних: в заносе и при бернауте они крутятся быстрее, чем едет машина, на ручнике стоят
    roll(distance, steer, rear = distance) {
      rolls.forEach((r, i) => { const p = pivots[i + 1].rotation; p.z = (p.z - (r.front ? distance : rear) / r.r) % (2 * Math.PI); p.y = r.front && !moto ? steer : 0; });
    },
    update(steer, kmh, rpm, gear, blue) {
      if (cr) pivots[0].quaternion.setFromAxisAngle(axis, steer * 9);
      if (!inside || !own) return;
      own.rim.rotation.x = -steer * 9;
      own.dash.draw(kmh, rpm, gear, blue);
    },
    dispose() { tint.dispose(); if (own?.root.parent === root) own.root.removeFromParent(); }, // салон общий: мог уже переехать в другую машину
  };
}

// ---------- Машина «4K» ----------
// У неё каждая деталь помечена классом (js/car4k.js): колёса, суппорты, стёкла и кожа руля известны точно, гадать по местам не нужно.
// Салон — настоящий, руль крутится вместе с подушкой и кнопками. После поездки машина возвращается в зал, поэтому всё убираем за собой.
const ROLL = new Set(['tyre', 'tread', 'rim', 'rimlip', 'rimlogo', 'rotor', 'rotorhat', 'whitewall', 'wheeldisc']);
const PANES = new Set(['glass', 'glassfront', 'glassrear', 'roofglass', 'roofglassin']);
const STAY = /caliper|under|paint|glass|leather|plastin|tail|lens|lamp|drl|carpet|headliner|icons|reflector|exhaust|plate/; // внутри колеса не крутится
const midCuts = new WeakMap(); // геометрия облегчённых машин остаётся в памяти — и её наборы граней тоже

function points(o, inv) {
  const pos = o.geometry.attributes.position, P = new Float32Array(pos.count * 3);
  M.multiplyMatrices(inv, o.matrixWorld);
  for (let i = 0; i < pos.count; i++) V.fromBufferAttribute(pos, i).applyMatrix4(M).toArray(P, i * 3);
  return P;
}
// Разложить грани по корзинам. where(P, i) — номер корзины вершины или 0; грань уходит из корзины 0, только если туда попали все три вершины.
function split(o, P, count, where) {
  const g = o.geometry, idx = g.index, n = idx ? idx.count : P.length / 3, own = new Uint8Array(P.length / 3), size = new Uint32Array(count);
  let any = false;
  for (let i = 0; i < own.length; i++) if ((own[i] = where(P[i * 3], P[i * 3 + 1], P[i * 3 + 2]))) any = true;
  if (!any) return null;
  const at = (t) => (idx ? idx.array[t] : t), bin = new Uint8Array(n / 3);
  for (let t = 0; t < n; t += 3) { const a = own[at(t)]; size[(bin[t / 3] = a && a === own[at(t + 1)] && a === own[at(t + 2)] ? a : 0)] += 3; }
  if (size[0] === n) return null;
  const Type = own.length > 65535 ? Uint32Array : Uint16Array, lists = [...size].map((k) => (k ? new Type(k) : null)), w = new Uint32Array(count);
  for (let t = 0; t < n; t += 3) { const b = bin[t / 3], L = lists[b]; L[w[b]++] = at(t); L[w[b]++] = at(t + 1); L[w[b]++] = at(t + 2); }
  return lists.map((list) => {
    if (!list) return null;
    const q = new THREE.BufferGeometry();
    for (const [k, v] of Object.entries(g.attributes)) q.setAttribute(k, v);
    q.setIndex(new THREE.BufferAttribute(list, 1));
    q.boundingSphere = g.boundingSphere?.clone() ?? null;
    q.boundingBox = g.boundingBox?.clone() ?? null;
    return q;
  });
}

function dress4k(root, spec, car) {
  const L = spec.L, W = spec.W, H = spec.H, moto = L < 3, undo = [], meshes = [];
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), kind = (o) => o.material.userData.k4;
  car.scene.traverse((o) => { if (o.isMesh && o.visible) meshes.push(o); });

  const env = car.mats[0]?.envMap ?? null;
  const tint = new THREE.MeshPhysicalMaterial({ name: 'drive-tint', color: 0x020304, roughness: 0.045, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03, ior: 1.52, transparent: true, opacity: 0.985, side: THREE.DoubleSide, forceSinglePass: true, envMap: env, envMapIntensity: 0.5 });

  // Колёса: по вершинам шин
  const spots = new Map();
  for (const o of meshes) if (kind(o) === 'tyre' || kind(o) === 'tread') {
    const P = points(o, inv);
    for (let i = 0; i < P.length; i += 3) {
      const key = `${P[i] > 0}${moto ? '' : P[i + 2] > 0}`;
      if (!spots.has(key)) spots.set(key, new THREE.Box3());
      spots.get(key).expandByPoint(V.set(P[i], P[i + 1], P[i + 2]));
    }
  }
  const rolls = [...spots.values()].map((b) => {
    const r = (b.max.y - b.min.y) / 2;
    return { x: (b.min.x + b.max.x) / 2, y: (b.min.y + b.max.y) / 2, z: (b.min.z + b.max.z) / 2, r, z0: b.min.z - 0.03, z1: b.max.z + 0.03, r2: (r * 1.02) ** 2, in2: (r * 0.86) ** 2, front: b.min.x + b.max.x > 0 };
  });

  // Руль: кожаный обод. Наклон — по меньшей оси облака точек в плоскости симметрии.
  let wheel = null;
  for (const o of meshes) if (kind(o) === 'wheelleather') {
    const P = points(o, inv), n = P.length / 3;
    let mx = 0, my = 0, z0 = Infinity, z1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) { mx += P[i] / n; my += P[i + 1] / n; z0 = Math.min(z0, P[i + 2]); z1 = Math.max(z1, P[i + 2]); }
    let xx = 0, xy = 0, yy = 0;
    for (let i = 0; i < P.length; i += 3) { const a = P[i] - mx, b = P[i + 1] - my; xx += a * a; xy += a * b; yy += b * b; }
    const t = 0.5 * Math.atan2(2 * xy, xx - yy) + Math.PI / 2; // поперёк длинной оси
    let ax = Math.cos(t), ay = Math.sin(t);
    if (ax > 0) { ax = -ax; ay = -ay; } // к водителю
    let u0 = Infinity, u1 = -Infinity, h0 = Infinity, h1 = -Infinity;
    for (let i = 0; i < P.length; i += 3) { const a = P[i] - mx, b = P[i + 1] - my, h = a * ax + b * ay, u = -a * ay + b * ax; u0 = Math.min(u0, u); u1 = Math.max(u1, u); h0 = Math.min(h0, h); h1 = Math.max(h1, h); }
    const u = (u0 + u1) / 2;
    wheel = { x: mx - ay * u, y: my + ax * u, z: (z0 + z1) / 2, r: (z1 - z0) / 2, axis: new THREE.Vector3(ax, ay, 0), h0: h0 - 0.012, h1: h1 + 0.035 };
  }
  const eye = moto || !wheel ? new THREE.Vector3(-L * 0.02, H * 0.79, moto ? 0 : -W * 0.19)
    : new THREE.Vector3(wheel.x - 0.47, Math.min(wheel.y + 0.27, H * 0.815), wheel.z);

  // Корзины: 0 — остаётся, 1 — руль, дальше по колёсам, потом суппорты (поворачивают вместе с колесом, но не вращаются)
  const N = rolls.length, pivots = [], add = (x, y, z) => { const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.order = 'YZX'; root.add(g); pivots.push(g); return g; };
  const steering = wheel && add(wheel.x, wheel.y, wheel.z), hubs = rolls.map((r) => add(r.x, r.y, r.z)), yokes = rolls.map((r) => (r.front && !moto ? add(r.x, r.y, r.z) : null));
  const place = [null, steering, ...hubs, ...yokes];
  const cache = car.shared ? midCuts : car.cuts;
  for (const o of meshes) {
    const k = kind(o);
    if (PANES.has(k)) { const was = o.material; o.material = tint; o.userData.pane = k; undo.push(() => { o.material = was; delete o.userData.pane; }); continue; }
    if (o.material.transparent && !/wheel/.test(k)) continue;
    let parts = cache.get(o.geometry);
    if (parts === undefined) {
      const P = points(o, inv), rollAll = ROLL.has(k), rollIn = !rollAll && !moto && !STAY.test(k), brake = /caliper/.test(k), inner = wheel && !/paint|under|tread|tyre|rim|rotor|lamp|drl/.test(k);
      parts = split(o, P, 2 + 2 * N, (x, y, z) => {
        if (rollAll || rollIn || brake) for (let i = 0; i < N; i++) {
          const r = rolls[i];
          if (z > r.z0 && z < r.z1 && (x - r.x) ** 2 + (y - r.y) ** 2 < (rollIn ? r.in2 : r.r2)) return brake ? (yokes[i] ? 2 + N + i : 0) : 2 + i;
        }
        if (inner && Math.abs(z - wheel.z) < wheel.r * 1.05) {
          const a = x - wheel.x, b = y - wheel.y, h = a * wheel.axis.x + b * wheel.axis.y;
          if (h > wheel.h0 && h < wheel.h1 && a * a + b * b + (z - wheel.z) ** 2 - h * h < (wheel.r * 1.04) ** 2) return 1;
        }
        return 0;
      });
      cache.set(o.geometry, parts);
    }
    if (!parts) continue;
    const twins = [];
    parts.forEach((g, b) => {
      if (!g) return;
      if (!b) { twins.push(twin(o, g, o.material)); return; }
      const pivot = place[b], part = new THREE.Mesh(g, o.material);
      part.receiveShadow = o.receiveShadow;
      part.matrixAutoUpdate = false;
      part.matrix.makeTranslation(-pivot.position.x, -pivot.position.y, -pivot.position.z).multiply(M.multiplyMatrices(inv, o.matrixWorld));
      pivot.add(part);
    });
    o.visible = false;
    undo.push(() => { o.visible = true; twins.forEach((t) => t.removeFromParent()); });
  }
  let inside = false;
  return {
    eye, tint, moto, wheels: rolls, wheel, get inside() { return inside; },
    look(on) {
      if (on === inside) return;
      inside = on;
      tint.opacity = on ? 0.2 : 0.985;
      tint.envMapIntensity = on ? 0.12 : 0.5;
      tint.clearcoat = on ? 0.05 : 1;
    },
    roll(distance, steer, rear = distance) {
      rolls.forEach((r, i) => {
        const p = hubs[i].rotation, y = r.front && !moto ? steer : 0;
        p.z = (p.z - (r.front ? distance : rear) / r.r) % (2 * Math.PI);
        p.y = y;
        if (yokes[i]) yokes[i].rotation.y = y;
      });
    },
    update(steer) { steering?.quaternion.setFromAxisAngle(wheel.axis, steer * 9); },
    undress() { undo.forEach((f) => f()); undo.length = 0; pivots.forEach((p) => p.removeFromParent()); }, // сразу после поездки
    dispose() { tint.dispose(); },
  };
}
