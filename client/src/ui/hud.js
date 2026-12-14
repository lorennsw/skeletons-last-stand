// In-match interface: health, XP, abilities, quick inventory, objectives and minimap.
import { CLASSES } from '@sls/shared/classes.js';
import { CONSUMABLES, CONSUMABLE_IDS } from '@sls/shared/items.js';
import { ENEMY_IDS } from '@sls/shared/enemies.js';
import { xpForLevel } from '@sls/shared/progression.js';
import { h, hex, button } from './dom.js';
import { profile } from '../storage.js';

const MAP_PX = 168;

export class Hud {
  constructor(root, { mode, classId, onMenu }) {
    const cls = CLASSES[classId];
    this.mode = mode;
    const bar = (className) => {
      const fill = h('i');
      const label = h('span');
      return { el: h('div', { class: `bar ${className}` }, fill, label), fill, label };
    };
    this.hp = bar('hp');
    this.xp = bar('xp');

    const ability = (icon, key, name) => {
      const shade = h('i');
      const time = h('b');
      return { el: h('div', { class: 'slot', title: name }, h('span', {}, icon), shade, time, h('kbd', {}, key)), shade, time };
    };
    this.skills = [
      { ...ability(cls.primary.icon, 'LMB', cls.primary.name), max: cls.primary.cd },
      { ...ability(cls.secondary.icon, 'RMB', cls.secondary.name), max: cls.secondary.cd },
      { ...ability('💨', 'Shift', 'Esquivar'), max: cls.dashCd },
    ];
    // Quick inventory: number keys or click.
    this.items = CONSUMABLE_IDS.map((id, i) => {
      const slot = ability(CONSUMABLES[id].icon, String(i + 1), `${CONSUMABLES[id].name}: ${CONSUMABLES[id].desc}`);
      slot.el.classList.add('item');
      slot.el.addEventListener('click', () => this.onUse?.(id));
      return { ...slot, id };
    });

    this.title = h('div', { class: 'objective-title' });
    this.detail = h('div', { class: 'objective-detail' });
    this.party = h('div', { class: 'party' });
    this.log = h('div', { class: 'feed' });
    this.bannerEl = h('div', { class: 'banner', hidden: true });
    this.prompt = h('div', { class: 'prompt', hidden: true }, 'Pulsa E para abrir el cofre');
    this.death = h('div', { class: 'death', hidden: true });
    this.flash = h('div', { class: 'hurt-flash' });
    this.bossFill = h('i');
    this.boss = h('div', { class: 'boss', hidden: true }, h('span', {}, 'REY ESQUELETO'), h('div', { class: 'bar hp' }, this.bossFill));
    this.map = h('canvas', { class: 'minimap', width: MAP_PX, height: MAP_PX });

    this.el = h('div', { class: 'hud' },
      this.flash,
      h('div', { class: 'objective panel' }, this.title, this.detail),
      this.boss, this.party,
      h('div', { class: 'top-right' }, button('☰', onMenu, { class: 'icon', title: 'Menú (Esc)' }), this.map),
      this.log, this.bannerEl, this.prompt, this.death,
      h('div', { class: 'bottom' },
        h('div', { class: 'slots' }, this.skills.map((s) => s.el), h('span', { class: 'gap' }), this.items.map((s) => s.el)),
        this.hp.el, this.xp.el));
    root.append(this.el);
    this.timers = new Set();
    this.slow = 0;
  }

  later(fn, ms) {
    const t = setTimeout(() => { this.timers.delete(t); fn(); }, ms);
    this.timers.add(t);
    return t;
  }

  banner(text, sub) {
    this.bannerEl.replaceChildren(h('strong', {}, text), h('span', {}, sub ?? ''));
    this.bannerEl.hidden = false;
    this.bannerEl.classList.remove('show');
    void this.bannerEl.offsetWidth; // restart the animation
    this.bannerEl.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = this.later(() => { this.bannerEl.hidden = true; }, 2600);
  }

  feed(text) {
    const line = h('div', {}, text);
    this.log.append(line);
    while (this.log.children.length > 5) this.log.firstChild.remove();
    this.later(() => line.remove(), 5000);
  }

  hurt() {
    this.flash.classList.remove('on');
    void this.flash.offsetWidth;
    this.flash.classList.add('on');
  }

