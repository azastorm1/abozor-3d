// Машина вплотную: камера летает вокруг неё или смотрит из салона. Этим пользуются режим «Рассмотреть в 4K» на сайте
// и страница 4k.html (сравнение «было/стало»). Когда камера стоит, картинка доводится до качества фотографии и видеокарта отдыхает.
import * as THREE from 'three';

// Ракурсы в координатах машины: нос +x, правый борт +z; p — где камера, t — куда смотрит, f — угол обзора,
// inside — камера внутри, крутится взгляд. Здесь — для G-класса; у остальных машин они лежат в models/4k/index.json.
export const VIEWS = {
  body: { p: [4.6, 1.35, 3.9], t: [0.12, 0.92, 0], f: 32 },
  front: { p: [4.35, 1.05, 0.9], t: [1.9, 0.86, 0], f: 34 },
  head: { p: [3.35, 1.12, 1.5], t: [2.18, 0.95, 0.62], f: 30 },
  wheel: { p: [2.0, 0.6, 2.2], t: [1.47, 0.45, 0.9], f: 32 },
  rear: { p: [-4.7, 1.5, 3.7], t: [-0.3, 0.95, 0], f: 32 },
  dash: { p: [-0.22, 1.42, -0.12], t: [0.75, 1.13, 0.0], f: 62, inside: true },
  seats: { p: [0.62, 1.5, 0.02], t: [-0.6, 0.98, -0.05], f: 66, inside: true },
};
const OUT = 1.08, IN = 1.55; // выдержка: в салоне темнее, как у фотографа — длиннее
const { clamp } = THREE.MathUtils;

