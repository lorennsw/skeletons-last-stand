// Menu screens. Each function returns the DOM of one screen.
import { CLASSES, CLASS_IDS } from '@sls/shared/classes.js';
import { MAPS, MAP_IDS } from '@sls/shared/maps.js';
import { MODES } from '@sls/shared/constants.js';
import {
  BONES, BONE_IDS, ITEMS, ITEM_IDS, CONSUMABLES, CONSUMABLE_IDS, RARITY, MAX_UPGRADE, MAX_STACK, upgradeCost,
} from '@sls/shared/items.js';
import {
  buyConsumable, buyItem, cleanName, computeStats, toggleEquip, upgradeBone, xpForLevel,
} from '@sls/shared/progression.js';
import { h, button } from './dom.js';
import { profile, resetProfile, saveProfile, saveSettings, serverUrl, settings } from '../storage.js';
import { sfx } from '../audio.js';

const panel = (title, ...children) => h('section', { class: 'screen panel' }, h('h2', {}, title), ...children);
const backButton = (app) => button('← Volver', () => app.show('menu'), { class: 'ghost' });
const wallet = () => h('div', { class: 'wallet' },
  h('span', {}, `Nivel ${profile.level} (${profile.xp}/${xpForLevel(profile.level)} XP)`), h('span', {}, `🪙 ${profile.coins}`));

function segmented(options, value, onPick, disabled = false) {
  return h('div', { class: 'segmented' }, options.map(([id, label]) =>
    button(label, () => onPick(id), { class: id === value ? 'active' : '', disabled })));
}

const modeOptions = (ids) => ids.map((id) => [id, MODES[id].name]);
const mapOptions = () => MAP_IDS.map((id) => [id, MAPS[id].name]);

function classPicker(value, onPick) {
  return h('div', { class: 'class-row' }, CLASS_IDS.map((id) =>
    button([h('span', {}, CLASSES[id].primary.icon), CLASSES[id].name], () => onPick(id), { class: id === value ? 'active' : '' })));
}

export function menu(app) {
  return h('section', { class: 'screen main-menu' },
    h('h1', {}, 'SKELETONS', h('small', {}, 'LAST STAND')),
    h('nav', {},
      button('PLAY', () => app.show('play'), { class: 'primary' }),
      button('MULTIPLAYER', () => app.show('multiplayer')),
      button('CHARACTER', () => app.show('character')),
      button('INVENTORY', () => app.show('inventory')),
      button('SETTINGS', () => app.show('settings'))),
    wallet());
}

export function play(app) {
  const { choice } = app;
  if (choice.mode === 'pvp') choice.mode = 'coop';
  return panel('Jugar en solitario',
    h('label', {}, 'Modo'),
    segmented([['coop', 'Survival'], ['dungeon', 'Dungeon Run']], choice.mode, (m) => { choice.mode = m; app.refresh(); }),
    h('p', { class: 'hint' }, choice.mode === 'coop'
      ? 'Resiste oleadas cada vez más duras. Un jefe cada 5 oleadas.'
      : 'Explora las salas, abre cofres y derrota al Rey Esqueleto.'),
    h('label', {}, 'Mapa'),
    segmented(mapOptions(), choice.mapId, (m) => { choice.mapId = m; app.refresh(); }),
    h('label', {}, 'Clase'),
    classPicker(profile.classId, (id) => app.setClass(id)),
    h('div', { class: 'actions' }, backButton(app),
      button('Empezar', () => app.startSolo(), { class: 'primary' })),
    h('p', { class: 'hint' }, 'El PvP Arena necesita rivales reales: entra por Multiplayer.'));
}

