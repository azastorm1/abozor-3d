// Погода: ясно, пасмурно, дождь, гроза, снег, туман — и на прогулке, и в тест-драйве (двор и кольцо).
// Мокрый асфальт и снег рисует сам материал: добавка в общий шейдер three.js, которой управляют три числа на всю сцену,
// поэтому смена погоды не пересобирает ни одного материала. Капли и хлопья летают только вокруг камеры и не залетают
// под крышу: зал, Toyota, навес и салон едущей машины заданы прямоугольниками.
import * as THREE from 'three';
import { ALLEY, HALL, TOYOTA, YARD } from './layout.js';
import { SUN_GAIN } from './sunlight.js';

// Обычные объекты, а не Vector4: three.js копирует значения-векторы в каждый материал, а такие оставляет общими.
const A = { x: 0, y: 0, z: 0, w: 1 }; // мокро, снег, время, 1 — сцена салона (есть крыши), 0 — кольцо
const B = { x: 0, y: 0, z: 1, w: 0 }; // едущая машина: x, z, cos, sin
const D = { x: 0, y: 0, z: 1, w: 0 }; // её полудлина и полуширина, яркость снега (вечером темнее), высота машины
const G = { x: 0, y: 0, z: 0, w: 0 }; // насколько серо небо: оно же отражается в лаке и стёклах
const f = (n) => n.toFixed(2);
const ROOFS = `
bool wxRoof(vec3 p) {
  if (wxA.w < 0.5) return false;
  if (p.x > ${f(HALL.minX - 0.4)} && p.x < ${f(HALL.maxX + 0.45)} && p.z > ${f(HALL.minZ - 0.4)} && p.z < 0.02 && p.y < 8.5) return true;
  if (p.x > ${f(ALLEY.gapX + 0.02)} && p.x < ${f(ALLEY.x1)} && p.z > ${f(TOYOTA.service[0])} && p.z < -0.02 && p.y < 8.9) return true;
  if (p.x > ${f(YARD.garage.x0)} && p.x < ${f(YARD.garage.x1)} && p.z > ${f(YARD.garage.z0)} && p.z < ${f(YARD.garage.z1)} && p.y < 3.0) return true;
  return p.x > 300.0;
}
bool wxUnder(vec3 p) {
  vec2 q = p.xz - wxB.xy;
  return (abs(q.x * wxB.z - q.y * wxB.w) < wxD.x && abs(q.x * wxB.w + q.y * wxB.z) < wxD.y && p.y > 0.1 && p.y < wxD.w) || wxRoof(p);
}`;
const HEAD = 'uniform vec4 wxA;\nuniform vec4 wxB;\nuniform vec4 wxD;\n';
for (const name of ['standard', 'physical']) {
  const lib = THREE.ShaderLib[name];
  Object.assign(lib.uniforms, { wxA: { value: A }, wxB: { value: B }, wxD: { value: D }, wxG: { value: G } });
  lib.vertexShader = lib.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWx;').replace('#include <fog_vertex>', `#include <fog_vertex>
  {
    vec4 wxP = vec4( transformed, 1.0 );
    #ifdef USE_INSTANCING
      wxP = instanceMatrix * wxP;
    #endif
    vWx = ( modelMatrix * wxP ).xyz;
  }`);
  lib.fragmentShader = lib.fragmentShader.replace('#include <common>', `#include <common>
varying vec3 vWx;
${HEAD}uniform vec4 wxG;
${ROOFS}
float wxHash( vec2 p ) { p = fract( p * vec2( 123.34, 456.21 ) ); p += dot( p, p + 45.32 ); return fract( p.x * p.y ); }
float wxNoise( vec2 p ) { vec2 i = floor( p ), u = fract( p ); u = u * u * ( 3.0 - 2.0 * u ); return mix( mix( wxHash( i ), wxHash( i + vec2( 1, 0 ) ), u.x ), mix( wxHash( i + vec2( 0, 1 ) ), wxHash( i + vec2( 1, 1 ) ), u.x ), u.y ); }`)
    .replace('#include <lights_physical_fragment>', `
  if ( wxA.x + wxA.y > 0.002 && ! wxUnder( vWx ) ) {
    vec3 wxN = inverseTransformDirection( normal, viewMatrix );
    float wxUp = smoothstep( 0.4, 0.8, wxN.y ), wxGround = 1.0 - smoothstep( 0.2, 0.45, vWx.y );
    float wxM = wxNoise( vWx.xz * 0.31 ) * 0.62 + wxNoise( vWx.xz * 1.9 ) * 0.38;
    float wxPool = wxA.x * wxUp * wxGround * smoothstep( 0.5, 0.68, wxM );
    diffuseColor.rgb *= 1.0 - wxA.x * ( 0.16 + 0.3 * wxUp ) * ( 1.0 - metalnessFactor );
    roughnessFactor = min( roughnessFactor, mix( 1.0, 0.34, wxA.x * ( 0.35 + 0.65 * wxUp ) ) );
    roughnessFactor = mix( roughnessFactor, 0.05, wxPool );
    vec3 wxFlat = normalize( ( viewMatrix * vec4( 0.0, 1.0, 0.0, 0.0 ) ).xyz );
    if ( wxPool > 0.01 ) { // круги от капель на лужах
      vec2 wxC = vWx.xz * 3.1, wxI = floor( wxC ), wxQ = fract( wxC ) - 0.5;
      float wxT = fract( wxA.z * 1.4 + wxHash( wxI ) * 7.0 ), wxR = length( wxQ ), wxS = sin( ( wxR - wxT * 0.5 ) * 60.0 ) * exp( - 90.0 * pow( wxR - wxT * 0.5, 2.0 ) ) * ( 1.0 - wxT ) * 0.16 * ( 1.0 - smoothstep( 7.0, 18.0, length( vViewPosition ) ) );
      vec2 wxG = wxQ / max( wxR, 0.001 ) * wxS;
      normal = normalize( mix( normal, normalize( ( viewMatrix * vec4( wxG.x, 1.0, wxG.y, 0.0 ) ).xyz ), wxPool ) );
    }
    if ( wxA.y > 0.002 ) {
      float wxRoad = wxA.w * wxGround * smoothstep( 17.9, 18.6, vWx.z ) * ( 1.0 - smoothstep( 31.4, 32.1, vWx.z ) );
      float wxLane = abs( fract( ( vWx.z - 18.0 ) / 3.5 ) - 0.5 ) * 3.5; // колеи: две полосы на каждый ряд
      float wxRut = wxRoad * ( 1.0 - smoothstep( 0.12, 0.42, abs( wxLane - 0.8 ) ) ) * ( 0.55 + 0.45 * wxNoise( vWx.xz * vec2( 0.4, 3.0 ) ) );
      float wxS = wxA.y * wxUp * ( 1.0 - 0.82 * wxRut );
      wxS = smoothstep( 0.18, 0.62, wxS * ( 0.62 + 0.6 * wxM ) );
      diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.8, 0.84, 0.9 ) * ( 0.86 + 0.14 * wxM ) * wxD.z, wxS );
      roughnessFactor = mix( roughnessFactor, 0.93, wxS );
      metalnessFactor = mix( metalnessFactor, 0.0, wxS );
      normal = normalize( mix( normal, wxFlat, wxS * 0.7 * wxGround ) );
    }
  }
  #include <lights_physical_fragment>`)
    .replace('#include <lights_fragment_end>', `
  if ( wxG.x > 0.01 && ! wxRoof( vWx ) ) { // в лаке отражается серое небо, а не голубое
    radiance = mix( radiance, vec3( dot( radiance, vec3( 0.3, 0.5, 0.2 ) ) ) * vec3( 0.93, 0.97, 1.0 ) * wxG.y, wxG.x );
    iblIrradiance = mix( iblIrradiance, vec3( dot( iblIrradiance, vec3( 0.3, 0.5, 0.2 ) ) ) * vec3( 0.95, 0.98, 1.0 ) * wxG.y, wxG.x );
  }
  #include <lights_fragment_end>`);
}

