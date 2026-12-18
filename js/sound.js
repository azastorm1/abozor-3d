// Звук без файлов: всё синтезируется в браузере (WebAudio), ничего не скачивается и нет вопросов с лицензиями.
//   фон      — тихий гул зала и шум улицы; снаружи слышна улица, внутри — зал и приглушённая улица;
//   шаги     — по полированному бетону, пока камера идёт;
//   двигатель — запуск, холостой ход, подгазовка и глушение по кнопке в карточке; характер задаёт spec.sound.
// По умолчанию звук выключен. Аудиоконтекст создаётся только после нажатия (так требует браузер),
// на скрытой вкладке звук ставится на паузу.
// Это синтез, а не записи: для настоящего звучания замените buildEngine записями моторов.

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

// Один цикл четырёхтактного двигателя (два оборота) при 600 об/мин: по импульсу на цилиндр.
// rough — неровность вспышек (у V8 «бурчание», у V12 почти ровно), tone — светлее и резче.
function cycleBuffer(ctx, { cyl, tone, rough }) {
  const sr = ctx.sampleRate, T = 120 / 600;
  const n = Math.round(sr * T);
  const buf = ctx.createBuffer(1, n, sr);
  const d = buf.getChannelData(0);
  const r = rng(cyl * 977 + Math.round(rough * 100));
  const f0 = 62 + tone * 85;
  const tau = 0.0125 - tone * 0.004;
  for (let c = 0; c < cyl; c++) {
    const t0 = (c / cyl) * T + (r() - 0.5) * rough * 0.45 * (T / cyl);
    const amp = 1 - rough * 0.55 * r();
    const start = Math.round(t0 * sr);
    for (let k = 0; k < sr * 0.06; k++) {
      const t = k / sr;
      const env = Math.exp(-t / tau) * (1 - Math.exp(-t / 0.0007));
      const s = Math.sin(2 * Math.PI * f0 * t) + 0.55 * Math.sin(2 * Math.PI * f0 * 2.03 * t + 0.8) + 0.3 * Math.sin(2 * Math.PI * f0 * 3.1 * t + 1.9) + (r() - 0.5) * 0.3 * tone;
      d[(start + k + n) % n] += amp * env * s;
    }
  }
  let peak = 0;
  for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(d[i]));
  for (let i = 0; i < n; i++) d[i] /= peak || 1;
  return buf;
}

// Мягкое ограничение, чтобы громкие пики двигателя не хрипели цифровым клиппингом.
function softClip(amount) {
  const n = 1024, curve = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const x = (i / (n - 1)) * 2 - 1;
    curve[i] = Math.tanh(x * (1 + amount * 2)) / Math.tanh(1 + amount * 2);
  }
  return curve;
}

// ---------- Двигатель ----------

