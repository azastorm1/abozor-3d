// Синие мигалки. Мест семь, их выбирает водитель (пульт на экране поездки): за решёткой радиатора, в нижнем воздухозаборнике, по углам
// бампера, под лобовым стеклом, балка на крыше, за задним стеклом, над номером сзади.
// За решёткой лампа стоит глубже прутьев: место и глубину ищем по самой модели, прутья закрывают лампу по-настоящему.
// Настоящих источников света нет: новый источник заставил бы видеокарту пересобрать все материалы улицы.
import * as THREE from 'three';
import { flare } from './flare.js';

export const ZONES = ['grille', 'intake', 'corners', 'visor', 'roof', 'rearglass', 'plate'];
const C = 0.01; // клетка карты глубины, м
// Сквозь эти детали видно: сетка и соты нарисованы картинкой с прозрачностью, стёкла прозрачны
const SEE = new Set(['honey', 'mesh', 'glass', 'glassfront', 'glassrear', 'roofglass', 'roofglassin', 'headglass', 'tailglass', 'signalglass', 'lens', 'stitch']);

// Карта «насколько далеко выступает машина» по клеткам 1 см, если смотреть спереди (dir = 1) или сзади (−1).
// far — всё, solid — только непрозрачное: по ней видно, где между прутьями пусто.
function depthMap(root, inv, spec, dir) {
  const { L, W, H } = spec, nw = Math.ceil((W * 1.1) / C), nh = Math.ceil(H / C);
  const far = new Float32Array(nw * nh).fill(-Infinity), solid = new Float32Array(nw * nh).fill(-Infinity), M = new THREE.Matrix4(), v = new THREE.Vector3(), limit = L * (L < 3 ? 0.1 : 0.22);
  root.traverse((o) => {
    if (!o.isMesh || o.name === 'shadow' || !o.geometry.attributes.position || /^join-/.test(o.name)) return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count, P = new Float32Array(pos.count * 3), m = o.material;
    const clear = SEE.has(m.userData?.k4) || m.alphaTest > 0 || m.transparent;
    M.multiplyMatrices(inv, o.matrixWorld);
    let any = false;
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(M); v.x *= dir; v.z *= dir; any ||= v.x > limit; v.toArray(P, i * 3); }
    if (!any) return;
    const put = (k, x) => { if (x > far[k]) far[k] = x; if (!clear && x > solid[k]) solid[k] = x; };
    for (let t = 0; t < n; t += 3) {
      const a = (idx ? idx.getX(t) : t) * 3, b = (idx ? idx.getX(t + 1) : t + 1) * 3, c = (idx ? idx.getX(t + 2) : t + 2) * 3;
      if (P[a] < limit || P[b] < limit || P[c] < limit) continue;
      const ax = (P[a + 2] + W * 0.55) / C, ay = P[a + 1] / C, bx = (P[b + 2] + W * 0.55) / C, by = P[b + 1] / C, cx = (P[c + 2] + W * 0.55) / C, cy = P[c + 1] / C;
      for (const [x, y, d] of [[ax, ay, P[a]], [bx, by, P[b]], [cx, cy, P[c]]]) { const i = Math.floor(x), j = Math.floor(y); if (i >= 0 && j >= 0 && i < nw && j < nh) put(j * nw + i, d); }
      const area = (bx - ax) * (cy - ay) - (cx - ax) * (by - ay);
      if (Math.abs(area) < 0.3) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(ax, bx, cx) - 0.5)), i1 = Math.min(nw - 1, Math.floor(Math.max(ax, bx, cx) - 0.5));
      for (let j = Math.max(0, Math.ceil(Math.min(ay, by, cy) - 0.5)), e = Math.min(nh - 1, Math.floor(Math.max(ay, by, cy) - 0.5)); j <= e; j++) for (let i = i0; i <= i1; i++) {
        const x = i + 0.5, y = j + 0.5, w1 = ((x - ax) * (cy - ay) - (cx - ax) * (y - ay)) / area, w2 = ((bx - ax) * (y - ay) - (x - ax) * (by - ay)) / area;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        put(j * nw + i, P[a] + (P[b] - P[a]) * w1 + (P[c] - P[a]) * w2);
      }
    }
  });
  // Все значения карты в прямоугольнике вокруг (y, z), по возрастанию
  const cells = (map, y, z, h, w) => {
    const out = [];
    for (let j = Math.max(0, Math.round((y - h / 2) / C)), e = Math.min(nh, Math.max(j + 1, Math.round((y + h / 2) / C))); j < e; j++) for (let i = Math.max(0, Math.round((z - w / 2 + W * 0.55) / C)), q = Math.min(nw, Math.max(i + 1, Math.round((z + w / 2 + W * 0.55) / C))); i < q; i++) if (map[j * nw + i] > -1e3) out.push(map[j * nw + i]);
    return out.sort((a, b) => a - b);
  };
  const at = (list, k) => (list.length ? list[Math.min(list.length - 1, Math.floor(list.length * k))] : -Infinity);
  return { far, solid, cells, at, top: (y, z, h, w) => at(cells(far, y, z, h, w), 0.98) };
}

