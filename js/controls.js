// Ходьба по залу: клавиатура, перетаскивание мышью или пальцем, джойстик на телефоне,
// плавные перелёты камеры к машинам.
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ease = (t) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class WalkControls {
  constructor(camera, canvas, { collide, joystick }) {
    this.camera = camera;
    this.canvas = canvas;
    this.collide = collide;
    this.yaw = 0;
    this.pitch = 0;
    this.enabled = false;
    this.keys = new Set();
    this.joy = { x: 0, y: 0 };
    this.vel = { x: 0, z: 0 };
    this.tween = null;
    this.hurry = false; // посетитель взялся за управление во время перелёта — быстро долетаем, а не заставляем ждать
    this.speed = 3.4;
    this.onTap = null;
    this.onMove = null;
    camera.rotation.order = 'YXZ';
    this._keys();
    this._pointer();
    if (joystick) this._joystick(joystick);
  }

  _keys() {
    const typing = (e) => e.target && e.target.closest && e.target.closest('input, textarea, select');
    window.addEventListener('keydown', (e) => {
      if (typing(e) || document.querySelector('#modal.show')) return;
      this.keys.add(e.code);
      if (this.tween && !e.repeat && /^(Key[WASD]|Arrow)/.test(e.code)) this.hurry = true;
      if (e.code.startsWith('Arrow') && this.enabled) e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.keys.clear());
    document.addEventListener('visibilitychange', () => this.keys.clear());
  }

  _pointer() {
    const c = this.canvas;
    const pts = new Map();
    c.addEventListener('pointerdown', (e) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, t: performance.now(), moved: false });
    });
    c.addEventListener('pointermove', (e) => {
      const p = pts.get(e.pointerId);
      if (!p) return;
      const dx = e.clientX - p.x, dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > 7) p.moved = true;
      if (this.tween && p.moved) this.hurry = true;
      if (!this.enabled || this.tween) return;
      const k = e.pointerType === 'touch' ? 0.0045 : 0.003;
      this.yaw += dx * k;
      this.pitch = clamp(this.pitch + dy * k, -0.9, 0.7);
      if (p.moved && this.onMove) this.onMove();
    });
    const end = (e) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (p && !p.moved && performance.now() - p.t < 450 && this.onTap) this.onTap(e);
    };
    c.addEventListener('pointerup', end);
    c.addEventListener('pointercancel', (e) => pts.delete(e.pointerId));
  }

  _joystick(el) {
    const knob = el.querySelector('.knob');
    let id = null;
    const set = (e) => {
      const r = el.getBoundingClientRect();
      const cx = r.left + r.width / 2, cy = r.top + r.height / 2, rad = r.width / 2;
      let x = (e.clientX - cx) / rad, y = (e.clientY - cy) / rad;
      const l = Math.hypot(x, y);
      if (l > 1) { x /= l; y /= l; }
      this.joy.x = x;
      this.joy.y = y;
      knob.style.transform = `translate(${x * rad * 0.55}px, ${y * rad * 0.55}px)`;
    };
    el.addEventListener('pointerdown', (e) => {
      id = e.pointerId;
      el.setPointerCapture(id);
      if (this.tween) this.hurry = true;
      set(e);
      if (this.onMove) this.onMove();
    });
    el.addEventListener('pointermove', (e) => e.pointerId === id && set(e));
    const stop = (e) => {
      if (e.pointerId !== id) return;
      id = null;
      this.joy.x = this.joy.y = 0;
      knob.style.transform = '';
    };
    el.addEventListener('pointerup', stop);
    el.addEventListener('pointercancel', stop);
  }

  lookAt(target, from = this.camera.position) {
    const dx = target.x - from.x, dz = target.z - from.z;
    this.yaw = Math.atan2(-dx, -dz);
    this.pitch = Math.atan2(target.y - from.y, Math.hypot(dx, dz));
    this.apply();
  }

  // Перелёт камеры в точку pos. lift — на сколько метров камера поднимается посередине пути
  // (дуга над машинами; в начале и в конце высота обычная).
  flyTo(pos, yaw, pitch, dur = 1.3, done, lift = 0) {
    const from = { pos: this.camera.position.clone(), yaw: this.yaw, pitch: this.pitch };
    this.tween = { t: 0, dur, from, to: { pos, yaw: from.yaw + wrap(yaw - from.yaw), pitch }, done, lift };
    this.vel.x = this.vel.z = 0;
  }

  flyToLook(pos, target, dur, done) {
    const dx = target.x - pos.x, dz = target.z - pos.z;
    this.flyTo(pos, Math.atan2(-dx, -dz), Math.atan2(target.y - pos.y, Math.hypot(dx, dz)), dur, done);
  }

  get moving() {
    const K = this.keys;
    return ['KeyW', 'KeyA', 'KeyS', 'KeyD', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].some((k) => K.has(k)) || this.joy.x !== 0 || this.joy.y !== 0;
  }

  apply() {
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  update(dt) {
    const cam = this.camera;
    if (this.tween) {
      const tw = this.tween;
      tw.t = Math.min(1, tw.t + (dt / tw.dur) * (this.hurry ? 6 : 1));
      const k = ease(tw.t);
      cam.position.lerpVectors(tw.from.pos, tw.to.pos, k);
      if (tw.lift) cam.position.y += tw.lift * Math.sin(Math.PI * k);
      this.yaw = tw.from.yaw + (tw.to.yaw - tw.from.yaw) * k;
      this.pitch = tw.from.pitch + (tw.to.pitch - tw.from.pitch) * k;
      this.apply();
      if (tw.t >= 1) {
        this.tween = null;
        this.yaw = wrap(this.yaw);
        if (tw.done) tw.done();
      }
      return;
    }
    this.hurry = false;
    if (!this.enabled) {
      this.apply();
      return;
    }
    const K = this.keys;
    let f = 0, s = 0, turn = 0;
    if (K.has('KeyW') || K.has('ArrowUp')) f += 1;
    if (K.has('KeyS') || K.has('ArrowDown')) f -= 1;
    if (K.has('KeyA')) s -= 1;
    if (K.has('KeyD')) s += 1;
    if (K.has('ArrowLeft')) turn += 1;
    if (K.has('ArrowRight')) turn -= 1;
    f -= this.joy.y;
    s += this.joy.x;
    this.yaw += turn * 1.9 * dt;
    const len = Math.hypot(f, s);
    if (len > 1) { f /= len; s /= len; }
    const run = K.has('ShiftLeft') || K.has('ShiftRight') ? 1.8 : 1;
    const sp = this.speed * run;
    const fx = -Math.sin(this.yaw), fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw), rz = -Math.sin(this.yaw);
    const tx = (fx * f + rx * s) * sp, tz = (fz * f + rz * s) * sp;
    const a = Math.min(1, dt * 16); // разгон и остановка за ~0,06 с: при 9 управление ощущалось вязким, «с задержкой»
    this.vel.x += (tx - this.vel.x) * a;
    this.vel.z += (tz - this.vel.z) * a;
    cam.position.x += this.vel.x * dt;
    cam.position.z += this.vel.z * dt;
    this.collide(cam.position);
    this.apply();
  }
}
