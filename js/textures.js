// Процедурные текстуры (canvas): бетон, дерево, ковёр, вывески, номера, панно.
import * as THREE from 'three';
import { SUN } from './layout.js';

export const FONT = '"Montserrat", "Segoe UI", system-ui, sans-serif';
export const RED = '#c62839';

// Логотип Abozor: две детали, вместе образующие букву «A». Координаты в поле 100×81.
export const LOGO = {
  w: 100,
  h: 81,
  parts: [
    [[35.4, 16.9], [61, 16.9], [22.9, 57.8], [71.4, 62.7], [66.5, 80.4], [6.5, 80.4], [0, 57.8]],
    [[54.2, 0], [76.8, 0], [100, 59.1], [81.7, 80.9]],
  ],
};

export function logoSVG(color = RED) {
  const polys = LOGO.parts
    .map((p) => `<polygon points="${p.map((q) => q.join(',')).join(' ')}"/>`)
    .join('');
  return `<svg viewBox="0 0 100 81" aria-hidden="true" focusable="false"><g fill="${color}">${polys}</g></svg>`;
}

export function drawLogo(g, x, y, h, color = RED) {
  const s = h / LOGO.h;
  g.save();
  g.fillStyle = color;
  for (const part of LOGO.parts) {
    g.beginPath();
    part.forEach(([px, py], i) => (i ? g.lineTo(x + px * s, y + py * s) : g.moveTo(x + px * s, y + py * s)));
    g.closePath();
    g.fill();
  }
  g.restore();
}

function mk(w, h) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')];
}

function toTex(c, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = aniso;
  return t;
}

function rng(seed) {
  let s = seed >>> 0;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 4294967296);
}

function noise(g, w, h, amount, seed) {
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  let s = seed >>> 0; // тот же генератор, но без вызова функции на каждый пиксель (на телефонах это ~треть загрузки текстур)
  const k = amount / 4294967296, half = amount / 2;
  for (let i = 0; i < d.length; i += 4) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const n = s * k - half;
    d[i] += n;
    d[i + 1] += n;
    d[i + 2] += n;
  }
  g.putImageData(img, 0, 0);
}

// Логотип + «Abozor Premium» в одну строку. Возвращает текстуру и пропорцию.
export function wordmarkTexture({ size = 220, text = '#f3f3f1', mark = RED, bg = null, pad = 0.35 } = {}) {
  const [m, mg] = mk(8, 8);
  mg.font = `700 ${size}px ${FONT}`;
  const tw = mg.measureText('Abozor Premium').width;
  const lh = size * 0.98;
  const lw = (lh * LOGO.w) / LOGO.h;
  const gap = size * 0.38;
  const padPx = size * pad;
  const w = Math.ceil(lw + gap + tw + padPx * 2);
  const h = Math.ceil(size * 1.5);
  const [c, g] = mk(w, h);
  if (bg) {
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
  }
  drawLogo(g, padPx, (h - lh) / 2, lh, mark);
  g.font = `700 ${size}px ${FONT}`;
  g.fillStyle = text;
  g.textBaseline = 'middle';
  g.fillText('Abozor Premium', padPx + lw + gap, h / 2 + size * 0.04);
  return { texture: toTex(c), aspect: w / h };
}

// Светящаяся белая стена VIP-зоны с логотипом.
export function backlitWallTexture() {
  const w = 4096, h = 1024;
  const [c, g] = mk(w, h);
  const grd = g.createLinearGradient(0, 0, 0, h);
  grd.addColorStop(0, '#f7f7f5');
  grd.addColorStop(1, '#e9e9e6');
  g.fillStyle = grd;
  g.fillRect(0, 0, w, h);
  const v = g.createRadialGradient(w / 2, h / 2, h * 0.2, w / 2, h / 2, w * 0.6);
  v.addColorStop(0, 'rgba(255,255,255,0)');
  v.addColorStop(1, 'rgba(180,180,178,0.35)');
  g.fillStyle = v;
  g.fillRect(0, 0, w, h);
  const size = 120;
  g.font = `700 ${size}px ${FONT}`;
  const tw = g.measureText('Abozor Premium').width;
  const lh = size * 0.98;
  const lw = (lh * LOGO.w) / LOGO.h;
  const gap = size * 0.38;
  const x0 = (w - (lw + gap + tw)) / 2;
  const y = h * 0.3;
  drawLogo(g, x0, y - lh / 2, lh, RED);
  g.fillStyle = '#3a3d42';
  g.textBaseline = 'middle';
  g.fillText('Abozor Premium', x0 + lw + gap, y + size * 0.04);
  return toTex(c);
}

// Вертикальная табличка на белом портале входа.
export function pillarSignTexture() {
  const [c, g] = mk(512, 512);
  g.fillStyle = '#f1f1ef';
  g.fillRect(0, 0, 512, 512);
  drawLogo(g, 256 - 70, 70, 113, RED);
  g.fillStyle = '#2f3236';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 92px ${FONT}`;
  g.fillText('Abozor', 256, 300);
  g.font = `600 84px ${FONT}`;
  g.fillText('Premium', 256, 400);
  return toTex(c);
}

export function plateTexture() {
  const [c, g] = mk(512, 112);
  g.fillStyle = '#0e0f11';
  g.fillRect(0, 0, 512, 112);
  g.strokeStyle = '#5b5f64';
  g.lineWidth = 3;
  g.strokeRect(3, 3, 506, 106);
  drawLogo(g, 28, 32, 48, '#f3f4f5');
  g.fillStyle = '#f3f4f5';
  g.font = `600 48px ${FONT}`;
  g.textBaseline = 'middle';
  g.fillText('Abozor Premium', 98, 58, 390);
  return toTex(c);
}

export function textSignTexture(text, { w = 1024, h = 128, bg = '#222428', color = '#f1f1f1', size = 52, weight = 600, spacing = 10 } = {}) {
  const [c, g] = mk(w, h);
  g.fillStyle = bg;
  g.fillRect(0, 0, w, h);
  g.fillStyle = color;
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = `${spacing}px`;
  g.fillText(text, w / 2, h / 2 + 2);
  return toTex(c);
}

export function concreteTexture(size = 1024) {
  const [c, g] = mk(size, size);
  g.fillStyle = '#76736e';
  g.fillRect(0, 0, size, size);
  const r = rng(11);
  for (let i = 0; i < 260; i++) {
    const x = r() * size, y = r() * size, rad = 30 + r() * 200, a = 0.04 + r() * 0.07;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, r() > 0.5 ? `rgba(165,160,152,${a})` : `rgba(45,43,40,${a})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  noise(g, size, size, 16, 5);
  g.fillStyle = 'rgba(25,25,25,0.55)';
  g.fillRect(0, 0, size, 3);
  g.fillRect(0, 0, 3, size);
  return toTex(c, { repeat: true });
}

