// Profile and settings persisted in the browser.
import { defaultProfile, sanitizeProfile } from '@sls/shared/progression.js';

const DEFAULT_SETTINGS = {
  volume: 0.5, zoom: 21, cameraRotation: false, shadows: true, quality: 'high',
  damageNumbers: true, screenShake: true, serverUrl: '',
};

function read(store, key) {
  try { return JSON.parse(store.getItem(key)); } catch { return null; }
}
function write(store, key, value) {
  try { store.setItem(key, JSON.stringify(value)); } catch { /* private mode or quota */ }
}

export const settings = { ...DEFAULT_SETTINGS, ...read(localStorage, 'sls.settings') };
export const saveSettings = () => write(localStorage, 'sls.settings', settings);

export const profile = sanitizeProfile(read(localStorage, 'sls.profile') ?? defaultProfile());
let pending = null;
export function saveProfile(now = false) {
  if (now) {
    clearTimeout(pending);
    pending = null;
    write(localStorage, 'sls.profile', profile);
  } else pending ??= setTimeout(() => saveProfile(true), 600);
}
export function resetProfile() {
  Object.assign(profile, defaultProfile(), { name: profile.name });
  saveProfile(true);
}
window.addEventListener('pagehide', () => saveProfile(true));

// Lets a reloaded tab reclaim its slot in a room.
export const roomSession = {
  get: () => read(sessionStorage, 'sls.room'),
  set: (v) => write(sessionStorage, 'sls.room', v),
  clear: () => sessionStorage.removeItem('sls.room'),
};

export function serverUrl() {
  const url = settings.serverUrl.trim()
    || import.meta.env.VITE_SERVER_URL
    || (import.meta.env.DEV ? `http://${location.hostname}:3001` : '');
  return url.replace(/\/+$/, '');
}
