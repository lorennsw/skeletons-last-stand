// Socket.IO connection, room requests and automatic slot recovery.
import { io } from 'socket.io-client';
import { roomSession, serverUrl } from '../storage.js';

const CONNECT_TIMEOUT = 75_000; // free Render services can take about a minute to wake up

export class Network {
  constructor() {
    this.socket = null;
    this.url = '';
    this.handlers = {};
    this.playerId = null;
    this.room = null; // last lobby state
  }

  on(event, fn) { this.handlers[event] = fn; }
  fire(event, data) { this.handlers[event]?.(data); }
  get connected() { return !!this.socket?.connected; }

  connect() {
    const url = serverUrl();
    if (!url) return Promise.reject(new Error('No hay servidor configurado. Añade su URL en Ajustes.'));
    if (this.socket && this.url !== url) this.destroy();
    if (this.connected) return Promise.resolve();
    if (!this.socket) this.create(url);
    return new Promise((resolve, reject) => {
      const socket = this.socket;
      const done = (err) => {
        clearTimeout(timer);
        socket.off('connect', ok);
        if (err) reject(err);
        else resolve();
      };
      const ok = () => done();
      const timer = setTimeout(() => {
        this.destroy();
        done(new Error('No se pudo conectar con el servidor.'));
      }, CONNECT_TIMEOUT);
      socket.on('connect', ok);
      socket.connect();
    });
  }

  create(url) {
    this.url = url;
    const socket = io(url, { autoConnect: false, reconnectionDelayMax: 4000 });
    this.socket = socket;
    socket.on('connect', () => {
      this.fire('status', 'online');
      if (this.room) this.rejoin().catch((err) => this.lost(err.message));
    });
    socket.on('disconnect', (reason) => {
      this.fire('status', 'offline');
      if (reason === 'io server disconnect') this.lost('La sesión se abrió en otro lugar.');
    });
    socket.on('connect_error', () => this.fire('status', 'offline'));
    socket.on('room:state', (state) => {
      this.room = state;
      this.fire('lobby', state);
    });
    socket.on('room:notice', (text) => this.fire('notice', text));
    socket.on('game:start', (info) => this.fire('start', info));
    socket.on('game:snapshot', (snap) => this.fire('snapshot', snap));
    socket.on('game:events', (events) => this.fire('events', events));
    socket.on('game:over', (result) => this.fire('over', result));
  }

  async request(event, data = {}) {
    let res;
    try {
      res = await this.socket.timeout(8000).emitWithAck(event, data);
    } catch {
      throw new Error('El servidor no responde.');
    }
    if (!res.ok) throw new Error(res.error);
    return res;
  }

  async enter(event, data) {
    await this.connect();
    const res = await this.request(event, data);
    this.playerId = res.playerId;
    roomSession.set({ code: res.code, token: res.token });
    // room:state may have arrived before the acknowledgement.
    if (this.room) this.fire('lobby', this.room);
  }
  create_room(data) { return this.enter('room:create', data); }
  join_room(data) { return this.enter('room:join', data); }

  async rejoin() {
    const saved = roomSession.get();
    if (!saved) return false;
    await this.connect();
    const res = await this.request('room:rejoin', saved);
    this.playerId = res.playerId;
    this.fire('rejoined', res.game);
    return true;
  }

  send(input) { if (this.connected) this.socket.volatile.emit('game:input', input); }

  lost(message) {
    this.room = null;
    roomSession.clear();
    this.fire('lost', message);
  }

  async leave() {
    this.room = null;
    roomSession.clear();
    if (this.connected) await this.request('room:leave').catch(() => {});
  }

  destroy() {
    this.socket?.removeAllListeners();
    this.socket?.disconnect();
    this.socket = null;
  }
}
