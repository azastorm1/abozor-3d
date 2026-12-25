// Звук тест-драйва. Мотор — петли из настоящих записей (CC0), снятых на разных оборотах: каждая выпрямлена до постоянного
// тона (tools/engine-loops.py), на ходу соседние плавно сменяют друг друга. Записей на все обороты нет: между некоторыми петлями тон меняется до 1,7 раза.
// Коробка передач, сброс газа, шины, занос, ветер — отдельными слоями; в салоне всё глуше.

const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
// петля → [частота вспышек, Гц; длина круга, с]
const LOOPS = {
  hy1: [37.6, 2.33932], hy2: [46.1, 2.43093], hy3: [63.4, 2.46243], ca1: [36, 2.44542], ca2: [51.4, 2.33653], i61: [141.6, 2.37342],
  la1: [81.8, 2.34628], la2: [114.4, 2.3598], la3: [188.5, 2.38755], v1: [154.9, 2.32361], v2: [240.9, 2.39073], v3: [321.4, 2.42667],
  cd1: [45.8, 2.4429], cd2: [69, 2.43512], s1: [101.3, 2.36907], s2: [160, 2.40007], s3: [222.4, 2.3383],
  ha1: [17.8, 2.47385], ha2: [38.9, 2.46771], ha3: [50, 2.39773], ha4: [63, 2.38107],
};
// Семейство мотора: петли по возрастанию оборотов, частота вспышек на холостых и на пределе, хлопки при сбросе газа
const ENGINES = {
  r4: { loops: ['hy1', 'hy2', 'hy3', 'i61'], idle: 34, max: 185, tilt: 11, level: 0.74 },
  i6: { loops: ['ca1', 'ca2', 'i61'], idle: 36, max: 205, tilt: 11, level: 0.66 },
  v12: { loops: ['la1', 'la2', 'v1', 'v2', 'v3'], idle: 74, max: 300 },
  s63: { loops: ['cd1', 'cd2', 's1', 's2', 's3'], idle: 44, max: 270, pops: 1 },
  v8c: { loops: ['cd1', 'cd2', 's1', 's2'], idle: 41, max: 185, tilt: 5, level: 0.85 },
  vtwin: { loops: ['ha1', 'ha2', 'ha3', 'ha4'], idle: 16.5, max: 78, pops: 0.6 },
};
const PAD = 0.1; // круг в файле начинается после разгонного куска: сдвиг декодера шва не даёт

