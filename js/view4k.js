// Страница 4k.html — для работы над моделями: одна машина в зале крупным планом, «было» (модель с сайта) и «стало» (models/4k).
// Адрес: 4k.html?car=g63&color=0&view=body&show=old. Посетителям эта страница не нужна: на сайте есть «Рассмотреть в 4K».
import * as THREE from 'three';
import { BASES } from './data.js';
import { buildInteriorEnv, buildSkyEnv, buildShowroom } from './showroom.js';
import { createReflectionTwins } from './reflect.js';
import { loadManifest, loadGLB, buildModelCar } from './models.js';
import { setCarColor, setupTwoTone, tonePlanes } from './cars.js';
import { load4kIndex, loadCar4k, setPaint4k, captureEnv } from './car4k.js';
import { STAGE } from './hall4k.js';
import { createLook, VIEWS } from './look.js';

const q = new URLSearchParams(location.search);
const $ = (s) => document.querySelector(s);
const canvas = $('#view');
const mobile = matchMedia('(pointer: coarse)').matches;
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.localClippingEnabled = true;
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(34, 1, 0.02, 1200);
const id = q.get('car') || 'g63', spec = BASES.find((b) => b.id === id);
const NAMES = { body: 'Кузов', front: 'Перед', head: 'Фара', wheel: 'Колесо', rear: 'Сзади', dash: 'Панель', seats: 'Сиденья' };

let hall, reflection, hiEnv, cars = {}, shown = 'new', colorIndex = +(q.get('color') ?? 0);
const root = new THREE.Group();
root.position.set(STAGE.x, 0, STAGE.z);
root.rotation.y = STAGE.ry;
scene.add(root);
const look = createLook({
  renderer, scene, camera, canvas, frames: +(q.get('aa') ?? 48),
  mats: () => cars.new?.mats ?? [],
  onView: (k) => document.querySelectorAll('#cams button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.k === k))),
});

let last = performance.now();
function loop(now) {
  look.frame(Math.min(0.1, (now - last) / 1000));
  last = now;
}
function resize() {
  renderer.setSize(innerWidth, innerHeight, false);
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  look.redraw();
}
addEventListener('resize', resize);

function show(v) {
  shown = v;
  for (const [k, c] of Object.entries(cars)) c.group.visible = k === v;
  document.querySelectorAll('#ab button').forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.v === v)));
  reflection.invalidate();
  look.redraw();
}
function setColor(i) {
  colorIndex = i;
  const c = spec.colors[i];
  if (cars.new) setPaint4k(cars.new, c);
  if (cars.old) setCarColor(cars.old.root, c);
  document.querySelectorAll('#colors button').forEach((b, j) => b.setAttribute('aria-pressed', String(i === j)));
  look.redraw();
}
async function loadOld() {
  const b = buildModelCar(await loadGLB(`models/${id}.glb`), { ...spec, colors: [spec.colors[colorIndex]] }, {});
  const r = new THREE.Group();
  Object.assign(r.userData, { spec, paints: b.paints, lowers: b.lowers, paint: b.paints[0] });
  if (spec.twoTone) setupTwoTone(r);
  cars.old = { group: r, root: r };
  r.visible = false;
  root.add(r.add(b.group));
}

async function init() {
  const [list, credits] = await Promise.all([load4kIndex(), loadManifest()]), entry = list[id];
  if (!entry) throw new Error(`нет машины «${id}» в models/4k/index.json`);
  const by = credits.find((c) => c.id === id);
  $('#title b').textContent = document.title = `${spec.brand} ${spec.model}`;
  if (by) $('#title small').innerHTML = `Модель: <a href="${by.url}" target="_blank" rel="noopener">${by.author}</a>, ${by.license}, доработана`;
  const interiorEnv = buildInteriorEnv(renderer), skyEnv = buildSkyEnv(renderer);
  scene.environment = interiorEnv;
  scene.add(new THREE.HemisphereLight(0xf2f4f8, 0x3a3936, 0.75));
  const sun = new THREE.DirectionalLight(0xfff2de, 1.2);
  sun.position.set(-30, 40, 45);
  scene.add(sun);
  resize();
  hall = buildShowroom(scene, renderer, { mobile, skyEnv });
  reflection = createReflectionTwins(hall.floor, scene);
  hall.update(0, 0, camera.position);
  scene.updateMatrixWorld(true);
  hiEnv = await captureEnv(renderer, scene, new THREE.Vector3(STAGE.x, 1.15, STAGE.z), { size: mobile ? 512 : 1024, outside: (b) => b.min.z > -0.6 && b.max.y > -0.5, floor: hall.floor });
  cars.new = await loadCar4k(entry, { L: spec.L, tone: spec.twoTone && tonePlanes(spec), envMap: hiEnv.texture, renderer, color: spec.colors[colorIndex], onProgress: (k) => ($('#load').textContent = `Загрузка… ${Math.round(k * 100)}%`) });
  root.add(cars.new.group);
  await loadOld();
  const views = entry.views || VIEWS;
  for (const k of Object.keys(views)) { const b = document.createElement('button'); b.textContent = NAMES[k] || k; b.dataset.k = k; b.onclick = () => look.setView(k); $('#cams').append(b); }
  spec.colors.forEach((c, i) => { const b = document.createElement('button'); b.style.background = c.hex; b.title = b.ariaLabel = c.name.ru; b.onclick = () => setColor(i); $('#colors').append(b); });
  $('#ab').addEventListener('click', (e) => e.target.dataset.v && show(e.target.dataset.v));
  setColor(colorIndex);
  show(q.get('show') || 'new');
  look.start(root, { ...views }, q.get('view') || 'body');
  renderer.compile(scene, camera);
  $('#load').classList.add('done');
  setTimeout(() => $('#load').remove(), 600);
  renderer.setAnimationLoop(loop);
  window.__ready = true;
}
init().catch((e) => { console.error(e); $('#load').textContent = 'Ошибка: ' + e.message; });

// Для съёмки и проверок
window.__k4 = {
  look, show, setColor, cars, scene, camera, renderer, root, spec, THREE,
  setView: look.setView, get VIEWS() { return look.views; }, get env() { return hiEnv?.texture; }, get still() { return look.still; }, get hall() { return hall; },
  // Снимок w×h: копим кадры на холсте этого размера и отдаём PNG
  async shot(k, w, h, frames = 48) {
    renderer.setAnimationLoop(null);
    renderer.setPixelRatio(1); renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
    hall.floor.getRenderTarget().setSize(Math.round(w / 2), Math.round(h / 2));
    if (k) look.setView(k, true);
    const gl = renderer.getContext(), px = new Uint8Array(4);
    await look.collect(frames, () => { gl.readPixels(0, 0, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px); return new Promise((r) => setTimeout(r)); }); // не копим очередь у видеокарты
    const blob = await new Promise((r) => canvas.toBlob(r, 'image/png'));
    const u = new Uint8Array(await blob.arrayBuffer()); let s = '';
    for (let i = 0; i < u.length; i += 32768) s += String.fromCharCode.apply(null, u.subarray(i, i + 32768));
    return btoa(s);
  },
  custom(p, t, f, inside) { look.views.tmp = { p, t, f, inside }; look.setView('tmp', true); },
};
