// Ворота и дверь в восточной стене зала и два помещения за ними (Toyota Service и Toyota Salon).
// Помещения стоят далеко в стороне от зала: из зала их не видно, переход — через короткое затемнение (main.js).
// Пока это заготовки: обстановку и машины нужно переделать по фотографиям настоящих сервиса и салона.
import * as THREE from 'three';
import * as T from './textures.js';
import { HALL, PORTALS, ROOMS } from './layout.js';

const std = (color, roughness = 0.8, metalness = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness, metalness, ...extra });

function canvasTexture(w, h, paint) {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  paint(c.getContext('2d'), w, h);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// Что «видно» в открытом проёме: намёк на помещение за ним.
const glimpse = {
  service: () => canvasTexture(512, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#17191c');
    bg.addColorStop(0.62, '#5a5e64');
    bg.addColorStop(0.63, '#3a3c40');
    bg.addColorStop(1, '#6a6d72');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#eef4ff';
    for (let i = 0; i < 4; i++) g.fillRect(40 + i * 120, 70, 70, 8);
    g.strokeStyle = '#d9b23a';
    g.lineWidth = 7;
    for (const x of [-60, 150, 362, 572]) { g.beginPath(); g.moveTo(256 + (x - 256) * 0.45, h * 0.63); g.lineTo(x, h); g.stroke(); }
    g.fillStyle = '#b5232c';
    g.fillRect(56, 250, 88, 72);
    g.fillRect(368, 250, 88, 72);
  }),
  salon: () => canvasTexture(384, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#fbfaf7');
    bg.addColorStop(0.66, '#e3e0da');
    bg.addColorStop(0.67, '#bdb9b2');
    bg.addColorStop(1, '#d6d2cc');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#c8102e';
    g.fillRect(0, 92, w, 22);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 3; i++) g.fillRect(40 + i * 120, 34, 66, 10);
  }),
  hall: () => canvasTexture(512, 512, (g, w, h) => {
    const bg = g.createLinearGradient(0, 0, 0, h);
    bg.addColorStop(0, '#0b0c0e');
    bg.addColorStop(0.65, '#3a3d42');
    bg.addColorStop(0.66, '#26272a');
    bg.addColorStop(1, '#55575b');
    g.fillStyle = bg;
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ffffff';
    for (let i = 0; i < 9; i++) g.fillRect(20 + (i % 3) * 180 + (i % 2) * 40, 30 + Math.floor(i / 3) * 62, 74, 6);
  }),
};

