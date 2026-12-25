// Свет на улице: отражение неба на уличных материалах и настоящие тени от солнца.
// Карта теней одна на весь квартал и считается один раз (здания и припаркованные машины не двигаются) — на кадр это почти ничего не стоит.
import * as THREE from 'three';
import { SUN } from './layout.js';

// На улице солнце в несколько раз ярче, чем тот же свет в зале (он там заменяет лампы). Источник один: усиление получают только
// предметы, принимающие тени, то есть уличные. Множитель идёт в шейдер через shadow.radius — при мягких тенях PCFSoft он свободен.
const chunk = 'directLight.color *= ( directLight.visible && receiveShadow ) ? getShadow(';
for (const [k, src] of Object.entries(THREE.ShaderChunk)) {
  const i = k === 'lights_fragment_begin' ? src.indexOf('NUM_DIR_LIGHT_SHADOWS') : -1;
  if (i < 0) continue;
  const at = src.indexOf(chunk, src.indexOf('directionalLightShadow = directionalLightShadows'));
  if (at < 0) { console.warn('Усиление солнца не подключено: изменился шейдер three.js'); continue; }
  THREE.ShaderChunk[k] = src.slice(0, at) + src.slice(at).replace(chunk, 'directLight.color *= ( directLight.visible && receiveShadow ) ? directionalLightShadow.shadowRadius * getShadow(');
}
export const SUN_GAIN = 3.1;

const AREA = { x0: -112, x1: 84, z0: -62, z1: 46 }; // где нужны тени
const SKY = 0.62; // доля неба в общем свете на улице
const box = new THREE.Box3();

// Всё, что стоит на улице: снаружи зала или в группе «улица».
function outdoorMeshes(scene, street) {
  const inside = new Set(), out = [];
  const add = (o, forced) => {
    if (!o.isMesh || !o.geometry.attributes.position) return;
    if (o.isInstancedMesh) { o.computeBoundingBox(); box.copy(o.boundingBox).applyMatrix4(o.matrixWorld); } else box.setFromObject(o);
    const outside = forced || box.max.z > 0.045 || box.min.z < -28.05 || box.min.x < -24.05 || box.max.x > 40.05;
    if (box.min.x > 300) return; // помещения Toyota стоят далеко в стороне
    if (outside) out.push([o, box.max.y, box.getSize(new THREE.Vector3())]); else for (const m of [o.material].flat()) inside.add(m);
  };
  scene.traverse((o) => { let p = o, forced = false; while (p) { if (p === street) forced = true; p = p.parent; } add(o, forced); });
  return { out, inside };
}

export function createSunlight({ renderer, scene, sun, street, skyEnv, floor, mobile }) {
  scene.updateMatrixWorld(true);
  const { out, inside } = outdoorMeshes(scene, street), twin = new Map();
  for (const [o, top, size] of out) {
    if (o === floor) continue;
    // Материал, который есть и в зале, на улице заменяем копией: в ней отражается небо, а не лампы
    const swap = (m) => {
      if (!m.isMeshStandardMaterial || m.envMap) return m;
      if (!inside.has(m)) { m.envMap = skyEnv; m.envMapIntensity = SKY; return m; }
      if (!twin.has(m)) { const c = m.clone(); c.envMap = skyEnv; if (Object.hasOwn(m, 'onBeforeCompile')) { c.onBeforeCompile = m.onBeforeCompile; c.customProgramCacheKey = m.customProgramCacheKey; } c.envMapIntensity = SKY; twin.set(m, c); }
      return twin.get(m);
    };
    o.material = Array.isArray(o.material) ? o.material.map(swap) : swap(o.material);
    const list = [o.material].flat(), solid = list.every((m) => m.depthWrite && m.blending === THREE.NormalBlending && !(m.transparent && m.opacity < 0.95)) && o.visible && !o.material.isShaderMaterial;
    o.receiveShadow = list.some((m) => m.isMeshStandardMaterial) && Math.max(size.x, size.z) > 0.3;
    o.castShadow = solid && top > 0.25 && Math.max(size.x, size.y, size.z) < 260 && !(size.y < 0.02);
  }

  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  renderer.shadowMap.autoUpdate = false;
  sun.castShadow = true;
  const cx = (AREA.x0 + AREA.x1) / 2, cz = (AREA.z0 + AREA.z1) / 2, dir = new THREE.Vector3(...SUN).normalize();
  sun.target.position.set(cx, 0, cz);
  sun.position.copy(dir).multiplyScalar(160).add(sun.target.position);
  scene.add(sun.target);
  sun.target.updateMatrixWorld();
  sun.updateMatrixWorld();
  // Рамка камеры теней — ровно по нужной площади
  const cam = sun.shadow.camera, look = new THREE.Matrix4().lookAt(sun.position, sun.target.position, new THREE.Vector3(0, 1, 0)).setPosition(sun.position).invert(), b = new THREE.Box3(), p = new THREE.Vector3();
  for (const x of [AREA.x0, AREA.x1]) for (const z of [AREA.z0, AREA.z1]) for (const y of [0, 12]) b.expandByPoint(p.set(x, y, z).applyMatrix4(look));
  Object.assign(cam, { left: b.min.x, right: b.max.x, bottom: b.min.y, top: b.max.y, near: 1, far: 360 });
  cam.updateProjectionMatrix();
  const max = Math.min(renderer.capabilities.maxTextureSize, mobile ? 2048 : 4096), w = b.max.x - b.min.x, h = b.max.y - b.min.y;
  sun.shadow.mapSize.set(max, Math.max(1024, Math.round((max * h) / w / 256) * 256));
  sun.shadow.bias = -0.0004;
  sun.shadow.normalBias = 0.06;
  sun.shadow.radius = SUN_GAIN;

  return {
    // Пересчитать тени в ближайшем кадре: на улице встали машины. Группы улицы на этот кадр показываем целиком.
    refresh(cars) {
      for (const c of cars) if (c.sky && c.far) c.far.group.traverse((o) => { if (o.isMesh && o.name !== 'shadow') o.castShadow = true; });
      const shown = [], cam0 = new THREE.PerspectiveCamera(1, 1, 0.1, 0.2);
      street.traverse((o) => { if (!o.visible && o.isGroup) { shown.push(o); o.visible = true; } });
      renderer.shadowMap.needsUpdate = true;
      cam0.layers.set(31); // сам кадр пустой, нужна только карта теней
      sun.layers.enable(31);
      scene.updateMatrixWorld(true);
      const all = [];
      scene.traverse((o) => { if (o.isMesh && o.castShadow) { o.layers.enable(31); all.push([o, o.frustumCulled]); o.frustumCulled = o.isInstancedMesh ? false : o.frustumCulled; } });
      renderer.setScissorTest(true);
      renderer.setScissor(0, 0, 1, 1);
      renderer.render(scene, cam0);
      renderer.setScissorTest(false);
      for (const [o, f] of all) { o.layers.disable(31); o.frustumCulled = f; }
      for (const o of shown) o.visible = false;
    },
  };
}
