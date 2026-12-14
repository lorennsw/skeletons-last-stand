// Procedural low-poly characters. Geometry is cached per variant and shared by all instances.
import * as THREE from 'three';
import { box, cyl, cone, gem, blob, merge, material, flashMaterial } from './geo.js';

const BONE = 0xe6dfc8;
const DARK = 0x17151a;
const STEEL = 0xb9c0cc;
const GOLD = 0xe0ad3f;
const WOOD = 0x6b4a2b;
const PI = Math.PI;

// ---------- weapons (built in arm space: hand at y = -0.75, forward = +z) ----------
const sword = (blade = STEEL, len = 1.15) => [
  box(0.08, 0.3, 0.08, WOOD, 0, -0.75, 0.12, PI / 2),
  box(0.42, 0.09, 0.09, GOLD, 0, -0.75, 0.29),
  box(0.14, 0.05, len, blade, 0, -0.75, 0.33 + len / 2),
  cone(0.08, 0.22, 4, blade, 0, -0.75, 0.43 + len, PI / 2),
];
const dagger = () => [
  box(0.07, 0.07, 0.2, WOOD, 0, -0.75, 0.06),
  box(0.1, 0.03, 0.55, 0xd7e4f0, 0, -0.75, 0.43),
];
const bow = () => [
  box(0.07, 0.6, 0.07, WOOD, 0, -0.75, 0.3),
  box(0.06, 0.42, 0.06, WOOD, 0, -0.33, 0.18, -0.6),
  box(0.06, 0.42, 0.06, WOOD, 0, -1.17, 0.18, 0.6),
  box(0.015, 1.15, 0.015, 0xdddddd, 0, -0.75, 0.06),
];
const staff = (glow) => [
  cyl(0.045, 0.06, 1.8, 5, WOOD, 0, -0.45, 0.2),
  gem(0.19, glow, 0, 0.55, 0.2),
  box(0.3, 0.06, 0.06, BONE, 0, 0.34, 0.2),
];
const shield = (color) => [
  box(0.12, 0.72, 0.6, color, -0.12, -0.62, 0.08),
  gem(0.13, GOLD, -0.2, -0.62, 0.08),
];

// ---------- body parts ----------
function skull(color, eye, y = 1.78) {
  return [
    box(0.56, 0.46, 0.52, color, 0, y, 0),
    box(0.38, 0.18, 0.4, color, 0, y - 0.3, 0.05),
    box(0.14, 0.13, 0.04, DARK, -0.13, y + 0.02, 0.265),
    box(0.14, 0.13, 0.04, DARK, 0.13, y + 0.02, 0.265),
    box(0.06, 0.06, 0.02, eye, -0.13, y + 0.02, 0.29),
    box(0.06, 0.06, 0.02, eye, 0.13, y + 0.02, 0.29),
    box(0.26, 0.05, 0.03, DARK, 0, y - 0.27, 0.25),
  ];
}
function ribcage(color) {
  const parts = [
    box(0.12, 0.7, 0.12, color, 0, 1.13, -0.08),
    box(0.46, 0.18, 0.26, color, 0, 0.76, 0),
    box(0.74, 0.11, 0.3, color, 0, 1.46, 0),
  ];
  for (let i = 0; i < 3; i++) parts.push(box(0.56 - i * 0.07, 0.08, 0.34, color, 0, 1.3 - i * 0.15, 0));
  return parts;
}
const robe = (color) => [cyl(0.3, 0.6, 1.05, 6, color, 0, 0.92, 0)];
const hood = (color) => [
  box(0.66, 0.14, 0.62, color, 0, 2.06, -0.02),
  box(0.66, 0.55, 0.14, color, 0, 1.78, -0.32),
  box(0.1, 0.5, 0.45, color, -0.33, 1.8, -0.08),
  box(0.1, 0.5, 0.45, color, 0.33, 1.8, -0.08),
];
const cape = (color) => [box(0.72, 1.15, 0.08, color, 0, 0.98, -0.3, 0.14)];
const pauldrons = (color) => [
  blob(0.24, color, -0.46, 1.5, 0),
  blob(0.24, color, 0.46, 1.5, 0),
];
const sash = (color) => [box(0.6, 0.16, 0.4, color, 0, 0.88, 0)];

