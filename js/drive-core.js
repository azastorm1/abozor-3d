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
  return finish(dense, len, step);
}

// Равные отрезки с касательной и нормалью. У каждой точки — сколько места влево и вправо: wl, wr до ограждения, hl, hr до края асфальта.
function finish(dense, len, step) {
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
    p.wl = p.wr = ROAD.wall;
    p.hl = p.hr = ROAD.half;
  }
  return { pts, length, lane: -2.8 };
}

const inside = (r, x, z) => x > r[0] && x < r[2] && z > r[1] && z < r[3];
// Можно ли здесь ехать: внутри разрешённых прямоугольников и не в предмете.
export function openAt(route, solids, x, z) {
  if (!route.area.some((r) => inside(r, x, z))) return false;
  return !solids.some((c) => {
    if (c.type === 'circle') return Math.hypot(x - c.x, z - c.z) < c.r;
    const dx = x - c.x, dz = z - c.z, co = Math.cos(c.rot || 0), si = Math.sin(c.rot || 0);
    return Math.abs(dx * co - dz * si) < c.hx && Math.abs(dx * si + dz * co) < c.hz;
  });
}

// Замкнутый маршрут из прямых и дуг. Место по сторонам измеряем по самому двору — стены, ограждения, стоящие машины.
export function makeRoute(route, { solids = [], bumps = [], stones = [], stone }, step = 1) {
  const C = route.corners, n = C.length, dense = [[route.x, route.start]];
  for (let i = 0; i < n; i++) {
    const [x, z, R] = C[i], a = C[(i - 1 + n) % n], b = C[(i + 1) % n];
    const inn = [Math.sign(x - a[0]), Math.sign(z - a[1])], out = [Math.sign(b[0] - x), Math.sign(b[1] - z)];
    const from = [x - inn[0] * R, z - inn[1] * R], mid = [from[0] + out[0] * R, from[1] + out[1] * R];
    const line = (to) => { const p = dense[dense.length - 1], k = Math.ceil(Math.hypot(to[0] - p[0], to[1] - p[1]) / 0.5); for (let j = 1; j <= k; j++) dense.push([p[0] + (to[0] - p[0]) * j / k, p[1] + (to[1] - p[1]) * j / k]); };
    line(from);
    for (let j = 1; j <= 24; j++) { const t = (j / 24) * Math.PI / 2; dense.push([mid[0] - out[0] * R * Math.cos(t) + inn[0] * R * Math.sin(t), mid[1] - out[1] * R * Math.cos(t) + inn[1] * R * Math.sin(t)]); }
    if (i === n - 1) { line([route.x, route.start]); dense.pop(); }
  }
  const len = [0];
  for (let i = 1; i <= dense.length; i++) { const a = dense[i - 1], b = dense[i % dense.length]; len.push(len[i - 1] + Math.hypot(b[0] - a[0], b[1] - a[1])); }
  const track = finish(dense, len, step), P = track.pts, N = P.length;
  for (const p of P) for (const [key, s] of [['wl', 1], ['wr', -1]]) { let d = 0; while (d < 10 && openAt(route, solids, p.x + p.nx * s * (d + 0.1), p.z + p.nz * s * (d + 0.1))) d += 0.1; p[key] = d; }
  for (const key of ['wl', 'wr']) for (let pass = 0; pass < 2; pass++) { // к узкому месту сужаемся плавно: машину отводит, а не отбрасывает
    for (let i = 0; i < 2 * N; i++) P[(i + 1) % N][key] = Math.min(P[(i + 1) % N][key], P[i % N][key] + step * 0.3);
    for (let i = 2 * N; i > 0; i--) P[(i - 1) % N][key] = Math.min(P[(i - 1) % N][key], P[i % N][key] + step * 0.3);
  }
  for (const p of P) p.hl = p.hr = Infinity; // обочины нет: асфальт от стены до стены
  track.lane = 0;
  track.assist = 0.45;
  track.ahead = 3; // повороты тесные: на малом ходу смотрим ближе, чтобы не срезать углы
  track.look = 1.8;
  // высота неровности под колесом
  track.ground = (x, z) => {
    if (z > -51 || x > -56 || x < -97) return 0;
    let y = 0;
    for (const b of bumps) { const d = Math.abs(x - b.x); if (d < 0.17 && Math.abs(z - b.z) < b.half + 0.1) y = Math.max(y, 0.058 * (1 - (d / 0.17) ** 2)); }
    for (const s of stones) { const d = (x - s.x) ** 2 + (z - s.z) ** 2, r2 = stone.r ** 2; if (d < r2) y = Math.max(y, stone.h * Math.sqrt(1 - d / r2)); }
    return y;
  };
  return track;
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
    mass: spec.mass || (moto ? 240 : clamp(1450 + (spec.L - 4.4)*550 + (spec.H - 1.5)*700, 1100, 3000)),
    powerW: power * 735.5 * 0.82,
    a0: clamp(2.4 + power / 115, 3, 8), // м/с² с места
    vmax: clamp(150 + power * 0.17, 160, 255) / 3.6,
    brake: 11,
    grip: moto ? 10.5 : 9.5, // предел бокового ускорения, м/с²: быстрее — машина «недоворачивает»
    wheelbase: spec.L * 0.6,
    halfW: (spec.W || 1.9) / 2,
    halfL: (spec.L || 4.8) / 2 - 0.12,
    gears: moto ? 5 : 6,
    moto,
  };
}

