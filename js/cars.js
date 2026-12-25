// Процедурные 3D-машины: профиль кузова выдавливается и скругляется,
// сверху ставится кабина, затем колёса, фары и решётка по стилю марки.
// Это заглушки: пока грузится GLB-модель из models/ (или если её нет), стоят они.
import * as THREE from 'three';
import { mergeVertices, mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';

const BS = 0.07; // bevelSize кузова
const BT = 0.08; // bevelThickness кузова
const V2 = THREE.Vector2;

const smooth = (a, b, x) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

const PRESETS = {
  sedan: { R: 0.37, tireW: 0.27, clr: 0.19, fo: 1.0, ro: 1.15, arch: 0.05, rb: 0.2, fb: 0.2, noseY: 0.56, hoodY: 0.82, hoodRound: 0.2, cowl: 1.8, beltY: 0.96, deckY: 1.0, tailRound: 0.22, aTop: 2.55, cTop: 1.55, cabRear: 0.95, roofArc: 0.04, roofDrop: 0.03, cabinW: 0.88, taper: 0.17 },
  suv: { R: 0.43, tireW: 0.3, clr: 0.28, fo: 0.95, ro: 1.05, arch: 0.06, rb: 0.22, fb: 0.24, noseY: 0.78, hoodY: 1.1, hoodRound: 0.16, cowl: 1.62, beltY: 1.22, deckY: 1.22, tailRound: 0.14, aTop: 2.3, cTop: 0.3, cabRear: 0.14, roofArc: 0.015, roofDrop: 0.04, cabinW: 0.9, taper: 0.12 },
  g: { R: 0.44, tireW: 0.31, clr: 0.33, fo: 0.78, ro: 0.92, arch: 0.08, rb: 0.08, fb: 0.1, noseY: 0.86, hoodY: 1.17, hoodRound: 0.06, cowl: 1.38, beltY: 1.22, deckY: 1.22, tailRound: 0.05, aTop: 1.62, cTop: 0.1, cabRear: 0.08, roofArc: 0, roofDrop: 0, cabinW: 0.93, taper: 0.04 },
  pickup: { R: 0.44, tireW: 0.31, clr: 0.35, fo: 0.98, ro: 1.3, arch: 0.08, rb: 0.12, fb: 0.16, noseY: 0.9, hoodY: 1.28, hoodRound: 0.12, cowl: 1.72, beltY: 1.34, deckY: 1.34, tailRound: 0.05, aTop: 2.28, cTop: 2.1, cabRear: 2.02, roofArc: 0.01, roofDrop: 0.01, cabinW: 0.9, taper: 0.1 },
  classic: { R: 0.38, tireW: 0.24, clr: 0.2, fo: 0.85, ro: 1.25, arch: 0.05, rb: 0.1, fb: 0.1, noseY: 0.62, hoodY: 0.96, hoodRound: 0.05, cowl: 2.05, beltY: 0.98, deckY: 0.95, tailRound: 0.12, aTop: 2.45, cTop: 1.72, cabRear: 1.3, roofArc: 0.03, roofDrop: 0.03, cabinW: 0.9, taper: 0.1 },
};

let S = null;
function shared() {
  if (S) return S;
  S = {
    glass: new THREE.MeshPhysicalMaterial({ color: 0x07090c, metalness: 0.15, roughness: 0.05, clearcoat: 1, clearcoatRoughness: 0.02, envMapIntensity: 1.6 }),
    chrome: new THREE.MeshStandardMaterial({ color: 0xe8eaec, metalness: 1, roughness: 0.1 }),
    trim: new THREE.MeshStandardMaterial({ color: 0x0d0e10, metalness: 0.3, roughness: 0.5 }),
    tire: new THREE.MeshStandardMaterial({ color: 0x161616, roughness: 0.9, side: THREE.DoubleSide }),
    rim: new THREE.MeshStandardMaterial({ color: 0xc8ccd1, metalness: 1, roughness: 0.22 }),
    rimDark: new THREE.MeshStandardMaterial({ color: 0x1c1d20, metalness: 0.8, roughness: 0.4, side: THREE.DoubleSide }),
    well: new THREE.MeshBasicMaterial({ color: 0x040404 }),
    disc: new THREE.MeshStandardMaterial({ color: 0x8a8d92, metalness: 0.9, roughness: 0.45 }),
    caliper: new THREE.MeshStandardMaterial({ color: 0x9c1622, roughness: 0.4 }),
    head: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    headWarm: new THREE.MeshBasicMaterial({ color: 0xfff0d2 }),
    tail: new THREE.MeshBasicMaterial({ color: new THREE.Color(1.0, 0.03, 0.05), toneMapped: false }),
    amber: new THREE.MeshBasicMaterial({ color: 0xffa640 }),
    lampBody: new THREE.MeshStandardMaterial({ color: 0x15171a, metalness: 0.7, roughness: 0.12 }),
    cloth: new THREE.MeshStandardMaterial({ color: 0xdedcd7, roughness: 0.95 }),
    fabricTop: new THREE.MeshStandardMaterial({ color: 0x1b2440, roughness: 0.92 }),
    plate: new THREE.MeshStandardMaterial({ map: T.plateTexture(), roughness: 0.45 }),
    star: new THREE.MeshStandardMaterial({ map: T.starTexture(), transparent: true, metalness: 0.9, roughness: 0.2, alphaTest: 0.3 }),
    roundel: new THREE.MeshStandardMaterial({ map: T.roundelTexture(), transparent: true, roughness: 0.3, alphaTest: 0.3 }),
    slats: new THREE.MeshStandardMaterial({ map: T.slatsTexture(), metalness: 0.8, roughness: 0.25 }),
    slatsDark: new THREE.MeshStandardMaterial({ map: T.slatsTexture({ bars: 9, bar: '#3a3d42' }), metalness: 0.6, roughness: 0.35 }),
    slatsH: new THREE.MeshStandardMaterial({ map: T.slatsTexture({ bars: 7, horizontal: true, bar: '#2a2d31' }), metalness: 0.6, roughness: 0.35 }),
    meshGrille: new THREE.MeshStandardMaterial({ map: T.meshGrilleTexture(), metalness: 0.5, roughness: 0.4 }),
    ram: new THREE.MeshStandardMaterial({ map: T.letteringTexture('RAM'), transparent: true, metalness: 0.9, roughness: 0.2, alphaTest: 0.3 }),
    shadow: new THREE.MeshBasicMaterial({ map: T.blobTexture(), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.85 }),
    shadow2: new THREE.MeshBasicMaterial({ map: T.blobTexture(true), transparent: true, depthWrite: false, color: 0x000000, opacity: 0.85 }),
  };
  return S;
}

// soft — «смягчение» лака для моделей с грубой сеткой кузова (в исходнике панели из нескольких тысяч граней, на ярком
// блике видны изломы): чуть более размытое отражение прячет изломы, но кузов остаётся глянцевым.
export function paintMaterial(c, soft = 0) {
  const m = new THREE.MeshPhysicalMaterial({
    color: c.hex,
    metalness: c.metal ? 0.55 : c.matte ? 0.08 : 0.12,
    roughness: (c.matte ? 0.65 : c.metal ? 0.29 : 0.31) + (c.matte ? 0 : soft),
    clearcoat: c.matte ? 0 : 1,
    clearcoatRoughness: 0.055 + soft * 0.5,
    ior: 1.5,
    envMapIntensity: 1.1,
  });
  m.userData.soft = soft;
  return m;
}

function applyColor(mat, hex, c) {
  const soft = mat.userData.soft || 0;
  mat.color.set(hex);
  mat.metalness = c.metal ? 0.55 : c.matte ? 0.08 : 0.12;
  mat.roughness = (c.matte ? 0.65 : c.metal ? 0.29 : 0.31) + (c.matte ? 0 : soft);
  mat.clearcoat = c.matte ? 0 : 1;
}

function extrude(shape, depth, bt, bs, segs) {
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth, bevelEnabled: true, bevelThickness: bt, bevelSize: bs, bevelSegments: segs, curveSegments: 14, steps: 1,
  });
  geo.translate(0, 0, -depth / 2);
  return geo;
}

