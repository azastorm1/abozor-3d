// Во что машина может врезаться. Раньше тест-драйв шёл по невидимому коридору вдоль маршрута; теперь препятствия — только
// то, что видно: перед поездкой обходим сами сетки улицы, берём их часть на высоте бампера и рисуем её на плане сверху.
// Из плана считаем «сколько метров до ближайшего предмета» в каждой клетке: столкновение — одна выборка из таблицы.
// THREE здесь не нужен: читаем только matrixWorld и вершины, поэтому модуль проверяется и в Node.

const LOW = 0.3, HIGH = 1.45; // от бордюра (через него машина переезжает) до крыши: ветки, арки и вывески выше не мешают

export function makeField([x0, z0, x1, z1], cell = 0.2) {
  const w = Math.ceil((x1 - x0) / cell), h = Math.ceil((z1 - z0) / cell);
  const hit = new Uint8Array(w * h);
  let dist = null;
  const mark = (x, z) => { const i = Math.floor((x - x0) / cell), j = Math.floor((z - z0) / cell); if (i >= 0 && j >= 0 && i < w && j < h) hit[j * w + i] = 1; };

  function line(ax, az, bx, bz) {
    const n = Math.max(1, Math.ceil(Math.hypot(bx - ax, bz - az) / (cell * 0.5)));
    if (n > 20000) return;
    for (let k = 0; k <= n; k++) mark(ax + ((bx - ax) * k) / n, az + ((bz - az) * k) / n);
  }
  // Выпуклый многоугольник [x, z, x, z…]: контур и клетки внутри.
  function polygon(p) {
    const n = p.length / 2;
    let top = Infinity, bot = -Infinity;
    for (let i = 0; i < n; i++) {
      const j = (i + 1) % n;
      line(p[i * 2], p[i * 2 + 1], p[j * 2], p[j * 2 + 1]);
      top = Math.min(top, p[i * 2 + 1]);
      bot = Math.max(bot, p[i * 2 + 1]);
    }
    const j0 = Math.max(0, Math.ceil((top - z0) / cell - 0.5)), j1 = Math.min(h - 1, Math.floor((bot - z0) / cell - 0.5));
    for (let j = j0; j <= j1; j++) {
      const z = z0 + (j + 0.5) * cell;
      let a = Infinity, b = -Infinity;
      for (let i = 0; i < n; i++) {
        const k = (i + 1) % n, za = p[i * 2 + 1], zb = p[k * 2 + 1];
        if ((za <= z) === (zb <= z)) continue;
        const x = p[i * 2] + ((p[k * 2] - p[i * 2]) * (z - za)) / (zb - za);
        a = Math.min(a, x);
        b = Math.max(b, x);
      }
      for (let i = Math.max(0, Math.ceil((a - x0) / cell - 0.5)), e = Math.min(w - 1, Math.floor((b - x0) / cell - 0.5)); i <= e; i++) hit[j * w + i] = 1;
    }
  }
  const clip = (p, y, keep) => { // часть многоугольника [x, y, z]… выше (keep = 1) или ниже (−1) уровня y
    const out = [];
    for (let i = 0; i < p.length; i++) {
      const a = p[i], b = p[(i + 1) % p.length], da = (a[1] - y) * keep, db = (b[1] - y) * keep;
      if (da >= 0) out.push(a);
      if (da * db < 0) { const t = da / (da - db); out.push([a[0] + (b[0] - a[0]) * t, y, a[2] + (b[2] - a[2]) * t]); }
    }
    return out;
  };

  const V = [];
  // Одна сетка с матрицей m (столбцами, как в three.js)
  function mesh(pos, index, m) {
    const n = pos.count;
    let lo = Infinity, hi = -Infinity, xa = Infinity, xb = -Infinity, za = Infinity, zb = -Infinity;
    for (let i = 0; i < n; i++) {
      const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i), k = i * 3;
      const X = (V[k] = m[0] * x + m[4] * y + m[8] * z + m[12]), Y = (V[k + 1] = m[1] * x + m[5] * y + m[9] * z + m[13]), Z = (V[k + 2] = m[2] * x + m[6] * y + m[10] * z + m[14]);
      if (Y < lo) lo = Y; if (Y > hi) hi = Y;
      if (X < xa) xa = X; if (X > xb) xb = X;
      if (Z < za) za = Z; if (Z > zb) zb = Z;
    }
    if (hi < LOW || lo > HIGH || xb < x0 || xa > x1 || zb < z0 || za > z1) return;
    const tris = index ? index.count : n;
    for (let t = 0; t + 2 < tris; t += 3) {
      const a = (index ? index.getX(t) : t) * 3, b = (index ? index.getX(t + 1) : t + 1) * 3, c = (index ? index.getX(t + 2) : t + 2) * 3;
      const ya = V[a + 1], yb = V[b + 1], yc = V[c + 1];
      if ((ya < LOW && yb < LOW && yc < LOW) || (ya > HIGH && yb > HIGH && yc > HIGH)) continue;
      if (Math.max(V[a], V[b], V[c]) < x0 || Math.min(V[a], V[b], V[c]) > x1 || Math.max(V[a + 2], V[b + 2], V[c + 2]) < z0 || Math.min(V[a + 2], V[b + 2], V[c + 2]) > z1) continue;
      let p = [[V[a], ya, V[a + 2]], [V[b], yb, V[b + 2]], [V[c], yc, V[c + 2]]];
      if (ya < LOW || yb < LOW || yc < LOW) p = clip(p, LOW, 1);
      if (ya > HIGH || yb > HIGH || yc > HIGH) p = clip(p, HIGH, -1);
      if (p.length > 1) polygon(p.flatMap((q) => [q[0], q[2]]));
    }
  }

  // Прямоугольник с поворотом (стоящая машина) или круг — те же записи, что у предметов для ходьбы.
  function solid(c) {
    if (c.type === 'circle') { const p = []; for (let i = 0; i < 12; i++) p.push(c.x + c.r * Math.cos(i * 0.5236), c.z + c.r * Math.sin(i * 0.5236)); return polygon(p); }
    const co = Math.cos(c.rot || 0), si = Math.sin(c.rot || 0);
    polygon([[1, 1], [1, -1], [-1, -1], [-1, 1]].flatMap(([a, b]) => [c.x + a * c.hx * co + b * c.hz * si, c.z - a * c.hx * si + b * c.hz * co]));
  }

  // Расстояние до ближайшей занятой клетки: два прохода Фельценшвальба.
  function measure() {
    const INF = 1e9, n = Math.max(w, h), f = new Float64Array(n), v = new Int32Array(n), s = new Float64Array(n + 1);
    const D = new Float32Array(w * h);
    for (let i = 0; i < D.length; i++) D[i] = hit[i] ? 0 : INF;
    const pass = (len, at) => {
      for (let q = 0; q < len; q++) f[q] = D[at(q)];
      let k = 0;
      v[0] = 0; s[0] = -INF; s[1] = INF;
      for (let q = 1; q < len; q++) {
        let x = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]);
        while (x <= s[k]) { k--; x = (f[q] + q * q - f[v[k]] - v[k] * v[k]) / (2 * q - 2 * v[k]); }
        v[++k] = q; s[k] = x; s[k + 1] = INF;
      }
      for (let q = 0, i = 0; q < len; q++) { while (s[i + 1] < q) i++; D[at(q)] = (q - v[i]) ** 2 + f[v[i]]; }
    };
    for (let x = 0; x < w; x++) pass(h, (q) => q * w + x);
    for (let y = 0; y < h; y++) pass(w, (q) => y * w + q);
    for (let i = 0; i < D.length; i++) D[i] = Math.sqrt(D[i]) * cell;
    dist = D;
  }

  // Метры до ближайшего предмета (между клетками — плавно).
  function at(x, z) {
    const u = Math.max(0, Math.min(w - 1.001, (x - x0) / cell - 0.5)), v = Math.max(0, Math.min(h - 1.001, (z - z0) / cell - 0.5));
    const i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j, k = j * w + i;
    return (dist[k] * (1 - a) + dist[k + 1] * a) * (1 - b) + (dist[k + w] * (1 - a) + dist[k + w + 1] * a) * b;
  }
  // Контакт круга радиуса r: глубина и нормаль «от предмета» или null.
  const out = { deep: 0, nx: 0, nz: 0 };
  function touch(x, z, r) {
    const deep = r - at(x, z);
    if (deep <= 0) return null;
    const e = cell;
    let nx = at(x + e, z) - at(x - e, z), nz = at(x, z + e) - at(x, z - e);
    const l = Math.hypot(nx, nz);
    if (l < 1e-4) return null;
    out.deep = deep; out.nx = nx / l; out.nz = nz / l;
    return out;
  }
  return { w, h, cell, x0, z0, hit, mesh, solid, line, polygon, measure, at, touch, get dist() { return dist; } };
}

