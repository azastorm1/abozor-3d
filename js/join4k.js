// Та же машина «4K», но для показа издали: полсотни деталей с одинаковым устройством материала собраны в одну сетку.
// Цвет, блеск и свечение каждой детали лежат в вершинах, поэтому видеокарта рисует машину за 5–8 обращений вместо 50.
// Форма, краска, стёкла, номер и затенение те же; нет только мелкой фактуры кожи и пластика — с семи метров она меньше точки экрана.
import * as THREE from 'three';

const GLASS = new Set(['glass', 'glassfront', 'glassrear', 'roofglass', 'headglass', 'signalglass', 'lens', 'tailglass']);
// Свой рисунок, который видно издали, — такие детали остаются как есть
const KEEP = new Set(['paint', 'plate', 'roofglassin']);

// Уменьшенная копия картинки в обычной памяти: из неё берётся цвет вершины. Делается, пока картинка ещё распакована (js/car4k.js).
const SIZE = 64;
let canvas = null;
export function thumb(bitmap) {
  canvas ??= Object.assign(document.createElement('canvas'), { width: SIZE, height: SIZE }).getContext('2d', { willReadFrequently: true });
  canvas.clearRect(0, 0, SIZE, SIZE);
  canvas.drawImage(bitmap, 0, 0, SIZE, SIZE);
  const px = canvas.getImageData(0, 0, SIZE, SIZE).data, avg = [0, 0, 0, 0];
  for (let i = 0; i < px.length; i++) avg[i & 3] += px[i];
  return { px, avg: avg.map((x) => x / (SIZE * SIZE)) };
}
// Маленькая плитка (кожа, ковёр) — средний цвет; картинка целой детали — цвет в этом месте
const pick = (t, u, v, d) => {
  if (t.tile) return t.avg[d] / 255;
  const x = Math.min(SIZE - 1, Math.floor((u - Math.floor(u)) * SIZE)), y = Math.min(SIZE - 1, Math.floor((v - Math.floor(v)) * SIZE));
  return t.px[(y * SIZE + x) * 4 + d] / 255;
};
const LIN = Float32Array.from({ length: 256 }, (_, i) => new THREE.Color().setRGB(i / 255, 0, 0, THREE.SRGBColorSpace).r);

const masked = (m) => m.alphaTest > 0 || (m.transparent && !GLASS.has(m.userData.k4));

// Что во что собирать: { join: [сетки], glass: [сетки], paint: [сетки], keep: [сетки] }
function sort(scene, big) {
  const r = { join: [], glass: [], paint: [], keep: [] };
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const m = o.material, k = m.userData.k4;
    if (k === 'paint') r.paint.push(o);
    else if (GLASS.has(k)) r.glass.push(o);
    else if (!big.has(k)) return;
    else if (KEEP.has(k) || masked(m) || (k === 'tail' && m.map)) r.keep.push(o);
    else r.join.push(o);
  });
  return r;
}

// Собрать геометрию (один раз на модель: у одинаковых машин она общая). step — по куску за кадр.
export async function joinGeometry(scene, big, step) {
  scene.updateMatrixWorld(true);
  const parts = sort(scene, big), back = new THREE.Matrix4().copy(scene.matrixWorld).invert(), out = {};
  for (const kind of ['join', 'glass', 'paint']) {
    const list = parts[kind];
    if (!list.length) continue;
    let nv = 0, ni = 0;
    for (const o of list) { nv += o.geometry.attributes.position.count; ni += o.geometry.index.count; }
    const pos = new Float32Array(nv * 3), nor = new Int8Array(nv * 4), uv1 = new Uint16Array(nv * 2), col = kind !== 'paint' && new Uint16Array(nv * 4), mr = kind === 'join' && new Uint8Array(nv * 4), idx = nv > 65535 ? new Uint32Array(ni) : new Uint16Array(ni);
    let v0 = 0, i0 = 0;
    await step(list.map((o) => () => {
      const g = o.geometry, a = g.attributes, n = a.position.count, m = o.material, M = new THREE.Matrix4().multiplyMatrices(back, o.matrixWorld), N = new THREE.Matrix3().getNormalMatrix(M), p = new THREE.Vector3();
      const flip = M.determinant() < 0, coat = m.clearcoat > 0.5, studio = m.userData.studio?.value ?? 0, glow = Math.max(m.emissive.r, m.emissive.g, m.emissive.b) * m.emissiveIntensity;
      const map = m.map?.userData.thumb, orm = m.roughnessMap?.userData.thumb, uv = a.uv, ao = a.uv1 && m.aoMap ? m.aoMapIntensity : 0;
      const base = glow > 0.01 && !m.emissiveMap ? m.emissive : m.color, up = m.emissiveMap ? 0 : glow;
      for (let i = 0; i < n; i++) {
        const j = v0 + i;
        p.fromBufferAttribute(a.position, i).applyMatrix4(M).toArray(pos, j * 3);
        p.fromBufferAttribute(a.normal, i).applyMatrix3(N).normalize();
        nor[j * 4] = p.x * 127; nor[j * 4 + 1] = p.y * 127; nor[j * 4 + 2] = p.z * 127;
        if (a.uv1) { uv1[j * 2] = Math.min(1, Math.max(0, a.uv1.getX(i))) * 65535; uv1[j * 2 + 1] = Math.min(1, Math.max(0, a.uv1.getY(i))) * 65535; }
        if (!col) continue;
        const u = uv ? uv.getX(i) : 0, v = uv ? uv.getY(i) : 0, c = (d, x) => Math.min(1, x * (map ? LIN[Math.round(pick(map, u, v, d) * 255)] : 1)) * 65535;
        col[j * 4] = c(0, base.r); col[j * 4 + 1] = c(1, base.g); col[j * 4 + 2] = c(2, base.b);
        col[j * 4 + 3] = (kind === 'glass' ? m.opacity : ao) * 65535;
        if (!mr) continue;
        const rough = coat ? Math.max(0.04, m.clearcoatRoughness) : Math.max(0.04, m.roughness * (orm ? pick(orm, u, v, 1) : 1)), metal = m.metalness * (orm && m.metalnessMap ? pick(orm, u, v, 2) : 1);
        mr[j * 4] = metal * 255; mr[j * 4 + 1] = rough * 255; mr[j * 4 + 2] = Math.min(1, up / 4) * 255; mr[j * 4 + 3] = Math.min(1, (coat ? 1.5 : studio) / 2) * 255;
      }
      const src = g.index.array, k = src.length;
      for (let i = 0; i < k; i += 3) { idx[i0 + i] = src[i] + v0; idx[i0 + i + 1] = src[i + (flip ? 2 : 1)] + v0; idx[i0 + i + 2] = src[i + (flip ? 1 : 2)] + v0; }
      v0 += n;
      i0 += k;
    }));
    const g = (out[kind] = new THREE.BufferGeometry());
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 4, true));
    g.setAttribute('uv1', new THREE.BufferAttribute(uv1, 2, true));
    if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 4, true));
    if (mr) g.setAttribute('_mr', new THREE.BufferAttribute(mr, 4, true));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeBoundingSphere();
    g.computeBoundingBox(); // снимок отражений спрашивает рамку позже, когда вершин в обычной памяти уже нет
    // копия в обычной памяти больше не нужна: она уже в видеопамяти
    for (const a of [...Object.values(g.attributes), g.index]) a.onUpload(function () { this.array = null; });
  }
  return out;
}

