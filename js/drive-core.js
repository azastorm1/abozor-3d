// Расчётная часть тест-драйва: трасса и движение машины. Без three.js и DOM — проверяется в Node.
// Плоскость x–z, курс yaw как у машины в сцене: нос по +x, «вперёд» = (cos yaw, −sin yaw), положительный руль — налево.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));

export const ROAD = { half: 6, curb: 6.5, wall: 8.4 }; // асфальт, поребрик и ограждение — от оси дороги, м

// Узлы оси кольца. Старт и финиш — в точке (0, 0), едем в сторону +x, повороты в основном налево.
export const NODES = [
  [0, 0], [60, 0], [128, 0], [176, -16], [192, -56], [170, -94], [122, -104], [88, -130],
  [42, -158], [-28, -150], [-70, -120], [-116, -114], [-146, -80], [-136, -30], [-96, -4], [-48, 0],
];

// Замкнутая кривая Катмулла — Рома, переразбитая на отрезки равной длины (около step метров).
export function makeTrack(nodes = NODES, step = 2) {
  const dense = [];
  const n = nodes.length;
  for (let i = 0; i < n; i++) {
    const [p0, p1, p2, p3] = [-1, 0, 1, 2].map((k) => nodes[(i + k + n) % n]);
    for (let j = 0; j < 24; j++) {
      const t = j / 24, t2 = t * t, t3 = t2 * t;
      const at = (a) => 0.5 * (2 * p1[a] + (p2[a] - p0[a]) * t + (2 * p0[a] - 5 * p1[a] + 4 * p2[a] - p3[a]) * t2 + (3 * p1[a] - p0[a] - 3 * p2[a] + p3[a]) * t3);
      dense.push([at(0), at(1)]);
    }
  }
  const len = [0];
  for (let i = 1; i <= dense.length; i++) {
    const a = dense[i - 1], b = dense[i % dense.length];
    len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1]));
  }
  const length = len[dense.length];
  const count = Math.round(length / step);
  const pts = [];
  for (let i = 0, k = 0; i < count; i++) {
    const s = (i / count) * length;
    while (len[k + 1] < s) k++;
    const a = dense[k], b = dense[(k + 1) % dense.length], f = (s - len[k]) / (len[k + 1] - len[k] || 1);
    pts.push({ x: a[0] + (b[0] - a[0]) * f, z: a[1] + (b[1] - a[1]) * f, s });
  }
  for (let i = 0; i < count; i++) {
    const a = pts[(i - 1 + count) % count], b = pts[(i + 1) % count];
    const l = Math.hypot(b.x - a.x, b.z - a.z);
    const p = pts[i];
    p.tx = (b.x - a.x) / l; // касательная по ходу движения
    p.tz = (b.z - a.z) / l;
    p.nx = p.tz; // нормаль влево
    p.nz = -p.tx;
  }
  return { pts, length };
}

// Ближайшая точка оси. С подсказкой (индексом прошлого шага) ищем только рядом — дёшево и без «перескоков».
export function nearest(track, x, z, hint) {
  const P = track.pts, n = P.length;
  let best = 0, d = Infinity;
  const test = (i) => {
    const q = (P[i].x - x) ** 2 + (P[i].z - z) ** 2;
    if (q < d) { d = q; best = i; }
  };
  if (hint === undefined) for (let i = 0; i < n; i++) test(i);
  else for (let k = -12; k <= 12; k++) test((hint + k + n) % n);
  return best;
}

export const lateral = (track, i, x, z) => (x - track.pts[i].x) * track.pts[i].nx + (z - track.pts[i].z) * track.pts[i].nz;

// Характер машины из её карточки: мощность — разгон и предел скорости, длина — колёсная база.
export function carParams(spec) {
  const power = spec.power || 250;
  const moto = spec.L < 3;
  return {
    a0: clamp(2.4 + power / 115, 3, 8), // м/с² с места
    vmax: clamp(150 + power * 0.17, 160, 255) / 3.6,
    brake: 11,
    grip: moto ? 10.5 : 9.5, // предел бокового ускорения, м/с²: быстрее — машина «недоворачивает»
    wheelbase: spec.L * 0.6,
    halfW: (spec.W || 1.9) / 2,
    gears: moto ? 5 : 6,
    moto,
  };
}

// Машина на дороге: index — точка оси, offset — сдвиг от неё (минус — вправо: правая полоса).
export function newCar(track, index, offset = -2.8) {
  const n = track.pts.length, i = ((index % n) + n) % n, p = track.pts[i];
  return {
    x: p.x + p.nx * offset, z: p.z + p.nz * offset, yaw: Math.atan2(-p.tz, p.tx),
    v: 0, steer: 0, i, lat: offset, offroad: false, hit: 0, accLong: 0, accLat: 0,
    time: 0, lapFrom: null, lap: 0, last: null, best: null, half: false,
  };
}

