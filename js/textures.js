// Процедурные текстуры (canvas): бетон, дерево, ковёр, вывески, номера, панно.
import * as THREE from 'three';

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
  const r = rng(seed);
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  for (let i = 0; i < d.length; i += 4) {
    const n = (r() - 0.5) * amount;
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
  g.fillStyle = '#fbfbfb';
  g.fillRect(0, 0, 512, 112);
  g.strokeStyle = '#9a9a9a';
  g.lineWidth = 4;
  g.strokeRect(4, 4, 504, 104);
  drawLogo(g, 34, 30, 52, RED);
  g.fillStyle = '#2b2d31';
  g.font = `700 46px ${FONT}`;
  g.textBaseline = 'middle';
  g.fillText('Abozor Premium', 112, 60);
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

export function blobTexture() {
  const [c, g] = mk(256, 256);
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, 'rgba(0,0,0,0.8)');
  grd.addColorStop(0.55, 'rgba(0,0,0,0.5)');
  grd.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 256, 256);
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
export function windowsTexture(seed = 1, { base = '#cbbfa9', win = '#3f4a55' } = {}) {
  const [c, g] = mk(256, 512);
  g.fillStyle = base;
  g.fillRect(0, 0, 256, 512);
  const r = rng(seed);
  for (let y = 12; y < 512; y += 32) {
    for (let x = 10; x < 256; x += 30) {
      g.fillStyle = r() > 0.85 ? '#9fb4c4' : win;
      g.fillRect(x, y, 18, 20);
    }
  }
  return toTex(c, { repeat: true });
}

// Небо: k = 0 — день, k = 1 — вечер (синий час с тёплой полосой у горизонта). Между ними плавный переход.
// У текстуры есть метод userData.paint(k): перерисовать небо, пока идёт смена дня и вечера.
const SKY_STOPS = [0, 0.3, 0.44, 0.5, 0.52, 1];
const SKY_DAY = ['#3f78bf', '#6d9fd3', '#a9c9e5', '#d6e4ef', '#c9c7c0', '#7d7b77'];
const SKY_EVE = ['#0b1838', '#1c3566', '#5a5f94', '#f0a47a', '#2a2a30', '#111216'];
const hexRGB = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
function paintSky(g, k) {
  const grd = g.createLinearGradient(0, 0, 0, 512);
  SKY_STOPS.forEach((s, i) => {
    const a = hexRGB(SKY_DAY[i]), b = hexRGB(SKY_EVE[i]);
    grd.addColorStop(s, `rgb(${a.map((v, j) => Math.round(v + (b[j] - v) * k)).join(',')})`);
  });
  g.fillStyle = grd;
  g.fillRect(0, 0, 16, 512);
}
export function skyTexture(k = 0) {
  const [c, g] = mk(16, 512);
  paintSky(g, k);
  const tex = toTex(c);
  tex.userData.paint = (kk) => {
    paintSky(g, kk);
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
