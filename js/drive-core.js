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
  const track = finish(dense, len, step), out = { deep: 0, nx: 0, nz: 0 };
  // Ограждение кольца — ровная линия на отступе ROAD.wall от оси.
  track.touch = (x, z, r, hint) => {
    const i = nearest(track, x, z, hint), q = track.pts[i], lat = lateral(track, i, x, z), deep = Math.abs(lat) + r - ROAD.wall;
    if (deep <= 0) return null;
    out.deep = deep; out.nx = -q.nx * Math.sign(lat); out.nz = -q.nz * Math.sign(lat);
    return out;
  };
  return track;
}

// Равные отрезки с касательной и нормалью. hl, hr — от оси до края асфальта слева и справа.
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
    p.hl = p.hr = ROAD.half;
  }
  return { pts, length, lane: -2.8 };
}

// Замкнутый маршрут из прямых и дуг: по нему считаются круги, рисуется схема и возвращает на дорогу «R». Ехать можно где угодно.
// field — план предметов (drive-solid.js), raised — приподнятые места: [x0, z0, x1, z1, высота].
export function makeRoute(route, { field, bumps = [], stones = [], stone, raised = [] }, step = 1) {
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
  const track = finish(dense, len, step);
  for (const p of track.pts) p.hl = p.hr = Infinity; // обочины нет: везде твёрдо
  track.lane = 0;
  track.free = true; // едем где хотим: ближайшую точку маршрута ищем по всему кругу
  track.ahead = 3; // повороты тесные: на малом ходу смотрим ближе, чтобы не срезать углы
  track.look = 1.8;
  track.touch = field.touch;
  // высота неровности под колесом
  track.ground = (x, z) => {
    let y = 0;
    for (const r of raised) if (x > r[0] && x < r[2] && z > r[1] && z < r[3]) y = r[4];
    if (z > -51 || x > -56 || x < -97) return y;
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
    grip: moto ? 10.5 : 9.5, // сцепление при разгоне и торможении, м/с²
    side: clamp(17.5 - ((spec.H || 1.5) - 1.4) * 3.2, 14.5, 17.5), // предел бокового ускорения: больше настоящего, чтобы машина слушалась и в узких местах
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
    v: 0, vy: 0, yawRate: 0, gas: 0, pedal: 0, reverse: false, steer: 0, slide: 0, i, lat: offset, offroad: false, hit: 0, accLong: 0, accLat: 0,
    time: 0, lapFrom: null, lap: 0, last: null, best: null, half: false,
    drift: 0, burn: 0, spin: 0, pull: 0, skid: 0, // занос (куда), бернаут (0…1), скорость поверхности задних колёс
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

// Столкновение: кузов — ряд кругов вдоль оси и четыре угла. Каждый, кто въехал в предмет, выталкивается наружу, а скорость
// теряет только ту часть, что направлена в предмет: вдоль стены машина скользит, от удара углом — чуть поворачивается.
function collide(s, v, h, track, p) {
  const spots = (p.spots ??= hull(p)), I = (p.halfL * p.halfL + p.halfW * p.halfW) * 0.42;
  for (let pass = 0; pass < 2; pass++) {
    let worst = 0, wx = 0, wz = 0, nx = 0, nz = 0;
    const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw);
    for (const [a, b, r] of spots) { // a — вперёд, b — влево
      const rx = fx * a + fz * b, rz = fz * a - fx * b, c = track.touch(s.x + rx, s.z + rz, r, s.i);
      if (c && c.deep > worst) { worst = c.deep; wx = rx; wz = rz; nx = c.nx; nz = c.nz; }
    }
    if (!worst) break;
    const arm = wz * nx - wx * nz, share = 1 + (arm * arm) / I, push = worst / share;
    s.x += nx * push;
    s.z += nz * push;
    s.yaw = wrap(s.yaw + clamp((push * arm) / I, -0.05, 0.05));
    let ux = fx * v + fz * s.vy, uz = fz * v - fx * s.vy;
    const into = ux * nx + uz * nz + s.yawRate * arm;
    if (into >= 0) continue;
    const j = (-into * 1.08) / share;
    s.hit = Math.max(s.hit, -into);
    ux += nx * j; uz += nz * j;
    const tx = -nz, tz = nx, along = ux * tx + uz * tz, rub = Math.sign(along) * Math.min(Math.abs(along), j * 0.12); // трение о стену
    ux -= tx * rub; uz -= tz * rub;
    v = ux * fx + uz * fz;
    s.vy = ux * fz - uz * fx;
    s.yawRate += (j * arm) / I;
  }
  return v;
}
// Очертания кузова: [вперёд, влево, радиус].
function hull(p) {
  const r = p.halfW * 0.92, L = p.halfL + 0.1, n = Math.max(2, Math.ceil((2 * L - 2 * r) / (r * 1.1)) + 1), list = [];
  for (let i = 0; i < n; i++) list.push([-L + r + ((2 * L - 2 * r) * i) / (n - 1), 0, r]);
  if (!p.moto) for (const a of [1, -1]) for (const b of [1, -1]) list.push([a * (L - 0.28), b * (p.halfW - 0.24), 0.24]);
  return list;
}

// Движение за один мелкий шаг. Три режима: обычная езда (колёса держат), занос (ручник в повороте) и бернаут (газ с тормозом на месте).
function sub(s, input, h, track, p) {
  const throttle = clamp(input.throttle || 0, 0, 1), brake = clamp(input.brake || 0, 0, 1), hand = clamp(input.hand || 0, 0, 1), want = clamp(input.steer || 0, -1, 1);
  const v0 = s.v, speed = Math.abs(v0), ease = (k) => 1 - Math.exp(-h * k);
  s.gas += (throttle - s.gas) * ease(18);
  s.pedal += (brake - s.pedal) * ease(25);
  const wet = track.grip ?? 1; // погода: дождь и снег
  const tyres = (s.offroad ? 0.5 : 1) * wet, grip = Math.min(p.grip, 9.8) * tyres, side = p.side * tyres; // вдоль машины и вбок

  // Бернаут: газ вместе с тормозом или ручником, пока машина стоит. С рулём — «пончик» вокруг передних колёс.
  const burning = !!throttle && !!(hand || brake) && speed < 1.6 && !s.drift;
  if (!burning && s.burn > 0.4 && throttle && want && !brake && !s.reverse) { s.drift = Math.sign(want); s.vy = -0.4 * s.drift; }
  s.burn += ((burning ? 1 : 0) - s.burn) * ease(burning ? 7 : 5);

  let v;
  if (hand && !s.drift && v0 > 4.5 && (want || Math.abs(s.yawRate) > 0.25)) s.drift = Math.sign(want || s.yawRate);
  if (s.drift) v = drift(s, v0, h, p, { hand, want, side, wet, brake, ease });
  else {
    // Коробка сама: S на ходу тормозит, а как только машина встала — сразу едет назад. W из заднего хода так же: тормозит и вперёд.
    if (throttle && !brake && v0 > -0.25) s.reverse = false;
    else if (brake && !throttle && v0 < 0.25) s.reverse = true;
    // Руль. Угол колёс не бывает больше, чем могут удержать шины. use — насколько шины уже заняты поворотом.
    const q = Math.max(1, speed), hold = 0.96 - 0.16 * clamp((q - 14) / 30, 0, 1);
    const lock = Math.min(LOCK, Math.atan((p.wheelbase * side * hold) / (q * q)));
    const goal = want * lock, back = !want || goal * s.steer < 0 || Math.abs(goal) < Math.abs(s.steer);
    s.steer += (goal - s.steer) * ease(back ? 30 : 20 - 7 * clamp((q - 10) / 25, 0, 1));
    if (!want && Math.abs(s.steer) < 1e-4) s.steer = 0;
    const use = clamp(Math.abs(v0 * s.yawRate) / (side * 0.95), 0, 1);

    let a = 0, stop = 0; // a — тяга, stop — сила, которая только замедляет
    if (s.reverse) {
      if (brake && !throttle) a = -REVERSE.a * s.pedal * Math.max(0, 1 - (v0 / REVERSE.v) ** 2);
      else if (throttle) stop = p.brake * s.gas;
    } else {
      if (throttle) a = s.gas * Math.min(p.a0, p.powerW / (p.mass * Math.max(5, speed))) * Math.max(0, 1 - (speed / p.vmax) ** 4) * (1 - 0.65 * use * use);
      if (brake) { stop = p.brake * s.pedal; a *= 0.2; }
    }
    if (hand) { stop = Math.max(stop, 7.5 * hand); a = 0; }
    if (burning) { a = 0; stop = 9; }
    a = clamp(a, -grip, grip);
    stop = Math.min(stop, grip) + 0.25 + (throttle || (s.reverse && brake) ? 0 : 0.7) + 0.00038 * v0 * v0 + (s.offroad ? 0.8 : 0); // без газа — торможение двигателем
    if (speed > 8) stop += 3 * use * use; // крутой поворот съедает скорость — и дуга сама становится круче
    v = v0 + a * h;
    v = Math.sign(v) * Math.max(0, Math.abs(v) - stop * h);
    v = clamp(v, -REVERSE.v, p.vmax);

    // Машина едет туда, куда смотрят колёса: задняя ось не скользит.
    const swing = burning && !p.moto ? want * 1.7 * s.burn : 0; // корму водит вокруг передних колёс
    const rate = (v * Math.tan(s.steer)) / p.wheelbase + swing;
    s.yawRate += (rate - s.yawRate) * ease(swing ? 5 : 30);
    const w = s.yawRate, roll = burning ? (-w * p.wheelbase) / 2 : (w * p.wheelbase) / 2 / (1 + (v / 11) ** 2);
    s.vy += (roll - s.vy) * ease(burning ? 30 : 16);
    s.vy = clamp(s.vy, -8, 8);
    if (!want && Math.abs(w) < 1e-5) s.yawRate = 0;
    s.slide *= 1 - ease(9);
    s.skid = hand && !burning ? Math.min(1, speed / 9) : 0; // задние колёса заперты: след юза
    // Задние колёса: при рывке с места мощная машина на миг буксует, на ручнике — стоят колом.
    const launch = throttle && !s.reverse && v < 7 && p.a0 > 5 ? (p.a0 - 4.4) * 1.5 * (1 - v / 7) * s.gas : 0;
    s.spin += ((s.burn > 0.03 ? 17 * s.burn + v : hand ? 0 : v + launch) - s.spin) * ease(burning ? 6 : 14);
  }
  const w = s.yawRate;
  s.yaw = wrap(s.yaw + w * h);
  const fx = Math.cos(s.yaw), fz = -Math.sin(s.yaw);
  s.x += (fx * v + fz * s.vy) * h;
  s.z += (fz * v - fx * s.vy) * h;
  s.accLat = s.drift ? s.pull : v * w;

  if (!track.free) place(s, track, p, s.i); // на кольце ограждение считаем от ближайшей точки
  v = collide(s, v, h, track, p);
  if (track.ground) v = ride(s, v, h, track, p);
  s.accLong = (v - v0) / h;
  s.v = Math.abs(v) < 0.02 && !throttle && !brake ? 0 : v;
}

// Занос. s.drift — куда поворачиваем (1 — налево). Машина едет по своей дуге, а нос смотрит внутрь поворота на угол slip.
// Держится, пока есть газ и руль внутрь поворота (или зажат ручник); руль прямо или наружу, сброс газа — машина выравнивается.
function drift(s, v0, h, p, { hand, want, side, wet, brake, ease }) {
  const U = Math.hypot(v0, s.vy), dir = s.drift, slip = Math.atan2(-s.vy, v0) * dir, into = want * dir;
  const cap = p.moto ? 0.5 : 1;
  let goal = 0, quick = 2.4;
  if (hand) { goal = 0.72 + 0.4 * into; quick = 3.6; }
  else if (s.gas > 0.3 && into > 0) { goal = 0.3 + 0.42 * into; quick = 2.8; }
  if (into < 0) { goal = hand ? 0.15 : -0.3; quick = 3.8; } // руль в другую сторону: переложиться
  goal *= cap;
  const sin = Math.sin(slip), slide = side * 0.68;
  s.pull = dir * (slide * clamp(slip / 0.38, -1, 1) + 0.35 * s.gas * p.a0 * sin);
  const course = s.pull / Math.max(U, 3.2); // как быстро поворачивает сама дуга
  const push = s.gas * Math.min(p.a0, p.powerW / (p.mass * Math.max(5, U))) * Math.max(0, 1 - (U / 25) ** 2) * (hand ? 0.72 : 1) * Math.min(1, 0.45 + 0.55 * wet) + (s.gas > 0.3 && U < 6 ? 1.6 : 0);
  const drag = slide * Math.abs(sin) * (s.gas > 0.3 ? 0.3 : 0.62) + (hand ? (s.gas > 0.3 ? 0.8 : 4.6) : 0) + brake * 7 + 0.4;
  const next = clamp(U + (push * Math.max(0.35, Math.cos(slip)) - drag) * h, 0, 32);
  s.yawRate += (clamp(course + dir * (goal - slip) * quick, -3.1, 3.1) - s.yawRate) * ease(10);
  // Вектор скорости поворачивает по дуге, нос — со своей скоростью; в осях машины это выглядит так:
  const a = slip * dir + (s.yawRate - course) * h;
  s.vy = -next * Math.sin(a);
  s.steer += (clamp(-a * 0.85 + want * 0.12, -LOCK, LOCK) - s.steer) * ease(12); // передние колёса смотрят по ходу — «контрруль»
  s.slide += (Math.min(1, Math.abs(slip) / 0.35) * Math.min(1, U / 4) - s.slide) * ease(12);
  s.spin += ((hand && s.gas < 0.3 ? 0 : next + s.gas * 9) - s.spin) * ease(9);
  if (slip < -0.12) s.drift = -dir; // переложились
  else if ((!hand && Math.abs(slip) < 0.09 && goal <= 0.01) || (U < 1.4 && s.gas < 0.3)) s.drift = 0;
  s.reverse = false;
  s.skid = 0;
  return next * Math.cos(a);
}
const LOCK = 0.72, REVERSE = { a: 5, v: 11 }; // колёса до упора, рад; задний ход: разгон и предел (40 км/ч)

function place(s, track, p, hint) {
  s.i = nearest(track, s.x, s.z, hint);
  s.lat = lateral(track, s.i, s.x, s.z);
  const at = track.pts[s.i];
  s.offroad = Math.abs(s.lat) > (s.lat > 0 ? at.hl : at.hr) - p.halfW * 0.5;
}

// Один кадр. input: { throttle 0…1, brake 0…1, hand 0…1 (ручник), steer −1…1 }. Считаем мелкими шагами — длинный кадр не ломает движение.
export function stepCar(s, input, dt, track, p) {
  if (!Number.isFinite(dt) || dt <= 0) return s;
  dt = Math.min(dt, 0.1);
  const n = track.pts.length;
  const steps = Math.max(1, Math.ceil(dt * 120));
  const before = s.i;
  s.hit = s.jolt = 0;
  for (let k = 0; k < steps; k++) sub(s, input, dt / steps, track, p);
  if (track.free) place(s, track, p);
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

// Мотор и автомат: обороты следуют за скоростью и передачей, при переключении на миг проседают, на газу с места — буксует
// гидротрансформатор. На движение не влияет, только прибор и звук. top — доля максимальной скорости на пределе передачи.
const TOPS = { car: [0.15, 0.25, 0.37, 0.52, 0.7, 0.9, 1.25], moto: [0.27, 0.45, 0.64, 0.84, 1.08] };
const IDLE = 0.13;
export function makeEngine(p) {
  const tops = p.moto ? TOPS.moto : TOPS.car, turn = (g, k) => k / tops[g];
  let g = 0, r = IDLE, shift = 0, rest = 0, load = 0;
  return {
    // spin — скорость поверхности ведущих колёс: в бернауте и заносе мотор крутится быстрее, чем едет машина
    step(dt, v, throttle, spin = 0) {
      const back = v < -0.3, slip0 = Math.max(0, spin - Math.abs(v) - 0.5), k = Math.abs(v) / p.vmax;
      rest -= dt;
      shift = Math.max(0, shift - dt);
      if (back) g = 0;
      else if (rest <= 0) {
        const up = throttle > 0.1 ? 0.84 : 0.42, down = throttle > 0.1 ? 0.4 : 0.22;
        if (g < tops.length - 1 && turn(g, k) > up) { g++; shift = 0.17; rest = 0.55; }
        else if (g > 0 && turn(g, k) < down && turn(g - 1, k) < 0.72) { g--; shift = 0.12; rest = 0.35; }
      }
      const gas = shift > 0 ? 0.15 : throttle, slip = IDLE + (g === 0 ? 0.3 * throttle : 0);
      load += (gas - load) * (1 - Math.exp(-dt * 14));
      const want = Math.min(1, Math.max(slip, turn(g, back ? k * 1.3 : k) + 0.025 * throttle + (slip0 * (g === 0 ? 2.1 : 1.1)) / p.vmax));
      r += (want - r) * (1 - Math.exp(-dt * (shift > 0 ? 16 : want > r ? 13 : 9)));
      return { gear: back ? 'R' : String(g + 1), rpm: clamp((r - IDLE) / (1 - IDLE), 0, 1), load };
    },
  };
}

// Автопилот для проверок (в самой поездке не участвует): рулит на точку впереди и сбавляет перед поворотами.
export function autoDrive(s, track, p, vmax = 25, offset = track.lane) {
  const P = track.pts, n = P.length, step = track.length / n, v = Math.abs(s.v);
  const q = P[(s.i + Math.max(1, Math.round((4 + v * 0.55) / step))) % n];
  const tx = q.x + q.nx * offset - s.x, tz = q.z + q.nz * offset - s.z, turn = wrap(Math.atan2(-tz, tx) - s.yaw);
  const lock = Math.min(LOCK, Math.atan((p.wheelbase * p.side * (track.grip ?? 1) * (0.96 - 0.16 * clamp((v - 14) / 30, 0, 1))) / Math.max(1, v * v))); // как в sub()
  let limit = vmax;
  for (let d = 2; d < 8 + v * v / 9; d += 2) {
    const i = s.i + Math.round(d / step), a = P[i % n], b = P[(i + Math.max(1, Math.round(4 / step))) % n];
    const bend = Math.abs(wrap(Math.atan2(-b.tz, b.tx) - Math.atan2(-a.tz, a.tx))) / Math.max(step, 4);
    limit = Math.min(limit, Math.sqrt(4.5 * (track.grip ?? 1) / Math.max(bend, 1e-4) + 2 * 5 * Math.max(0, d - 3)));
  }
  return { throttle: v < limit ? 1 : 0, brake: v > limit + 1.5 ? 0.6 : 0, hand: 0, steer: clamp(Math.atan((2 * p.wheelbase * Math.sin(turn)) / Math.hypot(tx, tz)) / lock, -1, 1) };
}
