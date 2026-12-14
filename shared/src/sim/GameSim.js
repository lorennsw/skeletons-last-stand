// Authoritative game simulation. Runs on the server for online rooms and in the
// browser for solo play. It never touches DOM, sockets or timers.
import { DT, PLAYER_RADIUS, PLAYER_COLORS } from '../constants.js';
import { CLASSES } from '../classes.js';
import { ENEMY_IDS } from '../enemies.js';
import { computeStats, sanitizeProfile, cleanName } from '../progression.js';
import { BONE_IDS, MAX_STACK } from '../items.js';
import { buildMap } from '../maps.js';
import { makeRng } from '../rng.js';
import { stepMovement } from '../movement.js';
import { createNav, updateNav } from '../nav.js';
import { playerAttack, playerSkill, useConsumable, updateProjectiles } from './combat.js';
import { updateEnemies, updateMinions, updateHazards } from './ai.js';
import { MODE_RULES, openNearbyChest } from './modes.js';

const r2 = (v) => Math.round(v * 100) / 100;
const MAX_QUEUE = 15;

export class GameSim {
  constructor({ mode = 'coop', mapId = 'cemetery', seed = 1 } = {}) {
    this.mode = MODE_RULES[mode] ? mode : 'coop';
    this.rules = MODE_RULES[this.mode];
    this.map = buildMap(mapId, seed, this.mode);
    this.rng = makeRng((seed ^ 0x5f3759df) >>> 0);
    this.nav = createNav(this.map);
    this.players = new Map();
    this.enemies = new Map();
    this.minions = new Map();
    this.projectiles = [];
    this.hazards = [];
    this.drops = [];
    this.openedChests = new Set();
    this.events = [];
    this.tickNo = 0;
    this.time = 0;
    this.nextId = 1;
    this.joined = 0;
    this.over = null;
    this.info = {};
    this.started = false;
  }

  id() { return this.nextId++; }
  emit(k, data = {}) { this.events.push({ k, ...data }); }
  drainEvents() { const e = this.events; this.events = []; return e; }

  addPlayer({ id, name, classId, profile }) {
    const prof = sanitizeProfile(profile);
    const cls = CLASSES[classId] ? classId : prof.classId;
    // PvP ignores equipment and upgrades so matches are fair.
    const stats = computeStats(cls, prof, this.mode !== 'pvp');
    const index = this.joined++;
    const p = {
      kind: 'p', id, name: cleanName(name) || `Jugador ${index + 1}`, classId: cls,
      color: PLAYER_COLORS[index % PLAYER_COLORS.length], stats,
      team: this.mode === 'pvp' ? index + 1 : 0,
      x: this.map.spawn.x + Math.cos(index * 1.7) * 2, z: this.map.spawn.z + Math.sin(index * 1.7) * 2,
      aim: 0, radius: PLAYER_RADIUS, hp: stats.hp, maxHp: stats.hp, armor: stats.armor,
      alive: true, connected: true, dashT: 0, dashCd: 0, ddx: 0, ddz: 1, cd1: 0, cd2: 0, potCd: 0,
      atk: 0, atkKind: 0, invuln: 1, rage: 0, respawn: 0, kills: 0, deaths: 0,
      consumables: this.mode === 'pvp' ? { potion: 1, rage: 0, bomb: 0 } : { ...prof.consumables },
      queue: [], credits: 0, seq: 0,
    };
    this.players.set(id, p);
    return p;
  }

  removePlayer(id) {
    this.players.delete(id);
    for (const [mid, m] of this.minions) if (m.owner === id) this.minions.delete(mid);
  }

  setConnected(id, connected) {
    const p = this.players.get(id);
    if (!p) return;
    p.connected = connected;
    p.queue = [];
    p.seq = 0;
    if (connected) p.invuln = 2;
  }

  queueInput(id, raw) {
    const p = this.players.get(id);
    if (!p || !raw || typeof raw !== 'object') return;
    const num = (v, lim) => (Number.isFinite(v) ? Math.max(-lim, Math.min(lim, v)) : 0);
    p.queue.push({
      seq: num(raw.seq, 1e12),
      mx: num(raw.mx, 1), mz: num(raw.mz, 1), aim: num(raw.aim, 10),
      ax: num(raw.ax, 100), az: num(raw.az, 100),
      attack: !!raw.attack, skill: !!raw.skill, dash: !!raw.dash, interact: !!raw.interact,
      use: typeof raw.use === 'string' ? raw.use : null,
    });
    if (p.queue.length > MAX_QUEUE) p.queue.shift();
  }

  // Everything that can be hit by `team` (enemies are team -1).
  hostiles(team) {
    const out = [];
    for (const p of this.players.values()) if (p.alive && p.connected && p.team !== team) out.push(p);
    for (const m of this.minions.values()) if (m.team !== team) out.push(m);
    if (team !== -1) for (const e of this.enemies.values()) out.push(e);
    return out;
  }

