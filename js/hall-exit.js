// Как выехать из зала через главную дверь. Машины стоят тесно, поэтому на время поездки часть из них убираем с дороги:
// ищем путь, на котором мешает меньше всего машин, и возвращаем и сам путь, и список тех, кто стоял на нём.
// THREE здесь не нужен: модуль проверяется и в Node.
import { FURNITURE, HALL, MAIN_DOOR, VIP } from './layout.js';

const STEP = 0.5, ROOM = 2.45; // клетка, м; полширины полосы, которую освобождаем

// Расстояние от точки до прямоугольника с поворотом (как у предметов для ходьбы), внутри — 0
export function distTo(c, x, z) {
  const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rot || 0), si = Math.sin(c.rot || 0);
  return Math.hypot(Math.max(0, Math.abs(dx * co - dz * si) - c.hx), Math.max(0, Math.abs(dx * si + dz * co) - c.hz));
}
const FIXED = FURNITURE.filter(([name]) => !/^(вход|проход)/.test(name)).map(([, x, z, hx, hz]) => ({ x, z, hx, hz }));

// start — { x, z, yaw } (нос смотрит в (cos yaw, −sin yaw)), spec — размеры, cars — прямоугольники остальных машин, solid — ещё что-то неподвижное
export function planExit(start, spec, cars, solid = []) {
  const need = spec.W / 2 + 0.3, fixed = [...FIXED, ...solid];
  const w = Math.round((HALL.maxX - HALL.minX) / STEP), h = Math.round((HALL.maxZ - HALL.minZ) / STEP) + 1, n = w * h;
  const X = (i) => HALL.minX + ((i % w) + 0.5) * STEP, Z = (i) => HALL.minZ + (Math.floor(i / w) + 0.5) * STEP;
  const cost = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = X(i), z = Z(i);
    let d = Math.min(x - HALL.minX, HALL.maxX - x, z - HALL.minZ);
    if (Math.abs(x - MAIN_DOOR.x) > MAIN_DOOR.half - need + 0.4) d = Math.min(d, HALL.maxZ - z);
    for (const f of fixed) d = Math.min(d, distTo(f, x, z) - 0.45); // мебель объезжаем с запасом
    if (d < need) { cost[i] = Infinity; continue; }
    let c = 1 + Math.max(0, 2.6 - d) * 2; // от стен и мебели держимся подальше
    for (const q of cars) if (distTo(q, x, z) < ROOM) c += 3;
    cost[i] = c;
  }
  const cell = (x, z) => Math.max(0, Math.min(h - 1, Math.floor((z - HALL.minZ) / STEP))) * w + Math.max(0, Math.min(w - 1, Math.floor((x - HALL.minX) / STEP)));
  // От двери — ко всем клеткам: так сразу видно, куда выгоднее выезжать, вперёд или назад
  const far = new Float32Array(n).fill(Infinity), from = new Int32Array(n).fill(-1), done = new Uint8Array(n), heap = [];
  const push = (d, i) => { heap.push([d, i]); let k = heap.length - 1; while (k) { const p = (k - 1) >> 1; if (heap[p][0] <= heap[k][0]) break; [heap[p], heap[k]] = [heap[k], heap[p]]; k = p; } };
  const pop = () => { const top = heap[0], last = heap.pop(); if (heap.length) { heap[0] = last; let k = 0; for (;;) { let c = 2 * k + 1; if (c >= heap.length) break; if (c + 1 < heap.length && heap[c + 1][0] < heap[c][0]) c++; if (heap[k][0] <= heap[c][0]) break; [heap[c], heap[k]] = [heap[k], heap[c]]; k = c; } } return top; };
  const goal = cell(MAIN_DOOR.x, -4.6); // к двери подъезжаем прямо
  far[goal] = 0;
  push(0, goal);
  while (heap.length) {
    const [d, i] = pop();
    if (done[i]) continue;
    done[i] = 1;
    const x = i % w, z = Math.floor(i / w);
    for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) {
      if (!a && !b) continue;
      const u = x + a, v = z + b, j = v * w + u;
      if (u < 0 || v < 0 || u >= w || v >= h || cost[j] === Infinity) continue;
      const e = d + Math.hypot(a, b) * STEP * (cost[i] + cost[j]) * 0.5;
      if (e < far[j]) { far[j] = e; from[j] = i; push(e, j); }
    }
  }
  // Первые метры — прямо: вперёд или задним ходом
  const fx = Math.cos(start.yaw), fz = -Math.sin(start.yaw);
  let best = null;
  for (const [dir, fine] of [[1, 0], [-1, 5]]) for (const go of [2, 3, 4, 5, 6]) {
    const x = start.x + fx * dir * go, z = start.z + fz * dir * go, i = cell(x, z);
    let ok = x > HALL.minX && x < HALL.maxX && z > HALL.minZ && z < HALL.maxZ && far[i] < Infinity, c = fine + go;
    for (let s = 0; s <= go && ok; s += 0.5) { const j = cell(start.x + fx * dir * s, start.z + fz * dir * s); if (cost[j] === Infinity) { if (s > 1) ok = false; } else c += (cost[j] - 1) * 0.5; }
    if (!ok) continue;
    const next = from[i] < 0 ? i : from[from[i]] < 0 ? from[i] : from[from[i]], tx = X(next) - x, tz = Z(next) - z, l = Math.hypot(tx, tz) || 1;
    c += far[i] + 4 * (1 - (dir * (fx * tx + fz * tz)) / l); // крутой поворот сразу после выезда — хуже
    if (!best || c < best.c) best = { c, i, x, z, dir };
  }
  if (!best) return null;
  const path = [[start.x, start.z], [best.x, best.z]];
  for (let i = from[best.i]; i >= 0; i = from[i]) path.push([X(i), Z(i)]);
  path.push([MAIN_DOOR.x, -4.2], [MAIN_DOOR.x, 7]);
  const dense = [];
  for (let i = 1; i < path.length; i++) { const [a, b] = [path[i - 1], path[i]], k = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1]) / 0.4)); for (let j = 0; j < k; j++) dense.push([a[0] + ((b[0] - a[0]) * j) / k, a[1] + ((b[1] - a[1]) * j) / k]); }
  dense.push(path[path.length - 1]);
  const hide = []; // первый поворот — самый тесный: там места даём больше
  cars.forEach((c, i) => { if (dense.some(([x, z], k) => distTo(c, x, z) < ROOM + (k > 3 && k < 20 ? (spec.L > 4.7 ? 1.3 : 0.7) : 0))) hide.push(i); });
  return { path: dense, hide, back: best.dir < 0 };
}