export function woodTexture() {
  const w = 1024, h = 1024;
  const [c, g] = mk(w, h);
  const r = rng(21);
  const plankH = 64;
  for (let y = 0; y < h; y += plankH) {
    let x = -r() * 600;
    while (x < w) {
      const len = 380 + r() * 420;
      const tone = 70 + r() * 30;
      g.fillStyle = `rgb(${tone + 8},${tone + 4},${tone})`;
      g.fillRect(x, y, len, plankH);
      for (let k = 0; k < 14; k++) {
        g.strokeStyle = `rgba(30,28,26,${0.05 + r() * 0.08})`;
        g.lineWidth = 1 + r() * 2;
        const yy = y + r() * plankH;
        g.beginPath();
        g.moveTo(x, yy);
        g.bezierCurveTo(x + len * 0.3, yy + (r() - 0.5) * 8, x + len * 0.6, yy + (r() - 0.5) * 8, x + len, yy);
        g.stroke();
      }
      g.fillStyle = 'rgba(15,15,15,0.7)';
      g.fillRect(x, y, 2, plankH);
      x += len;
    }
    g.fillStyle = 'rgba(15,15,15,0.7)';
    g.fillRect(0, y, w, 2);
  }
  noise(g, w, h, 10, 9);
  return toTex(c, { repeat: true });
}

export function carpetTexture() {
  const [c, g] = mk(512, 512);
  g.fillStyle = '#a3121c';
  g.fillRect(0, 0, 512, 512);
  noise(g, 512, 512, 34, 3);
  return toTex(c, { repeat: true });
}

export function pavingTexture() {
  const [c, g] = mk(512, 512);
  g.fillStyle = '#8d8b87';
  g.fillRect(0, 0, 512, 512);
  const r = rng(4);
  for (let y = 0; y < 512; y += 64) {
    for (let x = 0; x < 512; x += 128) {
      const t = 128 + r() * 22;
      g.fillStyle = `rgb(${t},${t - 2},${t - 5})`;
      g.fillRect(x + ((y / 64) % 2) * 64 + 2, y + 2, 124, 60);
    }
  }
  noise(g, 512, 512, 20, 8);
  return toTex(c, { repeat: true });
}

export function asphaltTexture() {
  const [c, g] = mk(512, 512);
  g.fillStyle = '#45474a';
  g.fillRect(0, 0, 512, 512);
  noise(g, 512, 512, 30, 12);
  return toTex(c, { repeat: true });
}

