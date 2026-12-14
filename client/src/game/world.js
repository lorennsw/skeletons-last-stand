// Builds the 3D scenery of a map: terrain, props, walls and torch lights.
import * as THREE from 'three';
import { MAPS } from '@sls/shared/maps.js';
import { makeRng } from '@sls/shared/rng.js';
import { box, cyl, cone, blob, merge, material } from './geo.js';

const PI = Math.PI;
const STONE = 0x777983;
const STONE_DARK = 0x565761;
const MAX_LIGHTS = 6;

function prop(o, theme, rng) {
  const { x, z, s, rot } = o;
  const parts = [];
  // `at` places a part in the prop's local space.
  const at = (dx, dz) => [x + Math.cos(rot) * dx + Math.sin(rot) * dz, z - Math.sin(rot) * dx + Math.cos(rot) * dz];
  const add = (fn, args, dx, y, dz, rx = 0, rz = 0) => {
    const [px, pz] = at(dx, dz);
    parts.push(fn(...args, px, y, pz, rx, rot, rz));
  };
  if (o.type === 'tomb') {
    const lean = rng.range(-0.14, 0.14);
    if (rng() < 0.6) {
      add(box, [0.85 * s, 1.1 * s, 0.24, STONE], 0, 0.55 * s, -0.2, 0, lean);
      add(cyl, [0.425 * s, 0.425 * s, 0.24, 8, STONE], 0, 1.1 * s, -0.2, PI / 2, lean);
    } else {
      add(box, [0.22, 1.7 * s, 0.22, STONE], 0, 0.85 * s, -0.2, 0, lean);
      add(box, [0.9 * s, 0.22, 0.22, STONE], 0, 1.25 * s, -0.2, 0, lean);
    }
    add(box, [0.9 * s, 0.14, 1.0 * s, STONE_DARK], 0, 0.07, 0.25);
  } else if (o.type === 'tree') {
    const trunk = 0x3d2f26;
    add(cyl, [0.2 * s, 0.45 * s, 3.2 * s, 6, trunk], 0, 1.6 * s, 0);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + rng();
      const h = rng.range(2.0, 3.4) * s;
      add(cyl, [0.04, 0.13 * s, 1.5 * s, 5, trunk], Math.cos(a) * 0.55 * s, h, Math.sin(a) * 0.55 * s, Math.sin(a) * 0.9, -Math.cos(a) * 0.9);
    }
    if (rng() < 0.45) add(cone, [1.25 * s, 2.2 * s, 6, rng.pick([0x263b2a, 0x2f4230, 0x3b2f35])], 0, 3.9 * s, 0);
  } else if (o.type === 'rock') {
    add(blob, [o.r * 0.95, STONE_DARK], 0, o.r * 0.4, 0, rng(), rng());
    add(blob, [o.r * 0.5, STONE], o.r * 0.55, o.r * 0.25, 0.2, rng());
  } else if (o.type === 'pillar') {
    add(box, [1.5 * s, 0.35, 1.5 * s, STONE_DARK], 0, 0.17, 0);
    const h = rng.range(1.6, 3.2);
    add(cyl, [0.52 * s, 0.6 * s, h, 7, theme.wall], 0, h / 2 + 0.3, 0);
    add(blob, [0.45 * s, STONE], 0.1, h + 0.35, 0, rng(), rng());
  } else if (o.type === 'torch') {
    add(cyl, [0.1, 0.16, 1.7, 5, 0x3a3037], 0, 0.85, 0);
    add(cyl, [0.28, 0.14, 0.24, 6, 0x57484f], 0, 1.78, 0);
  }
  return parts;
}

