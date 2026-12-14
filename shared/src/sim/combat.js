// Melee, projectiles, abilities, consumables and damage resolution.
import { CLASSES } from '../classes.js';
import { ENEMIES } from '../enemies.js';
import { blockedPoint, resolveCollisions, wallBetween } from '../collision.js';

const r2 = (v) => Math.round(v * 100) / 100;
const angleDiff = (a, b) => Math.atan2(Math.sin(a - b), Math.cos(a - b));

// source: player, minion or enemy that dealt the damage (may be null).
export function damage(sim, target, amount, { source = null, crit = false, kx = 0, kz = 0 } = {}) {
  if (target.hp <= 0 || target.alive === false) return 0;
  if (target.kind === 'p' && (target.invuln > 0 || target.dashT > 0)) return 0;
  let v = amount * (0.9 + sim.rng() * 0.2) * (100 / (100 + (target.armor ?? 0) * 5));
  if (sim.mode === 'pvp') v *= 0.8;
  v = Math.max(1, Math.round(v));
  target.hp -= v;
  if ((kx || kz) && !(target.kind === 'e' && (target.type === 'king' || target.type === 'knight'))) {
    target.x += kx;
    target.z += kz;
    resolveCollisions(target, target.radius, sim.map);
  }
  sim.emit('dmg', { x: r2(target.x), z: r2(target.z), v, crit, kind: target.kind, id: target.id });
  if (source?.kind === 'p' && source.alive && source.stats.lifesteal) {
    source.hp = Math.min(source.maxHp, source.hp + v * source.stats.lifesteal);
  }
  if (target.hp <= 0) kill(sim, target, source);
  return v;
}

function kill(sim, target, source) {
  const killer = source?.kind === 'm' ? sim.players.get(source.owner) : source?.kind === 'p' ? source : null;
  sim.emit('die', { x: r2(target.x), z: r2(target.z), kind: target.kind, type: target.type ?? 'skeleton' });
  if (target.kind === 'm') { sim.minions.delete(target.id); return; }
  if (target.kind === 'p') {
    target.hp = 0;
    target.alive = false;
    target.deaths += 1;
    target.dashT = 0;
    if (killer && killer !== target) killer.kills += 1;
    sim.emit('feed', { text: killer ? `${killer.name} eliminó a ${target.name}` : `${target.name} ha caído` });
    sim.rules.onPlayerDeath(sim, target);
    return;
  }
  const def = ENEMIES[target.type];
  sim.enemies.delete(target.id);
  if (killer) killer.kills += 1;
  sim.giveTeam({ xp: def.xp, coins: def.coins });
  if (target.type === 'king') {
    sim.giveTeam({ bones: { skull: 2, rib: 2, leg: 2, arm: 2 } });
    sim.emit('boom', { x: r2(target.x), z: r2(target.z), r: 6, c: 0xffc04a });
  } else sim.dropLoot(target.x, target.z, target.type === 'knight' ? 0.7 : 0.18);
  sim.rules.onEnemyDeath?.(sim, target);
}

// Damage every hostile inside a circle (or a cone when arc is given).
export function areaDamage(sim, source, x, z, range, amount, { aim = 0, arc = null, knock = 0, critChance = 0 } = {}) {
  for (const t of sim.hostiles(source.team)) {
    const dx = t.x - x;
    const dz = t.z - z;
    const d = Math.hypot(dx, dz);
    if (d > range + t.radius) continue;
    if (arc !== null && d > t.radius + 0.4 && Math.abs(angleDiff(Math.atan2(dx, dz), aim)) > arc / 2) continue;
    if (wallBetween(x, z, t.x, t.z, sim.map)) continue;
    const crit = sim.rng() < critChance;
    const l = d || 1;
    damage(sim, t, amount * (crit ? 1.8 : 1), { source, crit, kx: (dx / l) * knock, kz: (dz / l) * knock });
  }
}

export function spawnProjectile(sim, owner, { aim, speed, range, dmg, type, splash = 0, crit = false }) {
  sim.projectiles.push({
    id: sim.id(), type, team: owner.team, owner,
    x: owner.x + Math.sin(aim) * owner.radius, z: owner.z + Math.cos(aim) * owner.radius,
    vx: Math.sin(aim) * speed, vz: Math.cos(aim) * speed,
    life: range / speed, dmg, splash, crit,
  });
}

const power = (p, cls) => (cls.scaling === 'magic' ? p.stats.magic : p.stats.phys) * (p.rage > 0 ? 1.4 : 1);

export function playerAttack(sim, p) {
  if (p.cd1 > 0) return;
  const cls = CLASSES[p.classId];
  const a = cls.primary;
  p.cd1 = a.cd;
  p.atk += 1;
  p.atkKind = 0;
  p.invuln = Math.min(p.invuln, 0.05); // attacking drops spawn protection
  if (a.kind === 'melee') {
    sim.emit('swing', { id: p.id, x: r2(p.x), z: r2(p.z), aim: r2(p.aim), range: a.range, arc: a.arc });
    areaDamage(sim, p, p.x, p.z, a.range, a.damage * power(p, cls), { aim: p.aim, arc: a.arc, knock: a.knock, critChance: p.stats.crit });
  } else {
    const crit = sim.rng() < p.stats.crit;
    spawnProjectile(sim, p, {
      aim: p.aim, speed: a.speed, range: a.range, type: a.proj, splash: a.splash ?? 0,
      dmg: a.damage * power(p, cls) * (crit ? 1.8 : 1), crit,
    });
    sim.emit('shoot', { x: r2(p.x), z: r2(p.z), type: a.proj });
  }
}