function smoothGeo(geo) {
  geo.deleteAttribute('uv');
  geo.deleteAttribute('normal');
  const g = mergeVertices(geo, 1e-3);
  g.computeVertexNormals();
  return g;
}

function lowerShape(P, L, covered) {
  const s = new THREE.Shape();
  const front = L / 2 - BS, rear = -L / 2 + BS;
  const clr = covered ? 0.06 : P.clr;
  const xr = -L / 2 + P.ro, xf = L / 2 - P.fo;
  s.moveTo(rear + P.rb, clr);
  if (!covered) {
    const Ra = P.R + P.arch + BS;
    const d = Math.asin(Math.min(0.95, (P.R - clr) / Ra));
    s.lineTo(xr - Ra * Math.cos(d), clr);
    s.absarc(xr, P.R, Ra, Math.PI + d, -d, true);
    s.lineTo(xf - Ra * Math.cos(d), clr);
    s.absarc(xf, P.R, Ra, Math.PI + d, -d, true);
  }
  s.lineTo(front - P.fb, clr);
  s.quadraticCurveTo(front, clr, front, clr + P.fb);
  s.lineTo(front, P.noseY);
  s.quadraticCurveTo(front, P.hoodY, front - P.hoodRound, P.hoodY);
  s.quadraticCurveTo(front - P.cowl * 0.55, P.hoodY + (P.beltY - P.hoodY) * 0.85, front - P.cowl, P.beltY);
  s.lineTo(rear + P.tailRound, P.deckY);
  s.quadraticCurveTo(rear, P.deckY, rear, P.deckY - P.tailRound);
  s.lineTo(rear, clr + P.rb);
  s.quadraticCurveTo(rear, clr, rear + P.rb, clr);
  return s;
}

function cabinPoints(P, L, H) {
  const front = L / 2 - BS, rear = -L / 2 + BS;
  const baseY = P.beltY - 0.06;
  const top = H - 0.05;
  return {
    baseY, top,
    x0: front - P.cowl + 0.04,
    x1: front - P.aTop,
    x2: rear + P.cTop,
    x3: rear + P.cabRear,
  };
}

