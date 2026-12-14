// Room lifecycle: lobby, match loop, reconnection and leaving.
import { randomInt, randomUUID } from 'node:crypto';
import { GameSim } from '@sls/shared/sim/GameSim.js';
import { MODES, TICK_RATE, SNAPSHOT_EVERY } from '@sls/shared/constants.js';
import { MAP_IDS } from '@sls/shared/maps.js';
import { CLASS_IDS } from '@sls/shared/classes.js';
import { sanitizeProfile, cleanName } from '@sls/shared/progression.js';

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const RECONNECT_GRACE_MS = 30_000;

export class RoomManager {
  constructor(io, { maxRooms = 100, graceMs = RECONNECT_GRACE_MS } = {}) {
    this.io = io;
    this.maxRooms = maxRooms;
    this.graceMs = graceMs;
    this.rooms = new Map();
  }

  stats() {
    let players = 0;
    for (const r of this.rooms.values()) players += r.members.size;
    return { rooms: this.rooms.size, players };
  }

  newCode() {
    let code;
    do code = Array.from({ length: 5 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join('');
    while (this.rooms.has(code));
    return code;
  }

  create(socket, { name, classId, profile, mode, mapId } = {}) {
    if (this.rooms.size >= this.maxRooms) throw new Error('El servidor está lleno. Inténtalo más tarde.');
    const room = {
      code: this.newCode(),
      mode: Object.hasOwn(MODES, mode) ? mode : 'coop',
      mapId: MAP_IDS.includes(mapId) ? mapId : MAP_IDS[0],
      members: new Map(), // playerId -> member
      hostId: null,
      sim: null,
      timer: null,
      seed: 0,
    };
    this.rooms.set(room.code, room);
    return this.addMember(room, socket, { name, classId, profile });
  }

  join(socket, { code, name, classId, profile } = {}) {
    const room = this.rooms.get(String(code ?? '').trim().toUpperCase());
    if (!room) throw new Error('No existe ninguna sala con ese código.');
    if (room.sim) throw new Error('La partida ya ha empezado.');
    if (room.members.size >= MODES[room.mode].max) throw new Error('La sala está llena.');
    return this.addMember(room, socket, { name, classId, profile });
  }

  addMember(room, socket, { name, classId, profile }) {
    const prof = sanitizeProfile(profile);
    let n = 1;
    let clean = cleanName(name);
    if (!clean) {
      while ([...room.members.values()].some((m) => m.name === `Jugador ${n}`)) n++;
      clean = `Jugador ${n}`;
    }
    const member = {
      id: randomUUID().slice(0, 8),
      token: randomUUID(), // secret used to reclaim the slot after a disconnect
      socket,
      name: clean,
      classId: CLASS_IDS.includes(classId) ? classId : 'warrior',
      profile: prof,
      ready: false,
      connected: true,
      dropTimer: null,
    };
    room.members.set(member.id, member);
    room.hostId ??= member.id;
    this.attach(room, member, socket);
    this.broadcastLobby(room);
    return { code: room.code, playerId: member.id, token: member.token };
  }

  attach(room, member, socket) {
    member.socket = socket;
    member.connected = true;
    socket.data.code = room.code;
    socket.data.playerId = member.id;
    socket.join(room.code);
  }

  rejoin(socket, { code, token } = {}) {
    const room = this.rooms.get(String(code ?? ''));
    const member = room && [...room.members.values()].find((m) => m.token === token);
    if (!member) throw new Error('La sesión ha caducado.');
    if (member.socket && member.socket !== socket) {
      member.socket.data.code = null;
      member.socket.leave(room.code);
      member.socket.disconnect(true);
    }
    clearTimeout(member.dropTimer);
    this.attach(room, member, socket);
    room.sim?.setConnected(member.id, true);
    this.resume(room);
    this.broadcastLobby(room);
    return {
      code: room.code,
      playerId: member.id,
      token: member.token,
      game: room.sim ? this.gameStartPayload(room) : null,
    };
  }

  context(socket) {
    const room = this.rooms.get(socket.data.code);
    const member = room?.members.get(socket.data.playerId);
    return member && member.socket === socket ? { room, member } : null;
  }

  update(socket, data = {}) {
    const ctx = this.context(socket);
    if (!ctx) throw new Error('No estás en una sala.');
    const { room, member } = ctx;
    if (room.sim) return;
    if (CLASS_IDS.includes(data.classId)) member.classId = data.classId;
    if (data.profile) member.profile = sanitizeProfile(data.profile);
    if (typeof data.ready === 'boolean') member.ready = data.ready;
    if (member.id === room.hostId) {
      let changed = false;
      if (Object.hasOwn(MODES, data.mode) && data.mode !== room.mode) {
        if (room.members.size > MODES[data.mode].max) throw new Error('Hay demasiados jugadores para ese modo.');
        room.mode = data.mode;
        changed = true;
      }
      if (MAP_IDS.includes(data.mapId) && data.mapId !== room.mapId) {
        room.mapId = data.mapId;
        changed = true;
      }
      if (changed) for (const m of room.members.values()) m.ready = false;
    }
    this.broadcastLobby(room);
  }

  start(socket) {
    const ctx = this.context(socket);
    if (!ctx) throw new Error('No estás en una sala.');
    const { room, member } = ctx;
    if (member.id !== room.hostId) throw new Error('Solo el anfitrión puede empezar.');
    if (room.sim) return;
    const active = [...room.members.values()].filter((m) => m.connected);
    const { min } = MODES[room.mode];
    if (active.length < min) throw new Error(`Se necesitan al menos ${min} jugadores.`);
    if (active.length !== room.members.size) throw new Error('Hay jugadores reconectando. Espera un momento.');
    if (active.some((m) => m.id !== room.hostId && !m.ready)) throw new Error('No todos los jugadores están listos.');

    room.seed = randomInt(1, 2 ** 31);
    room.sim = new GameSim({ mode: room.mode, mapId: room.mapId, seed: room.seed });
    for (const m of active) room.sim.addPlayer(m);
    this.io.to(room.code).emit('game:start', this.gameStartPayload(room));
    this.broadcastLobby(room);
    this.resume(room);
  }

  gameStartPayload(room) {
    return { mode: room.sim.mode, mapId: room.sim.map.mapId, seed: room.seed };
  }

  resume(room) {
    if (!room.sim || room.timer) return;
    const step = 1000 / TICK_RATE;
    let last = performance.now();
    let acc = 0;
    // Fixed time step with accumulator so timer jitter does not change game speed.
    room.timer = setInterval(() => {
      const now = performance.now();
      acc = Math.min(acc + now - last, step * 5);
      last = now;
      while (acc >= step && room.sim) {
        acc -= step;
        this.step(room);
      }
    }, step / 2);
  }

  pause(room) {
    clearInterval(room.timer);
    room.timer = null;
  }

  step(room) {
    const { sim } = room;
    try {
      sim.tick();
      const events = sim.drainEvents();
      if (events.length) this.io.to(room.code).emit('game:events', events);
      if (sim.over || sim.tickNo % SNAPSHOT_EVERY === 0) {
        this.io.to(room.code).volatile.emit('game:snapshot', sim.snapshot());
      }
      if (sim.over) this.endGame(room, sim.over);
    } catch (err) {
      console.error(`Room ${room.code} crashed`, err);
      this.endGame(room, { victory: false, title: 'Error del servidor', sub: 'La partida se ha cancelado', board: [], mode: room.mode });
    }
  }

  endGame(room, result) {
    this.pause(room);
    room.sim = null;
    for (const m of room.members.values()) m.ready = false;
    this.io.to(room.code).emit('game:over', result);
    this.broadcastLobby(room);
  }

  input(socket, data) {
    const ctx = this.context(socket);
    ctx?.room.sim?.queueInput(ctx.member.id, data);
  }

  leave(socket) {
    const ctx = this.context(socket);
    if (!ctx) return;
    socket.leave(ctx.room.code);
    socket.data.code = null;
    this.remove(ctx.room, ctx.member);
  }

  disconnect(socket) {
    const ctx = this.context(socket);
    if (!ctx) return;
    const { room, member } = ctx;
    member.connected = false;
    member.ready = false;
    member.socket = null;
    room.sim?.setConnected(member.id, false);
    member.dropTimer = setTimeout(() => this.remove(room, member), this.graceMs);
    // Nobody left to play: freeze the match until somebody comes back.
    if (![...room.members.values()].some((m) => m.connected)) this.pause(room);
    this.broadcastLobby(room);
    this.io.to(room.code).emit('room:notice', `${member.name} se ha desconectado`);
  }

  remove(room, member) {
    clearTimeout(member.dropTimer);
    if (!room.members.delete(member.id)) return;
    room.sim?.removePlayer(member.id);
    if (!room.members.size) {
      this.pause(room);
      room.sim = null;
      this.rooms.delete(room.code);
      return;
    }
    if (room.hostId === member.id) {
      const next = [...room.members.values()].find((m) => m.connected) ?? room.members.values().next().value;
      room.hostId = next.id;
      next.ready = false;
    }
    this.io.to(room.code).emit('room:notice', `${member.name} ha abandonado la sala`);
    this.broadcastLobby(room);
  }

  broadcastLobby(room) {
    this.io.to(room.code).emit('room:state', {
      code: room.code,
      mode: room.mode,
      mapId: room.mapId,
      hostId: room.hostId,
      inGame: !!room.sim,
      players: [...room.members.values()].map((m) => ({
        id: m.id, name: m.name, classId: m.classId, ready: m.ready, connected: m.connected, level: m.profile.level,
      })),
    });
  }

  close() {
    for (const room of this.rooms.values()) {
      this.pause(room);
      for (const m of room.members.values()) clearTimeout(m.dropTimer);
    }
    this.rooms.clear();
  }
}
