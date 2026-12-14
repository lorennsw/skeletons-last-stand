// Application controller: screens, matches and the render loop.
import '@fontsource/cinzel/latin-400.css';
import '@fontsource/cinzel/latin-700.css';
import '@fontsource/cinzel/latin-900.css';
import './styles.css';
import { buildMap } from '@sls/shared/maps.js';
import { Engine } from './game/engine.js';
import { GameView } from './game/GameView.js';
import { characterFor } from './game/models.js';
import { Network } from './net/network.js';
import { LocalSession, NetworkSession } from './net/sessions.js';
import { Hud } from './ui/hud.js';
import * as screens from './ui/screens.js';
import { h } from './ui/dom.js';
import { profile, roomSession, saveProfile, settings } from './storage.js';
import { setVolume, sfx } from './audio.js';
import { PLAYER_COLORS } from '@sls/shared/constants.js';

const canvas = document.getElementById('game');
const screenEl = document.getElementById('screen');
const hudEl = document.getElementById('hud');
const layer = document.getElementById('floating');
const toastEl = document.getElementById('toast');

let engine;
try {
  engine = new Engine(canvas, settings);
} catch (err) {
  screenEl.append(h('section', { class: 'screen panel' }, h('h2', {}, 'WebGL no disponible'),
    h('p', {}, 'Tu navegador no puede mostrar gráficos 3D. Activa la aceleración por hardware o usa otro navegador.')));
  throw err;
}

const app = {
  network: new Network(),
  choice: { mode: 'coop', mapId: 'cemetery' },
  joinCode: (new URLSearchParams(location.search).get('room') ?? '').toUpperCase().slice(0, 5),
  screen: 'menu',
  view: null,
  hud: null,
  over: null,
  busy: false,
  netError: '',

  // ---------- screens ----------
  overlay(node) {
    screenEl.replaceChildren(...(node ? [node] : []));
  },

  show(name, ...args) {
    if (name !== 'results' && this.view) this.endMatch();
    this.screen = name;
    document.body.dataset.screen = name;
    const render = name === 'settings' ? screens.settingsScreen : screens[name];
    this.overlay(render(this, ...args));
    if (!this.view) this.menuScene(name);
  },

  refresh() {
    if (this.view || this.screen === 'results') return;
    const scroll = screenEl.firstElementChild?.scrollTop ?? 0;
    // Keep focus and caret when a text field is being edited.
    const active = document.activeElement;
    const label = active?.tagName === 'INPUT' ? active.getAttribute('aria-label') : null;
    this.show(this.screen);
    screenEl.firstElementChild.scrollTop = scroll;
    if (label) screenEl.querySelector(`input[aria-label="${label}"]`)?.focus();
  },

  toast(text) {
    toastEl.textContent = text;
    toastEl.hidden = false;
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => { toastEl.hidden = true; }, 3500);
  },

  applySettings() {
    setVolume(settings.volume);
    engine.applySettings();
  },

  setClass(id) {
    profile.classId = id;
    saveProfile();
    if (this.screen === 'lobby') this.roomUpdate({ classId: id });
    else this.refresh();
  },

  // Runs a shop / upgrade action and redraws if it succeeded.
  act(action) {
    if (!action()) return;
    saveProfile(true);
    sfx('pickup');
    this.refresh();
  },

  // ---------- online ----------
  async withNetwork(task) {
    if (this.busy) return;
    this.busy = true;
    this.netError = '';
    this.refresh();
    try {
      await task();
    } catch (err) {
      this.netError = err.message;
    }
    this.busy = false;
    this.refresh();
  },

  player() {
    return { name: profile.name, classId: profile.classId, profile };
  },

  createRoom() {
    return this.withNetwork(async () => {
      await this.network.create_room({ ...this.player(), ...this.choice });
      this.show('lobby');
    });
  },

  joinRoom() {
    if (this.joinCode.length !== 5) {
      this.netError = 'El código tiene 5 caracteres.';
      return this.refresh();
    }
    return this.withNetwork(async () => {
      await this.network.join_room({ ...this.player(), code: this.joinCode });
      this.show('lobby');
    });
  },

  async roomRequest(event, data) {
    this.netError = '';
    try {
      await this.network.request(event, data);
    } catch (err) {
      this.netError = err.message;
      this.refresh();
    }
  },

  roomUpdate(change) {
    return this.roomRequest('room:update', { profile, ...change });
  },

  startRoom() {
    // Send the latest profile (it may have changed after the previous match).
    return this.roomRequest('room:update', { profile }).then(() => this.roomRequest('room:start'));
  },

  async leaveRoom() {
    await this.network.leave();
    this.netError = '';
    this.show('multiplayer');
  },

  // ---------- matches ----------
  startSolo() {
    this.startMatch(new LocalSession({ ...this.choice, classId: profile.classId, profile }));
  },

  startMatch(session) {
    this.endMatch();
    this.clearMenuScene();
    this.screen = 'game';
    document.body.dataset.screen = 'game';
    this.overlay(null);
    document.activeElement?.blur();
    const me = session.online && this.network.room?.players.find((p) => p.id === session.playerId);
    const classId = me?.classId ?? profile.classId;
    this.hud = new Hud(hudEl, { mode: session.info.mode, classId, onMenu: () => this.toggleMenu() });
    this.view = new GameView({
      engine, session, hud: this.hud, canvas, layer,
      onMenu: () => this.toggleMenu(),
      onOver: (result) => this.matchOver(result),
    });
  },

  matchOver(result) {
    this.over = result;
    this.view.setPaused(true);
    this.overlayOpen = false;
    this.screen = 'results';
    this.show('results', result, this.view.earned);
    sfx(result.victory ? 'level' : 'die');
  },

  endMatch() {
    this.view?.dispose();
    this.hud?.dispose();
    this.view = this.hud = this.over = null;
    this.overlayOpen = false;
  },

  toggleMenu() {
    if (!this.view || this.over) return;
    if (this.overlayOpen) this.resume();
    else this.pauseMenu();
  },

  pauseMenu() {
    this.overlayOpen = true;
    this.view.setPaused(true);
    this.overlay(screens.pause(this));
  },

  resume() {
    this.overlayOpen = false;
    this.view.setPaused(false);
    this.overlay(null);
    document.activeElement?.blur();
  },

  quitMatch() {
    if (this.view?.session.online) this.leaveRoom();
    else this.show('menu');
  },

  // ---------- menu backdrop ----------
  preview: [],
  menuMap: null,

  clearMenuScene() {
    this.preview.forEach((c) => c.root.removeFromParent());
    this.preview = [];
    this.menuMap = null;
  },

  menuScene() {
    if (!this.menuMap) {
      this.menuMap = buildMap('cemetery', 7, 'coop');
      engine.loadMap(this.menuMap);
      engine.yaw = 0;
    }
    if (this.preview[0]?.classId === profile.classId) return;
    this.preview.forEach((c) => c.root.removeFromParent());
    const hero = characterFor('p', profile.classId, PLAYER_COLORS[0]);
    hero.classId = profile.classId;
    const extras = [['e', 'skeleton', -2.8, -2.2], ['e', 'knight', 3.2, -3.4]].map(([kind, type, x, z]) => {
      const c = characterFor(kind, type, 0);
      c.root.position.set(x, 0, z);
      c.root.rotation.y = -x * 0.2;
      return c;
    });
    this.preview = [hero, ...extras];
    this.preview.forEach((c) => engine.scene.add(c.root));
  },
};

