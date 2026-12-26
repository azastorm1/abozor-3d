// Дым из-под колёс и чёрные следы шин: занос, бернаут, торможение юзом. Дым — одним облаком точек, следы — одной сеткой.
import * as THREE from 'three';

const PUFFS = 150, MARKS = 1400; // сколько клубов дыма и отрезков следа помним: старые заменяются новыми

export function createDriveFx({ mobile = false } = {}) {
  const n = mobile ? 70 : PUFFS, group = new THREE.Group();
  group.name = 'drive-fx';
  // ----- дым -----
  const pos = new Float32Array(n * 3), look = new Float32Array(n * 3), vel = new Float32Array(n * 3), born = new Float32Array(n).fill(9), life = new Float32Array(n).fill(1), big = new Float32Array(n), dense = new Float32Array(n);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3).setUsage(THREE.DynamicDrawUsage));
  geo.setAttribute('look', new THREE.BufferAttribute(look, 3).setUsage(THREE.DynamicDrawUsage)); // размер, плотность, поворот
  const mat = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    uniforms: { uColor: { value: new THREE.Color(0.8, 0.8, 0.82) }, uScale: { value: 600 } },
    vertexShader: /* glsl */ `attribute vec3 look; uniform float uScale; varying vec2 vLook;
void main() { vLook = look.yz; vec4 p = modelViewMatrix * vec4( position, 1.0 ); gl_Position = projectionMatrix * p; gl_PointSize = min( 700.0, look.x * uScale / max( 0.2, -p.z ) ); }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; varying vec2 vLook;
float h( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
float noise( vec2 p ) { vec2 i = floor( p ), f = fract( p ); f = f * f * ( 3.0 - 2.0 * f ); return mix( mix( h( i ), h( i + vec2( 1, 0 ) ), f.x ), mix( h( i + vec2( 0, 1 ) ), h( i + vec2( 1, 1 ) ), f.x ), f.y ); }
void main() {
  vec2 q = gl_PointCoord - 0.5; float r = length( q ) * 2.0; if ( r > 1.0 ) discard;
  float c = cos( vLook.y ), s = sin( vLook.y ); q = mat2( c, -s, s, c ) * q;
  float puff = noise( q * 5.0 + vLook.y * 7.0 ) * 0.6 + noise( q * 11.0 - vLook.y * 3.0 ) * 0.4;
  float a = vLook.x * smoothstep( 1.0, 0.15, r + ( 0.5 - puff ) * 0.7 );
  gl_FragColor = vec4( uColor * ( 0.82 + 0.3 * puff ), a );
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`,
  });
  const smoke = new THREE.Points(geo, mat);
  smoke.frustumCulled = false;
  smoke.renderOrder = 6;
  smoke.visible = false;
  let next = 0, alive = 0;
  function puff(x, y, z, vx, vz, power) {
    const i = next;
    next = (next + 1) % n;
    pos.set([x + (Math.random() - 0.5) * 0.25, y + 0.12, z + (Math.random() - 0.5) * 0.25], i * 3);
    vel.set([vx + (Math.random() - 0.5) * 1.1, 0.35 + Math.random() * 0.7, vz + (Math.random() - 0.5) * 1.1], i * 3);
    born[i] = 0; life[i] = 1.1 + Math.random() * 1.5 + power * 0.8; big[i] = 0.5 + Math.random() * 0.4 + power * 0.5; dense[i] = 0.08 + 0.2 * power;
    look[i * 3 + 2] = Math.random() * 6.28;
    alive = 3.5;
  }
  // ----- следы -----
  const P = new Float32Array(MARKS * 12), A = new Float32Array(MARKS * 16), I = new Uint16Array(MARKS * 6);
  for (let i = 0; i < MARKS; i++) I.set([0, 1, 2, 1, 3, 2].map((k) => k + i * 4), i * 6);
  const mg = new THREE.BufferGeometry();
  mg.setAttribute('position', new THREE.BufferAttribute(P, 3).setUsage(THREE.DynamicDrawUsage));
  mg.setAttribute('color', new THREE.BufferAttribute(A, 4).setUsage(THREE.DynamicDrawUsage));
  mg.setIndex(new THREE.BufferAttribute(I, 1));
  const marks = new THREE.Mesh(mg, new THREE.MeshBasicMaterial({ color: 0x0c0c0d, vertexColors: true, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, side: THREE.DoubleSide }));
  marks.frustumCulled = false;
  marks.renderOrder = 1;
  mg.setDrawRange(0, 0);
  let seg = 0, filled = 0;
  const last = [null, null, null, null]; // где кончился след каждого колеса: { x, z, lx, lz, rx, rz, a }
  function mark(k, x, y, z, half, a) {
    const q = last[k];
    if (a < 0.05) { last[k] = null; return; }
    if (!q) { last[k] = { x, z, a, edge: null }; return; }
    const dx = x - q.x, dz = z - q.z, d = Math.hypot(dx, dz);
    if (d < 0.13) return;
    if (d > 2.5) { last[k] = null; return; }
    const nx = (-dz / d) * half, nz = (dx / d) * half, e = [x + nx, z + nz, x - nx, z - nz], f = q.edge ?? [q.x + nx, q.z + nz, q.x - nx, q.z - nz];
    P.set([f[0], y, f[1], f[2], y, f[3], e[0], y, e[1], e[2], y, e[3]], seg * 12);
    A.set([1, 1, 1, q.a, 1, 1, 1, q.a, 1, 1, 1, a, 1, 1, 1, a], seg * 16);
    mg.attributes.position.addUpdateRange(seg * 12, 12);
    mg.attributes.color.addUpdateRange(seg * 16, 16);
    mg.attributes.position.needsUpdate = mg.attributes.color.needsUpdate = true;
    seg = (seg + 1) % MARKS;
    filled = Math.min(MARKS, filled + 1);
    mg.setDrawRange(0, filled * 6);
    last[k] = { x, z, a, edge: e };
  }
  mg.attributes.position.onUpload(() => mg.attributes.position.clearUpdateRanges());
  mg.attributes.color.onUpload(() => mg.attributes.color.clearUpdateRanges());
  group.add(smoke, marks);
  let debt = 0;
  return {
    group,
    get alive() { return alive > 0; }, get segments() { return filled; },
    // car — состояние из drive-core, p — её параметры; wet, snow — дорога; night — темнота 0…1; view — высота кадра в точках и угол
    update(dt, car, p, { wet = 0, snow = 0, night = 0, camera, height }) {
      const c = Math.cos(car.yaw), s = Math.sin(car.yaw), rear = -p.wheelbase / 2, front = p.wheelbase / 2, track = p.moto ? 0 : p.halfW * 0.82, y = Math.max(0, car.lift || 0) + 0.014;
      const at = (x, z) => [car.x + x * c + z * s, car.z - x * s + z * c], half = p.moto ? 0.07 : 0.125;
      const dry = 1 - 0.75 * wet, slip = Math.max(car.slide > 0.25 ? car.slide : 0, 0), burn = car.burn || 0, lock = car.skid || 0;
      const ink = Math.min(0.8, slip * 0.62 + burn * 0.9 + lock * 0.5) * dry * (1 - snow * 0.6);
      for (const k of p.moto ? [0] : [0, 1]) {
        const z = (k ? 1 : -1) * track, [x0, z0] = at(rear, z), [x1, z1] = at(front, z);
        mark(k, x0, y, z0, half, ink);
        mark(k + 2, x1, y, z1, half, Math.min(0.55, lock * 0.6 + (slip > 0.6 && Math.abs(car.v) > 12 ? 0.12 : 0)) * dry);
      }
      // дым: сухой асфальт, чем сильнее проскальзывает — тем гуще
      const heat = Math.min(1, burn * 1.15 + slip * Math.min(1, Math.hypot(car.v, car.vy) / 9) * 0.85 + lock * 0.4) * (1 - wet * 0.8) * (1 - snow);
      debt += heat > 0.12 ? dt * (mobile ? 22 : 42) * heat : 0;
      while (debt > 1) {
        debt -= 1;
        const [x, z] = at(rear - 0.1, (Math.random() < 0.5 ? -1 : 1) * track), back = burn > 0.2 ? 2.6 * burn : 0.7;
        puff(x, y, z, -c * back + car.v * c * 0.16, s * back - car.v * s * 0.16, heat);
      }
      alive -= dt;
      smoke.visible = alive > 0;
      if (!smoke.visible) return;
      mat.uniforms.uScale.value = height / (2 * Math.tan((camera.fov * Math.PI) / 360));
      mat.uniforms.uColor.value.setScalar(0.62 - 0.5 * night);
      for (let i = 0; i < n; i++) {
        if (born[i] > life[i]) { look[i * 3] = 0; continue; }
        born[i] += dt;
        const q = born[i] / life[i], drag = Math.exp(-dt * 1.4);
        for (let d = 0; d < 3; d++) { pos[i * 3 + d] += vel[i * 3 + d] * dt; vel[i * 3 + d] *= d === 1 ? 1 : drag; }
        look[i * 3] = big[i] * (0.8 + 4.2 * Math.sqrt(q));
        look[i * 3 + 1] = dense[i] * Math.min(1, q * 9) * (1 - q) * (1 - q);
      }
      geo.attributes.position.needsUpdate = geo.attributes.look.needsUpdate = true;
    },
    clear() { filled = seg = 0; mg.setDrawRange(0, 0); alive = 0; smoke.visible = false; born.fill(9); last.fill(null); },
  };
}