export function createDriveSound({ ctx, out: master, fetchBytes, decode, noise, thud }) {
  const cache = new Map(), white = noise(4, false), brown = noise(4, true);
  const loopBuffer = (n) => {
    if (!cache.has(n)) cache.set(n, fetchBytes(`drive/${n}.mp3`).then((ab) => decode(ctx, ab)).catch((e) => { cache.delete(n); throw e; }));
    return cache.get(n);
  };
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
    tilt.gain.value = E?.tilt || 0;
    drive.connect(tilt);
    const push = gain(drive, 0.5), boom = gain(eng, 0); // boom — низкий гул выпуска
    drive.connect(filter(boom, 'lowpass', 150, 0.9));
    // дорога: гул шин, шелест протектора, вода или снег под колёсами, визг в заносе, ветер
    const rumble = gain(cabin), hum = filter(rumble, 'lowpass', 240, 0.8), hiss = gain(cabin), tread = filter(hiss, 'bandpass', 900, 0.6);
    const spray = gain(cabin), splash = filter(spray, 'highpass', 1800, 0.5), skid = gain(cabin), squeal = filter(skid, 'bandpass', 950, 9), scrub = gain(skid, 0.25), wind = gain(cabin), gust = filter(wind, 'bandpass', 500, 0.4);
    const w = play(white, tread), b = play(brown, hum, 1.3);
    w.connect(splash); w.connect(squeal); w.connect(scrub); b.connect(gust); w.connect(gust);
    let voices = null, whine = [], dead = false, last = -1, lastHit = -1, load = 0, rpm = 0, popUntil = 0, nextPop = 0, wobble = 0;
    if (fam) {
      Promise.all(E.loops.map(loopBuffer)).then((bufs) => {
        if (dead) return;
        voices = bufs.map((buf, i) => {
          const [fire, len] = LOOPS[E.loops[i]], g = gain(push);
          return { fire, g, src: play(buf, g, Math.random() * len, PAD, PAD + len) };
        });
      }).catch((e) => console.warn('Записи мотора не загрузились:', e));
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
      get ready() { return fam ? !!voices : true; },
      get fam() { return fam; },
      get state() { return voices?.map((v) => [v.fire, +v.g.gain.value.toFixed(3), +v.src.playbackRate.value.toFixed(3)]); },
      // rpm, load — 0…1; speed — м/с; hit — удар (м/с); slide — занос 0…1; wet, snow — дорога; inside — вид из салона
      set({ rpm: r, load: l, speed, hit = 0, slide = 0, wet = 0, snow = 0, inside = false }) {
        if (ctx.state !== 'running') return;
        const now = ctx.currentTime;
        if (hit > 2 && now - lastHit > 0.45) { lastHit = now; thud(Math.min(0.9, hit / 14)); }
        const dt = last < 0 ? 0.03 : now - last;
        if (dt < 0.025) return; // чаще и не слышно
        last = now;
        const to = (p, v, tc = 0.05) => p.setTargetAtTime(v, now, tc), S = Math.min(1, speed / 45);
        if (E) {
          if (l < 0.15 && load > 0.55 && r > 0.45 && E.pops) popUntil = now + 1.1; // сбросили газ на высоких оборотах
          load += (l - load) * Math.min(1, dt * 9);
          rpm = r;
          if (now < popUntil && now > nextPop) { nextPop = now + 0.05 + Math.random() * 0.2; shot(brown, eng, 0.8 * E.pops * (0.4 + Math.random() * 0.6), 0.07, 170 + Math.random() * 160); }
          wobble += (Math.random() - 0.5) * 0.012 - wobble * 0.25; // живой мотор не держит обороты идеально
          const fire = (E.idle + (E.max - E.idle) * rpm) * (1 + wobble * (1.4 - rpm)), x = Math.log(fire);
          voices?.forEach((v, i) => {
            const lo = voices[i - 1], hi = voices[i + 1], k = (a, c) => clamp((x - Math.log(a)) / (Math.log(c) - Math.log(a)), 0, 1);
            const g = (lo ? Math.sin(k(lo.fire, v.fire) * Math.PI / 2) : 1) * (hi ? Math.cos(k(v.fire, hi.fire) * Math.PI / 2) : 1);
            to(v.g.gain, g, 0.04);
            to(v.src.playbackRate, (fire / v.fire) * base, 0.03);
          });
          to(push.gain, 0.8 + 1.5 * load);
          to(eng.gain, (0.4 + 0.15 * load + 0.17 * rpm) * loud * (E.level || 1) * (inside ? 0.8 : 1));
          to(boom.gain, 0.1 + 0.2 * load);
          to(lp.frequency, Math.min(soft, 700 + 2600 * rpm + 6200 * load * (0.35 + rpm)), 0.06);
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
        const cry = clamp(slide, 0, 1) * Math.min(1, speed / 6);
        to(skid.gain, cry * (0.5 * dry * (1 - 0.6 * wet) + 0.12), 0.05);
        to(squeal.frequency, 760 + 260 * Math.random() + 6 * speed, 0.05);
        to(wind.gain, 0.26 * S * S * (inside ? 0.5 : 1), 0.2);
        to(gust.frequency, 350 + 700 * S, 0.2);
        to(cabin.frequency, inside ? 1150 : 18000, 0.08);
        to(wetMix.gain, inside ? 0.02 : 0.16, 0.08);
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
  };
}

// Дождь, ветер и гром. open — сколько слышно улицы: 1 снаружи, 0,42 в машине (капли стучат по крыше), 0,16 в зале.
export function createWeatherSound({ ctx, out, noise }) {
  const sr = ctx.sampleRate, n = sr * 5, drops = ctx.createBuffer(2, n, sr);
  for (let c = 0; c < 2; c++) { // отдельные капли: тысячи коротких щелчков разной высоты
    const d = drops.getChannelData(c);
    for (let k = 0; k < 5200; k++) {
      const at = Math.floor(Math.random() * n), f = 900 + Math.random() * Math.random() * 6500, a = Math.pow(Math.random(), 3) * 0.5 + 0.02, len = Math.floor(sr * (0.002 + Math.random() * 0.006));
      for (let i = 0; i < len * 4; i++) d[(at + i) % n] += a * Math.exp(-i / len) * Math.sin((2 * Math.PI * f * i) / sr);
    }
  }
  const G = (to, v = 0) => { const g = ctx.createGain(); g.gain.value = v; g.connect(to); return g; };
  const F = (to, type, f, q = 0.6) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.connect(to); return b; };
  const loop = (buf, ...to) => { const s = ctx.createBufferSource(); s.buffer = buf; s.loop = true; to.forEach((t) => s.connect(t)); s.start(0, Math.random() * 2); };
  const muffle = F(out, 'lowpass', 16000), rain = G(muffle), patter = G(muffle), roof = G(out), wind = G(muffle), gust = F(wind, 'bandpass', 420, 1.1), white = noise(4, false), brown = noise(5, true);
  loop(white, F(rain, 'highpass', 1400), F(rain, 'lowpass', 500));
  loop(drops, patter, F(roof, 'bandpass', 480, 0.8));
  loop(brown, gust); loop(white, gust);
  let last = 0, howl = 0;
  return {
    set(power, gale, open) {
      const now = ctx.currentTime;
      if (now - last < 0.1) return;
      last = now;
      const to = (p, v, tc = 0.3) => p.setTargetAtTime(v, now, tc), car = open > 0.3 && open < 0.9;
      howl += (Math.random() - 0.5) * 0.3 - howl * 0.06;
      to(muffle.frequency, open > 0.9 ? 16000 : car ? 1500 : 700);
      to(rain.gain, 0.055 * power * (open > 0.9 ? 1 : car ? 0.7 : 0.5));
      to(patter.gain, 0.32 * power * (open > 0.9 ? 1 : 0.3));
      to(roof.gain, car ? 1.5 * power : 0);
      to(wind.gain, 0.16 * gale * open * clamp(1 + howl, 0.3, 1.8), 0.8);
      to(gust.frequency, 380 + 220 * howl, 0.8);
    },
    thunder(delay, open = 1) {
      const t = ctx.currentTime + delay, near = delay < 1, g = G(muffle), f = F(g, 'lowpass', near ? 900 : 320, 0.4), s = ctx.createBufferSource(), k = near ? 1.5 : 1;
      s.buffer = brown; s.loop = true; s.connect(f);
      g.gain.setValueAtTime(0.0001, t);
      let at = t;
      for (const [d, v] of [[0.04, 1], [0.5, 0.4], [0.35, 0.8], [0.7, 0.3], [0.5, 0.5], [1.2, 0.15], [2.2, 0.0001]]) g.gain.exponentialRampToValueAtTime(Math.max(0.0001, v * k * open), (at += d * (0.8 + Math.random() * 0.5)));
      f.frequency.setTargetAtTime(110, t + 0.15, 1);
      s.start(t, Math.random() * 3); s.stop(at + 0.1);
      s.onended = () => g.disconnect();
    },
  };
}
