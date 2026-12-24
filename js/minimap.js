// Схема зала: SVG-карта поверх страницы. 3D второй раз не рисуется: все фигуры строятся один раз,
// а в кадре двигается только метка «вы здесь» (и машина на вращающемся подиуме).
// Геометрия берётся из showroom.js (ZONES, colliders) и из самих машин — своей копии размеров здесь нет.
//   Клик по машине — карточка; по подписи зоны — встать в зону и посмотреть на неё; по полу — перейти в эту точку.
import * as THREE from 'three';
import { HALL, ZONES } from './showroom.js';
import { DOORS } from './layout.js';

const NS = 'http://www.w3.org/2000/svg';
const deg = (r) => (r * 180) / Math.PI;
const v = new THREE.Vector3();

function el(name, attrs = {}, parent) {
  const e = document.createElementNS(NS, name);
  for (const [k, val] of Object.entries(attrs)) if (val != null) e.setAttribute(k, val);
  parent?.appendChild(e);
  return e;
}

// cars: [{ root, L, W, idx, num, kind: 'car' | 'decor' | 'teaser', podium }] — idx есть у всех машин с карточкой (по нажатию
// она откроется), num — цифра на схеме — только у главных восьми.
export function initMinimap({ root, getLang, cars, colliders, podium, camera, controls, onCar, onZone, onPoint, onPortal }) {
  const pad = 0.8;
  const W = HALL.maxX - HALL.minX, D = HALL.maxZ - HALL.minZ;
  const svg = el('svg', { viewBox: `${HALL.minX - pad} ${HALL.minZ - pad} ${W + pad * 2} ${D + pad * 2}`, role: 'img' });
  root.appendChild(svg);

  el('rect', { class: 'mm-floor', x: HALL.minX, y: HALL.minZ, width: W, height: D, rx: 0.5 }, svg);
  for (const z of ZONES) {
    const [x0, z0, x1, z1] = z.rect;
    el('rect', { class: `mm-zone z-${z.id}`, x: x0, y: z0, width: x1 - x0, height: z1 - z0 }, svg);
  }
  // Витраж по фасаду с проёмом двери.
  const door = 1.9;
  el('path', { class: 'mm-glass', d: `M${HALL.minX} 0H${-door}M${door} 0H${HALL.maxX}` }, svg);
  el('path', { class: 'mm-door', d: `M${-door} 0H${door}` }, svg);

  // Ворота и дверь в восточной стене: нажатие ведёт на улицу, к Toyota Service или Toyota Salon.
  for (const d of DOORS.filter((q) => q.space === 'hall')) {
    const r = el('rect', { class: 'mm-portal', x: HALL.maxX - 0.9, y: d.from, width: 1.7, height: d.to - d.from, rx: 0.3, 'data-portal': d.id }, svg);
    el('title', {}, r).textContent = d.sign;
  }

  // Главная дверь: нажатие выводит на улицу.
  const front = el('rect', { class: 'mm-portal', x: -door, y: -0.7, width: door * 2, height: 1.4, rx: 0.3, 'data-portal': 'main' }, svg);
  el('title', {}, front).textContent = 'Ko‘cha · Улица';

  // Мебель, колонны, подиум — всё, что в colliders помечено kind.
  for (const c of colliders) {
    if (!c.kind) continue;
    if (c.type === 'circle') el('circle', { class: `mm-solid k-${c.kind}`, cx: c.x, cy: c.z, r: c.r }, svg);
    else el('rect', { class: `mm-solid k-${c.kind}`, x: c.x - c.hx, y: c.z - c.hz, width: c.hx * 2, height: c.hz * 2, rx: c.kind === 'column' ? 0.1 : 0.35 }, svg);
  }

  // Машины. Угол в SVG — минус поворот по y в сцене (нос у машины смотрит вдоль её локальной оси x).
  const carEls = cars.map((c) => {
    const g = el('g', { class: `mm-car ${c.kind}`, 'data-car': c.idx ?? null }, svg);
    el('rect', { x: -c.L / 2, y: -c.W / 2, width: c.L, height: c.W, rx: 0.6 }, g);
    el('rect', { class: 'nose', x: c.L / 2 - 1.0, y: -c.W / 2 + 0.3, width: 0.5, height: c.W - 0.6, rx: 0.2 }, g);
    return { c, g, key: '', num: null };
  });
  // Номера лежат поверх машин и не вращаются вместе с ними.
  for (const e of carEls) {
    if (!e.c.num) continue;
    e.num = el('text', { class: 'mm-num', 'text-anchor': 'middle' }, svg);
    e.num.textContent = e.c.num;
  }
  function place(e) {
    e.c.root.updateWorldMatrix(true, false);
    e.c.root.getWorldPosition(v);
    const yaw = e.c.podium ? podium.rotation.y + e.c.root.rotation.y : e.c.root.rotation.y;
    const key = `${v.x.toFixed(2)},${v.z.toFixed(2)},${yaw.toFixed(2)}`;
    if (key === e.key) return;
    e.key = key;
    e.g.setAttribute('transform', `translate(${v.x.toFixed(2)} ${v.z.toFixed(2)}) rotate(${deg(-yaw).toFixed(1)})`);
    e.num?.setAttribute('transform', `translate(${v.x.toFixed(2)} ${(v.z + 0.75).toFixed(2)})`);
  }
  carEls.forEach(place);

  // Подписи зон — они же быстрые переходы.
  const chips = ZONES.map((z) => {
    const g = el('g', { class: 'mm-chip', 'data-zone': z.id, transform: `translate(${z.label[0]} ${z.label[1]})${z.vertical ? ' rotate(-90)' : ''}` }, svg);
    const r = el('rect', { rx: 0.9, height: 2.3, y: -1.5 }, g);
    const tx = el('text', { 'text-anchor': 'middle', y: 0.1 }, g);
    return { z, g, r, tx };
  });
  function labels() {
    const lang = getLang();
    for (const c of chips) {
      const s = c.z.name[lang];
      c.tx.textContent = s;
      const w = s.length * 0.95 + 1.6;
      c.r.setAttribute('x', -w / 2);
      c.r.setAttribute('width', w);
    }
    svg.setAttribute('aria-label', lang === 'ru' ? 'Схема зала' : 'Zal sxemasi');
  }
  labels();

  // Метка «вы здесь»: кружок и конус взгляда.
  const me = el('g', { class: 'mm-me' }, svg);
  el('path', { class: 'cone', d: 'M0 0L5.4-2.7A6 6 0 0 1 5.4 2.7Z' }, me);
  el('circle', { r: 0.95 }, me);

  let lastMe = '';
  let podiumAt = 0;
  function update(now = performance.now()) {
    if (!root.classList.contains('show')) return;
    const x = camera.position.x, z = camera.position.z, yaw = controls.yaw;
    const key = `${x.toFixed(2)},${z.toFixed(2)},${yaw.toFixed(3)}`;
    if (key !== lastMe) {
      lastMe = key;
      me.setAttribute('transform', `translate(${x.toFixed(2)} ${z.toFixed(2)}) rotate(${deg(Math.atan2(-Math.cos(yaw), -Math.sin(yaw))).toFixed(1)})`);
    }
    // Машина на подиуме поворачивается медленно: достаточно обновлять её несколько раз в секунду.
    if (now - podiumAt > 120) {
      podiumAt = now;
      for (const e of carEls) if (e.c.podium) place(e);
    }
  }

  function ping(x, z) {
    const c = el('circle', { class: 'mm-ping', cx: x, cy: z, r: 0.8 }, svg);
    setTimeout(() => c.remove(), 800);
  }

  svg.addEventListener('click', (e) => {
    const car = e.target.closest('[data-car]');
    if (car) return onCar(+car.dataset.car);
    const chip = e.target.closest('[data-zone]');
    if (chip) return onZone(chip.dataset.zone);
    const gate = e.target.closest('[data-portal]');
    if (gate) return onPortal?.(gate.dataset.portal);
    const pt = svg.createSVGPoint();
    pt.x = e.clientX;
    pt.y = e.clientY;
    const p = pt.matrixTransform(svg.getScreenCTM().inverse());
    if (p.x < HALL.minX || p.x > HALL.maxX || p.y < HALL.minZ || p.y > HALL.maxZ) return;
    ping(p.x, p.y);
    onPoint(p.x, p.y);
  });

  return {
    update,
    labels,
    setCurrent(i) {
      for (const e of carEls) e.g.classList.toggle('on', e.c.idx === i);
    },
    setOpen(on) {
      root.classList.toggle('show', on);
      if (on) { lastMe = ''; update(); }
    },
    get open() { return root.classList.contains('show'); },
  };
}
