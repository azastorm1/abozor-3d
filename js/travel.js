// Безопасный перелёт камеры по залу. controls.flyTo летит по прямой, а между машинами, колоннами
// и кабинетами прямая может пройти сквозь них. Поэтому:
//   путь свободен              → летим по прямой;
//   мешают только машины/мебель → дугой поверх них (на середине пути камера выше ~2,7 м, самая высокая машина — 2 м);
//   мешают колонны и кабинеты   → в обход, через точку центрального прохода;
//   ничего не подходит          → быстрое затемнение и мгновенный переход.
// У каждого предмета на полу (collider) есть высота h; камера проходит над ним, если она выше h.
import * as THREE from 'three';
import { HUBS } from './layout.js';

export const LIFT = 1.1;
export { HUBS };
const R = 0.45; // запас от стенок предметов

export function createTravel({ controls, camera, colliders, insideCollider, fade }) {
  let token = 0;

  // Пересекает ли путь из a в b предмет, который выше камеры? lift — дуга посередине.
  function blocked(a, b, lift) {
    const n = Math.max(2, Math.ceil(Math.hypot(b.x - a.x, b.z - a.z) / 0.2));
    for (let i = 0; i <= n; i++) {
      const s = i / n;
      const x = a.x + (b.x - a.x) * s, z = a.z + (b.z - a.z) * s;
      const y = a.y + (b.y - a.y) * s + lift * Math.sin(Math.PI * s);
      for (const c of colliders) if (y < (c.h ?? 2.2) + 0.25 && insideCollider(x, z, c, R)) return true;
    }
    return false;
  }

  const leg = (a, b) => {
    for (const lift of [0, LIFT]) if (!blocked(a, b, lift)) return lift;
    return null;
  };

  // Пути из a в b: список отрезков { to, lift } или null, если пройти нельзя.
  function plan(a, b) {
    const direct = leg(a, b);
    if (direct !== null) return [{ to: b, lift: direct }];
    if (a.z > 0 || b.z > 0) return null; // на улице обходных точек нет: они в зале, за витражом
    let best = null;
    for (const [hx, hz] of HUBS) {
      const h = { x: hx, y: 1.65, z: hz };
      const l1 = leg(a, h);
      const l2 = l1 === null ? null : leg(h, b);
      if (l2 === null) continue;
      const cost = Math.hypot(h.x - a.x, h.z - a.z) + Math.hypot(b.x - h.x, b.z - h.z) + (l1 + l2) * 3;
      if (!best || cost < best.cost) best = { cost, legs: [{ to: h, lift: l1 }, { to: b, lift: l2 }] };
    }
    return best ? best.legs : null;
  }

  function cut(pos, yaw, pitch, done) {
    const my = token;
    controls.tween = null;
    fade.classList.add('on');
    setTimeout(() => {
      fade.classList.remove('on');
      if (my !== token) return;
      camera.position.copy(pos);
      controls.yaw = yaw;
      controls.pitch = pitch;
      controls.vel.x = controls.vel.z = 0;
      controls.apply();
      done?.();
    }, 230);
  }

  // Лететь к pos и в конце смотреть в направлении yaw/pitch.
  function travel(pos, yaw, pitch, { dur = 1.4, done } = {}) {
    const my = ++token;
    const a = camera.position;
    const legs = plan(a, pos);
    if (!legs) return cut(pos, yaw, pitch, done);
    const run = (i) => {
      if (my !== token) return;
      const l = legs[i];
      const from = i === 0 ? a : legs[i - 1].to;
      const len = Math.hypot(l.to.x - from.x, l.to.z - from.z);
      const d = Math.max(legs.length === 1 ? dur : dur * 0.8, Math.min(len / 6, 4.5));
      controls.flyTo(new THREE.Vector3(l.to.x, l.to.y, l.to.z), yaw, pitch, d, () => (i + 1 < legs.length ? run(i + 1) : done?.()), l.lift);
    };
    run(0);
  }

  // Остановить перелёт там, где камера сейчас (yaw и pitch в controls уже согласованы с положением).
  function cancel() {
    token++;
    fade.classList.remove('on');
    controls.tween = null;
  }

  return { travel, cancel, plan, blocked, HUBS };
}
