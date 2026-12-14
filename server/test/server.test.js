import test from 'node:test';
import assert from 'node:assert/strict';
import { io as connect } from 'socket.io-client';
import { createServer } from '../src/app.js';

const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const next = (socket, event, match = () => true) => new Promise((resolve, reject) => {
  const timer = setTimeout(() => reject(new Error(`timeout waiting for ${event}`)), 5000);
  const on = (data) => {
    if (!match(data)) return;
    clearTimeout(timer);
    socket.off(event, on);
    resolve(data);
  };
  socket.on(event, on);
});
const ask = (socket, event, data = {}) => socket.timeout(3000).emitWithAck(event, data);

async function setup(t, options) {
  const srv = createServer(options);
  await new Promise((r) => srv.server.listen(0, r));
  const url = `http://localhost:${srv.server.address().port}`;
  const sockets = [];
  t.after(async () => { sockets.forEach((s) => s.close()); await srv.close(); });
  const client = async () => {
    const s = connect(url, { transports: ['websocket'], reconnection: false, forceNew: true });
    sockets.push(s);
    await next(s, 'connect');
    return s;
  };
  return { srv, url, client };
}

test('lobby rules, match sync, authority and reconnection', async (t) => {
  const { client, srv } = await setup(t);
  const host = await client();
  const guest = await client();

  const a = await ask(host, 'room:create', { name: 'Ana', classId: 'warrior', mode: 'coop', mapId: 'forest' });
  assert.ok(a.ok);
  assert.match(a.code, /^[A-Z2-9]{5}$/);
  assert.equal((await ask(host, 'room:start')).ok, false, 'one player cannot start co-op');
  assert.equal((await ask(guest, 'room:join', { code: 'ZZZZZ' })).ok, false);

  const lobby = next(host, 'room:state', (s) => s.players.length === 2);
  const b = await ask(guest, 'room:join', { code: a.code.toLowerCase(), name: 'Bea', classId: 'archer' });
  assert.ok(b.ok);
  assert.deepEqual((await lobby).players.map((p) => p.name), ['Ana', 'Bea']);
  assert.equal((await ask(host, 'room:start')).ok, false, 'guest is not ready');
  assert.equal((await ask(guest, 'room:start')).ok, false, 'guest is not the host');
  await ask(guest, 'room:update', { ready: true });

  const started = next(guest, 'game:start');
  assert.ok((await ask(host, 'room:start')).ok);
  assert.equal((await started).mapId, 'forest');

  const first = await next(guest, 'game:snapshot');
  const x0 = first.p.find((p) => p.id === a.playerId).x;
  for (let i = 1; i <= 15; i++) {
    host.emit('game:input', { seq: i, mx: 1, mz: 0, aim: 0, attack: i === 1, x: 999, hp: 99999 });
    await wait(33);
  }
  const moved = await next(guest, 'game:snapshot', (s) => s.p.find((p) => p.id === a.playerId).seq === 15);
  const ana = moved.p.find((p) => p.id === a.playerId);
  assert.ok(ana.x > x0 + 1, 'the other client sees the movement');
  assert.ok(ana.x < x0 + 6, 'position is computed by the server');
  assert.equal(ana.atk, 1, 'attack animation counter is synced');
  assert.ok(ana.hp <= ana.mh);

  // Disconnect and reclaim the same slot.
  const offline = next(host, 'game:snapshot', (s) => s.p.find((p) => p.id === b.playerId)?.on === false);
  guest.close();
  await offline;
  const back = await client();
  assert.equal((await ask(back, 'room:rejoin', { code: a.code, token: 'wrong' })).ok, false);
  const re = await ask(back, 'room:rejoin', { code: a.code, token: b.token });
  assert.ok(re.ok);
  assert.equal(re.playerId, b.playerId);
  assert.equal(re.game.mode, 'coop');
  await next(back, 'game:snapshot', (s) => s.p.find((p) => p.id === b.playerId).on);

  // Leaving removes the player and hands over the host role.
  const state = next(back, 'room:state', (s) => s.players.length === 1);
  await ask(host, 'room:leave');
  assert.equal((await state).hostId, b.playerId);
  await ask(back, 'room:leave');
  assert.equal(srv.rooms.rooms.size, 0, 'empty rooms are destroyed');
});

test('slots expire after the grace period and pvp ends when alone', async (t) => {
  const { client, srv } = await setup(t, { graceMs: 150 });
  const host = await client();
  const guest = await client();
  const a = await ask(host, 'room:create', { mode: 'pvp' });
  await ask(guest, 'room:join', { code: a.code });
  await ask(guest, 'room:update', { ready: true });
  await ask(host, 'room:start');
  const over = next(host, 'game:over');
  guest.close();
  const result = await over;
  assert.equal(result.mode, 'pvp');
  host.close();
  await wait(500);
  assert.equal(srv.rooms.rooms.size, 0);
});

test('foreign origins are rejected', async (t) => {
  const { url } = await setup(t, { origins: ['https://good.example'] });
  const bad = await fetch(`${url}/socket.io/?EIO=4&transport=polling`, { headers: { Origin: 'https://evil.example' } });
  assert.equal(bad.status, 403);
  const good = await fetch(`${url}/socket.io/?EIO=4&transport=polling`, { headers: { Origin: 'https://good.example' } });
  assert.equal(good.status, 200);
  await good.text();
});
