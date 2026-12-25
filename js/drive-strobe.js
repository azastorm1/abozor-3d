// Синие мигалки в облицовке: две пары в решётке, две лампы с полосой внизу бампера, узкие полосы по бокам — как на фото клиента.
// Места ищем лучами по самой модели, поэтому лампы стоят на поверхности у любой машины. Настоящих источников света нет:
// новый источник заставил бы видеокарту пересобрать все материалы улицы.
import * as THREE from 'three';

export function buildStrobes(root, spec, glowMap) {
  const L = spec.L, W = spec.W, H = spec.H, moto = L < 3, group = new THREE.Group();
  root.updateMatrixWorld(true);
  // Карта «насколько вперёд выступает нос» по клеткам 1 см: рисуем в неё все грани передка один раз (лучи по сотням тысяч граней шли секундами).
  const C = 0.01, nw = Math.ceil(W * 1.1 / C), nh = Math.ceil(H * 0.8 / C), depth = new Float32Array(nw * nh).fill(-Infinity);
  const M = new THREE.Matrix4(), v = new THREE.Vector3(), inv = root.matrixWorld.clone().invert();
  root.traverse((o) => {
    if (!o.isMesh || o.name === 'shadow') return;
    const pos = o.geometry.attributes.position, idx = o.geometry.index, n = idx ? idx.count : pos.count, P = new Float32Array(pos.count * 3);
    M.multiplyMatrices(inv, o.matrixWorld);
    for (let i = 0; i < pos.count; i++) v.fromBufferAttribute(pos, i).applyMatrix4(M).toArray(P, i * 3);
    for (let t = 0; t < n; t += 3) {
      const a = (idx ? idx.getX(t) : t) * 3, b = (idx ? idx.getX(t + 1) : t + 1) * 3, c = (idx ? idx.getX(t + 2) : t + 2) * 3;
      if (P[a] < L * 0.25 || P[b] < L * 0.25 || P[c] < L * 0.25) continue;
      const u = [a, b, c].map((k) => [(P[k + 2] + W * 0.55) / C, P[k + 1] / C, P[k]]);
      const [A, B, D] = u, area = (B[0] - A[0]) * (D[1] - A[1]) - (D[0] - A[0]) * (B[1] - A[1]);
      for (const q of u) { const i = Math.floor(q[0]), j = Math.floor(q[1]); if (i >= 0 && j >= 0 && i < nw && j < nh) depth[j * nw + i] = Math.max(depth[j * nw + i], q[2]); }
      if (Math.abs(area) < 0.5) continue;
      const i0 = Math.max(0, Math.ceil(Math.min(A[0], B[0], D[0]) - 0.5)), i1 = Math.min(nw - 1, Math.floor(Math.max(A[0], B[0], D[0]) - 0.5));
      for (let j = Math.max(0, Math.ceil(Math.min(A[1], B[1], D[1]) - 0.5)), e = Math.min(nh - 1, Math.floor(Math.max(A[1], B[1], D[1]) - 0.5)); j <= e; j++) for (let i = i0; i <= i1; i++) {
        const x = i + 0.5, y = j + 0.5, w1 = ((x - A[0]) * (D[1] - A[1]) - (D[0] - A[0]) * (y - A[1])) / area, w2 = ((B[0] - A[0]) * (y - A[1]) - (x - A[0]) * (B[1] - A[1])) / area;
        if (w1 < 0 || w2 < 0 || w1 + w2 > 1) continue;
        const z = A[2] + (B[2] - A[2]) * w1 + (D[2] - A[2]) * w2;
        if (z > depth[j * nw + i]) depth[j * nw + i] = z;
      }
    }
  });
  // Самая передняя точка кузова около (y, z): в решётке между рёбрами — пустота.
  const front = (y, z, dy, dz) => {
    let x = -Infinity;
    for (let j = Math.floor((y - dy) / C); j <= (y + dy) / C; j++) for (let i = Math.floor((z - dz + W * 0.55) / C); i <= (z + dz + W * 0.55) / C; i++) if (i >= 0 && j >= 0 && i < nw && j < nh) x = Math.max(x, depth[j * nw + i]);
    return x;
  };
  const mats = [0, 1].map(() => new THREE.MeshBasicMaterial({ color: 0x000000, toneMapped: false }));
  const halos = [0, 1].map(() => new THREE.SpriteMaterial({ map: glowMap, color: 0x2a5cff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
  const housing = new THREE.MeshStandardMaterial({ color: 0x0b0d12, roughness: 0.35, metalness: 0.4 });
  const lamp = (side, y, z, w, h, glow) => {
    const xa = front(y, z - w * 0.4, h * 0.6, 0.01), xb = front(y, z + w * 0.4, h * 0.6, 0.01);
    if (!Number.isFinite(xa) || !Number.isFinite(xb)) return;
    const turn = THREE.MathUtils.clamp(Math.atan2(xa - xb, w * 0.8), -1.1, 1.1), g = new THREE.Group();
    g.position.set(Math.max((xa + xb) / 2, front(y, z, h * 0.6, 0.01)) - 0.004, y, z);
    g.rotation.y = -turn;
    const shell = new THREE.Mesh(new THREE.BoxGeometry(0.018, h + 0.012, w + 0.012), housing), face = new THREE.Mesh(new THREE.BoxGeometry(0.012, h, w), mats[side]);
    face.position.x = 0.007;
    g.add(shell, face);
    if (glow) {
      const s = new THREE.Sprite(halos[side]);
      s.position.x = 0.07;
      s.scale.set(glow, glow * 0.8, 1);
      g.add(s);
    }
    group.add(g);
  };
  if (moto) for (const s of [-1, 1]) lamp(s < 0 ? 0 : 1, H * 0.62, s * 0.13, 0.05, 0.05, 0.5);
  else {
    const gy = H * (H > 1.62 ? 0.5 : 0.42), by = H * (H > 1.62 ? 0.27 : 0.2);
    for (const s of [-1, 1]) {
      const k = s < 0 ? 0 : 1;
      lamp(k, gy + 0.03, s * W * 0.115, 0.15, 0.022, 0.62);
      lamp(k, gy - 0.045, s * W * 0.16, 0.15, 0.022, 0.62);
      lamp(k, by, s * W * 0.27, 0.2, 0.034, 0.95);
      lamp(1 - k, by + 0.09, s * W * 0.445, 0.024, 0.13, 0.4);
    }
    for (const z of [-0.12, 0.12]) lamp(z < 0 ? 0 : 1, by, z * W * 0.62, W * 0.1, 0.014, 0);
  }
  const pools = [0, 1].map((k) => { // синий свет на земле перед машиной
    const m = new THREE.Mesh(new THREE.PlaneGeometry(7.5, 5.2).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: glowMap, color: 0x1e50ff, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false }));
    m.position.set(L / 2 + 1.3, 0.045 + k * 0.002, (k ? 1 : -1) * W * 0.42);
    m.renderOrder = 3;
    return m;
  });
  group.visible = false;
  pools.forEach((p) => (p.visible = false));
  let on = false, time = 0;
  // Рисунок вспышек: слева три коротких, справа три коротких, потом обе стороны вместе.
  const flash = (t, side) => {
    const c = t % 1.9;
    if (c < 1.44) { const h = c % 0.72, q = side ? h - 0.36 : h; return q >= 0 && q < 0.3 && q % 0.1 < 0.058 ? 1 : 0; }
    return (c - 1.44) % 0.15 < 0.08 ? 1 : 0;
  };
  return {
    group, pools,
    get on() { return on; },
    set(v) { on = v; time = 0; group.visible = on; pools.forEach((p) => (p.visible = on)); },
    tick(dt, night) {
      if (!on) return;
      time += dt;
      for (const k of [0, 1]) {
        const f = flash(time, k);
        mats[k].color.setRGB(0.015 + 0.13 * f, 0.03 + 0.3 * f, 0.13 + 0.95 * f);
        halos[k].opacity = f;
        pools[k].material.opacity = f * (0.22 + 0.55 * night);
      }
    },
    dispose() { for (const m of [...mats, ...halos, housing, ...pools.map((p) => p.material)]) m.dispose(); group.traverse((o) => o.geometry && !o.isSprite && o.geometry.dispose()); pools.forEach((p) => p.geometry.dispose()); },
  };
}
