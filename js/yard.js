// Двор и проезды вокруг Abozor — по видео прохода вокруг настоящего салона (ночь): переулок вдоль восточной стены с Toyota Salon
// и Toyota Service напротив, стоянка и баннер в его конце, навес с машинами за салоном и длинный задний проезд для тест-драйва:
// цветные ограждения, забор с жёлтой трубой, «камни» и лежачие полицейские. Где что стоит — ALLEY, TOYOTA и YARD в layout.js.
// Размеры и мелочи — на глаз по кадрам. Всё одного материала слито в одну сетку, повторы — InstancedMesh.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { ALLEY, BUMPS, DOORS, HALL, ROAD, STONE, STONES, TOYOTA, YARD } from './layout.js';
import { boxGeo, crownGeo, groundGeo } from './outdoor.js';

const RED = 0xc8102e;
const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const rng = (s) => () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);

function canvas(w, h, draw, repeat = false) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

// ---------- Картинки ----------
// Старый асфальт: выцветший, с заплатами, следами шин и трещинами. Плитка 10 × 10 м.
const wornTexture = () => canvas(1024, 1024, (g, w, h) => {
  const r = rng(11);
  g.fillStyle = '#8f8a81';
  g.fillRect(0, 0, w, h);
  const wrap = (x, y, R, f) => { for (const ox of [-w, 0, w]) for (const oy of [-h, 0, h]) if (x + ox > -R && x + ox < w + R && y + oy > -R && y + oy < h + R) f(x + ox, y + oy); };
  for (let i = 0; i < 90; i++) {
    const R = 50 + r() * 190, a = 0.05 + r() * 0.08, dark = r() > 0.45;
    wrap(r() * w, r() * h, R, (x, y) => { const q = g.createRadialGradient(x, y, 0, x, y, R); q.addColorStop(0, dark ? `rgba(52,48,44,${a})` : `rgba(158,152,142,${a})`); q.addColorStop(1, 'rgba(90,86,80,0)'); g.fillStyle = q; g.fillRect(x - R, y - R, R * 2, R * 2); });
  }
  for (let i = 0; i < 9; i++) { // заплаты
    const x = 110 + r() * 640, y = 110 + r() * 640, a = 70 + r() * 120, b = 60 + r() * 150;
    g.fillStyle = r() > 0.5 ? 'rgba(74,70,66,0.2)' : 'rgba(176,170,158,0.18)';
    g.filter = 'blur(2px)';
    g.beginPath(); // край рваный: заплата не по линейке
    for (let k = 0; k < 40; k++) { const t = k / 10, e = t % 1, [u, v] = t < 1 ? [e, 0] : t < 2 ? [1, e] : t < 3 ? [1 - e, 1] : [0, 1 - e]; g.lineTo(x + u * a + (r() - 0.5) * 11, y + v * b + (r() - 0.5) * 11); }
    g.fill();
    g.filter = 'none';
  }
  for (let i = 0; i < 16; i++) wrap(r() * w, r() * h, 60, (x, y) => { g.fillStyle = 'rgba(40,37,34,0.3)'; g.beginPath(); g.ellipse(x, y, 8 + r() * 26, 6 + r() * 14, r() * 3, 0, 7); g.fill(); });
  g.lineWidth = 1.6;
  for (let i = 0; i < 12; i++) { let x = r() * w, y = r() * h; g.strokeStyle = 'rgba(38,35,32,0.5)'; g.beginPath(); g.moveTo(x, y); for (let k = 0; k < 22; k++) { x += (r() - 0.5) * 34; y += 7 + r() * 14; g.lineTo(x, y); } g.stroke(); }
  const d = g.getImageData(0, 0, w, h);
  for (let i = 0; i < d.data.length; i += 4) { const n = (r() - 0.5) * 34 + (r() > 0.985 ? 30 : 0); d.data[i] += n; d.data[i + 1] += n; d.data[i + 2] += n; }
  g.putImageData(d, 0, 0);
}, true);
// Пятно с рваным краем: лужи и мокрый асфальт. В альфе — форма.
const blotTexture = (seed) => canvas(512, 256, (g, w, h) => {
  const r = rng(seed);
  g.filter = 'blur(5px)';
  g.fillStyle = '#fff';
  for (let i = 0; i < 46; i++) { const a = r() * 6.28, q = Math.sqrt(r()); g.beginPath(); g.ellipse(w / 2 + Math.cos(a) * q * w * 0.33, h / 2 + Math.sin(a) * q * h * 0.27, 14 + r() * 48, 9 + r() * 24, (r() - 0.5) * 0.7, 0, 7); g.fill(); }
});
// Знак из трёх овалов.
function emblem(g, x, y, s, color, lw = 0.11) {
  g.strokeStyle = color;
  g.lineWidth = s * lw * 2;
  for (const [cy, rx, ry] of [[0, 1, 0.68], [0, 0.29, 0.66], [-0.26, 0.63, 0.27]]) { g.beginPath(); g.ellipse(x, y + cy * s, rx * s, ry * s, 0, 0, 7); g.stroke(); }
}
const roundSign = () => canvas(256, 256, (g) => { g.fillStyle = '#fdfdff'; g.beginPath(); g.arc(128, 128, 126, 0, 7); g.fill(); emblem(g, 128, 128, 84, '#23262c'); });
const bladeSign = () => canvas(256, 256, (g) => { g.fillStyle = '#101116'; g.fillRect(0, 0, 256, 256); emblem(g, 128, 112, 88, '#ffffff'); g.fillStyle = '#d9dbe2'; g.fillRect(40, 208, 176, 8); });
const servicePanel = () => canvas(1024, 512, (g) => {
  g.fillStyle = '#c3c6cf';
  g.fillRect(0, 0, 1024, 512);
  emblem(g, 300, 210, 165, '#ff3a20', 0.12);
  g.fillStyle = '#ffffff';
  g.strokeStyle = 'rgba(40,44,58,0.55)';
  g.lineWidth = 6;
  g.font = '700 128px Montserrat, Arial, sans-serif';
  g.strokeText('Service', 480, 420);
  g.fillText('Service', 480, 420);
});
// Профлист вертикальный: полоса 1 м.
const sheetTexture = (light, dark, seam) => canvas(256, 256, (g, w, h) => {
  g.fillStyle = light;
  g.fillRect(0, 0, w, h);
  for (let i = 0; i < 5; i++) { const x = i * 51.2; const q = g.createLinearGradient(x, 0, x + 51.2, 0); q.addColorStop(0, dark); q.addColorStop(0.16, light); q.addColorStop(0.72, light); q.addColorStop(0.84, '#ffffff'); q.addColorStop(1, dark); g.globalAlpha = 0.55; g.fillStyle = q; g.fillRect(x, 0, 51.2, h); }
  g.globalAlpha = 1;
  g.fillStyle = seam;
  g.fillRect(0, 0, 3, h);
}, true);
// Сварная сетка: ячейка 0,05 × 0,2 м, рёбра жёсткости. Плитка 0,4 × 1 м.
const meshTexture = () => canvas(256, 640, (g, w, h) => {
  g.clearRect(0, 0, w, h);
  g.fillStyle = '#d9dee0';
  for (let i = 0; i < 8; i++) g.fillRect(i * 32 + 12, 0, 7, h);
  for (const y of [40, 168, 296, 330, 424, 552]) g.fillRect(0, y, w, 8);
}, true);
const sidingTexture = () => canvas(128, 256, (g, w, h) => { for (let i = 0; i < 8; i++) { const q = g.createLinearGradient(0, i * 32, 0, i * 32 + 32); q.addColorStop(0, '#8b8d8c'); q.addColorStop(0.12, '#d3d3cf'); q.addColorStop(1, '#bdbdb8'); g.fillStyle = q; g.fillRect(0, i * 32, w, 32); } }, true);
const fanTexture = () => canvas(256, 256, (g) => {
  g.fillStyle = '#d5d7d6'; g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#1c1e20'; g.beginPath(); g.arc(128, 128, 100, 0, 7); g.fill();
  g.strokeStyle = '#7f8486'; g.lineWidth = 5; for (let a = 0; a < 12; a++) { g.beginPath(); g.moveTo(128, 128); g.lineTo(128 + Math.cos(a * 0.5236) * 98, 128 + Math.sin(a * 0.5236) * 98); g.stroke(); }
  for (const R of [30, 55, 80]) { g.beginPath(); g.arc(128, 128, R, 0, 7); g.stroke(); }
});
// Свет, падающий сквозь забор: косые полосы на дороге (вечером).
const barsTexture = () => canvas(512, 256, (g, w, h) => {
  g.fillStyle = '#000'; g.fillRect(0, 0, w, h); g.filter = 'blur(3px)'; g.fillStyle = '#fff';
  const r = rng(5); for (let i = 0; i < 9; i++) { const x = 10 + i * 56, a = 14 + r() * 24; g.globalAlpha = 0.35 + r() * 0.5; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + a, 0); g.lineTo(x + a + 30, h * (0.6 + r() * 0.3)); g.lineTo(x + 24, h * 0.75); g.fill(); }
});