  update(view, dt) {
    const { me, snap } = view;
    this.onUse = (id) => { view.input.taps.use = id; };
    const set = (el, text) => { if (el.textContent !== text) el.textContent = text; };
    this.hp.fill.style.width = `${(Math.max(0, me.hp) / me.mh) * 100}%`;
    set(this.hp.label, `${Math.max(0, me.hp)} / ${me.mh}`);
    const need = xpForLevel(profile.level);
    this.xp.fill.style.width = `${Math.min(100, (profile.xp / need) * 100)}%`;
    set(this.xp.label, `Nivel ${profile.level} · ${profile.xp}/${need} XP · ${profile.coins} 🪙`);

    const cds = [me.c1, me.c2, view.pred.dashCd];
    this.skills.forEach((s, i) => {
      s.shade.style.height = `${Math.min(1, cds[i] / s.max) * 100}%`;
      set(s.time, cds[i] > 1 ? String(Math.ceil(cds[i])) : '');
    });
    for (const s of this.items) {
      const count = me.cons[s.id] ?? 0;
      set(s.time, String(count));
      s.el.classList.toggle('empty', !count);
      s.shade.style.height = `${Math.min(1, me.pc / 1.2) * 100}%`;
    }

    this.prompt.hidden = !(me.al && view.nearChest());
    this.death.hidden = me.al;
    if (!me.al) {
      set(this.death, this.mode === 'coop' ? 'Has caído. Volverás al terminar la oleada.' : `Reapareces en ${Math.max(0, Math.ceil(me.rs))} s`);
    }

    if ((this.slow -= dt) > 0) return;
    this.slow = 0.12;
    const i = snap.i;
    if (this.mode === 'coop') {
      set(this.title, i.wave ? `Oleada ${i.wave}` : 'Preparaos');
      set(this.detail, i.next ? `Siguiente oleada en ${i.next} s` : `${i.left ?? 0} enemigos`);
    } else if (this.mode === 'pvp') {
      const t = i.time ?? 0;
      set(this.title, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`);
      set(this.detail, `Tus eliminaciones: ${me.k}`);
    } else {
      set(this.title, 'Mazmorra');
      set(this.detail, i.left ? `${i.left} enemigos` : `Salas exploradas ${i.rooms ?? 1}/${i.total ?? 9}`);
    }
    const king = snap.e.find((e) => ENEMY_IDS[e[1]] === 'king');
    this.boss.hidden = !king;
    if (king) this.bossFill.style.width = `${(king[5] / king[6]) * 100}%`;
    const alive = snap.p.filter((p) => p.al && p.on).length;
    const list = [...snap.p];
    if (this.mode === 'pvp') list.sort((a, b) => b.k - a.k || a.d - b.d);
    this.party.replaceChildren(
      h('div', { class: 'party-title' }, `Jugadores vivos: ${alive}/${snap.p.length}`),
      ...list.map((p) => h('div', { class: `member ${p.al && p.on ? '' : 'down'}` },
        h('span', { style: `color:${hex(p.col)}` }, p.n),
        h('small', {}, !p.on ? 'desconectado' : this.mode === 'pvp' ? `${p.k} / ${p.d}` : `${Math.max(0, p.hp)} PV`),
        h('i', { style: `width:${(Math.max(0, p.hp) / p.mh) * 100}%` }))));
    this.drawMap(view);
  }

  drawMap(view) {
    const g = this.map.getContext('2d');
    const { map, snap } = view;
    const scale = MAP_PX / (map.half * 2);
    const px = (v) => (v + map.half) * scale;
    const dot = (x, z, r, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.arc(px(x), px(z), r, 0, Math.PI * 2);
      g.fill();
    };
    g.clearRect(0, 0, MAP_PX, MAP_PX);
    g.save();
    // Rotate with the camera so "up" on the minimap matches the screen.
    g.translate(MAP_PX / 2, MAP_PX / 2);
    g.rotate(view.engine.yaw);
    g.translate(-MAP_PX / 2, -MAP_PX / 2);
    for (const o of map.obstacles) dot(o.x, o.z, Math.max(1, o.r * scale), '#55545c');
    g.fillStyle = '#8a808c';
    for (const w of map.walls) g.fillRect(px(w.x - w.hw), px(w.z - w.hd), w.hw * 2 * scale, w.hd * 2 * scale);
    for (const chest of view.chests.values()) if (!chest.open) dot(chest.data.x, chest.data.z, 3, '#ffcf4a');
    for (const d of snap.d) dot(d[2], d[3], 2, '#7fd4ff');
    for (const e of snap.e) dot(e[2], e[3], ENEMY_IDS[e[1]] === 'king' ? 6 : 2.5, '#e0453a');
    if (map.rooms) {
      const seen = new Set(snap.i.seen);
      g.fillStyle = 'rgba(5,4,6,.82)';
      map.rooms.forEach((r, i) => {
        if (!seen.has(i)) g.fillRect(px(r.x - r.size / 2) + 1, px(r.z - r.size / 2) + 1, r.size * scale - 2, r.size * scale - 2);
      });
    }
    for (const p of snap.p) if (p.al && p.on) dot(p.x, p.z, p.id === view.session.playerId ? 4 : 3, hex(p.col));
    g.restore();
  }

  dispose() {
    this.timers.forEach(clearTimeout);
    this.el.remove();
  }
}
