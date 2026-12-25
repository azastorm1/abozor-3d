// Главная улица перед салоном: дорога с разметкой и переходом, газоны, деревья, заборы, фонари, указатель у переулка.
// Само здание, тротуар у фасада и парковка — в showroom.js; переулок за восточным углом — в yard.js.
// Размеры — ROAD и ALLEY в layout.js. Всё одного материала сливается в одну сетку: на кадр это около 20 вызовов.
// Главная улица придумана: в видео она видна только издали. Переулок и двор за салоном — в yard.js, по видео.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import * as T from './textures.js';
import { ALLEY, EDGE, HALL, ROAD, SUN, YARD } from './layout.js';
import { bareTreeGeo, thujaGeo } from './city.js';

const X0 = -140, X1 = 170; // докуда тянется улица (ходить можно меньше, см. WALK)
const std = (color, roughness = 0.9, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

// Прямоугольник земли с текстурой в метрах: стыки соседних кусков совпадают. Боковины не нужны.
export function groundGeo(x0, z0, x1, z1, y, tile = 3.5) {
  const g = new THREE.PlaneGeometry(x1 - x0, z1 - z0).rotateX(-Math.PI / 2).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
  const p = g.attributes.position, uv = g.attributes.uv;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / tile, -p.getZ(i) / tile);
  return g;
}
export const boxGeo = (w, h, d, x, y, z) => new THREE.BoxGeometry(w, h, d).translate(x, y, z);

// Крона: карточки с пучком листьев на эллипсоиде. Свет «запечён» в цвет вершин (солнце то же, что у сцены),
// поэтому материал простой: на телефонах дерево почти ничего не стоит, а изнанка карточек не чернеет.
export function crownGeo(cards, seed) {
  let s = seed;
  const r = () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
  const sun = new THREE.Vector3(...SUN).normalize(), n = new THREE.Vector3(), c = new THREE.Color();
  const q = new THREE.Quaternion(), e = new THREE.Euler(), m = new THREE.Matrix4(), size = new THREE.Vector3(), at = new THREE.Vector3();
  const parts = [];
  for (let i = 0; i < cards; i++) {
    const y = 1 - (2 * (i + 0.5)) / cards, a = i * 2.39996 + r() * 0.5, h = Math.sqrt(1 - y * y), depth = 0.62 + r() * 0.38;
    n.set(Math.cos(a) * h, y, Math.sin(a) * h);
    at.set(n.x * 1.75 * depth, 4.55 + n.y * 1.95 * depth, n.z * 1.75 * depth);
    q.setFromEuler(e.set((r() - 0.5) * 1.6, r() * Math.PI * 2, r() * Math.PI * 2));
    const k = 1.35 + r() * 0.6;
    const g = new THREE.PlaneGeometry(1, 1).applyMatrix4(m.compose(at, q, size.set(k, k, k)));
    const light = 0.36 + 0.5 * Math.max(0, n.dot(sun)) + 0.2 * Math.max(0, n.y) + (r() - 0.5) * 0.14;
    c.setRGB(light * (0.92 + r() * 0.16), light, light * 0.86).multiplyScalar(0.6 + 0.4 * depth);
    g.setAttribute('color', new THREE.Float32BufferAttribute([0, 1, 2, 3].flatMap(() => [c.r, c.g, c.b]), 3));
    parts.push(g);
  }
  return mergeGeometries(parts);
}