export function cloudTexture() {
  const [c, g] = mk(1024, 1024);
  g.fillStyle = '#efefed';
  g.fillRect(0, 0, 1024, 1024);
  const r = rng(31);
  for (let i = 0; i < 160; i++) {
    const x = r() * 1024, y = r() * 1024, rad = 60 + r() * 220;
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(${r() > 0.5 ? '255,255,255' : '200,202,205'},${0.08 + r() * 0.12})`);
    grd.addColorStop(1, 'rgba(0,0,0,0)');
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  return toTex(c);
}

export function blobTexture(moto = false) {
  const [c, g] = mk(256, 256);
  if (moto) { // мотоцикл: узкая тень вдоль рамы и два колеса друг за другом, а не четыре по углам
    g.fillStyle='rgba(0,0,0,.6)';
    g.filter='blur(13px)';
    g.fillRect(46,90,164,76);
    g.fillStyle='rgba(0,0,0,.8)';
    g.filter='blur(5px)';
    for(const x of [54,202]) g.fillRect(x-17,111,34,34);
    g.filter='none';
    return toTex(c, { srgb: false });
  }
  // Blurred chassis footprint and four denser tire contacts.
  g.fillStyle='rgba(0,0,0,.78)';
  g.filter='blur(12px)';
  g.fillRect(32,58,192,140);
  g.filter='blur(4px)';
  for(const x of [66,190]) for(const y of [58,198]) {
    g.fillRect(x-13,y-12,26,24);
  }
  g.filter='none';
  return toTex(c, { srgb: false });
}

// Решётка радиатора: тёмный фон и хромированные вертикальные ламели.
export function slatsTexture({ bars = 14, bg = '#0b0c0e', bar = '#d9dcdf', horizontal = false } = {}) {
  const [c, g] = mk(256, 256);
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  const step = 256 / bars;
  for (let i = 0; i < bars; i++) {
    const grd = horizontal ? g.createLinearGradient(0, i * step, 0, i * step + step * 0.45) : g.createLinearGradient(i * step, 0, i * step + step * 0.45, 0);
    grd.addColorStop(0, '#7f8388');
    grd.addColorStop(0.5, bar);
    grd.addColorStop(1, '#6d7175');
    g.fillStyle = grd;
    if (horizontal) g.fillRect(0, i * step + step * 0.3, 256, step * 0.42);
    else g.fillRect(i * step + step * 0.3, 0, step * 0.42, 256);
  }
  return toTex(c);
}

export function meshGrilleTexture() {
  const [c, g] = mk(256, 256);
  g.fillStyle = '#08090a';
  g.fillRect(0, 0, 256, 256);
  g.strokeStyle = '#3a3d42';
  g.lineWidth = 5;
  for (let i = -256; i < 512; i += 26) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 256, 256);
    g.moveTo(i + 256, 0);
    g.lineTo(i, 256);
    g.stroke();
  }
  return toTex(c);
}

export function starTexture() {
  const [c, g] = mk(256, 256);
  const cx = 128, cy = 128;
  g.strokeStyle = '#e8eaec';
  g.lineWidth = 16;
  g.beginPath();
  g.arc(cx, cy, 108, 0, Math.PI * 2);
  g.stroke();
  g.fillStyle = '#e8eaec';
  for (let i = 0; i < 3; i++) {
    const a = -Math.PI / 2 + (i * Math.PI * 2) / 3;
    const b1 = a + Math.PI / 3, b2 = a - Math.PI / 3;
    g.beginPath();
    g.moveTo(cx + Math.cos(a) * 100, cy + Math.sin(a) * 100);
    g.lineTo(cx + Math.cos(b1) * 16, cy + Math.sin(b1) * 16);
    g.lineTo(cx, cy);
    g.lineTo(cx + Math.cos(b2) * 16, cy + Math.sin(b2) * 16);
    g.closePath();
    g.fill();
  }
  return toTex(c);
}

export function roundelTexture() {
  const [c, g] = mk(256, 256);
  const cx = 128, cy = 128;
  g.fillStyle = '#d8dadc';
  g.beginPath();
  g.arc(cx, cy, 124, 0, Math.PI * 2);
  g.fill();
  g.fillStyle = '#111';
  g.beginPath();
  g.arc(cx, cy, 112, 0, Math.PI * 2);
  g.fill();
  const q = ['#f4f4f4', '#2b6cc4', '#f4f4f4', '#2b6cc4'];
  for (let i = 0; i < 4; i++) {
    g.fillStyle = q[i];
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, 70, -Math.PI / 2 + (i * Math.PI) / 2, (i * Math.PI) / 2);
    g.closePath();
    g.fill();
  }
  return toTex(c);
}

export function letteringTexture(text, { color = '#e6e8ea', size = 150, w = 640, h = 200, weight = 800 } = {}) {
  const [c, g] = mk(w, h);
  g.fillStyle = color;
  g.font = `${weight} ${size}px ${FONT}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  if ('letterSpacing' in g) g.letterSpacing = '18px';
  g.fillText(text, w / 2, h / 2 + 6);
  return toTex(c);
}

// Панно уголка классики: горная дорога в тёплом свете.
export function muralTexture() {
  const w = 2048, h = 920;
  const [c, g] = mk(w, h);
  const sky = g.createLinearGradient(0, 0, 0, h * 0.6);
  sky.addColorStop(0, '#d9b991');
  sky.addColorStop(1, '#f5e2c2');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  const sun = g.createRadialGradient(w * 0.72, h * 0.3, 10, w * 0.72, h * 0.3, h * 0.6);
  sun.addColorStop(0, 'rgba(255,246,222,0.95)');
  sun.addColorStop(1, 'rgba(255,240,210,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, w, h);
  const r = rng(77);
  const ridge = (base, amp, color, seed) => {
    const rr = rng(seed);
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    let y = base;
    for (let x = 0; x <= w; x += 32) {
      y += (rr() - 0.5) * amp;
      y = Math.max(base - amp * 2.5, Math.min(base + amp * 2, y));
      g.lineTo(x, y);
    }
    g.lineTo(w, h);
    g.closePath();
    g.fill();
  };
  ridge(h * 0.42, 26, 'rgba(176,150,128,0.75)', 3);
  ridge(h * 0.52, 34, 'rgba(140,110,90,0.85)', 8);
  ridge(h * 0.62, 40, '#6f5747', 13);
  g.fillStyle = '#4e3e33';
  g.beginPath();
  g.moveTo(w * 0.52, h);
  g.bezierCurveTo(w * 0.6, h * 0.55, w * 0.8, h * 0.35, w, h * 0.3);
  g.lineTo(w, h);
  g.closePath();
  g.fill();
  g.strokeStyle = '#8a8580';
  g.lineWidth = 70;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-40, h * 0.98);
  g.bezierCurveTo(w * 0.35, h * 0.78, w * 0.45, h * 0.62, w * 0.86, h * 0.52);
  g.stroke();
  g.strokeStyle = '#efeae2';
  g.lineWidth = 6;
  g.beginPath();
  g.moveTo(-40, h * 0.93);
  g.bezierCurveTo(w * 0.35, h * 0.735, w * 0.45, h * 0.585, w * 0.86, h * 0.495);
  g.stroke();
  for (let i = 0; i < 90; i++) {
    const t = r();
    const x = w * (0.05 + t * 0.85);
    const y = h * (0.9 - t * 0.38) + (r() - 0.2) * 90;
    const rad = 10 + r() * 26;
    g.fillStyle = ['#c9792f', '#d9a04a', '#a85a2a', '#e3b866'][Math.floor(r() * 4)];
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  return toTex(c);
}

// Фасады городских домов: сетка окон.
// Стена жилого дома: 24 × 48 м, окно каждые 2,8 м, этаж 3 м. Та же сетка окон — у litWindowsTexture.
export function windowsTexture(seed = 1, { base = '#cbbfa9', win = '#3f4a55' } = {}) {
  const [c, g] = mk(512, 1024);
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 1024);
  const r = rng(seed);
  for (let i = 0; i < 26; i++) { // потёки и выгоревшие места
    const x = r() * 512, w = 6 + r() * 40, y = r() * 700, h = 120 + r() * 300, q = g.createLinearGradient(0, y, 0, y + h), a = r() > 0.5 ? '255,250,240' : '70,60,50';
    q.addColorStop(0, `rgba(${a},0.10)`);
    q.addColorStop(1, `rgba(${a},0)`);
    g.fillStyle = q;
    g.fillRect(x, y, w, h);
  }
  const col = Array.from({ length: 9 }, () => r()); // стояки: где балконы
  for (let y = 24, f = 0; y < 1024; y += 64, f++) {
    g.fillStyle = 'rgba(60,52,44,0.28)';
    g.fillRect(0, y - 14, 512, 2); // стык панелей
    for (let x = 20, n = 0; x < 512; x += 60, n++) {
      g.fillStyle = 'rgba(60,52,44,0.16)';
      g.fillRect(x - 13, y - 14, 2, 64);
      g.fillStyle = 'rgba(30,26,22,0.45)';
      g.fillRect(x - 2, y - 3, 40, 45); // тень откоса
      const q = g.createLinearGradient(0, y, 0, y + 40), sky = r();
      q.addColorStop(0, sky > 0.8 ? '#a9bfce' : sky > 0.5 ? '#6f8494' : win);
      q.addColorStop(1, sky > 0.8 ? '#6d808e' : '#2c343c');
      g.fillStyle = q;
      g.fillRect(x, y, 36, 40);
      if (r() > 0.55) { g.fillStyle = `rgba(${r() > 0.5 ? '232,224,208' : '196,170,140'},${0.35 + r() * 0.4})`; g.fillRect(x, y, 8 + r() * 14, 40); } // шторы
      g.fillStyle = '#e6e3dc';
      g.fillRect(x, y, 36, 2); g.fillRect(x, y + 38, 36, 3); g.fillRect(x, y, 2, 40); g.fillRect(x + 34, y, 2, 40); g.fillRect(x + 21, y, 2, 40);
      if (col[n] > 0.62 && f) { // остеклённый балкон
        g.fillStyle = r() > 0.5 ? '#d9d4c8' : '#b7ad9c';
        g.fillRect(x - 6, y + 22, 48, 24);
        g.fillStyle = 'rgba(0,0,0,0.3)';
        g.fillRect(x - 6, y + 46, 48, 4);
      } else if (r() > 0.8) { g.fillStyle = '#eceae5'; g.fillRect(x + 40, y + 18, 13, 10); g.fillStyle = 'rgba(0,0,0,0.35)'; g.fillRect(x + 40, y + 28, 13, 3); } // кондиционер
    }
  }
  return toTex(c, { repeat: true });
}

// Небо: k = 0 — день, k = 1 — вечер (синий час с тёплой полосой у горизонта). Между ними плавный переход.
// У текстуры есть метод userData.paint(k): перерисовать небо, пока идёт смена дня и вечера.
const SKY_STOPS = [0, 0.3, 0.44, 0.5, 0.52, 1];
const SKY_DAY = ['#2f66b0', '#5a92d0', '#9cc0e2', '#dfe4e4', '#b9b3a8', '#7d7b77'];
const SKY_EVE = ['#0b1838', '#1c3566', '#5a5f94', '#f0a47a', '#2a2a30', '#111216'];
const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function paintSky(g, k) {
  const grd = g.createLinearGradient(0, 0, 0, 512);
  SKY_STOPS.forEach((s, i) => {
    const a = hexRGB(SKY_DAY[i]), b = hexRGB(SKY_EVE[i]);
    grd.addColorStop(s, `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(',')})`);
  });
  const W = 1024;
  g.fillStyle = grd;
  g.fillRect(0, 0, W, 512);
  // Солнце и сияние вокруг него (место — SUN в layout.js), днём ещё и лёгкие перистые облака у горизонта
  const sx = ((Math.atan2(SUN[2], -SUN[0]) / (2 * Math.PI) + 1) % 1) * W, sy = (0.5 - Math.asin(SUN[1] / Math.hypot(...SUN)) / Math.PI) * 512, day = (1 - k) ** 2;
  if (day > 0.01) for (const [R, a] of [[430, 0.3], [170, 0.34], [46, 0.75], [11, 1]]) for (const dx of [-W, 0, W]) {
    const q = g.createRadialGradient(sx + dx, sy, 0, sx + dx, sy, R);
    q.addColorStop(0, `rgba(255,247,232,${a * day})`);
    q.addColorStop(R < 20 ? 0.7 : 0.35, `rgba(255,244,226,${a * day * (R < 20 ? 0.9 : 0.4)})`);
    q.addColorStop(1, 'rgba(255,244,226,0)');
    g.fillStyle = q;
    g.fillRect(sx + dx - R, sy - R, R * 2, R * 2);
  }
  const r = rng(19);
  g.save();
  for (let i = 0; i < 60; i++) {
    const x = r() * W, y = 170 + r() * 92, w = 40 + r() * 150;
    g.fillStyle = `rgba(${k > 0.5 ? '170,140,160' : '255,255,255'},${(0.012 + r() * 0.03) * (1 - 0.4 * k)})`;
    const h = 1.5 + r() * 4;
    for (const dx of [-W, 0, W]) { g.beginPath(); g.ellipse(x + dx, y, w, h, 0, 0, 7); g.fill(); }
  }
  g.restore();
}
export function skyTexture(k = 0) {
  const [c, g] = mk(1024, 512);
  paintSky(g, k);
  const tex = toTex(c);
  tex.wrapS = THREE.RepeatWrapping;
  // День и вечер рисуем по одному разу, переход — наложение двух готовых картинок
  const still = [null, null];
  const sky = (n) => (still[n] ??= (() => { const [q, h] = mk(1024, 512); paintSky(h, n); return q; })());
  tex.userData.prepare = () => { sky(0); sky(1); };
  tex.userData.paint = (kk) => {
    if (tex.userData.k === kk) return;
    tex.userData.k = kk;
    g.globalAlpha = 1;
    g.drawImage(sky(kk < 1 ? 0 : 1), 0, 0);
    if (kk > 0 && kk < 1) { g.globalAlpha = kk; g.drawImage(sky(1), 0, 0); g.globalAlpha = 1; }
    tex.needsUpdate = true;
  };
  return tex;
}

// Освещённые окна домов — та же сетка, что у windowsTexture. Вечером подмешивается как свечение (emissiveMap).
export function litWindowsTexture(seed = 1) {
  const [c, g] = mk(256, 512);
  g.fillStyle = '#000';
  g.fillRect(0, 0, 256, 512);
  const r = rng(seed * 7 + 5);
  for (let y = 12; y < 512; y += 32) {
    for (let x = 10; x < 256; x += 30) {
      if (r() > 0.42) continue;
      g.fillStyle = r() > 0.3 ? '#ffd9a0' : '#cfe4ff';
      g.fillRect(x, y, 18, 20);
    }
  }
  return toTex(c, { repeat: true });
}

// Мягкое тёплое свечение: фонари, вывеска.
export function glowTexture() {
  const [c, g] = mk(128, 128);
  const grd = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grd.addColorStop(0, 'rgba(255,214,160,1)');
  grd.addColorStop(0.35, 'rgba(255,190,120,0.45)');
  grd.addColorStop(1, 'rgba(255,170,90,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 128, 128);
  return toTex(c);
}

// ---------- Отделка и мебель ----------
// Все текстуры бесшовные. Размер плитки задаётся не здесь, а при создании геометрии (furniture.js → metric),
// поэтому на любой грани дерево, ткань и камень выглядят одного масштаба.

// Мягкие пятна без швов: каждое рисуется ещё и со сдвигом на размер холста.
function tiledBlobs(g, size, count, r, rMin, rMax, colorFn) {
  for (let i = 0; i < count; i++) {
    const x = r() * size, y = r() * size, rad = rMin + r() * (rMax - rMin), col = colorFn(r);
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox, py = y + oy;
        if (px + rad < 0 || px - rad > size || py + rad < 0 || py - rad > size) continue;
        const grd = g.createRadialGradient(px, py, 0, px, py, rad);
        grd.addColorStop(0, col);
        grd.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); // тот же цвет, но прозрачный: иначе белое пятно к краю серело
        g.fillStyle = grd;
        g.fillRect(px - rad, py - rad, rad * 2, rad * 2);
      }
    }
  }
}

