// A session feeds the game view with snapshots and events.
// Solo play runs the simulation in the browser; online play uses the server.
import { GameSim } from '@sls/shared/sim/GameSim.js';

export class LocalSession {
  constructor({ mode, mapId, classId, profile }) {
    this.online = false;
    this.info = { mode, mapId, seed: Math.floor(Math.random() * 2 ** 31) };
    this.playerId = 'local';
    this.sim = new GameSim(this.info);
    this.sim.addPlayer({ id: this.playerId, name: profile.name || 'Tú', classId, profile });
    this.listener = null;
    this.delay = 40;
  }

  listen(listener) { this.listener = listener; }

  // Advances exactly one tick per input, so pausing is simply not sending.
  send(input) {
    const { sim } = this;
    if (sim.over) return;
    sim.queueInput(this.playerId, input);
    sim.tick();
    const events = sim.drainEvents();
    if (events.length) this.listener?.events(events);
    this.listener?.snapshot(sim.snapshot());
    if (sim.over) this.listener?.over(sim.over);
  }

  dispose() { this.listener = null; }
}

export class NetworkSession {
  constructor(network, info) {
    this.online = true;
    this.network = network;
    this.info = info;
    this.playerId = network.playerId;
    this.delay = 110;
  }

  listen(listener) {
    this.network.on('snapshot', (s) => listener.snapshot(s));
    this.network.on('events', (e) => listener.events(e));
    this.network.on('over', (r) => listener.over(r));
  }

  send(input) { this.network.send(input); }

  dispose() {
    for (const e of ['snapshot', 'events', 'over']) this.network.on(e, null);
  }
}
