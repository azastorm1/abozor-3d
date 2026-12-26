// Мотор без ступенек: головка идёт по настоящей записи разгона там, где обороты записи совпадают с нужными.
// Высота тона каждой записи известна (sounds/drive/pitch.json), поэтому скорость чтения меняется лишь на несколько процентов.
// Когда запись уходит от нужных оборотов, головка перескакивает на другое подходящее место: совмещаем форму волны и плавно сводим.
const LOW = 8, TOL = 0.05, FAR = Math.log(4);

export class EngineCore {
  constructor(sr) { this.sr = sr; this.segs = []; this.head = null; this.old = null; this.fade = 0; this.since = 1; this.cycle = 6; this.jumps = 0; this.recent = []; }

  // loops: { data, at, len, f } — ровный тон по кругу; sweeps: { data, cuts, f, hop, min } — разгоны и сбросы (min — с какого тона годится)
  load({ loops, sweeps, cycle }) {
    const sr = this.sr, low = new Map();
    const thin = (d) => { // сглаженная прореженная копия: по ней быстро ищем совпадение волны
      if (low.has(d)) return low.get(d);
      const o = new Float32Array(Math.floor(d.length / LOW));
      let y = 0;
      for (let i = 0; i < o.length; i++) { let s = 0; for (let k = 0; k < LOW; k++) s += d[i * LOW + k]; y += 0.7 * (s / LOW - y); o[i] = y; }
      low.set(d, o);
      return o;
    };
    this.cycle = cycle;
    for (const l of loops) this.segs.push({ d: l.data, l: thin(l.data), a: l.at * sr, b: (l.at + l.len) * sr, loop: true, f: l.f, src: this.segs.length });
    for (const s of sweeps) {
      const src = 1000 + this.segs.length;
      for (let i = 0; i + 1 < s.cuts.length; i++) this.segs.push({ d: s.data, l: thin(s.data), a: s.cuts[i] * sr, b: Math.min(s.data.length - 8, s.cuts[i + 1] * sr), loop: false, map: s.f, hop: s.hop * sr, min: s.min || 0, src });
    }
    for (const g of this.segs) if (!g.loop) { g.lo = 1e9; g.hi = 0; for (let p = g.a; p < g.b; p += g.hop) { const f = this.pitch(g, p); g.lo = Math.min(g.lo, f); g.hi = Math.max(g.hi, f); } }
  }

  pitch(g, p) {
    if (g.loop) return g.f;
    const x = p / g.hop, a = Math.ceil(g.a / g.hop), b = Math.floor(g.b / g.hop) - 1, i = Math.max(a, Math.min(b - 1, Math.floor(x))), k = Math.max(0, Math.min(1, x - i));
    return (g.map[i] ?? g.map[g.map.length - 1]) * (1 - k) + (g.map[i + 1] ?? g.map[g.map.length - 1]) * k;
  }

  // Подходящее место: тон близок к нужному сейчас и чуть позже, запись по возможности та же, место не только что звучавшее
  pick(want, trend) {
    const sr = this.sr, cur = this.head?.g;
    let best = null, cost = 1e9;
    for (const g of this.segs) {
      if (g.loop ? Math.abs(Math.log(g.f / want)) > FAR : false) continue;
      const tries = g.loop ? 1 : 14, tail = g.loop ? 0 : 0.16 * sr;
      if (g.b - g.a < tail * 2) continue;
      for (let i = 0; i < tries; i++) {
        const p = g.a + Math.random() * (g.b - g.a - tail);
        if (g.min && this.pitch(g, p) < g.min) continue;
        let c = g.loop ? Math.abs(Math.log(g.f / want)) + 0.012 + 0.2 * Math.abs(trend) : 0.5 * Math.abs(Math.log(this.pitch(g, p) / want)) + 0.5 * Math.abs(Math.log(this.pitch(g, p + 0.15 * sr) / want) - trend * 0.15);
        if (cur && g.src !== cur.src) c += 0.08;
        for (const r of this.recent) if (r.g === g && Math.abs(r.p - p) < 0.06 * sr) c += 0.02;
        if (c < cost) { cost = c; best = { g, p }; }
      }
    }
    return best && { ...best, cost };
  }

