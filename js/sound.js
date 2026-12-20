// Звук сайта.
//   двигатель — настоящие записи (CC0, Freesound; авторы — в sounds/CREDITS.txt и в «О концепте»): по кнопке в карточке
//               играет запись запуска, холостого хода, газа и глушения; характер задаёт spec.sound = { fam, rate, gain, lp };
//   шаги      — записанные шаги по плитке (6 штук), пока синтез-«шаг» не заменит их, если файл не загрузился;
//   фон       — тихий гул зала и шум улицы, синтезируется (снаружи слышна улица, внутри — зал и приглушённая улица).
// По умолчанию звук выключен. Аудиоконтекст создаётся только после нажатия (так требует браузер), файлы грузятся только
// после включения звука, на скрытой вкладке звук ставится на паузу.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const rng = (seed) => {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
};

// ---------- Заготовки звуков ----------

// Шум для петли: белый или «коричневый» (низкочастотный гул). Концы сшиты, щелчка на стыке нет.
function noiseBuffer(ctx, seconds, brown) {
  const fade = Math.floor(ctx.sampleRate * 0.08);
  const n = Math.floor(ctx.sampleRate * seconds);
  const raw = new Float32Array(n + fade);
  const r = rng(brown ? 11 : 7);
  let last = 0;
  for (let i = 0; i < raw.length; i++) {
    const w = r() * 2 - 1;
    if (brown) { last = (last + 0.02 * w) / 1.02; raw[i] = last * 3.5; } else raw[i] = w;
  }
  const buf = ctx.createBuffer(1, n, ctx.sampleRate);
  const d = buf.getChannelData(0);
  for (let i = 0; i < n; i++) d[i] = raw[i];
  for (let i = 0; i < fade; i++) { const k = i / fade; d[i] = raw[i] * k + raw[n + i] * (1 - k); }
  return buf;
}

// Гулкость большого зала: затухающий шум, примерно 1,8 секунды.
function impulseResponse(ctx, seconds) {
  const n = Math.floor(ctx.sampleRate * seconds);
  const buf = ctx.createBuffer(2, n, ctx.sampleRate);
  const r = rng(3);
  for (let c = 0; c < 2; c++) {
    const d = buf.getChannelData(c);
    for (let i = 0; i < n; i++) d[i] = (r() * 2 - 1) * Math.pow(1 - i / n, 3.2) * Math.min(1, i / 500);
  }
  return buf;
}

// Шаг по бетону: короткий сухой щелчок каблука, глухой удар и немного гула. Три варианта.
function stepBuffers(ctx) {
  return [1, 2, 3].map((seed) => {
    const r = rng(seed * 101);
    const sr = ctx.sampleRate, n = Math.floor(sr * 0.24);
    const buf = ctx.createBuffer(1, n, sr);
    const d = buf.getChannelData(0);
    let lp = 0, hp = 0, prev = 0;
    const f = 85 + seed * 9;
    for (let i = 0; i < n; i++) {
      const t = i / sr;
      const w = r() * 2 - 1;
      lp += (w - lp) * 0.22;
      hp = 0.82 * (hp + w - prev); prev = w;
      const click = hp * Math.exp(-t / 0.006);
      const body = lp * Math.exp(-t / 0.05);
      const thud = Math.sin(2 * Math.PI * f * t) * Math.exp(-t / 0.045);
      d[i] = click * 0.35 + body * 0.55 + thud * 0.7;
    }
    return buf;
  });
}

// ---------- Записи ----------

const SOUND_BASE = new URL('../sounds/', import.meta.url);
const bytes = new Map(); // файл → Promise<ArrayBuffer>: каждый файл качаем один раз
function fetchBytes(rel) {
  if (!bytes.has(rel)) {
    bytes.set(rel, fetch(new URL(rel, SOUND_BASE)).then((r) => {
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return r.arrayBuffer();
    }).catch((e) => { bytes.delete(rel); throw e; }));
  }
  return bytes.get(rel);
}
const decodeCopy = (ctx, ab) => new Promise((ok, fail) => ctx.decodeAudioData(ab.slice(0), ok, fail));

