// Данные концепта. Машины, характеристики и контакты — примерные:
// перед запуском заменить на реальный список и контакты салона.

export const CONTACT = {
  telegram: '', // например 'https://t.me/username'
  phone: '', // например '+998 90 123 45 67'
  instagram: '', // например 'https://instagram.com/username'
};

const C = (hex, uz, ru, extra = {}) => ({ hex, name: { uz, ru }, ...extra });

const SUV = { uz: 'SUV', ru: 'Внедорожник' };
const SEDAN = { uz: 'Sedan', ru: 'Седан' };

// Расстановка — по видео, снятому в салоне: восемь главных машин с цветами и паспортом. Номера 1–8, список и кнопка «Keyingisi»
// идут от роллетных ворот: RAM → X7 → BMW 5 → Escalade (окна) → VIP-дорожка (G63, Maybach, Rolls-Royce Ghost) → уголок классики (Corniche).
// heading: куда смотрит нос машины, радианы; 0 = на вход (+z), π/2 = к +x (вправо), π = вглубь зала.
export const CARS = [
  {
    glb: {
      paint: ['Billet_Silver'],
      mats: {
        ChromeTrims: { color: '#d9dbde', metalness: 1, roughness: 0.12 },
        'Rims[12]': { color: '#3b3d41', metalness: 0.9, roughness: 0.3 },
        DRLs: { color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 1.2 },
        Tires: { color: '#161616', metalness: 0, roughness: 0.9 },
        'BlackTrims|BlackChrome|Black1|lambert1|DarkSilverSkid': { color: '#141416', metalness: 0.4, roughness: 0.45 },
      },
    },
    id: 'ram', brand: 'RAM', model: '1500 Limited', type: 'pickup', style: 'ram',
    L: 5.92, W: 2.08, H: 1.97, engine: '3.0 R6 Hurricane', power: 420, seats: 5, body: { uz: 'Pikap', ru: 'Пикап' },
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'i6', rate: 0.88, gain: 1 },
    pos: [36.4, -21.0], heading: -0.1,
    colors: [
      C('#eeeeea', 'Oq', 'Белый'),
      C('#0c0c0e', 'Qora', 'Чёрный'),
      C('#5a5e63', 'Kulrang', 'Серый', { metal: true }),
      C('#1c2a44', 'Koʻk', 'Синий'),
      C('#7d1018', 'Qizil', 'Красный'),
      C('#4a4f3f', 'Zaytun rang', 'Оливковый', { matte: true }),
    ],
  },
  {
    glb: { paint: ['inmx7m60i_body$'] },
    id: 'x7', brand: 'BMW', model: 'X7 xDrive40i', type: 'suv', style: 'bmw-x7',
    L: 5.18, W: 2.0, H: 1.83, engine: '3.0 R6 turbo', power: 381, seats: 7, body: SUV,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'i6', rate: 0.95, gain: 0.85 },
    pos: [9.5, -21.0], heading: 0,
    shape: { hoodY: 1.06, beltY: 1.17, deckY: 1.17 },
    colors: [
      C('#0c0c0e', 'Qora safir', 'Чёрный сапфир'),
      C('#4d5157', 'Dravit kulrang', 'Дравит серый', { metal: true }),
      C('#ecebe7', 'Oq', 'Белый'),
      C('#1e3a5f', 'Tanzanit koʻk', 'Танзанит синий'),
      C('#a6a9ad', 'Kumush', 'Серебристый', { metal: true }),
      C('#6b1d24', 'Aventurin qizil', 'Авентурин красный'),
    ],
  },
  {
    glb: { paint: ['^Meshesuntitledmesh48561Mtl$'] },
    id: 'bmw5', brand: 'BMW', model: '520i', type: 'sedan', style: 'bmw',
    L: 5.06, W: 1.9, H: 1.52, engine: '2.0 R4 turbo', power: 208, seats: 5, body: SEDAN,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'r4', rate: 1, gain: 0.8 },
    pos: [30.4, -20.6], heading: 0.1,
    shape: { fo: 0.88, ro: 1.05, cowl: 1.66, aTop: 2.32, cTop: 1.22, cabRear: 0.74, hoodY: 0.8, noseY: 0.54 },
    colors: [
      C('#eeeeea', 'Alpin oq', 'Альпийский белый'),
      C('#0c0c0e', 'Qora safir', 'Чёрный сапфир'),
      C('#3d4c5e', 'Kulrang-koʻk', 'Серо-синий', { metal: true }),
      C('#a6a9ad', 'Kumush', 'Серебристый', { metal: true }),
      C('#7a1420', 'Qizil', 'Красный'),
      C('#2f3e35', 'Yashil', 'Зелёный'),
    ],
  },
  {
    glb: { paint: ['EPaint_Body'], lens: ['Clear', 'Red_Tint', 'Amber'] },
    id: 'escalade', brand: 'Cadillac', model: 'Escalade', type: 'suv', style: 'cadillac',
    L: 5.38, W: 2.06, H: 1.93, engine: '6.2 V8', power: 420, seats: 7, body: SUV,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'v8c', rate: 0.92, gain: 1 },
    pos: [-5.4, -5.4], heading: -3.25,
    colors: [
      C('#0c0c0e', 'Qora', 'Чёрный'),
      C('#e8e7e3', 'Oq', 'Белый'),
      C('#5d6167', 'Kulrang metallik', 'Серый металлик', { metal: true }),
      C('#1d2638', 'Toʻq koʻk', 'Тёмно-синий'),
      C('#3b1015', 'Toʻq qizil', 'Тёмно-красный'),
      C('#a7a9ac', 'Kumush', 'Серебристый', { metal: true }),
    ],
  },
  {
    glb: { paint: ['^bodypaint$'] },
    id: 'g63', brand: 'Mercedes-AMG', model: 'G 63', type: 'g', style: 'g',
    L: 4.87, W: 1.98, H: 1.97, engine: '4.0 V8 biturbo', power: 585, seats: 5, body: SUV,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 's63', rate: 0.9, gain: 1 },
    pos: [-3, -24.0], heading: -0.35,
    colors: [
      C('#0d0d0f', 'Qora', 'Чёрный'),
      C('#3e4246', 'Matoviy kulrang', 'Матовый серый', { matte: true }),
      C('#e9e8e4', 'Oq', 'Белый'),
      C('#4a5240', 'Zaytun rang', 'Оливковый', { matte: true }),
      C('#b9a888', 'Qum rang', 'Песочный'),
      C('#8e1620', 'Qizil', 'Красный'),
    ],
  },
  {
    glb: {
      paint: ['^vc_ffffff$'],
      mats: {
        vc_bcbcbc: { color: '#dadcdf', metalness: 1, roughness: 0.14 },
        vc_808080: { color: '#c3c6ca', metalness: 1, roughness: 0.2 },
        vc_000000: { color: '#060607', metalness: 0.3, roughness: 0.2 },
        vc_880015: { color: '#a0060f', metalness: 0, roughness: 0.16, emissive: '#2c0003' }, // фонари: в файле модели этот красный — малиновый
      },
    },
    id: 'maybach', brand: 'Mercedes-Maybach', model: 'S 680', type: 'sedan', style: 'maybach',
    L: 5.47, W: 1.92, H: 1.51, engine: '6.0 V12 biturbo', power: 612, seats: 4, body: SEDAN,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'v12', rate: 0.85, gain: 0.75, lp: 3500 },
    pos: [-8.3, -21.2], heading: 0, podium: true,
    // Граница двухцветной окраски идёт по изгибу плеча: от фар по дверям и выше — к накладке над задними фонарями.
    // Каждая линия — [высота у середины машины, прибавка на метр к носу]; верхний цвет — там, где выше обеих.
    twoTone: [[0.885, -0.012], [0.815, -0.061]],
    shape: { fo: 1.0, ro: 1.15, cowl: 1.85, aTop: 2.62, cTop: 1.55, cabRear: 0.95, hoodY: 0.84, noseY: 0.6 },
    colors: [
      C('#0b0b0d', 'Qora obsidian', 'Чёрный обсидиан'),
      C('#0b0b0d', 'Obsidian / kumush', 'Обсидиан / серебро', { lower: '#a9acb1' }),
      C('#4b0f1c', 'Rubellit / qora', 'Рубеллит / чёрный', { lower: '#0b0b0d' }),
      C('#e4e3df', 'Oq / kumush', 'Белый / серебро', { lower: '#8d9096' }),
      C('#1c2940', 'Koʻk / kumush', 'Синий / серебро', { lower: '#a9acb1' }),
      C('#7b7f86', 'Selenit kulrang', 'Селенит серый'),
    ],
  },
  {
    glb: { paint: ['^rrghost_paint$', '^rrghost_paint_b$'] },
    id: 'ghost', brand: 'Rolls-Royce', model: 'Ghost', type: 'sedan', style: 'rr',
    L: 5.55, W: 1.98, H: 1.57, engine: '6.75 V12 biturbo', power: 571, seats: 5, body: SEDAN,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'v12', rate: 0.8, gain: 0.7, lp: 3000 },
    pos: [-14.4, -16.6], heading: 0.4,
    shape: { fo: 0.95, ro: 1.2, cowl: 2.05, aTop: 2.8, cTop: 1.55, cabRear: 1.0, hoodY: 0.95, noseY: 0.68, beltY: 1.0, deckY: 1.03 },
    colors: [
      C('#0a0a0b', 'Diamond Black', 'Diamond Black'),
      C('#eeeeea', 'Arctic White', 'Arctic White'),
      C('#14213a', 'Midnight Sapphire', 'Midnight Sapphire'),
      C('#a3a7ac', 'Jubilee Silver', 'Jubilee Silver', { metal: true }),
      C('#4a1020', 'Burgundy', 'Бургунди'),
      C('#22332b', 'Toʻq yashil', 'Тёмно-зелёный'),
    ],
  },
  {
    glb: { paint: ['^body$'] },
    id: 'corniche', brand: 'Rolls-Royce', model: 'Corniche', type: 'classic', style: 'rr-classic',
    L: 5.19, W: 1.83, H: 1.52, engine: '6.75 V8', power: null, seats: 4,
    // Звук двигателя: fam — семейство записи (v8c, r4, vtwin, s63, v12, i6), rate — высота тона, gain — громкость, lp — срез верха, Гц
    sound: { fam: 'v8c', rate: 0.85, gain: 0.75, lp: 5000 },
    body: { uz: 'Klassik kabriolet', ru: 'Классический кабриолет' },
    pos: [-18.7, -22.2], heading: 0.95,
    colors: [
      C('#141c33', 'Toʻq koʻk', 'Тёмно-синий'),
      C('#1f3a2e', 'Yashil', 'Зелёный'),
      C('#e9e1cf', 'Krem rang', 'Кремовый'),
      C('#4a1020', 'Burgundy', 'Бургунди'),
      C('#0b0b0c', 'Qora', 'Чёрный'),
      C('#a3a7ac', 'Kumush', 'Серебристый', { metal: true }),
    ],
  },
];

