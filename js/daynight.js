// День и вечер. Освещение и отражения — здесь, здание и улица (небо, окна домов, фонари, свечение вывески) — в showroom.setTime.
// Число ламп и тип материалов не меняются, только цвета и яркость, поэтому переход идёт без рывка.
// Карты отражений (интерьер и небо) подменяются на середине перехода, пока сцена на секунду чуть тусклее.
import * as THREE from 'three';
import { buildInteriorEnv, buildSkyEnv } from './showroom.js';
import { SUN_GAIN } from './sunlight.js';

const DURATION = 1.8; // секунд на переход

export function createDayNight({ renderer, scene, hemi, sun, showroom, interiorDay, skyDay, onSkyEnv }) {
  let interiorNight = null;
  let skyNight = null;
  let k = 0; // положение на шкале времени: 0 день, 1 вечер
  let target = 0;
  let envNight = false;
  const C = (h) => new THREE.Color(h);
  const hemiSky = [C(0xf2f4f8), C(0xaebdf0)];
  const hemiGround = [C(0x3a3936), C(0x23252e)];
  const sunColor = [C(0xfff2de), C(0x9fb6ff)];

  // Карты вечера готовит prepare() в фоне; если переключили раньше — строятся на месте (около 0,1 с).
  function swapEnvs(toNight) {
    interiorNight ??= buildInteriorEnv(renderer, true);
    skyNight ??= buildSkyEnv(renderer, 1);
    const from = toNight ? skyDay : skyNight, to = toNight ? skyNight : skyDay;
    scene.traverse((o) => {
      if (!o.material) return;
      for (const m of Array.isArray(o.material) ? o.material : [o.material]) if (m.envMap === from) m.envMap = to;
    });
    scene.environment = toNight ? interiorNight : interiorDay;
    envNight = toNight;
    onSkyEnv?.(to);
  }

  function apply() {
    const e = k * k * (3 - 2 * k); // плавный старт и финиш
    hemi.color.lerpColors(hemiSky[0], hemiSky[1], e);
    hemi.groundColor.lerpColors(hemiGround[0], hemiGround[1], e);
    hemi.intensity = 0.75 - 0.13 * e;
    sun.color.lerpColors(sunColor[0], sunColor[1], e);
    sun.intensity = 1.2 - 0.9 * e;
    if (sun.castShadow) sun.shadow.radius = SUN_GAIN + (0.7 - SUN_GAIN) * e; // вечером вместо солнца слабый лунный свет
    scene.environmentIntensity = 1 - 0.3 * Math.sin(Math.PI * e);
    showroom.setTime(e);
    if (e >= 0.5 !== envNight) swapEnvs(e >= 0.5);
  }

  return {
    // Заранее, по кускам: вечерние карты отражений
    async prepare(step) {
      await step(() => { skyNight ??= buildSkyEnv(renderer, 1); });
      await step(() => { interiorNight ??= buildInteriorEnv(renderer, true); });
      await step(() => showroom.prepareSky?.());
    },
    get night() { return target === 1; },
    get k() { return k; },
    get moving() { return k !== target; },
    // Какие карты отражений сейчас стоят в сцене: вечерние (true) или дневные.
    get shown() { return envNight; },
    // Выполнить fn при полностью наступившем дне или вечере (съёмка отражений посреди перехода) и вернуть как было.
    peek(night, fn) {
      const was = k, to = night ? 1 : 0;
      if (was !== to) { k = to; apply(); }
      try { return fn(); } finally { if (was !== to) { k = was; apply(); } }
    },
    set(night, instant = false) {
      target = night ? 1 : 0;
      if (instant) { k = target; apply(); }
    },
    update(dt) {
      if (k === target) return;
      k = k < target ? Math.min(target, k + dt / DURATION) : Math.max(target, k - dt / DURATION);
      apply();
    },
  };
}
