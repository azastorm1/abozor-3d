// Фасад Abozor Premium по фотографии: плоская антрацитовая вывеска с объёмными буквами, стекло на точечных креплениях,
// белый портал со скошенными гранями, тёмная брусчатка у входа вровень с асфальтом.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { LOGO } from './textures.js';
import { SIGN_GLYPHS, SIGN_WIDTH, SIGN_CAP } from './sign-shape.js';

const std = (color, roughness = 0.9, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });
const boxGeo = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);
const quads = (list) => { // [a, b, c, d] — против часовой, если смотреть снаружи
  const pos = [], uv = [];
  for (const [a, b, c, d] of list) { pos.push(...a, ...b, ...c, ...a, ...c, ...d); uv.push(0, 0, 1, 0, 1, 1, 0, 0, 1, 1, 0, 1); }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.computeVertexNormals();
  return g;
};

// Буквы: контуры шрифта → фигуры с дырками → объём. Высота прописной буквы — cap метров, глубина — depth.
function letters(cap, depth) {
  const k = cap / SIGN_CAP, out = [];
  SIGN_GLYPHS.forEach((cmds, i) => {
    const p = new THREE.ShapePath(), X = (a) => (a[0] + (i === 0 ? a[1] * 0.2 : 0)) * k; // первая «A» на вывеске наклонена
    for (const [op, ...q] of cmds) {
      if (op === 'M') p.moveTo(X(q[0]), q[0][1] * k);
      else if (op === 'L') p.lineTo(X(q[0]), q[0][1] * k);
      else for (let n = 0; n < q.length - 1; n++) { // цепочка квадратичных кривых TrueType
        const c = q[n], e = n === q.length - 2 ? q[n + 1] : [(c[0] + q[n + 1][0]) / 2, (c[1] + q[n + 1][1]) / 2];
        p.quadraticCurveTo(X(c), c[1] * k, X(e), e[1] * k);
      }
    }
    out.push(...p.toShapes(false));
  });
  return new THREE.ExtrudeGeometry(out, { depth, curveSegments: 8, bevelEnabled: true, bevelThickness: 0.012, bevelSize: 0.012, bevelOffset: -0.012, bevelSegments: 1 });
}

