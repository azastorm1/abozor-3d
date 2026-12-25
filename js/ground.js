// Настоящие покрытия (img/ground, Poly Haven, CC0): асфальт, брусчатка у входа, плитка тротуаров.
// Картинки приходят позже сцены: до них стоит ровный средний цвет, материал при этом не меняется — рывка нет.
import * as THREE from 'three';

const loader = new THREE.ImageBitmapLoader().setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none' });
const ready = new Map(); // одна картинка — одна загрузка и одно место в видеопамяти, даже если покрытие нужно в двух местах
function picture(file, color, srgb) {
  if (!ready.has(file)) ready.set(file, fetchPicture(file, color, srgb));
  return ready.get(file);
}
function fetchPicture(file, color, srgb) {
  const c = document.createElement('canvas');
  c.width = c.height = 4;
  const g = c.getContext('2d');
  g.fillStyle = color;
  g.fillRect(0, 0, 4, 4);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 16;
  loader.load(`img/ground/${file}.webp`, (img) => {
    t.dispose(); // место в видеопамяти было под картинку 4×4
    t.image = img;
    t.flipY = false;
    t.needsUpdate = true;
  }, undefined, () => console.warn('Покрытие не загрузилось:', file));
  return t;
}
const AVG = { asphalt: [134, 129, 126], pavers: [72, 65, 55], slabs: [127, 116, 102] };

// far — во сколько раз крупнее второй слой той же картинки: он гасит повторы плитки на больших площадях.
export function groundMaterial(name, { roughness = 0.92, bump = 1, far = 0.137, mix = 0.5, ...extra } = {}) {
  const avg = AVG[name], m = new THREE.MeshStandardMaterial({
    map: picture(name, `rgb(${avg})`, true), normalMap: picture(name + '-n', 'rgb(128,128,255)', false), roughness, ...extra,
  });
  m.normalScale.setScalar(bump);
  const lin = avg.map((v) => new THREE.Color().setRGB(v / 255, 0, 0, THREE.SRGBColorSpace).r.toFixed(4));
  m.onBeforeCompile = (s) => {
    s.fragmentShader = s.fragmentShader.replace('#include <map_fragment>', `
      vec4 near4 = texture2D(map, vMapUv);
      vec3 wide = texture2D(map, vMapUv * ${far.toFixed(3)} + 0.37).rgb / vec3(${lin});
      vec3 huge = texture2D(map, vMapUv.yx * ${(far * 0.21).toFixed(4)} + 0.11).rgb / vec3(${lin});
      diffuseColor.rgb *= near4.rgb * mix(vec3(1.0), wide * mix(vec3(1.0), huge, 0.6), ${mix.toFixed(2)});`);
  };
  m.customProgramCacheKey = () => `ground-${name}-${far}-${mix}`;
  return m;
}
