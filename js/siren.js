// Две сирены для поездки. Записей этих приборов со свободной лицензией нет, поэтому звук строится так же, как в самом приборе:
// генератор прямоугольных импульсов, частота которого ходит по кривой режима, усилитель «с перегрузом» и рупор, у которого почти нет низа.
// Режимы подписаны на самих приборах (Hazard 7007) или выбраны нами (Элина «Смерч»: на фото кнопки без надписей).

// Кривая частоты за один круг режима, Гц: [доля круга, частота]. sec — длина круга.
const MODES = {
  hazard: {
    wail: { sec: 4.4, at: [[0, 520], [0.38, 1420], [0.5, 1460], [1, 520]] },
    yelp: { sec: 0.34, at: [[0, 560], [0.45, 1420], [0.55, 1420], [1, 560]] },
    hilo: { sec: 1.1, step: true, at: [[0, 880], [0.5, 660]] },
  },
  smerch: {
    wail: { sec: 6, at: [[0, 480], [0.42, 1180], [0.58, 1220], [1, 480]] },
    yelp: { sec: 0.42, at: [[0, 620], [0.3, 1560], [0.42, 1560], [1, 620]] },
    hilo: { sec: 1.2, step: true, at: [[0, 1040], [0.5, 780]] },
  },
};
// Окраска прибора: рупор 100 Вт у Hazard звонче и уже, «Смерч» мощнее и с металлическим призвуком
const TONE = {
  hazard: { duty: 0.5, low: 520, high: 4200, peaks: [[1150, 7, 1.6], [2350, 5, 2.4]], drive: 3 },
  smerch: { duty: 0.38, low: 400, high: 5200, peaks: [[850, 6, 1.4], [1750, 9, 2.2], [3100, 5, 2.6]], drive: 5 },
};
const TOP = { hazard: 1460, smerch: 1300 }, REST = { hazard: 430, smerch: 400 };

