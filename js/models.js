import { rigCar } from './motion.js';
// Настоящие 3D-модели машин (GLB из models/). Пока модель грузится или если файла нет,
// в салоне стоит процедурная машина из cars.js — сайт работает в любом случае.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { paintMaterial, shadowMesh } from './cars.js';
import { BASES } from './data.js';

// Распаковка геометрии — в фоновых потоках, чтобы прогулка по залу не подтормаживала.
MeshoptDecoder.useWorkers?.(Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1)));
const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);

let manifest = null;
// models/models.json пишет tools/models.mjs: какие модели собраны и чьи они (для титров).
export function loadManifest() {
  manifest ??= fetch('models/models.json')
    .then((r) => (r.ok ? r.json() : []))
    .catch(() => []);
  return manifest;
}

const cache = new Map();
export function loadGLB(url) {
  if (/\/(ghost|x7|corniche|e9)(\.lo)?\.glb$/.test(url)) {
    const original=url;
    url=url.replace(/(\.lo)?\.glb$/,'.rig$1.glb');
    if (!cache.has(url)) cache.set(url,loader.loadAsync(url).catch(()=>loader.loadAsync(original)).then(g=>g.scene));
  }
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then((g) => g.scene));
  return cache.get(url).then(async (src) => { // габариты посчитаны заранее: обход сотен тысяч вершин дал бы рывок
    if (!src.userData.boxes && far) {
      const id = /([^/]+?)(\.rig)?(\.lo)?\.glb$/.exec(url)[1], boxes = (await far)?.get(id)?.boxes;
      if (boxes) src.userData.boxes = Object.fromEntries(Object.entries(boxes).map(([k, b]) => [k, new THREE.Box3(new THREE.Vector3(b[0], b[1], b[2]), new THREE.Vector3(b[3], b[4], b[5]))]));
    }
    return src;
  });
}

// ---------- Лёгкие копии (models/far.glb, tools/far-build.mjs) ----------
let far = null;
// Все машины одним файлом: id → { parts: [{ kind, geometry, matrix }], boxes }. Нет файла — null.
export function loadFar() {
  far ??= loader.loadAsync('models/far.glb').then(({ scene }) => new Map(scene.children.map((n) => {
    const parts = [];
    n.traverse((o) => { if (o.isMesh) { o.updateMatrix(); parts.push({ kind: o.userData.kind, geometry: o.geometry, matrix: o.matrix.clone() }); } });
    return [n.name, { parts, boxes: n.userData.boxes }];
  }))).catch((e) => { console.warn('Лёгкие копии машин не загрузились:', e); return null; });
  return far;
}

// Материалы лёгких копий: стекло и «прочее» — общие на все машины (отдельно для зала и для улицы: там отражается небо).
const farMats = new Map();
function farMat(kind, envMap) {
  const key = kind + (envMap ? ':sky' : '');
  if (!farMats.has(key)) {
    let m;
    if (kind === 'glass') {
      m = windowGlass().clone();
      m.color.set(0xffffff);
      m.opacity = 1; // цвет и прозрачность — в вершинах
    } else {
      m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, metalness: 1, roughness: 1 });
      m.onBeforeCompile = (s) => {
        s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _mr;\nvarying vec4 vMr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMr = _mr;');
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMr;')
          .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = max(vMr.y, 0.04);')
          .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMr.x;')
          .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vMr.z * 4.0;\ndiffuseColor.rgb *= 1.0 - step(0.004, vMr.z);');
      };
      m.customProgramCacheKey = () => 'far-rest';
    }
    m.name = 'far-' + kind;
    m.vertexColors = true;
    farMats.set(key, m);
  }
  const m = farMats.get(key);
  if (envMap) m.envMap = envMap;
  return m;
}

export function buildFarCar(pack, id, spec, { color, envMap = null }) {
  const group = new THREE.Group(), body = new THREE.Group(), paints = [], lowers = [], cfg = spec.glb || {};
  body.scale.setScalar(spec.L / BASES.find((b) => b.id === id).L);
  const add = (p, material) => {
    const m = new THREE.Mesh(p.geometry, material);
    p.matrix.decompose(m.position, m.quaternion, m.scale);
    body.add(m);
  };
  for (const p of pack.get(id).parts) {
    if (p.kind !== 'paint') { add(p, farMat(p.kind, envMap)); continue; }
    for (const list of spec.twoTone ? [paints, lowers] : [paints]) {
      const m = paintMaterial(list === lowers ? { ...color, hex: color.lower || color.hex } : color, cfg.soft ?? 0);
      m.vertexColors = true; // затенение в щелях
      m.side = THREE.DoubleSide;
      m.name = 'paint:far';
      m.userData.paint = true;
      if (envMap) m.envMap = envMap;
      list.push(m);
      add(p, m);
    }
  }
  group.add(body, shadowMesh(spec.L, spec.W));
  group.updateMatrixWorld(true);
  group.traverse((o) => (o.matrixAutoUpdate = false));
  return { group, paints, lowers };
}

