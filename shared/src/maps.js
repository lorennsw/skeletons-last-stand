import { makeRng } from './rng.js';

export const MAPS = {
  cemetery: {
    name: 'Cementerio Maldito',
    theme: { ground: 0x3a4036, ground2: 0x474b3b, fog: 0x10141c, sky: 0x8fa3c8, sun: 0xb9c8ff, sunIntensity: 2.0, hemi: 1.3, accent: 0x6cf0c0, wall: 0x5a5b64 },
    decor: { tomb: 34, tree: 14, rock: 14, torch: 8, pillar: 4 },
    scatter: { grass: 260, bone: 70 },
  },
  forest: {
    name: 'Bosque de los Muertos',
    theme: { ground: 0x2b3a23, ground2: 0x39462b, fog: 0x0e1710, sky: 0x8fbfa0, sun: 0xd7e8b0, sunIntensity: 1.9, hemi: 1.35, accent: 0x9dff6c, wall: 0x4a5340 },
    decor: { tomb: 6, tree: 52, rock: 22, torch: 7, pillar: 0 },
    scatter: { grass: 620, bone: 35 },
  },
  crypt: {
    name: 'Mazmorra del Rey Esqueleto',
    theme: { ground: 0x3b333b, ground2: 0x49404a, fog: 0x140c0f, sky: 0xc89a8f, sun: 0xffc9a0, sunIntensity: 1.7, hemi: 1.35, accent: 0xff7a3c, wall: 0x655a68 },
    decor: { tomb: 16, tree: 0, rock: 18, torch: 14, pillar: 16 },
    scatter: { grass: 0, bone: 190 },
  },
};
export const MAP_IDS = Object.keys(MAPS);

const RADII = { tomb: 0.6, tree: 0.65, rock: 0.9, torch: 0.3, pillar: 0.8 };

function arena(mapId, seed) {
  const def = MAPS[mapId];
  const rng = makeRng(seed);
  const half = 30;
  const obstacles = [];
  for (const [type, count] of Object.entries(def.decor)) {
    let placed = 0;
    for (let tries = 0; placed < count && tries < count * 30; tries++) {
      const x = rng.range(-half + 2, half - 2);
      const z = rng.range(-half + 2, half - 2);
      const s = rng.range(0.8, 1.3);
      const r = RADII[type] * s;
      if (Math.hypot(x, z) < 7) continue; // keep the spawn area clear
      if (obstacles.some((o) => Math.hypot(o.x - x, o.z - z) < o.r + r + 1.6)) continue;
      obstacles.push({ type, x, z, r, s, rot: rng.range(0, Math.PI * 2) });
      placed++;
    }
  }
  return { mapId, seed, half, obstacles, walls: [], rooms: null, chests: [], spawn: { x: 0, z: 0 } };
}

// Dungeon: GRID x GRID rooms joined by doorways along a random spanning tree.
const GRID = 3;
const CELL = 24;
const DOOR = 5;
const WALL = 0.7;

function dungeon(mapId, seed) {
  const rng = makeRng(seed);
  const half = (GRID * CELL) / 2;
  const rooms = [];
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      rooms.push({ i, j, x: -half + CELL * (i + 0.5), z: -half + CELL * (j + 0.5), size: CELL, links: [], depth: 0 });
    }
  }
  const at = (i, j) => (i >= 0 && j >= 0 && i < GRID && j < GRID ? j * GRID + i : -1);
  const start = at(rng.int(0, GRID - 1), GRID - 1);
  const seen = new Set([start]);
  const stack = [start];
  while (stack.length) {
    const cur = stack[stack.length - 1];
    const r = rooms[cur];
    const next = [[1, 0], [-1, 0], [0, 1], [0, -1]]
      .map(([di, dj]) => at(r.i + di, r.j + dj))
      .filter((n) => n >= 0 && !seen.has(n));
    if (!next.length) { stack.pop(); continue; }
    const n = rng.pick(next);
    seen.add(n);
    rooms[n].depth = r.depth + 1;
    r.links.push(n);
    rooms[n].links.push(cur);
    stack.push(n);
  }
  const bossRoom = rooms.reduce((best, r, i) => (r.depth > rooms[best].depth ? i : best), start);

  const walls = [];
  const box = (x, z, hw, hd) => walls.push({ x, z, hw, hd });
  const side = (CELL - DOOR) / 2;
  // Internal walls, with a gap where two rooms are linked.
  for (let j = 0; j < GRID; j++) {
    for (let i = 0; i < GRID; i++) {
      const r = rooms[at(i, j)];
      if (i < GRID - 1) {
        const x = r.x + CELL / 2;
        if (r.links.includes(at(i + 1, j))) {
          box(x, r.z - (DOOR + side) / 2, WALL, side / 2);
          box(x, r.z + (DOOR + side) / 2, WALL, side / 2);
        } else box(x, r.z, WALL, CELL / 2);
      }
      if (j < GRID - 1) {
        const z = r.z + CELL / 2;
        if (r.links.includes(at(i, j + 1))) {
          box(r.x - (DOOR + side) / 2, z, side / 2, WALL);
          box(r.x + (DOOR + side) / 2, z, side / 2, WALL);
        } else box(r.x, z, CELL / 2, WALL);
      }
    }
  }

  const obstacles = [];
  const chests = [];
  rooms.forEach((r, i) => {
    for (const [dx, dz] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) {
      const type = dx === dz ? 'torch' : rng.pick(['pillar', 'tomb', 'rock']);
      const off = type === 'torch' ? CELL / 2 - 2 : CELL / 4 + rng.range(-1, 1);
      obstacles.push({ type, x: r.x + dx * off, z: r.z + dz * off, r: RADII[type], s: 1, rot: rng.range(0, 6.28) });
    }
    if (i !== start && i !== bossRoom && (r.links.length === 1 || rng() < 0.45)) {
      chests.push({ id: chests.length + 1, x: r.x + rng.range(-3, 3), z: r.z - CELL / 2 + 3, room: i });
    }
  });
  return {
    mapId, seed, half, obstacles, walls, rooms, startRoom: start, bossRoom, chests,
    spawn: { x: rooms[start].x, z: rooms[start].z },
  };
}

export function buildMap(mapId, seed, mode) {
  const id = Object.hasOwn(MAPS, mapId) ? mapId : 'cemetery';
  return mode === 'dungeon' ? dungeon(id, seed) : arena(id, seed);
}