// ---------- Геометрия ----------
// Горизонтальный профлист на стене поперёк x: ребро каждые 0,2 м. dir — куда смотрит стена (+1 — на восток).
function ribs(x, dir, z0, z1, y0, y1, pitch = 0.2, depth = 0.028) {
  const pos = [], nor = [], idx = [];
  const face = (xa, ya, xb, yb) => {
    const k = pos.length / 3, dy = yb - ya, dx = (xb - xa) * dir, l = Math.hypot(dx, dy);
    for (const [px, py] of [[xa, ya], [xb, yb]]) for (const z of [z0, z1]) { pos.push(px, py, z); nor.push((dir * dy) / l, -dx / l, 0); }
    if (dir > 0) idx.push(k, k + 2, k + 1, k + 1, k + 2, k + 3);
    else idx.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
  };
  for (let y = y0; y < y1 - 1e-3; y += pitch) {
    const a = x + dir * 0.004, b = x + dir * depth, Y = (f) => Math.min(y1, y + pitch * f);
    face(b, y, b, Y(0.62)); face(b, Y(0.62), a, Y(0.74)); face(a, Y(0.74), a, Y(0.88)); face(a, Y(0.88), b, Y(1));
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(new Array((pos.length / 3) * 2).fill(0), 2));
  g.setIndex(idx);
  return g;
}
// Вертикальный лист вдоль x с картинкой в метрах: tile — ширина плитки, vs — повторов по высоте. face: +1 — смотрит на юг (+z).
function sheet(x0, x1, y0, y1, z, face, tile = 1, vs = 1) {
  const g = new THREE.PlaneGeometry(x1 - x0, y1 - y0), uv = g.attributes.uv;
  for (let i = 0; i < 4; i++) uv.setXY(i, (uv.getX(i) * (x1 - x0)) / tile, uv.getY(i) * vs);
  if (face < 0) g.rotateY(Math.PI);
  return g.translate((x0 + x1) / 2, (y0 + y1) / 2, z);
}
const sheetX = (z0, z1, y0, y1, x, face, tile = 1, vs = 1) => sheet(-(z1 - z0) / 2, (z1 - z0) / 2, y0, y1, 0, 1, tile, vs).rotateY((face * Math.PI) / 2).translate(x, 0, (z0 + z1) / 2);
const rod = (r, len, seg = 8) => new THREE.CylinderGeometry(r, r, len, seg);

