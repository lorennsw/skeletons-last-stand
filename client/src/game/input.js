// Keyboard and mouse state. Movement is returned relative to the camera.
import * as THREE from 'three';

const ground = new THREE.Plane(new THREE.Vector3(0, 1, 0), -1);
const ray = new THREE.Raycaster();
const ndc = new THREE.Vector2();
const hit = new THREE.Vector3();

export class Input {
  constructor(canvas, { onMenu, onZoom }) {
    this.keys = new Set();
    this.mouse = { x: window.innerWidth / 2, y: window.innerHeight / 3, left: false, right: false };
    this.taps = { dash: false, interact: false, use: null, skill: false, attack: false };
    this.aimPoint = new THREE.Vector3();
    this.enabled = true;
    this.abort = new AbortController();
    const opts = { signal: this.abort.signal };

    window.addEventListener('keydown', (e) => {
      if (e.code === 'Escape') { if (!e.repeat) onMenu(); return; }
      if (!this.enabled || e.target.closest?.('input,select,textarea')) return;
      this.keys.add(e.code);
      if (e.repeat) return;
      if (e.code === 'ShiftLeft' || e.code === 'ShiftRight') this.taps.dash = true;
      if (e.code === 'KeyE') this.taps.interact = true;
      if (e.code === 'Digit1') this.taps.use = 'potion';
      if (e.code === 'Digit2') this.taps.use = 'rage';
      if (e.code === 'Digit3') this.taps.use = 'bomb';
    }, opts);
    window.addEventListener('keyup', (e) => this.keys.delete(e.code), opts);
    window.addEventListener('blur', () => this.release(), opts);
    window.addEventListener('mousemove', (e) => { this.mouse.x = e.clientX; this.mouse.y = e.clientY; }, opts);
    canvas.addEventListener('mousedown', (e) => {
      if (!this.enabled) return;
      this.mouse.x = e.clientX;
      this.mouse.y = e.clientY;
      // Taps survive until the next simulation step, so quick clicks are never lost.
      if (e.button === 0) { this.mouse.left = true; this.taps.attack = true; }
      if (e.button === 2) { this.mouse.right = true; this.taps.skill = true; }
    }, opts);
    window.addEventListener('mouseup', (e) => {
      if (e.button === 0) this.mouse.left = false;
      if (e.button === 2) this.mouse.right = false;
    }, opts);
    canvas.addEventListener('contextmenu', (e) => e.preventDefault(), opts);
    canvas.addEventListener('wheel', (e) => { e.preventDefault(); onZoom(Math.sign(e.deltaY)); }, { ...opts, passive: false });
  }

  release() {
    this.keys.clear();
    this.mouse.left = this.mouse.right = false;
    this.taps = { dash: false, interact: false, use: null, skill: false, attack: false };
  }

  down(...codes) { return codes.some((c) => this.keys.has(c)); }

  // Builds the input for one simulation step and consumes one-shot actions.
  sample(camera, yaw, player) {
    ndc.set((this.mouse.x / window.innerWidth) * 2 - 1, -(this.mouse.y / window.innerHeight) * 2 + 1);
    ray.setFromCamera(ndc, camera);
    if (ray.ray.intersectPlane(ground, hit)) this.aimPoint.copy(hit);
    const right = (this.down('KeyD', 'ArrowRight') ? 1 : 0) - (this.down('KeyA', 'ArrowLeft') ? 1 : 0);
    const forward = (this.down('KeyW', 'ArrowUp') ? 1 : 0) - (this.down('KeyS', 'ArrowDown') ? 1 : 0);
    const mx = right * Math.cos(yaw) - forward * Math.sin(yaw);
    const mz = -right * Math.sin(yaw) - forward * Math.cos(yaw);
    const len = Math.hypot(mx, mz) || 1;
    const t = this.taps;
    const out = {
      mx: mx / len, mz: mz / len,
      aim: Math.atan2(this.aimPoint.x - player.x, this.aimPoint.z - player.z),
      ax: this.aimPoint.x, az: this.aimPoint.z,
      attack: this.mouse.left || t.attack,
      skill: this.mouse.right || t.skill,
      dash: t.dash, interact: t.interact, use: t.use,
    };
    this.taps = { dash: false, interact: false, use: null, skill: false, attack: false };
    return out;
  }

  dispose() { this.abort.abort(); }
}