function cabinShape(P, c) {
  const { baseY, top, x0, x1, x2, x3 } = c;
  const s = new THREE.Shape();
  s.moveTo(x3, baseY);
  s.lineTo(x0, baseY);
  s.quadraticCurveTo(x0 - (x0 - x1) * 0.25, baseY + (top - baseY) * 0.72, x1, top);
  s.quadraticCurveTo((x1 + x2) / 2, top + P.roofArc, x2, top - P.roofDrop);
  s.quadraticCurveTo(x3 + (x2 - x3) * 0.28, baseY + (top - baseY) * 0.78, x3, baseY);
  return s;
}

// ---------- Стёкла: боковые окна, лобовое и заднее ----------
function polyArea(p) {
  let a = 0;
  for (let i = 0; i < p.length; i++) {
    const [x1, y1] = p[i], [x2, y2] = p[(i + 1) % p.length];
    a += x1 * y2 - x2 * y1;
  }
  return a / 2;
}

function offsetPoly(p, d) {
  const n = p.length, out = [];
  for (let i = 0; i < n; i++) {
    const [ax, ay] = p[(i - 1 + n) % n], [bx, by] = p[i], [cx, cy] = p[(i + 1) % n];
    let e1x = bx - ax, e1y = by - ay, e2x = cx - bx, e2y = cy - by;
    const l1 = Math.hypot(e1x, e1y) || 1, l2 = Math.hypot(e2x, e2y) || 1;
    const n1x = -e1y / l1, n1y = e1x / l1, n2x = -e2y / l2, n2y = e2x / l2;
    let nx = n1x + n2x, ny = n1y + n2y;
    const ln = Math.hypot(nx, ny) || 1;
    nx /= ln;
    ny /= ln;
    const m = d / Math.max(0.35, nx * n1x + ny * n1y);
    out.push([bx + nx * m, by + ny * m]);
  }
  return out;
}

// Отсечение многоугольника полуплоскостью a*x + b*y >= c.
function clipHalf(p, a, b, c) {
  const out = [];
  for (let i = 0; i < p.length; i++) {
    const P1 = p[i], P2 = p[(i + 1) % p.length];
    const d1 = a * P1[0] + b * P1[1] - c, d2 = a * P2[0] + b * P2[1] - c;
    if (d1 >= 0) out.push(P1);
    if (d1 >= 0 !== d2 >= 0) {
      const t = d1 / (d1 - d2);
      out.push([P1[0] + (P2[0] - P1[0]) * t, P1[1] + (P2[1] - P1[1]) * t]);
    }
  }
  return out;
}

function sidePanel(poly, zAt, side) {
  const shape = new THREE.Shape(poly.map(([x, y]) => new V2(x, y)));
  const g = new THREE.ShapeGeometry(shape);
  const pos = g.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, side * zAt(pos.getX(i), pos.getY(i)));
  if (side < 0) g.index.array.reverse();
  g.computeVertexNormals();
  return g;
}