export function multiplayer(app) {
  const { choice } = app;
  const name = h('input', {
    maxLength: 16, placeholder: 'Tu nombre', value: profile.name, 'aria-label': 'Nombre',
    oninput: (e) => { profile.name = cleanName(e.target.value); saveProfile(); },
  });
  const code = h('input', {
    maxLength: 5, placeholder: 'CÓDIGO', class: 'code-input', value: app.joinCode, 'aria-label': 'Código de sala',
    oninput: (e) => { app.joinCode = e.target.value.toUpperCase(); },
    onkeydown: (e) => { if (e.key === 'Enter') app.joinRoom(); },
  });
  return panel('Multiplayer',
    h('div', { class: `status ${app.netError ? 'error' : ''}` },
      app.busy ? 'Conectando… (un servidor gratuito puede tardar un minuto en despertar)'
        : app.netError || (serverUrl() ? `Servidor: ${serverUrl()}` : 'Sin servidor configurado (ver Ajustes)')),
    h('label', {}, 'Nombre'), name,
    h('label', {}, 'Crear sala'),
    segmented(modeOptions(Object.keys(MODES)), choice.mode, (m) => { choice.mode = m; app.refresh(); }),
    segmented(mapOptions(), choice.mapId, (m) => { choice.mapId = m; app.refresh(); }),
    button('Crear sala', () => app.createRoom(), { class: 'primary', disabled: app.busy }),
    h('label', {}, 'Unirse con código'),
    h('div', { class: 'row' }, code, button('Unirse', () => app.joinRoom(), { disabled: app.busy })),
    h('div', { class: 'actions' }, backButton(app)));
}

export function lobby(app) {
  const room = app.network.room;
  if (!room) return panel('Sala', h('p', {}, 'Conectando…'), h('div', { class: 'actions' }, button('Salir', () => app.leaveRoom())));
  const me = room.players.find((p) => p.id === app.network.playerId);
  const host = room.hostId === app.network.playerId;
  const { min, max } = MODES[room.mode];
  const waiting = room.players.filter((p) => p.id !== room.hostId && !p.ready).length;
  const offline = room.players.some((p) => !p.connected);
  const blocker = room.inGame ? 'La partida está en curso'
    : room.players.length < min ? `Faltan jugadores (mínimo ${min})`
      : offline ? 'Hay jugadores reconectando'
        : waiting ? `Esperando READY de ${waiting} jugador(es)` : '';
  const copy = async (e) => {
    const btn = e.currentTarget;
    try {
      await navigator.clipboard.writeText(room.code);
      btn.textContent = '¡Copiado!';
    } catch {
      btn.textContent = 'Copia el código a mano';
    }
  };
  return panel('Sala de espera',
    h('div', { class: 'room-code' }, h('strong', {}, room.code), button('Copiar código', copy, { class: 'ghost' })),
    h('ul', { class: 'players' }, room.players.map((p) => h('li', { class: p.connected ? '' : 'offline' },
      h('span', {}, `${p.id === room.hostId ? '👑 ' : ''}${p.name}${p.id === app.network.playerId ? ' (tú)' : ''}`),
      h('small', {}, `${CLASSES[p.classId].name} · Nv ${p.level}`),
      h('b', { class: p.ready ? 'ready' : '' }, !p.connected ? 'Desconectado' : p.id === room.hostId ? 'Anfitrión' : p.ready ? 'READY' : 'No listo')))),
    h('p', { class: 'hint' }, `${room.players.length}/${max} jugadores`),
    h('label', {}, 'Tu clase'),
    classPicker(me?.classId, (id) => app.setClass(id)),
    h('label', {}, host ? 'Modo y mapa' : 'Modo y mapa (elige el anfitrión)'),
    segmented(modeOptions(Object.keys(MODES)), room.mode, (mode) => app.roomUpdate({ mode }), !host),
    segmented(mapOptions(), room.mapId, (mapId) => app.roomUpdate({ mapId }), !host),
    room.mode === 'pvp' ? h('p', { class: 'hint' }, 'En PvP solo cuenta la clase: equipo y mejoras no se aplican.') : null,
    app.netError ? h('div', { class: 'status error' }, app.netError) : null,
    h('div', { class: 'actions' },
      button('Salir', () => app.leaveRoom(), { class: 'ghost' }),
      host
        ? button('START', () => app.startRoom(), { class: 'primary', disabled: !!blocker })
        : button(me?.ready ? 'Cancelar READY' : 'READY', () => app.roomUpdate({ ready: !me?.ready }), { class: 'primary' })),
    host && blocker ? h('p', { class: 'hint' }, blocker) : null);
}