// Записи моторов по семействам: v8c — классический V8 (запуск, холостой, газ, глушение), r4 — рядная «четвёрка»,
// vtwin — V-образный «двойка» мотоцикла, s63 — современный V8 (подгазовка), v12, i6 — рядная «шестёрка».
const ENGINE_FILES = { v8c: 'engines/v8c.mp3', r4: 'engines/r4.mp3', vtwin: 'engines/vtwin.mp3', s63: 'engines/s63.mp3', v12: 'engines/v12.mp3', i6: 'engines/i6.mp3' };
const STEP_FILE = { url: 'steps.mp3', count: 6, every: 0.5, len: 0.45 };
// Самый ровный кусок каждой записи (секунды) — из него собирается бесконечный звук мотора для тест-драйва.
const DRIVE_CUT = { v8c: [2.85, 4.45], r4: [5.4, 7], vtwin: [2.7, 3.85], s63: [0.95, 1.75], v12: [0.8, 1.6], i6: [0.75, 1.55] };

// ---------- Звук сайта ----------

const STRIDE = 1.5; // метров на один шаг: камера ходит быстрее человека (3,4 м/с), шаги реже, чем «по-настоящему»

export function createSound() {
  let ctx = null;
  let master, send;
  let enabled = false;
  let amb = null;
  let steps = null;
  let recordedSteps = false;
  let engine = null;
  let engineTimer = 0;
  let dist = 0;
  let tick = 0;
  let flip = 1;
  let lastStep = -1;
  let engineLoading = false;
  const decoded = new Map(); // семейство → Promise<AudioBuffer>
  const api = { onEngineEnd: null };

  function ensure() {
    if (ctx) return ctx;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC({ latencyHint: 'interactive' });
    master = ctx.createGain();
    master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.knee.value = 18;
    comp.ratio.value = 4;
    comp.attack.value = 0.004;
    comp.release.value = 0.2;
    master.connect(comp).connect(ctx.destination);
    const conv = ctx.createConvolver();
    conv.buffer = impulseResponse(ctx, 1.8);
    send = ctx.createGain();
    send.gain.value = 1;
    send.connect(conv).connect(master);
    steps = stepBuffers(ctx); // запасные синтетические шаги, пока не загрузились записанные
    amb = buildAmbient(ctx, master);
    loadSteps();
    document.addEventListener('visibilitychange', () => {
      if (!ctx) return;
      if (document.hidden) ctx.suspend();
      else if (enabled) ctx.resume();
    });
    return ctx;
  }

  // Гул зала и шум улицы. Положение камеры плавно переключает, что слышнее.
  function buildAmbient(c, dest) {
    const bus = c.createGain();
    bus.gain.value = 0.9;
    bus.connect(dest);
    const loopOf = (buf) => {
      const s = c.createBufferSource();
      s.buffer = buf;
      s.loop = true;
      s.start();
      return s;
    };
    const brown = noiseBuffer(c, 5, true), white = noiseBuffer(c, 4, false);
    const filt = (type, f, q = 0.7) => {
      const b = c.createBiquadFilter();
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      return b;
    };
    // Зал: низкий гул вентиляции, лёгкое шипение и гул питания светильников
    const hall = c.createGain();
    hall.gain.value = 1;
    hall.connect(bus);
    const hallRumble = c.createGain();
    hallRumble.gain.value = 0.05;
    loopOf(brown).connect(filt('lowpass', 420)).connect(hallRumble).connect(hall);
    const hallHiss = c.createGain();
    hallHiss.gain.value = 0.0035;
    loopOf(white).connect(filt('bandpass', 2900, 0.6)).connect(hallHiss).connect(hall);
    for (const [f, g] of [[50, 0.0022], [100, 0.0014]]) {
      const o = c.createOscillator();
      o.frequency.value = f;
      const og = c.createGain();
      og.gain.value = g;
      o.connect(og).connect(hall);
      o.start();
    }
    // Улица: ровный гул города и ветер; внутри за стеклом приглушены
    const street = c.createGain();
    street.gain.value = 0.2;
    const streetLp = filt('lowpass', 300, 0.5);
    streetLp.connect(street).connect(bus);
    const rumble = c.createGain();
    rumble.gain.value = 0.11;
    loopOf(brown).connect(rumble).connect(streetLp);
    const wind = c.createGain();
    wind.gain.value = 0.03;
    loopOf(white).connect(filt('bandpass', 700, 0.4)).connect(wind).connect(streetLp);
    const lfo = c.createOscillator();
    lfo.frequency.value = 0.11;
    const lfoG = c.createGain();
    lfoG.gain.value = 0.012;
    lfo.connect(lfoG).connect(wind.gain);
    lfo.start();
    return {
      // outside: 0 внутри, 1 на улице
      set(outside) {
        const t = c.currentTime;
        hall.gain.setTargetAtTime(1 - outside * 0.85, t, 0.35);
        street.gain.setTargetAtTime(0.2 + outside * 0.8, t, 0.35);
        streetLp.frequency.setTargetAtTime(300 + outside * 2200, t, 0.35);
      },
    };
  }

  function step() {
    const s = ctx.createBufferSource();
    let k = Math.floor(Math.random() * steps.length);
    if (k === lastStep) k = (k + 1) % steps.length;
    lastStep = k;
    s.buffer = steps[k];
    s.playbackRate.value = 0.95 + Math.random() * 0.1;
    const g = ctx.createGain();
    g.gain.value = recordedSteps ? 0.16 + Math.random() * 0.06 : 0.2 + Math.random() * 0.07;
    const p = ctx.createStereoPanner();
    p.pan.value = 0.12 * (flip = -flip);
    s.connect(g).connect(p);
    p.connect(master);
    const rv = ctx.createGain();
    rv.gain.value = 0.35;
    p.connect(rv).connect(send);
    s.start();
  }

  async function setEnabled(on) {
    enabled = on;
    if (on) {
      if (!ensure()) { enabled = false; return false; }
      try { await ctx.resume(); } catch {}
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0.9, ctx.currentTime, 0.2);
    } else if (ctx) {
      stopEngine();
      master.gain.cancelScheduledValues(ctx.currentTime);
      master.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
      setTimeout(() => { if (!enabled && ctx) ctx.suspend(); }, 600);
    }
    return enabled;
  }

  function stopEngine() {
    if (!engine) return;
    engine.stop();
    engine = null;
    clearTimeout(engineTimer);
    api.onEngineEnd?.();
  }

  // Записанные шаги: один файл, шесть шагов подряд; режем на отдельные буферы.
  async function loadSteps() {
    try {
      const buf = await decodeCopy(ctx, await fetchBytes(STEP_FILE.url));
      const list = [];
      for (let i = 0; i < STEP_FILE.count; i++) {
        const from = Math.floor(i * STEP_FILE.every * buf.sampleRate), n = Math.floor(STEP_FILE.len * buf.sampleRate);
        const b = ctx.createBuffer(1, n, buf.sampleRate);
        b.getChannelData(0).set(buf.getChannelData(0).subarray(from, from + n));
        list.push(b);
      }
      steps = list;
      recordedSteps = true;
    } catch (e) { console.warn('Записанные шаги не загрузились, остаются синтетические:', e); }
  }

  // Запись мотора нужного семейства: качаем один раз, раскодируем один раз.
  function loadEngine(fam) {
    const f = ENGINE_FILES[fam] ? fam : 'i6';
    if (!decoded.has(f)) decoded.set(f, fetchBytes(ENGINE_FILES[f]).then((ab) => decodeCopy(ctx, ab)).catch((e) => { decoded.delete(f); throw e; }));
    return decoded.get(f);
  }

  // Кнопка двигателя: запустить или заглушить. Возвращает true, если теперь двигатель работает.
  // snd: { fam, rate, gain, lp } — семейство записи, высота тона (1 = как в записи), громкость, срез верха (Гц, 0 — без среза).
  async function engineToggle(snd = {}) {
    if (engine) { stopEngine(); return false; }
    if (engineLoading) return false;
    if (!enabled && !(await setEnabled(true))) return false;
    engineLoading = true;
    let buf;
    try { buf = await loadEngine(snd.fam); } catch (e) { console.warn('Запись двигателя не загрузилась:', e); return false; } finally { engineLoading = false; }
    if (!enabled || engine) return false; // пока грузилось, звук выключили
    const rate = clamp(snd.rate ?? 1, 0.7, 1.25), gain = 0.85 * clamp(snd.gain ?? 1, 0, 1.3);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    let tail = src;
    if (snd.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = snd.lp;
      f.Q.value = 0.5;
      src.connect(f);
      tail = f;
    }
    const g = ctx.createGain();
    g.gain.value = gain;
    tail.connect(g);
    g.connect(master);
    const rv = ctx.createGain(); // у записи уже есть своя комната, добавляем лишь чуть гулкости зала
    rv.gain.value = 0.12;
    g.connect(rv);
    rv.connect(send);
    const t0 = ctx.currentTime + 0.03;
    src.start(t0);
    const e = {
      stop(now = ctx.currentTime) {
        g.gain.cancelScheduledValues(now);
        g.gain.setValueAtTime(g.gain.value, now);
        g.gain.linearRampToValueAtTime(0, now + 0.2);
        try { src.stop(now + 0.25); } catch {}
        setTimeout(() => { for (const n of [src, tail, g, rv]) try { n.disconnect(); } catch {} }, 500);
      },
    };
    engine = e;
    engineTimer = setTimeout(() => { if (engine === e) { engine = null; api.onEngineEnd?.(); } }, (buf.duration / rate + 0.1) * 1000);
    return true;
  }

  // Кусок записи → петля без щелчка: конец плавно переходит в начало, громкость у всех моторов выровнена.
  function makeLoop(buf, [a, b]) {
    const sr = buf.sampleRate, src = buf.getChannelData(0);
    const from = Math.floor(a * sr), to = Math.min(buf.length, Math.floor(b * sr));
    const fade = Math.floor(Math.min(0.14 * sr, (to - from) * 0.25));
    const n = to - from - fade;
    const out = ctx.createBuffer(1, n, sr);
    const d = out.getChannelData(0);
    let sum = 0;
    for (let i = 0; i < n; i++) {
      let v = src[from + i];
      if (i < fade) {
        const k = (i / fade) * Math.PI / 2;
        v = v * Math.sin(k) + src[from + n + i] * Math.cos(k);
      }
      d[i] = v;
      sum += v * v;
    }
    const gain = Math.min(8, 0.13 / (Math.sqrt(sum / n) || 1));
    for (let i = 0; i < n; i++) d[i] *= gain;
    return out;
  }

  // Звук поездки: мотор по оборотам, шум шин и ветра по скорости, стук об ограждение.
  // snd — spec.sound машины; null — электромобиль (тихий свист моторов). Возвращает { set, stop }.
  function driveStart(snd) {
    if (!ctx) return null;
    const fam = snd ? (ENGINE_FILES[snd.fam] ? snd.fam : 'i6') : null;
    const base = clamp(snd?.rate ?? 1, 0.7, 1.25), loud = clamp(snd?.gain ?? 1, 0.6, 1.1);
    const nodes = [], sources = [];
    const add = (node) => (nodes.push(node), node);
    const gainTo = (dest, value = 0) => {
      const g = add(ctx.createGain());
      g.gain.value = value;
      g.connect(dest);
      return g;
    };
    const filterTo = (dest, type, f, q = 0.7) => {
      const b = add(ctx.createBiquadFilter());
      b.type = type;
      b.frequency.value = f;
      b.Q.value = q;
      b.connect(dest);
      return b;
    };
    const loop = (buf, dest, offset = 0) => {
      const s = add(ctx.createBufferSource());
      s.buffer = buf;
      s.loop = true;
      s.connect(dest);
      s.start(0, offset);
      sources.push(s);
      return s;
    };
    const out = gainTo(master);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
    const eng = gainTo(out);
    const lp = filterTo(eng, 'lowpass', 2000, 0.5);
    const road = gainTo(out), wind = gainTo(out);
    loop(noiseBuffer(ctx, 3, true), filterTo(road, 'lowpass', 520));
    loop(noiseBuffer(ctx, 3, false), filterTo(wind, 'bandpass', 900, 0.5));

    let voices = [], whine = [], dead = false, last = -1, lastHit = -1;
    if (fam) {
      loadEngine(fam).then((buf) => {
        if (dead) return;
        const cut = makeLoop(buf, DRIVE_CUT[fam]);
        // второй голос на октаву ниже и со сдвигом по петле: плотнее и без заметного повтора
        voices = [[1, 1, 0], [0.5, 0.5, cut.duration / 2]].map(([mul, level, offset]) => {
          const src = loop(cut, gainTo(lp, level), offset);
          src.playbackRate.value = base * 0.8 * mul;
          return { src, mul };
        });
      }).catch((e) => console.warn('Запись двигателя не загрузилась:', e));
    } else {
      for (const [type, level] of [['sine', 1], ['triangle', 0.35]]) {
        const o = add(ctx.createOscillator());
        o.type = type;
        o.connect(gainTo(lp, level));
        o.start();
        sources.push(o);
        whine.push(o);
      }
      lp.frequency.value = 5000;
    }

    return {
      get ready() { return fam ? voices.length > 0 : true; },
      get fam() { return fam; },
      // rpm и load — 0…1, speed — доля от максимальной скорости, hit — удар об ограждение (м/с)
      set(rpm, load, speed, hit = 0) {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        if (hit > 2 && now - lastHit > 0.45) { // глухой удар: тот же «шаг», но ниже и громче
          lastHit = now;
          const s = ctx.createBufferSource();
          s.buffer = steps[0];
          s.playbackRate.value = 0.45;
          const g = ctx.createGain();
          g.gain.value = Math.min(0.9, hit / 14);
          s.connect(g).connect(master);
          s.start();
        }
        if (now - last < 0.04) return; // чаще и не слышно
        last = now;
        const to = (p, v, tc = 0.07) => p.setTargetAtTime(v, now, tc);
        if (fam) {
          const rate = base * (0.8 + 1.15 * rpm);
          voices.forEach((v) => to(v.src.playbackRate, rate * v.mul));
          to(eng.gain, (0.45 + 0.45 * load + 0.25 * rpm) * loud);
          to(lp.frequency, Math.min(snd.lp || 12000, 900 + 4000 * rpm + 4000 * load));
        } else {
          whine.forEach((o, i) => to(o.frequency, (170 + 1300 * speed) * (i ? 2.01 : 1)));
          to(eng.gain, 0.012 + 0.03 * load + 0.025 * Math.min(1, speed * 2));
        }
        to(road.gain, 0.22 * Math.min(1, speed * 2.2), 0.15);
        to(wind.gain, 0.16 * speed * speed, 0.2);
      },
      stop() {
        if (dead) return;
        dead = true;
        const now = ctx.currentTime;
        out.gain.cancelScheduledValues(now);
        out.gain.setTargetAtTime(0, now, 0.06);
        sources.forEach((s) => { try { s.stop(now + 0.4); } catch {} });
        setTimeout(() => nodes.forEach((n) => { try { n.disconnect(); } catch {} }), 700);
      },
    };
  }

  // Заранее качаем запись двигателя открытой машины (только если звук включён).
  function preload(fam) {
    if (enabled && ctx && fam) loadEngine(fam).catch(() => {});
  }

  // Каждый кадр. pos — положение камеры, speed — скорость (м/с), walking — идёт ли посетитель сам.
  function update(dt, { z, speed, walking }) {
    if (!enabled || !ctx || ctx.state !== 'running') return;
    tick += dt;
    if (tick > 0.12) {
      tick = 0;
      amb.set(clamp((z + 0.5) / 3, 0, 1));
    }
    if (walking && speed > 0.7) {
      dist += speed * dt;
      if (dist >= STRIDE) { dist -= STRIDE; step(); }
    } else dist = Math.min(dist, STRIDE * 0.6);
  }

  // Object.assign копирует значение геттера, а не сам геттер, поэтому свойства-«живые» объявляем отдельно.
  Object.defineProperties(api, {
    enabled: { get: () => enabled },
    engineOn: { get: () => !!engine },
  });
  return Object.assign(api, {
    setEnabled,
    toggle: () => setEnabled(!enabled),
    engineToggle,
    preload,
    stopEngine,
    driveStart,
    update,
  });
}