// Лента стекла вдоль кривой профиля (лобовое / заднее стекло).
function ribbon(curve, y0, y1, halfAt, out) {
  const pts = curve.getPoints(16).filter((p) => p.y >= y0 && p.y <= y1);
  if (pts.length < 2) return null;
  const pos = [], idx = [];
  pts.forEach((p, i) => {
    const q = pts[Math.min(pts.length - 1, i + 1)], r = pts[Math.max(0, i - 1)];
    let dx = q.x - r.x, dy = q.y - r.y;
    const l = Math.hypot(dx, dy) || 1;
    const nx = dy / l, ny = -dx / l;
    const x = p.x + nx * out, y = p.y + ny * out, h = halfAt(y);
    pos.push(x, y, -h, x, y, h);
    if (i) {
      const k = i * 2;
      idx.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const LUXURY = new Set(['maybach', 'rr', 'rr-classic', 'cadillac']);
const PILLARS = new Set(['g', 'ram', 'bmw-x7']);

function addGlass(ctx) {
  const { P, cp, cw, scaleAt, M, add, style } = ctx;
  const { baseY, top, x0, x1, x2, x3 } = cp;
  let poly = cabinShape(P, cp).getPoints(10).map((p) => [p.x, p.y]);
  poly = poly.filter((p, i) => i === 0 || Math.hypot(p[0] - poly[i - 1][0], p[1] - poly[i - 1][1]) > 1e-3);
  if (Math.hypot(poly[0][0] - poly.at(-1)[0], poly[0][1] - poly.at(-1)[1]) < 1e-3) poly.pop();
  if (polyArea(poly) < 0) poly.reverse();
  const yb = P.beltY + BS + 0.025;
  const pillar = style === 'g' ? 0.06 : 0.085;
  const dlo = clipHalf(offsetPoly(poly, pillar), 0, 1, yb);
  const zAt = (lift) => (x, y) => (cw / 2) * scaleAt(y) + lift;

  const panes = [];
  if (PILLARS.has(style)) {
    const xb = (x0 + x3) / 2 + (style === 'ram' ? 0.05 : 0.15);
    const bw = 0.11;
    panes.push(clipHalf(dlo, 1, 0, xb + bw / 2));
    let rearPane = clipHalf(dlo, -1, 0, -(xb - bw / 2));
    if (style !== 'ram') {
      const xc = x3 + (style === 'g' ? 0.75 : 0.7);
      panes.push(clipHalf(rearPane, 1, 0, xc + 0.07));
      rearPane = clipHalf(rearPane, -1, 0, -(xc - 0.07));
    }
    panes.push(rearPane);
  } else {
    panes.push(dlo);
  }
  for (const side of [1, -1]) {
    if (LUXURY.has(style)) {
      const ring = clipHalf(offsetPoly(poly, pillar - 0.035), 0, 1, yb - 0.02);
      add(sidePanel(ring, zAt(0.004), side), M.chrome);
    }
    for (const pane of panes) if (pane.length >= 3 && Math.abs(polyArea(pane)) > 0.01) add(sidePanel(pane, zAt(0.008), side), M.glass);
  }

  const halfAt = (y) => (cw / 2 - 0.05) * scaleAt(y) - 0.05;
  const shield = new THREE.QuadraticBezierCurve(new V2(x0, baseY), new V2(x0 - (x0 - x1) * 0.25, baseY + (top - baseY) * 0.72), new V2(x1, top));
  const g1 = ribbon(shield, yb - 0.01, top - 0.05, halfAt, 0.047);
  if (g1) add(g1, M.glass);
  const rear = new THREE.QuadraticBezierCurve(new V2(x2, top - P.roofDrop), new V2(x3 + (x2 - x3) * 0.28, baseY + (top - baseY) * 0.78), new V2(x3, baseY));
  const g2 = ribbon(rear, yb + (style === 'ram' ? 0.05 : 0.02), top - 0.07, halfAt, 0.047);
  if (g2) add(g2, M.glass);
}

function bodyScaleAt(x, y, L, P, boxy) {
  let s = 1;
  s *= 1 - (boxy ? 0.03 : 0.06) * (1 - smooth(P.clr - BS, P.clr + 0.32, y));
  s *= 1 - (boxy ? 0.015 : 0.045) * smooth(P.beltY - 0.3, P.beltY + BS, y);
  const e = Math.abs(x) - (L / 2 - 0.5);
  if (e > 0) s *= 1 - (boxy ? 0.03 : 0.08) * Math.pow(Math.min(1, e / 0.5), 2);
  return s;
}

function sculpt(geo, fn) {
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) pos.setZ(i, pos.getZ(i) * fn(pos.getX(i), pos.getY(i)));
  pos.needsUpdate = true;
}

function wheelParts(P, style) {
  const R = P.R, w = P.tireW, r0 = R * 0.68, c = Math.min(0.07, w * 0.28);
  const prof = [new V2(r0 * 0.97, -w / 2 + 0.02), new V2(R - c, -w / 2)];
  for (let i = 1; i <= 5; i++) {
    const a = -Math.PI / 2 + (i / 5) * (Math.PI / 2);
    prof.push(new V2(R - c + Math.cos(a) * c, -w / 2 + c + Math.sin(a) * c));
  }
  // Circumferential tread channels between the shoulders.
  for(const t of [-0.55,0,0.55]){
    const y=t*(w/2-c);
    prof.push(new V2(R,y-0.006),new V2(R-0.007,y-0.003),new V2(R-0.007,y+0.003),new V2(R,y+0.006));
  }
  for (let i = 0; i <= 5; i++) {
    const a = (i / 5) * (Math.PI / 2);
    prof.push(new V2(R - c + Math.cos(a) * c, w / 2 - c + Math.sin(a) * c));
  }
  prof.push(new V2(r0 * 0.97, w / 2 - 0.02));
  const tire = new THREE.LatheGeometry(prof, 72);

  const yFace = w / 2 - 0.035;
  const rim = [];
  const ring = new THREE.TorusGeometry(r0 * 0.96, 0.022, 8, 44);
  ring.rotateX(Math.PI / 2);
  ring.translate(0, yFace, 0);
  rim.push(ring);
  const classic = style === 'rr-classic';
  if (classic) {
    const cap = new THREE.CylinderGeometry(r0 * 0.9, r0 * 0.9, 0.03, 40);
    cap.translate(0, yFace - 0.01, 0);
    rim.push(cap);
    const dome = new THREE.SphereGeometry(r0 * 0.35, 24, 12, 0, Math.PI * 2, 0, Math.PI / 2);
    dome.scale(1, 0.35, 1);
    dome.translate(0, yFace + 0.005, 0);
    rim.push(dome);
  } else {
    const n = style === 'bmw' || style === 'bmw-x7' ? 10 : style === 'g' ? 5 : 7;
    for (let i = 0; i < n; i++) {
      const sp = new THREE.BoxGeometry(n > 7 ? 0.045 : 0.07, 0.03, r0 * 0.86);
      sp.translate(0, yFace, r0 * 0.45);
      sp.rotateY((i * Math.PI * 2) / n);
      rim.push(sp);
    }
    const hub = new THREE.CylinderGeometry(r0 * 0.2, r0 * 0.22, 0.05, 24);
    hub.translate(0, yFace, 0);
    rim.push(hub);
  }
  const dark = [];
  const barrel = new THREE.CylinderGeometry(r0, r0, w * 0.8, 36, 1, true);
  dark.push(barrel);
  const back = new THREE.CircleGeometry(r0, 36);
  back.rotateX(Math.PI / 2);
  back.translate(0, -w / 2 + 0.06, 0);
  dark.push(back);
  const disc = new THREE.CylinderGeometry(r0 * 0.78, r0 * 0.78, 0.03, 36);
  disc.translate(0, yFace - 0.1, 0);
  const cal = new THREE.BoxGeometry(0.11, 0.07, 0.22);
  cal.translate(0, yFace - 0.06, r0 * 0.62);
  cal.rotateY(Math.PI * 0.8);
  return { tire, rim: mergeGeometries(rim.map(norm)), dark: mergeGeometries(dark.map(norm)), disc, cal };
}

// Приводит геометрию к одному набору атрибутов, чтобы её можно было склеить.
function norm(g) {
  let out = g.index ? g.toNonIndexed() : g.clone();
  if (!out.attributes.normal) out.computeVertexNormals();
  if (!out.attributes.uv) out.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(out.attributes.position.count * 2), 2));
  for (const k of Object.keys(out.attributes)) if (!['position', 'normal', 'uv'].includes(k)) out.deleteAttribute(k);
  return out;
}

// Склеивает все меши группы с одинаковым материалом: меньше draw calls.
function mergeByMaterial(group) {
  group.updateMatrixWorld(true);
  const inv = new THREE.Matrix4().copy(group.matrixWorld).invert();
  const buckets = new Map();
  group.traverse((o) => {
    if (!o.isMesh) return;
    const g = norm(o.geometry);
    g.applyMatrix4(new THREE.Matrix4().multiplyMatrices(inv, o.matrixWorld));
    const key = o.material.uuid;
    if (!buckets.has(key)) buckets.set(key, { mat: o.material, geos: [], order: o.renderOrder });
    buckets.get(key).geos.push(g);
  });
  group.clear();
  for (const { mat, geos, order } of buckets.values()) {
    const m = new THREE.Mesh(mergeGeometries(geos), mat);
    m.renderOrder = order;
    group.add(m);
  }
}

export function buildCar(spec, opts = {}) {
  const P = Object.assign({}, PRESETS[spec.type], spec.shape || {});
  const { L, W, H } = spec;
  const M = shared();
  const covered = !!opts.covered;
  const style = spec.style || 'generic';
  const boxy = style === 'g' || style === 'rr-classic';
  const color0 = (spec.colors && spec.colors[0]) || { hex: '#111111' };
  const paint = paintMaterial(color0);
  const paintLower = spec.twoTone ? paintMaterial({ ...color0, hex: color0.lower || color0.hex }) : null;
  if (opts.envMap) {
    paint.envMap = opts.envMap;
    if (paintLower) paintLower.envMap = opts.envMap;
  }

  const car = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    m.rotation.set(rx, ry, rz);
    car.add(m);
    return m;
  };
  const box = (dx, dy, dz, mat, x, y, z, ry = 0) => add(new THREE.BoxGeometry(dx, dy, dz), mat, x, y, z, 0, ry, 0);
  const mirrorZ = (fn) => { fn(1); fn(-1); };

  // Кузов
  let bodyGeo = extrude(lowerShape(P, L, covered), W - 2 * BT, BT, BS, 5);
  sculpt(bodyGeo, (x, y) => bodyScaleAt(x, y, L, P, boxy));
  bodyGeo = smoothGeo(bodyGeo);
  add(bodyGeo, covered ? M.cloth : paint);
  if (paintLower && !covered) add(bodyGeo, paintLower);

  // Кабина: окрашенная (крыша и стойки цвета кузова), стёкла накладываются сверху
  const cp = cabinPoints(P, L, H);
  const cw = W * P.cabinW;
  const y0 = cp.baseY + 0.1;
  const scaleAt = (y) => 1 - P.taper * Math.min(1, Math.max(0, (y - y0) / (cp.top - y0)));
  let cabGeo = extrude(cabinShape(P, cp), cw - 0.1, 0.05, 0.04, 3);
  sculpt(cabGeo, (x, y) => scaleAt(y));
  cabGeo = smoothGeo(cabGeo);
  add(cabGeo, covered ? M.cloth : style === 'rr-classic' ? M.fabricTop : paint);

  if (!covered) {
    addGlass({ P, cp, cw, scaleAt, M, add, style });

    // Колёса и тёмные ниши арок
    const wp = wheelParts(P, style);
    const xr = -L / 2 + P.ro, xf = L / 2 - P.fo;
    for (const wx of [xf, xr]) {
      box((P.R + P.arch) * 1.9, P.R * 1.2, W - 0.25, M.well, wx, P.R + 0.15, 0);
      mirrorZ((side) => {
        const z = side * (W / 2 - P.tireW / 2 - 0.03);
        const rx = side > 0 ? Math.PI / 2 : -Math.PI / 2;
        add(wp.tire, M.tire, wx, P.R, z, rx);
        add(wp.rim, style === 'g' || style === 'cadillac' ? M.rimDark : M.rim, wx, P.R, z, rx);
        add(wp.dark, M.rimDark, wx, P.R, z, rx);
        add(wp.disc, M.disc, wx, P.R, z, rx);
        if (style !== 'rr-classic') add(wp.cal, M.caliper, wx, P.R, z, rx);
      });
    }

    // Зеркала, ручки, хромированная линия окон
    const halfAt = (x, y) => (W / 2) * bodyScaleAt(x, y, L, P, boxy);
    mirrorZ((side) => {
      const mx = cp.x0 - 0.18;
      box(0.2, 0.13, 0.17, paint, mx, P.beltY + 0.16, side * (halfAt(mx, P.beltY) + 0.06));
      const hy = P.beltY - 0.14;
      const doors = style === 'rr-classic' ? [cp.x0 - 0.65] : [(cp.x0 + cp.x3) / 2 + 0.3, (cp.x0 + cp.x3) / 2 - 0.75];
      for (const hx of doors) box(0.17, 0.03, 0.02, M.chrome, hx, hy, side * (halfAt(hx, hy) + 0.005));
      const ty = P.beltY + BS + 0.012;
      const tz = (cw / 2) * scaleAt(ty) + 0.006;
      if (style.startsWith('bmw')) box(cp.x0 - cp.x3 - 0.25, 0.022, 0.012, M.chrome, (cp.x0 + cp.x3) / 2 - 0.02, ty, side * tz);
      if (paintLower) {
        const sy = spec.twoTone[0][0];
        box(L * 0.62, 0.016, 0.01, M.chrome, 0, sy, side * (halfAt(0, sy) + 0.004));
      }
    });

    addFrontRear(style, { car, add, box, mirrorZ, M, P, L, W, H, cp, paint });
  }

  // Мягкая тень под машиной
  const sh = add(new THREE.PlaneGeometry(L * 1.25, W * 1.5), M.shadow, 0, 0.02, 0, -Math.PI / 2);
  sh.renderOrder = 1;

  mergeByMaterial(car);

  const root = new THREE.Group();
  root.add(car);
  root.userData = { spec, paint, paintLower, P };
  return root;
}