function sub(s, input, h, track, p) {
  const throttle = clamp(input.throttle || 0, 0, 1), brake = clamp(input.brake || 0, 0, 1), turn = clamp(input.steer || 0, -1, 1);
  const v0 = s.v;
  let a = 0;
  if (brake > 0 && throttle === 0 && v0 <= 0.05) a = -3 * brake; // стоим — тормоз работает как задний ход
  else if (throttle > 0 && v0 < -0.05) a = p.brake * throttle; // катимся назад — газ сначала тормозит
  else {
    a = throttle * p.a0 * Math.max(0, 1 - (v0 / p.vmax) ** 2);
    if (brake > 0 && v0 > 0) a -= p.brake * brake;
  }
  let v = v0 + a * h;
  if (brake > 0 && v0 > 0.05 && v < 0) v = 0; // тормозом сперва останавливаемся
  // сопротивление качению и воздуха, на обочине — заметно больше; всегда только тормозит
  const drag = (0.25 + 0.0004 * v * v + (s.offroad ? 1 + 0.05 * Math.abs(v) : 0)) * (throttle > 0 && !s.offroad ? 0.25 : 1) * h;
  v = Math.abs(v) <= drag ? (a === 0 ? 0 : v) : v - Math.sign(v) * drag;
  v = clamp(v, -8, p.vmax);

  const lockMax = 0.62 / (1 + Math.abs(v) / 13); // на скорости руль поворачивается меньше
  s.steer += clamp(turn * lockMax - s.steer, -2.6 * h, 2.6 * h);
  let w = (v * Math.tan(s.steer)) / p.wheelbase;
  const lim = p.grip / Math.max(Math.abs(v), 3);
  w = clamp(w, -lim, lim);
  s.yaw = wrap(s.yaw + w * h);
  const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw);
  s.x += fx * v * h;
  s.z += fz * v * h;

  s.i = nearest(track, s.x, s.z, s.i);
  s.lat = lateral(track, s.i, s.x, s.z);
  s.offroad = Math.abs(s.lat) > ROAD.half - p.halfW * 0.5;
  const limit = ROAD.wall - p.halfW;
  if (Math.abs(s.lat) > limit) { // ограждение: не пускаем, гасим скорость и разворачиваем вдоль него
    const q = track.pts[s.i], side = Math.sign(s.lat), over = s.lat - side * limit;
    s.x -= q.nx * over;
    s.z -= q.nz * over;
    s.lat = side * limit;
    const into = (fx * q.nx + fz * q.nz) * side * Math.sign(v); // > 0 — едем в ограждение
    if (into > 0) {
      s.hit = Math.max(s.hit, into * Math.abs(v));
      v *= 1 - Math.min(0.5, into * into * 5 * h);
      let along = Math.atan2(-q.tz, q.tx);
      if (Math.cos(along - s.yaw) < 0) along = wrap(along + Math.PI);
      s.yaw = wrap(s.yaw + wrap(along - s.yaw) * Math.min(1, h * (2 + 6 * into)));
    }
  }
  s.accLong = (v - v0) / h;
  s.accLat = v * w;
  s.v = v;
}

// Один кадр. input: { throttle 0…1, brake 0…1, steer −1…1 }. Считаем мелкими шагами — длинный кадр не ломает движение.
export function stepCar(s, input, dt, track, p) {
  const n = track.pts.length;
  const steps = Math.max(1, Math.ceil(dt * 120));
  const before = s.i;
  s.hit = 0;
  for (let k = 0; k < steps; k++) sub(s, input, dt / steps, track, p);
  s.time += dt;
  // Круг: пересекли старт по ходу движения, побывав на середине кольца.
  const f = s.i / n;
  if (f > 0.4 && f < 0.6) s.half = true;
  if (before > n * 0.85 && s.i < n * 0.15) {
    if (s.lapFrom !== null && s.half) {
      s.last = s.time - s.lapFrom;
      s.best = s.best === null ? s.last : Math.min(s.best, s.last);
      s.lap++;
    }
    if (s.lapFrom === null || s.half) s.lapFrom = s.time;
    s.half = false;
  }
  return s;
}

// Передача и обороты 0…1 для звука: внутри передачи обороты растут, при переключении падают.
const SHIFT = [0, 0.14, 0.26, 0.4, 0.55, 0.72, 1.02];
export function engineState(v, throttle, p) {
  const k = Math.abs(v) / p.vmax;
  const marks = p.gears === 6 ? SHIFT : [0, 0.17, 0.32, 0.5, 0.72, 1.02];
  let g = 1;
  while (g < marks.length - 1 && k > marks[g]) g++;
  const lo = marks[g - 1], hi = marks[g];
  const inGear = clamp((k - lo) / (hi - lo), 0, 1);
  const base = g === 1 ? inGear : 0.42 + 0.58 * inGear;
  const idleRev = k < 0.02 ? 0.45 * throttle : 0; // газ на месте — мотор отзывается
  return { gear: v < -0.3 ? 'R' : String(g), rpm: clamp(Math.max(base, idleRev), 0, 1) };
}

// Подсказка «куда рулить», чтобы ехать по оси полосы: нужна автотестам и сбросу на дорогу не нужна.
export function autoSteer(s, track, offset = -2.8, ahead = 8) {
  const n = track.pts.length;
  const p = track.pts[(s.i + ahead + Math.round(Math.abs(s.v) / 6)) % n];
  const tx = p.x + p.nx * offset - s.x, tz = p.z + p.nz * offset - s.z;
  return clamp(wrap(Math.atan2(-tz, tx) - s.yaw) * 2.5, -1, 1);
}