// Точные габариты по вершинам (быстрый расчёт по рамкам узлов раздувается у повёрнутых
// частей сжатой модели). Кэшируется на исходной сцене для каждого набора скрытых частей.
function preciseBox(src, scene, key) {
  const boxes = (src.userData.boxes ??= {});
  if (!boxes[key]) {
    scene.updateMatrixWorld(true);
    boxes[key] = new THREE.Box3().setFromObject(scene, true);
  }
  return boxes[key];
}

const LENS =/light|lamp|head|tail|fog|signal|indicator|blinker|reflect|fara|led|drl|stop/i;
const GLASS = /glass|window|windshield|windscreen|steklo|windo/i;
const re = (list) => (list && list.length ? new RegExp(list.join('|'), 'i') : null);

let tint = null;
function windowGlass() {
  tint ??= new THREE.MeshPhysicalMaterial({
    name: 'window-glass',
    color: 0x303941, metalness: 0, roughness: 0.065, transparent: true, opacity: 0.48,
    ior: 1.52, clearcoat: 0.65, clearcoatRoughness: 0.06,
    depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide,
    forceSinglePass: true, // иначе three.js рисует двусторонние прозрачные материалы в два прохода и каждый кадр пересобирает программу
  });
  return tint;
}

// Стекло с преломлением (transmission) в three.js требует отдельного прохода рендера —
// для восьми машин это слишком дорого, поэтому делаем обычную прозрачность.
function isGlass(m) {
  return m.transmission > 0 || (GLASS.test(m.name) && !/trim|surround|surr|plastic|chrome|norm/i.test(m.name)) || (m.transparent && m.opacity < 0.95 && !m.alphaTest);
}

