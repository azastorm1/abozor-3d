// Здание салона Abozor Premium по фотографиям: фасад, зал, VIP-зона,
// кабинеты Sales Manager, лаунж, уголок классики и улица перед входом.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import * as T from './textures.js';
import { ZONES } from './layout.js';

export const HALL = { minX: -24, maxX: 24, minZ: -28, maxZ: 0, H: 6 };

export { ZONES };

const FloorShader = {
  name: 'FloorShader',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    tMap: { value: null },
    repeat: { value: new THREE.Vector2(8, 4.7) },
    baseMul: { value: 0.46 },
    reflMul: { value: 0.36 },
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec2 vUv2;
    #include <common>
    #include <logdepthbuf_pars_vertex>
    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vUv2 = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      #include <logdepthbuf_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform sampler2D tMap;
    uniform vec2 repeat;
    uniform float baseMul;
    uniform float reflMul;
    varying vec4 vUv;
    varying vec2 vUv2;
    #include <logdepthbuf_pars_fragment>
    void main() {
      #include <logdepthbuf_fragment>
      vec3 base = texture2D(tMap, vUv2 * repeat).rgb;
      vec2 uv = vUv.xy / vUv.w;
      vec3 r = vec3(0.0);
      float ws = 0.0;
      for (int i = -4; i <= 4; i++) {
        float w = 1.0 - abs(float(i)) / 5.0;
        r += texture2D(tDiffuse, uv + vec2(float(i) * 0.0006, float(i) * 0.0032)).rgb * w;
        ws += w;
      }
      r /= ws;
      vec3 col = base * baseMul + r * color * reflMul * (0.7 + 0.6 * base.g);
      gl_FragColor = vec4(col, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
};

export function buildShowroom(scene, renderer, { mobile, skyEnv }) {
  const colliders = [];
  const anims = [];
  const group = new THREE.Group();
  scene.add(group);

  const std = (color, rough = 0.85, metal = 0, extra = {}) => new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal, ...extra });
  const mat = {
    wall: std(0x4a4d52, 0.9),
    wallDark: std(0x2c2e32, 0.85),
    ceiling: std(0x141518, 0.95),
    beam: std(0x1b1c1f, 0.6, 0.4),
    column: std(0x3b3e43, 0.7),
    white: std(0xf0f0ee, 0.5),
    led: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    ledCool: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.88, 1.2), toneMapped: false }),
    frame: std(0x17181b, 0.4, 0.6),
    glassOut: new THREE.MeshStandardMaterial({ color: 0x1d2a33, metalness: 0.9, roughness: 0.04, transparent: true, opacity: 0.38, depthWrite: false, envMap: skyEnv, envMapIntensity: 1.2 }),
    glassIn: new THREE.MeshStandardMaterial({ color: 0x9aa8b3, metalness: 0.5, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.BackSide }),
    glassOffice: new THREE.MeshStandardMaterial({ color: 0xa8b4bd, metalness: 0.4, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide }),
    sofa: std(0xe9e6e0, 0.95),
    deskTop: std(0xf4f4f2, 0.35),
    desk: std(0x1a1b1e, 0.45, 0.3),
    plant: std(0x2f5a32, 0.9),
    pot: std(0xd9d6cf, 0.6),
    podium: std(0x121315, 0.22, 0.5),
    cladding: std(0x3d4146, 0.7, 0.2),
    band: std(0xb9b6b0, 0.75),
    roof: std(0x2a2c30, 0.9),
  };

  const mesh = (geo, m, x = 0, y = 0, z = 0, parent = group) => {
    const o = new THREE.Mesh(geo, m);
    o.position.set(x, y, z);
    parent.add(o);
    return o;
  };
  const box = (w, h, d, m, x, y, z, parent) => mesh(new THREE.BoxGeometry(w, h, d), m, x, y, z, parent);
  const planeAt = (w, h, m, x, y, z, rx = 0, ry = 0) => {
    const o = mesh(new THREE.PlaneGeometry(w, h), m, x, y, z);
    o.rotation.set(rx, ry, 0);
    return o;
  };
  // h — высота предмета, м (камера в перелёте проходит выше него); kind — что это, для схемы зала.
  const solid = (cx, cz, hx, hz, rot = 0, extra = {}) => colliders.push({ type: 'box', x: cx, z: cz, hx, hz, rot, ...extra });

  const { minX, maxX, minZ, maxZ, H } = HALL;
  const W = maxX - minX, D = maxZ - minZ, cz = (minZ + maxZ) / 2;

  // ---------- Пол зала: полированный бетон с размытым отражением ----------
  const rw = Math.round(Math.min(window.innerWidth * Math.min(devicePixelRatio, 1.5), mobile ? 900 : 1600) * 0.6);
  const rh = Math.round(rw * (window.innerHeight / window.innerWidth));
  const floor = new Reflector(new THREE.PlaneGeometry(W, D), {
    shader: FloorShader, textureWidth: rw, textureHeight: rh, clipBias: 0.003, color: 0xffffff, multisample: mobile ? 0 : 4,
  });
  floor.material.uniforms.tMap.value = T.concreteTexture();
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, cz);
  group.add(floor);

  // ---------- Стены, потолок, балки ----------
  planeAt(W, H, mat.wall, 0, H / 2, minZ, 0, 0);
  planeAt(D, H, mat.wall, minX, H / 2, cz, 0, Math.PI / 2);
  planeAt(D, H, mat.wall, maxX, H / 2, cz, 0, -Math.PI / 2);
  planeAt(W, D, mat.ceiling, 0, H, cz, Math.PI / 2, 0);
  for (let x = -16; x <= 16; x += 8) box(0.3, 0.45, D, mat.beam, x, H - 0.23, cz);
  box(W, 0.45, 0.3, mat.beam, 0, H - 0.23, -14);

  // LED-линии на потолке (как на фото: диагональные полосы рядами)
  const ledGeo = new THREE.BoxGeometry(0.07, 0.03, 1.6);
  const spots = [];
  for (let z = -26.5; z <= -1.2; z += 2.1) {
    const row = Math.round((z + 26.5) / 2.1);
    for (let x = -22.5; x <= 22.5; x += 2.6) {
      const xx = x + (row % 2) * 1.3;
      if (xx > 22.8) continue;
      if (Math.abs(xx) < 10.3 && z < -14.6) continue; // над VIP — натяжной потолок
      if (Math.abs(xx) < 2.6 && z < -10) continue; // шевроны перед VIP
      if (xx > 13.8 && z < -16.2) continue; // уголок классики
      spots.push([xx, z]);
    }
  }
  const leds = new THREE.InstancedMesh(ledGeo, mat.led, spots.length);
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), s1 = new THREE.Vector3(1, 1, 1);
  spots.forEach(([x, z], i) => {
    q.setFromEuler(e.set(0, 0.62, 0));
    m4.compose(new THREE.Vector3(x, H - 0.03, z), q, s1);
    leds.setMatrixAt(i, m4);
  });
  group.add(leds);

  // Белые светящиеся панели на потолке зала
  const cloud = new THREE.MeshBasicMaterial({ map: T.cloudTexture(), color: 0xdedede });
  for (const [x, z] of [[-14, -6], [14, -6]]) {
    planeAt(8, 4.6, cloud, x, H - 0.12, z, Math.PI / 2, 0);
    box(8.3, 0.12, 4.9, mat.frame, x, H - 0.1, z);
  }

  // ---------- Витраж фасада (изнутри) и колонны ----------
  const doorHalf = 1.9, doorH = 3.2;
  const glassSegs = [
    [minX, -doorHalf, 0, H],
    [doorHalf, maxX, 0, H],
    [-doorHalf, doorHalf, doorH, H],
  ];
  for (const [x0, x1, y0, y1] of glassSegs) {
    const w = x1 - x0, h = y1 - y0;
    planeAt(w, h, mat.glassOut, (x0 + x1) / 2, (y0 + y1) / 2, 0.02);
    planeAt(w, h, mat.glassIn, (x0 + x1) / 2, (y0 + y1) / 2, 0.0);
  }
  for (let x = minX; x <= maxX + 0.01; x += 3) {
    if (Math.abs(x) < doorHalf + 0.5) continue;
    box(0.07, H, 0.14, mat.frame, x, H / 2, 0.04);
  }
  mirrorX((s) => box(0.12, doorH, 0.2, mat.frame, s * doorHalf, doorH / 2, 0.04));
  box(doorHalf * 2 + 0.2, 0.14, 0.2, mat.frame, 0, doorH, 0.04);
  for (const x of [-16, -8, 8, 16]) {
    box(0.6, H, 0.6, mat.column, x, H / 2, -0.7);
    solid(x, -0.7, 0.3, 0.3, 0, { h: H, kind: 'column' });
  }

  // Раздвижные двери
  const doorMat = new THREE.MeshStandardMaterial({ color: 0x8fa0ab, metalness: 0.6, roughness: 0.05, transparent: true, opacity: 0.25, depthWrite: false, envMap: skyEnv });
  const doors = [-1, 1].map((s) => {
    const d = new THREE.Group();
    box(1.9, doorH - 0.05, 0.03, doorMat, 0, (doorH - 0.05) / 2, 0, d);
    box(0.05, doorH - 0.05, 0.05, mat.frame, -s * 0.93, (doorH - 0.05) / 2, 0, d);
    d.position.set(s * 0.95, 0, 0.06);
    group.add(d);
    return { g: d, s, open: 0 };
  });
  anims.push((dt, t, cam) => {
    const near = Math.hypot(cam.x, cam.z - 0.5) < 7 ? 1 : 0;
    for (const d of doors) {
      d.open += (near - d.open) * Math.min(1, dt * 3);
      d.g.position.x = d.s * (0.95 + d.open * 1.75);
    }
  });

  // ---------- VIP-зона: светящаяся стена, красная дорожка, натяжной потолок ----------
  const vipWall = new THREE.MeshBasicMaterial({ map: T.backlitWallTexture(), color: 0xeeeeee });
  planeAt(19.6, 4.9, vipWall, 0, 2.75, minZ + 0.03);
  box(20.2, 0.5, 0.4, mat.wallDark, 0, 0.0, minZ + 0.2);
  box(20.2, 0.8, 0.6, mat.frame, 0, 5.6, minZ + 0.3);
  mirrorX((s) => box(0.3, H, 1.2, mat.wallDark, s * 10.1, H / 2, minZ + 0.6));
  const carpet = T.carpetTexture();
  carpet.repeat.set(6, 4);
  box(19.4, 0.024, 12.6, new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }), 0, 0.012, minZ + 6.6);
  const vipCloud = new THREE.MeshBasicMaterial({ map: T.cloudTexture(), color: 0xe4e4e4 });
  planeAt(20, 13, vipCloud, 0, H - 0.35, minZ + 6.6, Math.PI / 2, 0);
  box(20.6, 0.4, 0.3, mat.frame, 0, H - 0.25, minZ + 13.2);
  // LED-шевроны перед VIP-зоной
  const chevGeo = new THREE.BoxGeometry(0.06, 0.03, 2.4);
  for (let i = 0; i < 5; i++) {
    const zz = minZ + 13.9 + i * 0.75;
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(chevGeo, mat.led);
      c.position.set(s * 0.92, H - 0.05, zz + 0.45);
      c.rotation.y = s * 1.0;
      group.add(c);
    }
  }
  // Подиум для главной машины
  const podium = new THREE.Group();
  podium.position.set(0, 0, -21.2);
  group.add(podium);
  mesh(new THREE.CylinderGeometry(3.1, 3.2, 0.16, 64), mat.podium, 0, 0.08, 0, podium);
  const ring = mesh(new THREE.TorusGeometry(3.12, 0.018, 8, 96), mat.led, 0, 0.165, 0, podium);
  ring.rotation.x = Math.PI / 2;
  colliders.push({ type: 'circle', x: 0, z: -21.2, r: 3.25, h: 2.0, kind: 'podium' });

  // ---------- Кабинеты Sales Manager вдоль левой стены ----------
  const officeSign = new THREE.MeshBasicMaterial({ map: T.textSignTexture('SALES MANAGER', { size: 44 }) });
  for (const [z0, z1] of [[-26, -20.6], [-20.2, -14.8], [-14.4, -9]]) {
    const zc = (z0 + z1) / 2, len = z1 - z0, x0 = minX, x1 = minX + 4;
    box(0.12, 3.3, 0.12, mat.frame, x1, 1.65, z0);
    box(0.12, 3.3, 0.12, mat.frame, x1, 1.65, z1);
    box(4, 3.3, 0.12, mat.wallDark, x0 + 2, 1.65, z0);
    box(4, 3.3, 0.12, mat.wallDark, x0 + 2, 1.65, z1);
    box(4.1, 0.6, len + 0.1, mat.wallDark, x0 + 2.05, 3.6, zc);
    planeAt(len, 3.3, mat.glassOffice, x1, 1.65, zc, 0, Math.PI / 2);
    planeAt(3.2, 0.4, officeSign, x1 + 0.12, 3.6, zc, 0, Math.PI / 2);
    box(0.9, 0.75, 1.8, mat.deskTop, x0 + 1.4, 0.375, zc);
    box(0.06, 0.4, 0.6, mat.desk, x0 + 1.15, 0.98, zc);
    box(0.55, 0.9, 0.55, mat.desk, x0 + 2.4, 0.45, zc);
    mesh(new THREE.CylinderGeometry(0.22, 0.18, 0.5, 20), mat.pot, x0 + 0.5, 0.25, z1 - 0.5);
    mesh(new THREE.SphereGeometry(0.45, 16, 12), mat.plant, x0 + 0.5, 0.85, z1 - 0.5);
  }
  solid(minX + 2.05, -17.5, 2.15, 8.6, 0, { h: 3.9, kind: 'offices' });

  // Стойка менеджера в зале
  const desk = new THREE.Group();
  desk.position.set(-15.2, 0, -22.4);
  desk.rotation.y = Math.PI / 2;
  group.add(desk);
  box(3.4, 1.05, 0.9, mat.desk, 0, 0.525, 0, desk);
  box(3.5, 0.05, 1.0, mat.deskTop, 0, 1.075, 0, desk);
  box(0.6, 0.36, 0.04, mat.frame, 0.6, 1.3, -0.2, desk);
  const deskSign = new THREE.MeshBasicMaterial({ map: T.wordmarkTexture({ size: 120, text: '#e9e9e7' }).texture, transparent: true });
  const ds = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 0.38), deskSign);
  ds.position.set(0, 0.62, 0.456);
  desk.add(ds);
  solid(-15.2, -22.4, 0.55, 1.8, 0, { h: 1.6, kind: 'desk' });

  // ---------- Лаунж у окна ----------
  const lounge = new THREE.Group();
  lounge.position.set(19.2, 0, -3.6);
  group.add(lounge);
  box(3.6, 0.42, 1.0, mat.sofa, 0, 0.21, 0, lounge);
  box(3.6, 0.5, 0.25, mat.sofa, 0, 0.62, -0.38, lounge);
  box(1.0, 0.42, 2.4, mat.sofa, -2.3, 0.21, 0.7, lounge);
  box(0.25, 0.5, 2.4, mat.sofa, -2.68, 0.62, 0.7, lounge);
  box(1.3, 0.32, 0.8, mat.desk, 0.1, 0.16, 1.3, lounge);
  mesh(new THREE.CylinderGeometry(0.35, 0.28, 0.7, 20), mat.pot, 2.6, 0.35, -0.2, lounge);
  mesh(new THREE.SphereGeometry(0.75, 18, 14), mat.plant, 2.6, 1.45, -0.2, lounge);
  solid(18.2, -3.0, 2.9, 1.6, 0, { h: 2.3, kind: 'lounge' });

  // ---------- Уголок классики: панно, деревянный пол, LED-рамка ----------
  const wood = T.woodTexture();
  wood.repeat.set(2.4, 2.8);
  box(10, 0.02, 11.6, new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55 }), 19, 0.01, minZ + 5.8);
  const mural = new THREE.MeshBasicMaterial({ map: T.muralTexture(), color: 0xeeeeee });
  planeAt(10.6, 4.7, mural, maxX - 0.03, 2.65, minZ + 5.8, 0, -Math.PI / 2);
  box(10.6, 0.6, 0.6, mat.wallDark, 19, H - 0.3, minZ + 11.6);
  box(0.6, 0.6, 11.6, mat.wallDark, 14, H - 0.3, minZ + 5.8);
  box(10.6, 0.03, 0.05, mat.ledCool, 19, H - 0.62, minZ + 11.3);
  box(0.05, 0.03, 11.6, mat.ledCool, 14.3, H - 0.62, minZ + 5.8);
  planeAt(10, 11.6, cloud, 19, H - 0.02, minZ + 5.8, Math.PI / 2, 0);

  // ---------- Снаружи: оболочка здания, вывеска, портал ----------
  box(W + 0.8, 0.9, 0.36, mat.band, 0, H + 0.45, 0.17);
  box(W + 0.8, 2.3, 0.5, mat.cladding, 0, H + 0.9 + 1.15, 0.24);
  box(W + 0.8, 0.3, D + 0.8, mat.roof, 0, H + 3.2, cz);
  box(0.4, H + 3.2, D + 0.4, mat.cladding, minX - 0.2, (H + 3.2) / 2, cz);
  box(0.4, H + 3.2, D + 0.4, mat.cladding, maxX + 0.2, (H + 3.2) / 2, cz);
  box(W + 0.8, H + 3.2, 0.4, mat.cladding, 0, (H + 3.2) / 2, minZ - 0.2);
  const sign = T.wordmarkTexture({ size: 260, text: '#f2f2f0' });
  const signH = 2.05;
  const sm = new THREE.MeshBasicMaterial({ map: sign.texture, transparent: true, color: 0xf4f4f4 });
  planeAt(signH * sign.aspect, signH, sm, -4, H + 0.9 + 1.15, 0.5);
  // Вечером за вывеской появляется тёплое свечение
  const glowTex = T.glowTexture();
  const additive = (opacity = 0, extra = {}) => new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, ...extra });
  const signGlow = new THREE.Mesh(new THREE.PlaneGeometry(signH * sign.aspect * 1.7, signH * 2.4), additive(0, { color: 0xffb27a }));
  signGlow.position.set(-4, H + 0.9 + 1.15, 0.47);
  signGlow.visible = false;
  group.add(signGlow);

  // Белый портал входа с табличкой
  const portal = new THREE.Group();
  group.add(portal);
  const pd = 1.9;
  box(1.6, 4.4, pd, mat.white, -3.0, 2.2, pd / 2, portal);
  box(0.7, 4.4, pd, mat.white, 2.55, 2.2, pd / 2, portal);
  box(6.7, 0.8, pd, mat.white, -0.45, 4.0, pd / 2, portal);
  const ps = new THREE.MeshBasicMaterial({ map: T.pillarSignTexture() });
  planeAt(1.3, 1.3, ps, -3.0, 2.7, pd + 0.005);

  // Тротуар, асфальт, разметка, кипарисы
  const paving = T.pavingTexture();
  paving.repeat.set(40, 6);
  paving.repeat.set(40, 16);
  const pavingMat = new THREE.MeshStandardMaterial({ map: paving, roughness: 0.9 });
  planeAt(140, 49, pavingMat, 0, -0.03, -15.5, -Math.PI / 2, 0);
  const asph = T.asphaltTexture();
  asph.repeat.set(60, 40);
  const asphaltMat = new THREE.MeshStandardMaterial({ map: asph, roughness: 0.95 });
  planeAt(400, 300, asphaltMat, 0, -0.04, 159, -Math.PI / 2, 0);
  const line = new THREE.MeshBasicMaterial({ color: 0xd9d9d6 });
  for (let x = -30; x <= 30; x += 3) {
    if (Math.abs(x) < 5) continue;
    planeAt(0.12, 5, line, x, 0.0, 13.5, -Math.PI / 2, 0);
  }
  planeAt(70, 0.12, line, 0, 0.0, 11, -Math.PI / 2, 0);
  box(140, 0.15, 0.3, mat.band, 0, 0.07, 9.0);
  const cypress = std(0x2c4a2e, 0.95);
  const cypressBase = cypress.color.clone();
  for (const x of [-26, -20, 20, 26, -34, 34]) {
    mesh(new THREE.ConeGeometry(0.55, 3.2, 10), cypress, x, 1.7, 9.6);
    mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.3, 6), mat.desk, x, 0.15, 9.6);
  }

  // Уличные фонари вдоль тротуара: днём тусклые, вечером светятся и подсвечивают тротуар
  const lampHead = new THREE.MeshBasicMaterial({ color: 0x9aa0a6, toneMapped: false });
  const poolMat = additive(0);
  const haloMats = [];
  const lampGlows = [];
  for (const x of [-30, -14, 14, 30]) {
    const lamp = new THREE.Group();
    lamp.position.set(x, 0, 8.4);
    group.add(lamp);
    mesh(new THREE.CylinderGeometry(0.06, 0.09, 6.2, 10), mat.desk, 0, 3.1, 0, lamp);
    box(0.08, 0.08, 1.5, mat.desk, 0, 6.2, 0.7, lamp);
    box(0.5, 0.1, 0.9, lampHead, 0, 6.12, 1.35, lamp);
    const pool = mesh(new THREE.PlaneGeometry(11, 11), poolMat, 0, 0.03, 1.8, lamp);
    pool.rotation.x = -Math.PI / 2;
    const haloMat = new THREE.SpriteMaterial({ map: glowTex, transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false });
    const halo = new THREE.Sprite(haloMat);
    halo.scale.set(3.6, 3.6, 1);
    halo.position.set(0, 6.1, 1.35);
    lamp.add(halo);
    haloMats.push(haloMat);
    lampGlows.push(pool, halo);
  }
  lampGlows.forEach((o) => (o.visible = false));

  // Небо и город на горизонте
  const skyTex = T.skyTexture(0);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 32, 16), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  const city = [
    [-60, 120, 26, 42, 30, 1, '#cbbfa9'],
    [-20, 105, 34, 36, 22, 2, '#d8d2c6'],
    [25, 115, 30, 48, 26, 3, '#c2b59f'],
    [70, 130, 40, 30, 30, 4, '#d6cdbd'],
    [-100, 140, 40, 26, 40, 5, '#bdb3a2'],
    [110, 150, 30, 38, 30, 6, '#cfc6b6'],
    [5, 170, 60, 22, 30, 7, '#b8ada0'],
  ];
  // Окна домов вечером светятся (emissiveMap; днём интенсивность 0, вид тот же).
  const cityMats = [];
  const cityMat = (tex, seed, w, h, roughness) => {
    const lit = T.litWindowsTexture(seed);
    lit.repeat.set(w / 24, h / 48);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0 });
    cityMats.push(m);
    return m;
  };
  for (const [x, z, w, h, d, seed, base] of city) {
    const tex = T.windowsTexture(seed, { base });
    tex.repeat.set(w / 24, h / 48);
    box(w, h, d, cityMat(tex, seed, w, h, 0.9), x, h / 2, z);
  }
  const concreteFrame = T.windowsTexture(9, { base: '#a9a7a2', win: '#555a5f' });
  concreteFrame.repeat.set(30 / 24, 40 / 48);
  box(30, 40, 18, cityMat(concreteFrame, 9, 30, 40, 0.95), -18, 20, 78);
  const crane = std(0xd9a52b, 0.6);
  for (const [x, z, h, jib] of [[-6, 80, 58, 30], [-34, 90, 50, 24]]) {
    box(1.2, h, 1.2, crane, x, h / 2, z);
    box(jib, 1.0, 1.0, crane, x - jib * 0.3, h - 2, z);
    box(1.6, 2.2, 1.6, crane, x, h + 1, z);
  }

  // День и вечер: k от 0 до 1. Меняются только цвета, текстуры и яркость — набор материалов и ламп тот же,
  // поэтому шейдеры не пересобираются и переход идёт без рывка.
  const eveTint = new THREE.Color(0.34, 0.42, 0.7);
  const cityEveTint = new THREE.Color(0.17, 0.21, 0.38); // дома вечером темнее: окна должны светиться, а не стены
  const tint = new THREE.Color();
  const cityTint = new THREE.Color();
  const lineDay = new THREE.Color(0xd9d9d6), lineEve = new THREE.Color(0x6d7382);
  const lampDay = new THREE.Color(0x9aa0a6), lampEve = new THREE.Color(2.6, 2.1, 1.5);
  function setTime(k) {
    skyTex.userData.paint(k);
    tint.setRGB(1, 1, 1).lerp(eveTint, k);
    pavingMat.color.copy(tint);
    asphaltMat.color.copy(tint).multiplyScalar(0.92);
    cypress.color.copy(cypressBase).multiply(tint);
    cityTint.setRGB(1, 1, 1).lerp(cityEveTint, k);
    for (const m of cityMats) { m.color.copy(cityTint); m.emissiveIntensity = 1.5 * k * k; }
    line.color.lerpColors(lineDay, lineEve, k);
    lampHead.color.lerpColors(lampDay, lampEve, k);
    poolMat.opacity = 0.55 * k;
    for (const m of haloMats) m.opacity = 0.9 * k;
    signGlow.material.opacity = 0.5 * k;
    const on = k > 0.02;
    for (const o of lampGlows) o.visible = on;
    signGlow.visible = on;
  }

  return {
    colliders,
    podium,
    setTime,
    deskPos: new THREE.Vector3(-15.2, 1.3, -22.4),
    update(dt, t, cam) {
      podium.rotation.y += dt * 0.12;
      for (const a of anims) a(dt, t, cam);
    },
  };
}