// ---------- network events ----------
const net = app.network;
net.on('lobby', () => {
  if (app.screen === 'lobby') app.refresh();
});
net.on('start', (info) => app.startMatch(new NetworkSession(net, info)));
net.on('rejoined', (game) => {
  app.toast('Reconectado a la sala');
  if (game) {
    if (app.view?.session.online && !app.over) app.view.resetPrediction();
    else app.startMatch(new NetworkSession(net, game));
  } else if (app.screen !== 'results') app.show('lobby');
});
net.on('lost', (message) => {
  app.netError = message;
  if (app.view && !app.view.session.online) return;
  app.show('multiplayer');
});
net.on('notice', (text) => (app.hud ? app.hud.feed(text) : app.toast(text)));
net.on('status', (status) => {
  if (status === 'offline' && net.room) app.toast('Conexión perdida. Reconectando…');
});

window.addEventListener('keydown', (e) => {
  if (e.code !== 'Escape' || app.view) return;
  if (app.screen !== 'menu' && app.screen !== 'lobby') app.show('menu');
});
document.addEventListener('click', (e) => { if (e.target.closest('button')) sfx('ui'); });

// ---------- loop ----------
let last = performance.now();
let time = 0;
function frame(now) {
  const dt = Math.min(0.1, (now - last) / 1000);
  last = now;
  time += dt;
  if (app.view) app.view.update(dt);
  else {
    const wide = window.innerWidth > 820;
    engine.follow(wide ? -2.4 : 0, 0, dt, true);
    engine.yaw = Math.sin(time * 0.15) * 0.18;
    engine.updateCamera(dt, 11.5, 0.36);
    app.preview.forEach((c, i) => {
      c.update(dt, 0);
      if (!i) c.root.rotation.y = Math.sin(time * 0.5) * 0.5;
    });
  }
  engine.render(dt);
  requestAnimationFrame(frame);
}

app.applySettings();
app.show(app.joinCode ? 'multiplayer' : 'menu');
if (roomSession.get()) {
  net.rejoin().then(() => {
    if (net.room && !app.view) app.show('lobby');
  }).catch(() => roomSession.clear());
}
requestAnimationFrame(frame);

// Read-only handle for debugging in the browser console.
if (import.meta.env.DEV) window.__sls = app;
