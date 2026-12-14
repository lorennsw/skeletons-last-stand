// Rules per game mode: start, update, onPlayerDeath, onEnemyDeath.
import { PVP } from '../constants.js';
import { BONE_IDS, ITEMS, rollItem } from '../items.js';
import { blockedPoint } from '../collision.js';
import { spawnEnemy } from './ai.js';

const WAVE_BREAK = 6;
const DUNGEON_RESPAWN = 8;

const partyScale = (sim) => 1 + 0.45 * (sim.players.size - 1);

function revive(sim, p, x, z, hpFraction = 1) {
  p.alive = true;
  p.hp = Math.round(p.maxHp * hpFraction);
  p.x = x;
  p.z = z;
  p.respawn = 0;
  p.dashT = 0;
  p.invuln = PVP.protection;
  sim.emit('summon', { x, z });
}

function freeSpot(sim, gen) {
  for (let i = 0; i < 40; i++) {
    const [x, z] = gen();
    if (!blockedPoint(x, z, 1, sim.map)) return [x, z];
  }
  return [sim.map.spawn.x, sim.map.spawn.z];
}

function grantItem(sim, bonus) {
  for (const p of sim.players.values()) {
    const id = rollItem(sim.rng, bonus);
    sim.give(p, { items: [id] });
    sim.emit('notice', { to: p.id, text: `Has obtenido: ${ITEMS[id].name}` });
  }
}

const allDown = (sim) => {
  const present = [...sim.players.values()].filter((p) => p.connected);
  return present.length > 0 && present.every((p) => !p.alive);
};

// ---------- Cooperative survival ----------
function waveList(sim, wave) {
  if (wave % 5 === 0) return ['king', ...Array(Math.min(8, wave / 5 + 2)).fill('skeleton')];
  const pool = ['skeleton', 'skeleton', 'zombie'];
  if (wave >= 2) pool.push('archer');
  if (wave >= 3) pool.push('mage', 'zombie');
  if (wave >= 4) pool.push('knight');
  const count = Math.min(45, Math.round((4 + wave * 2) * (1 + 0.35 * (sim.players.size - 1))));
  return Array.from({ length: count }, () => sim.rng.pick(pool));
}

function startWave(sim) {
  const s = sim.wave;
  s.n += 1;
  s.pending = waveList(sim, s.n);
  s.active = true;
  s.spawnT = 0;
  const boss = s.n % 5 === 0;
  sim.emit('banner', { text: boss ? '¡EL REY ESQUELETO!' : `OLEADA ${s.n}`, sub: boss ? `Oleada ${s.n}` : 'Sobrevive', boss });
}

function spawnAroundPlayers(sim, type) {
  const s = sim.wave;
  const players = sim.alivePlayers();
  const lim = sim.map.half - 2;
  const clamp = (v) => Math.max(-lim, Math.min(lim, v));
  const [x, z] = freeSpot(sim, () => {
    const c = players.length ? sim.rng.pick(players) : sim.map.spawn;
    const a = sim.rng() * Math.PI * 2;
    const d = sim.rng.range(13, 20);
    return [clamp(c.x + Math.sin(a) * d), clamp(c.z + Math.cos(a) * d)];
  });
  const boss = type === 'king' ? partyScale(sim) * Math.max(0.6, s.n / 10) : 1;
  spawnEnemy(sim, type, x, z, (1 + 0.13 * (s.n - 1)) * boss, 1 + 0.07 * (s.n - 1));
}

function clearWave(sim) {
  const s = sim.wave;
  s.active = false;
  s.timer = WAVE_BREAK;
  sim.hazards = [];
  const coins = 15 + s.n * 5;
  const xp = 25 + s.n * 10;
  sim.giveTeam({ coins, xp, bones: { [sim.rng.pick(BONE_IDS)]: 1 } });
  if (s.n % 3 === 0 || s.n % 5 === 0) grantItem(sim, s.n / 5);
  for (const p of sim.players.values()) {
    if (!p.alive) revive(sim, p, sim.map.spawn.x, sim.map.spawn.z, 0.6);
    else p.hp = Math.min(p.maxHp, p.hp + p.maxHp * 0.35);
  }
  sim.emit('banner', { text: `Oleada ${s.n} superada`, sub: `+${coins} monedas · +${xp} XP` });
}

