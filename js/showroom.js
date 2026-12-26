// Здание салона Abozor Premium по фотографиям: фасад, зал, VIP-зона,
// кабинеты Sales Manager, лаунж, уголок классики и улица перед входом.
import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import * as T from './textures.js';
import { buildFurniture, firRadius } from './furniture.js';
import { buildFacade, asphaltMarks } from './facade.js';
import { buildCity } from './city.js';
import { groundMaterial } from './ground.js';
import { buildOutdoor, groundGeo } from './outdoor.js';
import { HALL, COLUMNS, ZONES, VIP, OFFICE_ROOMS, OFFICE_DEPTH, SHUTTER, ISLAND, DESK, TREE, FURNITURE, ROAD, ALLEY, SUN } from './layout.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export { HALL };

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
    blur: { value: 3.2 }, // смещение уровня мипмапа: чем больше, тем мягче отражение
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
    uniform float blur;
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
        r += texture2D(tDiffuse, uv + vec2(float(i) * 0.0009, float(i) * 0.0036), blur).rgb * w;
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
    wall: std(0x4a4d52, 0.9, 0, { map: T.plasterTexture({ base: [244, 244, 242], strength: 0.06, seed: 41 }) }),
    wallDark: std(0x2c2e32, 0.85, 0, { map: T.plasterTexture({ base: [244, 244, 242], strength: 0.05, seed: 43 }) }),
    ceiling: std(0x141518, 0.95),
    beam: std(0x1b1c1f, 0.6, 0.4),
    column: std(0x3b3e43, 0.7),
    white: std(0xf0f0ee, 0.5),
    led: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    ledPlain: new THREE.MeshBasicMaterial({ color: 0xffffff, toneMapped: false }),
    ledCool: new THREE.MeshBasicMaterial({ color: new THREE.Color(0.75, 0.88, 1.2), toneMapped: false }),
    frame: std(0x17181b, 0.4, 0.6),
    glassOut: new THREE.MeshStandardMaterial({ color: 0x9aabb4, metalness: 1, roughness: 0.02, transparent: true, opacity: 0.34, depthWrite: false, envMap: skyEnv, envMapIntensity: 1.2 }),
    glassIn: new THREE.MeshStandardMaterial({ color: 0x9aa8b3, metalness: 0.5, roughness: 0.05, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.BackSide }),
    glassOffice: new THREE.MeshStandardMaterial({ color: 0xa8b4bd, metalness: 0.4, roughness: 0.05, transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true }),
    sofa: std(0xefece6, 0.95, 0, { map: T.fabricTexture({ base: [240, 236, 230], seed: 66, size: 256, coarse: 3, fuzz: 0.09 }) }),
    deskTop: std(0xf4f4f2, 0.35),
    desk: std(0x1a1b1e, 0.45, 0.3),
    plant: std(0x2f5a32, 0.9),
    pot: std(0xd9d6cf, 0.6),
    podium: std(0x121315, 0.22, 0.5),
    cladding: std(0x3d4146, 0.7, 0.2),
    band: std(0xb9b6b0, 0.75),
    roof: std(0x2a2c30, 0.9),
  };

  mat.wall.map.repeat.set(12, 1.5); // большие облака краски на стене: плитка ~5 м
  mat.wallDark.map.repeat.set(1.5, 1);
  for (const m of [mat.wall, mat.wallDark]) m.map.wrapS = m.map.wrapT = THREE.RepeatWrapping;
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
  const W = maxX - minX, D = maxZ - minZ, cz = (minZ + maxZ) / 2, cx = (minX + maxX) / 2; // зал не симметричен: справа от входа длиннее

  // ---------- Пол зала: полированный бетон с размытым отражением ----------
  const rw = Math.round(Math.min(window.innerWidth * Math.min(devicePixelRatio, 1.5), mobile ? 900 : 1600) * 0.6);
  const rh = Math.round(rw * (window.innerHeight / window.innerWidth));
  const floor = new Reflector(new THREE.PlaneGeometry(W, D), {
    shader: FloorShader, textureWidth: rw, textureHeight: rh, clipBias: 0.003, color: 0xffffff, multisample: mobile ? 0 : 4,
  });
  floor.material.uniforms.tMap.value = T.concreteTexture();
  // Мипмапы отражения: размытие берётся из них, а не из девяти отдельных выборок — без «ёлочки» из тонких линий ламп.
  const floorRT = floor.getRenderTarget();
  floorRT.texture.generateMipmaps = true;
  floorRT.texture.minFilter = THREE.LinearMipmapLinearFilter;
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(cx, 0, cz);
  group.add(floor);

  // ---------- Стены, потолок, балки ----------
  planeAt(W, H, mat.wall, cx, H / 2, minZ, 0, 0);
  planeAt(D, H, mat.wall, minX, H / 2, cz, 0, Math.PI / 2);
  planeAt(D, H, mat.wall, maxX, H / 2, cz, 0, -Math.PI / 2);
  planeAt(W, D, mat.ceiling, cx, H, cz, Math.PI / 2, 0);
  for (const x of COLUMNS) box(0.3, 0.45, D, mat.beam, x, H - 0.23, cz);
  box(W, 0.45, 0.3, mat.beam, cx, H - 0.23, -14);

  // LED-линии на потолке (как на фото: диагональные полосы рядами)
  const ledGeo = new THREE.BoxGeometry(0.07, 0.03, 1.6);
  const spots = [];
  for (let z = -26.5; z <= -1.2; z += 2.1) {
    const row = Math.round((z + 26.5) / 2.1);
    for (let x = -22.5; x <= maxX - 1.5; x += 2.6) {
      const xx = x + (row % 2) * 1.3;
      if (xx > maxX - 1.2) continue;
      if (Math.abs(xx - VIP.x) < VIP.w / 2 + 0.5 && z < -14.6) continue; // над VIP — натяжной потолок
      if (Math.abs(xx - VIP.x) < 2.6 && z < -10) continue; // шевроны перед VIP
      if (xx < -15.8 && z < -16.2) continue; // уголок классики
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
  for (const [x, z] of [[-14, -6], [14, -6], [30, -6]]) {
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
  mirrorX((s) => box(0.12, doorH, 0.2, mat.frame, s * doorHalf, doorH / 2, 0.04));
  box(doorHalf * 2 + 0.2, 0.14, 0.2, mat.frame, 0, doorH, 0.04);
  for (const x of COLUMNS) {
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
  // Ниша на задней стене у западного края (как на видео): положение и ширина — VIP из layout.js.
  const vx = VIP.x, vw = VIP.w;
  const vipWall = new THREE.MeshBasicMaterial({ map: T.backlitWallTexture(), color: 0xeeeeee });
  planeAt(vw - 0.4, 4.9, vipWall, vx, 2.75, minZ + 0.03);
  box(vw + 0.2, 0.5, 0.4, mat.wallDark, vx, 0.0, minZ + 0.2);
  box(vw + 0.2, 0.8, 0.6, mat.frame, vx, 5.6, minZ + 0.3);
  mirrorX((s) => box(0.3, H, 1.2, mat.wallDark, vx + s * (vw / 2 + 0.1), H / 2, minZ + 0.6));
  const carpet = T.carpetTexture();
  carpet.repeat.set(6, 4);
  box(vw - 0.2, 0.024, 12.6, new THREE.MeshStandardMaterial({ map: carpet, roughness: 1 }), vx, 0.012, minZ + 6.6);
  const vipCloud = new THREE.MeshBasicMaterial({ map: T.cloudTexture(), color: 0xe4e4e4 });
  planeAt(vw + 0.4, 13, vipCloud, vx, H - 0.35, minZ + 6.6, Math.PI / 2, 0);
  box(vw + 1.0, 0.4, 0.3, mat.frame, vx, H - 0.25, minZ + 13.2);
  // LED-шевроны перед VIP-зоной
  const chevGeo = new THREE.BoxGeometry(0.06, 0.03, 2.4);
  for (let i = 0; i < 5; i++) {
    const zz = minZ + 13.9 + i * 0.75;
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(chevGeo, mat.ledPlain);
      c.position.set(vx + s * 0.92, H - 0.05, zz + 0.45);
      c.rotation.y = s * 1.0;
      group.add(c);
    }
  }
  // Подиум для главной машины
  const { x: px, z: pz, r: pr } = VIP.podium;
  const podium = new THREE.Group();
  podium.position.set(px, 0, pz);
  group.add(podium);
  mesh(new THREE.CylinderGeometry(pr - 0.1, pr, 0.16, 64), mat.podium, 0, 0.08, 0, podium);
  const ring = mesh(new THREE.TorusGeometry(pr - 0.08, 0.018, 8, 96), mat.ledPlain, 0, 0.165, 0, podium);
  ring.rotation.x = Math.PI / 2;
  colliders.push({ type: 'circle', x: px, z: pz, r: pr + 0.05, h: 2.0, kind: 'podium' });

  // ---------- Кабинеты Sales Manager вдоль задней стены (стеклом в зал) ----------
  const officeSign = new THREE.MeshBasicMaterial({ map: T.textSignTexture('SALES MANAGER', { size: 44 }) });
  for (const [x0, x1] of OFFICE_ROOMS) {
    const xc = (x0 + x1) / 2, len = x1 - x0, z1 = minZ + OFFICE_DEPTH, zm = minZ + OFFICE_DEPTH / 2;
    box(0.12, 3.3, OFFICE_DEPTH, mat.wallDark, x0, 1.65, zm);
    box(0.12, 3.3, OFFICE_DEPTH, mat.wallDark, x1, 1.65, zm);
    box(0.14, 3.3, 0.12, mat.frame, x0, 1.65, z1);
    box(0.14, 3.3, 0.12, mat.frame, x1, 1.65, z1);
    box(len + 0.1, 0.6, OFFICE_DEPTH + 0.1, mat.wallDark, xc, 3.6, zm);
    planeAt(len, 3.3, mat.glassOffice, xc, 1.65, z1);
    planeAt(3.2, 0.4, officeSign, xc, 3.6, z1 + 0.12);
  }
  const rooms = FURNITURE.find((f) => f[0] === 'кабинеты');
  solid(rooms[1], rooms[2], rooms[3], rooms[4], 0, { h: 3.9, kind: 'offices' });

  // Роллетные ворота в задней стене у восточного торца (за ними — белая RAM и накрытая машина)
  const sx = (SHUTTER.x0 + SHUTTER.x1) / 2, sw = SHUTTER.x1 - SHUTTER.x0;
  const slats = document.createElement('canvas');
  slats.width = 64;
  slats.height = 256;
  const sg = slats.getContext('2d');
  sg.fillStyle = '#62676e';
  sg.fillRect(0, 0, 64, 256);
  for (let y = 0; y < 256; y += 10) {
    sg.fillStyle = 'rgba(0,0,0,0.35)';
    sg.fillRect(0, y, 64, 2);
    sg.fillStyle = 'rgba(255,255,255,0.07)';
    sg.fillRect(0, y + 2, 64, 2);
  }
  const slatTex = new THREE.CanvasTexture(slats);
  slatTex.colorSpace = THREE.SRGBColorSpace;
  slatTex.wrapS = slatTex.wrapT = THREE.RepeatWrapping;
  slatTex.repeat.set(1, SHUTTER.h / 2.4);
  const roll = new THREE.MeshStandardMaterial({ map: slatTex, roughness: 0.6, metalness: 0.5 });
  box(sw + 0.9, SHUTTER.h + 0.5, 0.5, mat.wallDark, sx, (SHUTTER.h + 0.5) / 2, minZ + 0.25);
  planeAt(sw, SHUTTER.h, roll, sx, SHUTTER.h / 2, minZ + 0.52);
  box(sw + 0.3, 0.3, 0.2, mat.frame, sx, SHUTTER.h + 0.1, minZ + 0.55);

  // Стойка менеджера в зале: чёрный куб у западных окон, рядом ёлка (как на видео)
  const desk = new THREE.Group();
  desk.position.set(DESK.x, 0, DESK.z);
  group.add(desk);
  const deskSign = new THREE.MeshBasicMaterial({ map: T.wordmarkTexture({ size: 120, text: '#e9e9e7' }).texture, transparent: true });
  const ds = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.22), deskSign);
  ds.position.set(0, 0.62, 0.556);
  desk.add(ds);
  solid(DESK.x, DESK.z, 0.9, 0.55, 0, { h: 1.6, kind: 'desk' });

  const tree = new THREE.Group();
  tree.position.set(TREE.x, 0, TREE.z);
  group.add(tree);
  // огоньки и шары одним проходом отрисовки каждый
  const bulbs = (count, color, size, basic, seed) => {
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(size, 6, 5), basic ? new THREE.MeshBasicMaterial({ color, toneMapped: false }) : std(color, 0.35, 0.6), count);
    const m = new THREE.Matrix4();
    // высота и угол независимы (у «золотого угла» угол зависит от номера, и всё выстраивалось в одну спираль)
    const hash = (n) => { const x = Math.sin(n * 12.9898 + seed * 78.233) * 43758.5453; return x - Math.floor(x); };
    for (let i = 0; i < count; i++) {
      const t = hash(i * 2 + 1), a = hash(i * 2 + 2) * Math.PI * 2;
      const y = 0.7 + t * 2.4, r = firRadius(y) + 0.03;
      im.setMatrixAt(i, m.makeTranslation(Math.cos(a) * r, y, Math.sin(a) * r));
    }
    tree.add(im);
  };
  bulbs(46, 0xffd98a, 0.045, true, 1);
  bulbs(24, 0xc9a24a, 0.07, false, 2);
  bulbs(14, 0xa3252f, 0.07, false, 3);

  // ---------- Лаунж-остров: клумба с растениями, белая изогнутая скамья и круглый жёлтый ковёр ----------
  const island = new THREE.Group();
  island.position.set(ISLAND.x, 0, ISLAND.z);
  group.add(island);
  const rug = mesh(new THREE.CircleGeometry(2.4, 64), std(0xffffff, 1, 0, { map: T.rugTexture() }), 0.9, 0.014, 0.7, island);
  rug.rotation.x = -Math.PI / 2;
  const bench = new THREE.Shape();
  const r0 = 1.55, r1 = 2.35, a0 = Math.PI * 1.08, a1 = Math.PI * 1.92;
  bench.absarc(0, 0, r1, a0, a1, false);
  bench.absarc(0, 0, r0, a1, a0, true);
  bench.closePath();
  const benchGeo = new THREE.ExtrudeGeometry(bench, { depth: 0.36, bevelEnabled: true, bevelThickness: 0.07, bevelSize: 0.07, bevelSegments: 3, curveSegments: 28 });
  benchGeo.rotateX(-Math.PI / 2); // дуга ложится на пол (её нижняя половина оказывается со стороны зала), толщина идёт вверх
  mat.sofa.map.wrapS = mat.sofa.map.wrapT = THREE.RepeatWrapping;
  mat.sofa.map.repeat.set(2.2, 2.2); // у выдавленной скамьи UV в метрах: плитка ~0,45 м
  mesh(benchGeo, mat.sofa, 0, 0.07, 0, island);
  solid(ISLAND.x, ISLAND.z, 3.1, 2.3, 0, { h: 2.0, kind: 'lounge' });

  // Мебель кабинетов, стойки, ёлки и клумбы лаунжа (одним проходом на материал; см. furniture.js)
  buildFurniture({ group, mobile, minZ, OFFICE_ROOMS, OFFICE_DEPTH, DESK, TREE, ISLAND });

  // ---------- Уголок классики: панно, деревянный пол, LED-рамка ----------
  const wood = T.woodTexture();
  wood.repeat.set(2.0, 2.8);
  box(8, 0.012, 11.6, new THREE.MeshStandardMaterial({ map: wood, roughness: 0.55 }), -20, 0.006, minZ + 5.8); // верх ниже тени машины (0,02): иначе полосы
  // Роспись — готовая картинка (рисует её paintedMuralTexture в textures.js, сохраняет tools/mural-bake.mjs). Пока грузится, стоит тёплая
  // заливка в один пиксель: материал с картинкой с самого начала, поэтому шейдер потом не пересобирается.
  const blank = document.createElement('canvas');
  blank.width = blank.height = 1;
  const bg = blank.getContext('2d');
  bg.fillStyle = '#867059';
  bg.fillRect(0, 0, 1, 1);
  const mural = new THREE.MeshBasicMaterial({ color: 0xeeeeee, map: new THREE.CanvasTexture(blank) });
  mural.map.colorSpace = THREE.SRGBColorSpace;
  new THREE.TextureLoader().load(mobile ? 'img/mural-m.webp' : 'img/mural.webp', (tex) => {
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    mural.map = tex;
    mural.needsUpdate = true;
  });
  planeAt(10.6, 4.7, mural, minX + 0.03, 2.65, minZ + 5.8, 0, Math.PI / 2);
  box(8.6, 0.6, 0.6, mat.wallDark, -20, H - 0.3, minZ + 11.6);
  box(0.6, 0.6, 11.6, mat.wallDark, -16, H - 0.3, minZ + 5.8);
  box(8.6, 0.03, 0.05, mat.ledCool, -20, H - 0.62, minZ + 11.3);
  box(0.05, 0.03, 11.6, mat.ledCool, -16.3, H - 0.62, minZ + 5.8);
  planeAt(8, 11.6, cloud, -20, H - 0.02, minZ + 5.8, Math.PI / 2, 0);

  // ---------- Снаружи: оболочка здания, вывеска, портал ----------
  box(W + 0.82, 0.9, 0.36, mat.band, cx, H + 0.45, 0.17);
  box(W + 0.8, 2.3, 0.5, mat.cladding, cx, H + 0.9 + 1.15, 0.24);
  box(W + 0.84, 0.3, D + 0.84, mat.roof, cx, H + 3.2, cz); // на 2 см шире обшивки: снаружи тоже без совпадающих граней
  // обшивка отступает от внутренних стен на 6 см: в одной плоскости с ними стена рассыпается на полосы
  box(0.34, H + 3.2, D + 0.4, mat.cladding, minX - 0.23, (H + 3.2) / 2, cz);
  box(0.34, H + 3.2, D + 0.4, mat.cladding, maxX + 0.23, (H + 3.2) / 2, cz);
  box(W + 0.8, H + 3.2, 0.34, mat.cladding, cx, (H + 3.2) / 2, minZ - 0.23);
  // передние углы: стойки закрывают 6 см между витражом и обшивкой
  box(0.14, H, 0.14, mat.frame, minX - 0.03, H / 2, 0.04);
  box(0.14, H, 0.14, mat.frame, maxX + 0.03, H / 2, 0.04);
  // Вечером за вывеской появляется тёплое свечение
  const glowTex = T.glowTexture();
  const additive = (opacity = 0, extra = {}) => new THREE.MeshBasicMaterial({ map: glowTex, transparent: true, opacity, depthWrite: false, blending: THREE.AdditiveBlending, toneMapped: false, ...extra });
  const signGlow = new THREE.Mesh(new THREE.PlaneGeometry(32, 4.6), additive(0, { color: 0xffb27a }));
  signGlow.position.set(-0.4, H + 0.9 + 1.15, 0.497);
  signGlow.visible = false;
  group.add(signGlow);

  // Белый портал входа с табличкой
  const portal = new THREE.Group();
  group.add(portal);
  const pd = 1.9;
  const portBack = 0.03, portLen = pd - portBack, portZ = portBack + portLen / 2; // задняя грань не в плоскости стекла, иначе рябь
  const ps = new THREE.MeshBasicMaterial({ map: T.pillarSignTexture() });
  planeAt(1.0, 1.0, ps, -3.2, 2.35, pd + 0.006);

  // Проём главной двери: внутри и снаружи можно нажать прямо на него (сетка невидима, её находит только луч нажатия)
  const doorPick = mesh(new THREE.PlaneGeometry(doorHalf * 2, doorH), new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), 0, doorH / 2, 0.02);
  doorPick.visible = false;
  doorPick.userData.pick = { type: 'portal', door: 'main' };
  // Портал снаружи обходят: у него толстые боковины
  solid(-3.0, portZ, 0.8, portLen / 2, 0, { h: 4.4 });
  solid(2.55, portZ, 0.35, portLen / 2, 0, { h: 4.4 });

  // Тротуар, асфальт, разметка парковки
  const pavingMat = groundMaterial('slabs', { roughness: 0.9, bump: 0.8 });
  mesh(groundGeo(-140, -40, minX - 0.4, ROAD.parking, -0.03), pavingMat);
  mesh(groundGeo(ALLEY.x1, -40, 170, ROAD.parking, -0.03), pavingMat);
  const asphaltMat = groundMaterial('asphalt', { roughness: 0.93, bump: 0.9, far: 0.19, mix: 0.4 });
  mesh(groundGeo(-200, ROAD.parking, 200, 309, -0.04, 4), asphaltMat);
  mesh(groundGeo(minX - 0.4, -40, ALLEY.x1, ROAD.parking + 0.4, -0.032, 4), asphaltMat); // перед салоном асфальт до самого стекла
  const apronMat = groundMaterial('pavers', { roughness: 0.82, bump: 1.1, mix: 0.3 });
  // Разметка стоянки: полосы с поперечиной на конце
  const line = new THREE.MeshStandardMaterial({ color: 0xd2d0ca, roughness: 0.8, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
  const strips = [];
  for (let x = -30; x <= 39; x += 3) if (Math.abs(x) >= 5) strips.push(groundGeo(x - 0.06, 11, x + 0.06, 16.4, -0.025), groundGeo(x - 0.5, 10.94, x + 0.5, 11.06, -0.025));
  mesh(mergeGeometries(strips), line);
  asphaltMarks({ group, spots: Array.from({ length: mobile ? 40 : 80 }, (_, i) => [-26 + ((i * 7.37) % 66), 1.2 + ((i * 5.13 + (i % 7) * 0.61) % 29)]).filter(([x, z]) => z > 9.4 || x < -6 || x > 6) });

  // Уличные фонари вдоль тротуара: днём тусклые, вечером светятся и подсвечивают тротуар
  const lampHead = new THREE.MeshBasicMaterial({ color: 0x9aa0a6, toneMapped: false });
  const poolMat = additive(0);
  const haloMats = [];
  const lampGlows = [];
  for (const x of [-30, -14, 14, 30, 50, 68]) {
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
    colliders.push({ type: 'circle', x, z: 8.4, r: 0.12, h: 6.2 });
  }
  // Дорога, газоны, деревья, заборы и указатель у переулка
  const outdoor = buildOutdoor({ group, colliders, mobile, band: mat.band, paving: pavingMat, lampHead, halo: haloMats[0] });
  const facade = buildFacade({ group, W, H, cx, minX, maxX, doorHalf, white: mat.white, cladding: mat.cladding, band: mat.band, frame: mat.frame, apron: apronMat, groundGeo, mobile });
  lampGlows.push(...outdoor.glows);
  lampGlows.forEach((o) => (o.visible = false));

  // Небо и город на горизонте
  const skyTex = T.skyTexture(0);
  const sky = new THREE.Mesh(new THREE.SphereGeometry(420, 48, 24), new THREE.MeshBasicMaterial({ map: skyTex, side: THREE.BackSide, fog: false, depthWrite: false }));
  sky.renderOrder = -1;
  scene.add(sky);
  // Окна домов вечером светятся (emissiveMap; днём интенсивность 0, вид тот же).
  const cityMats = [];
  const cityMat = (tex, seed, w, h, roughness) => {
    const lit = T.litWindowsTexture(seed);
    lit.repeat.set(w / 24, h / 48);
    const m = new THREE.MeshStandardMaterial({ map: tex, roughness, emissive: 0xffffff, emissiveMap: lit, emissiveIntensity: 0 });
    cityMats.push(m);
    return m;
  };
  const cityTex = (seed, w, h, base) => {
    const tex = T.windowsTexture(seed, { base });
    tex.repeat.set(w / 24, h / 48);
    return cityMat(tex, seed, w, h, 0.9);
  };
  const town = buildCity({ group, mobile, sun: new THREE.Vector3(...SUN).normalize(), box, cityMat: cityTex });
  // Дымка: дальние дома светлее и голубее. В зале расстояния малы, его она не касается.
  scene.fog = new THREE.Fog(0xc4d2de, 60, 620);
  const fogDay = new THREE.Color(0xc4d2de), fogEve = new THREE.Color(0x3a3f5c);

  // День и вечер: k от 0 до 1. Меняются только цвета, текстуры и яркость — набор материалов и ламп тот же,
  // поэтому шейдеры не пересобираются и переход идёт без рывка.
  const warm = new THREE.Color(0.86, 0.8, 0.73); // асфальт на солнце теплее, чем на снимке материала
  const eveTint = new THREE.Color(0.52, 0.52, 0.66);
  const cityEveTint = new THREE.Color(0.17, 0.21, 0.38); // дома вечером темнее: окна должны светиться, а не стены
  const tint = new THREE.Color();
  const cityTint = new THREE.Color();
  const lineDay = new THREE.Color(0xd9d9d6), lineEve = new THREE.Color(0x6d7382);
  const lampDay = new THREE.Color(0x9aa0a6), lampEve = new THREE.Color(2.6, 2.1, 1.5);
  function setTime(k) {
    skyTex.userData.paint(k);
    tint.setRGB(1, 1, 1).lerp(eveTint, k);
    pavingMat.color.copy(tint);
    asphaltMat.color.copy(tint).multiply(warm);
    apronMat.color.copy(tint);
    scene.fog.color.lerpColors(fogDay, fogEve, k);
    town.setTime(tint);
    facade.setTime(k);
    outdoor.setTime(tint, k);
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
    floor,
    setTime,
    prepareSky: () => skyTex.userData.prepare(),
    // высота пола в точке: ковёр VIP-зоны лежит на полу (box выше: толщина 2,4 см)
    groundY: (x, z) => (Math.abs(x - vx) < (vw - 0.2) / 2 && Math.abs(z - (minZ + 6.6)) < 6.3 ? 0.024 : 0),
    skyTex, // то же небо видно в тест-драйве: вечер перекрашивает его один раз
    pavingMat,
    asphaltMat,
    doorPick,
    leaves: doors.map((d) => d.g), // створки главной двери
    glassOut: mat.glassOut,
    deskPos: new THREE.Vector3(DESK.x, 1.5, DESK.z),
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
export function buildInteriorEnv(renderer, night = false, style = 'long') {
  const s = new THREE.Scene();
  const room = new THREE.Mesh(new THREE.BoxGeometry(48, 6, 28), new THREE.MeshBasicMaterial({ color: style === 'long' ? 0x34373c : 0x1d1f23, side: THREE.BackSide }));
  room.position.y = 1.5;
  s.add(room);
  const floorM = new THREE.Mesh(new THREE.PlaneGeometry(48, 28), new THREE.MeshBasicMaterial({ color: 0x4d4b48 }));
  floorM.rotation.x = -Math.PI / 2;
  floorM.position.y = -1.45;
  s.add(floorM);
  const bright = (k) => new THREE.MeshBasicMaterial({ color: new THREE.Color(k, k, k) });
  if (style === 'grid') {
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
  } else {
    // Длинные сплошные светильники вместо сетки коротких штрихов: на изогнутых панелях они дают
    // плавные вытянутые блики, а не рябь из пятен (с той же суммарной яркостью).
    const long = new THREE.Mesh(new THREE.PlaneGeometry(44, 0.5), bright(night ? 4.2 : 5));
    for (const z of [-10, -5, 0, 5, 10]) {
      const m = long.clone();
      m.rotation.x = Math.PI / 2;
      m.position.set(0, 4.45, z);
      s.add(m);
    }
  }
  // Витраж днём светлый, вечером тёмно-синий с тёплым отсветом фонарей.
  const win = new THREE.Mesh(new THREE.PlaneGeometry(48, 5), new THREE.MeshBasicMaterial({ color: night ? new THREE.Color(0.2, 0.26, 0.45) : new THREE.Color(1.6, 1.8, 2.1) }));
  win.position.set(0, 1.5, 13.95);
  win.rotation.y = Math.PI;
  s.add(win);
  const vip = new THREE.Mesh(new THREE.PlaneGeometry(VIP.w - 0.4, 4.6), bright(2.6));
  vip.position.set(VIP.x, 1.6, -13.95);
  s.add(vip);
  // Broad studio softboxes produce continuous highlights along curved body panels.
  for (const x of [-12, 0, 12]) {
    const panel = new THREE.Mesh(new THREE.PlaneGeometry(8, 1.25), bright(night ? 2.8 : 4.5));
    panel.rotation.x = Math.PI / 2;
    panel.position.set(x, 4.35, -4);
    s.add(panel);
  }
  for(const side of [-1,1]){
    const strip=new THREE.Mesh(new THREE.PlaneGeometry(13,0.44),bright(night?1.6:3.2));
    strip.position.set(0,1.25,side*8);
    strip.lookAt(0,1.25,0);
    s.add(strip);
  }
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
  // Linear HDR sources for the filtered reflection map only.
  const sun=new THREE.Mesh(new THREE.SphereGeometry(0.74,24,12),
    new THREE.MeshBasicMaterial({color:new THREE.Color(32,27,21).multiplyScalar((1-k)**2)}));
  sun.position.set(...SUN).multiplyScalar(0.5);
  if(k<0.95) s.add(sun);
  const block=new THREE.BoxGeometry(1,1,1);
  const facade=new THREE.MeshBasicMaterial({color:new THREE.Color(.19,.21,.24).multiplyScalar(1-.8*k)});
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    const tower=new THREE.Mesh(block,facade);
    tower.scale.set(3+i%4,4+(i*7)%11,4);
    tower.position.set(34*Math.sin(a),-2,34*Math.cos(a));
    tower.rotation.y=a;
    s.add(tower);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  const tex = pm.fromScene(s, 0.01).texture;
  pm.dispose();
  return tex;
}