// Остальные машины из зала (стоят так же, как на фото). Данные карточек — примерные: марка и модель определены
// по фото, характеристики взяты из каталога производителя для похожей версии. Модель 3D — из models/, размеры — по каталогу.
// Цвет по умолчанию у каждой машины свой (номер в DECOR), палитра — DC (у классики и мотоцикла своя).
const DC = [
  C('#0c0c0e', 'Qora', 'Чёрный'),
  C('#ecebe7', 'Oq', 'Белый'),
  C('#5d6167', 'Kulrang metallik', 'Серый металлик', { metal: true }),
  C('#a6a9ad', 'Kumush', 'Серебристый', { metal: true }),
  C('#3f4440', 'Matoviy kulrang', 'Матовый серо-зелёный', { matte: true }),
  C('#1f3a2e', 'Yashil', 'Зелёный'),
  C('#2c2e31', 'Matoviy grafit', 'Матовый графит', { matte: true }),
];
const DC_CLASSIC = [
  C('#17483d', 'Yashil', 'Зелёный'),
  C('#ecebe7', 'Oq', 'Белый'),
  C('#b85a1c', 'Apelsin rang', 'Оранжевый'),
  C('#27406b', 'Koʻk', 'Синий'),
  C('#0c0c0e', 'Qora', 'Чёрный'),
  C('#a6a9ad', 'Kumush', 'Серебристый', { metal: true }),
];
const WAGON = { uz: 'Universal', ru: 'Универсал' };
const GRAN = { uz: 'Gran kupe', ru: 'Гран-купе' };
const COUPE = { uz: 'Klassik kupe', ru: 'Классическое купе' };
const MOTO = { uz: 'Mototsikl', ru: 'Мотоцикл' };
// X(id, марка, модель, тип, L, W, H, краска, настройки модели, карточка { body, engine, power, seats, sound, colors })
// engine — строка или { uz, ru }. Нет sound — нет и кнопки «Звук двигателя» (электромобиль). sound: { fam, rate, gain, lp } —
// запись мотора похожего типа из sounds/engines (не настоящий мотор именно этой машины), подстроенная по высоте и громкости.
const X = (id, brand, model, type, L, W, H, paint, extra, card) => ({
  id, brand, model, type, style: 'generic', L, W, H, glb: { paint, ...extra },
  colors: DC, ...card,
});
export const EXTRA = [
  X('sclass', 'Mercedes-Benz', 'S 500 4MATIC', 'sedan', 5.18, 1.95, 1.51, ['bodychromeremappaint'], { flip: true },
    { body: SEDAN, engine: '3.0 R6 turbo', power: 435, seats: 5, sound: { fam: 'i6', rate: 1.02, gain: 0.7, lp: 5000 } }),
  X('lexus', 'Lexus', 'ES 300h', 'sedan', 4.98, 1.87, 1.45, ['^Meshpart1Mtl$'], { soft: 0.16 },
    { body: SEDAN, engine: { uz: '2.5 gibrid', ru: '2.5 гибрид' }, power: 215, seats: 5, sound: { fam: 'r4', rate: 0.92, gain: 0.5, lp: 5000 } }),
  X('camry', 'Toyota', 'Camry', 'sedan', 4.88, 1.84, 1.45, ['^Paint_Color$'], { soft: 0.16 },
    { body: SEDAN, engine: '2.5 R4', power: 200, seats: 5, sound: { fam: 'r4', rate: 0.96, gain: 0.7 } }),
  X('m8', 'BMW', 'M8 Gran Coupé', 'sedan', 5.01, 1.93, 1.39, ['^material$'], { soft: 0.06 },
    { body: GRAN, engine: '4.4 V8 biturbo', power: 625, seats: 4, sound: { fam: 's63', rate: 1.08, gain: 1 } }),
  X('bz4x', 'Toyota', 'bZ4X', 'suv', 4.69, 1.86, 1.65, ['^CarPaint$'], { soft: 0.16 },
    { body: SUV, engine: { uz: 'Elektr, 2 ta motor', ru: 'Электро, 2 мотора' }, power: 217, seats: 5 }),
  X('x5', 'BMW', 'X5 xDrive40i', 'suv', 4.92, 2.0, 1.74, ['^CarPaint$'], { soft: 0.08 },
    { body: SUV, engine: '3.0 R6 turbo', power: 381, seats: 5, sound: { fam: 'i6', rate: 1, gain: 0.85 } }),
  X('x6', 'BMW', 'X6 xDrive40i', 'suv', 4.94, 2.0, 1.7, ['^Carro_Pintura$'], { soft: 0.12 },
    { body: { uz: 'Kupe-krossover', ru: 'Купе-кроссовер' }, engine: '3.0 R6 turbo', power: 381, seats: 5, sound: { fam: 'i6', rate: 1, gain: 0.85 } }),
  X('defender', 'Land Rover', 'Defender 110', 'g', 5.02, 1.99, 1.97, ['black_matt$', 'body_2$'],
    { mats: { '2020red$': { color: '#2b2d30', metalness: 0.85, roughness: 0.3 }, 'rims_bump$': { color: '#2b2d30', metalness: 0.85, roughness: 0.3 } } },
    { body: SUV, engine: '3.0 R6 turbo', power: 400, seats: 5, sound: { fam: 'i6', rate: 0.9, gain: 1 } }),
  X('gle', 'Mercedes-Benz', 'GLE 450', 'suv', 5.0, 2.0, 1.78, ['^Polar_White$'], { soft: 0.08 },
    { body: SUV, engine: '3.0 R6 turbo', power: 367, seats: 5, sound: { fam: 'i6', rate: 0.96, gain: 0.85 } }),
  X('mgls', 'Mercedes-Maybach', 'GLS 600', 'suv', 5.21, 2.03, 1.84, ['gls_paint\\.021'], { soft: 0.08 },
    { body: SUV, engine: '4.0 V8 biturbo', power: 557, seats: 4, sound: { fam: 's63', rate: 0.88, gain: 0.9 } }),
  X('estate', 'Mercedes-Benz', 'C-Class Estate', 'sedan', 4.75, 1.82, 1.46, ['Selenite_Gray_Metallic'], { soft: 0.06 },
    { body: WAGON, engine: '2.0 R4 turbo', power: 258, seats: 5, sound: { fam: 'r4', rate: 1.08, gain: 0.75 } }),
  X('e9', 'BMW', '3.0 CS', 'classic', 4.66, 1.68, 1.37, ['CarPaint_CSL_Base'], {},
    { body: COUPE, engine: '3.0 R6', power: 180, seats: 4, colors: DC_CLASSIC, sound: { fam: 'i6', rate: 1.12, gain: 0.8, lp: 6000 } }),
  X('moto', 'Harley-Davidson', 'Breakout', 'classic', 2.35, 0.9, 1.1, [], { flip: true },
    { body: MOTO, engine: '1.9 V-twin', power: 94, seats: 2, colors: [C('#0c0c0e', 'Qora', 'Чёрный')], sound: { fam: 'vtwin', rate: 1, gain: 1 } }),
];
export const BASES = [...CARS, ...EXTRA];