// wet, snow — поверхности; dim — насколько закрыто солнце; cover — серое небо; fog — [начало, конец] дымки; grip — сцепление шин
const KINDS = {
  clear: { wet: 0, snow: 0, dim: 0, cover: 0, fog: [60, 620], color: 0xc4d2de, grip: 1, rain: 0, flakes: 0, wind: 0 },
  cloudy: { wet: 0, snow: 0, dim: 0.72, cover: 0.93, fog: [45, 470], color: 0xb9c0c7, grip: 1, rain: 0, flakes: 0, wind: 0.25 },
  rain: { wet: 1, snow: 0, dim: 0.86, cover: 1, fog: [14, 230], color: 0x949da6, grip: 0.85, rain: 0.75, flakes: 0, wind: 0.35 },
  storm: { wet: 1, snow: 0, dim: 0.93, cover: 1, fog: [8, 165], color: 0x69727c, grip: 0.8, rain: 1, flakes: 0, wind: 0.9 },
  snow: { wet: 0, snow: 1, dim: 0.72, cover: 1, fog: [8, 150], color: 0xc9d0d8, grip: 0.7, rain: 0, flakes: 1, wind: 0.4 },
  fog: { wet: 0.25, snow: 0, dim: 0.85, cover: 1, fog: [2, 52], color: 0xc3c9ce, grip: 0.95, rain: 0, flakes: 0, wind: 0.1 },
};
export const WEATHER = Object.keys(KINDS);