// Собирает звук двигателя в контексте ctx и ставит его на ctx.currentTime (или t0). out — куда играть, send — вход гулкости.
// snd: { cyl, idle, rev, tone, rough, loud, turbo }. Возвращает { end, stop() }: end — когда сам закончится.
export function buildEngine(ctx, out, send, snd = {}, t0 = ctx.currentTime + 0.05) {
  const { cyl = 6, idle = 700, rev = 3500, tone = 0.5, rough = 0.3, loud = 0.8, turbo = 0 } = snd;
  const REF = 600;
  const tCatch = t0 + 0.95; // запуск: стартер прокручивает 0,95 с, потом схватывает
  const tRev = tCatch + 3.3;
  const tTop = tRev + 0.85;
  const tDrop = tTop + 0.3;
  const tStop = tDrop + 1.9;
  const tEnd = tStop + 0.55;
  const nodes = [];
  const keep = (n) => (nodes.push(n), n);

  const bus = keep(ctx.createGain());
  bus.gain.value = 1;
  bus.connect(out);
  if (send) {
    const rv = keep(ctx.createGain());
    rv.gain.value = 0.22;
    bus.connect(rv);
    rv.connect(send);
  }

  // Параметр меняется по тому же расписанию, что и обороты. f — как значение зависит от оборотов.
  // silentCrank — пока крутит стартер, мотор молчит.
  function schedule(param, f, silentCrank = false) {
    if (silentCrank) {
      param.setValueAtTime(0, t0);
      param.setValueAtTime(0, tCatch - 0.03);
      param.linearRampToValueAtTime(f(idle * 2.3), tCatch + 0.03);
    } else {
      param.setValueAtTime(f(idle * 0.25), t0);
      param.setValueAtTime(f(idle * 0.25), tCatch - 0.03);
      param.linearRampToValueAtTime(f(idle * 2.3), tCatch + 0.03);
    }
    param.setTargetAtTime(f(idle), tCatch + 0.06, 0.28);
    param.setValueAtTime(f(idle), tRev);
    param.linearRampToValueAtTime(f(rev), tTop);
    param.setValueAtTime(f(rev), tDrop);
    param.setTargetAtTime(f(idle), tDrop, 0.32);
    param.setValueAtTime(f(idle), tStop);
    param.linearRampToValueAtTime(silentCrank ? 0 : f(idle * 0.4), tEnd);
  }
  const load = (rpm) => clamp((rpm - idle) / (rev - idle), 0, 1.3);

  // Импульсы цилиндров
  const src = keep(ctx.createBufferSource());
  src.buffer = cycleBuffer(ctx, { cyl, tone, rough });
  src.loop = true;
  schedule(src.playbackRate, (rpm) => rpm / REF);
  const lp = keep(ctx.createBiquadFilter());
  lp.type = 'lowpass';
  lp.Q.value = 0.7;
  schedule(lp.frequency, (rpm) => 360 + rpm * (0.32 + tone * 0.5));
  const shaper = keep(ctx.createWaveShaper());
  shaper.curve = softClip(0.4 + tone);
  const gEng = keep(ctx.createGain());
  schedule(gEng.gain, (rpm) => 0.5 * loud * (0.5 + 0.5 * load(rpm)), true);
  src.connect(lp).connect(shaper).connect(gEng).connect(bus);
  src.start(t0);

  // Шум впуска и выхлопа
  const air = keep(ctx.createBufferSource());
  air.buffer = noiseBuffer(ctx, 2, false);
  air.loop = true;
  const bp = keep(ctx.createBiquadFilter());
  bp.type = 'bandpass';
  bp.Q.value = 0.9;
  schedule(bp.frequency, (rpm) => 240 + rpm * 0.42);
  const gAir = keep(ctx.createGain());
  schedule(gAir.gain, (rpm) => loud * (0.03 + 0.07 * load(rpm)), true);
  air.connect(bp).connect(gAir).connect(bus);
  air.start(t0);

  // Стартер: пилообразный звук с ритмом компрессии цилиндров
  const st = keep(ctx.createOscillator());
  st.type = 'sawtooth';
  st.frequency.setValueAtTime(46, t0);
  st.frequency.linearRampToValueAtTime(92, tCatch - 0.05);
  const stLp = keep(ctx.createBiquadFilter());
  stLp.type = 'lowpass';
  stLp.frequency.value = 720;
  const gSt = keep(ctx.createGain());
  gSt.gain.setValueAtTime(0, t0);
  gSt.gain.linearRampToValueAtTime(0.14 * (0.6 + loud * 0.4), t0 + 0.1);
  gSt.gain.setValueAtTime(0.14 * (0.6 + loud * 0.4), tCatch - 0.05);
  gSt.gain.linearRampToValueAtTime(0, tCatch + 0.08);
  const lfo = keep(ctx.createOscillator());
  lfo.type = 'square';
  lfo.frequency.value = 6 + cyl * 0.2;
  const lfoG = keep(ctx.createGain());
  lfoG.gain.value = 0.07;
  lfo.connect(lfoG).connect(gSt.gain);
  st.connect(stLp).connect(gSt).connect(bus);
  st.start(t0);
  lfo.start(t0);
  st.stop(tCatch + 0.1);
  lfo.stop(tCatch + 0.1);

  // Свист турбины на подгазовке и «пшик» сброса, когда газ отпустили
  if (turbo) {
    const ts = keep(ctx.createOscillator());
    ts.type = 'sine';
    schedule(ts.frequency, (rpm) => 2200 + rpm * 1.1);
    const gTs = keep(ctx.createGain());
    schedule(gTs.gain, (rpm) => 0.012 * turbo * load(rpm), true);
    ts.connect(gTs).connect(bus);
    ts.start(t0);
    const bo = keep(ctx.createBufferSource());
    bo.buffer = noiseBuffer(ctx, 1, false);
    bo.loop = true;
    const hp = keep(ctx.createBiquadFilter());
    hp.type = 'highpass';
    hp.frequency.value = 2800;
    const gBo = keep(ctx.createGain());
    gBo.gain.setValueAtTime(0, t0);
    gBo.gain.setValueAtTime(0, tDrop);
    gBo.gain.linearRampToValueAtTime(0.05 * turbo, tDrop + 0.012);
    gBo.gain.setTargetAtTime(0, tDrop + 0.03, 0.1);
    bo.connect(hp).connect(gBo).connect(bus);
    bo.start(t0);
  }

  for (const n of nodes) if (n.stop && n !== st && n !== lfo) n.stop(tEnd + 0.25);

  return {
    end: tEnd,
    // Заглушить раньше срока: короткий спад и остановка источников.
    stop(now = ctx.currentTime) {
      bus.gain.cancelScheduledValues(now);
      bus.gain.setValueAtTime(bus.gain.value, now);
      bus.gain.linearRampToValueAtTime(0, now + 0.25);
      for (const n of nodes) if (n.stop) { try { n.stop(now + 0.3); } catch {} }
      setTimeout(() => nodes.forEach((n) => { try { n.disconnect(); } catch {} }), 500);
    },
  };
}