// Накрытая машина «скоро в салоне»: у роллетных ворот, между белым RAM и белой BMW 5 (как на видео).
export const TEASER = { pos: [33.4, -20.9], heading: 0.05 };

// Остальные машины зала: ещё по машине, как стоят на видео и фото (model — id из CARS или EXTRA). У каждой есть метка,
// карточка и столкновение; пока грузится модель — простая машина из кода. Они идут в списке и по кнопке «Дальше» после
// восьми главных, в порядке обхода зала от VIP: классика и VIP → окна у ёлки → ряд за ним → следующий ряд → ряд у окон
// и остров → ряд перед кабинетами Sales Manager.
// color — номер цвета в палитре модели; L/W/H — переопределить размеры; card — переопределить данные карточки
// (марка, модель, кузов, двигатель, мощность, места, звук), если на видео другая машина, чем модель 3D; heavy — на телефоне не ставить.
// Положения — от руки по видео и сглажены tools/layout-optimize.mjs (без пересечений).
export const DECOR = [
  // уголок классики и VIP (западный торец задней стены, слева от входа)
  { model: 'corniche', pos: [-18.44, -26.15], heading: 1.48, color: 4 }, // чёрный Rolls-Royce за Corniche
  { model: 'moto', pos: [-22.16, -25.73], heading: -0.19, color: 0 },
  { model: 'e9', pos: [-21.49, -18.29], heading: -0.18, color: 0 },
  { model: 'mgls', pos: [-21.38, -12.16], heading: -0.09, color: 0 },
  { model: 'g63', pos: [-13.79, -23.32], heading: 0.23, color: 0 }, // второй G-класс на красной дорожке
  { model: 'maybach', pos: [-8.96, -15.51], heading: -1.45, color: 0, twoTone: true }, // чёрный Maybach у края дорожки
  // западные окна
  { model: 'gle', pos: [-14.83, -5.54], heading: -3.31, color: 0 },
  { model: 'x5', pos: [-8.52, -5.57], heading: -3.28, color: 1 },
  // ряд вдоль прохода от VIP к входу и дальше направо, носом к VIP
  { model: 'x6', pos: [-15.23, -11.43], heading: -1.5, color: 0 },
  { model: 'gle', pos: [-4.34, -11.74], heading: -1.51, color: 0 },
  { model: 'g63', pos: [4.29, -11.17], heading: -1.57, color: 0 },
  { model: 'defender', pos: [7.36, -13.74], heading: -1.55, color: 6 },
  { model: 'gle', pos: [21.15, -11.26], heading: -1.51, color: 0 },
  { model: 'x6', pos: [27.31, -11.57], heading: -1.49, color: 3 },
  // чёрные седаны за ними
  { model: 'x5', pos: [-3.15, -16.56], heading: -1.43, color: 0 },
  { model: 'estate', pos: [4.16, -16.17], heading: -1.49, color: 0 },
  { model: 'sclass', pos: [12.86, -15.9], heading: -1.46, color: 0 },
  { model: 'sclass', pos: [15.47, -13.57], heading: -1.48, color: 0 },
  { model: 'sclass', pos: [20.98, -15.84], heading: -1.51, color: 0 },
  { model: 'x5', pos: [27.04, -15.68], heading: -1.5, color: 0 },
  // восточные окна, справа от входа: стойка менеджера и ёлка, потом bZ4X, чёрный седан, матовый M8, тёмно-зелёная BMW
  // (на видео — старая «семёрка») и белый седан; дальше — лаунж-остров
  { model: 'bz4x', pos: [12.37, -5.51], heading: -3.33, color: 1 },
  { model: 'lexus', pos: [15.81, -5.66], heading: -3.26, color: 0 },
  { model: 'm8', pos: [19.33, -5.34], heading: -3.21, color: 4 },
  { model: 'bmw5', pos: [22.85, -5.64], heading: -3.22, color: 5 },
  // белая Corolla: в 3D — кузов Camry покороче
  { model: 'camry', pos: [26.15, -5.3], heading: -3.23, color: 1, L: 4.63, W: 1.78, H: 1.43,
    card: { model: 'Corolla', engine: '1.6 R4', power: 122, sound: { fam: 'r4', rate: 1, gain: 0.65 } } },
  // ряд перед кабинетами Sales Manager, носом в зал
  { model: 'x5', pos: [3.75, -20.99], heading: 0.03, color: 2 },
  { model: 'x6', pos: [15.57, -20.78], heading: 0.02, color: 3 },
  { model: 'x5', pos: [20.89, -20.92], heading: -0.04, color: 0 },
  { model: 'x7', pos: [26.82, -20.9], heading: 0, color: 4 },
];