// Машина на дороге: index — точка оси, offset — сдвиг от неё (минус — вправо: правая полоса).
export function newCar(track, index, offset = track.lane) {
  const n = track.pts.length, i = ((index % n) + n) % n, p = track.pts[i];
  return {
    x: p.x + p.nx * offset, z: p.z + p.nz * offset, yaw: Math.atan2(-p.tz, p.tx),
    v: 0, vy: 0, yawRate: 0, gas: 0, pedal: 0, reverseHold: 0, steer: 0, i, lat: offset, offroad: false, hit: 0, accLong: 0, accLat: 0,
    time: 0, lapFrom: null, lap: 0, last: null, best: null, half: false,
    lift: 0, liftV: 0, nod: 0, nodV: 0, sway: 0, swayV: 0, jolt: 0, // кузов на неровностях: высота, клевок, крен и сила толчка
  };
}

// Колёса по неровностям: средняя высота поднимает кузов, разница перед/зад — клевок, лево/право — крен. Кузов — на пружинах.
function ride(s, v, h, track, p) {
  const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw), a = p.wheelbase / 2, b = p.moto ? 0 : p.halfW * 0.82;
  const y = (f, l) => track.ground(s.x + fx * f + fz * l, s.z + fz * f - fx * l); // l > 0 — левая сторона
  const [fl, fr, rl, rr] = [y(a, b), y(a, -b), y(-a, b), y(-a, -b)];
  const spring = (pos, vel, to, k, c) => { s[vel] += ((to - s[pos]) * k - s[vel] * c) * h; s[pos] += s[vel] * h; };
  spring('lift', 'liftV', (fl + fr + rl + rr) / 4, 420, 15);
  spring('nod', 'nodV', (fl + fr - rl - rr) / 2 / p.wheelbase, 360, 13);
  spring('sway', 'swayV', b ? (fl + rl - fr - rr) / 4 / b : 0, 360, 13);
  const top = Math.max(fl, fr, rl, rr);
  if (top > 0.02) { s.jolt = Math.max(s.jolt, top * Math.abs(v) * 6); v *= 1 - Math.min(0.03, h * 0.055 * Math.abs(v)); } // быстро по «лежачему» — удар и потеря хода
  return v;
}

// Двор тесный: у стены проверяем нос и корму по отдельности, каждый — по месту там, где он находится.
// Нос, которым едем в стену, отворачивает вдоль неё; остальное просто отодвигает машину.
function bumpers(s, v, h, track, p) {
  for (const e of [p.halfL, -p.halfL]) {
    const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw), x = s.x + fx * e, z = s.z + fz * e;
    const i = nearest(track, x, z, s.i), q = track.pts[i], lat = lateral(track, i, x, z), side = Math.sign(lat);
    const over = Math.abs(lat) + p.halfW * 0.95 - (side > 0 ? q.wl : q.wr);
    if (over <= 0) continue;
    const into = (fx * q.nx + fz * q.nz) * side * Math.sign(v), left = fz * q.nx - fx * q.nz; // left — насколько левый бок машины смотрит по нормали
    const lead = into > 0 && e * v > 0, turn = lead && Math.abs(left) > 0.3 ? 0.65 : 0;
    s.x -= q.nx * side * over * (1 - turn);
    s.z -= q.nz * side * over * (1 - turn);
    if (turn) s.yaw = wrap(s.yaw + clamp((-side * over * turn) / (e * left), -0.06, 0.06));
    if (!lead) continue;
    s.hit = Math.max(s.hit, into * Math.abs(v));
    v *= 1 - Math.min(0.5, into * into * 6 * h);
    s.vy *= 0.25;
    if (s.yawRate * side * Math.sign(e * left) > 0) s.yawRate *= 0.5;
  }
  return v;
}