const arm = (color, extra = []) => merge([
  box(0.14, 0.42, 0.14, color, 0, -0.2, 0),
  box(0.12, 0.38, 0.12, color, 0, -0.56, 0.02),
  box(0.17, 0.17, 0.17, color, 0, -0.75, 0.03),
  ...extra,
]);
const leg = (color, boot) => merge([
  box(0.16, 0.42, 0.16, color, 0, -0.2, 0),
  box(0.14, 0.38, 0.14, color, 0, -0.56, 0),
  box(0.22, 0.14, 0.34, boot, 0, -0.74, 0.07),
]);

// Each entry returns {body, armR, armL, legL, legR}. `tint` is the player colour.
const VARIANTS = {
  warrior: (tint) => ({
    body: [...skull(BONE, 0x66ffd0), ...ribcage(BONE), ...pauldrons(0x7d8695), ...cape(tint), ...sash(tint),
      box(0.62, 0.2, 0.58, 0x7d8695, 0, 2.06, 0), cone(0.1, 0.3, 4, GOLD, -0.34, 2.22, 0, 0, 0, 0.7), cone(0.1, 0.3, 4, GOLD, 0.34, 2.22, 0, 0, 0, -0.7)],
    armR: sword(), armL: shield(tint),
  }),
  archer: (tint) => ({
    body: [...skull(BONE, 0xa8ff5a), ...ribcage(BONE), ...hood(0x2f5d3a), ...sash(tint), ...cape(0x2f5d3a),
      cyl(0.14, 0.12, 0.8, 6, WOOD, 0.18, 1.3, -0.42, 0, 0, -0.35), box(0.3, 0.14, 0.08, tint, 0.34, 1.74, -0.42)],
    armR: [], armL: bow(),
  }),
  necromancer: (tint) => ({
    body: [...skull(BONE, 0xd06bff), ...ribcage(BONE), ...robe(0x3a2154), ...hood(0x2a163f), ...sash(tint), ...pauldrons(0x4a2a6a)],
    armR: staff(0xc36bff), armL: [gem(0.13, 0xc36bff, 0, -0.95, 0.05)],
  }),
  assassin: (tint) => ({
    body: [...skull(BONE, 0xff4b4b), ...ribcage(BONE), ...hood(0x22222b), ...sash(tint),
      box(0.4, 0.2, 0.08, tint, 0, 1.55, 0.26), box(0.14, 0.7, 0.06, tint, 0.2, 1.15, -0.34, 0.35)],
    armR: dagger(), armL: dagger(),
  }),
  skeleton: () => ({
    body: [...skull(0xcfc6a8, 0xff5a3c), ...ribcage(0xcfc6a8), box(0.6, 0.12, 0.56, 0x6e5a4a, 0, 2.05, 0)],
    armR: sword(0x8a7b6c, 0.85), armL: [], bone: 0xcfc6a8,
  }),
  sarcher: () => ({
    body: [...skull(0xcfc6a8, 0xffb13c), ...ribcage(0xcfc6a8), ...hood(0x5a3b2a)],
    armR: [], armL: bow(), bone: 0xcfc6a8,
  }),
  zombie: () => ({
    body: [box(0.64, 0.72, 0.4, 0x4f6b3c, 0, 1.15, 0), box(0.3, 0.3, 0.42, 0x6d3b3b, 0.12, 1.05, 0.02),
      box(0.54, 0.5, 0.5, 0x8aa66a, 0, 1.76, 0.04), box(0.11, 0.09, 0.03, 0xfff27a, -0.12, 1.82, 0.3),
      box(0.09, 0.07, 0.03, 0xfff27a, 0.14, 1.79, 0.3), box(0.28, 0.07, 0.03, DARK, 0.02, 1.6, 0.29), box(0.48, 0.2, 0.3, 0x3d3a4a, 0, 0.76, 0)],
    armR: [], armL: [], bone: 0x8aa66a, leg: 0x3d3a4a, reach: true,
  }),
  knight: () => ({
    body: [box(0.82, 0.78, 0.46, 0x33333f, 0, 1.16, 0), box(0.48, 0.24, 0.3, 0x22222b, 0, 0.72, 0),
      box(0.56, 0.54, 0.54, 0x2a2a35, 0, 1.82, 0), box(0.4, 0.08, 0.03, 0xff3b2f, 0, 1.84, 0.28),
      cone(0.11, 0.45, 4, 0x8a1f1f, 0, 2.3, -0.05), ...pauldrons(0x44445a), ...cape(0x5a1616)],
    armR: sword(0x6b6f80, 1.45), armL: shield(0x2a2a35), bone: 0x33333f, leg: 0x2a2a35,
  }),
  mage: () => ({
    body: [...skull(0xcfc6a8, 0x55d8ff), ...ribcage(0xcfc6a8), ...robe(0x1f3f5c), ...hood(0x17304a)],
    armR: staff(0x55d8ff), armL: [], bone: 0xcfc6a8,
  }),
  king: () => ({
    body: [...skull(0xf0e8cc, 0xff2a2a), ...ribcage(0xf0e8cc), ...cape(0x7a1520), ...robe(0x3b1018), ...pauldrons(GOLD),
      cyl(0.34, 0.32, 0.18, 8, GOLD, 0, 2.1, 0), cone(0.08, 0.26, 4, GOLD, -0.25, 2.3, 0.15), cone(0.08, 0.3, 4, GOLD, 0, 2.34, 0.28),
      cone(0.08, 0.26, 4, GOLD, 0.25, 2.3, 0.15), cone(0.08, 0.26, 4, GOLD, -0.2, 2.3, -0.22), cone(0.08, 0.26, 4, GOLD, 0.2, 2.3, -0.22),
      gem(0.09, 0xff2a2a, 0, 2.12, 0.34)],
    armR: sword(0x9a2a2a, 1.5), armL: [gem(0.16, 0xff4a2a, 0, -0.95, 0.05)], bone: 0xf0e8cc,
  }),
  minion: (tint) => ({
    body: [...skull(0xb9a7d8, 0xd06bff), ...ribcage(0xb9a7d8), ...sash(tint)],
    armR: sword(0x8b5fd0, 0.7), armL: [], bone: 0xb9a7d8,
  }),
};

