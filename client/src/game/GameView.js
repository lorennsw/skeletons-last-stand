// One running match: prediction of the local player, interpolation of everything
// else, and turning simulation events into effects.
import * as THREE from 'three';
import { DT } from '@sls/shared/constants.js';
import { ENEMY_IDS, ENEMIES } from '@sls/shared/enemies.js';
import { buildMap } from '@sls/shared/maps.js';
import { stepMovement } from '@sls/shared/movement.js';
import { applyReward } from '@sls/shared/progression.js';
import { BONES, CONSUMABLES } from '@sls/shared/items.js';
import { characterFor, chestMesh, dropMesh, projectileMesh } from './models.js';
import { Effects } from './effects.js';
import { Input } from './input.js';
import { ZOOM_MIN, ZOOM_MAX } from './engine.js';
import { profile, saveProfile, saveSettings, settings } from '../storage.js';
import { sfx } from '../audio.js';

const barGeo = new THREE.PlaneGeometry(1, 0.13).translate(0.5, 0, 0);
const barMats = {
  bg: new THREE.MeshBasicMaterial({ color: 0x14090a, depthTest: false }),
  foe: new THREE.MeshBasicMaterial({ color: 0xd63a32, depthTest: false }),
  ally: new THREE.MeshBasicMaterial({ color: 0x58c46a, depthTest: false }),
};

function healthBar(width, mat) {
  const group = new THREE.Group();
  const bg = new THREE.Mesh(barGeo, barMats.bg);
  const fg = new THREE.Mesh(barGeo, mat);
  bg.position.x = fg.position.x = -width / 2;
  bg.scale.x = fg.scale.x = width;
  bg.renderOrder = 10;
  fg.renderOrder = 11;
  group.add(bg, fg);
  return { group, set: (f) => { fg.scale.x = width * Math.max(0.001, Math.min(1, f)); } };
}

function nameTag(text, color) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 48;
  const g = canvas.getContext('2d');
  g.font = 'bold 28px Cinzel, serif';
  g.textAlign = 'center';
  g.lineWidth = 6;
  g.strokeStyle = '#000';
  g.strokeText(text, 128, 34);
  g.fillStyle = `#${color.toString(16).padStart(6, '0')}`;
  g.fillText(text, 128, 34);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  const material = new THREE.SpriteMaterial({ map: texture, depthTest: false, fog: false });
  const sprite = new THREE.Sprite(material);
  sprite.scale.set(3.2, 0.6, 1);
  sprite.renderOrder = 12;
  return { sprite, dispose: () => { texture.dispose(); material.dispose(); } };
}

const lerpAngle = (a, b, t) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * t;

export class GameView {
  constructor({ engine, session, hud, canvas, layer, onOver, onMenu }) {
    this.engine = engine;
    this.session = session;
    this.hud = hud;
    this.onOver = onOver;
    const { mode, mapId, seed } = session.info;
    this.mode = mode;
    this.map = buildMap(mapId, seed, mode);
    engine.loadMap(this.map);
    this.root = new THREE.Group();
    engine.scene.add(this.root);
    this.effects = new Effects(engine.scene, layer, settings.quality);
    this.input = new Input(canvas, {
      onMenu,
      onZoom: (dir) => {
        settings.zoom = engine.zoom = Math.max(ZOOM_MIN, Math.min(ZOOM_MAX, engine.zoom + dir * 1.5));
        saveSettings();
      },
    });
    this.views = new Map(); // key -> entity view
    this.shots = new Map();
    this.drops = new Map();
    this.chests = new Map();
    for (const c of this.map.chests) {
      const mesh = chestMesh(false);
      mesh.position.set(c.x, 0, c.z);
      this.root.add(mesh);
      this.chests.set(c.id, { mesh, open: false, data: c });
    }
    this.pred = null;
    this.prev = { x: this.map.spawn.x, z: this.map.spawn.z };
    this.smooth = { x: 0, z: 0 };
    this.pending = [];
    this.me = null;
    this.snap = null;
    this.seq = Date.now() % 1e9;
    this.acc = 0;
    this.clock = 0;
    this.offset = null;
    this.paused = false;
    this.done = false;
    this.level = profile.level;
    this.earned = { coins: 0, xp: 0, bones: { skull: 0, rib: 0, leg: 0, arm: 0 }, items: [] };
    engine.follow(this.map.spawn.x, this.map.spawn.z, 0, true);
    session.listen({
      snapshot: (s) => this.applySnapshot(s),
      events: (e) => this.applyEvents(e),
      over: (r) => this.finish(r),
    });
  }

  setPaused(value) {
    this.paused = value;
    this.input.enabled = !value;
    this.input.release();
  }

  resetPrediction() {
    this.pending = [];
    this.pred = null;
  }

