// World collision: circle vs map bounds, circular obstacles and wall boxes (XZ plane).
export function resolveCollisions(ent, radius, map) {
  const lim = map.half - radius;
  for (const o of map.obstacles) {
    const dx = ent.x - o.x;
    const dz = ent.z - o.z;
    const min = radius + o.r;
    const d2 = dx * dx + dz * dz;
    if (d2 < min * min) {
      const d = Math.sqrt(d2) || 0.001;
      ent.x = o.x + (dx / d) * min;
      ent.z = o.z + (dz / d) * min;
    }
  }
  for (const w of map.walls) {
    const px = Math.max(w.x - w.hw, Math.min(ent.x, w.x + w.hw));
    const pz = Math.max(w.z - w.hd, Math.min(ent.z, w.z + w.hd));
    const dx = ent.x - px;
    const dz = ent.z - pz;
    const d2 = dx * dx + dz * dz;
    if (d2 >= radius * radius) continue;
    if (d2 > 1e-8) {
      const d = Math.sqrt(d2);
      ent.x = px + (dx / d) * radius;
      ent.z = pz + (dz / d) * radius;
    } else if (w.hw - Math.abs(ent.x - w.x) < w.hd - Math.abs(ent.z - w.z)) {
      ent.x = w.x + (Math.sign(ent.x - w.x) || 1) * (w.hw + radius);
    } else {
      ent.z = w.z + (Math.sign(ent.z - w.z) || 1) * (w.hd + radius);
    }
  }
  ent.x = Math.max(-lim, Math.min(lim, ent.x));
  ent.z = Math.max(-lim, Math.min(lim, ent.z));
}

export function blockedPoint(x, z, pad, map) {
  if (Math.abs(x) > map.half || Math.abs(z) > map.half) return true;
  for (const w of map.walls) {
    if (Math.abs(x - w.x) < w.hw + pad && Math.abs(z - w.z) < w.hd + pad) return true;
  }
  for (const o of map.obstacles) {
    const dx = x - o.x;
    const dz = z - o.z;
    if (dx * dx + dz * dz < (o.r + pad) * (o.r + pad)) return true;
  }
  return false;
}

// Only walls block sight and area damage; small props do not.
export function wallBetween(x1, z1, x2, z2, map) {
  if (!map.walls.length) return false;
  const steps = Math.ceil(Math.hypot(x2 - x1, z2 - z1) / 0.6);
  for (let i = 1; i < steps; i++) {
    const x = x1 + ((x2 - x1) * i) / steps;
    const z = z1 + ((z2 - z1) * i) / steps;
    for (const w of map.walls) {
      if (Math.abs(x - w.x) < w.hw && Math.abs(z - w.z) < w.hd) return true;
    }
  }
  return false;
}
