// Что видно через дорогу от салона (по снимку с парковки): недостроенный монолитный дом с двумя жёлтыми кранами, зелёный забор
// с локомотивами за ним, остановка, голые зимние деревья, невысокие дома в дымке. Расстояния на глаз, не обмер.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { ROAD } from './layout.js';

const std = (color, roughness = 0.9, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const boxGeo = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const rnd = (seed) => { let s = seed; return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296); };

// Голое дерево: ветви делятся на две-три, каждая тоньше и короче прежней. Высота около 7,5 м.
export function bareTreeGeo(seed, depth = 6) {
  const r = rnd(seed), parts = [], up = new THREE.Vector3(0, 1, 0), q = new THREE.Quaternion(), m = new THREE.Matrix4(), one = new THREE.Vector3(1, 1, 1);
  const grow = (from, dir, len, rad, n) => {
    const to = from.clone().addScaledVector(dir, len), end = rad * (n === depth ? 0.72 : 0.6), sides = n >= depth - 1 ? 6 : n > 2 ? 4 : 3;
    const g = new THREE.CylinderGeometry(end, rad, len, sides, 1, true).toNonIndexed();
    parts.push(g.applyMatrix4(m.compose(from.clone().add(to).multiplyScalar(0.5), q.setFromUnitVectors(up, dir), one)));
    if (!n) return;
    const kids = n >= depth - 1 ? 3 : 2 + (r() > 0.45), spin = r() * 6.28;
    for (let i = 0; i < kids; i++) {
      const a = spin + (i / kids) * 6.28 + r() * 0.7, tilt = (n === depth ? 0.5 : 0.42) + r() * 0.42;
      const side = new THREE.Vector3(Math.cos(a), 0, Math.sin(a)).addScaledVector(dir, -dir.dot(new THREE.Vector3(Math.cos(a), 0, Math.sin(a)))).normalize();
      grow(to, dir.clone().multiplyScalar(Math.cos(tilt)).addScaledVector(side, Math.sin(tilt)).addScaledVector(up, 0.12).normalize(), len * (0.62 + r() * 0.22), end, n - 1);
    }
  };
  grow(new THREE.Vector3(0, -0.1, 0), new THREE.Vector3(0.03, 1, 0.02).normalize(), 2.3, 0.15, depth);
  return mergeGeometries(parts);
}

// Туя-конус: карточки с хвоей на конусе, свет запечён в вершины. Высота 1,9 м.
export function thujaGeo(cards, seed, sun) {
  const r = rnd(seed), n = new THREE.Vector3(), q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), parts = [];
  for (let i = 0; i < cards; i++) {
    const h = Math.sqrt((i + 0.5) / cards), y = 1.86 - 1.72 * h, a = i * 2.39996, R = 0.44 * Math.min(1, h * 1.12) * (h > 0.93 ? 0.8 : 1) * (0.72 + r() * 0.3);
    n.set(Math.cos(a), 0.35, Math.sin(a)).normalize();
    q.setFromEuler(e.set((r() - 0.5) * 0.7, -a + Math.PI / 2 + (r() - 0.5), (r() - 0.5) * 0.8));
    const k = 0.3 + r() * 0.16, light = 0.34 + 0.62 * Math.max(0, n.dot(sun)) + r() * 0.12;
    const g = new THREE.PlaneGeometry(k, k * 1.3).applyMatrix4(m.compose(new THREE.Vector3(Math.cos(a) * R, y, Math.sin(a) * R), q, new THREE.Vector3(1, 1, 1)));
    g.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [light, light, light * 0.88]), 3));
    parts.push(g);
  }
  return mergeGeometries(parts);
}

const lattice = () => { // решётка крана: стойки и раскосы
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d');
  g.strokeStyle = '#d79a1c';
  g.fillStyle = 'rgba(215,154,28,0.004)';
  g.fillRect(0, 0, 128, 128);
  g.lineWidth = 15; g.beginPath(); g.moveTo(8, 0); g.lineTo(8, 128); g.moveTo(120, 0); g.lineTo(120, 128); g.stroke();
  g.lineWidth = 9; g.beginPath(); g.moveTo(8, 0); g.lineTo(120, 64); g.lineTo(8, 128); g.moveTo(8, 64); g.lineTo(120, 64); g.stroke();
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
};
const truss = (w, len) => { // четыре грани решётки вдоль y
  const list = [0, 1, 2, 3].map((i) => {
    const g = new THREE.PlaneGeometry(w, len), uv = g.attributes.uv;
    for (let k = 0; k < uv.count; k++) uv.setY(k, (uv.getY(k) * len) / w);
    return g.translate(0, len / 2, w / 2).rotateY((i * Math.PI) / 2);
  });
  return mergeGeometries(list);
};