// Глубина лампы за прутьями в этом месте: { x, seen — какая часть лампы видна между ними } или null — здесь сплошная стенка
function behind(d, y, z, h, w) {
  const all = d.cells(d.far, y, z, h, w), hard = d.cells(d.solid, y, z, h, w);
  if (all.length < 4) return null;
  const bar = d.at(all, 0.95), deep = d.at(hard, 0.25);
  let x = Math.max(bar - 0.045, deep + 0.004);
  if (deep < bar - 0.3) x = bar - 0.045;
  if (x > bar - 0.007) return null; // прутьев нет или промежутки глухие
  const seen = 1 - hard.filter((q) => q > x + 0.002).length / Math.max(1, all.length);
  return { x, seen, bar };
}

let faceTex = null; // ряд светодиодов под прозрачной крышкой
function ledTexture() {
  if (faceTex) return faceTex;
  const c = Object.assign(document.createElement('canvas'), { width: 384, height: 64 }), g = c.getContext('2d');
  g.fillStyle = '#5a5a5a';
  g.fillRect(0, 0, 384, 64);
  for (let i = 0; i < 6; i++) {
    const x = 32 + i * 64, r = g.createRadialGradient(x, 32, 2, x, 32, 34);
    r.addColorStop(0, '#ffffff'); r.addColorStop(0.35, '#e8e8e8'); r.addColorStop(0.75, '#8c8c8c'); r.addColorStop(1, '#4a4a4a');
    g.fillStyle = r;
    g.fillRect(x - 31, 2, 62, 60);
  }
  faceTex = new THREE.CanvasTexture(c);
  faceTex.colorSpace = THREE.SRGBColorSpace;
  return faceTex;
}