// mats() — материалы машины «4K»: пока камера стоит, их карта отражений чуть дрожит, чтобы увеличенные отражения были без зубцов.
export function createLook({ renderer, scene, camera, canvas, mats = () => [], onView = () => {}, frames = 48 }) {
  let on = false, root = null, views = VIEWS, view = 'body', back = null;
  const cam = { t: new THREE.Vector3(), r: 5, a: 0, e: 0, inside: false, pos: new THREE.Vector3(), f: 34 };
  const goal = { t: new THREE.Vector3(), r: 5, a: 0, e: 0, pos: new THREE.Vector3(), f: 34 };
  let still = 0, needs = true, drawn = -1; // drawn — номер последнего нашего кадра

  function setView(k, now) {
    const v = views[k];
    if (!v) return;
    view = k;
    const p = new THREE.Vector3(...v.p), t = new THREE.Vector3(...v.t), d = p.clone().sub(t);
    const f = innerWidth < innerHeight && !v.inside ? Math.min(62, v.f * 1.75) : v.f; // узкий экран: шире угол
    if (v.inside) { const w = t.clone().sub(p); Object.assign(goal, { a: Math.atan2(w.z, w.x), e: Math.asin(w.y / w.length()), f }); goal.pos.copy(p); }
    else { Object.assign(goal, { r: d.length() * (k === 'body' && innerWidth < innerHeight ? 1.45 : 1), a: Math.atan2(d.z, d.x), e: Math.asin(d.y / d.length()), f }); goal.t.copy(t); }
    if (now || !!v.inside !== cam.inside) { cam.t.copy(goal.t); cam.pos.copy(goal.pos); Object.assign(cam, { r: goal.r, a: goal.a, e: goal.e, f: goal.f }); }
    else { while (goal.a - cam.a > Math.PI) goal.a -= 2 * Math.PI; while (goal.a - cam.a < -Math.PI) goal.a += 2 * Math.PI; }
    cam.inside = !!v.inside;
    needs = true;
    onView(k);
  }

  const wp = new THREE.Vector3(), wt = new THREE.Vector3();
  function place() {
    renderer.toneMappingExposure = cam.inside ? IN : OUT;
    if (cam.inside) {
      wp.copy(cam.pos);
      wt.set(Math.cos(cam.a) * Math.cos(cam.e), Math.sin(cam.e), Math.sin(cam.a) * Math.cos(cam.e)).add(wp);
    } else {
      wt.copy(cam.t);
      wp.set(Math.cos(cam.a) * Math.cos(cam.e), Math.sin(cam.e), Math.sin(cam.a) * Math.cos(cam.e)).multiplyScalar(cam.r).add(wt);
      wp.y = Math.max(0.12, wp.y);
    }
    root.updateWorldMatrix(true, false);
    root.localToWorld(wp); root.localToWorld(wt);
    camera.position.copy(wp); camera.lookAt(wt);
    if (camera.fov !== cam.f) { camera.fov = cam.f; camera.updateProjectionMatrix(); }
  }
  function ease(dt) {
    const k = 1 - Math.exp(-dt * 7);
    let d = 0;
    for (const n of ['r', 'a', 'e', 'f']) { const x = (goal[n] - cam[n]) * k; cam[n] += x; d += Math.abs(x); }
    for (const n of ['t', 'pos']) { const x = goal[n].clone().sub(cam[n]).multiplyScalar(k); cam[n].add(x); d += x.length(); }
    return d > 1e-5;
  }

  // ---------- Мышь и пальцы ----------
  const touches = new Map();
  let pinch = 0;
  function zoom(k) {
    if (cam.inside) goal.f = clamp(goal.f * k, 18, 80);
    else goal.r = clamp(goal.r * k, 0.55, 9);
  }
  canvas.addEventListener('pointerdown', (e) => { if (!on) return; canvas.setPointerCapture?.(e.pointerId); touches.set(e.pointerId, [e.clientX, e.clientY]); pinch = 0; });
  canvas.addEventListener('pointermove', (e) => {
    const o = on && touches.get(e.pointerId);
    if (!o) return;
    const dx = e.clientX - o[0], dy = e.clientY - o[1];
    touches.set(e.pointerId, [e.clientX, e.clientY]);
    if (touches.size === 2) {
      const [a, b] = [...touches.values()], d = Math.hypot(a[0] - b[0], a[1] - b[1]);
      if (pinch) zoom(pinch / d);
      pinch = d;
      return;
    }
    goal.a += dx * (cam.inside ? -0.0022 * (cam.f / 60) : 0.0052);
    goal.e = clamp(goal.e + dy * (cam.inside ? 0.0022 : 0.0045), cam.inside ? -1.2 : -0.12, 1.35);
  });
  const up = (e) => { touches.delete(e.pointerId); pinch = 0; };
  canvas.addEventListener('pointerup', up);
  canvas.addEventListener('pointercancel', up);
  canvas.addEventListener('wheel', (e) => { if (!on) return; e.preventDefault(); zoom(Math.exp(e.deltaY * 0.0011)); }, { passive: false });

  // ---------- Кадр. Камера стоит — копим кадры со сдвигом на доли пикселя: края и мелкие детали как на фото ----------
  const quadCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
  const quadScene = new THREE.Scene();
  quadScene.add(quad);
  const copyMat = (extra) => new THREE.ShaderMaterial({ uniforms: { t: { value: null }, k: { value: 1 } }, vertexShader: 'varying vec2 u;void main(){u=uv;gl_Position=vec4(position.xy,0.,1.);}', fragmentShader: 'uniform sampler2D t;uniform float k;varying vec2 u;void main(){gl_FragColor=vec4(texture2D(t,u).rgb,k);}', depthTest: false, depthWrite: false, toneMapped: false, ...extra });
  const mixMat = copyMat({ transparent: true }), outMat = copyMat({});
  let acc = null, frame = null;
  const halton = (i, b) => { let f = 1, r = 0; while (i > 0) { f /= b; r += f * (i % b); i = Math.floor(i / b); } return r; };
  function buffers() {
    const s = renderer.getDrawingBufferSize(new THREE.Vector2());
    if (acc && acc.width === s.x && acc.height === s.y) return s;
    free();
    acc = new THREE.WebGLRenderTarget(s.x, s.y, { type: THREE.HalfFloatType, depthBuffer: false });
    frame = new THREE.FramebufferTexture(s.x, s.y);
    return s;
  }
  function free() { acc?.dispose(); frame?.dispose(); acc = frame = null; }
  const shake = (n) => { for (const m of mats()) m.envMapRotation.set((halton(n, 5) - 0.5) * 0.0024, (halton(n, 7) - 0.5) * 0.0024, (halton(n, 11) - 0.5) * 0.0024); };
  function draw() {
    if (still < 1) { camera.clearViewOffset(); renderer.render(scene, camera); return; }
    const s = buffers();
    camera.setViewOffset(s.x, s.y, halton(still, 2) - 0.5, halton(still, 3) - 0.5, s.x, s.y);
    shake(still);
    renderer.render(scene, camera);
    renderer.copyFramebufferToTexture(frame);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    quad.material = mixMat; mixMat.uniforms.t.value = frame; mixMat.uniforms.k.value = 1 / still;
    renderer.setRenderTarget(acc); renderer.render(quadScene, quadCam);
    renderer.setRenderTarget(null); show();
    renderer.autoClear = auto;
  }
  function show() { quad.material = outMat; outMat.uniforms.t.value = acc.texture; outMat.uniforms.k.value = 1; renderer.render(quadScene, quadCam); }

  return {
    get active() { return on; },
    get view() { return view; },
    get still() { return still; },
    get views() { return views; },
    setView,
    redraw() { needs = true; }, // в сцене что-то изменилось — картинку собираем заново
    // r — группа машины в сцене, v — её ракурсы
    start(r, v = VIEWS, first = 'body') {
      back ??= { near: camera.near, exposure: renderer.toneMappingExposure };
      root = r; views = v; on = true;
      camera.near = 0.02; // в салоне до обшивки сантиметры
      camera.updateProjectionMatrix();
      setView(first, true);
      place();
    },
    stop() {
      on = false;
      touches.clear();
      free();
      for (const m of mats()) m.envMapRotation.set(0, 0, 0);
      camera.clearViewOffset();
      camera.near = back.near;
      camera.updateProjectionMatrix();
      renderer.toneMappingExposure = back.exposure;
      back = null;
    },
    frame(dt) {
      const moving = ease(dt) || touches.size > 1;
      if (moving || needs) { still = 0; needs = false; } else still++;
      place();
      if (still <= frames) draw(); // дальше картинка готова, видеокарта отдыхает
      else if (renderer.info.render.frame !== drawn) show(); // js/primer.js готовил на этом же холсте соседнюю модель и стёр картинку
      drawn = renderer.info.render.frame;
    },
    // Для съёмки в файл (страница 4k.html): n кадров подряд, wait — дать видеокарте закончить
    async collect(n, wait) {
      Object.assign(cam, { f: goal.f });
      place();
      for (still = 1; still <= n; still++) { draw(); await wait(); }
      show();
    },
  };
}