// Штукатурка / крашеная стена: еле заметные облака и мелкое зерно.
export function plasterTexture({ base = [214, 214, 212], seed = 41, size = 512, strength = 0.07 } = {}) {
  const [c, g] = mk(size, size);
  g.fillStyle = `rgb(${base})`;
  g.fillRect(0, 0, size, size);
  const r = rng(seed);
  tiledBlobs(g, size, 70, r, size * 0.08, size * 0.34, (rr) => (rr() > 0.5 ? `rgba(255,255,255,${strength * (0.5 + rr())})` : `rgba(0,0,0,${strength * (0.6 + rr())})`));
  noise(g, size, size, 12, seed + 1);
  return toTex(c, { repeat: true });
}

// Древесина: волокна идут вдоль оси v (вертикально); верх и низ плитки стыкуются.
// tone — основной цвет [r,g,b], contrast — насколько заметны волокна.
export function woodGrainTexture({ tone = [176, 128, 82], contrast = 1, seed = 52, size = 512, slats = 0 } = {}) {
  const [c, g] = mk(size, size);
  const r = rng(seed);
  g.fillStyle = `rgb(${tone})`;
  g.fillRect(0, 0, size, size);
  const k = (m) => tone.map((v) => Math.max(0, Math.min(255, v * m)));
  // широкие тёмные и светлые полосы
  for (let i = 0; i < 46; i++) {
    const x = r() * size, w = 8 + r() * 34;
    g.fillStyle = r() > 0.5 ? `rgba(${k(0.72)},${0.10 * contrast})` : `rgba(${k(1.25)},${0.10 * contrast})`;
    for (const ox of [-size, 0, size]) g.fillRect(x + ox, 0, w, size);
  }
  // тонкие волнистые линии волокон
  for (let i = 0; i < 360; i++) {
    const x0 = r() * size, amp = 1 + r() * 3.5, ph = r() * 6.283, kk = 1 + Math.floor(r() * 3);
    g.strokeStyle = r() > 0.35 ? `rgba(${k(0.55)},${(0.07 + r() * 0.12) * contrast})` : `rgba(${k(1.35)},${(0.05 + r() * 0.07) * contrast})`;
    g.lineWidth = 0.6 + r() * 1.5;
    for (const ox of [-size, 0, size]) {
      g.beginPath();
      for (let y = 0; y <= size; y += 8) {
        const x = x0 + ox + Math.sin((y / size) * 6.283 * kk + ph) * amp;
        if (y === 0) g.moveTo(x, y); else g.lineTo(x, y);
      }
      g.stroke();
    }
  }
  // сучки
  for (let i = 0; i < 3; i++) {
    const x = r() * size, y = r() * size;
    for (let q = 4; q >= 1; q--) {
      g.strokeStyle = `rgba(${k(0.45)},${0.16 * contrast})`;
      g.lineWidth = 1.2;
      g.beginPath();
      g.ellipse(x, y, 3 * q, 10 * q, 0, 0, 6.283);
      g.stroke();
    }
  }
  if (slats) {
    // рейки: тёмные зазоры и фаски по краям каждой
    const sw = size / slats;
    for (let i = 0; i < slats; i++) {
      const x = i * sw;
      g.fillStyle = `rgba(${k(r() > 0.5 ? 0.88 : 1.1)},0.2)`;
      g.fillRect(x, 0, sw, size);
      const grd = g.createLinearGradient(x, 0, x + sw, 0);
      grd.addColorStop(0, 'rgba(0,0,0,0.55)');
      grd.addColorStop(0.07, 'rgba(0,0,0,0.0)');
      grd.addColorStop(0.93, 'rgba(0,0,0,0.0)');
      grd.addColorStop(1, 'rgba(0,0,0,0.45)');
      g.fillStyle = grd;
      g.fillRect(x, 0, sw, size);
    }
  }
  noise(g, size, size, 8, seed + 3);
  return toTex(c, { repeat: true });
}

