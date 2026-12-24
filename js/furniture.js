// Мебель и отделка зала: кабинеты Sales Manager, стойка менеджера, ёлка, лаунж-остров.
//
// Всё собирается из мелких деталей (столешницы, ножки, кресла, листья), но сливается в один меш на материал:
// пол зала рисуется ещё раз в отражение, поэтому число вызовов отрисовки здесь важнее числа треугольников.
// Раскраска отдельных деталей — цветами вершин (vertexColors), так один материал «ткань» даёт и серые, и бежевые кресла.
// Развёртка метрическая: плитка текстуры одного размера на всех гранях (metric), дерево и ткань не растягиваются.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';

const rep = (t, aniso = 8) => {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
};

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

// UV по положению в мире: на верхних гранях (x, z), на боковых (z, y) или (x, y); swap — волокна на столешнице вдоль x.
function metric(geo, tile, swap) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv;
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i);
    const nx = Math.abs(nor.getX(i)), ny = Math.abs(nor.getY(i)), nz = Math.abs(nor.getZ(i));
    let u, v;
    if (ny >= nx && ny >= nz) { u = swap ? z : x; v = swap ? x : z; }
    else if (nx >= nz) { u = z; v = y; }
    else { u = x; v = y; }
    uv.setXY(i, u / tile, v / tile);
  }
}

class Bag {
  constructor() { this.parts = new Map(); }
  add(mat, geo, { x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1, color = [1, 1, 1], keepUV = false } = {}) {
    const g = geo.clone();
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz, 'YXZ')), new THREE.Vector3(sx, sy, sz)));
    if (!keepUV && mat.userData.tile) metric(g, mat.userData.tile, mat.userData.swap);
    if (mat.vertexColors) {
      const n = g.attributes.position.count, arr = new Float32Array(n * 3);
      for (let i = 0; i < n; i++) arr.set(color, i * 3);
      g.setAttribute('color', new THREE.BufferAttribute(arr, 3));
    }
    (this.parts.get(mat) || this.parts.set(mat, []).get(mat)).push(g);
  }
  box(mat, w, h, d, x, y, z, o = {}) { this.add(mat, new THREE.BoxGeometry(w, h, d), { ...o, x, y, z }); }
  cyl(mat, rt, rb, h, x, y, z, seg = 16, o = {}) { this.add(mat, new THREE.CylinderGeometry(rt, rb, h, seg), { ...o, x, y, z }); }
  build(parent) {
    const out = [];
    for (const [mat, list] of this.parts) {
      const merged = mergeGeometries(list, false);
      if (!merged) { console.warn('furniture: не удалось слить', mat.name); continue; }
      const mesh = new THREE.Mesh(merged, mat);
      mesh.name = 'furniture:' + mat.name;
      parent.add(mesh);
      out.push(mesh);
      list.forEach((g) => g.dispose());
    }
    return out;
  }
}

// Ярусы ёлки: [радиус юбки, высота низа, высота яруса]. Гирлянда (showroom.js) ложится на их поверхность.
const TIERS = [[1.08, 0.42, 1.05], [0.9, 0.98, 0.95], [0.7, 1.5, 0.9], [0.5, 2.0, 0.85], [0.3, 2.48, 0.8]];
const tierProfile = ([R, y0, hgt]) => [[0.12, y0 - 0.04], [R * 0.86, y0 - 0.1], [R, y0 - 0.02], [R * 0.78, y0 + hgt * 0.2], [R * 0.5, y0 + hgt * 0.55], [0.06, y0 + hgt + 0.18]];

// Радиус хвои на высоте y (по самому нижнему из ярусов, что её накрывают) — чтобы огоньки сидели на ветках, а не внутри.
export function firRadius(y) {
  let best = 0;
  for (const t of TIERS) {
    const p = tierProfile(t);
    for (let i = 0; i < p.length - 1; i++) {
      const [r0, y0] = p[i], [r1, y1] = p[i + 1];
      if (y >= Math.min(y0, y1) && y <= Math.max(y0, y1) && y0 !== y1) best = Math.max(best, r0 + ((y - y0) / (y1 - y0)) * (r1 - r0));
    }
  }
  return best;
}

