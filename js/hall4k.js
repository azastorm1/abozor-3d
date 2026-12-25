// Машины «4K» в зале. Открыли карточку на компьютере — машина подгружается в высоком качестве и встаёт на место обычной.
// Одна такая машина занимает около 1 ГБ видеопамяти, поэтому в памяти всегда не больше одной: открыли следующую —
// прежняя снова становится обычной. На телефонах, на встроенной графике и при нехватке скорости всё остаётся как было.
import * as THREE from 'three';
import { load4kIndex, loadCar4k, disposeCar4k, disposeShared4k, setPaint4k, setEnv4k, captureEnv } from './car4k.js';
import { tonePlanes } from './cars.js';

// Свободное место в зале: отсюда снимаются отражения, сюда же машина встаёт в режиме «вплотную».
export const STAGE = { x: 17, z: -12.5, ry: 0.42 };

// Потянет ли компьютер: память, соединение, отдельная видеокарта.
export function fit4k(renderer) {
  const net = navigator.connection;
  // «3g» не признак: так браузер называет и быстрый интернет с долгим ответом далёких серверов
  if ((navigator.deviceMemory ?? 8) < 8 || net?.saveData || /2g/.test(net?.effectiveType || '')) return false;
  if (renderer.capabilities.maxTextureSize < 8192) return false;
  const gl = renderer.getContext(), ext = gl.getExtension('WEBGL_debug_renderer_info');
  const name = String(gl.getParameter(ext ? ext.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
  if (/swiftshader|llvmpipe|basic render|mali|adreno|powervr/i.test(name)) return false;
  if (/intel/i.test(name) && !/\barc\b/i.test(name)) return false;
  return !/radeon(\(tm\))?( vega \d+| \d{3}m)? graphics/i.test(name);
}

// o — из main.js: { renderer, scene, camera, hall, reflection, primer, lod, dayNight, carObjs, teaser, governor, changed() }
export function createHall4k({ weather, renderer, scene, camera, hall, reflection, primer, lod, dayNight, carObjs, teaser, governor, changed }) {
  let list = null, off = false;
  let job = null; // что грузится: { i, ctl, progress }
  let cur = null; // что показано: { i, o, car, level }
  let env = null, envNight = false; // отражения пустого зала — общие для всех машин
  let dip = 1;
  const failed = new Set();
  const { step, compile, prime } = primer;

  load4kIndex().then((x) => { list = x; changed(); });

  const entryOf = (i) => (off || !list || !carObjs[i] ? null : list[carObjs[i].model || carObjs[i].spec.id]) || null;
  // Отражения: снимок зала без машин с места STAGE. День и вечер снимаются отдельно, хранится нужный сейчас.
  // Съёмка идёт по кускам, по одному за кадр; если за это время сменилось время суток, снимаем заново.
  let shooting = null;
  function shoot() {
    if (env && envNight === dayNight.shown) return Promise.resolve();
    return (shooting ??= take().finally(() => (shooting = null)));
  }
  async function take() {
    for (;;) {
      const night = dayNight.shown;
      const fresh = await captureEnv(renderer, scene, new THREE.Vector3(STAGE.x, 1.15, STAGE.z), {
        size: 1024, floor: hall.floor, hide: () => [...carObjs.map((o) => o.root), teaser],
        outside: (b) => b.min.z > -0.6 && b.max.y > -0.5, ...(night && { day: 1, sky: 1 }),
        step: (fn) => step(() => dayNight.peek(night, () => {
          const every = reflection.every;
          reflection.every = 1; // иначе часть сторон снимка возьмёт старое отражение пола
          try { return weather.still(night, fn); } finally { reflection.every = every; }
        })),
      });
      if (off) return fresh.dispose();
      const old = env;
      env = fresh;
      envNight = night;
      if (cur) setEnv4k(cur.car, env.texture, 1.1 * dip);
      old?.dispose();
      if (night === dayNight.shown) return;
    }
  }

  async function start(i) {
    const o = carObjs[i], entry = entryOf(i), ctl = new AbortController(), my = { i, ctl, progress: 0 };
    job?.ctl.abort();
    job = my;
    drop(); // двух таких машин в памяти быть не должно
    governor.hold = true;
    changed();
    let car = null;
    try {
      await shoot();
      ctl.signal.throwIfAborted();
      car = await loadCar4k(entry, {
        L: o.spec.L, tone: o.spec.twoTone && tonePlanes(o.spec), envMap: env.texture, renderer, color: o.spec.colors[o.colorIndex], signal: ctl.signal, step,
        onProgress: (k) => { my.progress = k; if (job === my) changed(); },
      });
      await compile(car.group, ctl.signal);
      await prime(car.group, ctl.signal);
      await shoot(); // пока грузилось, мог наступить вечер
      await step(() => { ctl.signal.throwIfAborted(); show(i, o, car); });
    } catch (e) {
      if (car) disposeCar4k(car);
      if (!ctl.signal.aborted) { failed.add(i); console.warn('4K-модель не загрузилась:', entry.file, e); }
    }
    if (job !== my) return;
    job = null;
    governor.hold = false;
    changed();
  }

  function show(i, o, car) {
    setPaint4k(car, o.spec.colors[o.colorIndex]); // цвет могли сменить, пока машина грузилась
    setEnv4k(car, env.texture, 1.1 * dip);
    if (car.ground) car.ground.position.y = hall.groundY(o.root.position.x, o.root.position.z) + 0.008;
    car.group.updateMatrixWorld(true);
    car.group.traverse((n) => (n.matrixAutoUpdate = false));
    o.root.add(car.group);
    o.root.userData.hi = car.group; // обычную и лёгкую прячет js/lod.js
    cur = { i, o, car, level: governor.level };
  }

  function drop() {
    if (!cur) return;
    cur.o.root.userData.hi = null;
    disposeCar4k(cur.car);
    cur = null;
  }

  // Потеря видеопамяти (браузер отобрал её у страницы): открываем зал заново, уже без машин «4K».
  renderer.domElement.addEventListener('webglcontextlost', () => {
    if (!cur && !job) return;
    try { sessionStorage.setItem('abozor-no4k', '1'); } catch {}
    location.reload();
  });

  return {
    has: (i) => !!entryOf(i) && !failed.has(i),
    entry: entryOf,
    ready: (i) => cur?.i === i,
    get car() { return cur?.car ?? null; },
    get index() { return cur?.i ?? -1; },
    get progress() { return job ? job.progress : cur ? 1 : 0; },
    get loading() { return job ? job.i : -1; },
    get env() { return env?.texture ?? null; },
    get off() { return off; },
    // Каждый кадр. want — чья карточка открыта (−1 — ничего нового не нужно, показанная машина остаётся).
    update(want) {
      cur?.car.setDoors?.(cur.o.root.motion?.angle ?? 0); // двери — вместе с обычной моделью, спрятанной под этой
      if (off || !list) return;
      const k = scene.environmentIntensity; // во время перехода день/вечер отражения на секунду тускнеют у всех одинаково
      if (k !== dip || dayNight.shown !== envNight) {
        dip = k;
        if (cur) { shoot(); setEnv4k(cur.car, null, 1.1 * k); }
      }
      if (cur && governor.level > cur.level) { this.disable(); return; } // видеокарта не справляется
      if (want < 0 || want === (job ? job.i : cur?.i ?? -1)) return;
      if (this.has(want)) { if (carObjs[want].ready) start(want); }
      else if (job) { job.ctl.abort(); job = null; governor.hold = false; changed(); }
    },
    setColor(i) { if (cur?.i === i) setPaint4k(cur.car, cur.o.spec.colors[cur.o.colorIndex]); },
    // Высота тени под машиной: пол или ковёр
    ground(y) {
      const g = cur?.car.ground;
      if (!g) return;
      g.position.y = y + 0.008;
      g.updateMatrix();
    },
    // Вплотную в полу отражается сама машина «4K», а в зале — обычная вместо неё (быстрее)
    mirror(own) { lod.own(own && cur ? cur.o.root : null); },
    cancel() { if (!job) return; job.ctl.abort(); job = null; governor.hold = false; changed(); },
    drop() { drop(); changed(); },
    disable() { off = true; job?.ctl.abort(); job = null; governor.hold = false; drop(); disposeShared4k(); env?.dispose(); env = null; changed(); },
  };
}