export function character(app) {
  const id = profile.classId;
  const c = CLASSES[id];
  const s = computeStats(id, profile);
  const stat = (label, value) => h('div', {}, h('span', {}, label), h('b', {}, value));
  return panel('Personaje', wallet(),
    classPicker(id, (next) => app.setClass(next)),
    h('p', {}, c.desc),
    h('div', { class: 'stats' },
      stat('Vida', s.hp), stat('Defensa', s.armor), stat('Velocidad', s.speed.toFixed(1)),
      stat('Daño físico', `${Math.round(s.phys * 100)}%`), stat('Daño mágico', `${Math.round(s.magic * 100)}%`),
      stat('Crítico', `${Math.round(s.crit * 100)}%`), stat('Robo de vida', `${Math.round(s.lifesteal * 100)}%`)),
    h('div', { class: 'abilities' }, [['LMB', c.primary], ['RMB', c.secondary]].map(([key, a]) =>
      h('div', {}, h('kbd', {}, key), ` ${a.icon} ${a.name} · ${a.damage} de daño · ${a.cd}s`))),
    h('h3', {}, 'Bone System'),
    h('div', { class: 'list' }, BONE_IDS.map((b) => {
      const lv = profile.upgrades[b];
      const max = lv >= MAX_UPGRADE;
      return h('div', { class: 'row-item' },
        h('span', { class: 'big' }, BONES[b].icon),
        h('div', {}, h('b', {}, `${BONES[b].name} · ${lv}/${MAX_UPGRADE}`), h('small', {}, `${BONES[b].desc} por nivel · tienes ${profile.bones[b]}`)),
        button(max ? 'Máximo' : `Mejorar (${upgradeCost(lv)})`, () => app.act(() => upgradeBone(profile, b)),
          { disabled: max || profile.bones[b] < upgradeCost(lv) }));
    })),
    h('div', { class: 'actions' }, backButton(app)));
}

const describe = (stats) => Object.entries(stats).map(([k, v]) => ({
  phys: `+${Math.round(v * 100)}% daño físico`, magic: `+${Math.round(v * 100)}% daño mágico`,
  armor: `+${v} defensa`, hp: `+${v} vida`, speed: `+${Math.round(v * 100)}% velocidad`,
  crit: `+${Math.round(v * 100)}% crítico`, lifesteal: `+${Math.round(v * 100)}% robo de vida`,
}[k])).join(', ');

export function inventory(app) {
  const owned = profile.inventory;
  const itemRow = (id, action) => h('div', { class: 'row-item' },
    h('span', { class: 'big' }, { weapon: '⚔️', armor: '🛡️', relic: '💍' }[ITEMS[id].slot]),
    h('div', {}, h('b', { style: `color:${RARITY[ITEMS[id].rarity]}` }, ITEMS[id].name), h('small', {}, describe(ITEMS[id].stats))),
    action);
  const forSale = ITEM_IDS.filter((id) => !owned.includes(id));
  return panel('Inventario', wallet(),
    h('h3', {}, 'Equipo'),
    owned.length
      ? h('div', { class: 'list' }, owned.map((id) => {
        const on = profile.equipped[ITEMS[id].slot] === id;
        return itemRow(id, button(on ? 'Quitar' : 'Equipar', () => app.act(() => toggleEquip(profile, id)), { class: on ? 'active' : '' }));
      }))
      : h('p', { class: 'hint' }, 'Aún no tienes equipo. Cómpralo abajo o consíguelo en cofres y oleadas.'),
    h('h3', {}, 'Consumibles'),
    h('div', { class: 'list' }, CONSUMABLE_IDS.map((id) => h('div', { class: 'row-item' },
      h('span', { class: 'big' }, CONSUMABLES[id].icon),
      h('div', {}, h('b', {}, `${CONSUMABLES[id].name} ×${profile.consumables[id]}`), h('small', {}, CONSUMABLES[id].desc)),
      button(`${CONSUMABLES[id].price} 🪙`, () => app.act(() => buyConsumable(profile, id)),
        { disabled: profile.coins < CONSUMABLES[id].price || profile.consumables[id] >= MAX_STACK })))),
    h('h3', {}, 'Tienda'),
    h('div', { class: 'list' }, forSale.map((id) => itemRow(id,
      button(`${ITEMS[id].price} 🪙`, () => app.act(() => buyItem(profile, id)), { disabled: profile.coins < ITEMS[id].price })))),
    h('div', { class: 'actions' }, backButton(app)));
}

