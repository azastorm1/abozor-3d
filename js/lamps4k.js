// Фары и фонари машины «4K»: светятся сами детали (ходовые огни, линзы, отражатели, красные секции), вокруг — ореол и пятно на полу.
// Настоящих источников света не добавляем: новый источник заставил бы видеокарту пересобрать все материалы зала.
import * as THREE from 'three';
import { glowTexture } from './textures.js';
import { flare } from './flare.js';

// Чем светится деталь: [цвет, сила включённой, сила выключенной]
const GLOW = {
  drl: ['#f4f7ff', 3.4, 0.03], lampW: ['#fff6e6', 3.2, 0], lampclear: ['#fff6e6', 1.1, 0], reflector: ['#eaf1ff', 0.9, 0], lens: ['#ffffff', 0.7, 0],
  tail: ['#ff1a12', 1.5, 0], tail1: ['#ff1a12', 1.5, 0], lampred: ['#ff140e', 1.6, 0], lampR: ['#ff140e', 1.8, 0],
};
const FRONT = ['lampW', 'drl', 'lens', 'reflector', 'lampclear'], REAR = ['tail1', 'tail', 'lampred', 'lampR'];
let glow = null;

export function createLamps(car, spec, { pool = true } = {}) {
  const L = spec.L, W = spec.W, group = new THREE.Group(), mats = [], was = [];
  const moto = L < 3, root = car.group;
  glow ??= glowTexture();
  for (const m of car.mats) {
    const g = GLOW[m.userData.k4];
    if (!g) continue;
    mats.push([m, ...g]);
    was.push([m, m.emissive.clone(), m.emissiveIntensity]);
  }
  // Где фары и фонари: середина их деталей с каждой стороны
  root.updateMatrixWorld(true);
  const inv = root.matrixWorld.clone().invert(), M = new THREE.Matrix4(), v = new THREE.Vector3();
  const spot = (names, dir, side) => {
    for (const name of names) {
      const b = new THREE.Box3();
      car.scene.traverse((o) => {
        if (!o.isMesh || o.material.userData.k4 !== name) return;
        const pos = o.geometry.attributes.position;
        M.multiplyMatrices(inv, o.matrixWorld);
        for (let i = 0; i < pos.count; i += 3) { v.fromBufferAttribute(pos, i).applyMatrix4(M); if (v.x * dir > L * (moto ? 0.12 : 0.3) && (moto || v.z * side > W * 0.2) && v.y > spec.H * 0.2 && v.y < spec.H * (moto ? 0.95 : 0.75)) b.expandByPoint(v); }
      });
      if (!b.isEmpty()) return new THREE.Vector3(dir > 0 ? b.max.x : b.min.x, (b.min.y + b.max.y) / 2, moto ? 0 : (b.min.z + b.max.z) / 2);
    }
    return new THREE.Vector3(dir * L * 0.47, spec.H * 0.45, moto ? 0 : side * W * 0.36);
  };
  const sprite = (color, size, dir) => { const s = new THREE.Sprite(flare(new THREE.SpriteMaterial({ map: glow, color, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }), dir)); s.scale.setScalar(size); group.add(s); return s; };
  const heads = [], tails = [];
  for (const side of moto ? [0] : [-1, 1]) {
    const h = sprite(0xdfe9ff, moto ? 0.55 : 0.8, 1), t = sprite(0xff2015, moto ? 0.3 : 0.55, -1);
    h.position.copy(spot(FRONT, 1, side)).x += 0.05;
    t.position.copy(spot(REAR, -1, side)).x -= 0.05;
    heads.push(h); tails.push(t);
  }
  let floor = null;
  if (pool) {
    floor = new THREE.Mesh(new THREE.PlaneGeometry(5.6, 4.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glow, color: 0xdfe8ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    floor.position.set(L / 2 + 1.9, 0.02, 0);
    floor.renderOrder = 3;
    group.add(floor);
  }
  root.add(group);
  let on = null, stop = null, dark = 0;
  return {
    group, get on() { return !!on; },
    // lit — включены ли, night — насколько темно вокруг (0…1), brake — стоп-сигналы
    set(lit, night = dark, brake = false) {
      if (lit === on && Math.abs(night - dark) < 0.02 && brake === stop) return false;
      on = lit; dark = night; stop = brake;
      for (const [m, color, yes, no] of mats) {
        const red = color.startsWith('#ff1');
        m.emissive.set(color);
        m.emissiveIntensity = red && brake ? yes * 2.2 : lit ? yes * (red ? 0.8 : 1) : no;
      }
      for (const s of heads) { s.material.opacity = lit ? 0.4 + 0.45 * night : 0; s.visible = lit; }
      for (const s of tails) { s.material.opacity = brake ? 0.85 : lit ? 0.22 + 0.25 * night : 0; s.visible = lit || brake; }
      if (floor) { floor.material.opacity = lit ? 0.16 + 0.4 * night : 0; floor.visible = lit; }
      return true;
    },
    dispose() {
      group.removeFromParent();
      for (const [m, c, k] of was) { m.emissive.copy(c); m.emissiveIntensity = k; }
      for (const s of [...heads, ...tails]) s.material.dispose();
      floor?.geometry.dispose();
      floor?.material.dispose();
    },
  };
}
