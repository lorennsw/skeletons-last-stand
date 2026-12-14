// Pooled particles, attack arcs, ground telegraphs and floating damage numbers.
import * as THREE from 'three';

const MAX_TEXTS = 40;
const tmp = new THREE.Object3D();
const color = new THREE.Color();
const vec = new THREE.Vector3();

export class Effects {
  constructor(scene, layer, quality) {
    this.scene = scene;
    this.max = quality === 'low' ? 200 : 600;
    this.particles = Array.from({ length: this.max }, () => ({ life: 0, x: 0, y: 0, z: 0, vx: 0, vy: 0, vz: 0, s: 1, g: 1, max: 1 }));
    this.cursor = 0;
    this.geo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    this.mat = new THREE.MeshBasicMaterial();
    this.mesh = new THREE.InstancedMesh(this.geo, this.mat, this.max);
    this.mesh.frustumCulled = false;
    tmp.scale.setScalar(0);
    tmp.updateMatrix();
    for (let i = 0; i < this.max; i++) {
      this.mesh.setMatrixAt(i, tmp.matrix);
      this.mesh.setColorAt(i, color.set(0xffffff));
    }
    scene.add(this.mesh);
    this.shapes = []; // short-lived arcs and telegraphs
    this.layer = layer;
    this.texts = [];
  }

  burst(x, y, z, hex, count = 8, speed = 5, gravity = 14, size = 1) {
    color.set(hex);
    for (let n = 0; n < count; n++) {
      const i = this.cursor;
      this.cursor = (this.cursor + 1) % this.max;
      const p = this.particles[i];
      const a = Math.random() * Math.PI * 2;
      const v = speed * (0.3 + Math.random() * 0.7);
      p.x = x; p.y = y; p.z = z;
      p.vx = Math.cos(a) * v; p.vz = Math.sin(a) * v;
      p.vy = (0.2 + Math.random()) * speed * 0.8;
      p.g = gravity;
      p.s = size * (0.6 + Math.random() * 0.8);
      p.life = p.max = 0.35 + Math.random() * 0.45;
      this.mesh.setColorAt(i, color);
    }
    this.mesh.instanceColor.needsUpdate = true;
  }

  addShape(geometry, hex, opacity, life, update) {
    const material = new THREE.MeshBasicMaterial({ color: hex, transparent: true, opacity, side: THREE.DoubleSide, depthWrite: false });
    const mesh = new THREE.Mesh(geometry, material);
    this.scene.add(mesh);
    this.shapes.push({ mesh, life, max: life, opacity, update });
    return mesh;
  }

  arc(x, z, aim, range, angle, hex) {
    // Ring sector facing `aim` (rotation.y = 0 looks toward +z).
    const geo = new THREE.RingGeometry(range * 0.45, range, 14, 1, -Math.PI / 2 - angle / 2, angle).rotateX(-Math.PI / 2);
    const m = this.addShape(geo, hex, 0.6, 0.16);
    m.position.set(x, 1, z);
    m.rotation.y = aim;
  }

  ring(x, z, radius, hex, life = 0.35) {
    const geo = new THREE.RingGeometry(0.82, 1, 32).rotateX(-Math.PI / 2);
    const m = this.addShape(geo, hex, 0.85, life, (mesh, t) => mesh.scale.setScalar(0.2 + t * radius));
    m.position.set(x, 0.3, z);
  }

  telegraph(x, z, radius, time, hex) {
    const edge = this.addShape(new THREE.RingGeometry(radius - 0.14, radius, 40).rotateX(-Math.PI / 2), hex, 0.9, time);
    edge.position.set(x, 0.08, z);
    const fill = this.addShape(new THREE.CircleGeometry(radius, 40).rotateX(-Math.PI / 2), hex, 0.3, time,
      (mesh, t) => mesh.scale.setScalar(Math.max(0.01, t)));
    fill.position.set(x, 0.07, z);
  }

  text(x, y, z, value, className) {
    let t = this.texts.find((e) => e.life <= 0);
    if (!t) {
      if (this.texts.length >= MAX_TEXTS) return;
      t = { el: document.createElement('div'), life: 0, pos: new THREE.Vector3() };
      this.layer.append(t.el);
      this.texts.push(t);
    }
    t.el.className = `float ${className}`;
    t.el.textContent = value;
    t.el.hidden = false;
    t.life = 0.8;
    t.pos.set(x + (Math.random() - 0.5) * 0.7, y, z);
  }

  update(dt, camera) {
    for (let i = 0; i < this.max; i++) {
      const p = this.particles[i];
      if (p.life <= 0) continue;
      p.life -= dt;
      p.vy -= p.g * dt;
      p.x += p.vx * dt;
      p.y = Math.max(0.05, p.y + p.vy * dt);
      p.z += p.vz * dt;
      tmp.position.set(p.x, p.y, p.z);
      tmp.rotation.set(p.life * 7, p.life * 5, 0);
      tmp.scale.setScalar(p.life > 0 ? p.s * (p.life / p.max) : 0);
      tmp.updateMatrix();
      this.mesh.setMatrixAt(i, tmp.matrix);
    }
    this.mesh.instanceMatrix.needsUpdate = true;

    this.shapes = this.shapes.filter((s) => {
      s.life -= dt;
      const t = 1 - Math.max(0, s.life) / s.max;
      if (s.update) s.update(s.mesh, t);
      else s.mesh.material.opacity = s.opacity * (1 - t * 0.5);
      if (s.life > 0) return true;
      this.disposeShape(s);
      return false;
    });

    for (const t of this.texts) {
      if (t.life <= 0) continue;
      t.life -= dt;
      t.pos.y += dt * 1.8;
      vec.copy(t.pos).project(camera);
      t.el.hidden = t.life <= 0 || vec.z > 1;
      t.el.style.transform = `translate(-50%,-50%) translate(${((vec.x + 1) / 2) * window.innerWidth}px,${((1 - vec.y) / 2) * window.innerHeight}px)`;
      t.el.style.opacity = Math.min(1, t.life * 2.5);
    }
  }

  disposeShape(s) {
    s.mesh.removeFromParent();
    s.mesh.geometry.dispose();
    s.mesh.material.dispose();
  }

  dispose() {
    this.shapes.forEach((s) => this.disposeShape(s));
    this.shapes = [];
    this.texts.forEach((t) => t.el.remove());
    this.texts = [];
    this.mesh.removeFromParent();
    this.mesh.dispose();
    this.geo.dispose();
    this.mat.dispose();
  }
}
