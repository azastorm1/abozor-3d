// Режим показа: камера сама обходит машины по номерам (как они стоят в зале), на каждой листает цвета,
// в конце возвращается ко входу и начинает заново. Для телевизора в салоне и презентации.
// Запуск: кнопка, клавиша T, минута без действий в зале, адрес с ?tour (сразу, без ожидания).
// Любое действие посетителя (касание, клик, клавиша, колесо) останавливает показ.
// Камерой управляет только main.js через api.openCar / api.goHome — сюда координаты не попадают.

const IDLE_MS = 60000; // сколько ждать бездействия до автозапуска; в тестах ?idle=секунды
const DWELL = 7.5; // секунд на машину
const COLOR_STEP = 2.4; // через сколько секунд менять цвет
const HOME_DWELL = 3.5; // секунд на общем виде у входа
// T переключает показ сама, N и O — вечер и звук: они показ не останавливают.
const KEEP = new Set(['KeyT', 'KeyN', 'KeyO']);
const MODS = new Set(['ShiftLeft', 'ShiftRight', 'ControlLeft', 'ControlRight', 'AltLeft', 'AltRight', 'MetaLeft', 'MetaRight', 'CapsLock']);

// api: { count, openCar(i, done), colorCount(i), colorIndex(i), setColor(i, j), goHome(done), closeCard(),
//        cancelFlight(), canAuto(), closeOverlays(), onChange(on) }
export function initTour(api) {
  const params = new URLSearchParams(location.search);
  const idleMs = (+params.get('idle') || 0) * 1000 || IDLE_MS;
  let active = false;
  let step = 0; // номер машины; count — общий вид
  let phase = 'idle'; // fly | dwell
  let t = 0;
  let shown = 0; // сколько цветов уже показано на этой машине
  let base = 0; // цвет машины до показа
  let lastInput = performance.now();
  let stoppedAt = -1e9;

  function toStep(n) {
    step = n;
    phase = 'fly';
    t = 0;
    shown = 0;
    if (step < api.count()) {
      base = api.colorIndex(step);
      api.openCar(step, () => { phase = 'dwell'; t = 0; });
    } else {
      api.goHome(() => { phase = 'dwell'; t = 0; });
    }
  }

  function restoreColor() {
    if (step < api.count() && shown) api.setColor(step, base);
  }

  function start() {
    if (active) return;
    active = true;
    api.closeOverlays();
    api.onChange(true);
    toStep(0);
  }

  function stop() {
    if (!active) return;
    restoreColor();
    active = false;
    phase = 'idle';
    stoppedAt = performance.now();
    lastInput = stoppedAt;
    api.cancelFlight();
    api.closeCard();
    api.onChange(false);
  }

  const mark = () => { lastInput = performance.now(); };
  // Нажатия по кнопке показа обрабатывает сама кнопка: иначе «стоп» сработает дважды.
  // Вечер и звук не мешают показу: их можно включить, пока камера ездит сама.
  const own = (e) => e.target.closest?.('#tool-tour, #tour-cap, #tool-time, #tool-sound');
  addEventListener('pointerdown', (e) => { mark(); if (active && !own(e)) stop(); }, true);
  addEventListener('keydown', (e) => { mark(); if (active && !MODS.has(e.code) && !KEEP.has(e.code)) stop(); }, true);
  addEventListener('wheel', () => { mark(); if (active) stop(); }, { capture: true, passive: true });
  addEventListener('pointermove', (e) => { if (e.pointerType === 'mouse') mark(); }, { capture: true, passive: true });

  return {
    start,
    stop,
    touch: mark, // отсчёт бездействия начинается заново (например, когда посетитель вошёл в зал)
    toggle: () => (active ? stop() : start()),
    get active() { return active; },
    // Посетитель только что остановил показ нажатием: это нажатие не должно открыть машину.
    justStopped: () => performance.now() - stoppedAt < 450,
    update(dt) {
      const now = performance.now();
      if (!active) {
        if (now - lastInput > idleMs && api.canAuto()) start();
        return;
      }
      if (phase !== 'dwell') return;
      t += dt;
      const onCar = step < api.count();
      if (onCar) {
        // Цвета: исходный, затем следующие два.
        const k = Math.min(2, Math.floor(t / COLOR_STEP));
        if (k !== shown && api.colorCount(step) > 1) {
          shown = k;
          api.setColor(step, (base + k) % api.colorCount(step));
        }
      }
      if (t >= (onCar ? DWELL : HOME_DWELL)) {
        restoreColor();
        toStep(onCar ? step + 1 : 0);
      }
    },
  };
}
