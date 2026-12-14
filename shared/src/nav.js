// Flow field (multi-source BFS) so enemies can walk around walls and props.
import { blockedPoint } from './collision.js';

const SIZE = 1.5;

export function createNav(map) {
  const n = Math.ceil((map.half * 2) / SIZE);
  const blocked = new Uint8Array(n * n);
  for (let j = 0; j < n; j++) {
    for (let i = 0; i < n; i++) {
      blocked[j * n + i] = blockedPoint(-map.half + (i + 0.5) * SIZE, -map.half + (j + 0.5) * SIZE, 0.4, map) ? 1 : 0;
    }
  }
  return { n, blocked, dist: new Int32Array(n * n), queue: new Int32Array(n * n) };
}

const cellOf = (nav, map, v) => Math.max(0, Math.min(nav.n - 1, Math.floor((v + map.half) / SIZE)));

export function updateNav(nav, map, targets) {
  const { n, blocked, dist, queue } = nav;
  dist.fill(-1);
  let head = 0;
  let tail = 0;
  for (const t of targets) {
    const c = cellOf(nav, map, t.z) * n + cellOf(nav, map, t.x);
    if (dist[c] === 0) continue;
    dist[c] = 0;
    queue[tail++] = c;
  }
  while (head < tail) {
    const c = queue[head++];
    const i = c % n;
    for (const m of [i > 0 ? c - 1 : -1, i < n - 1 ? c + 1 : -1, c - n, c + n]) {
      if (m < 0 || m >= n * n || dist[m] >= 0 || blocked[m]) continue;
      dist[m] = dist[c] + 1;
      queue[tail++] = m;
    }
  }
}

// Unit direction toward the nearest target, or null if unknown.
export function flowDirection(nav, map, x, z) {
  const { n, dist } = nav;
  const i = cellOf(nav, map, x);
  const j = cellOf(nav, map, z);
  let best = null;
  let bestD = dist[j * n + i] >= 0 ? dist[j * n + i] : Infinity;
  for (let dj = -1; dj <= 1; dj++) {
    for (let di = -1; di <= 1; di++) {
      const a = i + di;
      const b = j + dj;
      if (a < 0 || b < 0 || a >= n || b >= n) continue;
      // no diagonal corner cutting
      if (di && dj && (dist[j * n + a] < 0 || dist[b * n + i] < 0)) continue;
      const d = dist[b * n + a];
      if (d >= 0 && d < bestD) { bestD = d; best = [a, b]; }
    }
  }
  if (!best) return null;
  const tx = -map.half + (best[0] + 0.5) * SIZE - x;
  const tz = -map.half + (best[1] + 0.5) * SIZE - z;
  const l = Math.hypot(tx, tz) || 1;
  return { x: tx / l, z: tz / l };
}