  alivePlayers() { return [...this.players.values()].filter((p) => p.alive && p.connected); }

  give(player, reward) {
    for (const [c, n] of Object.entries(reward.consumables ?? {})) {
      player.consumables[c] = Math.min(MAX_STACK, (player.consumables[c] ?? 0) + n);
    }
    this.emit('reward', { to: player.id, reward });
  }
  giveTeam(reward) { for (const p of this.players.values()) this.give(p, reward); }

  processPlayer(p) {
    p.cd1 = Math.max(0, p.cd1 - DT);
    p.cd2 = Math.max(0, p.cd2 - DT);
    p.potCd = Math.max(0, p.potCd - DT);
    p.invuln = Math.max(0, p.invuln - DT);
    p.rage = Math.max(0, p.rage - DT);
    // One input per tick on average: the credit budget stops speed hacks.
    p.credits = Math.min(8, p.credits + 1);
    const n = p.queue.length > 3 ? 2 : 1;
    for (let i = 0; i < n && p.queue.length && p.credits >= 1; i++) {
      const input = p.queue.shift();
      p.credits -= 1;
      p.seq = input.seq;
      if (!p.alive) continue;
      p.aim = input.aim;
      if (stepMovement(p, input, p.stats, this.map, DT)) this.emit('dash', { x: r2(p.x), z: r2(p.z), id: p.id });
      if (input.attack) playerAttack(this, p);
      if (input.skill) playerSkill(this, p);
      if (input.use) useConsumable(this, p, input.use, input);
      if (input.interact) openNearbyChest(this, p);
    }
  }

  tick() {
    if (this.over) return;
    if (!this.started) { this.started = true; this.rules.start(this); }
    this.tickNo += 1;
    this.time += DT;
    for (const p of this.players.values()) this.processPlayer(p);
    if (this.tickNo % 10 === 1 && this.enemies.size) updateNav(this.nav, this.map, this.alivePlayers());
    updateEnemies(this, DT);
    updateMinions(this, DT);
    updateProjectiles(this, DT);
    updateHazards(this, DT);
    this.updateDrops(DT);
    this.rules.update(this, DT);
  }

  updateDrops(dt) {
    this.drops = this.drops.filter((d) => {
      d.life -= dt;
      for (const p of this.players.values()) {
        if (!p.alive || !p.connected || Math.hypot(p.x - d.x, p.z - d.z) > 1.5) continue;
        if (d.type === 'potion') this.give(p, { consumables: { potion: 1 } });
        else this.giveTeam({ bones: { [d.type]: 1 } });
        this.emit('pickup', { x: r2(d.x), z: r2(d.z), type: d.type });
        return false;
      }
      return d.life > 0;
    });
  }

  dropLoot(x, z, chance = 0.2) {
    const roll = this.rng();
    if (roll < chance) this.drops.push({ id: this.id(), x, z, type: this.rng.pick(BONE_IDS), life: 30 });
    else if (roll < chance + 0.05) this.drops.push({ id: this.id(), x, z, type: 'potion', life: 30 });
  }

  finish(result) {
    if (this.over) return;
    const board = [...this.players.values()]
      .map((p) => ({ id: p.id, name: p.name, classId: p.classId, color: p.color, kills: p.kills, deaths: p.deaths }))
      .sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
    this.over = { ...result, mode: this.mode, board, time: Math.round(this.time) };
  }

  snapshot() {
    return {
      t: this.tickNo,
      p: [...this.players.values()].map((p) => ({
        id: p.id, n: p.name, c: p.classId, col: p.color, x: p.x, z: p.z, a: r2(p.aim),
        hp: Math.ceil(p.hp), mh: p.maxHp, al: p.alive, on: p.connected, atk: p.atk, ak: p.atkKind,
        seq: p.seq, dt: p.dashT, dc: p.dashCd, ddx: p.ddx, ddz: p.ddz,
        c1: r2(p.cd1), c2: r2(p.cd2), pc: r2(p.potCd), rage: r2(p.rage), inv: p.invuln > 0,
        rs: r2(p.respawn), k: p.kills, d: p.deaths, cons: { ...p.consumables }, sp: p.stats.speed, dcd: p.stats.dashCd,
      })),
      e: [...this.enemies.values()].map((e) => [e.id, ENEMY_IDS.indexOf(e.type), r2(e.x), r2(e.z), r2(e.aim), Math.ceil(e.hp), e.maxHp, e.atk]),
      m: [...this.minions.values()].map((m) => [m.id, r2(m.x), r2(m.z), r2(m.aim), Math.ceil(m.hp), m.maxHp, m.atk, m.owner]),
      j: this.projectiles.map((j) => [j.id, j.type, r2(j.x), r2(j.z), r2(Math.atan2(j.vx, j.vz)), r2(Math.hypot(j.vx, j.vz))]),
      d: this.drops.map((d) => [d.id, d.type, r2(d.x), r2(d.z)]),
      ch: [...this.openedChests],
      i: this.info,
    };
  }
}