// ---------- Звук сайта ----------

const STRIDE = 1.5; // метров на один шаг: камера ходит быстрее человека (3,4 м/с), шаги реже, чем «по-настоящему»

export function createSound() {
  let ctx = null;
  let master, send;
  let enabled = false;
  let amb = null;
  let steps = null;
  let engine = null;
  let engineTimer = 0;
  let dist = 0;
  let tick = 0;
  let passIn = 6;
  let flip = 1;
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
    steps = stepBuffers(ctx);
    amb = buildAmbient(ctx, master);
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
      // Проезжающая машина: полоса шума, которая проходит слева направо (или наоборот)
      pass() {
        const t = c.currentTime, dur = 3.2 + Math.random() * 1.5;
        const s = c.createBufferSource();
        s.buffer = white;
        s.loop = true;
        const bp = filt('bandpass', 300, 1.1);
        bp.frequency.setValueAtTime(260, t);
        bp.frequency.linearRampToValueAtTime(900, t + dur * 0.5);
        bp.frequency.linearRampToValueAtTime(240, t + dur);
        const g = c.createGain();
        g.gain.setValueAtTime(0, t);
        g.gain.linearRampToValueAtTime(0.1, t + dur * 0.5);
        g.gain.linearRampToValueAtTime(0, t + dur);
        const pan = c.createStereoPanner();
        const dir = Math.random() < 0.5 ? -1 : 1;
        pan.pan.setValueAtTime(-0.8 * dir, t);
        pan.pan.linearRampToValueAtTime(0.8 * dir, t + dur);
        s.connect(bp).connect(g).connect(pan).connect(streetLp);
        s.start(t);
        s.stop(t + dur + 0.1);
      },
    };
  }

  function step() {
    const s = ctx.createBufferSource();
    s.buffer = steps[Math.floor(Math.random() * steps.length)];
    s.playbackRate.value = 0.92 + Math.random() * 0.16;
    const g = ctx.createGain();
    g.gain.value = 0.2 + Math.random() * 0.07;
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

  // Кнопка двигателя: запустить или заглушить. Возвращает true, если теперь двигатель работает.
  async function engineToggle(snd) {
    if (engine) { stopEngine(); return false; }
    if (!enabled && !(await setEnabled(true))) return false;
    const e = buildEngine(ctx, master, send, snd);
    engine = e;
    engineTimer = setTimeout(() => { if (engine === e) { engine = null; api.onEngineEnd?.(); } }, (e.end - ctx.currentTime + 0.3) * 1000);
    return true;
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
    passIn -= dt;
    if (passIn <= 0) { amb.pass(); passIn = 7 + Math.random() * 10; }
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
    stopEngine,
    update,
  });
}