// o: { group, W, D, H, cx, x0, x1, doorHalf, doorH, white, fascia, band, steel, apron, planeAt, mobile }
export function buildFacade({ group, W, H, cx, minX, maxX, doorHalf, white, cladding, band, frame, apron, groundGeo, mobile }) {
  const add = (geos, mat) => { const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat); group.add(m); return m; };
  const top = H + 0.9;

  // ---------- Вывеска ----------
  const cap = 1.46, k = cap / SIGN_CAP, wide = SIGN_WIDTH * k, logoH = 1.72, logoW = (logoH * LOGO.w) / LOGO.h, gap = 0.62, left = -0.4 - (wide + gap + logoW) / 2, base = top + 1.15 - cap / 2, zf = 0.5;
  const letter = std(0xd9dadb, 0.42, 0.15), side = std(0x9a9da1, 0.5, 0.25), red = std(0xd0182f, 0.38, 0.05);
  const word = new THREE.Mesh(letters(cap, 0.16), [letter, side]);
  word.position.set(left + logoW + gap, base, zf);
  group.add(word);
  const s = logoH / LOGO.h, shapes = LOGO.parts.map((part) => new THREE.Shape(part.map(([x, y]) => new THREE.Vector2(x * s, (LOGO.h - y) * s))));
  const mark = new THREE.Mesh(new THREE.ExtrudeGeometry(shapes, { depth: 0.24, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelOffset: -0.03, bevelSegments: 2 }), red);
  mark.position.set(left, top + 1.15 - logoH / 2, zf);
  group.add(mark);
  // Стыки панелей, козырёк и отлив
  const seams = [];
  for (let x = Math.ceil(minX / 3.2) * 3.2; x < maxX; x += 3.2) seams.push(boxGeo(0.014, 2.3, 0.004, x, top + 1.15, zf - 0.009));
  add(seams, std(0x25282c, 0.9));
  add([boxGeo(W + 0.92, 0.07, 0.64, cx, top + 2.32, 0.24), boxGeo(W + 0.86, 0.05, 0.6, cx, top + 0.005, 0.26)], std(0x2b2e33, 0.5, 0.5));
  const bandSeams = [];
  for (let x = Math.ceil(minX / 3.2) * 3.2; x < maxX; x += 3.2) bandSeams.push(boxGeo(0.012, 0.88, 0.004, x, H + 0.45, 0.351));
  add(bandSeams, std(0x7d7a75, 0.9));

  // ---------- Стекло: рёбра жёсткости и крестовины креплений ----------
  const steel = std(0xc9ced2, 0.25, 0.9), fins = [], clamps = [];
  const ys = [1.5, 3.0, 4.5];
  for (let x = minX + 2; x < maxX - 0.5; x += 2) {
    if (Math.abs(x) < doorHalf + 0.6) continue;
    fins.push(boxGeo(0.02, H, 0.3, x, H / 2, -0.17));
    for (const y of ys) {
      for (const a of [0.785, -0.785]) clamps.push(new THREE.BoxGeometry(0.34, 0.03, 0.03).rotateZ(a).translate(x, y, 0.035));
      for (const [i, j] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) clamps.push(new THREE.CylinderGeometry(0.03, 0.03, 0.03, mobile ? 6 : 10).rotateX(Math.PI / 2).translate(x + i * 0.12, y + j * 0.12, 0.05));
    }
  }
  const fin = add(fins, std(0x9fc0bd, 0.08, 0.1, { transparent: true, opacity: 0.22, depthWrite: false }));
  fin.renderOrder = 1;
  add(clamps, steel);
  const joints = [];
  for (let x = minX + 2; x < maxX - 0.5; x += 2) if (Math.abs(x) > doorHalf + 0.6) joints.push(boxGeo(0.012, H, 0.006, x, H / 2, 0.028));
  for (const y of ys) joints.push(boxGeo(-doorHalf - 0.6 - minX, 0.012, 0.006, (minX - doorHalf - 0.6) / 2, y, 0.028), boxGeo(maxX - doorHalf - 0.6, 0.012, 0.006, (maxX + doorHalf + 0.6) / 2, y, 0.028));
  add(joints, std(0x14171a, 0.7));

  // ---------- Портал: рама со скошенными внутрь гранями ----------
  {
    const X0 = -3.8, X1 = 2.9, Y = 4.4, a0 = -2.2, a1 = 2.2, h = 3.6, z1 = 1.9, z0 = 0.03, zb = 1.1, b = 0.42; // проём у стекла a0…a1 × h, спереди шире на b
    const f0 = a0 - b, f1 = a1 + b * 0.8, fh = h + b;
    add([quads([
      [[X0, 0, z1], [f0, 0, z1], [f0, fh, z1], [X0, Y, z1]], [[f1, 0, z1], [X1, 0, z1], [X1, Y, z1], [f1, fh, z1]], [[f0, fh, z1], [f1, fh, z1], [X1, Y, z1], [X0, Y, z1]], // лицо
      [[f0, 0, z1], [a0, 0, zb], [a0, h, zb], [f0, fh, z1]], [[a1, 0, zb], [f1, 0, z1], [f1, fh, z1], [a1, h, zb]], [[a0, h, zb], [a1, h, zb], [f1, fh, z1], [f0, fh, z1]], // скосы
      [[a0, 0, zb], [a0, 0, z0], [a0, h, z0], [a0, h, zb]], [[a1, 0, z0], [a1, 0, zb], [a1, h, zb], [a1, h, z0]], [[a0, h, z0], [a1, h, z0], [a1, h, zb], [a0, h, zb]], // проём
      [[X0, 0, z0], [X0, 0, z1], [X0, Y, z1], [X0, Y, z0]], [[X1, 0, z1], [X1, 0, z0], [X1, Y, z0], [X1, Y, z1]], [[X0, Y, z1], [X1, Y, z1], [X1, Y, z0], [X0, Y, z0]], // бока и верх
    ])], white);
    const cuts = []; // стыки листов
    for (const y of [1.45, 2.9]) cuts.push(boxGeo(f0 - X0, 0.012, 0.004, (X0 + f0) / 2, y, z1 + 0.001), boxGeo(X1 - f1, 0.012, 0.004, (X1 + f1) / 2, y, z1 + 0.001));
    add(cuts, std(0xaaa9a6, 0.9));
    const bin = [], lid = [];
    for (const x of [-2.98, 2.72]) { bin.push(boxGeo(0.34, 0.78, 0.34, x, 0.39, 2.16)); lid.push(boxGeo(0.36, 0.05, 0.36, x, 0.81, 2.16), boxGeo(0.2, 0.09, 0.01, x, 0.66, 2.335)); }
    add(bin, std(0xb4b6b8, 0.32, 0.8));
    add(lid, frame);
  }

  // ---------- Брусчатка у входа и люк ----------
  const [ax0, ax1, az] = [-5.4, 5.0, 8.7];
  add([groundGeo(ax0, 0.02, ax1, az, -0.012, 1.7)], apron);
  add([boxGeo(0.14, 0.05, az, ax0 - 0.07, -0.035, az / 2), boxGeo(0.14, 0.05, az, ax1 + 0.07, -0.035, az / 2), boxGeo(ax1 - ax0 + 0.28, 0.05, 0.14, (ax0 + ax1) / 2, -0.035, az + 0.07)], std(0x8d8983, 0.95));
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d');
  g.translate(128, 128);
  g.fillStyle = '#5b544c'; g.beginPath(); g.arc(0, 0, 126, 0, 7); g.fill();
  g.strokeStyle = '#2e2a26'; g.lineWidth = 6;
  for (const R of [112, 74, 40]) { g.beginPath(); g.arc(0, 0, R, 0, 7); g.stroke(); }
  for (let i = 0; i < 16; i++) { g.rotate(Math.PI / 8); g.beginPath(); g.moveTo(44, 0); g.lineTo(108, 0); g.stroke(); }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  const hatch = new THREE.Mesh(new THREE.CircleGeometry(0.42, 32).rotateX(-Math.PI / 2).translate(-3.4, -0.022, 10.2), std(0xffffff, 0.6, 0.4, { map: t }));
  group.add(hatch);
  // Вечером буквы светятся сами, а сквозь стекло на асфальт ложится свет зала
  letter.emissive.set(0xfff4e2); red.emissive.set(0xff1f38);
  letter.emissiveIntensity = red.emissiveIntensity = 0;
  const cs = document.createElement('canvas');
  cs.width = 256; cs.height = 128;
  const q = cs.getContext('2d'), im = q.createImageData(256, 128);
  for (let y = 0; y < 128; y++) for (let x = 0; x < 256; x++) {
    const side2 = Math.min(1, Math.min(x, 255 - x) / 30), v = 255 * Math.pow(1 - y / 127, 1.7) * side2 * side2 * (3 - 2 * side2);
    im.data.set([v, v, v, 255], (y * 256 + x) * 4);
  }
  q.putImageData(im, 0, 0);
  const spillMat = new THREE.MeshBasicMaterial({ map: new THREE.CanvasTexture(cs), color: 0xffe2bd, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
  const spill = new THREE.Mesh(new THREE.PlaneGeometry(W + 6, 12).rotateX(-Math.PI / 2).translate(cx, 0.012, 6.05), spillMat);
  spill.renderOrder = 2;
  spill.visible = false;
  group.add(spill);
  return {
    setTime(k) {
      letter.emissiveIntensity = 1.1 * k * k;
      red.emissiveIntensity = 0.75 * k * k;
      spillMat.opacity = 0.34 * k;
      spill.visible = k > 0.02;
    },
  };
}

// Трещины и масляные пятна на асфальте: прозрачные накладки, две картинки на всю улицу.
export function asphaltMarks({ group, spots, seed = 5, y = -0.018 }) {
  let s = seed;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const draw = (fn) => {
    const c = document.createElement('canvas');
    c.width = c.height = 512;
    const g = c.getContext('2d');
    fn(g);
    const t = new THREE.CanvasTexture(c);
    t.anisotropy = 8;
    return t;
  };
  const crack = draw((g) => {
    g.strokeStyle = '#fff';
    const walk = (x, y, a, n, w) => { for (let i = 0; i < n && w > 0.5; i++) { const nx = x + Math.cos(a) * 9, ny = y + Math.sin(a) * 9; g.lineWidth = w * (0.6 + r() * 0.7); g.beginPath(); g.moveTo(x, y); g.lineTo(nx, ny); g.stroke(); x = nx; y = ny; a += (r() - 0.5) * 1.1; w *= 0.985; if (r() > 0.95) walk(x, y, a + (r() > 0.5 ? 0.9 : -0.9), 18, w * 0.7); } };
    walk(20, 250, 0, 60, 1.9);
  });
  const oil = draw((g) => {
    g.filter = 'blur(4px)';
    g.fillStyle = '#fff';
    for (let i = 0; i < 12; i++) { g.globalAlpha = 0.25 + r() * 0.5; g.beginPath(); g.ellipse(130 + r() * 250, 130 + r() * 250, 10 + r() * 60, 8 + r() * 40, r() * 3, 0, 7); g.fill(); }
  });
  const mats = [[crack, 0x2a2521, 0.5], [oil, 0x1d1a18, 0.4]].map(([map, color, opacity]) => new THREE.MeshStandardMaterial({ alphaMap: map, color, opacity, roughness: 0.75, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  for (const kind of [0, 1]) {
    const list = spots.filter((_, i) => i % 2 === kind), geos = list.map(([x, z]) => { const k = kind ? 0.7 + r() * 1.3 : 3 + r() * 3.5; return new THREE.PlaneGeometry(k, k).rotateX(-Math.PI / 2).rotateY(r() * 6.28).translate(x, y, z); });
    const m = new THREE.Mesh(mergeGeometries(geos), mats[kind]);
    m.renderOrder = 1;
    group.add(m);
  }
}