// zones — включённые места; shift — сдвиг ламп решётки и бампера: { y, z } в метрах (выше и шире)
export function buildStrobes(root, spec, glowMap, { zones = ['grille', 'intake', 'corners'], shift = { y: 0, z: 0 } } = {}) {
  const { L, W, H } = spec, moto = L < 3, group = new THREE.Group();
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), maps = {};
  const depth = (dir) => (maps[dir] ??= depthMap(root, inv, spec, dir));
  const mats = [0, 1].map(() => new THREE.MeshBasicMaterial({ map: ledTexture(), color: 0x000000, toneMapped: false }));
  const halos = [0, 1].map(() => flare(new THREE.SpriteMaterial({ map: glowMap, color: 0x2a5cff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false })));
  const housing = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.35, metalness: 0.4 });
  const lens = new THREE.MeshStandardMaterial({ color: 0x1a2f86, roughness: 0.12, metalness: 0.1, transparent: true, opacity: 0.55 });
  const mounted = new Map(); // место → группа ламп
  let into = null;

  // Одна лампа лицом вдоль +x (dir = 1) или −x. side — левая или правая половина рисунка вспышек.
  const lamp = (side, x, y, z, w, h, { glow = 0, turn = 0, dir = 1, halo = 0.05 } = {}) => {
    const g = new THREE.Group();
    g.position.set(x * dir, y, z * dir);
    g.rotation.y = dir > 0 ? -turn : Math.PI - turn;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.02, h + 0.01, w + 0.01), housing), face = new THREE.Mesh(new THREE.PlaneGeometry(w, h).rotateY(Math.PI / 2), mats[side]);
    shell.position.x = -0.011;
    if (h > w) { face.geometry.dispose(); face.geometry = new THREE.PlaneGeometry(h, w).rotateZ(Math.PI / 2).rotateY(Math.PI / 2); }
    g.add(shell, face);
    if (glow) {
      const s = new THREE.Sprite(halos[side]);
      s.position.x = halo;
      s.scale.set(glow, glow * 0.8, 1);
      g.add(s);
    }
    into.add(g);
    return g;
  };
  // Лампа на поверхности кузова
  const onBody = (side, y, z, w, h, o = {}) => {
    const d = depth(o.dir ?? 1), xa = d.top(y, z - w * 0.4, h, 0.02), xb = d.top(y, z + w * 0.4, h, 0.02);
    if (xa < 0 || xb < 0) return false;
    lamp(side, Math.max((xa + xb) / 2, d.top(y, z, h, 0.02)) + 0.004, y, z, w, h, { ...o, turn: THREE.MathUtils.clamp(Math.atan2(xa - xb, w * 0.8), -1.1, 1.1) });
    return true;
  };
  // Пара ламп за прутьями рядом с (y, z): из соседних мест берём то, где между прутьями видно больше всего
  const inGaps = (y, z, w, h, o) => {
    const d = depth(1);
    let best = null;
    for (const dy of [0, 0.03, -0.03, 0.06, -0.06]) for (const dz of [0, 0.03, -0.03, 0.06, 0.1]) {
      const q = behind(d, y + dy, z + dz, h, w), r = q && behind(d, y + dy, -z - dz, h, w);
      if (!q || !r || q.seen < 0.3 || r.seen < 0.3) continue;
      const s = Math.min(q.seen, 0.85) + Math.min(r.seen, 0.85) - (Math.abs(dy) + Math.abs(dz)) * 1.5;
      if (!best || s > best.s) best = { s, y: y + dy, z: z + dz, l: q, r };
    }
    if (!best) return false;
    lamp(1, best.l.x, best.y, best.z, w, h, { ...o, halo: best.l.bar - best.l.x + 0.03 });
    lamp(0, best.r.x, best.y, -best.z, w, h, { ...o, halo: best.r.bar - best.r.x + 0.03 });
    return best;
  };

  const tall = H > 1.62, gy = H * (tall ? 0.455 : 0.42), by = H * (tall ? 0.27 : 0.2);
  const BUILD = {
    grille() {
      const y = gy + shift.y, z = W * 0.13 + shift.z;
      const a = inGaps(y + 0.035, z, 0.17, 0.034, { glow: 0.6 }) , b = inGaps(y - 0.075, z + 0.03, 0.17, 0.034, { glow: 0.6 });
      into.userData.hidden = !!(a || b);
      if (!a && !b) for (const s of [0, 1]) onBody(s, y, (s ? 1 : -1) * z, 0.15, 0.022, { glow: 0.6 }); // решётка глухая: ставим на неё
    },
    intake() {
      const y = by + shift.y, z = W * 0.24 + shift.z;
      into.userData.hidden = !!inGaps(y, z, 0.2, 0.036, { glow: 0.85 });
      if (!into.userData.hidden) for (const s of [0, 1]) onBody(s, y, (s ? 1 : -1) * z, 0.2, 0.034, { glow: 0.85 });
    },
    corners() { for (const s of [0, 1]) onBody(1 - s, by + 0.09 + shift.y, (s ? 1 : -1) * W * 0.445, 0.026, 0.13, { glow: 0.42 }); },
    // Под верхним краем лобового стекла, изнутри
    visor() { glassRow(1, 0.82, 0.3); },
    rearglass() { glassRow(-1, 0.8, 0.26); },
    plate() { for (const s of [0, 1]) onBody(s, H * (tall ? 0.42 : 0.4) + shift.y, (s ? 1 : -1) * W * 0.2, 0.15, 0.026, { glow: 0.55, dir: -1 }); },
    roof() { // балка на магнитах
      const top = roofTop(), w = W * 0.62;
      if (!top) return;
      const bar = new THREE.Group();
      bar.position.set(top.x, top.y + 0.055, 0);
      const base = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.03, w * 0.96), housing), cap = new THREE.Mesh(new THREE.CapsuleGeometry(0.055, w - 0.11, 6, 16).rotateX(Math.PI / 2).scale(1.9, 0.72, 1), lens);
      cap.position.y = 0.035;
      cap.renderOrder = 3;
      bar.add(base, cap);
      for (const s of [-1, 1]) { const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.04, 0.045, 14), housing); foot.position.set(0, -0.03, s * w * 0.36); bar.add(foot); }
      into.add(bar);
      const keep = into;
      into = bar;
      for (const dir of [1, -1]) for (const s of [0, 1]) for (const k of [0, 1]) lamp(s, 0.075, 0.032, (s ? 1 : -1) * w * (0.13 + 0.22 * k) * dir, w * 0.19, 0.042, { dir, glow: k ? 0.7 : 0, halo: 0.09 });
      into = keep;
    },
  };
  // Точки деталей в осях машины: для крыши — все, для стёкол — только стёкла (их немного)
  const each = (only, fn) => {
    const M = new THREE.Matrix4(), v = new THREE.Vector3();
    root.traverse((o) => {
      if (!o.isMesh || o.name === 'shadow' || /^join-/.test(o.name) || (only && !only(o))) return;
      const pos = o.geometry.attributes.position, P = new Float32Array(pos.count * 3);
      M.multiplyMatrices(inv, o.matrixWorld);
      for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(M).toArray(P, i * 3);
      fn(P, o.geometry.index);
    });
  };
  function roofTop() {
    let y = 0;
    each(null, (P) => { for (let i = 0; i < P.length; i += 3) if (Math.abs(P[i] + 0.03 * L) < 0.12 && Math.abs(P[i + 2]) < W * 0.3 && P[i + 1] > y) y = P[i + 1]; });
    return y > H * 0.6 ? { x: -0.03 * L, y } : null;
  }
  // Две лампы за стеклом у его верхнего края; k — высота вдоль стекла, wide — расстояние между лампами в долях ширины.
  function glassRow(dir, k, wide) {
    const tris = [], is = (o) => { const k = o.userData.pane || o.material.userData?.k4 || o.material.name || ''; return /glass/i.test(k) && !/head|tail|signal|roof/i.test(k); }; // pane — чем было стекло до тонировки
    each(is, (P, idx) => {
      const n = idx ? idx.count : P.length / 3;
      for (let t = 0; t < n; t += 3) {
        const q = [0, 1, 2].map((e) => (idx ? idx.getX(t + e) : t + e) * 3), zs = q.map((i) => P[i + 2]);
        if (Math.min(...zs) < 0.05 && Math.max(...zs) > 0.05) tris.push(q.map((i) => [P[i], P[i + 1], P[i + 2]]));
      }
    });
    // где плоскость z = 0,05 пересекает стекло на высоте y: самая дальняя от середины машины точка
    const at = (y) => {
      let x = -Infinity;
      for (const t of tris) {
        const c = [];
        for (let e = 0; e < 3; e++) { const a = t[e], b = t[(e + 1) % 3]; if ((a[2] - 0.05) * (b[2] - 0.05) < 0) { const f = (0.05 - a[2]) / (b[2] - a[2]); c.push([a[0] + (b[0] - a[0]) * f, a[1] + (b[1] - a[1]) * f]); } }
        if (c.length === 2 && (c[0][1] - y) * (c[1][1] - y) <= 0 && c[0][1] !== c[1][1]) x = Math.max(x, (c[0][0] + ((c[1][0] - c[0][0]) * (y - c[0][1])) / (c[1][1] - c[0][1])) * dir);
      }
      return x;
    };
    let hi = 0, lo = 0;
    for (let y = H * 0.98; y > H * 0.45; y -= 0.02) if (at(y) > 0) { hi ||= y; lo = y; }
    if (hi - lo < 0.12) return;
    const y = lo + (hi - lo) * k;
    const lean = Math.atan2(at(y - 0.03) - at(y + 0.03), 0.06); // стекло наклонено — лампа вместе с ним
    for (const s of [0, 1]) {
      const g = lamp(dir > 0 ? s : 1 - s, at(y) + 0.006, y, (s ? 1 : -1) * W * wide * 0.5, 0.24, 0.036, { dir, glow: 0.5, halo: 0.05 });
      g.rotateZ(Number.isFinite(lean) ? lean : 0.9);
      g.children[0].visible = false; // корпус за тонировкой не виден, виден только свет
    }
  }

  function mount(name) {
    into = new THREE.Group();
    into.name = 'strobe-' + name;
    if (moto) {
      const d = depth(1), at = (y, z) => Math.min(d.top(y, z - 0.018, 0.11, 0.02), d.top(y, z + 0.018, 0.11, 0.02)); // место на вилке, годное с обеих сторон и на одной глубине
      const spot = [[0.58, 0.12], [0.58, 0.1], [0.52, 0.12], [0.62, 0.13], [0.5, 0.1], [0.55, 0.09], [0.62, 0.1], [0.66, 0.11], [0.46, 0.1]].find(([y, z]) => { const l = at(H * y, -z), r = at(H * y, z); return l > 0 && r > 0 && Math.abs(l - r) < 0.06; });
      if (name === 'grille' && spot) for (const s of [0, 1]) onBody(s, H * spot[0], (s ? 1 : -1) * spot[1], 0.045, 0.11, { glow: 0.45 });
    } // на перья вилки
    else BUILD[name]?.();
    mounted.set(name, into);
    group.add(into);
  }
  function unmount(name) {
    const g = mounted.get(name);
    if (!g) return;
    g.removeFromParent();
    g.traverse((o) => { if (o.isMesh) o.geometry.dispose(); });
    mounted.delete(name);
  }
  let shown = moto ? ['grille'] : zones.filter((z) => ZONES.includes(z));
  shown.forEach(mount);

  const pools = [0, 1].map((k) => { // синий свет на земле перед машиной
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 5.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowMap, color: 0x1e50ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.position.set(L / 2 + 1.3, 0.045 + k * 0.002, (k ? 1 : -1) * W * 0.42);
    m.renderOrder = 3;
    return m;
  });
  group.visible = false;
  pools.forEach((p) => (p.visible = false));
  let on = false, time = 0;
  const lit = () => { const front = shown.some((z) => z !== 'rearglass' && z !== 'plate'); pools.forEach((p) => (p.visible = on && front)); };
  // Рисунок вспышек: слева три коротких, справа три коротких, потом обе стороны вместе.
  const flash = (t, side) => {
    const c = t % 1.9;
    if (c < 1.44) { const h = c % 0.72, q = side ? h - 0.36 : h; return q >= 0 && q < 0.3 && q % 0.1 < 0.058 ? 1 : 0; }
    return (c - 1.44) % 0.15 < 0.08 ? 1 : 0;
  };
  return {
    group, pools, moto, get info() { return Object.fromEntries([...mounted].map(([k, g]) => [k, [g.children.length, g.userData.hidden ?? null, ...g.children.slice(0, 1).map((c) => c.position.toArray().map((x) => +x.toFixed(2)).join('/'))]])); },
    get on() { return on; },
    get zones() { return shown; },
    set(v) { on = v; time = 0; group.visible = on; lit(); },
    // Поменять места ламп на ходу
    place(zones, to = shift) {
      if (moto) return;
      const moved = to.y !== shift.y || to.z !== shift.z;
      shift = { ...to };
      for (const z of [...mounted.keys()]) if (!zones.includes(z) || (moved && /grille|intake|corners|plate/.test(z))) unmount(z);
      shown = zones.filter((z) => ZONES.includes(z));
      // лампы ставятся в местной системе машины: на время поиска поворот и крен не важны, матрицы берутся как есть
      root.updateMatrixWorld(true);
      inv.copy(root.matrixWorld).invert();
      for (const z of shown) if (!mounted.has(z)) mount(z);
      lit();
    },
    tick(dt, night) {
      if (!on) return;
      time += dt;
      for (const k of [0, 1]) {
        const f = flash(time, k);
        mats[k].color.setRGB(0.012 + 0.32 * f, 0.025 + 0.52 * f, 0.11 + 1.5 * f);
        halos[k].opacity = f * 0.9;
        pools[k].material.opacity = f * (0.22 + 0.55 * night);
      }
    },
    dispose() { for (const n of [...mounted.keys()]) unmount(n); for (const m of [...mats, ...halos, housing, lens, ...pools.map((p) => p.material)]) m.dispose(); pools.forEach((p) => p.geometry.dispose()); },
  };
}
