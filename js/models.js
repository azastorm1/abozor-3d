// Настоящие 3D-модели машин (GLB из models/). Пока модель грузится или если файла нет,
// в салоне стоит процедурная машина из cars.js — сайт работает в любом случае.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';
import { paintMaterial, shadowMesh } from './cars.js';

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
  if (!cache.has(url)) cache.set(url, loader.loadAsync(url).then((g) => g.scene));
  return cache.get(url);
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
    color: 0x0b0d11, metalness: 0, roughness: 0.03, transparent: true, opacity: 0.78,
    depthWrite: false, envMapIntensity: 1.6, side: THREE.DoubleSide,
    forceSinglePass: true, // иначе three.js рисует двусторонние прозрачные материалы в два прохода и каждый кадр пересобирает программу
  });
  return tint;
}

// Стекло с преломлением (transmission) в three.js требует отдельного прохода рендера —
// для восьми машин это слишком дорого, поэтому делаем обычную прозрачность.
function isGlass(m) {
  return m.transmission > 0 || GLASS.test(m.name) || (m.transparent && m.opacity < 0.95);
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
        const p = paintMaterial(color0);
        p.name = 'paint:' + m.name;
        p.userData.paint = true;
        if (cfg.paintMap) p.map = m.map;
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
        const g = windowGlass();
        return opts.envMap ? Object.assign(g.clone(), { envMap: opts.envMap }) : g;
      }
      if (!cloned.has(m)) {
        const c = m.clone();
        c.transmission = 0;
        c.transparent = true;
        c.opacity = Math.min(m.opacity, 0.35);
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
    if (opts.envMap && !cloned.has(m)) cloned.set(m, Object.assign(m.clone(), { envMap: opts.envMap }));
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
        const l = paintMaterial({ ...color0, hex: color0.lower || color0.hex });
        l.normalMap = o.material.normalMap;
        l.normalScale.copy(o.material.normalScale);
        lowerOf.set(o.material, l);
        lowers.push(l);
      }
      const copy = new THREE.Mesh(o.geometry, lowerOf.get(o.material));
      copy.position.copy(o.position); copy.quaternion.copy(o.quaternion); copy.scale.copy(o.scale);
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
  return { group, paints: [...paints.values()], lowers };
}
