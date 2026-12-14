// Enemy and minion AI: target detection, pathing, attacks and boss patterns.
import { ENEMIES } from '../enemies.js';
import { resolveCollisions, wallBetween, blockedPoint } from '../collision.js';
import { flowDirection } from '../nav.js';
import { damage, areaDamage, spawnProjectile } from './combat.js';

const r2 = (v) => Math.round(v * 100) / 100;

export function spawnEnemy(sim, type, x, z, hpMult = 1, dmgMult = 1) {
  const def = ENEMIES[type];
  const hp = Math.round(def.hp * hpMult);
  const e = {
    kind: 'e', id: sim.id(), type, team: -1, x, z, aim: 0, radius: def.radius, hp, maxHp: hp,
    armor: def.armor ?? 0, dmg: def.damage * dmgMult, dmgMult, hpMult,
    cd: 0.6 + sim.rng() * 0.6, windup: 0, atk: 0, spawnT: 0.6, special: 3,
  };
  resolveCollisions(e, e.radius, sim.map);
  sim.enemies.set(e.id, e);
  sim.emit('summon', { x: r2(e.x), z: r2(e.z) });
  return e;
}

function nearest(list, x, z, maxDist) {
  let best = null;
  let bd = maxDist;
  for (const t of list) {
    const d = Math.hypot(t.x - x, t.z - z);
    if (d < bd) { bd = d; best = t; }
  }
  return best;
}

function moveToward(sim, e, t, speed, dt, direct) {
  let dx = t.x - e.x;
  let dz = t.z - e.z;
  const d = Math.hypot(dx, dz) || 1;
  dx /= d;
  dz /= d;
  if (!direct) {
    const f = flowDirection(sim.nav, sim.map, e.x, e.z);
    if (f) { dx = f.x; dz = f.z; }
  }
  e.x += dx * speed * dt;
  e.z += dz * speed * dt;
}

function clearPath(sim, a, b) {
  const d = Math.hypot(b.x - a.x, b.z - a.z);
  for (let s = 1; s < d; s += 1) {
    if (blockedPoint(a.x + ((b.x - a.x) * s) / d, a.z + ((b.z - a.z) * s) / d, 0.3, sim.map)) return false;
  }
  return true;
}

function bossSpecial(sim, e, target) {
  const enraged = e.hp < e.maxHp / 2;
  e.special = enraged ? 3.4 : 5;
  e.atk += 1;
  const roll = sim.rng();
  if (roll < 0.4) {
    sim.hazards.push({ x: target.x, z: target.z, r: 5, t: 1.1, dmg: e.dmg * 1.5, source: e });
    sim.emit('tele', { x: r2(target.x), z: r2(target.z), r: 5, t: 1.1, c: 0xff2a2a });
  } else if (roll < 0.72 || sim.enemies.size > 10) {
    const count = enraged ? 20 : 14;
    const off = sim.rng() * Math.PI;
    for (let i = 0; i < count; i++) {
      spawnProjectile(sim, e, { aim: off + (i / count) * Math.PI * 2, speed: 9, range: 22, type: 'bone', dmg: e.dmg * 0.55 });
    }
  } else {
    for (let i = 0; i < (enraged ? 4 : 3); i++) {
      const a = sim.rng() * Math.PI * 2;
      spawnEnemy(sim, 'skeleton', e.x + Math.sin(a) * 3, e.z + Math.cos(a) * 3, e.hpMult * 0.7, e.dmgMult);
    }
  }
}

