// Планировка зала — только данные, без зависимостей: их читает сайт (showroom.js строит по ним стены и мебель,
// схема, показ и перелёты берут зоны) и tools/layout-check.mjs, tools/layout-optimize.mjs.
// Взято с видео прохода по настоящему залу: окна вдоль длинной стены; вдоль задней стены с запада на восток —
// уголок классики с панно, VIP-ниша (белая стена с логотипом, красная дорожка), кабинеты Sales Manager (стекло),
// роллетные ворота у восточного торца; у окон — справа от входа стойка менеджера и ёлка, дальше ряд седанов и лаунж-остров
// (клумба, белая скамья, жёлтый ковёр). Смотрим от входа в зал: слева классика и VIP, справа длинный ряд кабинетов и ворота
// (зеркально тому, как было в первой расстановке: так совпадает с видео, где при ходьбе вдоль окон панно слева от VIP).

// Зал: x от западной стены к восточной, z от задней стены (минус) к окнам (0). Справа от входа зал длиннее, чем слева
// (так в настоящем салоне: от двери вправо он тянется дальше).
export const HALL = { minX: -24, maxX: 40, minZ: -28, maxZ: 0, H: 6 };
// Колонны вдоль окон.
export const COLUMNS = [-16, -8, 8, 16, 24, 32];

// VIP-ниша: центр по x, ширина, подиум главной машины.
export const VIP = { x: -8.3, w: 14.6, podium: { x: -8.3, z: -21.2, r: 3.0 } };
// Кабинеты Sales Manager вдоль задней стены: [x0, x1], глубина — OFFICE_DEPTH от стены.
export const OFFICE_ROOMS = [[1.0, 6.4], [6.8, 12.2], [12.6, 18.0], [18.4, 23.8], [24.2, 29.6]];
export const OFFICE_DEPTH = 4.0;
// Роллетные ворота в задней стене, у восточного торца.
export const SHUTTER = { x0: 33.6, x1: 37.8, h: 3.7 };
// Лаунж-остров у окон: центр клумбы-скамьи и ковра.
export const ISLAND = { x: 33.8, z: -9.0 };
// Стойка менеджера и ёлка у западных окон.
export const DESK = { x: 5.0, z: -6.4 };
export const TREE = { x: 8.6, z: -3.3 };

// Главный вход: раздвижная дверь в витраже. Через неё выходят на улицу пешком, без затемнения.
// half — половина проёма; inside и outside — где встать по обе стороны, [x, z].
export const MAIN_DOOR = { x: 0, z: 0, half: 1.9, h: 3.2, inside: [0, -2.6], outside: [0, 3.4] };

// Улица. Из главной двери налево (это +x) вдоль фасада, за углом Abozor — переулок: слева его восточная стена
// с воротами и дверью, прямо Toyota Service, справа Toyota Salon. Всё стоит на своём месте рядом с залом.
// x0 — наружная грань восточной стены Abozor; gapX — западная стена Toyota Salon (между ними проезд с улицы);
// z0 и z1 — стороны переулка (Toyota Service и Toyota Salon); x1 — его дальний конец.
export const ALLEY = { x0: HALL.maxX + 0.4, gapX: HALL.maxX + 7.4, x1: HALL.maxX + 36.4, z0: -16.9, z1: -7.9 };
// Проезжая часть перед салоном: z кромок. parking — край тротуара у салона, verge — газон между парковкой и дорогой.
export const ROAD = { parking: 9, verge: [16.8, 18], z0: 18, z1: 32, farWalk: 37 };

// Где можно ходить: прямоугольники [x0, z0, x1, z1] без запаса на плечи (его добавляет main.js).
// Соседние прямоугольники перекрываются — через перекрытие и проходят. Проём главной двери есть в обоих списках.
const DOORWAY = [-MAIN_DOOR.half + 0.05, -1.6, MAIN_DOOR.half - 0.05, 2.6];
export const WALK = {
  hall: [[HALL.minX, HALL.minZ, HALL.maxX, HALL.maxZ - 0.15], DOORWAY],
  street: [
    DOORWAY,
    [-33, 0.1, 80, ROAD.farWalk], // тротуар, парковка, дорога и дальний тротуар
    [ALLEY.x0, ALLEY.z1 - 1.5, ALLEY.gapX, 1.6], // проезд в переулок
    [ALLEY.x0, ALLEY.z0, ALLEY.x1, ALLEY.z1], // сам переулок
  ],
};

// Помещения Toyota стоят отдельно, далеко от зала; переход в них — через короткое затемнение.
// Границы — где можно ходить; far — дальняя граница отрисовки камеры в этом месте.
export const ROOMS = {
  street: { minX: ALLEY.x0, maxX: ALLEY.x1, minZ: ALLEY.z0, maxZ: ALLEY.z1, H: 6.5, far: 1200 },
  service: { minX: 600, maxX: 622, minZ: -18, maxZ: 0, H: 5, far: 60 },
  salon: { minX: 700, maxX: 720, minZ: -14, maxZ: 0, H: 5, far: 60 },
};