const SCALE = { king: 2.2, knight: 1.35, minion: 0.75, zombie: 1.05 };
const ENEMY_VARIANT = { archer: 'sarcher' };
const cache = new Map();

function geometries(variant, tint) {
  const key = `${variant}:${tint}`;
  let g = cache.get(key);
  if (!g) {
    const v = VARIANTS[variant](tint);
    const bone = v.bone ?? BONE;
    g = {
      body: merge(v.body),
      armR: arm(bone, v.armR),
      armL: arm(bone, v.armL),
      leg: leg(v.leg ?? bone, DARK),
      reach: !!v.reach,
    };
    cache.set(key, g);
  }
  return g;
}

export class Character {
  constructor(variant, tint = 0x888888) {
    this.variant = variant;
    const g = geometries(variant, tint);
    this.reach = g.reach;
    this.root = new THREE.Group();
    this.model = new THREE.Group();
    this.root.add(this.model);
    this.meshes = [];
    const add = (geo, x, y, z) => {
      const m = new THREE.Mesh(geo, material);
      m.position.set(x, y, z);
      m.castShadow = true;
      this.model.add(m);
      this.meshes.push(m);
      return m;
    };
    this.body = add(g.body, 0, 0, 0);
    this.armR = add(g.armR, -0.47, 1.42, 0);
    this.armL = add(g.armL, 0.47, 1.42, 0);
    this.legR = add(g.leg, -0.18, 0.8, 0);
    this.legL = add(g.leg, 0.18, 0.8, 0);
    this.scale = SCALE[variant] ?? 1;
    this.model.scale.setScalar(this.scale);
    this.phase = Math.random() * PI * 2;
    this.attackT = 1;
    this.attackKind = 0;
    this.side = 0;
    this.flashT = 0;
    this.walk = 0;
  }

  attack(kind = 0) {
    this.attackT = 0;
    this.attackKind = kind;
    this.side ^= 1;
  }

  flash() {
    if (this.flashT <= 0) for (const m of this.meshes) m.material = flashMaterial;
    this.flashT = 0.07;
  }