function addFrontRear(style, ctx) {
  const { box, add, mirrorZ, M, P, L, W, cp, paint } = ctx;
  const xF = L / 2 - 0.01;
  const xR = -L / 2 + 0.01;
  const faceTop = P.noseY + BS * 0.5;
  const faceBot = P.clr + P.fb;
  const midY = (faceTop + faceBot) / 2;
  const rearY = P.deckY - P.tailRound - 0.06;
  const plane = (w, h, mat, x, y, z, facing = 1) => add(new THREE.PlaneGeometry(w, h), mat, x, y, z, 0, (facing * Math.PI) / 2, 0);
  const disc = (r, mat, x, y, z) => add(new THREE.CylinderGeometry(r, r, 0.04, 28), mat, x, y, z, 0, 0, Math.PI / 2);
  const ringX = (r, t, mat, x, y, z) => add(new THREE.TorusGeometry(r, t, 8, 32), mat, x, y, z, 0, Math.PI / 2, 0);

  // Номера с логотипом салона
  box(0.02, 0.11, 0.52, M.plate, xF + 0.035, faceBot + 0.06, 0);
  box(0.02, 0.11, 0.52, M.plate, xR - 0.035, Math.max(P.clr + 0.25, rearY - 0.28), 0);

  const ledHeads = (y, len = 0.4, inset = 0.34) =>
    mirrorZ((s) => {
      box(0.06, 0.12, len + 0.06, M.lampBody, xF - 0.02, y - 0.01, s * (W / 2 - inset));
      box(0.03, 0.028, len, M.head, xF + 0.02, y + 0.02, s * (W / 2 - inset));
    });
  const tailBars = (y, len = 0.44, inset = 0.32, h = 0.07) =>
    mirrorZ((s) => box(0.04, h, len, M.tail, xR - 0.02, y, s * (W / 2 - inset)));
  const roundHeads = (y, r, inset, warm) =>
    mirrorZ((s) => {
      disc(r, warm ? M.headWarm : M.head, xF + 0.0, y, s * (W / 2 - inset));
      ringX(r + 0.01, 0.018, M.chrome, xF + 0.02, y, s * (W / 2 - inset));
    });

  switch (style) {
    case 'maybach': {
      const gh = 0.3, gw = 0.62, gy = faceTop - 0.2;
      box(0.06, gh + 0.04, gw + 0.04, M.chrome, xF - 0.005, gy, 0);
      plane(gw, gh, M.slats, xF + 0.03, gy, 0);
      plane(0.14, 0.14, M.star, xF + 0.032, gy + 0.02, 0);
      add(new THREE.CylinderGeometry(0.008, 0.012, 0.09, 8), M.chrome, xF - 0.18, P.hoodY + BS + 0.04, 0);
      ledHeads(faceTop - 0.06);
      box(0.04, 0.1, W * 0.55, M.trim, xF + 0.01, faceBot + 0.18, 0);
      tailBars(rearY, 0.46);
      box(0.02, 0.02, W * 0.5, M.chrome, xR - 0.02, rearY - 0.08, 0);
      break;
    }
    case 'rr': {
      const gh = 0.46, gw = 0.6, gy = P.hoodY + 0.03 - gh / 2;
      box(0.32, gh + 0.05, gw + 0.06, M.chrome, xF - 0.12, gy, 0);
      plane(gw, gh, M.slats, xF + 0.045, gy, 0);
      box(0.05, 0.1, 0.025, M.chrome, xF - 0.06, P.hoodY + 0.12, 0);
      ledHeads(faceTop - 0.08, 0.36, 0.33);
      box(0.04, 0.09, W * 0.5, M.trim, xF + 0.01, faceBot + 0.12, 0);
      mirrorZ((s) => box(0.04, 0.16, 0.26, M.tail, xR - 0.02, rearY, s * (W / 2 - 0.3)));
      box(0.02, 0.02, W * 0.45, M.chrome, xR - 0.02, rearY - 0.1, 0);
      break;
    }
    case 'g': {
      const gy = faceTop - 0.22;
      box(0.05, 0.36, 0.82, M.chrome, xF + 0.0, gy, 0);
      plane(0.76, 0.3, M.slats, xF + 0.03, gy, 0);
      plane(0.2, 0.2, M.star, xF + 0.034, gy, 0);
      roundHeads(gy, 0.12, 0.3);
      mirrorZ((s) => {
        box(0.13, 0.05, 0.1, M.amber, xF - 0.16, P.hoodY + BS + 0.02, s * (W / 2 - 0.15));
        box(0.03, 0.03, 0.14, M.head, xF + 0.02, faceBot + 0.18, s * (W / 2 - 0.3));
      });
      box(0.14, 0.24, W - 0.12, M.trim, xF + 0.04, faceBot + 0.04, 0);
      const spare = new THREE.CylinderGeometry(P.R * 0.92, P.R * 0.92, 0.26, 36);
      add(spare, M.trim, xR - 0.16, P.beltY - 0.1, 0, 0, 0, Math.PI / 2);
      ringX(P.R * 0.85, 0.025, M.chrome, xR - 0.3, P.beltY - 0.1, 0);
      mirrorZ((s) => box(0.04, 0.3, 0.13, M.tail, xR - 0.02, P.beltY - 0.3, s * (W / 2 - 0.1)));
      mirrorZ((s) => box(L * 0.42, 0.05, 0.16, M.trim, 0.05, P.clr + 0.02, s * (W / 2 + 0.03)));
      break;
    }
    case 'bmw-x7': {
      const gy = faceTop - 0.26;
      mirrorZ((s) => {
        box(0.05, 0.5, 0.36, M.chrome, xF - 0.005, gy, s * 0.2);
        plane(0.32, 0.46, M.slatsDark, xF + 0.025, gy, s * 0.2);
      });
      plane(0.1, 0.1, M.roundel, xF + 0.005, faceTop + 0.05, 0);
      ledHeads(faceTop - 0.03, 0.32, 0.3);
      box(0.04, 0.12, W * 0.6, M.trim, xF + 0.01, faceBot + 0.08, 0);
      tailBars(rearY, 0.5, 0.36, 0.05);
      box(0.02, 0.025, W * 0.3, M.chrome, xR - 0.02, rearY, 0);
      break;
    }
    case 'bmw': {
      const gy = faceTop - 0.14;
      mirrorZ((s) => {
        box(0.05, 0.22, 0.3, M.chrome, xF - 0.005, gy, s * 0.17);
        plane(0.26, 0.18, M.slatsDark, xF + 0.025, gy, s * 0.17);
      });
      plane(0.09, 0.09, M.roundel, xF + 0.005, faceTop + 0.06, 0);
      ledHeads(faceTop - 0.06, 0.42, 0.34);
      box(0.04, 0.12, W * 0.62, M.trim, xF + 0.01, faceBot + 0.1, 0);
      tailBars(rearY, 0.46, 0.3, 0.08);
      break;
    }
    case 'cadillac': {
      const gy = midY + 0.04;
      box(0.06, 0.58, 1.14, M.chrome, xF - 0.005, gy, 0);
      plane(1.08, 0.52, M.meshGrille, xF + 0.03, gy, 0);
      mirrorZ((s) => {
        box(0.03, 0.62, 0.04, M.head, xF + 0.01, gy, s * (W / 2 - 0.09));
        box(0.06, 0.1, 0.32, M.lampBody, xF - 0.02, faceTop - 0.06, s * (W / 2 - 0.3));
        box(0.03, 0.03, 0.3, M.head, xF + 0.02, faceTop - 0.04, s * (W / 2 - 0.3));
        box(0.04, 0.6, 0.07, M.tail, xR - 0.02, P.beltY - 0.15, s * (W / 2 - 0.1));
      });
      box(0.02, 0.03, W * 0.6, M.chrome, xR - 0.02, rearY - 0.05, 0);
      break;
    }
    case 'ram': {
      const gy = midY + 0.05;
      box(0.07, 0.6, 1.22, M.chrome, xF, gy, 0);
      plane(1.14, 0.52, M.slatsH, xF + 0.04, gy, 0);
      plane(0.52, 0.16, M.ram, xF + 0.045, gy, 0);
      mirrorZ((s) => {
        box(0.06, 0.18, 0.36, M.lampBody, xF - 0.01, faceTop - 0.14, s * (W / 2 - 0.27));
        box(0.03, 0.03, 0.34, M.head, xF + 0.025, faceTop - 0.08, s * (W / 2 - 0.27));
        box(0.03, 0.14, 0.03, M.head, xF + 0.025, faceTop - 0.14, s * (W / 2 - 0.12));
        box(0.04, 0.44, 0.12, M.tail, xR - 0.02, P.deckY - 0.3, s * (W / 2 - 0.08));
      });
      box(0.16, 0.26, W - 0.04, M.trim, xF + 0.05, faceBot + 0.02, 0);
      plane(0.72, 0.22, M.ram, xR - 0.025, P.deckY - 0.3, 0, -1);
      box(0.12, 0.2, W - 0.04, M.trim, xR - 0.04, faceBot + 0.04, 0);
      const bedLen = cp.x3 - (-L / 2 + 0.12);
      box(bedLen, 0.03, W - 0.22, M.trim, -L / 2 + 0.12 + bedLen / 2, P.deckY + BS + 0.012, 0);
      mirrorZ((s) => box(L * 0.36, 0.06, 0.18, M.trim, 0.0, P.clr + 0.04, s * (W / 2 + 0.03)));
      break;
    }
    case 'rr-classic': {
      const gh = 0.46, gw = 0.42, gy = faceTop - 0.04;
      box(0.24, gh, gw, M.chrome, xF - 0.06, gy, 0);
      plane(gw - 0.06, gh - 0.08, M.slats, xF + 0.065, gy - 0.01, 0);
      box(0.26, 0.05, gw + 0.05, M.chrome, xF - 0.06, gy + gh / 2 + 0.02, 0);
      box(0.05, 0.1, 0.025, M.chrome, xF - 0.08, gy + gh / 2 + 0.1, 0);
      roundHeads(faceTop - 0.12, 0.1, 0.32, true);
      mirrorZ((s) => disc(0.06, M.headWarm, xF + 0.02, faceBot + 0.12, s * (W / 2 - 0.36)));
      box(0.1, 0.09, W + 0.06, M.chrome, xF + 0.06, faceBot + 0.02, 0);
      box(0.1, 0.09, W + 0.06, M.chrome, xR - 0.06, faceBot + 0.02, 0);
      mirrorZ((s) => box(0.04, 0.22, 0.13, M.tail, xR - 0.02, rearY - 0.04, s * (W / 2 - 0.13)));
      break;
    }
    default: {
      box(0.05, 0.22, 0.8, M.trim, xF, faceTop - 0.16, 0);
      ledHeads(faceTop - 0.06, 0.4, 0.34);
      tailBars(rearY, 0.5, 0.32, 0.06);
      box(0.02, 0.02, W * 0.4, M.tail, xR - 0.02, rearY, 0);
      break;
    }
  }
}