export function playerSkill(sim, p) {
  if (p.cd2 > 0) return;
  const cls = CLASSES[p.classId];
  const a = cls.secondary;
  p.cd2 = a.cd;
  p.atk += 1;
  p.atkKind = 1;
  p.invuln = Math.min(p.invuln, 0.05);
  const pow = power(p, cls);
  if (a.kind === 'spin') {
    sim.emit('spin', { x: r2(p.x), z: r2(p.z), r: a.range });
    areaDamage(sim, p, p.x, p.z, a.range, a.damage * pow, { knock: a.knock, critChance: p.stats.crit });
  } else if (a.kind === 'volley') {
    for (let i = 0; i < a.count; i++) {
      const aim = p.aim + (i / (a.count - 1) - 0.5) * a.spread;
      const crit = sim.rng() < p.stats.crit;
      spawnProjectile(sim, p, { aim, speed: a.speed, range: a.range, type: a.proj, dmg: a.damage * pow * (crit ? 1.8 : 1), crit });
    }
    sim.emit('shoot', { x: r2(p.x), z: r2(p.z), type: a.proj });
  } else if (a.kind === 'summon') {
    const own = [...sim.minions.values()].filter((m) => m.owner === p.id);
    for (let i = 0; i < a.count; i++) {
      if (own.length >= a.max) sim.minions.delete(own.shift().id);
      const ang = p.aim + (i ? -1 : 1) * 0.9;
      const hp = Math.round(45 * p.stats.magic);
      const m = {
        kind: 'm', id: sim.id(), owner: p.id, team: p.team, radius: 0.45, hp, maxHp: hp, armor: 0,
        x: p.x + Math.sin(ang) * 1.6, z: p.z + Math.cos(ang) * 1.6, aim: p.aim, cd: 0.5, atk: 0,
        dmg: a.damage * pow, life: a.life,
      };
      resolveCollisions(m, m.radius, sim.map);
      sim.minions.set(m.id, m);
      own.push(m);
      sim.emit('summon', { x: r2(m.x), z: r2(m.z) });
    }
  } else if (a.kind === 'shadow') {
    const x1 = p.x;
    const z1 = p.z;
    const hit = new Set();
    const steps = 10;
    for (let i = 0; i < steps; i++) {
      p.x += (Math.sin(p.aim) * a.distance) / steps;
      p.z += (Math.cos(p.aim) * a.distance) / steps;
      resolveCollisions(p, p.radius, sim.map);
      for (const t of sim.hostiles(p.team)) {
        if (hit.has(t) || Math.hypot(t.x - p.x, t.z - p.z) > a.width + t.radius) continue;
        hit.add(t);
        damage(sim, t, a.damage * pow * 1.8, { source: p, crit: true });
      }
    }
    p.invuln = 0.3;
    sim.emit('shadow', { x1: r2(x1), z1: r2(z1), x2: r2(p.x), z2: r2(p.z) });
  }
}

export function useConsumable(sim, p, type, input) {
  if (p.potCd > 0 || !(p.consumables[type] > 0)) return;
  if (type === 'potion') {
    if (p.hp >= p.maxHp) return;
    p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.45);
    sim.emit('heal', { x: r2(p.x), z: r2(p.z) });
  } else if (type === 'rage') {
    p.rage = 8;
    sim.emit('rage', { x: r2(p.x), z: r2(p.z) });
  } else if (type === 'bomb') {
    const dx = input.ax - p.x;
    const dz = input.az - p.z;
    const k = Math.min(1, 10 / (Math.hypot(dx, dz) || 1));
    const x = p.x + dx * k;
    const z = p.z + dz * k;
    sim.hazards.push({ x, z, r: 3.5, t: 0.6, dmg: 70, source: p });
    sim.emit('tele', { x: r2(x), z: r2(z), r: 3.5, t: 0.6, c: 0xffa040 });
  } else return;
  p.consumables[type] -= 1;
  p.potCd = 1.2;
}

export function updateProjectiles(sim, dt) {
  sim.projectiles = sim.projectiles.filter((j) => {
    j.life -= dt;
    const steps = 2; // substeps avoid tunnelling through targets
    for (let s = 0; s < steps; s++) {
      j.x += (j.vx * dt) / steps;
      j.z += (j.vz * dt) / steps;
      let hit = null;
      for (const t of sim.hostiles(j.team)) {
        if (Math.hypot(t.x - j.x, t.z - j.z) < t.radius + 0.25 && !(t.kind === 'p' && t.dashT > 0)) { hit = t; break; }
      }
      const wall = blockedPoint(j.x, j.z, 0.05, sim.map);
      if (!hit && !wall) continue;
      if (j.splash) {
        sim.emit('boom', { x: r2(j.x), z: r2(j.z), r: j.splash, c: j.type === 'fire' ? 0xff6a20 : 0x9b4dff });
        areaDamage(sim, j.owner, j.x, j.z, j.splash, j.dmg);
      } else if (hit) {
        const l = Math.hypot(j.vx, j.vz);
        damage(sim, hit, j.dmg, { source: j.owner, crit: j.crit, kx: (j.vx / l) * 0.25, kz: (j.vz / l) * 0.25 });
      }
      return false;
    }
    return j.life > 0;
  });
}