  // ---------- server state ----------
  createView(key, kind, type, data) {
    const tint = data.col ?? 0x8a5ad6;
    const character = characterFor(kind, type, tint);
    this.root.add(character.root);
    const view = { key, kind, type, character, buffer: [], atk: data.atk, hp: data.hp, x: data.x, z: data.z, a: data.a, dead: false, seen: true };
    const height = type === 'king' ? 5.9 : type === 'knight' ? 3.5 : kind === 'm' ? 2 : 2.6;
    view.bar = healthBar(type === 'king' ? 3.6 : type === 'knight' ? 1.8 : 1.2, kind === 'e' || (kind === 'p' && this.mode === 'pvp' && data.id !== this.session.playerId) ? barMats.foe : barMats.ally);
    view.bar.group.position.y = height;
    character.root.add(view.bar.group);
    if (kind === 'p') {
      view.tag = nameTag(data.n, tint);
      view.tag.sprite.position.y = height + 0.45;
      const ringMat = new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity: 0.8, depthWrite: false });
      const ringGeo = new THREE.RingGeometry(0.72, 0.9, 28).rotateX(-Math.PI / 2);
      const ring = new THREE.Mesh(ringGeo, ringMat);
      ring.position.y = 0.05;
      character.root.add(view.tag.sprite, ring);
      view.ring = ring;
    }
    character.root.position.set(data.x, 0, data.z);
    this.views.set(key, view);
    return view;
  }

  removeView(view) {
    view.character.root.removeFromParent();
    view.tag?.dispose();
    if (view.ring) {
      view.ring.geometry.dispose();
      view.ring.material.dispose();
    }
    this.views.delete(view.key);
  }

  entity(key, kind, type, data, time) {
    const view = this.views.get(key) ?? this.createView(key, kind, type, data);
    view.seen = true;
    view.buffer.push({ time, x: data.x, z: data.z, a: data.a });
    if (view.buffer.length > 12) view.buffer.shift();
    if (data.atk !== view.atk) {
      view.atk = data.atk;
      view.character.attack(data.ak ?? 0);
    }
    view.hp = data.hp;
    view.bar.set(data.hp / data.mh);
    view.bar.group.visible = kind === 'p' ? data.al : data.hp < data.mh;
    return view;
  }

  applySnapshot(snap) {
    const time = snap.t * DT * 1000;
    const target = time - performance.now();
    if (this.offset === null || Math.abs(target - this.offset) > 250) this.offset = target;
    else this.offset += (target - this.offset) * 0.08;
    this.snap = snap;

    for (const v of this.views.values()) v.seen = false;
    for (const p of snap.p) {
      const view = this.entity(`p${p.id}`, 'p', p.c, p, time);
      view.dead = !p.al;
      view.character.root.visible = p.on;
      if (p.id === this.session.playerId) this.reconcile(p);
    }
    for (const [id, type, x, z, a, hp, mh, atk] of snap.e) this.entity(`e${id}`, 'e', ENEMY_IDS[type], { x, z, a, hp, mh, atk }, time);
    for (const [id, x, z, a, hp, mh, atk] of snap.m) this.entity(`m${id}`, 'm', 'minion', { x, z, a, hp, mh, atk }, time);
    for (const v of [...this.views.values()]) if (!v.seen) this.removeView(v);

    this.syncMeshes(this.shots, snap.j, (j) => projectileMesh(j[1]), (mesh, [, , x, z, a, speed]) => {
      mesh.position.set(x, 1.1, z);
      mesh.rotation.y = a;
      mesh.userData.vx = Math.sin(a) * speed;
      mesh.userData.vz = Math.cos(a) * speed;
    });
    this.syncMeshes(this.drops, snap.d, (d) => dropMesh(d[1]), (mesh, [, , x, z]) => mesh.position.set(x, 0.6, z));
    for (const id of snap.ch) {
      const chest = this.chests.get(id);
      if (!chest || chest.open) continue;
      chest.open = true;
      chest.mesh.removeFromParent();
      chest.mesh = chestMesh(true);
      chest.mesh.position.set(chest.data.x, 0, chest.data.z);
      this.root.add(chest.mesh);
    }
  }

  syncMeshes(store, list, create, place) {
    const alive = new Set();
    for (const item of list) {
      const id = item[0];
      alive.add(id);
      let mesh = store.get(id);
      if (!mesh) {
        mesh = create(item);
        this.root.add(mesh);
        store.set(id, mesh);
      }
      place(mesh, item);
    }
    for (const [id, mesh] of store) {
      if (alive.has(id)) continue;
      mesh.removeFromParent();
      store.delete(id);
    }
  }

  // Server state is the truth; replay the inputs it has not processed yet.
  reconcile(p) {
    this.me = p;
    if (this.mode !== 'pvp') {
      profile.consumables = { ...p.cons };
      saveProfile();
    }
    const state = { x: p.x, z: p.z, dashT: p.dt, dashCd: p.dc, ddx: p.ddx, ddz: p.ddz };
    this.pending = this.pending.filter((i) => i.seq > p.seq).slice(-45);
    if (p.al) for (const input of this.pending) stepMovement(state, input, { speed: p.sp, dashCd: p.dcd }, this.map, DT);
    if (!this.session.online) {
      // Solo: prev already holds the previous tick; only snap after teleports.
      if (!this.pred || Math.hypot(this.pred.x - state.x, this.pred.z - state.z) > 3) this.prev = { x: state.x, z: state.z };
    } else if (this.pred) {
      const dx = this.pred.x - state.x;
      const dz = this.pred.z - state.z;
      if (Math.hypot(dx, dz) < 3) {
        this.smooth.x += dx;
        this.smooth.z += dz;
        this.prev.x -= dx;
        this.prev.z -= dz;
      } else {
        this.smooth.x = this.smooth.z = 0;
        this.prev = { x: state.x, z: state.z };
      }
    } else this.prev = { x: state.x, z: state.z };
    this.pred = state;
  }

  fixedStep() {
    const me = this.me;
    const input = this.paused
      ? { mx: 0, mz: 0, aim: me.a, ax: 0, az: 0 }
      : this.input.sample(this.engine.camera, this.engine.yaw, this.pred);
    input.seq = ++this.seq;
    this.prev = { x: this.pred.x, z: this.pred.z };
    if (me.al) {
      this.aim = input.aim;
      if (this.session.online) {
        this.pending.push(input);
        stepMovement(this.pred, input, { speed: me.sp, dashCd: me.dcd }, this.map, DT);
      }
    }
    this.session.send(input);
  }

  // ---------- events ----------
  applyEvents(events) {
    const fx = this.effects;
    const myId = this.session.playerId;
    for (const e of events) {
      switch (e.k) {
        case 'dmg': {
          const view = this.views.get(`${e.kind}${e.id}`);
          view?.character.flash();
          const mine = e.kind === 'p' && e.id === myId;
          if (settings.damageNumbers) fx.text(e.x, 2.4, e.z, e.v, mine ? 'hurt' : e.crit ? 'crit' : '');
          fx.burst(e.x, 1.2, e.z, e.kind === 'p' ? 0xc0392b : 0xe8dfc4, e.crit ? 10 : 5, 4);
          if (mine) { this.engine.shake = Math.min(1, this.engine.shake + 0.45); this.hud.hurt(); sfx('hurt'); }
          else sfx('hit');
          break;
        }
        case 'swing':
          fx.arc(e.x, e.z, e.aim, e.range, e.arc, e.foe ? 0xff6655 : 0xfff2c0);
          if (!e.foe) sfx('swing');
          break;
        case 'spin': fx.ring(e.x, e.z, e.r, 0xfff2c0); fx.burst(e.x, 1, e.z, 0xffe29a, 24, 8); sfx('boom'); break;
        case 'boom': fx.ring(e.x, e.z, e.r, e.c); fx.burst(e.x, 0.8, e.z, e.c, 8 + e.r * 6, 3 + e.r); sfx('boom'); break;
        case 'tele': fx.telegraph(e.x, e.z, e.r, e.t, e.c); break;
        case 'die':
          fx.burst(e.x, 1, e.z, e.type === 'zombie' ? 0x8aa66a : 0xe8dfc4, e.type === 'king' ? 90 : 18, 6, 18, 1.5);
          sfx('die');
          break;
        case 'shadow':
          for (let i = 0; i <= 8; i++) fx.burst(e.x1 + ((e.x2 - e.x1) * i) / 8, 1, e.z1 + ((e.z2 - e.z1) * i) / 8, 0x7b4dd6, 5, 2, 2);
          sfx('dash');
          break;
        case 'dash': fx.burst(e.x, 0.4, e.z, 0x9a9aa8, 8, 3, 6); if (e.id === myId) sfx('dash'); break;
        case 'summon': fx.burst(e.x, 0.3, e.z, 0x9b4dff, 12, 2.5, -3); break;
        case 'heal': fx.burst(e.x, 1, e.z, 0x6dff8a, 18, 2.5, -4); sfx('pickup'); break;
        case 'rage': fx.burst(e.x, 1, e.z, 0xff5a2a, 22, 3, -4); sfx('level'); break;
        case 'shoot': sfx('shoot'); break;
        case 'pickup': {
          fx.burst(e.x, 0.6, e.z, 0xffd45a, 10, 3);
          sfx('pickup');
          const name = e.type === 'potion' ? CONSUMABLES.potion.name : BONES[e.type].name;
          fx.text(e.x, 1.6, e.z, `+ ${name}`, 'loot');
          break;
        }
        case 'chest': fx.burst(e.x, 1, e.z, 0xffd45a, 30, 4); sfx('level'); break;
        case 'banner': this.hud.banner(e.text, e.sub); sfx(e.boss ? 'horn' : 'level'); break;
        case 'feed': this.hud.feed(e.text); break;
        case 'notice': if (e.to === myId) this.hud.feed(e.text); break;
        case 'reward':
          if (e.to !== myId) break;
          applyReward(profile, e.reward);
          this.earned.coins += e.reward.coins ?? 0;
          this.earned.xp += e.reward.xp ?? 0;
          this.earned.items.push(...(e.reward.items ?? []));
          for (const [b, n] of Object.entries(e.reward.bones ?? {})) this.earned.bones[b] += n;
          saveProfile();
          if (profile.level > this.level) {
            this.level = profile.level;
            this.hud.banner(`¡Nivel ${profile.level}!`, 'Más vida y daño en la próxima partida');
            sfx('level');
          }
          break;
        default:
      }
    }
  }

  finish(result) {
    if (this.done) return;
    this.done = true;
    saveProfile(true);
    this.onOver(result);
  }

  // ---------- frame ----------
  update(dt) {
    const solo = !this.session.online;
    // The first solo tick creates the player; afterwards steps follow real time.
    if (!this.me) {
      if (solo) this.session.send({ seq: 0, mx: 0, mz: 0, aim: 0, ax: 0, az: 0 });
    } else if (!this.done && !(solo && this.paused)) {
      this.acc = Math.min(this.acc + dt, DT * 5);
      while (this.acc >= DT && !this.done) {
        this.acc -= DT;
        this.fixedStep();
      }
    }
    const frozen = solo && this.paused;
    const step = frozen ? 0 : dt;
    this.animate(step);
    this.effects.update(step, this.engine.camera);
    this.engine.updateCamera(dt);
    if (this.input.down('KeyQ') && settings.cameraRotation) this.engine.yaw -= dt * 2;
    if (this.input.down('KeyR') && settings.cameraRotation) this.engine.yaw += dt * 2;
    if (this.me && this.snap) this.hud.update(this, dt);
  }

  animate(dt) {
    const alpha = Math.min(1, this.acc / DT);
    const renderTime = this.offset === null ? 0 : performance.now() + this.offset - this.session.delay;
    const decay = Math.exp(-dt * 14);
    this.smooth.x *= decay;
    this.smooth.z *= decay;
    for (const view of this.views.values()) {
      const root = view.character.root;
      let x;
      let z;
      let angle;
      const mine = view.key === `p${this.session.playerId}`;
      if (mine && this.pred) {
        x = this.prev.x + (this.pred.x - this.prev.x) * alpha + this.smooth.x;
        z = this.prev.z + (this.pred.z - this.prev.z) * alpha + this.smooth.z;
        angle = this.aim ?? this.me.a;
        this.engine.follow(x, z, dt);
      } else {
        const buf = view.buffer;
        let i = buf.length - 1;
        while (i > 0 && buf[i - 1].time > renderTime) i--;
        const b = buf[i];
        const a = buf[i - 1] ?? b;
        const t = b.time === a.time ? 1 : Math.max(0, Math.min(1, (renderTime - a.time) / (b.time - a.time)));
        x = a.x + (b.x - a.x) * t;
        z = a.z + (b.z - a.z) * t;
        angle = lerpAngle(a.a, b.a, t);
      }
      const speed = dt > 0 ? Math.hypot(x - root.position.x, z - root.position.z) / dt : 0;
      root.position.set(x, 0, z);
      view.character.model.rotation.y = 0;
      view.character.update(dt, speed, view.dead);
      view.character.model.rotation.y += angle;
      // Health bars keep facing the camera.
      view.bar.group.quaternion.copy(this.engine.camera.quaternion);
    }
    for (const mesh of this.shots.values()) {
      mesh.position.x += mesh.userData.vx * dt;
      mesh.position.z += mesh.userData.vz * dt;
    }
    const t = performance.now() / 300;
    for (const mesh of this.drops.values()) {
      mesh.position.y = 0.6 + Math.sin(t + mesh.position.x) * 0.15;
      mesh.rotation.y += dt * 2.5;
    }
  }

  nearChest() {
    if (!this.pred) return false;
    return [...this.chests.values()].some((c) => !c.open && Math.hypot(c.data.x - this.pred.x, c.data.z - this.pred.z) < 2.4);
  }

  enemyName(type) { return ENEMIES[type].name; }

  dispose() {
    this.session.dispose();
    this.input.dispose();
    this.effects.dispose();
    for (const view of [...this.views.values()]) this.removeView(view);
    this.root.removeFromParent();
  }
}