// Перекраска: c — объект цвета из data.js.
export function setCarColor(root, c) {
  const { paint, paintLower, paints, lowers } = root.userData;
  for (const m of paints || [paint]) applyColor(m, c.hex, c);
  for (const m of lowers || (paintLower ? [paintLower] : [])) applyColor(m, c.lower || c.hex, c);
}

// Граница двух цветов (spec.twoTone в data.js) — плоскости в координатах машины: нос в +x, колёса на y = 0; верхний цвет — над всеми.
export const tonePlanes = (spec) => spec.twoTone.map(([y, k]) => new THREE.Plane(new THREE.Vector3(-k, 1, 0), -y).normalize());

// Двухцветная окраска обычной модели: верх и низ — две копии кузова, лишнее срезают плоскости отсечения.
// Они считаются в мировых координатах, поэтому едут за машиной: подиум крутится, на тест-драйве кузов наклоняется.
// built — детали, которых ещё нет в userData машины (модель готовится): граница нужна им до сборки шейдеров
export function setupTwoTone(root, built = root.userData) {
  const { paint, paintLower, paints, lowers } = built, { spec } = root.userData;
  const up = paints || [paint];
  const low = lowers || (paintLower ? [paintLower] : []);
  if (!low.length) return;
  const planes = tonePlanes(spec), p = new THREE.Plane();
  // Плоскости в мировых координатах, одни на машину: лёгкая копия и полная модель смотрят на те же
  const tone = (root.userData.tone ??= { value: planes.map(() => new THREE.Vector4()) });
  const follow = () => planes.forEach((q, i) => { p.copy(q).applyMatrix4(root.matrixWorld); tone.value[i].set(p.normal.x, p.normal.y, p.normal.z, p.constant); });
  for (const m of up) toneCut(m, tone, true, follow);
  for (const m of low) toneCut(m, tone, false, follow);
}

// Граница — условие в шейдере, а не clippingPlanes: те не попадают в renderer.compileAsync, и шейдер собирался бы посреди кадра (до секунды).
function toneCut(m, tone, upper, follow) {
  if (m.userData.toned) return;
  m.userData.toned = true;
  const n = tone.value.length, over = Array.from({ length: n }, (_, i) => `dot(vTone, uTone[${i}].xyz) + uTone[${i}].w >= 0.0`).join(' && ');
  m.onBeforeCompile = (s) => {
    s.uniforms.uTone = tone;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vTone;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvTone = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vTone;\nuniform vec4 uTone[${n}];`)
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>\nif (${upper ? '!' : ''}(${over})) discard;`);
  };
  m.customProgramCacheKey = () => `tone-${upper}-${n}`;
  m.onBeforeRender = follow;
  m.needsUpdate = true;
}

// Мягкая тень-пятно под машиной (для GLB-моделей).
export function shadowMesh(L, W) {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(L * 1.25, W * 1.5), L < 3 ? shared().shadow2 : shared().shadow); // короче 3 м — мотоцикл
  m.name = 'shadow';
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.02;
  m.renderOrder = 1;
  return m;
}
