// Пульт в поездке: две сирены (как приборы на фото клиента) и места мигалок. Открывается кнопкой «Пульт» или клавишей K.
// Клавиши: 1 — вой, 2 — ёлп, 3 — два тона (повторно — выключить), H — гудок, G — ручной вой, пока держите.
import { ZONES } from './drive-strobe.js';

const KEY = 'abozor-kit';
const load = () => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } };
const MODES = ['wail', 'yelp', 'hilo'];

// o: { ui — слой поездки, t — строки, siren() → прибор звука (обещание; включает звук, если он был выключен), strobes() → мигалки машины, flash(on) — включить мигалки, lit() — горят ли }
export function createKit({ ui, t, siren, strobes, flash, lit }) {
  const saved = load(), state = { unit: saved.unit === 'smerch' ? 'smerch' : 'hazard', volume: saved.volume ?? 0.7, zones: Array.isArray(saved.zones) ? saved.zones.filter((z) => ZONES.includes(z)) : ['grille', 'intake', 'corners'], shift: saved.shift || {}, mode: null, tab: 'siren' };
  const save = () => { try { localStorage.setItem(KEY, JSON.stringify({ unit: state.unit, volume: state.volume, zones: state.zones, shift: state.shift })); } catch {} };
  const box = document.createElement('div');
  box.className = 'kit';
  box.hidden = true;
  ui.append(box);
  let car = '', dev = null, moto = false;

  const knob = (m, angle) => `<button type="button" class="hz-mode" data-mode="${m || 'off'}" style="--a:${angle}deg" aria-pressed="false"><span>${m ? t('sr_' + m) : 'STANDBY'}</span></button>`;
  function render() {
    box.innerHTML = `
      <div class="kit-tabs" role="tablist">
        <button type="button" role="tab" data-tab="siren">${t('kitSiren')}</button><button type="button" role="tab" data-tab="strobe">${t('driveStrobe')}</button>
        <button type="button" class="kit-close" data-kit="close" aria-label="${t('close')}">×</button>
      </div>
      <div class="kit-page" data-page="siren">
        <div class="kit-units"><button type="button" data-unit="hazard">Hazard 7007</button><button type="button" data-unit="smerch">Элина «Смерч»</button></div>
        <div class="hz" data-dev="hazard">
          <div class="hz-face"><i class="hz-led"></i><b>7007</b><small>PREMIER HAZARD</small>
            <div class="hz-dial"><i class="hz-knob"></i>${knob('', -62)}${knob('wail', -21)}${knob('yelp', 21)}${knob('hilo', 62)}</div>
            <div class="hz-keys"><button type="button" data-hold="man">MAN</button><button type="button" data-hold="horn">HORN</button></div>
          </div>
        </div>
        <div class="sm" data-dev="smerch">
          <div class="sm-mic"><button type="button" class="sm-side" data-hold="man" aria-label="${t('sr_man')}"><span>${t('sr_man')}</span></button>
            <div class="sm-face"><i class="sm-grill"></i><div class="sm-keys">
              <button type="button" data-mode="wail" aria-pressed="false"><span>${t('sr_wail')}</span></button><button type="button" data-mode="yelp" aria-pressed="false"><span>${t('sr_yelp')}</span></button>
              <button type="button" data-mode="hilo" aria-pressed="false"><span>${t('sr_hilo')}</span></button><button type="button" data-hold="horn"><span>${t('sr_quack')}</span></button>
            </div><small>ЭЛИНА</small></div>
          </div>
        </div>
        <label class="kit-vol"><span>${t('kitVolume')}</span><input type="range" min="0" max="100" step="5" value="${Math.round(state.volume * 100)}"></label>
        <p class="kit-note">${t('kitSirenNote')}</p>
      </div>
      <div class="kit-page" data-page="strobe">
        <button type="button" class="kit-power" data-kit="flash" aria-pressed="false"><i></i><span>${t('kitFlash')}</span></button>
        <div class="kit-zones">${ZONES.map((z) => `<button type="button" data-zone="${z}" aria-pressed="false"><i></i><span>${t('z_' + z)}</span></button>`).join('')}</div>
        <div class="kit-steps">${[['y', '↓', '↑'], ['z', '→←', '←→']].map(([k, a, b]) => `<div><span>${t('kit_' + k)}</span><button type="button" data-move="${k}:-1">${a}</button><button type="button" data-move="${k}:1">${b}</button></div>`).join('')}</div>
        <p class="kit-note">${t('kitZonesNote')}</p>
      </div>`;
    paint();
  }
  const $$ = (s) => [...box.querySelectorAll(s)];
  function paint() {
    box.dataset.tab = state.tab;
    box.dataset.unit = state.unit;
    for (const b of $$('[data-tab]')) if (b !== box) b.setAttribute('aria-selected', String(b.dataset.tab === state.tab));
    for (const b of $$('[data-unit]')) b.setAttribute('aria-pressed', String(b.dataset.unit === state.unit));
    for (const b of $$('[data-mode]')) b.setAttribute('aria-pressed', String(b.dataset.mode === (state.mode || 'off')));
    for (const b of $$('[data-zone]')) { b.setAttribute('aria-pressed', String(state.zones.includes(b.dataset.zone))); b.disabled = moto; }
    for (const b of $$('[data-move]')) b.disabled = moto;
    box.querySelector('[data-kit="flash"]')?.setAttribute('aria-pressed', String(lit()));
    box.style.setProperty('--turn', `${{ wail: -21, yelp: 21, hilo: 62 }[state.mode] ?? -62}deg`);
    ui.querySelector('[data-drive="kit"]').classList.toggle('on', !!state.mode);
  }

  let queue = Promise.resolve();
  const withSiren = (fn) => (queue = queue.then(async () => { dev = await siren(); if (!dev) return; if (dev.unit !== state.unit) dev.use(state.unit); dev.volume = state.volume; fn(dev); }).catch((e) => console.warn('siren:', e)));
  function mode(m) {
    state.mode = m && m !== 'off' && m !== state.mode ? m : null;
    const want = state.mode;
    withSiren((d) => d.play(want));
    paint();
  }
  const holds = new Set();
  function hold(name, on) {
    if (on === holds.has(name)) return;
    if (on) holds.add(name); else holds.delete(name);
    withSiren((d) => d[name](on));
    for (const b of $$(`[data-hold="${name}"]`)) b.classList.toggle('on', on);
  }
  const release = () => [...holds].forEach((n) => hold(n, false));

  box.addEventListener('pointerdown', (e) => {
    const b = e.target.closest('[data-hold]');
    if (!b) return;
    e.preventDefault();
    try { b.setPointerCapture(e.pointerId); } catch {}
    hold(b.dataset.hold, true);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture']) box.addEventListener(type, (e) => { const b = e.target.closest?.('[data-hold]'); if (b) hold(b.dataset.hold, false); });
  box.addEventListener('contextmenu', (e) => e.preventDefault());
  const shiftOf = () => state.shift[car] || { y: 0, z: 0 };
  box.addEventListener('click', (e) => {
    const b = e.target.closest('button');
    if (!b) return;
    b.blur();
    const d = b.dataset;
    if (d.tab) state.tab = d.tab;
    else if (d.kit === 'close') { toggle(false); return; }
    else if (d.kit === 'flash') flash(!lit());
    else if (d.unit) { release(); state.unit = d.unit; if (state.mode) { state.mode = null; } withSiren(() => {}); dev?.off(); }
    else if (d.mode) { mode(d.mode); return; }
    else if (d.zone) {
      state.zones = state.zones.includes(d.zone) ? state.zones.filter((z) => z !== d.zone) : [...state.zones, d.zone];
      strobes()?.place(state.zones, shiftOf());
      if (state.zones.length && !lit()) flash(true); // сразу видно, куда встали
    } else if (d.move) {
      const [k, s] = d.move.split(':'), now = shiftOf(), lim = k === 'y' ? 0.18 : 0.3;
      state.shift[car] = { ...now, [k]: Math.max(-lim, Math.min(lim, +(now[k] + s * 0.03).toFixed(2))) };
      strobes()?.place(state.zones, state.shift[car]);
      if (!lit()) flash(true);
    }
    save();
    paint();
  });
  box.addEventListener('input', (e) => { state.volume = e.target.value / 100; if (dev) dev.volume = state.volume; save(); });

  function toggle(on = box.hidden) {
    if (on && !box.childElementCount) render();
    box.hidden = !on;
    ui.classList.toggle('kit-open', on);
    ui.querySelector('[data-drive="kit"]').setAttribute('aria-expanded', String(on));
    if (on) paint();
  }
  return {
    get zones() { return state.zones; }, get open() { return !box.hidden; }, get mode() { return state.mode; }, box, toggle, paint,
    shift: (id) => state.shift[id] || { y: 0, z: 0 },
    // Новая машина: id — чей сдвиг ламп брать
    use(id, isMoto) { car = id; moto = isMoto; if (box.childElementCount) render(); },
    // Клавиша; true — это была наша
    key(code, down, repeat) {
      const hot = { KeyG: 'man', KeyH: 'horn' }[code];
      if (hot) { if (!repeat) hold(hot, down); return true; }
      if (!down || repeat) return false;
      if (code === 'KeyK') { toggle(); return true; }
      const m = { Digit1: 'wail', Digit2: 'yelp', Digit3: 'hilo' }[code];
      if (m) { mode(m); return true; }
      return false;
    },
    inside(v) { if (dev) dev.inside = v; },
    release,
    stop() { release(); queue = queue.then(() => dev?.off()); state.mode = null; toggle(false); },
    lang() { if (box.childElementCount) render(); },
  };
}