// Записи для звука (всё — CC0, Freesound): название, автор, номер записи. Показываются в «О концепте».
export const SOUND_CREDITS = [
  { id: 873856, title: '1978 Cadillac Eldorado Biarritz – Engine Start, Exhaust Idle, Revving and Shutdown', author: 'inspire153' },
  { id: 555319, title: 'VEHCar_Hyundai IX53 Start Stop Engine Run', author: 'ladako' },
  { id: 869327, title: 'Harley Davidson RoadKing MCJ aftermarket pipes', author: 'valeriocn' },
  { id: 505321, title: 'S63 AMG V8 Engine Revs', author: 'marcelweiss' },
  { id: 484191, title: 'V12 Engine - Short Rev', author: 'Janosch-JR' },
  { id: 466715, title: 'Inline Six', author: 'dudebrobrodude' },
  { id: 112075, title: 'Lambo idle and rev', author: 'cheesepuff' },
  { id: 200973, title: 'Car Engine Start, Idle, and Revving', author: 'NHumphrey' },
  { id: 256904, title: 'Walking on Tile with Shoes', author: 'PandaKub' },
].map((c) => ({ ...c, url: `https://freesound.org/s/${c.id}/`, license: 'CC0' }));

export const I18N = {
  uz: {
    drive: 'Test-drayv',
    driveExit: 'Chiqish',
    driveCam: 'Kamera',
    driveStrobe: 'Chaqmoq chiroq',
    view_near: 'Kamera: orqadan',
    view_cabin: 'Kamera: salondan',
    view_hood: 'Kamera: kapotdan',
    view_far: 'Kamera: uzoqdan',
    driveReset: 'Yoʻlga qaytish',
    driveRing: 'Halqa',
    driveYard: 'Salon atrofida',
    drivePlace: 'Boshqa yoʻl',
    gas: 'Gaz',
    brake: 'Tormoz',
    kmh: 'km/soat',
    lap: 'Aylana',
    best: 'Eng yaxshi',
    driveHint: 'W / ↑ — gaz · S / ↓ — tormoz va orqaga · A D / ← → — rul · Boʻsh joy — qoʻl tormozi · C — kamera · Sichqoncha — atrofga qarash · B — chaqmoq chiroqlar · P — ob-havo · R — yoʻlga · Esc — chiqish',
    driveHintTouch: 'Chapda rul, oʻngda pedallar. Telefonni yonga burish qulayroq',
    driveNote: 'Virtual sayr: mashinaning boshqarilishi shartli',
    driveLoading: 'Trassa tayyorlanmoqda…',
    look: '4K: yaqindan koʻrish',
    lookLoading: 'Avtomobil 4K da tayyorlanmoqda…',
    lookFail: '4K koʻrinish ochilmadi',
    lookHint: 'Sichqoncha bilan aylantiring · gʻildirakcha: yaqin yoki uzoq',
    lookViews: { body: 'Kuzov', front: 'Old tomoni', head: 'Fara', wheel: 'Gʻildirak', rear: 'Orqa tomoni', dash: 'Panel', seats: 'Oʻrindiqlar' },
    driveFail: 'Test-drayv ochilmadi',
    loading: 'Yuklanmoqda…',
    tagline: 'Avtosalonni onlayn aylanib chiqing',
    enter: 'Salonga kirish',
    concept: '3D konsept',
    about: 'Konsept haqida',
    manager: 'Menejer',
    cars: 'Avtomobillar',
    hintDesktop: 'W A S D — yurish · Sichqonchani torting — qarash · 1–8 — avtomobil · E — koʻrish · M — xarita · T — namoyish · F — toʻliq ekran',
    map: 'Zal xaritasi',
    noSpot: 'Bu yerga borib boʻlmaydi',
    tour: 'Namoyish rejimi',
    tourCap: 'Namoyish rejimi · chiqish uchun bosing',
    weather: 'Ob-havo',
    w_clear: 'Ochiq',
    w_cloudy: 'Bulutli',
    w_rain: 'Yomgʻir',
    w_storm: 'Momaqaldiroq',
    w_snow: 'Qor',
    w_fog: 'Tuman',
    toEve: 'Kechqurun',
    toDay: 'Kunduz',
    soundOn: 'Ovozni yoqish',
    soundOff: 'Ovozni oʻchirish',
    engineStart: 'Dvigatel ovozi',
    engineStop: 'Dvigatelni oʻchirish',
    ar: 'AR: oʻz hovlingizda',
    arHint: 'Telefonni polga qarating va avtomobilni qoʻyish uchun ekranga bosing. Oʻlchamini ikki barmoq bilan yoki − va + tugmalari bilan oʻzgartiring',
    arHintCam: 'Kamera rejimi: avtomobilni barmoq bilan suring, ikki barmoq bilan oʻlchamini oʻzgartiring va buring',
    arSafari: 'AR uchun saytni Safari brauzerida oching',
    arAgain: 'Qayta qoʻyish',
    arExit: 'Chiqish',
    arFail: 'AR ishga tushmadi',
    arPrep: 'Model tayyorlanmoqda…',
    arOpen: 'ARʼda ochish',
    hintTouch: 'Joystik — yurish · Ekranni suring — qarash · Avtomobilga bosing',
    press: 'bosing yoki E',
    tap: 'bosing',
    back: 'Salonga qaytish',
    next: 'Keyingisi',
    cta: 'Menejerga yozish',
    price: 'Narxi: soʻrov boʻyicha',
    body: 'Kuzov',
    length: 'Uzunligi',
    height: 'Balandligi',
    engine: 'Dvigatel',
    power: 'Quvvati',
    seats: 'Oʻrindiqlar',
    hp: 'o.k.',
    m: 'm',
    color: 'Rang',
    contactTitle: 'Menejer bilan bogʻlanish',
    contactText: 'Avtomobil, narx, rassrochka va trade-in boʻyicha savollarga menejer javob beradi.',
    contactMissing: 'Konsept: haqiqiy kontaktlar keyin qoʻshiladi.',
    telegram: 'Telegramda yozish',
    call: 'Qoʻngʻiroq qilish',
    instagram: 'Instagram',
    deskLabel: 'Sales Manager',
    teaser: 'Yangi avtomobil — tez orada',
    street: 'Ko‘cha',
    streetHint: 'Chapga, fasad bo‘ylab — Toyota Service va Toyota Salon tor ko‘chasi',
    models: '3D-modellar yuklanmoqda',
    creditsTitle: '3D-modellar mualliflari',
    soundCreditsTitle: 'Ovoz yozuvlari (Freesound)',
    soundNote: 'Dvigatel ovozi — oʻxshash turdagi motorning haqiqiy yozuvi, aynan shu avtomobilniki emas.',
    aboutTitle: '3D-salon konsepti',
    aboutText:
      'Bu — Abozor Premium avtosaloni uchun 3D-sayt konsepti. Mijoz salonni telefon yoki kompyuterdan aylanib chiqadi, avtomobilni yaqindan koʻradi, rangini tanlaydi va menejerga yozadi. Avtomobillar roʻyxati va maʼlumotlar namunaviy: haqiqiy roʻyxat, narxlar va kontaktlar keyin qoʻshiladi.',
    close: 'Yopish',
    list: 'Salondagi avtomobillar',
    alsoInHall: 'Salondagi boshqa avtomobillar',
    fullscreen: 'Toʻliq ekran',
  },
  ru: {
    drive: 'Тест-драйв',
    driveExit: 'Выйти',
    driveCam: 'Камера',
    driveStrobe: 'Мигалки',
    view_near: 'Камера: сзади',
    view_cabin: 'Камера: из салона',
    view_hood: 'Камера: с капота',
    view_far: 'Камера: издалека',
    driveReset: 'На дорогу',
    driveRing: 'Кольцо',
    driveYard: 'Вокруг салона',
    drivePlace: 'Другая трасса',
    gas: 'Газ',
    brake: 'Тормоз',
    kmh: 'км/ч',
    lap: 'Круг',
    best: 'Лучший',
    driveHint: 'W / ↑ — газ · S / ↓ — тормоз и назад · A D / ← → — руль · Пробел — ручник · C — камера · Мышь — осмотр 360° · B — мигалки · P — погода · R — на дорогу · Esc — выйти',
    driveHintTouch: 'Слева руль, справа педали. Держать телефон боком удобнее',
    driveNote: 'Виртуальная поездка: поведение машины условное',
    driveLoading: 'Готовлю трассу…',
    look: '4K: рассмотреть вплотную',
    lookLoading: 'Готовлю машину в 4K…',
    lookFail: 'Не получилось открыть машину в 4K',
    lookHint: 'Крутите мышью · колесо: ближе и дальше',
    lookViews: { body: 'Кузов', front: 'Перед', head: 'Фара', wheel: 'Колесо', rear: 'Сзади', dash: 'Панель', seats: 'Сиденья' },
    driveFail: 'Не получилось открыть тест-драйв',
    loading: 'Загрузка…',
    tagline: 'Прогуляйтесь по автосалону онлайн',
    enter: 'Войти в салон',
    concept: '3D-концепт',
    about: 'О концепте',
    manager: 'Менеджер',
    cars: 'Автомобили',
    hintDesktop: 'W A S D — ходить · Тяните мышью — осмотр · 1–8 — авто · E — открыть · M — схема · T — показ · F — полный экран',
    map: 'Схема зала',
    noSpot: 'Сюда не пройти',
    tour: 'Режим показа',
    tourCap: 'Режим показа · нажмите, чтобы выйти',
    weather: 'Погода',
    w_clear: 'Ясно',
    w_cloudy: 'Пасмурно',
    w_rain: 'Дождь',
    w_storm: 'Гроза',
    w_snow: 'Снег',
    w_fog: 'Туман',
    toEve: 'Вечер',
    toDay: 'День',
    soundOn: 'Включить звук',
    soundOff: 'Выключить звук',
    engineStart: 'Звук двигателя',
    engineStop: 'Заглушить двигатель',
    ar: 'AR: у себя во дворе',
    arHint: 'Наведите телефон на пол и коснитесь экрана, чтобы поставить машину. Размер — двумя пальцами или кнопками − и +',
    arHintCam: 'Режим камеры: двигайте машину пальцем, двумя пальцами меняйте размер и поворачивайте',
    arSafari: 'Для AR откройте сайт в Safari',
    arAgain: 'Переставить',
    arExit: 'Выйти',
    arFail: 'Не удалось запустить AR',
    arPrep: 'Готовлю модель…',
    arOpen: 'Открыть в AR',
    hintTouch: 'Джойстик — ходить · Свайп — осмотр · Нажмите на авто',
    press: 'нажмите или E',
    tap: 'нажмите',
    back: 'Вернуться в зал',
    next: 'Следующий',
    cta: 'Написать менеджеру',
    price: 'Цена: по запросу',
    body: 'Кузов',
    length: 'Длина',
    height: 'Высота',
    engine: 'Двигатель',
    power: 'Мощность',
    seats: 'Мест',
    hp: 'л.с.',
    m: 'м',
    color: 'Цвет',
    contactTitle: 'Связаться с менеджером',
    contactText: 'Менеджер ответит на вопросы о наличии, цене, рассрочке и трейд-ин.',
    contactMissing: 'Концепт: реальные контакты будут добавлены позже.',
    telegram: 'Написать в Telegram',
    call: 'Позвонить',
    instagram: 'Instagram',
    deskLabel: 'Sales Manager',
    teaser: 'Новый автомобиль — скоро',
    street: 'Улица',
    streetHint: 'Налево вдоль фасада — переулок с Toyota Service и Toyota Salon',
    models: 'Загружаются 3D-модели',
    creditsTitle: 'Авторы 3D-моделей',
    soundCreditsTitle: 'Записи звука (Freesound)',
    soundNote: 'Звук двигателя — настоящая запись мотора похожего типа, а не именно этой машины.',
    aboutTitle: 'Концепт 3D-салона',
    aboutText:
      'Это концепт 3D-сайта для автосалона Abozor Premium. Клиент гуляет по залу с телефона или компьютера, рассматривает машину вблизи, выбирает цвет и пишет менеджеру. Список машин и данные примерные: настоящий список, цены и контакты добавятся позже.',
    close: 'Закрыть',
    list: 'Автомобили в зале',
    alsoInHall: 'Ещё в зале',
    fullscreen: 'Полный экран',
  },
};