const BOX = [30, 15, 30]; // объём вокруг камеры, где летят капли, м
function precipitation(count, snow) {
  const quad = new THREE.InstancedBufferGeometry(), seed = new Float32Array(count * 4);
  quad.setAttribute('position', new THREE.Float32BufferAttribute([-1, 0, 0, 1, 0, 0, 1, 1, 0, -1, 1, 0], 3));
  quad.setIndex([0, 1, 2, 0, 2, 3]);
  for (let i = 0; i < seed.length; i++) seed[i] = Math.random();
  quad.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  quad.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, side: THREE.DoubleSide,
    uniforms: { eye: { value: new THREE.Vector3() }, shift: { value: new THREE.Vector3() }, dir: { value: new THREE.Vector3(0, -1, 0) }, tone: { value: new THREE.Color() }, power: { value: 0 }, time: { value: 0 }, wxA: { value: A }, wxB: { value: B }, wxD: { value: D } },
    vertexShader: `attribute vec4 seed; uniform vec3 eye, shift, dir; uniform float time, power; varying vec2 vQ; varying float vA;
${HEAD}${ROOFS}
void main() {
  vec3 S = vec3(${BOX.map((v) => v.toFixed(1)).join()});
  vec3 p = mod(seed.xyz * S + shift - eye, S) - S * 0.5;
  ${snow ? 'p.xz += vec2(sin(time * (0.7 + seed.w) + seed.x * 40.0), cos(time * (0.9 + seed.y) + seed.z * 40.0)) * 0.22;' : ''}
  vec3 w = eye + p;
  float d = length(p);
  vA = power * smoothstep(0.35, 1.4, d) * (1.0 - smoothstep(S.x * 0.36, S.x * 0.5, d));
  vQ = position.xy;
  if (w.y < 0.02 || vA < 0.004 || wxUnder(w)) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); return; }
  vec3 side = normalize(cross(dir, p));
  ${snow ? `float r = 0.011 + 0.016 * seed.w * seed.w; vec3 up = normalize(cross(side, p));
  w += side * position.x * r + up * (position.y - 0.5) * 2.0 * r;` : 'w += side * position.x * (0.0026 + 0.0011 * d) - dir * position.y * (0.3 + 0.35 * seed.w);'}
  gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
}`,
    fragmentShader: `uniform vec3 tone; varying vec2 vQ; varying float vA;
void main() {
  ${snow ? 'float a = 1.0 - smoothstep(0.45, 1.0, length(vec2(vQ.x, vQ.y * 2.0 - 1.0)));' : 'float a = (1.0 - vQ.x * vQ.x) * smoothstep(0.0, 0.25, vQ.y) * (1.0 - vQ.y) * 0.62;'}
  gl_FragColor = vec4(tone, a * vA);
  #include <colorspace_fragment>
}`,
  });
  const m = new THREE.Mesh(quad, mat);
  m.frustumCulled = false;
  m.renderOrder = 6;
  m.visible = false;
  return m;
}