// Тканое полотно (обивка скамьи, кресла): мелкое переплетение с неровностью.
export function fabricTexture({ base = [200, 196, 188], seed = 61, size = 256, coarse = 2, fuzz = 0.07 } = {}) {
  const [c, g] = mk(size, size);
  const img = g.createImageData(size, size);
  const d = img.data, r = rng(seed);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const weave = (((x / coarse) | 0) + ((y / coarse) | 0)) & 1 ? 1 : -1;
      const thread = Math.sin((x / coarse) * 3.14159) * Math.sin((y / coarse) * 3.14159);
      const m = 1 + weave * 0.045 + thread * 0.05 + (r() - 0.5) * fuzz * 2;
      const i = (y * size + x) * 4;
      d[i] = base[0] * m;
      d[i + 1] = base[1] * m;
      d[i + 2] = base[2] * m;
      d[i + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);
  return toTex(c, { repeat: true });
}

// Белый кварц с тёмными и золотистыми крапинками (столешница стойки).
export function quartzTexture({ seed = 71, size = 512 } = {}) {
  const [c, g] = mk(size, size);
  g.fillStyle = '#ecebe8';
  g.fillRect(0, 0, size, size);
  const r = rng(seed);
  tiledBlobs(g, size, 40, r, size * 0.1, size * 0.4, (rr) => `rgba(${rr() > 0.5 ? '255,255,255' : '170,168,162'},${0.10 + rr() * 0.10})`);
  for (let i = 0; i < 2600; i++) {
    const x = r() * size, y = r() * size, rad = 0.5 + r() * 1.6;
    g.fillStyle = r() > 0.8 ? 'rgba(176,148,96,0.55)' : `rgba(${60 + r() * 60},${60 + r() * 60},${64 + r() * 60},${0.18 + r() * 0.3})`;
    g.beginPath();
    g.arc(x, y, rad, 0, 6.283);
    g.fill();
  }
  noise(g, size, size, 6, seed + 1);
  return toTex(c, { repeat: true });
}