// group — место «улица»; car, box, plane, textSign и solid — помощники из portals.js.
export function buildYard({ group, car, box, plane, solid, textSign, buildCar, skyEnv, asphaltMat, pavingMat, frameMat, evening, mobile }) {
  const near = new THREE.Group(), lane = new THREE.Group(); // переулок с двором и дальняя часть заднего проезда: её не видно с улицы
  const lot = new THREE.Group(), garage = new THREE.Group(); // машины в глубине: у сервиса и под навесом
  group.add(near, lane, lot, garage);
  const { x0, gapX: gx, x1: ex, z0: zb } = ALLEY, L = YARD.lane, G = YARD.garage, P = YARD.parking;
  const add = (geos, mat, parent = near) => { const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat); parent.add(m); return m; };
  const many = (geo, mat, list, parent = lane) => { // list: [x, y, z, поворот, цвет]
    const m = new THREE.InstancedMesh(geo, mat, list.length), o = new THREE.Object3D(), c = new THREE.Color();
    list.forEach(([x, y, z, ry = 0, color], i) => { o.position.set(x, y, z); o.rotation.set(0, ry, 0); o.updateMatrix(); m.setMatrixAt(i, o.matrix); if (color !== undefined) m.setColorAt(i, c.set(color)); });
    m.computeBoundingSphere();
    parent.add(m);
    return m;
  };
  // Вечером поверхности темнее, чем дал бы один общий свет: k — доля дневной яркости и оттенок.
  const dim = (mat, r, g = r, b = r) => { const day = mat.color.clone(), eve = new THREE.Color(day.r * r, day.g * g, day.b * b); evening.push((k) => mat.color.lerpColors(day, eve, k)); return mat; };
  const glowOn = (mat, day, eve) => { evening.push((k) => { mat.emissiveIntensity = day + (eve - day) * k; }); return mat; };
  // Светящиеся вывески: днём просто цвет, вечером ярче белого.
  const lit = (map, day = 0.92, eve = 1.5, extra = {}) => { const m = new THREE.MeshBasicMaterial({ map, toneMapped: false, ...extra }); evening.push((k) => m.color.setScalar(day + (eve - day) * k)); return m; };
  const glowTex = T.glowTexture();
  const washes = [];
  const wash = (w, h, x, y, z, rx, ry, color, power, parent = near) => { // пятно света на стене или земле
    const m = new THREE.MeshBasicMaterial({ map: glowTex, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const o = plane(w, h, m, x, y, z, parent, rx, ry);
    o.renderOrder = 2;
    washes.push(o);
    evening.push((k) => { m.opacity = power * k; o.visible = k > 0.02; });
    o.visible = false;
  };

  // ---------- Земля ----------
  const worn = dim(std(0xffffff, 0.93, 0, { map: wornTexture() }), 0.56, 0.52, 0.5);
  const kerbX = x0 + 1.7;
  add([
    groundGeo(kerbX, zb - 0.5, gx, 0.1, 0, 10),
    groundGeo(gx, zb - 0.5, P.x1 + 0.4, TOYOTA.service[0], 0, 10),
    groundGeo(L.x0, zb - 0.5, kerbX, L.z1 + 0.4, 0, 10),
    groundGeo(YARD.link.x0 - 6, zb - 6, L.x0, 0.1, 0, 10),
    groundGeo(G.x0 - 2, L.z1 + 0.4, kerbX, -28.4, -0.004, 10),
  ], worn);
  const dirt = dim(std(0x837a6b, 1), 0.3);
  add([groundGeo(YARD.link.x1, L.z1 + 0.4, G.x0 - 2, -28.4, -0.012, 6), groundGeo(-180, -170, 190, zb - 0.5, -0.02, 6), groundGeo(-180, -60, YARD.link.x0 - 6, -0.4, -0.02, 6), groundGeo(P.x1 + 0.4, -60, 190, -30, -0.02, 6)], dirt);
  add([groundGeo(x0 + 1.5, 0.1, gx - 1.5, ROAD.parking, -0.005, 4), groundGeo(YARD.link.x0, 0.1, YARD.link.x1, ROAD.verge[1], -0.005, 4)], asphaltMat);
  // приподнятая дорожка вдоль стены Abozor с жёлтой кромкой
  add([groundGeo(x0, -28.4, kerbX, 0.1, 0.13), boxGeo(0.02, 0.15, 28.5, kerbX - 0.01, 0.055, -14.15), boxGeo(1.7, 0.15, 0.02, x0 + 0.85, 0.055, -28.41)], dim(std(0x9a958b, 0.95), 0.4));
  const yellow = dim(std(0xd8a92c, 0.75), 0.45, 0.43, 0.36);
  add([
    boxGeo(0.14, 0.02, 28.5, kerbX - 0.07, 0.136, -14.15),
    groundGeo(kerbX - 0.07, L.z1 + 2.4, kerbX + 0.05, -28.4, 0.008),
    groundGeo(L.x0, L.z1 - 0.42, L.x1 - 4, L.z1 - 0.3, 0.008), // линия вдоль проезда
    ...[-31.4, -34.6, -37.8, -41, -44.2].flatMap((z) => [groundGeo(gx + 0.2, z - 0.05, gx + 1.1, z + 0.05, 0.008), groundGeo(gx + 4.4, z - 0.05, gx + 5.3, z + 0.05, 0.008)]),
    ...[0, 1, 2, 3].map((i) => groundGeo(-0.9, -0.09, 0.9, 0.09, 0).rotateY(0.75).translate(L.x1 - 4.6 + i * 0.95, 0.008, L.z1 - 1.2)), // штриховка у въезда
  ], yellow);
  // стрелки: по проезду едут от дальнего конца к баннеру (+x)
  const arrow = new THREE.ShapeGeometry(new THREE.Shape([[-3.2, -0.1], [1.2, -0.14], [1.2, -0.42], [3.2, 0], [1.2, 0.42], [1.2, 0.14], [-3.2, 0.1]].map(([a, b]) => new THREE.Vector2(a, b)))).rotateX(-Math.PI / 2);
  add([24, -10, -27, -47, -87.6].map((x) => arrow.clone().translate(x, 0.009, -54.3)), dim(std(0xcfae55, 0.9, 0, { transparent: true, opacity: 0.6, depthWrite: false }), 0.6)); // стёртые

  // лужи и мокрые пятна
  const blots = [blotTexture(3), blotTexture(8), blotTexture(21)];
  const wet = blots.map((map) => dim(std(0x24221f, 0.35, 0, { map, transparent: true, opacity: 0.5, depthWrite: false, envMap: skyEnv, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }), 0.5));
  const water = blots.map((map) => std(0x4a5058, 0.04, 0.85, { map, transparent: true, opacity: 0.8, depthWrite: false, envMap: skyEnv, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const spot = (mat, w, h, x, z, turn, parent) => { const o = plane(w, h, mat, x, 0.012, z, parent, -Math.PI / 2); o.rotation.z = turn; };
  for (const [i, w, h, x, z, a] of [[0, 9, 3.2, 43.4, -23, 1.5], [1, 11, 2.6, 46, -34, 1.62], [2, 7, 3.4, 47.6, -19, 1.3], [0, 6, 3, 47.5, -46, 0.4], [1, 8, 2.4, 44, -9, 1.55]]) spot(wet[i], w, h, x, z, a, near);
  for (const [i, w, h, x, z, a] of [[1, 5.4, 2.1, 46.8, -15, 1.4], [2, 3.4, 1.5, 47.7, -9.4, 1.2], [0, 2.6, 1.1, 45.2, -20.6, 0.5], [2, 3.2, 1.2, 46.5, -52.5, 0.1]]) spot(water[i], w, h, x, z, a, near);
  for (let i = 0; i < 13; i++) spot(wet[i % 3], 9 + (i % 4) * 2, 1.7 + (i % 3) * 0.4, 36 - i * 7.2, -55.3 + (i % 2) * 0.3, 0.02, lane);
  for (const [i, w, h, x, z] of [[0, 5, 1.1, 30, -55.4], [1, 4, 0.9, 12, -55.2], [2, 6, 1.2, -16, -55.4], [1, 5, 1.6, -50.5, -54.6]]) spot(water[i], w, h, x, z, 0.03, lane);

  // ---------- Восточная стена Abozor: серый профлист ----------
  const cladding = dim(std(0x8a8c91, 0.55, 0.2), 0.62, 0.59, 0.64);
  {
    const top = 9.1, holes = DOORS.filter((d) => d.space === 'street' && d.at === x0).sort((a, b) => a.from - b.from), parts = [];
    let z = -28.45;
    for (const d of holes) {
      parts.push(ribs(x0, 1, z, d.from - 0.2, 0.12, top), ribs(x0, 1, d.from - 0.2, d.to + 0.2, d.h + (d.kind === 'gate' ? 0.54 : 0.24), top));
      z = d.to + 0.2;
    }
    parts.push(ribs(x0, 1, z, 0.05, 0.12, top));
    add(parts, cladding);
    add([boxGeo(0.12, top, 0.12, x0 + 0.05, top / 2, -28.42), boxGeo(0.14, top + 0.1, 0.16, x0 + 0.06, top / 2, 0.0), boxGeo(0.12, 0.12, 28.5, x0 + 0.05, top + 0.04, -14.2)], frameMat);
    const word = T.wordmarkTexture({ size: 220, text: '#f2f2f0' });
    plane(1.05 * word.aspect, 1.05, new THREE.MeshBasicMaterial({ map: word.texture, transparent: true }), x0 + 0.05, 7.4, -12.9, near, 0, Math.PI / 2);
    // стойки для велосипедов
    const rack = [];
    for (const z of [-19.2, -21.1]) {
      for (let i = 0; i < 5; i++) rack.push(new THREE.TorusGeometry(0.24, 0.022, 6, 12, Math.PI).translate(0, 0.44, 0).rotateY(Math.PI / 2 - 0.35).translate(x0 + 0.55 + i * 0.03, 0.13, z + i * 0.2), rod(0.022, 0.44, 6).translate(x0 + 0.32 + i * 0.03, 0.35, z + i * 0.2), rod(0.022, 0.44, 6).translate(x0 + 0.78 + i * 0.03, 0.35, z + i * 0.2 + 0.08));
      rack.push(boxGeo(0.05, 0.05, 1.0, x0 + 0.34, 0.16, z + 0.4), boxGeo(0.05, 0.05, 1.0, x0 + 0.86, 0.16, z + 0.44));
      solid(x0 + 0.6, z + 0.42, 0.35, 0.55, 0.8);
    }
    add(rack, frameMat);
    wash(9, 9, x0 + 0.06, 5, -23, 0, Math.PI / 2, 0x6d5f7c, 0.16);
    wash(8, 7, x0 + 0.06, 4.6, -3.5, 0, Math.PI / 2, 0x9fa9a0, 0.2);
  }

  // ---------- Toyota Service: тёмно-серое здание, рейки поверху, ворота с окошками ----------
  {
    const [za, zc] = TOYOTA.service, len = zc - za, cz = (za + zc) / 2, W = ex - gx, hi = 9;
    const wall = dim(std(0x5a5f6b, 0.8), 0.42, 0.44, 0.62), dark = dim(std(0x23262f, 0.6, 0.2), 0.6, 0.6, 0.9);
    add([boxGeo(W, 5.9, len, gx + W / 2, 2.95, cz)], wall);
    add([boxGeo(W, hi - 5.9, len, gx + W / 2, (hi + 5.9) / 2, cz), ribs(gx, -1, za, zc, 5.95, hi - 0.05, 0.16, 0.09)], dark);
    add([boxGeo(0.16, 5.9, 0.35, gx - 0.06, 2.95, zc - 0.2), boxGeo(0.16, 5.9, 0.3, gx - 0.06, 2.95, -21.9), boxGeo(0.16, 5.9, 0.35, gx - 0.06, 2.95, za + 0.18), boxGeo(0.2, 0.18, len, gx - 0.08, 5.86, cz)], dark);
    // второй пролёт: такие же ворота, закрыты
    const leaf = dim(std(0x2b2e36, 0.5, 0.3), 0.7), glass = lit(null, 0.5, 1.6);
    add([boxGeo(0.06, 3.6, 4.2, gx - 0.03, 1.8, -26.2), ...[0.7, 1.4, 2.1, 2.8].map((y) => boxGeo(0.075, 0.03, 4.2, gx - 0.035, y, -26.2))], leaf);
    add([-27.2, -25.2].map((z) => boxGeo(0.02, 0.3, 0.42, gx - 0.075, 1.72, z)), glass);
    plane(3.6, 1.8, lit(servicePanel(), 0.95, 1.25), gx - 0.07, 5.0, -17.5, near, 0, -Math.PI / 2);
    // вывеска-флажок поперёк переулка
    add([boxGeo(1.24, 1.24, 0.14, gx - 0.95, 4.35, -20.9), boxGeo(0.4, 0.06, 0.06, gx - 0.18, 4.7, -20.9)], frameMat);
    const blade = lit(bladeSign(), 0.95, 1.7);
    for (const s of [-1, 1]) plane(1.12, 1.12, blade, gx - 0.95, 4.35, -20.9 + s * 0.076, near, 0, s > 0 ? 0 : Math.PI);
    add([boxGeo(0.04, 0.9, 1.9, gx - 0.02, 4.75, -28.5)], lit(null, 0.55, 1.3)); // светлое окно
    const hazard = dim(std(0xe0a526, 0.6), 0.5);
    add([-20.15, -14.85].map((z) => boxGeo(0.2, 1.0, 0.2, gx - 0.45, 0.5, z)), hazard);
    for (const z of [-20.15, -14.85]) solid(gx - 0.45, z, 0.12, 0.12, 1);
    wash(8, 7, gx - 0.12, 3.4, -18, 0, -Math.PI / 2, 0x4a4fc0, 0.34);
    wash(3, 5, gx - 0.13, 6.8, -17.6, 0, -Math.PI / 2, 0xff3020, 0.3);
    wash(12, 8, gx - 3.4, 0.03, -18, -Math.PI / 2, 0, 0x7d84ff, 0.3);
  }

  // ---------- Toyota Salon: светлый фасад, у дороги — высокие витрины на две стороны ----------
  {
    const [za] = TOYOTA.salon, hi = 9.8, gl = 6.4, zg = -5.4, back = -9, E = ex - 3;
    const white = dim(std(0xc9cbca, 0.7), 0.5, 0.5, 0.48), dark = dim(std(0x24262b, 0.55, 0.2), 0.7);
    const room = std(0xe4e2de, 0.9, 0, { emissive: 0xfff6ea, emissiveIntensity: 0 }), floor = std(0xc9c6c0, 0.25, 0.1, { emissive: 0xfff6ea, emissiveIntensity: 0 });
    glowOn(room, 0, 0.75);
    glowOn(floor, 0, 0.3);
    const wallEnd = ex - gx;
    add([
      boxGeo(wallEnd, gl, back - za, gx + wallEnd / 2, gl / 2, (za + back) / 2), // глухой тыл
      boxGeo(0.3, gl, zg - back, gx + 0.15, gl / 2, (zg + back) / 2),
      boxGeo(ex - E, gl, -back, (E + ex) / 2, gl / 2, back / 2),
      boxGeo(wallEnd + 0.12, hi - gl, -za + 0.12, gx + wallEnd / 2, (hi + gl) / 2, za / 2),
    ], white);
    const seams = [];
    for (let z = za + 2.7; z < -0.5; z += 2.7) seams.push(boxGeo(0.02, hi - gl, 0.03, gx - 0.065, (hi + gl) / 2, z));
    seams.push(boxGeo(0.02, 0.03, -za, gx - 0.065, 8.1, za / 2));
    add([...seams, boxGeo(0.5, hi + 0.7, 0.4, gx - 0.12, (hi + 0.7) / 2, za + 0.05), boxGeo(0.34, gl + 0.6, 0.45, gx - 0.12, (gl + 0.6) / 2, zg)], dark);
    // высокое тёмное окно и серая дверь склада
    add([boxGeo(0.05, 3.2, 2.0, gx - 0.03, 4.95, -9.7)], std(0x26313a, 0.1, 0.7, { envMap: skyEnv }));
    add([-10.35, -9.7, -9.05].map((z) => boxGeo(0.07, 3.2, 0.05, gx - 0.04, 4.95, z)), dark);
    add([boxGeo(0.05, 2.7, 1.9, gx - 0.03, 1.35, -7.4)], dim(std(0x7c7f80, 0.6, 0.3), 0.5));
    // рейки у двери и круглый знак
    add(Array.from({ length: 15 }, (_, i) => boxGeo(0.07, 0.1, 1.0, gx - 0.05, 0.3 + i * 0.22, -12.75)), dim(std(0xb8ad97, 0.7), 0.65));
    add([rod(0.5, 0.1, 28).rotateX(Math.PI / 2).translate(gx - 0.72, 3.75, -12.75), boxGeo(0.3, 0.06, 0.06, gx - 0.15, 3.75, -12.75)], frameMat);
    const disc = lit(roundSign(), 0.95, 1.8, { transparent: true });
    for (const s of [-1, 1]) plane(0.94, 0.94, disc, gx - 0.72, 3.75, -12.75 + s * 0.056, near, 0, s > 0 ? 0 : Math.PI);
    // витрины: внутри светлый зал с машинами
    add([groundGeo(gx + 0.1, back, E, -0.05, 0.1)], floor);
    plane(E - gx, -back, room, (gx + E) / 2, gl - 0.02, back / 2, near, Math.PI / 2);
    plane(E - gx, gl, room, (gx + E) / 2, gl / 2, back + 0.02, near);
    plane(-back, gl, room, E - 0.02, gl / 2, back / 2, near, 0, -Math.PI / 2);
    plane(E - gx, 0.25, std(RED, 0.5), (gx + E) / 2, 3.4, back + 0.05, near);
    add([-7, -4.4, -1.8].map((z) => boxGeo(E - gx - 2, 0.03, 0.12, (gx + E) / 2, gl - 0.05, z)), new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }));
    const inside = { block: false, y: 0.1 };
    car(near, 'camry', '#7a1f24', 4.63, 1.78, gx + 4.4, -4.4, 0.5, inside);
    car(near, 'camry', '#f2f2f0', 4.89, 1.84, gx + 11, -4.6, -0.5, inside);
    if (!mobile) car(near, 'bz4x', '#9fa3a8', 4.69, 1.86, gx + 17, -4.8, 0.5, inside);
    const pane = std(0x9fb4c2, 0.05, 0.7, { transparent: true, opacity: 0.15, depthWrite: false, envMap: skyEnv, side: THREE.DoubleSide, forceSinglePass: true });
    plane(-zg, gl, pane, gx, gl / 2, zg / 2, near, 0, -Math.PI / 2);
    plane(E - gx, gl, pane, (gx + E) / 2, gl / 2, 0, near);
    const bars = [boxGeo(0.12, 0.14, -zg, gx, 0.12, zg / 2), boxGeo(E - gx, 0.14, 0.12, (gx + E) / 2, 0.12, 0), boxGeo(0.1, 0.07, -zg, gx, 3.2, zg / 2), boxGeo(E - gx, 0.07, 0.1, (gx + E) / 2, 3.2, 0)];
    for (const z of [-3.6, -1.8]) bars.push(boxGeo(0.1, gl, 0.07, gx, gl / 2, z));
    for (let i = 0; i <= 10; i++) bars.push(boxGeo(0.08, gl, 0.1, gx + ((E - gx) * i) / 10, gl / 2, 0));
    add(bars, frameMat);
    add([boxGeo(wallEnd + 0.16, 0.16, 0.05, gx + wallEnd / 2, gl + 0.1, 0.08)], std(RED, 0.5));
    const sign = textSign('Toyota Salon', 8, { bg: '#c9cbca', color: '#b20f28', size: 92, weight: 700 }), sh = 160 / 1024;
    evening.push((k) => sign.color.setScalar(1 - 0.35 * k));
    plane(8, 8 * sh, sign, gx + 7.5, 8.1, 0.075, near);
    wash(9, 9, gx - 2.6, 0.03, -3, -Math.PI / 2, 0, 0xfff3d6, 0.5);
    wash(5, 4, gx - 1.6, 0.03, -11, -Math.PI / 2, 0, 0xffffff, 0.5);
    wash(10, 5, gx - 0.09, 7.6, -4, 0, -Math.PI / 2, 0xfff1d0, 0.35);
  }
  // машины у фасадов и на стоянке за сервисом (кормой к проезду)
  const sky = { sky: true };
  car(lot, 'camry', '#eceef0', 4.89, 1.84, 48.9, -24.9, 0, sky);
  car(near, 'bmw5', '#e4dfe2', 4.94, 1.87, 48.95, -3.4, 0, sky);
  const parked = [['bmw5', '#17191d', 4.94, 1.87], ['lexus', '#26303c', 4.97, 1.86], ['x5', '#101216', 4.93, 2.0], ['camry', '#3a3f46', 4.89, 1.84]];
  parked.slice(0, mobile ? 2 : 4).forEach(([id, hex, l, w], i) => car(lot, id, hex, l, w, gx + 3.1, -33 - i * 3.2, Math.PI / 2, sky));

  // ---------- Конец переулка: баннер, чёрная стена со словом TOYOTA, контейнер, будка, шлагбаум ----------
  const white = dim(std(0xdfe3e3, 0.7), 0.62), fenceTex = sheetTexture('#cfd8d8', '#93a0a2', '#7f8b8d');
  const fence = glowOn(dim(std(0xffffff, 0.6, 0.15, { map: fenceTex, emissive: 0xdff2f0, emissiveMap: fenceTex, emissiveIntensity: 0 }), 0.45), 0, 0.36);
  {
    const zf = zb + 0.25, bx = 42.6, bw = 14.6;
    add([boxGeo(bw + 0.2, 3.2, 0.12, bx + bw / 2, 1.9, zf - 0.08), ...Array.from({ length: 6 }, (_, i) => boxGeo(0.1, 3.6, 0.1, bx + (i * bw) / 5, 1.8, zf - 0.2))], frameMat);
    const map = new THREE.TextureLoader().load('img/banner.webp');
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    plane(bw, bw * (580 / 3072), lit(map, 0.86, 0.95), bx + bw / 2, 0.45 + (bw * 580) / 3072 / 2, zf, near);
    // чёрная стена справа
    add([boxGeo(0.16, 4.2, 10, P.x1 + 0.3, 2.1, -53)], dim(std(0x17181c, 0.7), 0.7));
    const vert = canvas(256, 1024, (g) => { g.fillStyle = '#17181c'; g.fillRect(0, 0, 256, 1024); emblem(g, 128, 120, 80, '#fff'); g.fillStyle = '#fff'; g.font = '700 118px Montserrat, Arial, sans-serif'; g.textAlign = 'center'; [...'TOYOTA'].forEach((c, i) => g.fillText(c, 128, 340 + i * 125)); });
    plane(1.0, 4.0, lit(vert, 0.95, 1.1), P.x1 + 0.2, 2.1, -55.5, near, 0, -Math.PI / 2);
    add([boxGeo(0.2, 2.4, 18, P.x1 + 0.3, 1.2, -39)], dim(std(0x8d9194, 0.8), 0.5));
    // мусорный контейнер и доски
    add([boxGeo(1.5, 1.0, 0.95, 53.2, 0.78, -56.6), boxGeo(1.62, 0.09, 1.07, 53.2, 1.3, -56.6), ...[-0.6, 0.6].map((d) => boxGeo(0.12, 0.28, 0.6, 53.2 + d, 0.14, -56.6)), ...[-0.5, -0.1, 0.3].map((d) => boxGeo(0.06, 0.9, 0.04, 53.2 + d, 0.8, -56.11))], dim(std(0x8b9a97, 0.6, 0.3), 0.5));
    solid(53.2, -56.6, 0.8, 0.55, 1.3);
    add([0, 1, 2, 3, 4].map((i) => new THREE.BoxGeometry(2.0 + i * 0.12, 0.05, 0.16).rotateY(0.12 * i - 0.2).translate(55.4, 0.05 + i * 0.05, -56.5 + (i % 2) * 0.2)), dim(std(0xa98d63, 0.9), 0.5));
    // будка охраны на углу навеса
    const hx = 41.6, hz = -47.6;
    add([boxGeo(1.8, 2.45, 2.2, hx, 1.24, hz), boxGeo(2.1, 0.12, 2.6, hx, 2.55, hz)], white);
    add([boxGeo(0.04, 0.9, 1.4, hx + 0.905, 1.55, hz), boxGeo(1.2, 0.9, 0.04, hx, 1.55, hz - 1.105), boxGeo(0.7, 1.9, 0.03, hx - 0.3, 1.05, hz + 1.105)], glowOn(std(0x35424c, 0.12, 0.6, { envMap: skyEnv, emissive: 0xffe2b0, emissiveIntensity: 0 }), 0, 0.25));
    solid(hx, hz, 0.95, 1.15, 2.6);
    // шлагбаум, поднят
    add([boxGeo(0.35, 1.05, 0.35, kerbX - 0.2, 0.52, -45.3)], dim(std(0xc9a227, 0.6), 0.5));
    add(Array.from({ length: 8 }, (_, i) => boxGeo(0.09, 0.5, 0.06, 0, 0.25 + i * 0.5, 0)).filter((_, i) => i % 2 === 0).map((g) => g.rotateX(0.1).translate(kerbX - 0.2, 1.0, -45.3)), dim(std(0xb52a2a, 0.6), 0.5));
    add(Array.from({ length: 8 }, (_, i) => boxGeo(0.088, 0.5, 0.058, 0, 0.25 + i * 0.5, 0)).filter((_, i) => i % 2 === 1).map((g) => g.rotateX(0.1).translate(kerbX - 0.2, 1.0, -45.3)), white);
    solid(kerbX - 0.2, -45.3, 0.2, 0.2, 1.1);
    wash(20, 7, 50, 2.4, zf + 0.03, 0, 0, 0xeaf6ff, 0.26);
    wash(24, 20, 47, 0.03, -47, -Math.PI / 2, 0, 0xe9f1ea, 0.4);
  }

  // ---------- Забор вдоль проезда: профлист, опоры, жёлтая газовая труба ----------
  {
    const z = zb + 0.7, a = -106, b = 42.4;
    add([sheet(a, b, 0.35, 3.1, z, 1)], fence, lane);
    add([boxGeo(b - a, 0.06, 0.1, (a + b) / 2, 3.12, z + 0.02), ...Array.from({ length: 50 }, (_, i) => boxGeo(0.07, 3.1, 0.07, a + 0.3 + i * 3, 1.55, z + 0.06))], dim(std(0x8d9899, 0.5, 0.4), 0.55), lane);
    add([boxGeo(b - 5, 0.95, 0.06, (b + 5) / 2, 0.52, z + 0.07), boxGeo(5 - a, 0.35, 0.05, (a + 5) / 2, 0.17, z + 0.03)], dim(std(0x57514d, 0.9), 0.5), lane);
    const pipe = dim(std(0xe0b422, 0.45, 0.1), 0.6, 0.58, 0.5), up = [];
    for (const [y, r] of [[2.12, 0.075], [1.88, 0.045]]) up.push(rod(r, b - a).rotateZ(Math.PI / 2).translate((a + b) / 2, y, z + 0.32));
    for (const x of [14, 14.9]) up.push(rod(0.045, 1.1).translate(x, 1.4, z + 0.32));
    up.push(rod(0.045, 0.9).rotateZ(Math.PI / 2).translate(14.45, 0.86, z + 0.32));
    add(up, pipe, lane);
    add(Array.from({ length: 25 }, (_, i) => boxGeo(0.05, 0.05, 0.36, a + 2 + i * 6, 1.98, z + 0.2)), frameMat, lane);
    wash(46, 4.2, 26, 1.9, z + 0.04, 0, 0, 0xe6fbff, 0.4, lane);
    wash(60, 4.2, -22, 1.9, z + 0.04, 0, 0, 0xd2f0f2, 0.22, lane);
    wash(16, 3.6, -84, 1.7, z + 0.04, 0, 0, 0xd8e6ff, 0.34, lane);
  }
  // пластиковые ограждения: сине-красные, изредка жёлтые
  {
    const s = new THREE.Shape([[-0.24, 0], [0.24, 0], [0.22, 0.2], [0.1, 0.5], [0.085, 0.86], [-0.085, 0.86], [-0.1, 0.5], [-0.22, 0.2]].map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(s, { depth: 1.2, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 1 }).translate(0, 0, -0.6).rotateY(Math.PI / 2);
    const slots = mergeGeometries([-1, 1].flatMap((f) => [-0.36, -0.18, 0, 0.18, 0.36].map((x) => new THREE.BoxGeometry(0.07, 0.3, 0.03).rotateX(-f * 0.37).translate(x, 0.33, f * 0.178))));
    const list = [], put = (a, b, z) => { for (let x = a, i = 0; x < b; x += 1.29, i++) list.push([x, 0, z + Math.sin(i * 7.3) * 0.04, Math.sin(i * 3.1) * 0.025, i % 17 === 11 ? 0xd9a82c : i % 2 ? 0xb93240 : 0x1b2f8a]); };
    put(-20.5, 40, L.z1 + 0.1);
    put(-13, 38, L.z0 - 0.1);
    many(geo, dim(std(0xffffff, 0.45), 0.55), list);
    many(slots, dim(std(0xc9ccd4, 0.6), 0.5), list.map(([x, y, z, r]) => [x, y, z, r]));
  }

  // ---------- Навес с машинами за салоном, сетка вокруг ----------
  {
    const zf = L.z1 + 0.42, net = dim(new THREE.MeshStandardMaterial({ map: meshTexture(), alphaTest: 0.35, transparent: false, side: THREE.DoubleSide, roughness: 0.5, metalness: 0.3 }), 0.5);
    const hy = 2.4;
    add([sheet(G.x0, G.x1 + 1, 0.15, hy, zf, 1, 0.4, 2.2)], net, lane);
    add([sheetX(-46, -28.6, 0.15, hy, G.x1 + 1, 1, 0.4, 2.2)], net);
    const posts = [];
    for (let x = G.x0; x <= G.x1 + 1; x += 2.5) posts.push(boxGeo(0.07, hy + 0.1, 0.07, x, hy / 2, zf));
    for (let z = -46; z <= -28.6; z += 2.5) posts.push(boxGeo(0.07, hy + 0.1, 0.07, G.x1 + 1, hy / 2, z));
    add(posts, white);
    solid(G.x1 + 1, -37.3, 0.08, 8.8, 2.4);
    // крыша: волнистый лист в два ската, балки и стойки
    const roofTex = sheetTexture('#c9bd93', '#8d8260', '#75694a');
    const roof = glowOn(dim(std(0xffffff, 0.7, 0.1, { map: roofTex, side: THREE.DoubleSide, emissive: 0xfff0b8, emissiveMap: roofTex, emissiveIntensity: 0 }), 0.35), 0, 0.12);
    const mid = (G.z0 + G.z1) / 2, half = (G.z1 - G.z0) / 2, slope = Math.atan2(0.7, half), len = Math.hypot(half, 0.7) + 0.4;
    add([1, -1].map((s) => { const g = new THREE.PlaneGeometry(G.x1 - G.x0 + 0.8, len), uv = g.attributes.uv; for (let i = 0; i < 4; i++) uv.setXY(i, uv.getX(i) * 36, uv.getY(i)); return g.rotateX(-Math.PI / 2 + s * slope).translate((G.x0 + G.x1) / 2, 3.45, mid + (s * half) / 2); }), roof);
    const steel = [];
    for (let x = G.x0; x <= G.x1 + 0.1; x += 7) { for (const [z, h] of [[G.z0 + 0.2, 3.05], [mid, 3.75], [G.z1 - 0.2, 3.05]]) steel.push(boxGeo(0.12, h, 0.12, x, h / 2, z)); for (const s of [-1, 1]) steel.push(new THREE.BoxGeometry(0.08, 0.14, len).rotateX(s * slope).translate(x, 3.36, mid + (s * half) / 2)); }
    add(steel, dim(std(0x6d6f6e, 0.6, 0.3), 0.5));
    // под навесом: машины с таможни, часть под чехлами
    const rows = mobile ? [[36.5, -46.6, 'camry', '#e9ebec'], [30.5, -46.6, 0], [21, -46.6, 'bz4x', '#e6e9ea']]
      : [[36.6, -46.6, 'camry', '#e9ebec'], [33.2, -46.6, 0], [29.8, -46.6, 'bz4x', '#2b2f35'], [26.4, -46.6, 'bz4x', '#e6e9ea'], [19.6, -46.6, 0], [16.2, -46.6, 'camry', '#15171a'], [9.4, -46.6, 'camry', '#f0f1f1'], [36.6, -36.6, 0], [31, -36.6, 'camry', '#dfe2e4']];
    for (const [x, z, id, hex] of rows) {
      if (id) { car(garage, id, hex, 4.85, 1.85, x, z, 0, { sky: true, block: false }); continue; }
      const c = buildCar({ type: 'sedan', style: 'generic', L: 4.8, W: 1.85, H: 1.5, colors: [{ hex: '#dddddd' }] }, { covered: true });
      c.position.set(x, 0, z);
      c.rotation.y = -Math.PI / 2;
      garage.add(c);
    }
    wash(34, 20, 23, 0.04, -41, -Math.PI / 2, 0, 0xe8f0dc, 0.2);
  }

  // ---------- Дальше вдоль проезда: щиты, ели, блок кондиционеров, бытовки ----------
  {
    const zf = L.z1 + 0.42;
    add([sheet(-22, G.x0, 0.1, 2.7, zf, -1)], fence, lane);
    add([sheet(-22, G.x0, 0.1, 2.7, zf + 0.02, 1)], fence, lane);
    const needles = T.needleTexture({ seed: 81 });
    const leaf = canvas(128, 128, (g) => { g.filter = 'none'; const r = rng(4); for (let i = 0; i < 260; i++) { g.strokeStyle = `rgb(${30 + r() * 30},${58 + r() * 46},${34 + r() * 24})`; g.lineWidth = 1.5; const x = 64 + (r() - 0.5) * 90, y = 64 + (r() - 0.5) * 90, a = r() * 6.3; g.beginPath(); g.moveTo(x, y); g.lineTo(x + Math.cos(a) * 18, y + Math.sin(a) * 18); g.stroke(); } });
    const crown = new THREE.InstancedMesh(crownGeo(mobile ? 60 : 110, 5), dim(new THREE.MeshBasicMaterial({ map: leaf, alphaTest: 0.35, side: THREE.DoubleSide, vertexColors: true, color: 0xb9c4a8 }), 0.16, 0.18, 0.2), 4);
    const m = new THREE.Matrix4(), q = new THREE.Quaternion();
    [[-24.6, -49.4, 1.0, 1.7], [-28.2, -48.6, 1.15, 1.9], [-31.6, -49.5, 0.9, 1.5], [-26.4, -45.8, 1.1, 2.0]].forEach(([x, z, s, h], i) => crown.setMatrixAt(i, m.compose(new THREE.Vector3(x, -1.6 * h, z), q.identity(), new THREE.Vector3(s, h, s))));
    crown.computeBoundingSphere();
    near.add(crown); // выше забора: видно и с улицы
    needles.dispose();
    const body = dim(std(0xffffff, 0.8, 0, { map: sidingTexture() }), 0.4), roofs = dim(std(0x4a4c50, 0.7, 0.3), 0.5);
    const cabin = (a, b, h, z = zf, d = 5) => { // бытовка: стена к проезду и торцы
      const cx = (a + b) / 2, g = [sheet(a, b, 0, h, z, -1, 1, h / 2), sheetX(z, z + d, 0, h, b, 1, 1, h / 2), sheetX(z, z + d, 0, h, a, -1, 1, h / 2)];
      add(g, body, lane);
      add([boxGeo(b - a + 0.5, 0.14, d + 0.6, cx, h + 0.06, z + d / 2)], roofs, lane);
    };
    cabin(-39.6, -34.2, 2.9);
    cabin(-61, -41.5, 3.1);
    cabin(-78, -66, 2.7, zf + 0.5);
    // наружные блоки на торце первой бытовки и в просвете
    const fan = fanTexture(), units = [[-34.0, 0.75, 1], [-34.0, 1.9, 1], [-41.2, 0.8, 1], [-41.2, 1.95, 1]];
    add(units.map(([x, y]) => boxGeo(0.34, 0.95, 1.1, x + 0.05, y, zf + 0.9)), white, lane);
    add(units.map(([x, y]) => new THREE.PlaneGeometry(0.86, 0.86).rotateY(Math.PI / 2).translate(x + 0.23, y, zf + 0.84)), dim(std(0xffffff, 0.7, 0, { map: fan }), 0.45), lane);
    add([boxGeo(0.05, 2.1, 1.0, -34.12, 1.05, zf + 2.4)], frameMat, lane);
    add([-57.5, -54.5, -51.5, -48.5, -45.5].flatMap((x) => [boxGeo(0.6, 1.15, 0.05, x, 1.75, zf - 0.02)]), glowOn(std(0x55636b, 0.2, 0.3, { emissive: 0xeaf4ff, emissiveIntensity: 0 }), 0, 0.7), lane);
    // цех в глубине двора и синий контейнер
    add([boxGeo(46, 7, 13, -46, 3.5, -38.6), boxGeo(47, 0.4, 14, -46, 7.1, -38.6)], dim(std(0xc3c6c4, 0.8), 0.32));
    add(Array.from({ length: 9 }, (_, i) => boxGeo(3.4, 1.1, 0.06, -66 + i * 5, 5.2, -45.15)), glowOn(std(0x55636b, 0.25, 0.3, { emissive: 0xf2f6df, emissiveIntensity: 0 }), 0, 0.9));
    add([boxGeo(8, 2.6, 2.5, -86.5, 1.3, zf + 1.6)], dim(std(0x3f5f7c, 0.6, 0.3), 0.4), lane);
    // сетка у выезда и ржавая бочка, доски у забора
    add([boxGeo(0.07, 2.4, 0.07, -91.5, 1.2, zf), boxGeo(0.07, 2.4, 0.07, -96, 1.2, zf)], white, lane);
    add([rod(0.29, 0.88, 18).translate(-59.6, 0.44, L.z0 - 0.15)], dim(std(0x6e3527, 0.8, 0.2), 0.5), lane);
    add([0, 1, 2].map((i) => new THREE.BoxGeometry(0.5, 2.3, 0.05).rotateX(-0.2).rotateZ(0.06 * i).translate(-38 - i * 0.55, 1.12, L.z0 - 0.35)), dim(std(0x3a3f3d, 0.8), 0.5), lane);
  }

  // ---------- Проверочный участок: «камни» двумя дорожками, неровности вразбежку, три сплошных с отражателями ----------
  {
    const stone = new THREE.SphereGeometry(STONE.r, 16, 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, STONE.h / STONE.r, 1), list = [], r = rng(9);
    STONES.forEach(({ x, z }) => list.push([x, 0, z, r() * 3, new THREE.Color().setScalar(0.72 + r() * 0.4)]));
    { const p = stone.attributes.position, u = stone.attributes.uv; for (let i = 0; i < p.count; i++) u.setXY(i, 0.5 + p.getX(i) * 2, 0.5 + p.getZ(i) * 2); }
    const grain = canvas(128, 128, (g, w, h) => { g.fillStyle = '#b9b7b1'; g.fillRect(0, 0, w, h); for (let i = 0; i < 700; i++) { const v = 90 + r() * 150; g.fillStyle = `rgba(${v},${v},${v - 6},0.5)`; g.beginPath(); g.arc(r() * w, r() * h, 1 + r() * 4, 0, 7); g.fill(); } }, true);
    many(stone, dim(std(0x8d8c88, 0.95, 0, { map: grain, bumpMap: grain, bumpScale: 1.5 }), 0.62), list);
    const seg = (len) => { const s = new THREE.Shape(); s.moveTo(-0.17, 0); s.quadraticCurveTo(-0.1, 0.058, 0, 0.058); s.quadraticCurveTo(0.1, 0.058, 0.17, 0); return new THREE.ExtrudeGeometry(s, { depth: len, bevelEnabled: false, curveSegments: 5 }).translate(0, 0, -len / 2); };
    const cap = new THREE.SphereGeometry(0.17, 12, 5, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.34, 1.1);
    const Y = dim(std(0xe2c21c, 0.6), 0.6, 0.6, 0.45), B = dim(std(0x1d1d1f, 0.75), 0.7), ys = [], bs = [], caps = [];
    const bump = (x, z, n, w) => { for (let i = 0; i < n; i++) (i % 2 ? bs : ys).push([x, 0, z + (i - (n - 1) / 2) * w]); for (const s of [-1, 1]) caps.push([x, 0, z + (s * n * w) / 2]); };
    BUMPS.forEach((b) => bump(b.x, b.z, b.full ? 9 : 5, b.full ? 0.48 : 0.4));
    const half = (q) => BUMPS.filter((b) => !!b.full === q);
    // короткие и сплошные отличаются шириной плашек
    const split = (arr, full) => arr.filter(([x]) => half(full).some((b) => b.x === x));
    for (const [arr, mat] of [[ys, Y], [bs, B]]) for (const [full, w] of [[false, 0.4], [true, 0.48]]) many(seg(w - 0.006), mat, split(arr, full));
    many(cap, B, caps);
    const eyes = [];
    for (const b of half(true)) for (let i = 0; i < 9; i++) if (i % 2) for (const d of [-0.12, 0.12]) eyes.push([b.x + 0.1, 0.05, b.z + (i - 4) * 0.48 + d]);
    const eye = new THREE.MeshBasicMaterial({ color: 0xc79a1c, toneMapped: false });
    evening.push((k) => eye.color.setRGB(0.6 + 1.6 * k, 0.45 + 0.85 * k, 0.08));
    many(new THREE.BoxGeometry(0.05, 0.03, 0.09), eye, eyes);
    const bars = new THREE.MeshBasicMaterial({ map: barsTexture(), color: 0xcfe0ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending });
    evening.push((k) => { bars.opacity = 0.42 * k; });
    for (const x of [-63, -73, -83]) plane(11, 4.4, bars, x, 0.016, -54, lane, -Math.PI / 2);
  }

  // ---------- Дальний конец: будка, столб с проводами, эстакада с машинами ----------
  {
    const w = glowOn(std(0xe8efec, 0.7, 0, { emissive: 0xeafff4, emissiveIntensity: 0 }), 0, 0.75);
    add([boxGeo(2.4, 2.7, 2.6, -110.2, 1.35, -55.2)], w, lane);
    add([boxGeo(2.7, 0.14, 2.9, -110.2, 2.77, -55.2), boxGeo(0.05, 0.5, 2.0, -108.98, 2.2, -55.2)], frameMat, lane);
    const wood = dim(std(0x4d4238, 0.95), 0.4), pole = [];
    for (const [x, z] of [[-106.5, -58.6], [-62, -60.5], [-16, -60.5], [30, -60.5]]) { pole.push(new THREE.CylinderGeometry(0.1, 0.16, 9.5, 8).translate(x, 4.75, z)); for (const y of [8.2, 9.0]) pole.push(boxGeo(0.12, 0.1, 2.2, x, y, z)); }
    for (const [a, b] of [[-106.5, -62], [-62, -16], [-16, 30]]) for (const dz of [-1, 1]) for (const y of [8.28, 9.08]) for (let i = 0; i < 6; i++) { // провисающие провода
      const at = (t) => new THREE.Vector3(a + (b - a) * t, y - 0.9 * Math.sin(Math.PI * t), -60.4 + dz), p = at(i / 6), q = at((i + 1) / 6), d = q.clone().sub(p);
      pole.push(new THREE.CylinderGeometry(0.012, 0.012, d.length(), 3).rotateZ(Math.PI / 2 + Math.atan2(d.y, d.x) + Math.PI).translate((p.x + q.x) / 2, (p.y + q.y) / 2, p.z));
    }
    add(pole, wood);
    // эстакада поперёк, за выездом
    const X = -132, conc = dim(std(0x9c9a97, 0.9), 0.3, 0.27, 0.3), deck = [boxGeo(13, 1.3, 330, X, 7.6, 10), boxGeo(0.25, 0.9, 330, X + 6.4, 8.7, 10), boxGeo(0.25, 0.9, 330, X - 6.4, 8.7, 10)];
    for (let z = -138; z < 170; z += 26) if (Math.abs(z - 25) > 11) deck.push(boxGeo(2.4, 7, 1.6, X, 3.5, z));
    add(deck, conc, near);
    const far = [], tail = [];
    for (let i = 0; i < 26; i++) { const z = -140 + i * 11.7 + (i * 37 % 7); far.push(boxGeo(0.3, 0.22, 1.5, X + 3.2, 9.5, z)); tail.push(boxGeo(0.3, 0.2, 1.4, X - 3, 9.5, z + 5)); }
    const head = lit(null, 0.55, 1.6), red = new THREE.MeshBasicMaterial({ color: 0x7a2a26, toneMapped: false });
    evening.push((k) => red.color.setRGB(0.48 + 1.3 * k, 0.16, 0.12));
    add(far, head, near);
    add(tail, red, near);
    const board = new THREE.MeshBasicMaterial({ color: 0xc9a227, toneMapped: false });
    evening.push((k) => board.color.setRGB(0.75 + 0.9 * k, 0.6 + 0.4 * k, 0.12));
    add([boxGeo(0.3, 2.2, 6, X + 6.8, 11.6, -44)], board, near);
    add([boxGeo(0.2, 4, 0.3, X + 6.8, 9.4, -46), boxGeo(0.2, 4, 0.3, X + 6.8, 9.4, -42)], frameMat, near);
  }

  // Дома за забором и за Toyota: вечером горят окна
  for (const [x, z, w, h, d, seed, base] of [[88, -40, 16, 18, 16, 3, '#c2b59f'], [104, -118, 18, 24, 14, 2, '#d8d2c6'], [8, -150, 26, 18, 14, 1, '#cbbfa9'], [-34, -140, 20, 27, 14, 6, '#cfc6b6'], [-78, -96, 30, 14, 14, 5, '#c4bcae']]) {
    const map = T.windowsTexture(seed, { base }), li = T.litWindowsTexture(seed);
    map.repeat.set(w / 24, h / 48);
    li.repeat.set(w / 24, h / 48);
    const m = dim(std(0xffffff, 0.9, 0, { map, emissive: 0xffffff, emissiveMap: li, emissiveIntensity: 0 }), 0.17, 0.21, 0.38);
    evening.push((k) => { m.emissiveIntensity = 1.3 * k * k; });
    box(w, h, d, m, x, h / 2, z, near);
  }

  // Башенные краны над стройками: в видео они видны и за баннером, и через дорогу
  {
    const parts = [], lamps = [];
    for (const [x, z, h, turn] of [[62, -128, 34, 0.5], [44, 108, 40, 2.5]]) {
      const put = (g) => parts.push(g.rotateY(turn).translate(x, 0, z));
      for (const [a, b] of [[-0.8, -0.8], [0.8, -0.8], [-0.8, 0.8], [0.8, 0.8]]) put(boxGeo(0.2, h, 0.2, a, h / 2, b));
      for (let y = 1; y < h; y += 2.4) { put(new THREE.BoxGeometry(0.12, 2.6, 0.12).rotateZ(0.6).translate(0, y, 0.8)); put(new THREE.BoxGeometry(0.12, 2.6, 0.12).rotateX(0.6).translate(0.8, y, 0)); }
      put(boxGeo(38, 0.22, 0.22, 11, h + 0.2, -0.6)); put(boxGeo(38, 0.22, 0.22, 11, h + 0.2, 0.6)); put(boxGeo(36, 0.18, 0.18, 11, h + 1.6, 0));
      for (let i = 0; i < 18; i++) put(new THREE.BoxGeometry(0.12, 1.9, 0.12).rotateZ(i % 2 ? 0.75 : -0.75).translate(-6 + i * 2, h + 0.9, 0));
      put(boxGeo(1.6, 5.5, 1.6, 0, h + 2.6, 0)); put(boxGeo(3, 2.4, 1.4, -6.5, h - 0.8, 0)); put(boxGeo(0.06, 9, 0.06, 20, h - 4.4, 0));
      for (const a of [0, 10, 20, 29]) lamps.push(boxGeo(0.5, 0.4, 0.5, a, h + (a ? 0 : 5.6), 0).rotateY(turn).translate(x, 0, z));
    }
    add(parts, dim(std(0xc99a35, 0.7, 0.2), 0.3));
    add(lamps, lit(null, 0.8, 1.9));
  }

  // ---------- Фонари: вечером горят ----------
  {
    const head = new THREE.MeshBasicMaterial({ color: 0x9aa0a6, toneMapped: false }), halo = new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const day = new THREE.Color(0x9aa0a6), eve = new THREE.Color(2.4, 2.4, 2.2);
    evening.push((k) => { head.color.lerpColors(day, eve, k); halo.opacity = 0.8 * k; });
    const poles = [], heads = [];
    for (const [x, z, h, dx, dz] of [[43.0, -57.2, 5.4, 0.5, 0.7], [gx - 0.1, -13.9, 6.9, -0.7, 0], [x0 + 0.1, -27.6, 5.6, 0.7, 0], [-64, -57.6, 5.2, 0, 0.8], [-101.5, -58, 5.6, 0.4, 0.8]]) {
      poles.push(boxGeo(0.09, h, 0.09, x, h / 2, z), boxGeo(Math.abs(dx) + 0.08, 0.07, Math.abs(dz) + 0.08, x + dx / 2, h, z + dz / 2));
      heads.push(boxGeo(0.4, 0.07, 0.4, x + dx, h - 0.06, z + dz));
      const s = new THREE.Sprite(halo);
      s.position.set(x + dx, h - 0.1, z + dz);
      s.scale.set(2.4, 2.4, 1);
      near.add(s);
    }
    add(poles, frameMat);
    add(heads, head);
  }

  return {
    // Задний проезд виден только со двора, с него самого и с выезда на улицу.
    // Машины в глубине рисуем, только когда туда есть прямой взгляд: с дороги их закрывают Abozor и Toyota Salon.
    update(cam) {
      const { x, z } = cam, at = (tx, tz) => x + ((tx - x) * z) / (z - tz); // где взгляд на точку пересекает линию фасадов (z = 0)
      lane.visible = z < -26 || x < -70;
      lot.visible = z < 0.5 ? x > HALL.maxX || z < HALL.minZ : at(57, -22) > x0 - 0.5 && at(47, -46) < gx + 0.5;
      // под навес из переулка и с дороги видно только наискось, мимо заднего угла Abozor — у каждой машины свой ответ
      const corner = HALL.minZ - 0.4, past = (tx, tz, line) => x + ((tx - x) * (z - line)) / (z - tz) > x0 - 0.3;
      garage.visible = z < corner || x > x0 || x < -60;
      const close = (c) => Math.hypot(c.position.x - x, c.position.z - z) < (mobile ? 45 : 110); // дальше машина — несколько точек
      if (garage.visible) for (const c of garage.children) c.visible = close(c) && (z < corner || x < -60 || (past(c.position.x + 2.6, c.position.z - 2.6, corner) && (z < 0.5 || past(c.position.x + 2.6, c.position.z - 2.6, 0))));
      if (lot.visible) for (const c of lot.children) c.visible = close(c);
    },
    parts: [near, lane, lot, garage],
  };
}
