import test from 'node:test';
import assert from 'node:assert/strict';
import { GameSim } from '@sls/shared/sim/GameSim.js';
import { CLASS_IDS } from '@sls/shared/classes.js';
import { MAP_IDS, buildMap } from '@sls/shared/maps.js';
import { sanitizeProfile, computeStats } from '@sls/shared/progression.js';
import { TICK_RATE } from '@sls/shared/constants.js';

const idle = { mx: 0, mz: 0, aim: 0, ax: 0, az: 0 };

// Simple bot: walks to the nearest hostile and attacks it.
function bot(sim, p, seq) {
  let t = null;
  const dist = (f) => Math.hypot(f.x - p.x, f.z - p.z);
  for (const f of sim.hostiles(p.team)) if (!t || dist(f) < dist(t)) t = f;
  if (!t) return { ...idle, seq };
  const aim = Math.atan2(t.x - p.x, t.z - p.z);
  const far = dist(t) > 2;
  return { seq, mx: far ? Math.sin(aim) : 0, mz: far ? Math.cos(aim) : 0, aim, ax: t.x, az: t.z, attack: true, skill: true, use: 'potion' };
}

function run(sim, seconds) {
  const events = [];
  for (let i = 0; i < seconds * TICK_RATE && !sim.over; i++) {
    for (const p of sim.players.values()) sim.queueInput(p.id, bot(sim, p, i + 1));
    sim.tick();
    events.push(...sim.drainEvents());
  }
  return events;
}

test('maps are deterministic', () => {
  for (const id of MAP_IDS) {
    assert.deepEqual(buildMap(id, 42, 'coop'), buildMap(id, 42, 'coop'));
    assert.equal(buildMap(id, 7, 'dungeon').rooms.length, 9);
  }
});

test('coop: every class fights through waves and earns rewards', () => {
  for (const classId of CLASS_IDS) {
    const sim = new GameSim({ mode: 'coop', seed: 3 });
    sim.addPlayer({ id: 'a', classId });
    sim.addPlayer({ id: 'b', classId });
    const events = run(sim, 60);
    assert.ok(events.some((e) => e.k === 'dmg' && e.kind === 'e'), `${classId} deals damage`);
    assert.ok(events.some((e) => e.k === 'reward' && e.reward.xp), `${classId} earns xp`);
    assert.ok(sim.wave.n >= 1);
    JSON.stringify(sim.snapshot());
  }
});

test('pvp: kills are counted and the match ends', () => {
  const sim = new GameSim({ mode: 'pvp', seed: 5 });
  sim.addPlayer({ id: 'a', classId: 'warrior' });
  sim.addPlayer({ id: 'b', classId: 'assassin' });
  run(sim, 200);
  assert.ok(sim.over, 'match finished');
  assert.ok(sim.over.board[0].kills > 0);
});

test('pvp ignores profile progression', () => {
  const sim = new GameSim({ mode: 'pvp' });
  const p = sim.addPlayer({ id: 'a', classId: 'warrior', profile: { level: 30, upgrades: { arm: 10, rib: 10 } } });
  assert.deepEqual(p.stats, computeStats('warrior', null, false));
});

test('profiles from clients are clamped', () => {
  const p = sanitizeProfile({
    level: 9999, coins: -5, upgrades: { arm: 500 }, name: '<img src=x>',
    inventory: ['nope', '__proto__', 'eye_of_doom'], equipped: { weapon: 'eye_of_doom' },
  });
  assert.equal(p.level, 30);
  assert.equal(p.coins, 0);
  assert.equal(p.upgrades.arm, 10);
  assert.deepEqual(p.inventory, ['eye_of_doom']);
  assert.equal(p.equipped.weapon, null);
  assert.ok(!p.name.includes('<'));
});

test('input flooding does not speed up movement', () => {
  const sim = new GameSim({ mode: 'coop' });
  const p = sim.addPlayer({ id: 'a', classId: 'warrior' });
  const x0 = p.x;
  for (let i = 0; i < TICK_RATE; i++) {
    for (let k = 0; k < 10; k++) sim.queueInput('a', { ...idle, mx: 1, seq: i * 10 + k });
    sim.tick();
  }
  assert.ok(p.x - x0 <= p.stats.speed * 1.35, `moved ${p.x - x0}`);
});

test('dungeon: rooms spawn enemies, chests open, boss kill wins', () => {
  const sim = new GameSim({ mode: 'dungeon', mapId: 'crypt', seed: 11 });
  const p = sim.addPlayer({ id: 'a', classId: 'warrior' });
  sim.tick();
  const chest = sim.map.chests[0];
  p.x = chest.x;
  p.z = chest.z + 1;
  sim.queueInput('a', { ...idle, seq: 1, interact: true });
  sim.tick();
  assert.ok(sim.openedChests.has(chest.id));
  const boss = sim.map.rooms[sim.map.bossRoom];
  p.x = boss.x;
  p.z = boss.z + 8;
  sim.tick();
  const king = [...sim.enemies.values()].find((e) => e.type === 'king');
  assert.ok(king);
  king.hp = 1;
  p.x = king.x;
  p.z = king.z + 2;
  p.invuln = 99;
  sim.queueInput('a', { ...idle, seq: 2, aim: Math.PI, attack: true });
  sim.tick();
  assert.equal(sim.over?.victory, true);
});