function mirrorX(fn) {
  fn(-1);
  fn(1);
}

// Карта окружения для отражений внутри зала: тёмная коробка с полосами света,
// светлым витражом и белой VIP-стеной — машины отражают именно это.
export function buildInteriorEnv(renderer, night = false) {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(48, 6, 28), new THREE.MeshBasicMaterial({ color: 0x1d1f23, side: THREE.BackSide }));
  room.position.y = 1.5;
  s.add(room);
  const floorM = new THREE.Mesh(new THREE.PlaneGeometry(48, 28), new THREE.MeshBasicMaterial({ color: 0x4d4b48 }));
  floorM.rotation.x = -Math.PI / 2;
  floorM.position.y = -1.45;
  s.add(floorM);
  const bright = (k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k) });
  const strip = bright(9);
  const g = new THREE.BoxGeometry(0.16, 0.05, 2.0);
  for (let z = -13; z <= 13; z += 2.2) {
    for (let x = -22; x <= 22; x += 2.8) {
      const m = new THREE.Mesh(g, strip);
      m.position.set(x + (Math.round(z) % 2) * 1.4, 4.45, z);
      m.rotation.y = 0.62;
      s.add(m);
    }
  }
  // Витраж днём светлый, вечером тёмно-синий с тёплым отсветом фонарей.
  const win = new THREE.Mesh(new THREE.PlaneGeometry(48, 5), new THREE.MeshBasicMaterial({ color: night ? new THREE.Color(0.2, 0.26, 0.45) : new THREE.Color(1.6, 1.8, 2.1) }));
  win.position.set(0, 1.5, 13.95);
  win.rotation.y = Math.PI;
  s.add(win);
  const vip = new THREE.Mesh(new THREE.PlaneGeometry(18, 4.6), bright(2.6));
  vip.position.set(0, 1.6, -13.95);
  s.add(vip);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.02).texture;
  pm.dispose();
  return tex;
}

// Окружение для улицы: небо и земля. k — 0 день, 1 вечер.
export function buildSkyEnv(renderer, k = 0) {
  const s = new THREE.Scene();
  const sky = new THREE.Mesh(new THREE.SphereGeometry(50, 32, 16), new THREE.MeshBasicMaterial({ map: T.skyTexture(k), side: THREE.BackSide }));
  s.add(sky);
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.01).texture;
  pm.dispose();
  return tex;
}
