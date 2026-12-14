// HTTP + Socket.IO server factory (used by index.js and by the tests).
import http from 'node:http';
import express from 'express';
import cors from 'cors';
import { Server } from 'socket.io';
import { RoomManager } from './rooms.js';

const DEFAULT_ORIGINS = ['http://localhost:5173', 'http://127.0.0.1:5173', 'http://localhost:4173'];

export function parseOrigins(value) {
  const list = String(value ?? '')
    .split(',')
    .map((s) => s.trim().replace(/\/+$/, ''))
    .filter(Boolean);
  return list.length ? list : DEFAULT_ORIGINS;
}

export function createServer({ origins = DEFAULT_ORIGINS, graceMs } = {}) {
  const allowAll = origins.includes('*');
  // Requests without Origin (health checks, tools) are not browser cross-site requests.
  const allowed = (origin) => allowAll || !origin || origins.includes(origin);

  const app = express();
  app.disable('x-powered-by');
  app.use(cors({ origin: (origin, cb) => cb(null, allowed(origin)) }));

  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: (origin, cb) => cb(null, allowed(origin)) },
    allowRequest: (req, cb) => cb(null, allowed(req.headers.origin)),
    maxHttpBufferSize: 16 * 1024,
    pingInterval: 10_000,
    pingTimeout: 8_000,
  });
  const rooms = new RoomManager(io, { graceMs });

  app.get('/', (_req, res) => res.json({ name: 'Skeletons: Last Stand server', ok: true }));
  app.get('/health', (_req, res) => res.json({ ok: true, ...rooms.stats() }));

  io.on('connection', (socket) => {
    // Simple flood protection: inputs run at 30 Hz, so 90 messages/s is generous.
    let windowStart = Date.now();
    let count = 0;
    socket.use((_packet, next) => {
      const now = Date.now();
      if (now - windowStart > 1000) { windowStart = now; count = 0; }
      if (++count <= 90) next();
    });

    // Request/response events answer through the Socket.IO acknowledgement.
    const handle = (event, fn) => socket.on(event, (data, ack) => {
      const reply = typeof ack === 'function' ? ack : () => {};
      try {
        reply({ ok: true, ...fn(data && typeof data === 'object' ? data : {}) });
      } catch (err) {
        reply({ ok: false, error: err.message });
      }
    });

    handle('room:create', (d) => { rooms.leave(socket); return rooms.create(socket, d); });
    handle('room:join', (d) => { rooms.leave(socket); return rooms.join(socket, d); });
    handle('room:rejoin', (d) => rooms.rejoin(socket, d));
    handle('room:update', (d) => rooms.update(socket, d));
    handle('room:start', () => rooms.start(socket));
    handle('room:leave', () => rooms.leave(socket));
    socket.on('game:input', (data) => rooms.input(socket, data));
    socket.on('disconnect', () => rooms.disconnect(socket));
  });

  return {
    app, server, io, rooms,
    close: () => new Promise((resolve) => { rooms.close(); io.close(() => resolve()); }),
  };
}