const coop = {
  start(sim) { sim.wave = { n: 0, pending: [], active: false, timer: 3, spawnT: 0 }; },
  update(sim, dt) {
    const s = sim.wave;
    if (allDown(sim)) {
      sim.finish({ victory: false, title: 'Has caído', sub: `Sobreviviste hasta la oleada ${s.n}` });
      return;
    }
    if (s.active) {
      s.spawnT -= dt;
      if (s.pending.length && s.spawnT <= 0 && sim.enemies.size < 30) {
        s.spawnT = 0.7;
        for (const type of s.pending.splice(0, 3)) spawnAroundPlayers(sim, type);
      } else if (!s.pending.length && !sim.enemies.size) clearWave(sim);
    } else if ((s.timer -= dt) <= 0) startWave(sim);
    sim.info = { wave: s.n, left: sim.enemies.size + s.pending.length, next: s.active ? 0 : Math.ceil(s.timer) };
  },
  onPlayerDeath() {},
};

// ---------- PvP arena ----------
function pvpSpawn(sim, p) {
  const others = sim.alivePlayers().filter((o) => o !== p);
  let best = null;
  let bestScore = -1;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    const [x, z] = freeSpot(sim, () => [Math.sin(a) * 21 + sim.rng.range(-2, 2), Math.cos(a) * 21 + sim.rng.range(-2, 2)]);
    const score = Math.min(999, ...others.map((o) => Math.hypot(o.x - x, o.z - z))) + sim.rng() * 4;
    if (score > bestScore) { bestScore = score; best = [x, z]; }
  }
  return best;
}

function endPvp(sim) {
  const list = [...sim.players.values()].sort((a, b) => b.kills - a.kills || a.deaths - b.deaths);
  const [first, second] = list;
  const draw = !!second && first.kills === second.kills && first.deaths === second.deaths;
  const forfeit = list.length < 2;
  for (const p of list) sim.give(p, { coins: 25 + p.kills * 8 + (p === first && !draw ? 40 : 0), xp: 50 + p.kills * 20 });
  sim.finish({
    victory: true,
    winner: draw ? null : first?.id,
    title: draw ? 'Empate' : `${first?.name ?? 'Nadie'} gana la arena`,
    sub: forfeit ? 'Los rivales abandonaron la partida' : draw ? 'Nadie domina la arena' : `${first?.kills ?? 0} eliminaciones`,
  });
}

const pvp = {
  start(sim) {
    sim.clock = PVP.duration;
    for (const p of sim.players.values()) {
      const [x, z] = pvpSpawn(sim, p);
      p.x = x;
      p.z = z;
      p.invuln = PVP.protection + 1;
    }
    sim.emit('banner', { text: '¡A LA ARENA!', sub: `Primero en ${PVP.killLimit} eliminaciones` });
  },
  update(sim, dt) {
    sim.clock -= dt;
    for (const p of sim.players.values()) {
      if (!p.alive && (p.respawn -= dt) <= 0) {
        const [x, z] = pvpSpawn(sim, p);
        revive(sim, p, x, z);
      }
    }
    sim.info = { time: Math.max(0, Math.ceil(sim.clock)) };
    const lead = Math.max(0, ...[...sim.players.values()].map((p) => p.kills));
    if (sim.clock <= 0 || lead >= PVP.killLimit || sim.players.size < 2) endPvp(sim);
  },
  onPlayerDeath(sim, p) { p.respawn = PVP.respawn; },
};

