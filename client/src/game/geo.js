// Helpers to build vertex-coloured low-poly geometry and merge it into few draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

export const material = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
export const flashMaterial = new THREE.MeshBasicMaterial({ color: 0xffffff });

const euler = new THREE.Euler();
const quat = new THREE.Quaternion();
const matrix = new THREE.Matrix4();
const pos = new THREE.Vector3();
const scl = new THREE.Vector3(1, 1, 1);

export function paint(source, color, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) {
  let g = source;
  if (g.index) {
    g = source.toNonIndexed();
    source.dispose();
  }
  quat.setFromEuler(euler.set(rx, ry, rz));
  g.applyMatrix4(matrix.compose(pos.set(x, y, z), quat, scl));
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const colors = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(colors, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return g;
}

export const box = (w, h, d, color, ...t) => paint(new THREE.BoxGeometry(w, h, d), color, ...t);
export const cyl = (rt, rb, h, seg, color, ...t) => paint(new THREE.CylinderGeometry(rt, rb, h, seg), color, ...t);
export const cone = (r, h, seg, color, ...t) => paint(new THREE.ConeGeometry(r, h, seg), color, ...t);
export const gem = (r, color, ...t) => paint(new THREE.OctahedronGeometry(r, 0), color, ...t);
export const blob = (r, color, ...t) => paint(new THREE.DodecahedronGeometry(r, 0), color, ...t);

export function merge(parts) {
  const out = mergeGeometries(parts, false);
  parts.forEach((p) => p.dispose());
  return out;
}