export function buildWorld(map, quality = 1) {
  const { theme } = MAPS[map.mapId];
  const rng = makeRng((map.seed + 99) >>> 0);
  const group = new THREE.Group();
  const own = []; // geometries and materials to dispose with this world

  const size = map.half * 2 + 30;
  const segments = Math.round(size / 2.4);
  const ground = new THREE.PlaneGeometry(size, size, segments, segments).rotateX(-PI / 2).toNonIndexed();
  const colors = new Float32Array(ground.attributes.position.count * 3);
  const a = new THREE.Color(theme.ground);
  const b = new THREE.Color(theme.ground2);
  const c = new THREE.Color();
  for (let i = 0; i < ground.attributes.position.count; i += 3) {
    c.copy(a).lerp(b, rng()).toArray(colors, i * 3);
    c.toArray(colors, i * 3 + 3);
    c.toArray(colors, i * 3 + 6);
  }
  ground.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  const floor = new THREE.Mesh(ground, material);
  floor.receiveShadow = true;
  group.add(floor);
  own.push(ground);

  const solid = [];
  for (const o of map.obstacles) solid.push(...prop(o, theme, rng));

  // Boundary: broken stone fence around the playable area.
  const h = map.half + 0.6;
  for (let t = -h; t <= h; t += 2.2) {
    for (const [x, z, ry] of [[t, -h, 0], [t, h, 0], [-h, t, PI / 2], [h, t, PI / 2]]) {
      const tall = rng.range(0.7, map.rooms ? 2.2 : 1.5);
      solid.push(box(1.9, tall, 0.7, theme.wall, x, tall / 2, z, 0, ry));
      if (rng() < 0.3) solid.push(cone(0.3, 0.7, 4, STONE_DARK, x, tall + 0.35, z));
    }
  }
  for (const w of map.walls) {
    const along = w.hw > w.hd;
    const length = (along ? w.hw : w.hd) * 2;
    const blocks = Math.max(1, Math.round(length / 2));
    for (let i = 0; i < blocks; i++) {
      const offset = -length / 2 + (i + 0.5) * (length / blocks);
      const tall = rng.range(1.6, 2.1);
      solid.push(box(
        along ? length / blocks - 0.06 : w.hw * 2, tall, along ? w.hd * 2 : length / blocks - 0.06,
        i % 2 ? theme.wall : STONE_DARK, w.x + (along ? offset : 0), tall / 2, w.z + (along ? 0 : offset),
      ));
    }
  }

  // Non-colliding decoration.
  const clutter = [];
  const scatter = MAPS[map.mapId].scatter;
  const spread = () => rng.range(-map.half, map.half);
  for (let i = 0; i < scatter.grass * quality; i++) {
    clutter.push(cone(0.09, rng.range(0.25, 0.6), 3, rng.pick([0x56683c, 0x6b6a3e, 0x445a36]), spread(), 0.18, spread(), rng.range(-0.3, 0.3)));
  }
  for (let i = 0; i < scatter.bone * quality; i++) {
    const x = spread();
    const z = spread();
    if (rng() < 0.3) clutter.push(box(0.3, 0.24, 0.3, 0xbdb49a, x, 0.12, z, 0, rng() * 6));
    else clutter.push(box(0.6, 0.08, 0.1, 0xbdb49a, x, 0.05, z, 0, rng() * 6));
  }

  for (const parts of [solid, clutter]) {
    if (!parts.length) continue;
    const geo = merge(parts);
    const m = new THREE.Mesh(geo, material);
    m.receiveShadow = true;
    m.castShadow = parts === solid;
    group.add(m);
    own.push(geo);
  }

  // Flames are unlit so they glow; only a few real lights follow the nearest torches.
  const torches = map.obstacles.filter((o) => o.type === 'torch');
  const flameGeo = new THREE.OctahedronGeometry(0.24, 0);
  const flameMat = new THREE.MeshBasicMaterial({ color: theme.accent });
  own.push(flameGeo, flameMat);
  const flames = torches.map((o) => {
    const f = new THREE.Mesh(flameGeo, flameMat);
    f.position.set(o.x, 2.1, o.z);
    group.add(f);
    return f;
  });
  const lights = Array.from({ length: Math.min(MAX_LIGHTS, torches.length) }, () => {
    const l = new THREE.PointLight(theme.accent, 26, 14, 1.7);
    group.add(l);
    return l;
  });

  // Floating embers for atmosphere.
  const motes = Math.round(140 * quality);
  const positions = new Float32Array(motes * 3);
  for (let i = 0; i < motes; i++) positions.set([spread(), rng.range(0.3, 5), spread()], i * 3);
  const moteGeo = new THREE.BufferGeometry();
  moteGeo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const moteMat = new THREE.PointsMaterial({ color: theme.accent, size: 0.09, transparent: true, opacity: 0.7 });
  const points = new THREE.Points(moteGeo, moteMat);
  group.add(points);
  own.push(moteGeo, moteMat);

  let time = 0;
  let sortIn = 0;
  return {
    group,
    theme,
    update(dt, focus) {
      time += dt;
      if ((sortIn -= dt) <= 0) {
        sortIn = 0.5;
        const near = [...torches].sort((p, q) => Math.hypot(p.x - focus.x, p.z - focus.z) - Math.hypot(q.x - focus.x, q.z - focus.z));
        lights.forEach((l, i) => l.position.set(near[i].x, 2.3, near[i].z));
      }
      flames.forEach((f, i) => {
        const s = 1 + Math.sin(time * 11 + i * 2.1) * 0.18;
        f.scale.set(s, s * 1.5, s);
        f.rotation.y = time * 2 + i;
      });
      lights.forEach((l, i) => { l.intensity = 26 + Math.sin(time * 9 + i * 3) * 5; });
      points.position.y = Math.sin(time * 0.4) * 0.4;
      points.rotation.y = Math.sin(time * 0.05) * 0.05;
    },
    dispose() {
      own.forEach((o) => o.dispose());
      lights.forEach((l) => l.dispose());
      group.removeFromParent();
    },
  };
}