export function createWeather({ renderer, scene, camera, sun, mobile, sound }) {
  const group = new THREE.Group(), rain = precipitation(mobile ? 2600 : 8000, false), snow = precipitation(mobile ? 2600 : 7500, true);
  group.name = 'weather';
  // Затянутое небо: купол поверх обычного. Нижний край — цвета дымки, верх темнее.
  const geo = new THREE.SphereGeometry(410, 32, 20), n = geo.attributes.position.count, shade = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { const h = Math.max(0, geo.attributes.position.getY(i) / 410), k = 1 - 0.3 * Math.min(1, h * 1.6); shade.set([k, k, k * 1.015], i * 3); }
  geo.setAttribute('color', new THREE.BufferAttribute(shade, 3));
  const dome = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, transparent: true, opacity: 0, depthWrite: false, toneMapped: true }));
  dome.renderOrder = -0.5;
  dome.frustumCulled = false;
  dome.visible = false;
  group.add(dome, rain, snow);
  scene.add(group);

  const C = (h) => new THREE.Color(h), fogDay = C(0xc4d2de), fogEve = C(0x3a3f5c), eveMul = C(0x4a5270), white = C(0xffffff), tmp = C(0), base = C(0);
  const now = { ...KINDS.clear, fog: [...KINDS.clear.fog], color: C(KINDS.clear.color) };
  let kind = 'clear', settled = true, was = -1, flash = 0, next = 6, home = scene;
  const fall = new THREE.Vector3(), last = new THREE.Vector3(), speed = new THREE.Vector3(), drift = [new THREE.Vector3(), new THREE.Vector3()];
  renderer.compileAsync?.(group, camera, scene).catch(() => {});

  const mix = (a, b, k) => a + (b - a) * k;
  return {
    get kind() { return kind; },
    get grip() { return now.grip; },
    get road() { return [now.wet, now.snow]; },
    group,
    set(name, instant = false) {
      kind = KINDS[name] ? name : 'clear';
      settled = false;
      next = 2.5;
      if (instant) { const t = KINDS[kind]; for (const k of Object.keys(t)) if (typeof t[k] === 'number' && k !== 'color') now[k] = t[k]; now.fog = [...t.fog]; now.color.set(t.color); }
    },
    // Сцена, в которой сейчас смотрим: салон или кольцо (у него своё солнце и дымка)
    follow(to, lights = null) {
      if (home === to) return;
      home = to;
      to.add(group);
      dome.scale.setScalar(lights ? 2.1 : 1);
      A.w = lights ? 0 : 1;
      was = -1;
    },
    // Снимки отражений хранятся долго, поэтому снимаем их всегда в ясную погоду: fn выполняется без дождя, снега и дымки
    still(night, fn) {
      const g = scene.fog, keep = [A.x, A.y, G.x, g.near, g.far, sun.shadow.radius, group.visible], c = g.color.clone();
      A.x = A.y = G.x = 0;
      [g.near, g.far] = KINDS.clear.fog;
      g.color.copy(night ? fogEve : fogDay);
      sun.shadow.radius = night ? 0.7 : SUN_GAIN;
      group.visible = false;
      try { return fn(); } finally { [A.x, A.y, G.x, g.near, g.far, sun.shadow.radius, group.visible] = keep; g.color.copy(c); }
    },
    // Машина, в которую не должно капать; null — нет
    shelter(car, spec) {
      if (!car) { D.x = D.y = 0; return; }
      B.x = car.x; B.y = car.z; B.z = Math.cos(car.yaw); B.w = Math.sin(car.yaw);
      D.x = spec.L / 2 + 0.02; D.y = spec.W / 2 + 0.04; D.w = spec.H + 0.05;
    },
    // eye — камера, indoor — смотрим из-под крыши, k — день (0) … вечер (1), lights — солнце и дымка кольца
    update(dt, eye, { indoor = false, inCar = false, k = 0, lights = null } = {}) {
      const t = KINDS[kind], e = k * k * (3 - 2 * k);
      if (settled && kind === 'clear' && e === was) { sound?.weather?.(0, 0, 1); return; }
      const s = 1 - Math.exp(-dt * 1.5);
      let gap = 0;
      for (const key of ['wet', 'snow', 'dim', 'cover', 'grip', 'rain', 'flakes', 'wind']) { now[key] = mix(now[key], t[key], s); gap = Math.max(gap, Math.abs(now[key] - t[key])); if (Math.abs(now[key] - t[key]) < 0.002) now[key] = t[key]; }
      for (const i of [0, 1]) { now.fog[i] = mix(now.fog[i], t.fog[i], s); gap = Math.max(gap, Math.abs(now.fog[i] - t.fog[i]) / 400); }
      now.color.lerp(tmp.set(t.color), s);
      settled = gap < 0.002 && flash < 0.002;
      if (settled) { now.fog = [...t.fog]; now.color.set(t.color); }
      was = e;
      // гроза: вспышки с разными промежутками, гром — через секунду-две
      flash *= Math.exp(-dt * 9);
      if (kind === 'storm' && (next -= dt) < 0) { next = 6 + Math.random() * 9; flash = 1; setTimeout(() => (flash = Math.max(flash, 0.7)), 130); sound?.thunder?.(0.5 + Math.random() * 1.6); }

      const w0 = Math.min(1, now.cover);
      A.x = now.wet; A.y = now.snow; A.z = (A.z + dt) % 1000;
      D.z = mix(1, 0.42, e);
      G.x = w0; G.y = mix(1, mix(0.72, 1.15, e), now.dim) * (1 + flash * 1.2);
      const fog = home.fog, w = now.cover;
      base.copy(fogDay).lerp(fogEve, e);
      tmp.copy(now.color).multiply(base.copy(white).lerp(eveMul, e)); // вечером серое небо тёмно-синее
      if (flash > 0.01) tmp.lerp(white, flash * 0.55);
      dome.material.color.copy(tmp);
      dome.material.opacity = w;
      dome.visible = w > 0.004;
      dome.position.set(eye.x, 0, eye.z);
      if (lights) fog.color.copy(lights.fog).lerp(tmp, Math.min(1, w * 1.05));
      else fog.color.copy(fogDay).lerp(fogEve, e).lerp(tmp, Math.min(1, w * 1.05));
      const far0 = lights ? [160, 650] : KINDS.clear.fog, q = Math.min(1, w * 1.05), clear = indoor ? 0.45 : 1; // из зала улицу видно подальше
      fog.near = mix(far0[0], indoor ? Math.max(28, now.fog[0]) : now.fog[0], q);
      fog.far = mix(far0[1], now.fog[1] / clear, q);
      const shine = 1 - now.dim * (1 - 0.65 * e) + flash * 1.5; // вечером солнца и так нет: темнить почти нечего
      if (lights) lights.sun.intensity = lights.power * shine;
      else sun.shadow.radius = (SUN_GAIN + (0.7 - SUN_GAIN) * e) * Math.max(0.02, shine);

      // капли и хлопья
      speed.copy(eye).sub(last);
      last.copy(eye);
      if (dt > 0 && speed.length() < 4) speed.divideScalar(Math.max(dt, 0.004)); else speed.set(0, 0, 0);
      for (const [i, m, power, vy, wx] of [[0, rain, now.rain, -11.5, 1.2 + now.wind * 3.2], [1, snow, now.flakes, -1.35, 0.5 + now.wind]]) {
        const u = m.material.uniforms, g = m.geometry, total = g.attributes.seed.count;
        g.instanceCount = Math.round(total * Math.min(1, power * 1.05));
        m.visible = g.instanceCount > 8;
        if (!m.visible) continue;
        fall.set(wx, vy, wx * 0.4);
        const d = drift[i].addScaledVector(fall, dt);
        d.x %= BOX[0] * 64; d.y %= BOX[1] * 64; d.z %= BOX[2] * 64;
        u.shift.value.copy(d);
        u.eye.value.copy(eye);
        u.dir.value.copy(fall).addScaledVector(speed, i ? -0.1 : -0.55).normalize(); // на ходу капли летят навстречу
        u.time.value = A.z;
        u.power.value = i ? 0.95 : 0.6 + 0.3 * power;
        u.tone.value.copy(i ? white : tmp.set(0xc8d4e2)).multiplyScalar(mix(i ? 0.95 : 0.85, i ? 0.42 : 0.4, e));
      }
      sound?.weather?.(now.rain, now.wind * (w > 0.05 ? 1 : 0), inCar ? 0.42 : indoor ? 0.16 : 1);
    },
  };
}