  // Сдвигаем новое место в пределах рабочего цикла мотора туда, где волна продолжает прежнюю
  align(h, c, want) {
    const sr = this.sr, g = c.g, r0 = h.rate, r1 = want / this.pitch(g, c.p), span = Math.min(0.075, this.cycle / want) * sr * r1, win = Math.max(0.02, Math.min(0.05, 3 / want)) * sr;
    const n = Math.floor(win / LOW), ref = new Float32Array(n), at = (d, x) => { const i = x | 0; return i < 0 || i + 1 >= d.length ? 0 : d[i] + (d[i + 1] - d[i]) * (x - i); };
    let e0 = 1e-9;
    for (let i = 0; i < n; i++) { ref[i] = at(h.g.l, h.p / LOW + i * r0); e0 += ref[i] * ref[i]; }
    const from = Math.max(g.a, c.p - span / 2) / LOW, to = Math.min(g.b - win * r1 - 2, c.p + span / 2) / LOW;
    let best = c.p / LOW, top = -2;
    for (let q = from; q < to; q++) {
      let s = 0, e = 1e-9;
      for (let i = 0; i < n; i++) { const v = at(g.l, q + i * r1); s += v * ref[i]; e += v * v; }
      s /= Math.sqrt(e * e0);
      if (s > top) { top = s; best = q; }
    }
    let p = best * LOW, fine = -1e9;
    for (let k = -LOW; k <= LOW; k++) { let s = 0; for (let i = 0; i < 360; i += 2) s += at(h.g.d, h.p + i * r0) * at(g.d, best * LOW + k + i * r1); if (s > fine) { fine = s; p = best * LOW + k; } }
    return { p: Math.max(g.a, p), rho: Math.max(0, top) };
  }

  render(out, want, trend = 0) {
    const n = out.length, sr = this.sr;
    if (!this.segs.length || !(want > 1)) { out.fill(0); return; }
    if (!this.head) { const c = this.pick(want, 0); this.head = { g: c.g, p: c.p, rate: want / this.pitch(c.g, c.p) }; this.last = c.g.src; this.since = 0; }
    const h = this.head;
    this.since += n / sr;
    if (!this.old) {
      const len = Math.max(0.03, Math.min(0.08, 4 / want)) * sr, off = Math.abs(Math.log(want / this.pitch(h.g, h.p))), end = !h.g.loop && h.p + (len + 3 * n) * h.rate * 1.1 > h.g.b;
      if (end || (off > TOL && this.since > 0.09)) {
        const c = this.pick(want, trend);
        if (c && (end || c.cost < off * 0.75)) {
          const { p, rho } = this.align(h, c, want), left = (x) => (x.g.loop ? 1e9 : (x.g.b - x.p) / x.rate); // сколько отсчётов записи осталось
          this.old = h; this.head = { g: c.g, p, rate: want / this.pitch(c.g, p) }; this.fade = 0; this.len = Math.max(0.012 * sr, Math.min(c.g.src === this.last ? len : 0.3 * sr, 0.85 * left(h), 0.6 * left(this.head))); this.last = c.g.src; this.rho = rho; this.since = 0; this.jumps++;
          this.recent.push({ g: c.g, p }); if (this.recent.length > 5) this.recent.shift();
        }
      }
    }
    const run = (x, k0, k1, add) => {
      const { g } = x, d = g.d, r1 = Math.max(0.3, Math.min(3, want / this.pitch(g, x.p))), dr = (r1 - x.rate) / n, span = g.b - g.a;
      let p = x.p, r = x.rate;
      for (let i = 0; i < n; i++) {
        const j = p | 0, t = p - j, a = d[j - 1] || 0, b = d[j] || 0, c = d[j + 1] || 0, e = d[j + 2] || 0;
        const v = b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - e + t * (3 * (b - c) + e - a))); // кубическая интерполяция
        const k = k0 + ((k1 - k0) * i) / n;
        out[i] = (add ? out[i] : 0) + v * k;
        p += r += dr;
        if (g.loop && p >= g.b) p -= span;
      }
      x.p = p; x.rate = r1;
    };
    if (this.old) {
      const mix = (t) => { const b = Math.sin((Math.min(1, t) * Math.PI) / 2) ** 2, a = 1 - b, q = 1 / Math.sqrt(a * a + b * b + 2 * a * b * this.rho); return [a * q, b * q]; };
      const [a0, b0] = mix(this.fade / this.len), [a1, b1] = mix((this.fade += n) / this.len);
      run(this.old, a0, a1, false); run(this.head, b0, b1, true);
      if (this.fade >= this.len) this.old = null;
    } else run(h, 1, 1, false);
  }
}

if (typeof registerProcessor === 'function') {
  registerProcessor('abozor-engine', class extends AudioWorkletProcessor {
    static get parameterDescriptors() { return [{ name: 'fire', defaultValue: 40, minValue: 1, maxValue: 2000, automationRate: 'k-rate' }]; }
    constructor() {
      super();
      this.core = new EngineCore(sampleRate); this.live = true; this.prev = 0; this.trend = 0;
      this.port.onmessage = ({ data }) => { if (data.stop) this.live = false; else { this.core.load(data); this.port.postMessage({ ready: this.core.segs.length }); } };
    }
    process(_, [out], { fire }) {
      const f = fire[0], ch = out[0];
      if (this.prev) this.trend += (Math.log(f / this.prev) * sampleRate / ch.length - this.trend) * 0.03;
      this.prev = f;
      this.core.render(ch, f, Math.max(-1.5, Math.min(1.5, this.trend)));
      return this.live;
    }
  });
}