function sub(s, input, h, track, p) {
  const throttle = clamp(input.throttle || 0, 0, 1), brake = clamp(input.brake || 0, 0, 1), want = clamp(input.steer || 0, -1, 1);
  const v0 = s.v;
  // В узком дворе, пока руль отпущен, машина сама слегка держится проезда.
  const turn = want || !track.assist || v0 < 1 || !throttle ? want : clamp(autoSteer(s, track), -track.assist, track.assist);
  s.gas += (throttle - s.gas) * (1 - Math.exp(-h * 7));
  s.pedal += (brake - s.pedal) * (1 - Math.exp(-h * 13));
  const mu = s.offroad ? 0.48 : 0.96;
  const grip = Math.min(p.grip, mu * 9.81);
  s.reverseHold = brake > 0 && throttle === 0 && Math.abs(v0) < 0.12 ? s.reverseHold + h : (v0 < -0.12 && brake > 0 && throttle === 0 ? s.reverseHold : 0);
  const reverse = s.reverseHold > 0.45;
  const drive = Math.min(p.a0, p.powerW / (p.mass * Math.max(5, Math.abs(v0)))) * Math.max(0, 1 - (Math.abs(v0)/p.vmax)**4);
  let a = reverse ? -3 * s.pedal : s.gas * drive;
  if (!reverse && v0 > 0) a -= p.brake * s.pedal;
  if (v0 < 0 && throttle > 0) a = p.brake * s.gas;
  const drag = 0.16 + 0.00038 * v0*v0 + (s.offroad ? 0.8 : 0);
  a = clamp(a, -grip, grip);
  let v = v0 + a*h;
  if (!reverse && v0 >= 0 && v < 0) v = 0;
  if (v0 < 0 && throttle > 0 && v > 0) v = 0;
  v = Math.sign(v)*Math.max(0, Math.abs(v)-drag*h);
  v = clamp(v, -7, p.vmax);
  const lockMax = 0.60 / (1 + (Math.abs(v)/18)**1.35);
  s.steer += (turn*lockMax-s.steer)*(1-Math.exp(-h*(turn ? 5 : 8)));
  // Relaxation of tire forces: body heading and travel direction are independent.
  const lateralBudget = Math.sqrt(Math.max(0.5, grip*grip - Math.min(grip*grip, a*a)*0.8));
  const desiredRate = v*Math.tan(s.steer)/p.wheelbase;
  const rateLimit = lateralBudget/Math.max(2, Math.abs(v));
  const targetRate = clamp(desiredRate, -rateLimit, rateLimit);
  s.yawRate += (targetRate-s.yawRate)*(1-Math.exp(-h*(s.offroad?3:7)));
  const w = s.yawRate;
  const sideForce = clamp(-s.vy*7, -lateralBudget, lateralBudget);
  s.vy += (sideForce - v*w)*h;
  s.vy = clamp(s.vy, -12, 12);
  if (Math.abs(v)<0.2) s.vy *= Math.exp(-h*12);
  s.yaw = wrap(s.yaw + w*h);
  const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw);
  s.x += (fx*v + fz*s.vy)*h;
  s.z += (fz*v - fx*s.vy)*h;

  s.i = nearest(track, s.x, s.z, s.i);
  s.lat = lateral(track, s.i, s.x, s.z);
  const at = track.pts[s.i];
  s.offroad = Math.abs(s.lat) > (s.lat > 0 ? at.hl : at.hr) - p.halfW * 0.5;
  const limit = Math.max(0.15, (s.lat > 0 ? at.wl : at.wr) - p.halfW);
  if (Math.abs(s.lat) > limit) { // ограждение: не пускаем, гасим скорость и разворачиваем вдоль него
    const q = track.pts[s.i], side = Math.sign(s.lat), over = s.lat - side * limit;
    s.x -= q.nx * over;
    s.z -= q.nz * over;
    s.lat = side * limit;
    const into = (fx * q.nx + fz * q.nz) * side * Math.sign(v); // > 0 — едем в ограждение
    if (into > 0) {
      s.hit = Math.max(s.hit, into * Math.abs(v));
      v *= 1 - Math.min(0.5, into * into * 5 * h);
      s.vy *= 0.25; s.yawRate *= 0.5;
      let along = Math.atan2(-q.tz, q.tx);
      if (Math.cos(along - s.yaw) < 0) along = wrap(along + Math.PI);
      s.yaw = wrap(s.yaw + wrap(along - s.yaw) * Math.min(1, h * (2 + 6 * into)));
    }
  }
  if (track.ground) { v = bumpers(s, v, h, track, p); v = ride(s, v, h, track, p); }
  s.accLong = (v - v0) / h;
  s.accLat = sideForce;
  s.v = v;
}

// Один кадр. input: { throttle 0…1, brake 0…1, steer −1…1 }. Считаем мелкими шагами — длинный кадр не ломает движение.
export function stepCar(s, input, dt, track, p) {
  if (!Number.isFinite(dt) || dt <= 0) return s;
  dt = Math.min(dt, 0.1);
  const n = track.pts.length;
  const steps = Math.max(1, Math.ceil(dt * 120));
  const before = s.i;
  s.hit = s.jolt = 0;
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
export function autoSteer(s, track, offset = track.lane, ahead = track.ahead ?? 8) {
  const n = track.pts.length;
  const p = track.pts[(s.i + ahead + Math.round(Math.abs(s.v) / (track.look || 6))) % n];
  const tx = p.x + p.nx * offset - s.x, tz = p.z + p.nz * offset - s.z;
  return clamp(wrap(Math.atan2(-tz, tx) - s.yaw) * 2.5, -1, 1);
}
