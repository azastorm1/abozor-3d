// Машина «4K»: готовый GLB из models/4k (свои материалы, картинки до 4096 px, запечённое затенение) → то, что можно ставить в сцену.
// Отличия от обычной машины (js/models.js): материалы не подменяются, стёкла отражают честно (блик не гаснет вместе с прозрачностью),
// затенение действует и на прямой свет, отражения берутся из карты окружения высокого разрешения.
import * as THREE from 'three';
import { settled } from './primer.js';
import { joinCar, joinGeometry, thumb } from './join4k.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader();
loader.setMeshoptDecoder(MeshoptDecoder);
const BASE = 'models/4k/';

// models/4k/index.json пишет tools/4k: какие машины есть в 4K.
// { id: { file, size, box: [минимум xyz, максимум xyz], ground: [ширина, длина тени], tex: { картинка: байт }, views: { … } } }
// Картинки лежат отдельно от модели: tex/ — общие для всех машин, <id>/ — только этой.
let index = null;
export function load4kIndex() {
  index ??= fetch(BASE + 'index.json').then((r) => (r.ok ? r.json() : {})).catch(() => ({}));
  return index;
}

// models/4k/mid.json пишет tools/4k/mid.mjs: те же машины и те же материалы, но граней втрое меньше, а картинки до 1024 px.
// Все машины зала сразу помещаются в видеопамять, телефон тоже справляется. { cars: { id: { file, size } }, tex: { картинка: [файл, байт] } }
let mid = null;
export function loadMidIndex() {
  mid ??= Promise.all([load4kIndex(), fetch(BASE + 'mid.json').then((r) => (r.ok ? r.json() : null)).catch(() => null)])
    .then(([full, m]) => (m ? { full, ...m, has: (id) => !!(full[id] && m.cars[id]) } : null));
  return mid;
}

const COAT = new Set(['paint', 'gloss']);
const GLASS = new Set(['glass', 'glassfront', 'glassrear', 'roofglass', 'roofglassin', 'headglass', 'signalglass', 'lens', 'tailglass']);

// Затенение щелей и арок гасит и прямой свет: теней от солнца и ламп в зале нет, без этого внутри арок «светится».
const AO_DIRECT = /* glsl */ `
#include <aomap_fragment>
#ifdef USE_AOMAP
  float aoDirect = smoothstep( 0.0, 0.55, ambientOcclusion );
  reflectedLight.directDiffuse *= aoDirect;
  reflectedLight.directSpecular *= aoDirect;
  #ifdef USE_CLEARCOAT
    clearcoatSpecularDirect *= aoDirect;
  #endif
#endif`;

// Пол и стены зала тёмные: чёрный лак и хром в них теряют форму. Фотографы в таком случае ставят мягкий свет:
// здесь это светлая полоса от пола к горизонту, которая видна только в отражениях. userData.studio — сила, 0 — выключить.
const STRIP = (dir, k = 'uStudio') => `${k} * smoothstep( 0.03, -0.05, ${dir}.y ) * mix( 0.46, 0.12, smoothstep( 0.02, -0.5, ${dir}.y ) ) * vec3( 1.0, 0.985, 0.96 )`;

// Свой рельеф машины (швы и складки, по развёртке исходника) под общей мелкой фактурой кожи и пластика.
// K4_OWN — блеск у детали тоже свой: на серебре и чёрном глянце мелкой фактуры нет.
const RELIEF = /* glsl */ `#include <normal_fragment_maps>
#if defined( K4_RELIEF ) && defined( USE_MAP ) && defined( USE_NORMALMAP_TANGENTSPACE )
  #ifdef K4_OWN
    normal = normalize( mix( nonPerturbedNormal, normal, smoothstep( 0.32, 0.5, roughnessFactor ) ) );
  #endif
  mat3 reliefT = getTangentFrame( - vViewPosition, normal, vMapUv );
  reliefT[ 0 ] *= faceDirection;
  reliefT[ 1 ] *= faceDirection;
  normal = normalize( reliefT * ( texture2D( uRelief, vMapUv ).xyz * 2.0 - 1.0 ) );
#endif`;

