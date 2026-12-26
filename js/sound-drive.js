// Звук тест-драйва. Мотор — настоящие записи (CC0): голову по записям разгонов ведёт js/engine-worklet.js, тон идёт без ступенек.
// Где AudioWorklet недоступен, работает запасной путь — петли на разных оборотах, сменяющие друг друга.
// Турбина, выстрелы при сбросе газа, гул и визг шин, занос, ветер — отдельными слоями; в салоне всё глуше.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// петля → [частота вспышек, Гц; длина круга, с]
const LOOPS = {
  hy1: [37.6, 2.33932], hy2: [46.1, 2.43093], hy3: [63.4, 2.46243], ca1: [36, 2.44542], ca2: [51.4, 2.33653], i61: [141.6, 2.37342],
  la1: [81.8, 2.34628], la2: [114.4, 2.3598], la3: [188.5, 2.38755], v1: [154.9, 2.32361], v2: [240.9, 2.39073], v3: [321.4, 2.42667],
  cd1: [45.8, 2.4429], cd2: [69, 2.43512], s1: [101.3, 2.36907], s2: [160, 2.40007], s3: [222.4, 2.3383],
  ha1: [17.8, 2.47385], ha2: [38.9, 2.46771], ha3: [50, 2.39773], ha4: [63, 2.38107],
};
// Семейство мотора: петли по возрастанию оборотов (loops — запасной путь, hold — для ровного хода), runs — записи разгонов
// («имя>тон» — годится с этого тона), cycle — вспышек за рабочий цикл, частота вспышек на холостых и на пределе, хлопки, турбина
const ENGINES = {
  r4: { loops: ['hy1', 'hy2', 'hy3', 'i61'], hold: ['hy1', 'hy2', 'hy3'], runs: ['g_r4', 'g_al'], cycle: 4, idle: 28, max: 215, level: 0.9, turbo: 0.6 },
  i6: { loops: ['ca1', 'ca2', 'i61'], hold: ['ca1', 'ca2', 'i61'], runs: ['g_ca', 'g_i6', 'g_ac', 'g_v12>225'], cycle: 6, idle: 34, max: 320, level: 0.9, turbo: 0.8 },
  v12: { loops: ['la1', 'la2', 'v1', 'v2', 'v3'], hold: ['la1', 'la2'], runs: ['g_la', 'g_v12>300'], cycle: 12, idle: 74, max: 380, level: 0.9, turbo: 0.4 },
  s63: { loops: ['cd1', 'cd2', 's1', 's2', 's3'], hold: [], runs: ['g_ma', 'g_v8'], cycle: 8, idle: 54, max: 430, pops: 1, turbo: 0.7 },
  v8c: { loops: ['cd1', 'cd2', 's1', 's2'], hold: [], runs: ['g_cap', 'g_ma>105', 'g_v8'], cycle: 8, idle: 54, max: 350, pops: 0.4 },
  vtwin: { loops: ['ha1', 'ha2', 'ha3', 'ha4'], hold: ['ha1', 'ha2', 'ha3', 'ha4'], runs: ['g_ha'], cycle: 2, idle: 16.5, max: 82, pops: 0.6 },
};
// Записи шин и погоды: длина круга, с
const ROUND = { skid: 9.6, burn: 2, rain: 21.5, splash: 19.5, roof: 21.85 }, HOP = 1024 / 44100;
const PAD = 0.1; // круг в файле начинается после разгонного куска: сдвиг декодера шва не даёт