// Лист комнатного растения с прозрачным фоном (alphaTest).
export function leafTexture({ light = '#4f8f45', dark = '#1f4a24', variegated = false } = {}) {
  const [c, g] = mk(128, 256);
  g.clearRect(0, 0, 128, 256);
  const path = () => {
    g.beginPath();
    g.moveTo(64, 252);
    g.bezierCurveTo(8, 190, 2, 90, 64, 4);
    g.bezierCurveTo(126, 90, 120, 190, 64, 252);
    g.closePath();
  };
  const grd = g.createLinearGradient(0, 0, 128, 0);
  grd.addColorStop(0, dark);
  grd.addColorStop(0.5, light);
  grd.addColorStop(1, dark);
  path();
  g.fillStyle = grd;
  g.fill();
  g.save();
  path();
  g.clip();
  if (variegated) {
    const r = rng(9);
    for (let i = 0; i < 26; i++) {
      g.fillStyle = `rgba(226,236,190,${0.18 + r() * 0.25})`;
      g.beginPath();
      g.ellipse(20 + r() * 88, r() * 256, 4 + r() * 12, 6 + r() * 20, 0, 0, 6.283);
      g.fill();
    }
  }
  g.strokeStyle = 'rgba(235,245,210,0.55)';
  g.lineWidth = 3;
  g.beginPath();
  g.moveTo(64, 250);
  g.lineTo(64, 12);
  g.stroke();
  g.strokeStyle = 'rgba(20,50,22,0.35)';
  g.lineWidth = 1.2;
  for (let y = 40; y < 230; y += 20) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(64, y + 14);
      g.quadraticCurveTo(64 + s * 30, y + 6, 64 + s * 56, y - 26);
      g.stroke();
    }
  }
  g.restore();
  const t = toTex(c);
  t.anisotropy = 4;
  return t;
}

// Хвоя: короткие штрихи вниз под углом, ровно по всей плитке.
export function needleTexture({ seed = 81, size = 256 } = {}) {
  const [c, g] = mk(size, size);
  g.fillStyle = '#17391f';
  g.fillRect(0, 0, size, size);
  const r = rng(seed);
  for (let i = 0; i < 2600; i++) {
    const x = r() * size, y = r() * size, len = 7 + r() * 12, a = Math.PI / 2 + (r() - 0.5) * 1.1;
    g.strokeStyle = r() > 0.5 ? `rgba(${40 + r() * 30},${100 + r() * 50},${52 + r() * 30},0.75)` : `rgba(${8 + r() * 14},${30 + r() * 20},${16 + r() * 14},0.7)`;
    g.lineWidth = 1 + r() * 1.2;
    for (const ox of [-size, 0, size]) {
      for (const oy of [-size, 0, size]) {
        const px = x + ox, py = y + oy;
        if (px < -20 || px > size + 20 || py < -20 || py > size + 20) continue;
        g.beginPath();
        g.moveTo(px, py);
        g.lineTo(px + Math.cos(a) * len, py + Math.sin(a) * len);
        g.stroke();
      }
    }
  }
  return toTex(c, { repeat: true });
}

