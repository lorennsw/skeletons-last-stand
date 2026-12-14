// Renderer, scene, lights and the follow camera. One instance for the whole app.
import * as THREE from 'three';
import { MAPS } from '@sls/shared/maps.js';
import { buildWorld } from './world.js';

const PITCH = 0.93; // radians above the ground
export const ZOOM_MIN = 13;
export const ZOOM_MAX = 32;

export class Engine {
  constructor(canvas, settings) {
    this.settings = settings;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(42, 1, 0.5, 200);
    this.yaw = 0;
    this.zoom = settings.zoom;
    this.shake = 0;
    this.focus = new THREE.Vector3();

    this.hemi = new THREE.HemisphereLight(0x8fa3c8, 0x2a2026, 1.2);
    this.sun = new THREE.DirectionalLight(0xffffff, 1.8);
    const s = this.sun.shadow;
    s.mapSize.set(1024, 1024);
    s.camera.left = s.camera.bottom = -26;
    s.camera.right = s.camera.top = 26;
    s.camera.far = 80;
    s.bias = -0.0015;
    this.scene.add(this.hemi, this.sun, this.sun.target);

    this.world = null;
    this.onResize = () => this.resize();
    window.addEventListener('resize', this.onResize);
    this.applySettings();
  }

  applySettings() {
    const low = this.settings.quality === 'low';
    this.renderer.setPixelRatio(low ? 1 : Math.min(window.devicePixelRatio, 2));
    const shadows = this.settings.shadows && !low;
    if (this.renderer.shadowMap.enabled !== shadows) {
      this.renderer.shadowMap.enabled = shadows;
      this.scene.traverse((o) => { if (o.material) o.material.needsUpdate = true; });
    }
    this.sun.castShadow = shadows;
    this.zoom = this.settings.zoom;
    if (!this.settings.cameraRotation) this.yaw = 0;
    this.resize();
  }

  resize() {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // Keep enough horizontal view on narrow / portrait screens.
    this.camera.fov = this.camera.aspect < 1 ? 58 : 42;
    this.camera.updateProjectionMatrix();
  }

  loadMap(map) {
    this.world?.dispose();
    this.world = buildWorld(map, this.settings.quality === 'low' ? 0.35 : 1);
    this.scene.add(this.world.group);
    const t = MAPS[map.mapId].theme;
    this.scene.background = new THREE.Color(t.fog);
    this.scene.fog = new THREE.Fog(t.fog, 30, 80);
    this.hemi.color.set(t.sky);
    this.hemi.intensity = t.hemi;
    this.sun.color.set(t.sun);
    this.sun.intensity = t.sunIntensity;
  }

  follow(x, z, dt, snap = false) {
    const k = snap ? 1 : 1 - Math.exp(-dt * 8);
    this.focus.x += (x - this.focus.x) * k;
    this.focus.z += (z - this.focus.z) * k;
  }

  updateCamera(dt, distance = this.zoom, pitch = PITCH) {
    const flat = Math.cos(pitch) * distance;
    this.shake = Math.max(0, this.shake - dt * 2.5);
    const j = this.settings.screenShake ? this.shake * 0.35 : 0;
    this.camera.position.set(
      this.focus.x + Math.sin(this.yaw) * flat + (Math.random() - 0.5) * j,
      Math.sin(pitch) * distance + (Math.random() - 0.5) * j,
      this.focus.z + Math.cos(this.yaw) * flat + (Math.random() - 0.5) * j,
    );
    this.camera.lookAt(this.focus.x, 0.8, this.focus.z);
    this.sun.position.set(this.focus.x - 14, 26, this.focus.z + 10);
    this.sun.target.position.set(this.focus.x, 0, this.focus.z);
  }

  render(dt) {
    this.world?.update(dt, this.focus);
    this.renderer.render(this.scene, this.camera);
  }
}