export function buildFurniture({ group, mobile, minZ, OFFICE_ROOMS, OFFICE_DEPTH, DESK, TREE, ISLAND }) {
  const std = (name, p, tile = 0, swap = false) => {
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, ...p });
    m.name = name;
    m.userData.tile = tile;
    m.userData.swap = swap;
    return m;
  };
  const basic = (name, p) => {
    const m = new THREE.MeshBasicMaterial({ vertexColors: true, ...p });
    m.name = name;
    return m;
  };
  const woodTex = rep(T.woodGrainTexture({ tone: [188, 140, 92], seed: 52 }));
  const slatTex = rep(T.woodGrainTexture({ tone: [170, 122, 78], seed: 54, slats: 8, contrast: 1.1 }));
  const slatDarkTex = rep(T.woodGrainTexture({ tone: [66, 50, 42], seed: 58, slats: 8, contrast: 1.6 }));
  const fabricTex = rep(T.fabricTexture({ base: [232, 230, 226], seed: 61, size: mobile ? 128 : 256 }));
  const carpetTex = rep(T.fabricTexture({ base: [188, 190, 194], seed: 63, size: 256, coarse: 3, fuzz: 0.13 }));
  const quartzTex = rep(T.quartzTexture());
  const leafA = T.leafTexture({ light: '#5a9a4a', dark: '#23552a' });
  const leafB = T.leafTexture({ light: '#6aa65a', dark: '#2b5f31', variegated: true });
  const M = {
    oak: std('oak', { map: woodTex, bumpMap: woodTex, bumpScale: 0.6, roughness: 0.5 }, 1.0, true),
    slat: std('slat-wood', { map: slatTex, bumpMap: slatTex, bumpScale: 1.2, roughness: 0.6 }, 0.8),
    slatDark: std('slat-dark', { map: slatDarkTex, bumpMap: slatDarkTex, bumpScale: 1.4, roughness: 0.42, metalness: 0.05 }, 0.8),
    quartz: std('quartz', { map: quartzTex, roughness: 0.2 }, 1.2),
    fabric: std('fabric', { map: fabricTex, bumpMap: fabricTex, bumpScale: 0.8, roughness: 0.95 }, 0.5),
    carpet: std('carpet-grey', { map: carpetTex, bumpMap: carpetTex, bumpScale: 1.0, roughness: 1 }, 0.6),
    metal: std('metal', { roughness: 0.32, metalness: 0.85 }),
    plastic: std('plastic', { roughness: 0.5, metalness: 0.05 }),
    ceramic: std('ceramic', { roughness: 0.28 }),
    soil: std('soil', { roughness: 1 }),
    leafA: std('leaf-a', { map: leafA, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55 }),
    leafB: std('leaf-b', { map: leafB, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.55 }),
    light: basic('ceiling-light', { color: new THREE.Color(1, 0.95, 0.86), toneMapped: false }),
    led: basic('led-glow', { color: new THREE.Color(1, 0.8, 0.56), toneMapped: false }),
    screen: basic('screen', { map: T.screenTexture(), toneMapped: false }),
  };
  const word = T.wordmarkTexture({ size: 120, text: '#f1efe9' });
  M.word = basic('wordmark', { map: word.texture, transparent: true });
  const bag = new Bag();
  const plane = (w, h) => new THREE.PlaneGeometry(w, h);
  const flat = (a, b, c) => [a, b, c];

  // Лист растения: ножка внизу, наклон наружу, цвет вершин даёт разброс оттенков.
  const leafGeo = new THREE.PlaneGeometry(1, 1);
  leafGeo.translate(0, 0.5, 0);
  const plant = (cx, cy, cz, { n = 40, spread = 0.22, size = 0.6, height = 0.25, seed = 1, lean = 0.9 } = {}) => {
    const r = rng(seed);
    const count = mobile ? Math.ceil(n * 0.6) : n;
    for (let i = 0; i < count; i++) {
      const a = r() * 6.283, rad = r() * spread, s = size * (0.65 + r() * 0.55);
      const b = 0.62 + r() * 0.5;
      bag.add(r() > 0.35 ? M.leafA : M.leafB, leafGeo, {
        x: cx + Math.cos(a) * rad, y: cy + r() * height, z: cz + Math.sin(a) * rad,
        rx: 0.15 + r() * lean, ry: Math.PI / 2 - a + (r() - 0.5) * 0.5, sx: s * 0.5, sy: s, sz: 1,
        color: flat(b * (0.9 + r() * 0.2), b, b * (0.84 + r() * 0.22)),
      });
    }
  };
  const pot = (x, z, r, h, color) => {
    bag.cyl(M.ceramic, r, r * 0.78, h, x, h / 2, z, 24, { color });
    bag.cyl(M.soil, r * 0.92, r * 0.92, 0.02, x, h - 0.005, z, 20, { color: [0.18, 0.13, 0.1] });
  };

  // ---------- Кабинеты Sales Manager ----------
  const cream = [0.9, 0.88, 0.84], charcoal = [0.2, 0.21, 0.23], sand = [0.78, 0.72, 0.64], dark = [0.1, 0.1, 0.11];
  OFFICE_ROOMS.forEach(([x0, x1], ri) => {
    const xc = (x0 + x1) / 2, zb = minZ, w = x1 - x0 - 0.14, D = OFFICE_DEPTH - 0.08;
    const r = rng(500 + ri * 17);
    // пол и стена из реек
    bag.box(M.carpet, w, 0.02, D, xc, 0.011, zb + D / 2 + 0.03, { color: [0.62 + r() * 0.06, 0.63, 0.66] });
    bag.box(M.slat, w, 3.0, 0.05, xc, 1.5, zb + 0.06, { color: [0.95, 0.93, 0.9] });
    bag.box(M.metal, w, 0.08, 0.06, xc, 0.04, zb + 0.09, { color: dark }); // плинтус
    // потолочный светильник и логотип над столом
    bag.add(M.light, plane(3.1, 1.0), { x: xc, y: 3.285, z: zb + 1.9, rx: Math.PI / 2 });
    bag.add(M.word, plane(1.5, 1.5 / word.aspect), { x: xc, y: 2.3, z: zb + 0.092, keepUV: true });
    // стол: дубовая столешница, боковые щиты, передняя панель
    const dz = zb + 1.5;
    bag.box(M.oak, 1.8, 0.045, 0.85, xc, 0.74, dz, { color: [1, 0.98, 0.95] });
    for (const s of [-1, 1]) bag.box(M.metal, 0.035, 0.72, 0.78, xc + s * 0.84, 0.36, dz, { color: [0.12, 0.12, 0.13] });
    bag.box(M.slatDark, 1.64, 0.42, 0.03, xc, 0.5, dz - 0.34);
    // монитор экраном к менеджеру (спиной к залу), клавиатура и подставка
    const mz = dz + 0.08;
    bag.cyl(M.metal, 0.1, 0.12, 0.02, xc + 0.25, 0.775, mz, 20, { color: [0.15, 0.15, 0.16] });
    bag.box(M.metal, 0.035, 0.2, 0.03, xc + 0.25, 0.88, mz, { color: [0.15, 0.15, 0.16] });
    bag.box(M.plastic, 0.6, 0.36, 0.03, xc + 0.25, 1.13, mz, { color: [0.05, 0.05, 0.06] });
    bag.add(M.screen, plane(0.56, 0.32), { x: xc + 0.25, y: 1.13, z: mz - 0.0165, ry: Math.PI, keepUV: true });
    bag.box(M.plastic, 0.42, 0.016, 0.14, xc + 0.25, 0.77, dz - 0.22, { color: [0.07, 0.07, 0.08] });
    bag.box(M.plastic, 0.3, 0.012, 0.22, xc - 0.45, 0.768, dz - 0.05, { color: [0.93, 0.93, 0.9] }); // бумаги
    // кресло менеджера и два гостевых
    const chair = (cx, cz, face, col, big) => {
      const sy = big ? 0.5 : 0.45, s = big ? 0.52 : 0.46;
      bag.cyl(M.metal, 0.27, 0.27, 0.025, cx, 0.03, cz, 5, { color: dark });
      bag.cyl(M.metal, 0.03, 0.03, sy - 0.07, cx, 0.03 + (sy - 0.07) / 2, cz, 10, { color: [0.3, 0.3, 0.32] });
      bag.box(M.fabric, s, 0.08, s, cx, sy, cz, { color: col, ry: face * 0.0 });
      bag.box(M.fabric, s * 0.94, big ? 0.58 : 0.42, 0.07, cx, sy + (big ? 0.34 : 0.26), cz - face * (s / 2 - 0.03), { color: col });
      if (big) for (const sx of [-1, 1]) bag.box(M.metal, 0.04, 0.03, 0.34, cx + sx * (s / 2 + 0.01), sy + 0.22, cz, { color: dark });
    };
    chair(xc - 0.1, zb + 0.62, 1, charcoal, true); // менеджер спиной к стене: спинка со стороны стены
    chair(xc - 0.55, zb + 2.5, -1, sand, false);
    chair(xc + 0.55, zb + 2.5, -1, sand, false);
    // полка с книгами и макетом машины
    const sh = xc - 1.85;
    bag.box(M.oak, 1.3, 0.035, 0.24, sh, 1.55, zb + 0.2, { color: [1, 0.97, 0.94] });
    let bx = sh - 0.58;
    for (let i = 0; i < 9; i++) {
      const bw = 0.03 + r() * 0.03, bh = 0.18 + r() * 0.1;
      const hue = [[0.55, 0.12, 0.14], [0.86, 0.84, 0.78], [0.18, 0.28, 0.4], [0.2, 0.2, 0.22], [0.72, 0.58, 0.32]][Math.floor(r() * 5)];
      bag.box(M.plastic, bw, bh, 0.17, bx + bw / 2, 1.5675 + bh / 2, zb + 0.2, { color: hue });
      bx += bw + 0.004;
    }
    bag.box(M.metal, 0.2, 0.035, 0.085, sh + 0.45, 1.5725 + 0.0175, zb + 0.2, { color: [0.6, 0.1, 0.13] }); // макет автомобиля
    bag.box(M.metal, 0.1, 0.03, 0.07, sh + 0.44, 1.6075 + 0.015, zb + 0.2, { color: [0.6, 0.1, 0.13] });
    // растение в углу
    const px = x1 - 0.55, pz = zb + 0.6;
    pot(px, pz, 0.22, 0.5, [0.94, 0.92, 0.88]);
    plant(px, 0.5, pz, { n: 46, spread: 0.2, size: 0.75, height: 0.35, seed: 60 + ri });
  });

  // ---------- Стойка менеджера в зале ----------
  const dx = DESK.x, dz = DESK.z;
  bag.box(M.metal, 1.7, 0.09, 1.0, dx, 0.045, dz, { color: dark });
  bag.box(M.led, 1.74, 0.014, 1.04, dx, 0.095, dz, { color: [1, 1, 1] }); // подсветка снизу
  bag.box(M.slatDark, 1.8, 0.93, 1.1, dx, 0.09 + 0.465 + 0.014, dz);
  bag.box(M.quartz, 1.97, 0.05, 1.27, dx, 1.07, dz);
  bag.box(M.metal, 1.97, 0.012, 1.27, dx, 1.039, dz, { color: dark });
  bag.cyl(M.metal, 0.1, 0.12, 0.02, dx + 0.4, 1.105, dz - 0.25, 20, { color: [0.15, 0.15, 0.16] });
  bag.box(M.metal, 0.035, 0.2, 0.03, dx + 0.4, 1.21, dz - 0.25, { color: [0.15, 0.15, 0.16] });
  bag.box(M.plastic, 0.62, 0.38, 0.03, dx + 0.4, 1.46, dz - 0.25, { color: [0.05, 0.05, 0.06] });
  bag.add(M.screen, plane(0.58, 0.34), { x: dx + 0.4, y: 1.46, z: dz - 0.25 - 0.0165, ry: Math.PI, keepUV: true });
  bag.box(M.plastic, 0.28, 0.02, 0.2, dx - 0.55, 1.105, dz + 0.1, { color: [0.12, 0.12, 0.13] }); // рамка с буклетами
  for (let i = 0; i < 3; i++) bag.box(M.plastic, 0.22, 0.012, 0.15, dx - 0.55, 1.12 + i * 0.012, dz + 0.1, { color: [0.9, 0.9, 0.88 - i * 0.05], ry: (i - 1) * 0.08 });
  pot(dx - 0.8, dz - 0.3, 0.1, 0.18, cream);
  plant(dx - 0.8, 1.07 + 0.18, dz - 0.3, { n: 18, spread: 0.07, size: 0.32, height: 0.12, seed: 90 });

  // ---------- Ёлка ----------
  const tx = TREE.x, tz = TREE.z;
  pot(tx, tz, 0.4, 0.34, [0.93, 0.92, 0.9]);
  bag.cyl(M.slatDark, 0.1, 0.15, 0.7, tx, 0.62, tz, 10, { keepUV: true });
  const needles = new THREE.MeshStandardMaterial({ map: rep(T.needleTexture()), color: 0xa0b8a2, roughness: 0.95 });
  needles.map.repeat.set(5, 1.4);
  needles.name = 'fir-needles';
  const treeGeos = TIERS.map((tier, i) => {
    const R = tier[0];
    const pts = tierProfile(tier).map(([a, b]) => new THREE.Vector2(a, b));
    const g = new THREE.LatheGeometry(pts, 56);
    const pos = g.attributes.position;
    for (let k = 0; k < pos.count; k++) {
      const x = pos.getX(k), z = pos.getZ(k), rad = Math.hypot(x, z);
      if (rad < 0.1) continue;
      const th = Math.atan2(z, x);
      const f = 1 + 0.13 * Math.cos(11 * th + i * 1.7) + 0.06 * Math.cos(27 * th + i) + 0.04 * Math.sin(5 * th - i);
      pos.setXYZ(k, x * f, pos.getY(k) - 0.06 * Math.max(0, Math.cos(11 * th + i * 1.7)) * (rad / R), z * f);
    }
    g.computeVertexNormals();
    g.translate(tx, 0, tz);
    return g;
  });
  const fir = mergeGeometries(treeGeos, false);
  group.add(Object.assign(new THREE.Mesh(fir, needles), { name: 'furniture:fir' }));

  // ---------- Лаунж: клумба с растениями ----------
  const ix = ISLAND.x, iz = ISLAND.z;
  bag.box(M.ceramic, 2.4, 0.5, 0.9, ix, 0.25, iz - 0.1, { color: [0.9, 0.88, 0.84] });
  bag.box(M.soil, 2.26, 0.02, 0.76, ix, 0.505, iz - 0.1, { color: [0.17, 0.12, 0.09] });
  plant(ix - 0.75, 0.5, iz - 0.12, { n: 70, spread: 0.3, size: 1.2, height: 0.5, seed: 31, lean: 0.7 });
  plant(ix + 0.05, 0.5, iz - 0.18, { n: 80, spread: 0.32, size: 1.5, height: 0.55, seed: 32, lean: 0.6 });
  plant(ix + 0.8, 0.5, iz - 0.06, { n: 60, spread: 0.28, size: 1.1, height: 0.45, seed: 33, lean: 0.75 });

  const meshes = bag.build(group);
  return { meshes, materials: M, needles };
}