export function updateEnemies(sim, dt) {
  const targets = [...sim.alivePlayers(), ...sim.minions.values()];
  for (const e of sim.enemies.values()) {
    const def = ENEMIES[e.type];
    if (e.spawnT > 0) { e.spawnT -= dt; continue; }
    e.cd -= dt;
    const t = nearest(targets, e.x, e.z, def.aggro);
    if (!t) continue;
    const dx = t.x - e.x;
    const dz = t.z - e.z;
    const d = Math.hypot(dx, dz);

    if (e.windup > 0) {
      e.windup -= dt;
      if (e.windup <= 0) {
        if (def.ai === 'ranged') {
          spawnProjectile(sim, e, {
            aim: e.aim, speed: def.projSpeed, range: def.range + 6, type: def.proj, dmg: e.dmg,
            splash: def.proj === 'fire' ? 1.4 : 0,
          });
        } else {
          sim.emit('swing', { id: e.id, x: r2(e.x), z: r2(e.z), aim: r2(e.aim), range: def.range, arc: 2.2, foe: true });
          areaDamage(sim, e, e.x, e.z, def.range, e.dmg, { aim: e.aim, arc: 2.2, knock: 0.3 });
        }
      }
      continue;
    }
    e.aim = Math.atan2(dx, dz);
    const sees = !wallBetween(e.x, e.z, t.x, t.z, sim.map);
    if (def.ai === 'boss') {
      e.special -= dt;
      if (e.special <= 0 && d < 24 && sees) bossSpecial(sim, e, t);
    }
    const inRange = sees && d <= def.range + (def.ai === 'ranged' ? 0 : t.radius);
    if (inRange && e.cd <= 0) {
      e.cd = def.cd;
      e.windup = def.windup;
      e.atk += 1;
    } else if (def.ai === 'ranged' && sees && d < 5) {
      moveToward(sim, e, { x: e.x - dx, z: e.z - dz }, def.speed * 0.7, dt, true);
    } else if (!inRange || (def.ai !== 'ranged' && d > e.radius + t.radius + 0.2)) {
      moveToward(sim, e, t, def.speed, dt, clearPath(sim, e, t));
    }
  }
  separate(sim);
}

// Keeps enemies from stacking on each other or on players.
function separate(sim) {
  const list = [...sim.enemies.values()];
  const players = sim.alivePlayers();
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    for (let k = i + 1; k < list.length; k++) {
      const b = list[k];
      const dx = b.x - a.x;
      const dz = b.z - a.z;
      const min = a.radius + b.radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 0.01;
      const push = (min - d) / 2;
      a.x -= (dx / d) * push;
      a.z -= (dz / d) * push;
      b.x += (dx / d) * push;
      b.z += (dz / d) * push;
    }
    for (const p of players) {
      const dx = a.x - p.x;
      const dz = a.z - p.z;
      const min = a.radius + p.radius;
      const d = Math.hypot(dx, dz);
      if (d < min && d > 0.001 && p.dashT <= 0) {
        a.x += (dx / d) * (min - d);
        a.z += (dz / d) * (min - d);
      }
    }
    resolveCollisions(a, a.radius, sim.map);
  }
}

export function updateMinions(sim, dt) {
  for (const m of sim.minions.values()) {
    m.life -= dt;
    m.cd -= dt;
    const owner = sim.players.get(m.owner);
    if (m.life <= 0 || !owner) { sim.minions.delete(m.id); continue; }
    let t = nearest(sim.hostiles(m.team), m.x, m.z, 13);
    if (t && wallBetween(m.x, m.z, t.x, t.z, sim.map)) t = null;
    if (t) {
      const d = Math.hypot(t.x - m.x, t.z - m.z);
      m.aim = Math.atan2(t.x - m.x, t.z - m.z);
      if (d > m.radius + t.radius + 0.6) moveToward(sim, m, t, 5.5, dt, true);
      else if (m.cd <= 0) {
        m.cd = 1;
        m.atk += 1;
        damage(sim, t, m.dmg, { source: m });
      }
    } else {
      const d = Math.hypot(owner.x - m.x, owner.z - m.z);
      if (d > 16) { m.x = owner.x; m.z = owner.z; }
      else if (d > 3) {
        m.aim = Math.atan2(owner.x - m.x, owner.z - m.z);
        moveToward(sim, m, owner, 6.5, dt, true);
      }
    }
    resolveCollisions(m, m.radius, sim.map);
  }
}

export function updateHazards(sim, dt) {
  sim.hazards = sim.hazards.filter((h) => {
    h.t -= dt;
    if (h.t > 0) return true;
    sim.emit('boom', { x: r2(h.x), z: r2(h.z), r: h.r, c: h.source.kind === 'e' ? 0xff3a2a : 0xffa040 });
    areaDamage(sim, h.source, h.x, h.z, h.r, h.dmg, { knock: 0.8 });
    return false;
  });
}
