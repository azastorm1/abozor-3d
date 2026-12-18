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

// Расстановка и порядок — по фото салона. Номера 1–8, список и кнопка «Keyingisi» идут так же,
// как машины попадаются на фото: лаунж (RAM) → ряд у кабинетов (X7) → окна (BMW 5, Escalade) →
// VIP-дорожка (G63, Maybach, Rolls-Royce) → уголок классики (Corniche).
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 6, idle: 720, rev: 3300, tone: 0.45, rough: 0.3, loud: 0.85, turbo: 1 },
    pos: [14.6, -10.8], heading: -1.45,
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 6, idle: 700, rev: 3600, tone: 0.5, rough: 0.15, loud: 0.7, turbo: 1 },
    pos: [-16.4, -17.5], heading: 1.1,
    shape: { hoodY: 1.06, beltY: 1.17, deckY: 1.17 },
    colors: [
      C('#4d5157', 'Dravit kulrang', 'Дравит серый', { metal: true }),
      C('#0c0c0e', 'Qora safir', 'Чёрный сапфир'),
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 4, idle: 760, rev: 3900, tone: 0.55, rough: 0.2, loud: 0.65, turbo: 1 },
    pos: [9.4, -5.4], heading: 2.64,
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 8, idle: 600, rev: 3200, tone: 0.35, rough: 0.7, loud: 0.95, turbo: 0 },
    pos: [5.2, -5.9], heading: 3.39,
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 8, idle: 640, rev: 4300, tone: 0.5, rough: 0.8, loud: 1, turbo: 1 },
    pos: [-6.6, -20.4], heading: 0.38,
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
      },
    },
    id: 'maybach', brand: 'Mercedes-Maybach', model: 'S 680', type: 'sedan', style: 'maybach',
    L: 5.47, W: 1.92, H: 1.51, engine: '6.0 V12 biturbo', power: 612, seats: 4, body: SEDAN,
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 12, idle: 560, rev: 3600, tone: 0.3, rough: 0.05, loud: 0.5, turbo: 0 },
    pos: [0, -21.2], heading: 0, podium: true, twoTone: 0.6,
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 12, idle: 520, rev: 3300, tone: 0.25, rough: 0.05, loud: 0.45, turbo: 0 },
    pos: [12.4, -17.0], heading: -0.55,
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
    // Параметры синтезированного звука двигателя: цилиндры, обороты холостого и «отсечки», тембр, грубость, громкость, турбина
    sound: { cyl: 8, idle: 500, rev: 3000, tone: 0.3, rough: 0.55, loud: 0.7, turbo: 0 },
    body: { uz: 'Klassik kabriolet', ru: 'Классический кабриолет' },
    pos: [18.7, -22.2], heading: -0.95,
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

// Машины для «массовки»: в зале по фото стоит несколько машин одной модели, поэтому те же модели
// ставятся ещё раз (геометрия общая, лишней загрузки нет). Без карточки и без метки.
// Каждая такая машина стоит видеокарте около 1 мс на кадр — не добавляйте их десятками.
// color — номер цвета из colors этой модели; heavy — на телефоне не ставить (тяжёлая модель).
export const DECOR = [
  { model: 'g63', pos: [6.6, -20.4], heading: -0.38, color: 0 }, // второй G-класс справа от Maybach (фото 16–19)
  { model: 'x7', pos: [-16.4, -11.0], heading: 1.1, color: 1, heavy: true }, // чёрный X7 рядом с серым в ряду у кабинетов (фото 6, 9)
  { model: 'corniche', pos: [17.0, -26.0], heading: -1.5, color: 4 }, // чёрный Rolls-Royce за Corniche (фото 20–21)
];

export const I18N = {
  uz: {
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
    toEve: 'Kechqurun',
    toDay: 'Kunduz',
    soundOn: 'Ovozni yoqish',
    soundOff: 'Ovozni oʻchirish',
    engineStart: 'Dvigatel ovozi',
    engineStop: 'Dvigatelni oʻchirish',
    ar: 'AR: oʻz hovlingizda',
    arHint: 'Telefonni polga qarating va avtomobilni qoʻyish uchun ekranga bosing',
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
    models: '3D-modellar yuklanmoqda',
    creditsTitle: '3D-modellar mualliflari',
    aboutTitle: '3D-salon konsepti',
    aboutText:
      'Bu — Abozor Premium avtosaloni uchun 3D-sayt konsepti. Mijoz salonni telefon yoki kompyuterdan aylanib chiqadi, avtomobilni yaqindan koʻradi, rangini tanlaydi va menejerga yozadi. Avtomobillar roʻyxati va maʼlumotlar namunaviy: haqiqiy roʻyxat, narxlar va kontaktlar keyin qoʻshiladi.',
    close: 'Yopish',
    list: 'Salondagi avtomobillar',
    fullscreen: 'Toʻliq ekran',
  },
  ru: {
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
    toEve: 'Вечер',
    toDay: 'День',
    soundOn: 'Включить звук',
    soundOff: 'Выключить звук',
    engineStart: 'Звук двигателя',
    engineStop: 'Заглушить двигатель',
    ar: 'AR: у себя во дворе',
    arHint: 'Наведите телефон на пол и коснитесь экрана, чтобы поставить машину',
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
    models: 'Загружаются 3D-модели',
    creditsTitle: 'Авторы 3D-моделей',
    aboutTitle: 'Концепт 3D-салона',
    aboutText:
      'Это концепт 3D-сайта для автосалона Abozor Premium. Клиент гуляет по залу с телефона или компьютера, рассматривает машину вблизи, выбирает цвет и пишет менеджеру. Список машин и данные примерные: настоящий список, цены и контакты добавятся позже.',
    close: 'Закрыть',
    list: 'Автомобили в зале',
    fullscreen: 'Полный экран',
  },
};