// Все ворота и двери. space — где стоит, pair — с какой соединена (обе должны ссылаться друг на друга).
// wall: 'x' — стена поперёк оси x (проём тянется по z), 'z' — стена вдоль x (проём по x). at — координата стены,
// from…to — проём, into — в какую сторону от стены помещение (+1 или -1), h — высота, sign — название.
// noSign — таблички над проёмом нет (на улице крупные вывески уже на самих зданиях); noSpot — без своей метки.
export const DOORS = [
  { id: 'hall-gate', space: 'hall', pair: 'street-gate', kind: 'gate', wall: 'x', at: HALL.maxX, into: -1, from: -15.2, to: -10.6, h: 3.6, sign: 'Toyota Service' },
  { id: 'hall-door', space: 'hall', pair: 'street-door', kind: 'door', wall: 'x', at: HALL.maxX, into: -1, from: -5.4, to: -3.2, h: 2.7, sign: 'Toyota Salon' },
  { id: 'street-gate', space: 'street', pair: 'hall-gate', kind: 'gate', wall: 'x', at: ALLEY.x0, into: 1, from: -15.2, to: -10.6, h: 3.6, sign: 'Abozor Premium', noSign: true },
  { id: 'street-door', space: 'street', pair: 'hall-door', kind: 'door', wall: 'x', at: ALLEY.x0, into: 1, from: -5.4, to: -3.2, h: 2.7, sign: 'Abozor Premium', noSign: true, noSpot: true },
  { id: 'street-service', space: 'street', pair: 'service-exit', kind: 'gate', wall: 'z', at: ALLEY.z0, into: 1, from: ALLEY.x0 + 11, to: ALLEY.x0 + 15.4, h: 3.6, sign: 'Toyota Service', noSign: true },
  { id: 'street-salon', space: 'street', pair: 'salon-exit', kind: 'door', wall: 'z', at: ALLEY.z1, into: -1, from: ALLEY.x0 + 12.1, to: ALLEY.x0 + 14.3, h: 2.7, sign: 'Toyota Salon', noSign: true },
  { id: 'service-exit', space: 'service', pair: 'street-service', kind: 'gate', wall: 'x', at: 600, into: 1, from: -11.3, to: -6.7, h: 3.6, sign: 'Chiqish · Выход' },
  { id: 'salon-exit', space: 'salon', pair: 'street-salon', kind: 'door', wall: 'x', at: 700, into: 1, from: -8.1, to: -5.9, h: 2.7, sign: 'Chiqish · Выход' },
];

// Всё, что стоит на полу и перегораживает путь: для проверок расстановки (прямоугольники по осям).
// [имя, x, z, hx, hz]. «вход» и «проход» — запретные зоны для машин, а не предметы.
export const FURNITURE = [
  ['кабинеты', (OFFICE_ROOMS[0][0] + OFFICE_ROOMS[2][1]) / 2, -28 + OFFICE_DEPTH / 2, (OFFICE_ROOMS[2][1] - OFFICE_ROOMS[0][0]) / 2, OFFICE_DEPTH / 2],
  ['ворота', (SHUTTER.x0 + SHUTTER.x1) / 2, -27.6, (SHUTTER.x1 - SHUTTER.x0) / 2, 0.4],
  ['остров', ISLAND.x, ISLAND.z, 3.1, 2.3],
  ['стойка менеджера', DESK.x, DESK.z, 0.9, 0.55],
  ['ёлка', TREE.x, TREE.z, 0.9, 0.9],
  ...COLUMNS.map((x) => [`колонна ${x}`, x, -0.7, 0.3, 0.3]),
  ['вход', 0, -1.5, 1.9, 1.5],
  ['проход от входа', 0, -8.4, 1.0, 6.9],
  ...DOORS.filter((d) => d.space === 'hall').map((d) => [`проход: ${d.sign}`, HALL.maxX - 1.6, (d.from + d.to) / 2, 1.6, (d.to - d.from) / 2]),
];

// Зоны зала. Их читают схема зала (рамки, подписи, быстрый переход) и режим показа.
//   rect — [x0, z0, x1, z1] в метрах;  at — [x, z], где встанет камера;  look — [x, y, z], куда она смотрит;
//   label — [x, z], где на схеме подпись. Точки at проверяет tools/layout-check.mjs: они не должны попадать в машины и мебель.
export const ZONES = [
  { id: 'entry', name: { uz: 'Kirish', ru: 'Вход' }, rect: [-3.5, -6, 3.5, 0], at: [0, -2.6], look: [-6, 1.45, -20], label: [4.6, -3.2] },
  { id: 'vip', name: { uz: 'VIP', ru: 'VIP' }, rect: [VIP.x - VIP.w / 2, -27.7, VIP.x + VIP.w / 2, -15.1], at: [-8.3, -9.2], look: [-8.3, 1.0, -21.2], label: [VIP.x, -26.4] },
  { id: 'classic', name: { uz: 'Klassika', ru: 'Классика' }, rect: [-24, -28, -16, -16.4], at: [-18.7, -12.6], look: [-20.5, 1.0, -22.5], label: [-20, -17.7] },
  { id: 'lounge', name: { uz: 'Lounge', ru: 'Лаунж' }, rect: [29.4, -12.0, 38.2, -6.4], at: [27.4, -9.2], look: [33.8, 0.9, -9.0], label: [33.8, -12.8] },
  { id: 'offices', name: { uz: 'Sales Manager', ru: 'Sales Manager' }, rect: [1.0, -28, 29.6, -24], at: [9.4, -17.5], look: [9.4, 1.3, -26], label: [15.3, -25.6] },
];

// Точки центрального прохода между рядами (проверяются в tools/layout-check.mjs: они свободны).
export const HUBS = [[0, -6], [0, -9.2], [9.5, -9.2], [4.5, -9.2], [16, -9.2], [22.5, -9.2], [-8, -9.2], [-14.5, -9.2]];