export function settingsScreen(app, inGame = false) {
  const changed = () => { saveSettings(); app.applySettings(); };
  const range = (label, key, min, max, step) => h('label', { class: 'setting' }, label,
    h('input', { type: 'range', min, max, step, value: settings[key], oninput: (e) => { settings[key] = Number(e.target.value); changed(); } }));
  const check = (label, key) => h('label', { class: 'setting' }, label,
    h('input', { type: 'checkbox', checked: settings[key], onchange: (e) => { settings[key] = e.target.checked; changed(); } }));
  return panel('Ajustes',
    range('Volumen', 'volume', 0, 1, 0.05),
    range('Zoom de cámara', 'zoom', 13, 32, 0.5),
    check('Rotación de cámara (teclas Q / R)', 'cameraRotation'),
    check('Sombras', 'shadows'),
    check('Números de daño', 'damageNumbers'),
    check('Temblor de pantalla', 'screenShake'),
    h('label', { class: 'setting' }, 'Calidad',
      h('select', { onchange: (e) => { settings.quality = e.target.value; changed(); } },
        h('option', { value: 'high', selected: settings.quality === 'high' }, 'Alta'),
        h('option', { value: 'low', selected: settings.quality === 'low' }, 'Baja'))),
    inGame ? null : h('label', { class: 'setting column' }, 'URL del servidor (vacío = la configurada al publicar)',
      h('input', { type: 'url', placeholder: serverUrl() || 'https://tu-servicio.onrender.com', value: settings.serverUrl, onchange: (e) => { settings.serverUrl = e.target.value.trim(); changed(); app.netError = ''; } })),
    inGame ? null : button('Borrar progreso', (e) => {
      // Two clicks to confirm.
      if (e.currentTarget.dataset.sure) {
        resetProfile();
        sfx('die');
        app.show('menu');
      } else {
        e.currentTarget.dataset.sure = '1';
        e.currentTarget.textContent = 'Pulsa otra vez para borrar todo';
      }
    }, { class: 'danger' }),
    h('p', { class: 'hint' }, 'WASD mover · Ratón apuntar · Click ataque · Click derecho habilidad · Shift esquivar · E interactuar · 1-3 objetos · Rueda zoom · Esc menú'),
    h('div', { class: 'actions' }, inGame ? button('← Volver', () => app.pauseMenu(), { class: 'ghost' }) : backButton(app)));
}

export function pause(app) {
  const online = app.view?.session.online;
  return panel(online ? 'Menú' : 'Pausa',
    online ? h('p', { class: 'hint' }, 'La partida online sigue en marcha.') : null,
    button('Continuar', () => app.resume(), { class: 'primary' }),
    button('Ajustes', () => app.overlay(settingsScreen(app, true))),
    button('Abandonar partida', () => app.quitMatch(), { class: 'danger' }));
}

export function results(app, result, earned) {
  const bones = Object.entries(earned.bones).filter(([, n]) => n > 0).map(([b, n]) => `${BONES[b].icon} ${n}`).join('  ');
  return panel(result.title,
    h('p', {}, result.sub),
    h('table', {},
      h('thead', {}, h('tr', {}, ['#', 'Jugador', 'Clase', 'Bajas', 'Muertes'].map((t) => h('th', {}, t)))),
      h('tbody', {}, result.board.map((p, i) => h('tr', {},
        [i + 1, p.name, CLASSES[p.classId].name, p.kills, p.deaths].map((t) => h('td', {}, t)))))),
    h('div', { class: 'wallet' }, h('span', {}, `+${earned.coins} 🪙`), h('span', {}, `+${earned.xp} XP`), h('span', {}, bones)),
    earned.items.length ? h('p', {}, `Objetos: ${earned.items.map((id) => ITEMS[id].name).join(', ')}`) : null,
    h('div', { class: 'actions' }, app.network.room
      ? [button('Salir de la sala', () => app.leaveRoom(), { class: 'ghost' }), button('Volver a la sala', () => app.show('lobby'), { class: 'primary' })]
      : [button('Menú principal', () => app.show('menu'), { class: 'ghost' }), button('Jugar otra vez', () => app.startSolo(), { class: 'primary' })]));
}