// cityMat(seed, w, h, base) — материал жилого дома с окнами из showroom.js
export function buildCity({ group, mobile, sun, box, cityMat }) {
  const tinted = []; // материалы, которые вечером темнеют: [материал, дневной цвет]
  const day = (m) => { tinted.push([m, m.color.clone()]); return m; };
  const add = (geos, mat) => { const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat); group.add(m); return m; };

  // ---------- Недострой ----------
  {
    const concrete = day(std(0xb7aa98, 0.95)), dark = day(std(0x3b3733, 1)), W = 58, D = 17, F = 12, h = 3.3, x0 = -52, z0 = 104, open = 17; // open — ширина ещё не закрытой части
    const parts = [], inside = [];
    for (let f = 0; f <= F; f++) parts.push(boxGeo(W, 0.32, D, x0 + W / 2, f * h, z0 + D / 2));
    for (let f = 0; f < F; f++) {
      const y = f * h + h / 2;
      for (let x = 0; x <= open; x += 4.25) for (const z of [0.5, D / 2, D - 0.5]) parts.push(boxGeo(0.45, h, 0.45, x0 + 0.4 + x, y, z0 + z));
      const n = 15, step = (W - open) / n;
      for (let i = 0; i <= n; i++) parts.push(boxGeo(1.05, h, 0.3, x0 + open + i * step, y, z0 + 0.15));
      parts.push(boxGeo(W - open, 0.75, 0.25, x0 + open + (W - open) / 2, y - h / 2 + 0.4, z0 + 0.2));
      for (let i = 0; i < 4; i++) { const g = boxGeo(1.4, h, 0.3, 0, 0, 0).rotateY(Math.PI / 2); for (const x of [x0 + 0.15, x0 + W - 0.15]) parts.push(g.clone().translate(x, y, z0 + 1.2 + i * 4.8)); }
    }
    parts.push(boxGeo(7, 5, 6, x0 + 30, F * h + 2.5, z0 + 9), boxGeo(0.3, F * h, 5, x0 + 7, (F * h) / 2, z0 + 11));
    inside.push(boxGeo(W - open - 1, F * h, 0.2, x0 + open + (W - open) / 2, (F * h) / 2, z0 + 5), boxGeo(open, F * h, 0.2, x0 + open / 2, (F * h) / 2, z0 + 14));
    add(parts, concrete);
    add(inside, dark);
    // Краны: башня, поднятая стрела, противовес, трос
    const steel = day(new THREE.MeshStandardMaterial({ map: lattice(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.6, metalness: 0.1 })), solidMat = day(std(0xc98f1e, 0.6)), tr = [], so = [];
    for (const [x, z, H, len, turn, tilt] of [[x0 - 4, z0 + 4, 50, 30, 2.75, 1.32], [x0 + W + 4, z0 + 6, 52, 24, -0.5, 2.05]]) {
      tr.push(truss(1.9, H).translate(x, 0, z));
      tr.push(truss(1.3, len).rotateZ(-tilt).rotateY(turn).translate(x, H + 1, z));
      tr.push(truss(1.3, 9).rotateZ(1.5).rotateY(turn).translate(x, H + 1, z));
      so.push(boxGeo(2.4, 2.4, 2.4, x, H + 0.6, z), new THREE.BoxGeometry(2.2, 2.4, 1.8).translate(-8, 0, 0).rotateY(turn).translate(x, H + 0.4, z));
      so.push(new THREE.CylinderGeometry(0.05, 0.05, 20, 4).translate(Math.sin(tilt) * len * 0.96, Math.cos(tilt) * len * 0.96 - 10, 0).rotateY(turn).translate(x, H + 1, z));
    }
    add(tr, steel);
    add(so, solidMat);
  }

  // ---------- Забор и локомотивы за ним ----------
  const fz = 60;
  {
    const green = day(std(0x2f6b4c, 0.7, 0.1)), rails = [];
    for (let x = -120; x < 150; x += 3) rails.push(boxGeo(0.09, 2.3, 0.09, x, 1.15, fz));
    for (const y of [0.35, 1.2, 2.1]) rails.push(boxGeo(270, 0.06, 0.05, 15, y, fz));
    for (let x = -120; x < 150; x += mobile ? 0.6 : 0.3) rails.push(boxGeo(0.03, 1.9, 0.03, x, 1.2, fz));
    add(rails, green);
    const body = day(std(0x2d7350, 0.5, 0.2)), black = day(std(0x1c1d1f, 0.6, 0.3)), yellow = day(std(0xc9a531, 0.6)), glass = day(std(0x1a222a, 0.15, 0.4)), g = [], b = [], y = [], w = [];
    for (const [x, L] of [[38, 17], [56.5, 17], [-66, 15]]) { // тепловозы
      g.push(boxGeo(L, 2.5, 2.9, x, 2.7, fz + 8), boxGeo(L * 0.94, 0.5, 2.5, x, 4.15, fz + 8), boxGeo(2.6, 1.0, 2.8, x - L / 2 + 1.6, 4.4, fz + 8));
      y.push(boxGeo(L + 0.04, 0.22, 2.94, x, 2.35, fz + 8));
      b.push(boxGeo(L * 0.96, 0.5, 2.6, x, 1.2, fz + 8));
      for (let i = 0; i < 6; i++) b.push(new THREE.CylinderGeometry(0.5, 0.5, 2.2, 12).rotateX(Math.PI / 2).translate(x - L * 0.42 + i * L * 0.168, 0.7, fz + 8));
      for (let i = 0; i < 5; i++) w.push(boxGeo(1.2, 0.7, 0.05, x - L * 0.3 + i * L * 0.16, 3.4, fz + 6.53));
      w.push(boxGeo(1.7, 0.6, 2.84, x - L / 2 + 1.4, 4.5, fz + 8));
    }
    { // паровоз
      const x = 14, z = fz + 8;
      b.push(new THREE.CylinderGeometry(1.0, 1.0, 9, 18).rotateZ(Math.PI / 2).translate(x, 3.0, z), boxGeo(3, 3.2, 2.9, x + 6, 3.2, z), boxGeo(3.4, 0.2, 3.2, x + 6, 4.9, z), new THREE.CylinderGeometry(0.42, 0.34, 1.2, 12).translate(x - 3.6, 4.4, z), new THREE.CylinderGeometry(0.4, 0.45, 0.7, 12).translate(x - 1, 4.2, z), boxGeo(13, 0.4, 2.4, x + 1, 1.7, z), boxGeo(7, 2.6, 2.8, x + 11.6, 2.8, z));
      for (let i = 0; i < 5; i++) b.push(new THREE.CylinderGeometry(0.75, 0.75, 1.9, 16).rotateX(Math.PI / 2).translate(x - 3.4 + i * 1.75, 0.9, z));
    }
    add(g, body); add(b, black); add(y, yellow); add(w, glass);
  }

  // ---------- Остановка ----------
  {
    const x = 26, z = ROAD.farWalk - 1.1, metal = day(std(0x46604f, 0.5, 0.3)), parts = [boxGeo(11, 0.22, 2.4, x, 2.85, z), boxGeo(10, 0.08, 0.4, x, 0.5, z + 0.7)];
    for (let i = 0; i < 5; i++) parts.push(boxGeo(0.1, 2.8, 0.1, x - 5 + i * 2.5, 1.4, z + 1));
    add(parts, metal);
    const pane = new THREE.Mesh(new THREE.PlaneGeometry(10, 1.9), day(std(0x9fb2ba, 0.1, 0.3, { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false, forceSinglePass: true })));
    pane.position.set(x, 1.55, z + 1);
    group.add(pane);
  }

  // ---------- Дома вдали ----------
  const r = rnd(77), bases = ['#cbbfa9', '#d8d2c6', '#c2b59f', '#d6cdbd', '#bdb3a2', '#cfc6b6'], roofs = [];
  const far = [[-128, 150, 44, 27, 1], [-96, 210, 30, 48, 2], [-150, 230, 60, 27, 3], [-10, 230, 46, 36, 4], [30, 178, 52, 15, 5], [62, 240, 30, 42, 6], [86, 150, 40, 18, 2], [122, 190, 56, 27, 3], [150, 128, 34, 15, 1], [-60, 260, 70, 27, 5], [104, 260, 60, 33, 4], [170, 230, 40, 36, 6]];
  for (const [x, z, w, h, seed] of far) {
    const d = 13 + r() * 5;
    box(w, h, d, cityMat(seed, w, h, bases[seed - 1]), x, h / 2, z);
    roofs.push(boxGeo(w + 0.5, 0.7, d + 0.5, x, h + 0.35, z));
    for (let i = 0; i < 3; i++) roofs.push(boxGeo(3 + r() * 3, 2 + r() * 1.5, 4, x + (r() - 0.5) * w * 0.8, h + 1.4, z));
  }
  add(roofs, day(std(0x77716a, 0.95)));

  const c = new THREE.Color();
  return {
    setTime(tint) { for (const [m, d] of tinted) m.color.copy(d).multiply(c.copy(tint).multiplyScalar(0.6).lerp(tint, tint.r * tint.r)); },
  };
}