export function createSiren({ ctx, out }) {
  const sr = ctx.sampleRate, buffers = new Map();
  const G = (to, v = 0) => { const g = ctx.createGain(); g.gain.value = v; if (to) g.connect(to); return g; };
  const F = (to, type, f, q = 0.7, db = 0) => { const b = ctx.createBiquadFilter(); b.type = type; b.frequency.value = f; b.Q.value = q; b.gain.value = db; b.connect(to); return b; };
  const curve = (unit, mode) => { // круг режима как звуковая петля: её значения — частота генератора
    const key = unit + mode;
    if (!buffers.has(key)) {
      const m = MODES[unit][mode], n = Math.floor(sr * m.sec), b = ctx.createBuffer(1, n, sr), d = b.getChannelData(0);
      for (let i = 0, k = 0; i < n; i++) {
        const x = i / n;
        while (k + 1 < m.at.length && x >= m.at[k + 1][0]) k++;
        const [a, fa] = m.at[k], [e, fe] = m.at[k + 1] ?? [1, m.at[0][1]];
        d[i] = m.step ? fa : fa * Math.pow(fe / fa, (x - a) / (e - a)); // высота меняется равномерно на слух
      }
      buffers.set(key, b);
    }
    return buffers.get(key);
  };
  const pulse = (duty) => { // прямоугольная волна нужной ширины
    const n = 40, re = new Float32Array(n), im = new Float32Array(n);
    for (let k = 1; k < n; k++) { re[k] = (2 / (k * Math.PI)) * Math.sin(2 * Math.PI * k * duty); im[k] = (2 / (k * Math.PI)) * (1 - Math.cos(2 * Math.PI * k * duty)); }
    return ctx.createPeriodicWave(re, im);
  };
  const clip = (k) => { const c = new Float32Array(513); for (let i = 0; i < 513; i++) c[i] = Math.tanh((i / 256 - 1) * k) / Math.tanh(k); return c; };

  // общий выход: место слушателя, эхо домов
  const master = G(out), wall = F(master, 'lowpass', 9000, 0.5), dry = G(wall, 1), send = G(null, 0.3), echoes = [];
  for (const [t, v, f] of [[0.137, 0.5, 2300], [0.231, 0.34, 1600], [0.389, 0.2, 1100]]) { const d = ctx.createDelay(0.6); d.delayTime.value = t; send.connect(d); d.connect(F(G(wall, v), 'lowpass', f)); echoes.push(d); }
  const horns = {};
  for (const [unit, t] of Object.entries(TONE)) {
    const end = G(dry, 0.5);
    end.connect(send);
    let node = F(end, 'highpass', t.low, 0.9);
    node = F(node, 'lowpass', t.high, 0.8);
    for (const [f, db, q] of t.peaks) node = F(node, 'peaking', f, q, db);
    const amp = ctx.createWaveShaper();
    amp.curve = clip(t.drive);
    amp.connect(node);
    horns[unit] = { amp, wave: pulse(t.duty) };
  }

  let unit = 'hazard', mode = null, tone = null, manual = null, quack = null, volume = 0.8, inside = false, mid = 0;
  const kill = (v, tail = 0.05) => {
    if (!v) return;
    const now = ctx.currentTime;
    v.gate.gain.cancelScheduledValues(now);
    v.gate.gain.setTargetAtTime(0, now, tail / 3);
    v.nodes.forEach((n) => { try { n.stop(now + tail + 0.1); } catch {} });
    setTimeout(() => v.gate.disconnect(), (tail + 0.3) * 1000);
  };
  const voice = (level) => { const gate = G(horns[unit].amp, 0), now = ctx.currentTime; gate.gain.setTargetAtTime(level, now, 0.008); return { gate, nodes: [] }; };
  const osc = (v, freq, wave = true, level = 1) => { const o = ctx.createOscillator(); if (wave) o.setPeriodicWave(horns[unit].wave); else o.type = 'sawtooth'; o.frequency.value = freq; if (level === 1) o.connect(v.gate); else o.connect(G(v.gate, level)); o.start(); v.nodes.push(o); return o; };
  const level = () => master.gain.setTargetAtTime(volume * (inside ? 0.34 : 0.62), ctx.currentTime, 0.06);
  const quiet = () => { if (tone) tone.gate.gain.setTargetAtTime(manual || quack ? 0 : 0.7, ctx.currentTime, 0.01); }; // ручной тон и гудок перебивают режим

  const api = {
    get unit() { return unit; }, get mode() { return mode; }, get volume() { return volume; }, get active() { return !!(tone || manual || quack); },
    use(name) { if (name === unit || !TONE[name]) return; api.off(); unit = name; },
    // Режим: 'wail' | 'yelp' | 'hilo' | null
    play(name) {
      kill(tone);
      tone = null;
      mode = MODES[unit][name] ? name : null;
      if (!mode) return;
      level();
      tone = voice(0.7);
      const o = osc(tone, 0), s = ctx.createBufferSource();
      s.buffer = curve(unit, mode); s.loop = true; s.connect(o.frequency); s.start();
      tone.nodes.push(s);
      quiet();
    },
    // Ручной вой: пока держат кнопку, тон ползёт вверх, отпустили — спадает
    man(on) {
      const now = ctx.currentTime;
      if (on) {
        level();
        if (!manual) { manual = voice(0.7); manual.o = osc(manual, mid && now - mid < 1.6 ? 700 : REST[unit]); }
        clearTimeout(manual.timer);
        manual.o.frequency.cancelScheduledValues(now);
        manual.o.frequency.setTargetAtTime(TOP[unit], now, 0.55);
        manual.gate.gain.setTargetAtTime(0.7, now, 0.01);
      } else if (manual) {
        manual.o.frequency.cancelScheduledValues(now);
        manual.o.frequency.setTargetAtTime(REST[unit] * 0.75, now, 0.7);
        manual.gate.gain.setTargetAtTime(0, now + 0.7, 0.4);
        mid = now;
        const v = manual;
        v.timer = setTimeout(() => { kill(v); if (manual === v) manual = null; quiet(); }, 1500);
      }
      quiet();
    },
    // Гудок. У Hazard — пневматический, из двух труб; у «Смерча» — короткий хриплый, «крякалка»
    horn(on) {
      if (!on) { kill(quack, 0.06); quack = null; quiet(); return; }
      if (quack) return;
      level();
      quack = voice(0.6);
      const now = ctx.currentTime;
      if (unit === 'hazard') for (const [f, k] of [[311, 0.5], [370, 0.5], [622, 0.18]]) { const o = osc(quack, f * 0.93, false, k); o.frequency.setTargetAtTime(f, now, 0.03); }
      else {
        const o = osc(quack, 380), p = osc(quack, 190, false, 0.7), am = ctx.createOscillator(), depth = G(quack.gate.gain, 0.34);
        for (const [x, f] of [[o, 520], [p, 260]]) { x.frequency.setTargetAtTime(f, now, 0.02); x.frequency.setTargetAtTime(f * 0.82, now + 0.12, 0.1); }
        am.type = 'square'; am.frequency.value = 47; am.connect(depth); am.start();
        quack.nodes.push(am);
      }
      quiet();
    },
    set volume(v) { volume = Math.max(0, Math.min(1, v)); level(); },
    set inside(v) { if (v === inside) return; inside = v; wall.frequency.setTargetAtTime(v ? 1500 : 9000, ctx.currentTime, 0.08); level(); },
    off() { kill(tone); kill(manual); kill(quack); clearTimeout(manual?.timer); tone = manual = quack = null; mode = null; },
  };
  return api;
}