// Экран монитора менеджера: тёмный интерфейс с логотипом.
export function screenTexture() {
  const [c, g] = mk(256, 160);
  const grd = g.createLinearGradient(0, 0, 256, 160);
  grd.addColorStop(0, '#1c2638');
  grd.addColorStop(1, '#0d121c');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 160);
  g.fillStyle = '#e8eaee';
  g.fillRect(0, 0, 256, 14);
  g.fillStyle = 'rgba(255,255,255,0.10)';
  for (let i = 0; i < 4; i++) g.fillRect(14 + i * 60, 30, 52, 44);
  g.fillStyle = '#c62839';
  g.fillRect(14, 30, 52, 4);
  g.fillStyle = 'rgba(255,255,255,0.16)';
  for (let i = 0; i < 6; i++) g.fillRect(14, 92 + i * 10, 150 + (i % 3) * 20, 4);
  g.fillStyle = 'rgba(255,255,255,0.08)';
  g.fillRect(180, 88, 62, 56);
  drawLogo(g, 196, 100, 30, '#c62839');
  return toTex(c);
}

// Круглый шерстяной ковёр лаунжа: кольца и ворс.
export function rugTexture() {
  const size = 512;
  const [c, g] = mk(size, size);
  g.fillStyle = '#d4b341';
  g.fillRect(0, 0, size, size);
  const cx = size / 2;
  for (let i = 0; i < 6; i++) {
    g.strokeStyle = i % 2 ? 'rgba(255,240,170,0.22)' : 'rgba(120,88,20,0.20)';
    g.lineWidth = 7;
    g.beginPath();
    g.arc(cx, cx, cx * (0.22 + i * 0.14), 0, 6.283);
    g.stroke();
  }
  g.strokeStyle = 'rgba(150,40,40,0.5)';
  g.lineWidth = 10;
  g.beginPath();
  g.arc(cx, cx, cx * 0.95, 0, 6.283);
  g.stroke();
  noise(g, size, size, 34, 91);
  return toTex(c);
}

// Роспись на стене уголка классики: слоистые горы с дымкой и бликами, зерно холста (вместо плоской векторной картинки).
export function paintedMuralTexture(px = 3072) {
  const w = 3072, h = 1376; // рисуем в условных координатах 3072×1376, холст может быть меньше (телефоны)
  const k = px / w;
  const [c, g] = mk(px, Math.round(h * k));
  g.scale(k, k);
  const r = rng(77);
  const sky = g.createLinearGradient(0, 0, 0, h * 0.62);
  sky.addColorStop(0, '#c9a47c');
  sky.addColorStop(0.55, '#efd5ad');
  sky.addColorStop(1, '#fbeccd');
  g.fillStyle = sky;
  g.fillRect(0, 0, w, h);
  // облачная дымка
  for (let i = 0; i < 70; i++) {
    const x = r() * w, y = r() * h * 0.45, rx = 120 + r() * 380, ry = 14 + r() * 40;
    g.save();
    g.translate(x, y);
    g.scale(1, ry / rx);
    const grd = g.createRadialGradient(0, 0, 0, 0, 0, rx);
    grd.addColorStop(0, `rgba(255,248,232,${0.1 + r() * 0.2})`);
    grd.addColorStop(1, 'rgba(255,248,232,0)');
    g.fillStyle = grd;
    g.beginPath();
    g.arc(0, 0, rx, 0, 6.283);
    g.fill();
    g.restore();
  }
  const sun = g.createRadialGradient(w * 0.72, h * 0.3, 10, w * 0.72, h * 0.3, h * 0.75);
  sun.addColorStop(0, 'rgba(255,250,232,1)');
  sun.addColorStop(0.18, 'rgba(255,240,205,0.65)');
  sun.addColorStop(1, 'rgba(255,236,200,0)');
  g.fillStyle = sun;
  g.fillRect(0, 0, w, h);
  // хребты: средняя точка со сдвигом даёт естественный излом, дальние бледнее и голубее
  const ridge = (base, rough, color, seed) => {
    const rr = rng(seed);
    const n = 256, pts = new Float32Array(n + 1);
    pts[0] = (rr() - 0.5) * rough;
    pts[n] = (rr() - 0.5) * rough;
    for (let step = n, amp = rough; step > 1; step >>= 1, amp *= 0.54) {
      for (let i = step >> 1; i < n; i += step) pts[i] = (pts[i - (step >> 1)] + pts[i + (step >> 1)]) / 2 + (rr() - 0.5) * amp;
    }
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(0, h);
    for (let i = 0; i <= n; i++) g.lineTo((i / n) * w, base + pts[i]);
    g.lineTo(w, h);
    g.closePath();
    g.fill();
  };
  ridge(h * 0.4, 150, 'rgba(188,160,140,0.8)', 3);
  ridge(h * 0.48, 190, 'rgba(158,124,102,0.88)', 8);
  const haze = (y, hh, a) => {
    const gr = g.createLinearGradient(0, y - hh, 0, y + hh);
    gr.addColorStop(0, 'rgba(250,232,205,0)');
    gr.addColorStop(0.5, `rgba(250,232,205,${a})`);
    gr.addColorStop(1, 'rgba(250,232,205,0)');
    g.fillStyle = gr;
    g.fillRect(0, y - hh, w, hh * 2);
  };
  haze(h * 0.53, h * 0.07, 0.4);
  ridge(h * 0.58, 220, '#765a4a', 13);
  haze(h * 0.67, h * 0.06, 0.26);
  ridge(h * 0.72, 120, '#4a3a31', 21);
  // дорога: серпантин со светлой разметкой
  g.strokeStyle = '#6f6a66';
  g.lineWidth = 96;
  g.lineCap = 'round';
  g.beginPath();
  g.moveTo(-60, h * 0.985);
  g.bezierCurveTo(w * 0.34, h * 0.8, w * 0.5, h * 0.7, w + 80, h * 0.56);
  g.stroke();
  g.strokeStyle = '#efe7da';
  g.lineWidth = 7;
  g.setLineDash([42, 36]);
  g.beginPath();
  g.moveTo(-60, h * 0.985);
  g.bezierCurveTo(w * 0.34, h * 0.8, w * 0.5, h * 0.7, w + 80, h * 0.56); // та же линия, что у полотна дороги: разметка посередине
  g.stroke();
  g.setLineDash([]);
  // тёплые огни вдоль дороги — мягкие круги без чётких границ
  for (let i = 0; i < 110; i++) {
    const t = r();
    const x = w * (0.04 + t * 0.86), y = h * (0.93 - t * 0.38) + (r() - 0.35) * 110, rad = 14 + r() * 40;
    const col = ['255,170,70', '255,204,110', '232,120,50', '255,226,150'][Math.floor(r() * 4)];
    const grd = g.createRadialGradient(x, y, 0, x, y, rad);
    grd.addColorStop(0, `rgba(${col},0.95)`);
    grd.addColorStop(0.4, `rgba(${col},0.5)`);
    grd.addColorStop(1, `rgba(${col},0)`);
    g.fillStyle = grd;
    g.fillRect(x - rad, y - rad, rad * 2, rad * 2);
  }
  // зерно холста и виньетка
  g.save();
  g.setTransform(1, 0, 0, 1, 0, 0);
  noise(g, c.width, c.height, 14, 5);
  g.restore();
  const vg = g.createRadialGradient(w / 2, h / 2, h * 0.5, w / 2, h / 2, w * 0.62);
  vg.addColorStop(0, 'rgba(30,18,10,0)');
  vg.addColorStop(1, 'rgba(30,18,10,0.35)');
  g.fillStyle = vg;
  g.fillRect(0, 0, w, h);
  const t = toTex(c, { aniso: 8 });
  return t;
}