// src — сцена из GLB; spec — машина из data.js. spec.glb — настройки модели:
//   paint: [рег. выражения] — материалы кузова (перекрашиваются),  hide: [...] — спрятать,
//   lens: [...] — прозрачные стёкла фар,  mats: { 'выражение': { color, metalness, roughness, emissive, ... } } — поправить материал,
//   rotY / flip — разворот,  y — подъём.
// Возвращает { group, paints, lowers }: group уже повёрнут носом в +x, стоит на y=0 и имеет длину spec.L.
export function buildModelCar(src, spec, opts = {}) {
  const cfg = spec.glb || {};
  const scene = src.clone(true);
  const paintRe = re(cfg.paint);
  const hideRe = re(cfg.hide);
  const color0 = (opts.color || spec.colors?.[0]) ?? { hex: '#111111' };
  const paints = new Map();
  const lowers = [];
  const cloned = new Map();
  const lensRe = re(cfg.lens);
  const overrides = Object.entries(cfg.mats || {}).map(([k, v]) => [new RegExp(k, 'i'), v]);
  const fixed = new Map();

  const convert = (m) => {
    const r = convert0(m);
    const ov = overrides.find(([x]) => x.test(m.name));
    if (!ov || r.userData.paint) return r;
    if (!fixed.has(m)) {
      const c = r.clone();
      for (const [k, v] of Object.entries(ov[1])) {
        if (c[k]?.isColor) c[k].set(v);
        else c[k] = v;
      }
      c.needsUpdate = true;
      fixed.set(m, c);
    }
    return fixed.get(m);
  };

  const convert0 = (m) => {
    if (paintRe?.test(m.name)) {
      if (!paints.has(m)) {
        const p = paintMaterial(color0, cfg.soft ?? 0);
        p.name = 'paint:' + m.name;
        p.userData.paint = true;
        if (cfg.paintMap) p.map = m.map;
        p.aoMap = m.aoMap;
        p.aoMapIntensity = m.aoMapIntensity ?? 1;
        // Карту нормалей краски (металлик-«зерно», вмятины) не берём: на гладком лаке она даёт рябь.
        if (cfg.paintNormal && m.normalMap) {
          p.normalMap = m.normalMap;
          p.normalScale.copy(m.normalScale);
        }
        if (opts.envMap) p.envMap = opts.envMap;
        paints.set(m, p);
      }
      return paints.get(m);
    }
    if (isGlass(m)) {
      if (!LENS.test(m.name) && !lensRe?.test(m.name)) {
        if (!cloned.has(m)) {
          const g = windowGlass().clone();
          if (opts.envMap) g.envMap = opts.envMap;
          cloned.set(m, g);
        }
        return cloned.get(m);
      }
      if (!cloned.has(m)) {
        const c = m.clone();
        c.transmission = 0;
        c.transparent = true;
        c.opacity = Math.min(m.opacity, 0.28);
        if(c.isMeshStandardMaterial){
          c.roughness=0.075;
          c.metalness=0;
          c.envMapIntensity=1.35;
          if(opts.envMap) c.envMap=opts.envMap;
        }
        c.depthWrite = false;
        c.forceSinglePass = true;
        cloned.set(m, c);
      }
      return cloned.get(m);
    }
    if (m.transmission > 0) {
      if (!cloned.has(m)) cloned.set(m, Object.assign(m.clone(), { transmission: 0 }));
      return cloned.get(m);
    }
    if (!cloned.has(m) && (opts.envMap || /tire|tyre|rubber|chrome|leather|alcantara|fabric|carpet|wood|rim|brake.?disc/i.test(m.name))) {
      const c = m.clone();
      if (opts.envMap) c.envMap = opts.envMap;
      if (c.isMeshStandardMaterial) {
        if (/leather|alcantara|fabric|carpet|wood/i.test(m.name)){
          c.metalness=0;
          if(!c.roughnessMap) c.roughness=/wood/i.test(m.name)?0.34:/leather/i.test(m.name)?0.58:0.91;
        }
        else if (/tire|tyre|rubber/i.test(m.name)) { c.metalness = 0; c.roughness = 0.88; }
        else if (/chrome/i.test(m.name) && !/black|window/i.test(m.name)) { c.metalness = 0.95; c.roughness = 0.17; }
        else if (/rim|brake.?disc/i.test(m.name)) { c.metalness = 0.8; c.roughness = 0.32; }
      }
      cloned.set(m, c);
    }
    return cloned.get(m) || m;
  };

  const hidden = [];
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const list = Array.isArray(o.material) ? o.material : [o.material];
    if (hideRe && (hideRe.test(o.name) || list.some((m) => hideRe.test(m.name)))) return hidden.push(o);
    const out = list.map(convert);
    o.material = Array.isArray(o.material) ? out : out[0];
  });
  hidden.forEach((o) => o.removeFromParent());
  scene.traverse((o) => {
    if (!o.isMesh) return;
    for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.transparent) m.forceSinglePass = true;
  });

  // Двухцветная окраска (Maybach): нижняя половина — копия кузова со своим материалом,
  // разделение по высоте делает setupTwoTone плоскостями отсечения.
  if (spec.twoTone) {
    const lowerOf = new Map();
    const meshes = [];
    scene.traverse((o) => o.isMesh && [...paints.values()].includes(o.material) && meshes.push(o));
    for (const o of meshes) {
      if (!lowerOf.has(o.material)) {
        const l = paintMaterial({ ...color0, hex: color0.lower || color0.hex }, cfg.soft ?? 0);
        l.normalMap = o.material.normalMap;
        l.aoMap = o.material.aoMap;
        l.aoMapIntensity = o.material.aoMapIntensity;
        l.envMap = o.material.envMap;
        l.normalScale.copy(o.material.normalScale);
        lowerOf.set(o.material, l);
        lowers.push(l);
      }
      const copy = new THREE.Mesh(o.geometry, lowerOf.get(o.material));
      copy.position.copy(o.position); copy.quaternion.copy(o.quaternion); copy.scale.copy(o.scale);
      copy.userData.motion=o.userData.motion;
      o.parent.add(copy);
    }
  }

  // Нос в +x, длина spec.L, колёса на y=0, центр в нуле.
  const b0 = preciseBox(src, scene, String(cfg.hide || ''));
  const size = b0.getSize(new THREE.Vector3());
  const rot = (cfg.rotY ?? (size.z > size.x ? Math.PI / 2 : 0)) + (cfg.flip ? Math.PI : 0);
  const box = b0.clone().applyMatrix4(new THREE.Matrix4().makeRotationY(rot));
  const s = spec.L / box.getSize(size).x;
  const c = box.getCenter(new THREE.Vector3());
  scene.rotation.y = rot;
  scene.scale.setScalar(s);
  scene.position.set(-c.x * s, -box.min.y * s + (cfg.y || 0), -c.z * s);

  const group = new THREE.Group();
  group.add(scene);
  const sh = shadowMesh(spec.L, spec.W);
  group.add(sh);
  group.updateMatrixWorld(true);
  group.traverse((o) => {
    o.matrixAutoUpdate = false;
    if (o.isMesh) o.frustumCulled = true;
  });
  return { group, motion: rigCar(group,spec), paints: [...paints.values()], lowers };
}