export function createDriveSound({ ctx, out: master, fetchBytes, decode, noise, thud }) {
  const cache = new Map(), white = noise(4, false), brown = noise(4, true);
  const loopBuffer = (n) => {
    if (!cache.has(n)) cache.set(n, fetchBytes(`drive/${n}.mp3`).then((ab) => decode(ctx, ab)).catch((e) => { cache.delete(n); throw e; }));
    return cache.get(n);
  };
  let map = null, module = null;
  const pitch = () => (map ??= fetchBytes('drive/pitch.json').then((ab) => JSON.parse(new TextDecoder().decode(ab))).catch((e) => { map = null; throw e; }));
  const worklet = () => (module ??= ctx.audioWorklet ? ctx.audioWorklet.addModule(new URL('./engine-worklet.js', import.meta.url)) : Promise.reject(new Error('AudioWorklet недоступен')));
  const samples = (buf) => buf.getChannelData(0).slice(); // копия: сам буфер остаётся в кэше
  const shaper = (k) => { const c = new Float32Array(1025); for (let i = 0; i < 1025; i++) { const x = i / 512 - 1; c[i] = Math.tanh(x * k) / Math.tanh(k); } return c; };
  // Короткое эхо улицы: без него мотор звучит как в наушниках
  let street = null;
  const streetEcho = () => {
    if (street) return street;
    const n = Math.floor(ctx.sampleRate * 0.55);
    street = ctx.createBuffer(2, n, ctx.sampleRate);
    for (let c = 0; c < 2; c++) { const d = street.getChannelData(c); for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.exp(-i / (ctx.sampleRate * 0.085)) * (i < ctx.sampleRate * 0.012 ? 0 : 1); }
    return street;
  };

  return function start(snd) {
    const fam = snd ? (ENGINES[snd.fam] ? snd.fam : 'i6') : null, E = fam && ENGINES[fam];
    const base = Math.pow(clamp(snd?.rate ?? 1, 0.75, 1.2), 0.7), loud = clamp(snd?.gain ?? 1, 0.6, 1.1), soft = snd?.lp || 14000;
    const nodes = [], sources = [];
    let dead = false;
    const add = (n) => (nodes.push(n), n);
    const gain = (to, v = 0) => { const g = add(ctx.createGain()); g.gain.value = v; g.connect(to); return g; };
    const filter = (to, type, f, q = 0.7) => { const b = add(ctx.createBiquadFilter()); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
    const play = (buf, to, from = 0, a = 0, b = 0) => { const s = add(ctx.createBufferSource()); s.buffer = buf; s.loop = true; if (b) { s.loopStart = a; s.loopEnd = b; } s.connect(to); s.start(0, a + from); sources.push(s); return s; };

    const out = gain(master);
    out.gain.setTargetAtTime(1, ctx.currentTime, 0.25);
    const cabin = filter(out, 'lowpass', 18000, 0.5); // в салоне закрывается
    const echo = add(ctx.createConvolver()), wetMix = gain(out, 0.16);
    echo.buffer = streetEcho();
    echo.connect(wetMix);
    // мотор: петли → насыщение (на газу злее) → срез верха → кузов
    const eng = gain(cabin), lp = filter(eng, 'lowpass', 2500, 0.6);
    eng.connect(echo);
    const drive = add(ctx.createWaveShaper());
    drive.curve = shaper(1.3);
    const tilt = filter(lp, 'highshelf', 230); // в части записей слышны почти одни басы: поднимаем верх
    tilt.gain.value = 0;
    drive.connect(tilt);
    const push = gain(drive, 0.5), boom = gain(eng, 0); // boom — низкий гул выпуска
    drive.connect(filter(boom, 'lowpass', 150, 0.9));
    // дорога: гул шин, шелест протектора, вода или снег под колёсами, визг в заносе, ветер
    const rumble = gain(cabin), hum = filter(rumble, 'lowpass', 240, 0.8), hiss = gain(cabin), tread = filter(hiss, 'bandpass', 900, 0.6);
    const spray = gain(cabin), splash = filter(spray, 'highpass', 1800, 0.5), skid = gain(cabin), crunch = filter(skid, 'lowpass', 900, 0.5), cry = gain(cabin), burnt = gain(cabin), turbo = gain(eng), spool = filter(turbo, 'bandpass', 3000, 14), wind = gain(cabin), gust = filter(wind, 'bandpass', 500, 0.4);
    const w = play(white, tread), b = play(brown, hum, 1.3);
    w.connect(splash); w.connect(crunch); b.connect(gust); w.connect(gust);
    if (E?.turbo) w.connect(spool);
    cry.connect(echo); burnt.connect(echo);
    // визг и бернаут — записи; подключаем, когда загрузились
    const tyre = {};
    for (const [n, to] of [['skid', cry], ['burn', burnt]]) loopBuffer(n).then((buf) => { if (!dead) tyre[n] = play(buf, to, Math.random() * ROUND[n], PAD, PAD + ROUND[n]); }).catch(() => {});
    loopBuffer('chirp').then((buf) => (tyre.chirp = buf)).catch(() => {});
    let voices = null, core = null, whine = [], last = -1, lastHit = -1, load = 0, rpm = 0, popUntil = 0, nextPop = 0, wobble = 0, boost = 0, locked = false;
    const steps = () => {
      Promise.all(E.loops.map(loopBuffer)).then((bufs) => {
        if (dead) return;
        tilt.gain.value = 7;
        voices = bufs.map((buf, i) => {
          const [fire, len] = LOOPS[E.loops[i]], g = gain(push);
          return { fire, g, src: play(buf, g, Math.random() * len, PAD, PAD + len) };
        });
      }).catch((e) => console.warn('Записи мотора не загрузились:', e));
    };
    if (fam) {
      const runs = E.runs.map((r) => r.split('>'));
      Promise.all([worklet(), pitch(), Promise.all(E.hold.map(loopBuffer)), Promise.all(runs.map(([n]) => loopBuffer(n)))]).then(([, P, hold, sweep]) => {
        if (dead) return;
        const node = add(new AudioWorkletNode(ctx, 'abozor-engine', { numberOfInputs: 0, outputChannelCount: [1] }));
        const loops = hold.map((b, i) => ({ data: samples(b), at: PAD, len: LOOPS[E.hold[i]][1], f: LOOPS[E.hold[i]][0] }));
        const sweeps = sweep.map((b, i) => ({ data: samples(b), cuts: P[runs[i][0]].cuts, f: P[runs[i][0]].f, hop: HOP, min: +runs[i][1] || 0 }));
        node.parameters.get('fire').value = E.idle * base;
        node.port.postMessage({ loops, sweeps, cycle: E.cycle }, [...loops, ...sweeps].map((x) => x.data.buffer));
        node.connect(push);
        core = node;
      }).catch((e) => { console.warn('Мотор на петлях:', e?.message || e); if (!dead) steps(); });
    } else { // электромобиль: свист двигателей и редуктора
      for (const [mul, level] of [[1, 0.6], [2.02, 0.25], [5.6, 0.12]]) { const o = add(ctx.createOscillator()); o.type = 'sine'; o.connect(gain(push, level)); o.start(); sources.push(o); whine.push([o, mul]); }
      lp.frequency.value = 6000;
    }
    const shot = (buf, to, level, dur, f) => { // разовый звук: хлопок в выпуске
      const s = ctx.createBufferSource(), g = ctx.createGain(), q = ctx.createBiquadFilter(), t = ctx.currentTime;
      s.buffer = buf; q.type = 'bandpass'; q.frequency.value = f; q.Q.value = 0.8;
      g.gain.setValueAtTime(level, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
      s.connect(q).connect(g).connect(to); s.start(t, Math.random() * 3); s.stop(t + dur + 0.02);
    };

    return {
      get ready() { return fam ? !!(core || voices) : true; },
      get fam() { return fam; },
      get smooth() { return !!core; },
      get state() { return voices?.map((v) => [v.fire, +v.g.gain.value.toFixed(3), +v.src.playbackRate.value.toFixed(3)]); },
      // rpm, load — 0…1; speed — м/с; hit — удар (м/с); slide — занос 0…1; wet, snow — дорога; inside — вид из салона
      set({ rpm: r, load: l, speed, hit = 0, slide = 0, burn = 0, skid: lock = 0, wet = 0, snow = 0, inside = false }) {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        if (hit > 2 && now - lastHit > 0.45) { lastHit = now; thud(Math.min(0.9, hit / 14)); }
        const dt = last < 0 ? 0.03 : now - last;
        if (dt < 0.025) return; // чаще и не слышно
        last = now;
        const to = (p, v, tc = 0.05) => p.setTargetAtTime(v, now, tc), S = Math.min(1, speed / 45);
        if (E) {
          if (l < 0.15 && load > 0.55 && r > 0.45) { // сбросили газ на высоких оборотах: хлопки и выдох турбины
            if (E.pops) popUntil = now + 1.1;
            if (E.turbo && boost > 0.45) shot(white, eng, 0.16 * E.turbo * boost, 0.3, 2600);
          }
          load += (l - load) * Math.min(1, dt * 9);
          rpm = r;
          if (now < popUntil && now > nextPop) { nextPop = now + 0.05 + Math.random() * 0.2; shot(brown, eng, 0.8 * E.pops * (0.4 + Math.random() * 0.6), 0.07, 170 + Math.random() * 160); }
          wobble += (Math.random() - 0.5) * 0.012 - wobble * 0.25; // живой мотор не держит обороты идеально
          const fire = (E.idle + (E.max - E.idle) * rpm) * (1 + wobble * (1.4 - rpm)), x = Math.log(fire);
          if (core) core.parameters.get('fire').setTargetAtTime(fire * base, now, 0.02);
          boost += (l * Math.min(1, r * 1.6) - boost) * Math.min(1, dt * (l > 0.3 ? 2.2 : 5)); // турбина раскручивается не сразу
          to(turbo.gain, (E.turbo || 0) * 0.35 * boost * boost * (inside ? 1.4 : 1));
          to(spool.frequency, 1800 + 5200 * boost, 0.08);
          voices?.forEach((v, i) => {
            const lo = voices[i - 1], hi = voices[i + 1], k = (a, c) => clamp((x - Math.log(a)) / (Math.log(c) - Math.log(a)), 0, 1);
            const g = (lo ? Math.sin(k(lo.fire, v.fire) * Math.PI / 2) : 1) * (hi ? Math.cos(k(v.fire, hi.fire) * Math.PI / 2) : 1);
            to(v.g.gain, g, 0.04);
            to(v.src.playbackRate, (fire / v.fire) * base, 0.03);
          });
          to(push.gain, 0.8 + 1.5 * load);
          to(eng.gain, (0.48 + 0.1 * load + 0.17 * rpm) * loud * (E.level || 1) * (inside ? 0.8 : 1));
          to(boom.gain, 0.1 + 0.2 * load);
          to(lp.frequency, Math.min(soft, core ? 1500 + 3500 * rpm + 7000 * load * (0.4 + rpm) : 700 + 2600 * rpm + 6200 * load * (0.35 + rpm)), 0.06);
        } else {
          for (const [o, mul] of whine) to(o.frequency, (90 + 900 * S) * mul);
          to(push.gain, 0.3 * Math.min(1, speed / 2));
          to(eng.gain, 0.015 + 0.05 * l * Math.min(1, speed / 3) + 0.05 * S);
        }
        const roll = Math.min(1, speed / 28), dry = 1 - snow;
        to(rumble.gain, 0.3 * Math.pow(roll, 0.8) * (inside ? 1.25 : 1), 0.12);
        to(hum.frequency, 130 + 260 * roll, 0.12);
        to(hiss.gain, 0.07 * roll * (0.35 + 0.65 * dry) * (1 + wet * 0.7), 0.12);
        to(tread.frequency, (450 + 900 * roll) * (1 - 0.35 * snow), 0.12);
        to(spray.gain, 0.1 * wet * roll + 0.02 * snow * roll, 0.12);
        // занос: визг записан на сухом асфальте, на мокром он тише и ниже, на снегу — только шорох
        const drift = Math.max(clamp(slide, 0, 1), lock) * Math.min(1, speed / 5), grip = (1 - snow) * (1 - 0.65 * wet);
        to(cry.gain, 1.5 * Math.pow(drift, 1.3) * grip * (1 - 0.6 * burn), 0.06);
        to(burnt.gain, 1.35 * burn * grip, 0.08);
        to(skid.gain, drift * (0.16 + 0.5 * snow + 0.2 * wet) + 0.12 * burn, 0.06);
        if (tyre.skid) to(tyre.skid.playbackRate, 0.86 + 0.16 * drift + 0.1 * Math.min(1, speed / 25) - 0.1 * wet, 0.12);
        if (tyre.burn) to(tyre.burn.playbackRate, 0.9 + 0.14 * burn, 0.15);
        if (lock > 0.35 && !locked && grip > 0.5 && tyre.chirp) { // дёрнули ручник: задние колёса взвизгивают
          const v = ctx.createBufferSource(), g = ctx.createGain();
          v.buffer = tyre.chirp; v.playbackRate.value = 0.95 + Math.random() * 0.12; g.gain.value = 0.5 * lock * grip; v.connect(g).connect(cabin); v.start();
        }
        locked = lock > 0.2;
        to(wind.gain, 0.26 * S * S * (inside ? 0.5 : 1), 0.2);
        to(gust.frequency, 350 + 700 * S, 0.2);
        to(cabin.frequency, inside ? 1150 : 18000, 0.08);
        to(wetMix.gain, inside ? 0.02 : 0.16, 0.08);
      },
      stop() {
        if (dead) return;
        dead = true;
        core?.port.postMessage({ stop: true });
        const now = ctx.currentTime;
        out.gain.cancelScheduledValues(now);
        out.gain.setTargetAtTime(0, now, 0.06);
        sources.forEach((s) => { try { s.stop(now + 0.4); } catch {} });
        setTimeout(() => nodes.forEach((n) => { try { n.disconnect(); } catch {} }), 700);
      },
    };
  };
}

// Дождь, ветер и гром. Дождь и гром — записи (CC0). open — сколько слышно улицы: 1 снаружи, 0,42 в машине (капли стучат по крыше), 0,16 в зале.
export function createWeatherSound({ ctx, out, noise, fetchBytes, decode }) {
  const G = (to, v = 0) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const F = (to, type, f, q = 0.6) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const muffle = F(out, 'lowpass', 16000), rain = G(muffle), splash = G(muffle), roof = G(out), wind = G(muffle), gust = F(wind, 'bandpass', 420, 1.1), brown = noise(5, true);
  const src = ctx.createBufferSource();
  src.buffer = brown; src.loop = true; src.connect(gust); src.start();
  const load = (n) => fetchBytes(`drive/${n}.mp3`).then((ab) => decode(ctx, ab));
  const wanted = new Set();
  const loop = (n, to) => { // запись качаем, когда впервые понадобилась
    if (wanted.has(n)) return;
    wanted.add(n);
    load(n).then((buf) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + ROUND[n]; s.connect(to); s.start(0, PAD + Math.random() * ROUND[n]); }).catch(() => wanted.delete(n));
  };
  let last = 0, howl = 0, clap = null;
  return {
    set(power, gale, open) {
      const now = ctx.currentTime;
      if (now - last < 0.1) return;
      last = now;
      const to = (p, v, tc = 0.3) => p.setTargetAtTime(v, now, tc), out = open > 0.9, car = open > 0.3 && !out;
      if (power > 0.01) { loop('rain', rain); loop('splash', splash); if (car) loop('roof', roof); }
      howl += (Math.random() - 0.5) * 0.3 - howl * 0.06;
      to(muffle.frequency, out ? 16000 : car ? 1400 : 700);
      to(rain.gain, power * (out ? 0.55 : car ? 0.3 : 0.4));
      to(splash.gain, power * power * (out ? 0.45 : 0.12)); // брызги и лужи слышны в сильный дождь
      to(roof.gain, car ? 0.85 * power : 0);
      to(wind.gain, 0.16 * gale * open * clamp(1 + howl, 0.3, 1.8), 0.8);
      to(gust.frequency, 380 + 220 * howl, 0.8);
    },
    thunder(delay, open = 1) {
      const at = ctx.currentTime + delay;
      (clap ??= load('thunder').catch((e) => { clap = null; throw e; })).then((buf) => {
        const s = ctx.createBufferSource(), near = delay < 1, g = G(muffle, (near ? 1 : 0.6) * (0.35 + 0.65 * open)), f = F(g, 'lowpass', near ? 9000 : 1400, 0.4);
        s.buffer = buf; s.playbackRate.value = 0.88 + Math.random() * 0.2; s.connect(f);
        s.start(Math.max(ctx.currentTime, at)); s.onended = () => g.disconnect();
      }).catch(() => {});
    },
  };
}