// Газон: зелёный шум с короткими травинками. Плитка бесшовная — травинки у края рисуются и с другой стороны.
export function grassTexture({ dry = false } = {}) {
  const S = 512;
  const [c, g] = mk(S, S);
  g.fillStyle = '#4d6a35';
  g.fillRect(0, 0, S, S);
  const r = rng(31);
  for (let i = 0; i < 46; i++) { // крупные пятна, чтобы плитка не читалась ровной заливкой
    const x = r() * S, y = r() * S, R = 40 + r() * 80, a = r() > 0.5 ? 'rgba(96,122,60,' : 'rgba(48,72,34,';
    for (const dx of [-S, 0, S]) for (const dy of [-S, 0, S]) {
      const grd = g.createRadialGradient(x + dx, y + dy, 0, x + dx, y + dy, R);
      grd.addColorStop(0, a + '0.35)');
      grd.addColorStop(1, a + '0)');
      g.fillStyle = grd;
      g.fillRect(x + dx - R, y + dy - R, R * 2, R * 2);
    }
  }
  g.lineWidth = 1.4;
  for (let i = 0; i < 5200; i++) {
    const x = r() * S, y = r() * S, a = r() * 6.28, l = 4 + r() * 7, t = r();
    g.strokeStyle = `rgba(${70 + t * 70 | 0},${98 + t * 66 | 0},${44 + t * 34 | 0},0.55)`;
    for (const dx of x < 12 ? [0, S] : x > S - 12 ? [0, -S] : [0]) for (const dy of y < 12 ? [0, S] : y > S - 12 ? [0, -S] : [0]) {
      g.beginPath();
      g.moveTo(x + dx, y + dy);
      g.lineTo(x + dx + Math.cos(a) * l, y + dy + Math.sin(a) * l);
      g.stroke();
    }
  }
  if (dry) { // зимний газон: выгоревшая трава и земля
    g.globalCompositeOperation = 'color';
    g.fillStyle = 'rgba(138,124,102,0.94)';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'soft-light';
    g.fillStyle = 'rgba(188,178,158,0.5)';
    g.fillRect(0, 0, S, S);
    g.globalCompositeOperation = 'source-over';
  }
  return toTex(c, { repeat: true });
}

// Пучок листвы на прозрачном фоне: карточки кроны уличных деревьев.
export function foliageTexture() {
  const S = 256;
  const [c, g] = mk(S, S);
  // прозрачное место тоже зелёное: иначе на мипмапах по краям листьев лезет чёрная кайма
  g.fillStyle = 'rgba(74,112,48,0.004)';
  g.fillRect(0, 0, S, S);
  const r = rng(57);
  for (let i = 0; i < 230; i++) {
    const a = r() * 6.28, d = Math.sqrt(r()) * 104, x = S / 2 + Math.cos(a) * d, y = S / 2 + Math.sin(a) * d;
    const t = i / 230, l = 11 + r() * 9;
    g.save();
    g.translate(x, y);
    g.rotate(r() * 6.28);
    g.fillStyle = `rgb(${74 + t * 58 + r() * 18 | 0},${112 + t * 62 + r() * 16 | 0},${46 + t * 26 | 0})`;
    g.beginPath();
    g.moveTo(0, -l);
    g.quadraticCurveTo(l * 0.62, -l * 0.1, 0, l);
    g.quadraticCurveTo(-l * 0.62, -l * 0.1, 0, -l);
    g.fill();
    g.restore();
  }
  return toTex(c, { aniso: 4 });
}