// studio — сила полосы для металла (хром решётки, диски); у большинства деталей её нет
function patchAO(m, studio, relief) {
  if (studio) m.userData.studio = { value: studio, base: studio };
  if (relief) m.userData.relief = { value: null, toJSON: () => null }; // копия материала переписывает userData через JSON: картинке там не место
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <aomap_fragment>', AO_DIRECT);
    if (relief) {
      s.uniforms.uRelief = m.userData.relief;
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D uRelief;')
        .replace('#include <normal_fragment_maps>', RELIEF);
    }
    if (!studio) return;
    s.uniforms.uStudio = m.userData.studio;
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uStudio;')
      .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
#ifdef RE_IndirectSpecular
  vec3 rMetal = inverseTransformDirection( reflect( - geometryViewDir, geometryNormal ), viewMatrix );
  radiance += ${STRIP('rMetal')};
#endif`);
  };
  m.customProgramCacheKey = () => (studio ? 'k4-metal' : 'k4-ao') + (relief ? (m.userData.own ? '-own' : '-relief') : '');
}

const P = new THREE.Plane();

// Лак. tone — двухцветная окраска: { planes, root, low, at }. Граница считается в каждой точке, вторая копия кузова не нужна.
function patchCoat(m, tone) {
  m.userData.studio = { value: 1.5 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uStudio = m.userData.studio;
    if (tone) {
      s.uniforms.uTone = { value: tone.at };
      s.uniforms.uLow = { value: tone.low };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uTone[ 2 ];\nvarying vec2 vTone;')
        .replace('#include <project_vertex>', /* glsl */ `#include <project_vertex>
  vec4 toneAt = modelMatrix * vec4( transformed, 1.0 );
  vTone = vec2( dot( uTone[ 0 ], toneAt ), dot( uTone[ 1 ], toneAt ) ); // метров до границы: выше — плюс`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nuniform vec4 uLow;\nvarying vec2 vTone;')
        .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
  float toneH = min( vTone.x, vTone.y ), toneW = 0.7 * fwidth( toneH ), tone = smoothstep( - toneW, toneW, toneH );
  diffuseColor.rgb = mix( uLow.rgb, diffuseColor.rgb, tone );`);
    }
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uStudio;')
      .replace('#include <lights_fragment_maps>', /* glsl */ `#include <lights_fragment_maps>
#if defined( USE_CLEARCOAT ) && defined( RE_IndirectSpecular )
  vec3 rCoat = inverseTransformDirection( reflect( - geometryViewDir, geometryClearcoatNormal ), viewMatrix );
  clearcoatRadiance += ${STRIP('rCoat', tone ? 'mix( uLow.a, uStudio, tone )' : 'uStudio')};
#endif`)
      .replace('#include <aomap_fragment>', AO_DIRECT);
  };
  m.customProgramCacheKey = () => (tone ? 'k4-coat2' : 'k4-coat');
  if (tone) m.onBeforeRender = () => tone.planes.forEach((p, i) => { P.copy(p).applyMatrix4(tone.root.matrixWorld); tone.at[i].set(P.normal.x, P.normal.y, P.normal.z, P.constant); });
}

// Стекло: цвет стекла ослабляет то, что за ним, а отражение складывается поверх целиком.
function patchGlass(m) {
  m.transparent = true;
  m.depthWrite = false;
  m.forceSinglePass = true;
  m.blending = THREE.CustomBlending;
  m.blendSrc = THREE.OneFactor;
  m.blendDst = THREE.OneMinusSrcAlphaFactor;
  m.blendSrcAlpha = THREE.OneFactor;
  m.blendDstAlpha = THREE.OneMinusSrcAlphaFactor;
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', /* glsl */ `
      gl_FragColor = vec4( totalSpecular + ( totalDiffuse + totalEmissiveRadiance ) * diffuseColor.a, diffuseColor.a );`);
  };
  m.customProgramCacheKey = () => 'k4-glass';
}

// color — как в js/data.js: { hex, metal, matte, lower }
export function setPaint4k(car, c) {
  const m = car.paint;
  if (!m) return;
  m.color.set(c.hex);
  m.metalness = c.metal ? 0.55 : c.matte ? 0.1 : 0.12;
  m.roughness = c.matte ? 0.52 : c.metal ? 0.3 : 0.34;
  m.specularIntensity = c.metal || c.matte ? 1 : 0.22; // у глянцевой краски блестит лак, а не сам пигмент — чёрный остаётся чёрным
  m.clearcoat = c.matte ? 0 : 1;
  m.clearcoatRoughness = 0.012;
  const studio = ({ r, g, b }) => 1.6 - 0.9 * Math.min(1, (0.2126 * r + 0.7152 * g + 0.0722 * b) / 0.08); // светлым и ярким цветам лишний свет не нужен
  if (m.userData.studio) m.userData.studio.base = studio(m.color);
  if (car.tone) { const low = new THREE.Color(c.lower || c.hex); car.tone.base = studio(low); car.tone.low.set(low.r, low.g, low.b, 0); }
  setStrip4k(car);
  m.needsUpdate = true;
}

// Светлая полоса у пола — свет зала. На улице её почти нет, ночью нет совсем: k — сколько от неё осталось.
export function setStrip4k(car, k = car.strip ?? 1) {
  car.strip = k;
  for (const m of car.mats) { const s = m.userData.studio; if (s) s.value = (s.base ?? 1.5) * k; }
  if (car.tone) car.tone.low.w = (car.tone.base ?? 1) * k;
}

// Карта отражений и её сила для всех материалов машины
export function setEnv4k(car, texture, intensity = 1.1) {
  for (const m of car.mats) {
    if (texture) m.envMap = texture;
    m.envMapIntensity = intensity;
  }
}

async function download(url, { signal, got }) {
  const r = await fetch(url, { signal });
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  if (!r.body) return r.blob();
  const reader = r.body.getReader(), parts = [];
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return new Blob(parts);
    parts.push(value);
    got?.(value.length);
  }
}

// Картинка 4096×4096 — это 64 МБ: целиком она уходит в видеопамять 50–80 мс, и кадр дёргается. Делим на полосы.
function uploadParts(renderer, t) {
  const { width: w, height: h } = t.image, rows = Math.max(1, Math.floor((1 << 20) / w));
  if (h <= rows) return [() => renderer.initTexture(t)];
  const parts = [() => { t.source.dataReady = false; renderer.initTexture(t); t.source.dataReady = true; }]; // только место под картинку
  for (let y = 0; y < h; y += rows) {
    const box = new THREE.Box2(new THREE.Vector2(0, y), new THREE.Vector2(w, Math.min(h, y + rows)));
    parts.push(() => {
      t.generateMipmaps = y + rows >= h; // уменьшенные копии — один раз, после последней полосы
      renderer.copyTextureToTexture(t, t, box, box.min);
      t.generateMipmaps = true;
    });
  }
  return parts;
}

// Выполнить кусок (или список кусков) сразу: так работает страница 4k.html
const now = async (fn) => { let r; for (const f of [fn].flat()) r = f(); return r; };

// Общие картинки (кожа, пластик, карбон…) остаются в видеопамяти и для следующих машин
const shared = new Map();
const isShared = (name) => name.startsWith('tex/');
const COLOR = new Set(['map', 'emissiveMap']);
const SMALL = new Set(['map', 'roughnessMap']); // из этих картинок берётся цвет вершин для вида издали
const TILES = /^tex\/(carpet|leather|suede|quilt|brushed|carbon|walnut|perf|plastic|pillow|tread)/; // мелкая плитка: нужен только средний цвет
const DETAIL = new Set(['normalMap', 'roughnessMap', 'metalnessMap']);

// Та же картинка в видеопамяти, но для другой развёртки. Обычный clone() заставил бы three.js загрузить её заново.
function onChannel(t, n) {
  const c = new THREE.Texture();
  c.source = t.source;
  Object.assign(c, { flipY: t.flipY, wrapS: t.wrapS, wrapT: t.wrapT, anisotropy: t.anisotropy, colorSpace: t.colorSpace, format: t.format, channel: n, version: t.version });
  if (t.userData.thumb) c.userData.thumb = t.userData.thumb;
  return c;
}

// Картинка → текстура в видеопамяти. Распакованная копия сразу отпускается, поэтому показать её второй раз нельзя.
async function upload(blob, { renderer, signal, step, color, one, small }) {
  const bitmap = await createImageBitmap(blob, { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
  const t = new THREE.Texture(bitmap);
  t.flipY = false;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = renderer.capabilities.getMaxAnisotropy();
  if (color) t.colorSpace = THREE.SRGBColorSpace;
  if (one) t.format = THREE.RedFormat; // затенение — один канал: видеопамяти вчетверо меньше
  t.needsUpdate = true;
  if (small) t.userData.thumb = thumb(bitmap);
  try {
    await step(uploadParts(renderer, t).map((part) => () => { signal?.throwIfAborted(); part(); }));
  } catch (e) {
    t.dispose();
    throw e;
  } finally { bitmap.close(); }
  return t;
}

// fn для каждого из списка, не больше n сразу
async function pool(list, n, fn) {
  const it = list[Symbol.iterator](), next = async () => { for (let x = it.next(); !x.done; x = it.next()) await fn(x.value); };
  await Promise.all(Array.from({ length: n }, next));
}

// Из сцены файла собрать машину: свои материалы, поворот носом в +x, длина L, колёса на y = 0, двери, тень.
// Возвращает, какой картинке куда: картинка → [[материал, поле, развёртка], …].
// pool — материалы такой же машины, уже стоящей рядом: у одинаковых машин своя только краска
function assemble(car, scene, entry, { L, tone, pool = null }) {
  const { group } = car;
  car.scene = scene;
  group.add(scene);
  if (tone) car.tone = { planes: tone, root: group, low: new THREE.Vector4(), at: tone.map(() => new THREE.Vector4()) };

  // Материалы: числа — из файла модели, картинки — по списку в extras.maps
  const mats = new Map(), use = new Map();
  scene.traverse((o) => {
    if (!o.isMesh) return;
    const src = o.material;
    if (!mats.has(src) && pool?.has(src)) { mats.set(src, pool.get(src)); car.mats.push(pool.get(src)); }
    if (!mats.has(src)) {
      const m = new THREE.MeshPhysicalMaterial();
      if (src.isMeshPhysicalMaterial) m.copy(src);
      else THREE.MeshStandardMaterial.prototype.copy.call(m, src), (m.defines = { STANDARD: '', PHYSICAL: '' });
      const { k4: kind = src.name, maps = {} } = src.userData;
      m.userData = { k4: kind, ...(maps.own && { own: true }) };
      m.name = 'k4-' + kind;
      // det — рельеф и блеск ложатся по отдельной развёртке: мелкая фактура кожи поверх картинки исходника
      // own — а блеск — по развёртке исходника
      const put = (name, key) => { if (!use.has(name)) use.set(name, []); use.get(name).push([m, key, DETAIL.has(key) && !(maps.own && key !== 'normalMap') ? maps.det : 0]); };
      for (const k of ['map', 'normalMap', 'aoMap', 'emissiveMap', 'relief']) if (maps[k]) put(maps[k], k);
      if (maps.orm) { put(maps.orm, 'roughnessMap'); if (m.metalness > 0) put(maps.orm, 'metalnessMap'); }
      m.normalScale.setScalar(maps.ns ?? 1);
      m.aoMapIntensity = maps.aos ?? 1;
      if (GLASS.has(kind)) patchGlass(m);
      else if (COAT.has(kind)) patchCoat(m, kind === 'paint' ? car.tone : null);
      else patchAO(m, maps.studio, maps.relief);
      if (kind === 'paint') car.paint = m;
      else pool?.set(src, m);
      mats.set(src, m);
      car.mats.push(m);
    }
    o.material = mats.get(src);
    o.userData.hi = !entry.doors || !car.shared; // в отражении пола вместо этой машины рисуется обычная (js/reflect.js)
    if (GLASS.has(o.material.userData.k4)) o.renderOrder = o.material.userData.k4 === 'roofglassin' ? 1 : 2;
  });

  // Поворот носом в +x, длина L, колёса на полу. Габариты записаны при сборке: считать их по вершинам долго.
  const b = new THREE.Box3(new THREE.Vector3(...entry.box.slice(0, 3)), new THREE.Vector3(...entry.box.slice(3)));
  const s = (car.scale = L / b.getSize(new THREE.Vector3()).z), c = b.getCenter(new THREE.Vector3());
  scene.scale.setScalar(s);
  scene.rotation.y = Math.PI / 2;
  // после поворота на 90°: x сцены = z исходника, z сцены = −x исходника
  scene.position.set(-c.z * s, -b.min.y * s, c.x * s);

  // Двери: детали с пометкой door поворачиваются вокруг петли (место петли записано при сборке, в координатах исходника)
  if (entry.doors) {
    const pivots = new Map(), list = [];
    scene.updateMatrixWorld(true);
    scene.traverse((o) => o.userData.door && list.push(o));
    for (const o of list) {
      const d = entry.doors[o.userData.door];
      if (!pivots.has(o.userData.door)) {
        const p = new THREE.Group();
        p.position.set(d[0], d[1], d[2]);
        scene.add(p);
        p.updateMatrixWorld(true);
        pivots.set(o.userData.door, { p, sign: d[3] });
      }
      pivots.get(o.userData.door).p.attach(o);
    }
    let at = 0;
    car.setDoors = (angle) => {
      if (angle === at) return;
      at = angle;
      for (const { p, sign } of pivots.values()) {
        p.rotation.y = sign * angle;
        p.updateMatrix(); // в зале матрицы машины сами не пересчитываются
        p.matrixWorldNeedsUpdate = true;
      }
    };
  }

  // Тень под машиной: посчитана вместе с затенением
  const shade = Object.keys(entry.tex).find((n) => n.endsWith('/ground'));
  if (shade) {
    const plane = new THREE.PlaneGeometry(entry.ground[0] * s, entry.ground[1] * s), uv = plane.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getY(i), uv.getX(i)); // на картинке длина машины идёт сверху вниз (верх — багажник), ширина — слева направо
    car.ground = new THREE.Mesh(plane, new THREE.MeshBasicMaterial({ name: 'k4-ground', color: 0x000000, transparent: true, opacity: 0.92, depthWrite: false, toneMapped: false }));
    car.ground.name = 'shadow';
    car.ground.rotation.x = -Math.PI / 2;
    car.ground.position.y = 0.008;
    car.ground.renderOrder = 1;
    car.ground.userData.hi = true;
    use.set(shade, [[car.ground.material, 'alphaMap']]);
    group.add(car.ground);
  }
  return use;
}

// Картинку t — во все материалы из списка
function attach(car, t, list) {
  for (const [m, key, channel] of list) {
    if (key === 'relief') {
      m.userData.relief.value = t;
      Object.assign(m.defines, { K4_RELIEF: '' }, m.userData.own && { K4_OWN: '' });
      m.needsUpdate = true;
      continue;
    }
    if (key === 'aoMap') t.channel = 1;
    let own = t;
    if (channel) {
      own = m[key === 'metalnessMap' ? 'roughnessMap' : key] ?? null;
      if (!own || own.source !== t.source) {
        own = onChannel(t, channel);
        if (car.shared) own = ((t.channels ??= {})[channel] ??= own);
        else car.own.push(own);
      }
    }
    m[key] = own;
    m.needsUpdate = true;
  }
}

// entry — запись из index.json. tone — границы двух цветов (tonePlanes в js/cars.js), если такая окраска есть. step(fn) — как выполнить очередной кусок работы: в зале — по куску за кадр, чтобы прогулка не дёргалась.
export async function loadCar4k(entry, { L, tone, envMap, renderer, color, signal, onProgress, step = now }) {
  const group = new THREE.Group();
  const car = { group, scene: null, paint: null, mats: [], own: [], cuts: new Map(), scale: 1 };
  const stop = new AbortController(); // одна картинка не загрузилась — остальные не качаем
  signal = signal ? AbortSignal.any([signal, stop.signal]) : stop.signal;
  try {
    const need = Object.entries(entry.tex).filter(([name]) => !shared.has(name));
    const total = need.reduce((s, [, n]) => s + n, entry.size);
    let loaded = 0;
    const got = (n) => { loaded += n; onProgress?.(Math.min(1, loaded / total)); };
    const files = new Map(need.map(([name]) => [name, download(`${BASE}${name}.webp`, { signal, got })]));
    files.forEach((p) => p.catch(() => {})); // ошибку покажет тот, кто дождётся файла
    const glb = await (await download(BASE + entry.file, { signal, got })).arrayBuffer();
    signal.throwIfAborted();
    const use = assemble(car, (await loader.parseAsync(glb, BASE)).scene, entry, { L, tone });
    setEnv4k(car, envMap);
    // Нажатия по машине ловит спрятанная под ней обычная модель: у неё в несколько раз меньше треугольников.
    group.raycast = () => false;
    if (color) setPaint4k(car, color);

    // Картинки — по две сразу: распакованная 4096×4096 занимает 64 МБ памяти.
    await pool([...use], 2, async ([name, list]) => {
      let t = shared.get(name);
      if (!t) {
        t = await upload(await files.get(name), { renderer, signal, step, color: COLOR.has(list[0][1]), one: list[0][1] === 'aoMap' });
        files.delete(name);
        if (isShared(name)) shared.set(name, t);
        else car.own.push(t);
      }
      attach(car, t, list);
    });
    signal.throwIfAborted();
    return car;
  } catch (e) {
    stop.abort(e);
    disposeCar4k(car);
    throw e;
  }
}

// ---------- Облегчённые машины «4K» ----------
// Геометрия и картинки — одни на все одинаковые машины и остаются в памяти; свои у каждой только материалы (цвет, карта отражений).
const midScenes = new Map(), midTex = new Map(), midMats = new Map(), midJoin = new Map();
// share — место (зал или улица): машины одного места делят материалы. Машине для поездки и осмотра нужны свои: у неё включаются фары.
// big — какие детали видны издали: из них собирается ещё и вид «издали» (js/join4k.js), переключает его car.fine(true | false).
export async function loadMid4k(id, { L, tone, share = null, big = null, envMap, renderer, color, onProgress, step = now }) {
  const list = await loadMidIndex(), { file, size } = list.cars[id], entry = list.full[id];
  const names = Object.keys(entry.tex), total = names.reduce((s, n) => s + (list.tex[n]?.[1] ?? 0), size);
  let loaded = 0;
  const got = (n) => { loaded += n; onProgress?.(Math.min(1, loaded / total)); };
  const keep = (map, key, make) => { // не загрузилось — в следующий раз попробуем снова
    if (!map.has(key)) { const p = make(); map.set(key, p); p.catch(() => map.delete(key)); }
    return map.get(key);
  };
  const source = keep(midScenes, id, async () => (await loader.parseAsync(await (await download(BASE + file, { got })).arrayBuffer(), BASE)).scene);
  const blobs = new Map(names.filter((n) => !midTex.has(n) && list.tex[n]).map((n) => [n, download(`${BASE}mid/t/${list.tex[n][0]}`, { got })]));
  blobs.forEach((p) => p.catch(() => {}));
  const scene = (await source).clone(true);
  const car = { group: new THREE.Group(), scene: null, paint: null, mats: [], own: [], cuts: null, scale: 1, shared: true };
  const place = share && `${id} ${share}`;
  if (place && !midMats.has(place)) midMats.set(place, new Map());
  const use = await step(() => assemble(car, scene, entry, { L, tone, pool: place ? midMats.get(place) : null }));
  car.group.updateMatrixWorld(true); // дальше матрицы деталей сами не пересчитываются
  setEnv4k(car, envMap);
  if (color) setPaint4k(car, color);
  await pool([...use], 3, async ([name, uses]) => {
    if (!list.tex[name]) return;
    const t = await keep(midTex, name, async () => upload(await (blobs.get(name) ?? download(`${BASE}mid/t/${list.tex[name][0]}`, {})), { renderer, step, color: COLOR.has(uses[0][1]), one: uses[0][1] === 'aoMap', small: SMALL.has(uses[0][1]) && !/\/(ao|ground)$/.test(name) }));
    if (t.userData.thumb) t.userData.thumb.tile = TILES.test(name);
    attach(car, t, uses);
  });
  if (big) {
    const geo = await keep(midJoin, id, () => joinGeometry(car.scene, big, step));
    await step(() => { car.fine = joinCar(car, geo, big, place ? midMats.get(place) : new Map(), STRIP); });
  }
  return car;
}

// Освободить всё, что заняла машина: геометрию, материалы, картинки.
export function disposeCar4k(car) {
  for (const t of car.own) t.dispose();
  for (const m of car.mats) m.dispose();
  car.ground?.material.dispose();
  if (car.shared) car.ground?.geometry.dispose();
  else {
    car.group.traverse((o) => o.geometry?.dispose());
    for (const list of car.cuts.values()) for (const g of list ?? []) g?.dispose(); // наборы граней для поездки (js/drive-cabin.js)
  }
  car.group.removeFromParent();
}

// Больше ни одной машины «4K» не будет: отдать и общие картинки
export function disposeShared4k() {
  for (const t of shared.values()) t.dispose();
  shared.clear();
}

// Карта окружения высокого разрешения из настоящей сцены: снимок с точки pos на шесть сторон (size px каждая).
// Возвращает цель рендера: карта — в .texture, освободить — .dispose().
// Лампы в сцене — просто белые плоскости; чтобы они отражались как лампы, на время съёмки их яркость поднимается.
// step(fn) — как выполнить очередной кусок (одна сторона, свёртка в карту). hide() — что спрятать: спрашиваем перед каждым куском.
// floor — зеркальный пол (Reflector). Он рисует своё отражение прямо посреди кадра и сбивает съёмку в кубическую текстуру
// (всё, что рисуется после него, попадает не на ту сторону куба), поэтому отражение считаем заранее, для каждой стороны отдельно.
export async function captureEnv(renderer, scene, pos, { size = 1024, lamp = 12, sky = 4, day = 4, outside = null, hide = () => [], floor = null, step = now } = {}) {
  const rt = new THREE.WebGLCubeRenderTarget(size, { type: THREE.HalfFloatType, generateMipmaps: false });
  const cam = new THREE.CubeCamera(0.05, 1300, rt);
  cam.coordinateSystem = renderer.coordinateSystem;
  cam.updateCoordinateSystem();
  cam.position.copy(pos);
  // У CubeCamera угол обзора отрицательный (картинка перевёрнута) — зеркальный пол с таким не работает.
  // Та же картинка получается с обычным углом, если повернуть камеру на 180° вокруг направления взгляда.
  for (const c of cam.children) { c.fov = 90; c.rotateZ(Math.PI); c.updateProjectionMatrix(); }
  cam.updateMatrixWorld(true);
  scene.updateMatrixWorld(true);
  const cars = hide().filter((o) => o.visible);
  cars.forEach((o) => (o.visible = false));
  const boosted = [];
  scene.traverseVisible((o) => {
    if (!o.isMesh || !o.material?.isMeshBasicMaterial || boosted.some(([m]) => m === o.material)) return;
    const c = o.material.color, lum = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
    if (lum < 0.55 || c.r > c.b * 1.5) return; // тёмные вывески и золотые огоньки ёлки — не лампы
    const k = o.material.map ? sky : lamp;
    if (k !== 1) boosted.push([o.material, k]);
  });
  // Улица за окнами днём в несколько раз ярче зала: на время съёмки её материалы заменяются на более светлые копии.
  const street = [], bright = new Map(), bx = new THREE.Box3();
  if (outside && day !== 1) scene.traverseVisible((o) => {
    if (!o.isMesh || o.isInstancedMesh || Array.isArray(o.material) || o.material.isMeshBasicMaterial || !o.material.color || !outside(bx.setFromObject(o))) return;
    if (!bright.has(o.material)) { const m = o.material.clone(); m.color.multiplyScalar(day); if (Object.hasOwn(o.material, 'onBeforeCompile')) { m.onBeforeCompile = o.material.onBeforeCompile; m.customProgramCacheKey = o.material.customProgramCacheKey; } bright.set(o.material, m); }
    street.push([o, o.material, bright.get(o.material)]);
  });
  cars.forEach((o) => (o.visible = true));
  // Каждую сторону рисуем вдвое крупнее со сглаживанием и уменьшаем: края ламп в отражениях ровные, без «лесенки».
  const big = new THREE.WebGLRenderTarget(size * 2, size * 2, { type: THREE.HalfFloatType, samples: 4 });
  const copy = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({ uniforms: { t: { value: big.texture } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,1.);}', depthTest: false, depthWrite: false, toneMapped: false }));
  copy.frustumCulled = false;
  const flat = new THREE.Camera();
  // Каждая сторона — отдельный кусок: всё, что поменяли ради снимка, сразу возвращаем, между кусками зал рисуется как обычно.
  const side = (c, i) => {
    const vis = hide().filter((o) => o.visible), tm = renderer.toneMapping, target = renderer.getRenderTarget();
    vis.forEach((o) => (o.visible = false));
    renderer.toneMapping = THREE.NoToneMapping;
    const reflect = floor?.onBeforeRender, was = boosted.map(([m]) => m.color.clone());
    try {
      if (floor) { reflect.call(floor, renderer, scene, c); floor.onBeforeRender = () => {}; }
      boosted.forEach(([m, k]) => m.color.multiplyScalar(k));
      street.forEach(([o, , m]) => (o.material = m));
      renderer.setRenderTarget(big);
      renderer.render(scene, c);
      renderer.setRenderTarget(rt, i);
      renderer.render(copy, flat);
    } finally { // что бы ни случилось, машины и лампы возвращаем
      boosted.forEach(([m], n) => m.color.copy(was[n]));
      street.forEach(([o, m]) => (o.material = m));
      if (floor) floor.onBeforeRender = reflect;
      renderer.setRenderTarget(target);
      renderer.toneMapping = tm;
      vis.forEach((o) => (o.visible = true));
    }
  };
  // Для съёмки нужны свои варианты шейдеров. Просим видеодрайвер собрать их заранее, в фоне: иначе первая сторона останавливает кадр на 0,3 с.
  async function prepare() {
    const swap = new Map(street.map(([o, , m]) => [o, m])), one = new Map(), jobs = [];
    const hidden = new Set(cars);
    (function walk(o) { if (!o.visible || hidden.has(o)) return; if (o.isMesh && o !== floor && !Array.isArray(o.material)) { const m = swap.get(o) || o.material; if (!one.has(m)) one.set(m, o); } o.children.forEach(walk); })(scene);
    const list = [...one];
    await step(() => { const target = renderer.getRenderTarget(); renderer.setRenderTarget(rt, 0); jobs.push(renderer.compileAsync(copy, flat)); renderer.setRenderTarget(target); });
    while (list.length) await step(() => {
      const tm = renderer.toneMapping, target = renderer.getRenderTarget();
      renderer.toneMapping = THREE.NoToneMapping;
      renderer.setRenderTarget(big);
      for (const [m, o] of list.splice(0, 6)) { const was = o.material, kids = o.children; o.material = m; o.children = []; jobs.push(renderer.compileAsync(o, cam.children[0], scene)); o.material = was; o.children = kids; }
      renderer.setRenderTarget(target);
      renderer.toneMapping = tm;
    });
    await settled(jobs);
  }
  const pm = new THREE.PMREMGenerator(renderer);
  let env = null;
  try {
    await prepare();
    for (const [i, c] of cam.children.entries()) await step(() => side(c, i));
    env = await step(() => pm.fromCubemap(rt.texture));
  } finally {
    big.dispose(); copy.geometry.dispose();
    // Не сразу: браузер ещё спрашивает драйвер, собраны ли эти шейдеры, и на удалённый отвечает ошибкой
    setTimeout(() => { copy.material.dispose(); bright.forEach((m) => m.dispose()); pm.dispose(); }, 3000);
    rt.dispose();
  }
  return env;
}