  update(dt, speed, dead = false) {
    if (this.flashT > 0 && (this.flashT -= dt) <= 0) for (const m of this.meshes) m.material = material;
    if (dead) {
      this.model.rotation.set(-PI / 2, 0, 0);
      this.model.position.y = 0.25;
      return;
    }
    this.walk += (Math.min(1, speed / 3) - this.walk) * Math.min(1, dt * 12);
    this.phase += dt * (3 + Math.min(speed, 10) * 1.3);
    const swing = Math.sin(this.phase) * this.walk;
    this.model.rotation.set(0.1 * this.walk, 0, 0);
    this.model.position.y = Math.abs(Math.cos(this.phase)) * 0.08 * this.walk + Math.sin(this.phase * 0.5) * 0.015;
    this.legR.rotation.x = swing * 0.9;
    this.legL.rotation.x = -swing * 0.9;
    this.armR.rotation.set(-swing * 0.6, 0, -0.06);
    this.armL.rotation.set(swing * 0.6, 0, 0.06);
    if (this.reach) this.armR.rotation.x = this.armL.rotation.x = -1.4 + swing * 0.2;
    if (this.variant === 'archer' || this.variant === 'sarcher') this.armL.rotation.x = -0.5;

    const duration = this.attackKind === 1 ? 0.42 : 0.24;
    if (this.attackT < 1) {
      this.attackT = Math.min(1, this.attackT + dt / duration);
      const t = this.attackT;
      const arc = Math.sin(t * PI);
      const v = this.variant;
      if (this.attackKind === 1 && v === 'warrior') {
        this.model.rotation.y = t * PI * 4;
        this.armR.rotation.set(-1.4, 0, -0.3);
      } else if (v === 'archer' || v === 'sarcher') {
        this.armL.rotation.x = -1.5;
        this.armR.rotation.x = -1.5 + arc * 0.9;
      } else if (v === 'necromancer' || v === 'mage') {
        this.armR.rotation.x = -arc * 1.5;
        this.armL.rotation.x = -arc * 1.9;
      } else {
        const a = v === 'assassin' && this.side ? this.armL : this.armR;
        a.rotation.x = -2.5 + t * 2.4;
        a.rotation.z = (a === this.armL ? -1 : 1) * arc * 0.8;
        this.model.rotation.x += arc * 0.18;
      }
    }
  }
}

export function characterFor(kind, type, tint) {
  if (kind === 'e') return new Character(ENEMY_VARIANT[type] ?? type, 0x888888);
  if (kind === 'm') return new Character('minion', tint);
  return new Character(type, tint);
}

// ---------- props ----------
const propCache = new Map();
function cached(key, build) {
  let g = propCache.get(key);
  if (!g) propCache.set(key, (g = merge(build())));
  return g;
}
const mesh = (geo) => {
  const m = new THREE.Mesh(geo, material);
  m.castShadow = true;
  return m;
};

export const chestMesh = (open) => mesh(cached(`chest${open}`, () => [
  box(1.2, 0.6, 0.8, WOOD, 0, 0.3, 0),
  box(1.26, 0.1, 0.86, GOLD, 0, 0.58, 0),
  open ? box(1.2, 0.2, 0.8, 0x7d5833, 0, 0.95, -0.5, -1.2) : box(1.2, 0.34, 0.8, 0x7d5833, 0, 0.78, 0),
  box(0.2, 0.24, 0.06, GOLD, 0, 0.55, 0.43),
  ...(open ? [] : [box(0.1, 0.96, 0.86, GOLD, -0.4, 0.48, 0), box(0.1, 0.96, 0.86, GOLD, 0.4, 0.48, 0)]),
]));

const DROP_COLORS = { skull: 0xd8424f, rib: 0x56c7a0, leg: 0x5aa6ff, arm: 0xffa23a, potion: 0xff3d6e };
export const dropMesh = (type) => mesh(cached(`drop${type}`, () => (type === 'potion'
  ? [cyl(0.2, 0.24, 0.3, 6, DROP_COLORS.potion, 0, 0, 0), cyl(0.08, 0.08, 0.18, 6, 0xdddddd, 0, 0.23, 0)]
  : [box(0.55, 0.12, 0.12, DROP_COLORS[type], 0, 0, 0, 0, 0, 0.5),
    blob(0.12, BONE, -0.26, -0.14, 0), blob(0.12, BONE, 0.26, 0.14, 0)])));

export const projectileMesh = (type) => mesh(cached(`proj${type}`, () => ({
  arrow: () => [box(0.06, 0.06, 0.85, WOOD), cone(0.09, 0.22, 4, STEEL, 0, 0, 0.52, PI / 2), box(0.22, 0.03, 0.18, 0xeeeeee, 0, 0, -0.4)],
  orb: () => [gem(0.28, 0xc36bff), gem(0.16, 0xf0d0ff, 0, 0, -0.3)],
  fire: () => [blob(0.3, 0xff7a20), blob(0.18, 0xffd060, 0, 0, -0.32)],
  bone: () => [box(0.14, 0.14, 0.6, BONE), blob(0.13, BONE, 0, 0, 0.32), blob(0.13, BONE, 0, 0, -0.32)],
}[type] ?? (() => [gem(0.25, 0xffffff)]))()));