// Указатель на углу Toyota Salon: лицом к тем, кто идёт от главной двери.
function pylonTexture(arrow) {
  const c = document.createElement('canvas');
  c.width = 384;
  c.height = 960;
  const g = c.getContext('2d');
  g.fillStyle = '#f4f3ef';
  g.fillRect(0, 0, 384, 960);
  g.fillStyle = '#c8102e';
  g.fillRect(0, 0, 384, 210);
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.font = '700 74px Montserrat, Arial, sans-serif';
  g.fillText('TOYOTA', 192, 132);
  const row = (y, text) => {
    g.fillStyle = '#1b1c1f';
    g.font = '700 58px Montserrat, Arial, sans-serif';
    g.fillText(text, 192, y + 150);
    g.strokeStyle = '#c8102e';
    g.lineWidth = 15;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(192 + 62 * arrow, y + 46);
    g.lineTo(192 - 62 * arrow, y + 46);
    g.moveTo(192 - 28 * arrow, y + 14);
    g.lineTo(192 - 62 * arrow, y + 46);
    g.lineTo(192 - 28 * arrow, y + 78);
    g.stroke();
  };
  row(270, 'SERVICE');
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(48, 494, 288, 4);
  row(540, 'SALON');
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

// band — материал бордюров, lampHead и halo — общие с фонарями у фасада (вечером их зажигает showroom.setTime).
export function buildOutdoor({ group, colliders, mobile, band, paving, lampHead, halo }) {
  const add = (geos, mat) => {
    const m = new THREE.Mesh(geos.length > 1 ? mergeGeometries(geos) : geos[0], mat);
    group.add(m);
    return m;
  };
  const post = (x, z, r, h) => colliders.push({ type: 'circle', x, z, r, h });
  const drive = [ALLEY.x0 + 1.5, ALLEY.gapX - 1.5]; // въезд в переулок: полоса асфальта поперёк тротуара
  const [v0, v1] = ROAD.verge, mid = (ROAD.z0 + ROAD.z1) / 2;
  const out = [YARD.link.x0, YARD.link.x1]; // выезд с заднего проезда
  const verge = [[X0, out[0] - 1.2], [out[1] + 1.2, -5], [5, drive[0] - 1.2], [drive[1] + 1.2, X1]]; // газон прерывается у перехода и у въездов

  // ---------- Бордюры ----------
  const kerbs = [boxGeo(X1 - X0, 0.18, 0.3, (X0 + X1) / 2, 0.03, ROAD.z1)];
  for (const [a, b] of [[X0, out[0]], [out[1], HALL.minX - 0.4], [ALLEY.x1, X1]]) kerbs.push(boxGeo(b - a, 0.15, 0.3, (a + b) / 2, 0.07, ROAD.parking));
  for (const [a, b] of verge) {
    for (const z of [v0, v1]) kerbs.push(boxGeo(b - a, 0.18, 0.16, (a + b) / 2, 0.05, z));
    for (const x of [a, b]) kerbs.push(boxGeo(0.16, 0.18, v1 - v0 + 0.16, x, 0.05, (v0 + v1) / 2));
  }
  add(kerbs, band);

  // ---------- Трава и дальний тротуар ----------
  const grass = std(0xffffff, 1, 0, { map: T.grassTexture({ dry: true }) });
  add([
    ...verge.map(([a, b]) => groundGeo(a, v0, b, v1, 0.1, 4)),
    groundGeo(X0, ROAD.farWalk, X1, 68, 0.0, 4),
    groundGeo(out[1], -28.4, HALL.minX - 0.5, -0.4, -0.01, 4), // участки за заборами
    groundGeo(ALLEY.x1 + 0.3, -30, X1, -0.4, -0.01, 4),
  ], grass);
  add([groundGeo(X0, ROAD.z1, X1, ROAD.farWalk, 0.06, 3.5)], paving);

  // ---------- Разметка: полосы, двойная сплошная, «зебра» напротив входа ----------
  const paint = std(0xd2d0ca, 0.8);
  const marks = [];
  const cross = 2.4; // половина ширины перехода
  for (const z of [mid - 3.5, mid + 3.5]) for (let x = X0; x < X1; x += 7.5) if (Math.abs(x + 1.5) > cross + 3) marks.push(groundGeo(x, z - 0.07, x + 3, z + 0.07, -0.02));
  for (const z of [mid - 0.16, mid + 0.16]) for (const [a, b] of [[X0, -cross - 1.5], [cross + 1.5, drive[0] - 2], [drive[1] + 2, X1]]) marks.push(groundGeo(a, z - 0.06, b, z + 0.06, -0.02));
  for (let z = ROAD.z0 + 0.6; z < ROAD.z1 - 0.6; z += 1.1) marks.push(groundGeo(-cross, z, cross, z + 0.55, -0.02));
  for (const s of [-1, 1]) marks.push(groundGeo(s * (cross + 1.3) - 0.2, s < 0 ? ROAD.z0 + 0.3 : mid + 0.3, s * (cross + 1.3) + 0.2, s < 0 ? mid - 0.3 : ROAD.z1 - 0.3, -0.02));
  add(marks, paint);

  // ---------- Заборы: по обе стороны от зданий (за ними ходить нельзя) ----------
  const fence = [], posts = [];
  for (const [a, b] of [[out[1] + 0.1, HALL.minX - 0.45], [ALLEY.x1 + 0.1, 130]]) {
    fence.push(boxGeo(b - a, 1.9, 0.05, (a + b) / 2, 1.1, -0.25));
    posts.push(boxGeo(b - a, 0.07, 0.11, (a + b) / 2, 2.08, -0.25));
    for (let x = a + 0.1; x <= b; x += 3) posts.push(boxGeo(0.1, 2.2, 0.13, x, 1.08, -0.25));
  }
  const slats = T.slatsTexture({ bars: 26, bg: '#4a4e54', bar: '#6c7178' });
  slats.wrapS = slats.wrapT = THREE.RepeatWrapping;
  slats.repeat.set(24, 1);
  const fenceMat = std(0xffffff, 0.7, 0.3, { map: slats });
  const dark = std(0x1a1b1e, 0.5, 0.4);
  add(fence, fenceMat);
  add(posts, dark);

  // ---------- Фонари на дальней стороне: стойки одной сеткой, светящиеся плафоны — общим материалом ----------
  const poles = [], heads = [], glows = [];
  for (let x = -58; x <= 104; x += 18) {
    const z = ROAD.z1 + 0.9;
    poles.push(new THREE.CylinderGeometry(0.06, 0.1, 6.6, 8).translate(x, 3.3, z), boxGeo(0.08, 0.08, 1.7, x, 6.6, z - 0.8));
    heads.push(boxGeo(0.34, 0.1, 0.8, x, 6.52, z - 1.5));
    post(x, z, 0.12, 6.6);
    const s = new THREE.Sprite(halo);
    s.position.set(x, 6.5, z - 1.5);
    s.scale.set(3.6, 3.6, 1);
    s.visible = false;
    group.add(s);
    glows.push(s);
  }
  add(poles, dark);
  add(heads, lampHead);

  // ---------- Деревья: зимние, без листьев; у стоянки — туи конусом ----------
  const spots = [], cones = [];
  for (let x = -66; x < 122; x += 8.6) if (verge.some(([a, b]) => x > a + 1.5 && x < b - 1.5)) (x > -34 && x < 40 ? cones : spots).push([x, (v0 + v1) / 2]);
  for (let x = -29; x < 40; x += 8.6) if (verge.some(([a, b]) => x > a + 1 && x < b - 1)) cones.push([x + 0.6, (v0 + v1) / 2 + 0.05]);
  for (let x = -70; x < 126; x += 10.4) spots.push([x, ROAD.farWalk + 1.6]);
  const wood = std(0x6a5a4c, 0.95), m = new THREE.Matrix4(), q = new THREE.Quaternion(), up = new THREE.Vector3(0, 1, 0), tone = new THREE.Color();
  const hash = (i) => Math.abs(Math.sin(i * 12.9898 + 4.1) * 43758.5453) % 1;
  for (const kind of [0, 1, 2]) {
    const list = spots.filter((_, i) => i % 3 === kind), trees = new THREE.InstancedMesh(bareTreeGeo([11, 29, 47][kind], mobile ? 5 : 6), wood, list.length);
    list.forEach(([x, z], i) => {
      const h = hash(i * 3 + kind), k = 0.85 + h * 0.4;
      trees.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0.05, z), q.setFromAxisAngle(up, h * 6.28), new THREE.Vector3(k, k * (0.95 + h * 0.12), k)));
      post(x, z, 0.2, 5);
    });
    group.add(trees);
  }
  const sun = new THREE.Vector3(...SUN).normalize();
  const thuja = new THREE.InstancedMesh(thujaGeo(mobile ? 130 : 260, 7, sun), new THREE.MeshBasicMaterial({ map: T.foliageTexture(), alphaTest: 0.42, side: THREE.DoubleSide, vertexColors: true, color: 0x8d8066 }), cones.length);
  cones.forEach(([x, z], i) => {
    const h = hash(i + 50), k = 0.85 + h * 0.3;
    thuja.setMatrixAt(i, m.compose(new THREE.Vector3(x, 0.08, z), q.identity(), new THREE.Vector3(k, k, k)));
    post(x, z, 0.4, 1.9);
  });
  group.add(thuja);

  // ---------- Край мира: бетонные блоки в бело-красную полосу ----------
  {
    const shape = new THREE.Shape([[-0.3, 0], [0.3, 0], [0.27, 0.22], [0.11, 0.42], [0.09, 0.95], [-0.09, 0.95], [-0.11, 0.42], [-0.27, 0.22]].map(([a, b]) => new THREE.Vector2(a, b)));
    const geo = new THREE.ExtrudeGeometry(shape, { depth: 1.94, bevelEnabled: false }).translate(0, 0, -0.97).rotateY(Math.PI / 2);
    const list = EDGE.flatMap(([xa, za, xb, zb]) => { const l = Math.hypot(xb - xa, zb - za), n = Math.round(l / 2); return Array.from({ length: n }, (_, i) => [xa + ((xb - xa) * (i + 0.5)) / n, za + ((zb - za) * (i + 0.5)) / n, Math.atan2(za - zb, xb - xa)]); });
    const blocks = new THREE.InstancedMesh(geo, std(0xffffff, 0.85), list.length), o = new THREE.Object3D();
    list.forEach(([x, z, turn], i) => { o.position.set(x, 0, z); o.rotation.y = turn; o.updateMatrix(); blocks.setMatrixAt(i, o.matrix); blocks.setColorAt(i, tone.setHex(i % 2 ? 0xb0322c : 0xc9c6bd)); });
    group.add(blocks);
  }

  // ---------- Указатель у въезда в переулок ----------
  const px = ALLEY.gapX + 1.1, pz = 1.5;
  add([boxGeo(0.26, 3.75, 1.5, px, 1.87, pz), boxGeo(0.5, 0.14, 1.75, px, 0.07, pz)], dark);
  for (const s of [-1, 1]) {
    const face = new THREE.Mesh(new THREE.PlaneGeometry(1.4, 3.5), new THREE.MeshBasicMaterial({ map: pylonTexture(-s), color: 0xe6e6e6 }));
    face.position.set(px + s * 0.137, 1.95, pz);
    face.rotation.y = (s * Math.PI) / 2;
    group.add(face);
  }
  colliders.push({ type: 'box', x: px, z: pz, hx: 0.25, hz: 0.88, rot: 0, h: 3.8 });
  colliders.push({ type: 'box', x: 26, z: ROAD.farWalk - 0.2, hx: 5.1, hz: 0.35, rot: 0, h: 2.9 }); // остановка: скамья и стекло (js/city.js)
  colliders.push({ type: 'box', x: -110.2, z: -55.2, hx: 1.25, hz: 1.35, rot: 0, h: 2.9 }); // будка за домом (js/yard.js)

  const thujaDay = thuja.material.color.clone(), woodDay = wood.color.clone();
  return {
    drive,
    glows, // показывать только вечером
    setTime(tint, k) {
      grass.color.copy(tint);
      thuja.material.color.copy(thujaDay).multiply(tint);
      wood.color.copy(woodDay).multiply(tint);
      paint.color.setHex(0xd9d9d6).lerp(tone.setHex(0x6d7382), k);
    },
  };
}