// Несколько планов вместе: улица и зал. Контакт — самый глубокий из всех.
export const touchAll = (...fields) => (x, z, r) => {
  let best = null;
  for (const f of fields) {
    if (!f || x < f.x0 || z < f.z0 || x > f.x0 + f.w * f.cell || z > f.z0 + f.h * f.cell) continue;
    const c = f.touch(x, z, r);
    if (c && (!best || c.deep > best.deep)) best = c;
  }
  return best;
};

// Обойти сцену. skip — корни, которые не берём (машины: их задают прямоугольники solids). Невидимые сейчас части улицы
// тоже берём: их прячет только отсечение дальних предметов.
export function fieldFromScene(scene, { bounds, skip = [], solids = [], lines = [], hall }) {
  const field = makeField(bounds), no = new Set(skip), B = { x0: Infinity };
  const walk = (o) => {
    if (no.has(o) || o.name === 'weather') return; // капли и снег — не предметы
    if (o.isMesh && o.name !== 'shadow') take(o);
    for (const c of o.children) walk(c);
  };
  const mul = (a, b, k) => { const r = new Array(16); for (let c = 0; c < 4; c++) for (let i = 0; i < 4; i++) r[c * 4 + i] = a[i] * b[k + c * 4] + a[4 + i] * b[k + c * 4 + 1] + a[8 + i] * b[k + c * 4 + 2] + a[12 + i] * b[k + c * 4 + 3]; return r; };
  function take(o) {
    const g = o.geometry, pos = g.attributes.position, mat = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!pos || !mat || mat.blending === 2 || mat.colorWrite === false || mat.visible === false) return; // 2 — AdditiveBlending: пятна света
    if (o.isInstancedMesh) for (let i = 0; i < o.count; i++) field.mesh(pos, g.index, mul(o.matrixWorld.elements, o.instanceMatrix.array, i * 16));
    else {
      if (!g.boundingSphere) g.computeBoundingSphere();
      const s = g.boundingSphere, e = o.matrixWorld.elements, x = e[0] * s.center.x + e[4] * s.center.y + e[8] * s.center.z + e[12], z = e[2] * s.center.x + e[6] * s.center.y + e[10] * s.center.z + e[14];
      const k = Math.max(Math.hypot(e[0], e[1], e[2]), Math.hypot(e[4], e[5], e[6]), Math.hypot(e[8], e[9], e[10])), r = s.radius * k;
      if (hall && x - r > hall[0] && x + r < hall[2] && z - r > hall[1] && z + r < hall[3]) return; // мебель зала: туда не заехать
      field.mesh(pos, g.index, e);
    }
  }
  walk(scene);
  solids.forEach(field.solid);
  lines.forEach((l) => field.line(...l));
  field.measure();
  return field;
}