// ---------- Dungeon run ----------
function populateRoom(sim, index) {
  const room = sim.map.rooms[index];
  sim.dungeon.visited.add(index);
  const spot = () => freeSpot(sim, () => [room.x + sim.rng.range(-8, 8), room.z + sim.rng.range(-8, 8)]);
  const hp = (1 + 0.14 * room.depth) * (1 + 0.3 * (sim.players.size - 1));
  const dmg = 1 + 0.07 * room.depth;
  if (index === sim.map.bossRoom) {
    spawnEnemy(sim, 'king', room.x, room.z, partyScale(sim), 1.1);
    for (let i = 0; i < 2; i++) spawnEnemy(sim, 'knight', ...spot(), hp * 0.7, dmg);
    sim.emit('banner', { text: '¡EL REY ESQUELETO!', sub: 'Acaba con su reinado', boss: true });
    return;
  }
  const pool = ['skeleton', 'skeleton', 'zombie', 'archer'];
  if (room.depth >= 2) pool.push('mage');
  if (room.depth >= 3) pool.push('knight');
  const count = Math.min(14, 2 + room.depth + sim.players.size);
  for (let i = 0; i < count; i++) spawnEnemy(sim, sim.rng.pick(pool), ...spot(), hp, dmg);
}

const dungeonMode = {
  start(sim) {
    sim.dungeon = { visited: new Set([sim.map.startRoom]), boss: false };
    sim.emit('banner', { text: 'LA MAZMORRA', sub: 'Encuentra y derrota al Rey Esqueleto' });
  },
  update(sim, dt) {
    sim.map.rooms.forEach((room, i) => {
      if (sim.dungeon.visited.has(i)) return;
      const edge = room.size / 2 - 2;
      if (sim.alivePlayers().some((p) => Math.abs(p.x - room.x) < edge && Math.abs(p.z - room.z) < edge)) populateRoom(sim, i);
    });
    for (const p of sim.players.values()) {
      if (p.alive || (p.respawn -= dt) > 0) continue;
      const mate = sim.alivePlayers()[0];
      if (mate) revive(sim, p, mate.x, mate.z, 0.5);
    }
    sim.info = {
      rooms: sim.dungeon.visited.size, total: sim.map.rooms.length, left: sim.enemies.size,
      seen: [...sim.dungeon.visited],
    };
    if (sim.dungeon.boss) {
      sim.giveTeam({ coins: 150, xp: 200 });
      grantItem(sim, 4);
      sim.finish({ victory: true, title: 'Victoria', sub: 'El Rey Esqueleto ha caído' });
    } else if (allDown(sim)) sim.finish({ victory: false, title: 'Has caído', sub: 'La mazmorra reclama tus huesos' });
  },
  onPlayerDeath(sim, p) { p.respawn = DUNGEON_RESPAWN; },
  onEnemyDeath(sim, e) { if (e.type === 'king') sim.dungeon.boss = true; },
};

export function openNearbyChest(sim, p) {
  for (const c of sim.map.chests) {
    if (sim.openedChests.has(c.id) || Math.hypot(c.x - p.x, c.z - p.z) > 2.4) continue;
    sim.openedChests.add(c.id);
    for (const q of sim.players.values()) {
      const reward = { coins: sim.rng.int(25, 60), bones: { [sim.rng.pick(BONE_IDS)]: 1 } };
      if (sim.rng() < 0.45) reward.items = [rollItem(sim.rng, 1)];
      if (sim.rng() < 0.5) reward.consumables = { [sim.rng.pick(['potion', 'potion', 'rage', 'bomb'])]: 1 };
      sim.give(q, reward);
      const extra = reward.items ? ` + ${ITEMS[reward.items[0]].name}` : '';
      sim.emit('notice', { to: q.id, text: `Cofre: ${reward.coins} monedas + hueso${extra}` });
    }
    sim.emit('chest', { x: c.x, z: c.z });
    return;
  }
}

export const MODE_RULES = { coop, pvp, dungeon: dungeonMode };