export function buildPortals(scene, { buildCar }) {
  const colliders = [];
  const hotspots = [];
  const picks = [];
  const cars = []; // машины в помещениях: модели подставит общий загрузчик в main.js
  const leaves = []; // всё, что открывается
  const groups = { hall: new THREE.Group() };
  scene.add(groups.hall);

  const mesh = (geo, m, x, y, z, parent) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const box = (w, h, d, m, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  const plane = (w, h, m, x, y, z, parent, rx = 0, ry = 0) => {
    const o = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z, parent);
    o.rotation.set(rx, ry, 0);
    return o;
  };

  const frameMat = std(0x141518, 0.45, 0.6);
  const headMat = std(0x26282c, 0.6, 0.4);
  const lampOn = new THREE.MeshBasicMaterial({ color: 0xffa22e, toneMapped: false });

  // Проём на стене. Местные оси: x — вдоль стены, y — вверх, z — от стены в помещение. Всё не ближе 2 см к стене.
  //   space — где стоит, to — куда ведёт ('hall' — обратно в зал).
  function doorway({ space, to, kind, wallX, inward, z0, z1, h, label }) {
    const w = z1 - z0, zc = (z0 + z1) / 2;
    const g = new THREE.Group();
    g.position.set(wallX, 0, zc);
    g.rotation.y = inward < 0 ? -Math.PI / 2 : Math.PI / 2;
    groups[space].add(g);
    const pick = { type: 'portal', to };

    plane(w, h, new THREE.MeshBasicMaterial({ map: glimpse[to]() }), 0, h / 2, 0.03, g);
    const headH = kind === 'gate' ? 0.5 : 0.2;
    for (const s of [-1, 1]) box(0.16, h, 0.14, frameMat, s * (w / 2 + 0.08), h / 2, 0.09, g);
    box(w + 0.32, headH, kind === 'gate' ? 0.34 : 0.16, headMat, 0, h + headH / 2, kind === 'gate' ? 0.19 : 0.1, g);

    const sw = Math.min(Math.max(w + 0.3, 2.6), 3.8);
    const sign = new THREE.MeshBasicMaterial({ map: T.textSignTexture(label.toUpperCase(), { w: 1024, h: 160, size: 74, spacing: 8 }) });
    const signY = h + headH + 0.38, signZ = 0.06;
    box(sw + 0.08, sw * (160 / 1024) + 0.08, 0.05, frameMat, 0, signY, signZ - 0.01, g);
    plane(sw, sw * (160 / 1024), sign, 0, signY, signZ + 0.03, g);

    const d = { space, kind, x: wallX, z: zc, open: 0, reach: kind === 'gate' ? 6.5 : 4, lamp: null };
    if (kind === 'gate') {
      // секционные электрические ворота: полотно уезжает вверх, под перемычку
      const slats = canvasTexture(64, 128, (c, cw, ch) => {
        c.fillStyle = '#b9bdc3';
        c.fillRect(0, 0, cw, ch);
        for (let y = 0; y < ch; y += 32) {
          c.fillStyle = '#e4e7ea';
          c.fillRect(0, y + 2, cw, 9);
          c.fillStyle = '#6b7076';
          c.fillRect(0, y + 28, cw, 4);
        }
      });
      slats.wrapS = slats.wrapT = THREE.RepeatWrapping;
      const rows = h / 1.2;
      slats.repeat.set(1, rows);
      const panel = plane(w, h, std(0xffffff, 0.45, 0.45, { map: slats }), 0, h / 2, 0.09, g);
      panel.userData.pick = pick;
      picks.push(panel);
      d.apply = (k) => {
        const s = 1 - 0.93 * k;
        panel.scale.y = s;
        panel.position.y = h - (h * s) / 2;
        slats.repeat.y = rows * s;
      };
      // пульт с двумя кнопками и проблесковая лампа
      box(0.24, 0.36, 0.08, headMat, w / 2 + 0.5, 1.35, 0.06, g);
      for (const [y, c] of [[1.43, 0x2fbf5b], [1.27, 0xd33a3a]]) {
        const b = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.04, 16), std(c, 0.4), w / 2 + 0.5, y, 0.115, g);
        b.rotation.x = Math.PI / 2;
      }
      d.lamp = mesh(new THREE.SphereGeometry(0.09, 12, 8), lampOn, w / 2 + 0.3, h + 0.25, 0.16, g);
      d.lamp.visible = false;
    } else {
      // стеклянная раздвижная дверь
      const glass = std(0xcfdbe2, 0.1, 0.5, { transparent: true, opacity: 0.5, depthWrite: false });
      const pair = [-1, 1].map((s) => {
        const leaf = new THREE.Group();
        const lw = w / 2 - 0.01;
        const pane = box(lw, h - 0.06, 0.02, glass, 0, (h - 0.06) / 2, 0, leaf);
        pane.userData.pick = pick;
        picks.push(pane);
        for (const e of [-1, 1]) box(0.045, h - 0.06, 0.04, frameMat, e * (lw / 2 - 0.022), (h - 0.06) / 2, 0, leaf);
        box(lw, 0.09, 0.04, frameMat, 0, 0.045, 0, leaf);
        box(0.03, 0.5, 0.07, headMat, -s * (lw / 2 - 0.13), 1.1, 0.02, leaf);
        leaf.position.set((s * w) / 4, 0, 0.09);
        g.add(leaf);
        return { leaf, s };
      });
      d.apply = (k) => {
        for (const { leaf, s } of pair) leaf.position.x = s * (w / 4 + k * (w / 2 - 0.12));
      };
    }
    leaves.push(d);
    hotspots.push({ type: 'portal', to, name: to === 'hall' ? `← ${label}` : label, pos: new THREE.Vector3(wallX + inward * 0.35, h + headH + 1.0, zc) });
  }

  // Двери в зале
  for (const p of PORTALS) doorway({ space: 'hall', to: p.id, kind: p.kind, wallX: HALL.maxX, inward: -1, z0: p.z0, z1: p.z1, h: p.h, label: p.title });

  // ---------- Помещения ----------
  const solid = (x, z, hx, hz, h) => colliders.push({ type: 'box', x, z, hx, hz, rot: 0, h });
  const ledMat = new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false });
  const ceilMat = std(0x1c1e22, 0.95);

  function room(id, { floor, floorRough, wall }) {
    const R = ROOMS[id], W = R.maxX - R.minX, D = R.maxZ - R.minZ, cx = (R.minX + R.maxX) / 2, cz = (R.minZ + R.maxZ) / 2;
    const g = (groups[id] = new THREE.Group());
    g.visible = false;
    scene.add(g);
    const wallMat = std(wall, 0.92);
    plane(W, D, std(floor, floorRough, 0.15), cx, 0, cz, g, -Math.PI / 2);
    plane(W, R.H, wallMat, cx, R.H / 2, R.minZ, g);
    plane(W, R.H, wallMat, cx, R.H / 2, R.maxZ, g, 0, Math.PI);
    plane(D, R.H, wallMat, R.minX, R.H / 2, cz, g, 0, Math.PI / 2);
    plane(D, R.H, wallMat, R.maxX, R.H / 2, cz, g, 0, -Math.PI / 2);
    plane(W, D, ceilMat, cx, R.H, cz, g, Math.PI / 2);
    for (let z = R.minZ + 2; z < R.maxZ - 1; z += 3.2) box(W - 3, 0.04, 0.14, ledMat, cx, R.H - 0.04, z, g);
    const p = PORTALS.find((q) => q.id === id);
    doorway({ space: id, to: 'hall', kind: p.kind, wallX: R.minX, inward: 1, z0: R.back.z0, z1: R.back.z1, h: R.back.h, label: 'Abozor Premium' });
    // большая вывеска на дальней стене
    const sign = new THREE.MeshBasicMaterial({ map: T.textSignTexture(p.title.toUpperCase(), { w: 1024, h: 160, size: 86, spacing: 12 }) });
    plane(8, 1.25, sign, R.maxX - 0.04, R.H - 1.3, cz, g, 0, -Math.PI / 2);
    return { g, R, cx, cz, W, D };
  }

  function car(g, id, hex, L, W, x, z, heading, y = 0) {
    const spec = { type: 'sedan', style: 'generic', L, W, H: 1.45, colors: [{ hex }] };
    const root = buildCar(spec);
    root.position.set(x, y, z);
    root.rotation.y = heading - Math.PI / 2;
    g.add(root);
    cars.push({ spec, root, model: id, sky: false });
    // столкновение — прямоугольник по осям вокруг повёрнутой машины
    const c = Math.abs(Math.sin(heading)), s = Math.abs(Math.cos(heading));
    solid(x, z, (L * c + W * s) / 2, (L * s + W * c) / 2, 1.6 + y);
  }

  // Салон: светлый пол, красная полоса, три машины, стойка администратора
  {
    const { g, R, cz, D } = room('salon', { floor: 0xc9c6c0, floorRough: 0.14, wall: 0xe4e2de });
    plane(D, 0.3, std(0xc8102e, 0.5), R.maxX - 0.03, 2.55, cz, g, 0, -Math.PI / 2);
    car(g, 'camry', '#f2f2f0', 4.89, 1.84, R.minX + 8.6, -3.4, -1.15);
    car(g, 'bz4x', '#9fa3a8', 4.69, 1.86, R.minX + 8.6, -10.6, -1.95);
    car(g, 'camry', '#7a1f24', 4.63, 1.78, R.minX + 15.0, -7.0, -Math.PI / 2);
    const desk = std(0xf6f5f2, 0.4);
    box(2.4, 1.05, 0.8, desk, R.minX + 4.0, 0.525, R.minZ + 1.6, g);
    box(2.42, 0.1, 0.82, std(0xc8102e, 0.45), R.minX + 4.0, 0.8, R.minZ + 1.6, g);
    solid(R.minX + 4.0, R.minZ + 1.6, 1.2, 0.4, 1.1);
  }

  // Сервис: серый пол, разметка постов, два подъёмника (на одном машина), шкафы с инструментом и стопки шин
  {
    const { g, R } = room('service', { floor: 0x55585d, floorRough: 0.45, wall: 0x8e9298 });
    const yellow = new THREE.MeshBasicMaterial({ color: 0xd9a92b });
    const post = std(0xc8102e, 0.5, 0.3);
    const steel = std(0x2a2c30, 0.4, 0.7);
    for (const z of [-4.4, -13.6]) {
      const x = R.minX + 10;
      for (const s of [-1, 1]) {
        box(6.4, 0.012, 0.12, yellow, x, 0.012, z + s * 2.3, g);
        box(0.12, 0.012, 4.72, yellow, x + s * 3.2, 0.012, z, g);
        box(0.28, 3.4, 0.28, post, x, 1.7, z + s * 1.45, g);
        solid(x, z + s * 1.45, 0.16, 0.16, 3.4);
      }
      const armY = z === -4.4 ? 1.62 : 0.14;
      for (const s of [-1, 1]) for (const e of [-1, 1]) box(1.5, 0.09, 0.14, steel, x + e * 0.75, armY, z + s * 0.75, g);
      for (const s of [-1, 1]) box(0.14, 0.09, 0.8, steel, x, armY, z + s * 1.05, g);
    }
    car(g, 'camry', '#e9e9e7', 4.89, 1.84, R.minX + 10, -4.4, Math.PI / 2, 1.66);
    const cab = std(0xb5232c, 0.45, 0.35);
    for (let z = R.minZ + 2; z <= R.maxZ - 2; z += 1.5) {
      box(0.6, 1.1, 1.3, cab, R.maxX - 0.42, 0.55, z, g);
      box(0.64, 0.05, 1.34, steel, R.maxX - 0.42, 1.125, z, g);
    }
    solid(R.maxX - 0.42, (R.minZ + R.maxZ) / 2, 0.34, (R.maxZ - R.minZ) / 2 - 1.3, 1.15);
    const tyre = std(0x151517, 0.9);
    for (const x of [R.minX + 15.5, R.minX + 16.6, R.minX + 17.7]) {
      for (let k = 0; k < 4; k++) {
        const t = mesh(new THREE.TorusGeometry(0.3, 0.13, 10, 24), tyre, x, 0.14 + k * 0.25, R.minZ + 0.7, g);
        t.rotation.x = Math.PI / 2;
      }
      solid(x, R.minZ + 0.7, 0.45, 0.45, 1.1);
    }
    box(3.4, 0.08, 0.8, steel, R.minX + 5.5, 0.92, R.minZ + 0.5, g);
    for (const s of [-1.6, 1.6]) box(0.08, 0.9, 0.7, steel, R.minX + 5.5 + s, 0.45, R.minZ + 0.5, g);
    solid(R.minX + 5.5, R.minZ + 0.5, 1.7, 0.4, 0.96);
  }

  return {
    colliders,
    hotspots,
    picks,
    cars,
    doors: leaves,
    // показывать только то помещение, где стоит посетитель (и проёмы зала — когда он в зале)
    show(space) {
      for (const [id, g] of Object.entries(groups)) g.visible = id === space;
    },
    update(dt, time, cam, space) {
      for (const d of leaves) {
        if (d.space !== space) continue;
        const target = Math.hypot(cam.x - d.x, cam.z - d.z) < d.reach ? 1 : 0;
        const before = d.open;
        d.open += (target - d.open) * Math.min(1, dt * 2.4);
        if (Math.abs(target - d.open) < 0.002) d.open = target;
        if (d.open !== before) d.apply(d.open);
        if (d.lamp) d.lamp.visible = d.open !== before && time % 0.5 < 0.25;
      }
    },
  };
}