// Поставить собранные сетки рядом с настоящими деталями. geo — из joinGeometry, mats — общие материалы этого места (зал, улица).
// Возвращает переключатель: (fine) => … — true: настоящие детали, false: собранные.
export function joinCar(car, geo, big, mats, strip) {
  const { scene } = car, parts = sort(scene, big), any = parts.join[0]?.material;
  if (!mats.has('join')) {
    const m = new THREE.MeshStandardMaterial({ name: 'k4-join', vertexColors: true, side: parts.join.some((o) => o.material.side === THREE.DoubleSide) ? THREE.DoubleSide : THREE.FrontSide });
    m.aoMap = parts.join.find((o) => o.material.aoMap)?.material.aoMap ?? null;
    m.userData.k4 = 'join';
    m.userData.studio = { value: 1, base: 1 };
    m.onBeforeCompile = (s) => {
      s.uniforms.uStudio = m.userData.studio;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec4 _mr;\nvarying vec4 vMr;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvMr = _mr;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec4 vMr;\nuniform float uStudio;')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vMr.y;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vMr.x;')
        .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = diffuseColor.rgb * vMr.z * 4.0;\ndiffuseColor.rgb *= 1.0 - step( 0.004, vMr.z );')
        .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
#ifdef RE_IndirectSpecular
  vec3 rJoin = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
  radiance += ${strip('rJoin', 'vMr.w * 2.0 * uStudio')};
#endif`)
        .replace('#include <aomap_fragment>', /* glsl */ `
#ifdef USE_AOMAP
  float ambientOcclusion = ( texture2D( aoMap, vAoMapUv ).r - 1.0 ) * vColor.a + 1.0, aoDirect = smoothstep( 0.0, 0.55, ambientOcclusion );
  reflectedLight.indirectDiffuse *= ambientOcclusion;
  reflectedLight.directDiffuse *= aoDirect;
  reflectedLight.directSpecular *= aoDirect;
  #if defined( USE_ENVMAP ) && defined( STANDARD )
    float dotNV = saturate( dot( geometryNormal, geometryViewDir ) );
    reflectedLight.indirectSpecular *= computeSpecularOcclusion( dotNV, ambientOcclusion, material.roughness );
  #endif
#endif`);
    };
    m.customProgramCacheKey = () => 'k4-join';
    mats.set('join', m);
    const src = parts.glass[0]?.material;
    if (src) {
      const g = src.clone(); // копия теряет правку шейдера — возвращаем
      g.onBeforeCompile = src.onBeforeCompile;
      g.customProgramCacheKey = src.customProgramCacheKey;
      g.userData = { k4: 'glass' };
      g.name = 'k4-joinglass';
      g.color.set(0xffffff);
      g.opacity = 1;
      g.vertexColors = true;
      mats.set('glass', g);
    }
  }
  const list = [];
  for (const [kind, m] of [['join', mats.get('join')], ['glass', mats.get('glass')], ['paint', car.paint]]) {
    if (!geo[kind] || !m) continue;
    const o = new THREE.Mesh(geo[kind], m);
    o.name = 'join-' + kind;
    o.visible = false;
    o.raycast = () => {};
    if (kind === 'glass') o.renderOrder = 2;
    o.userData.hi = (any ?? car.paint) && parts.paint[0]?.userData.hi;
    if (kind !== 'paint') { m.envMap = car.paint?.envMap ?? any.envMap; m.envMapIntensity = car.paint?.envMapIntensity ?? any.envMapIntensity; car.mats.push(m); }
    scene.add(o);
    list.push(o);
  }
  const keep = new Set([...parts.keep, ...list]), rest = [];
  scene.traverse((o) => { if (o.isMesh && !keep.has(o)) rest.push(o); });
  return (fine) => {
    for (const o of rest) o.visible = fine;
    for (const o of list) o.visible = !fine;
  };
}
