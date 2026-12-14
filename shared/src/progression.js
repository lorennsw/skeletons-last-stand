import { CLASSES, CLASS_IDS } from './classes.js';
import {
  BONES, BONE_IDS, ITEMS, CONSUMABLE_IDS, CONSUMABLES, MAX_STACK, MAX_UPGRADE, upgradeCost,
} from './items.js';

export const MAX_LEVEL = 30;
export const xpForLevel = (level) => Math.round(80 * Math.pow(level, 1.35));

export function defaultProfile() {
  return {
    name: '', classId: 'warrior', coins: 60, xp: 0, level: 1,
    bones: { skull: 0, rib: 0, leg: 0, arm: 0 },
    upgrades: { skull: 0, rib: 0, leg: 0, arm: 0 },
    inventory: [],
    equipped: { weapon: null, armor: null, relic: null },
    consumables: { potion: 2, rage: 0, bomb: 0 },
  };
}

const int = (v, lo, hi, d) => (Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.floor(v))) : d);

export function cleanName(name) {
  return String(name ?? '').replace(/[^\p{L}\p{N} _\-.]/gu, '').trim().slice(0, 16);
}

// Accepts any untrusted object and returns a profile within legal limits.
export function sanitizeProfile(raw) {
  const p = defaultProfile();
  if (!raw || typeof raw !== 'object') return p;
  p.name = cleanName(raw.name);
  if (CLASS_IDS.includes(raw.classId)) p.classId = raw.classId;
  p.coins = int(raw.coins, 0, 1e7, p.coins);
  p.level = int(raw.level, 1, MAX_LEVEL, 1);
  p.xp = int(raw.xp, 0, 1e7, 0);
  for (const b of BONE_IDS) {
    p.bones[b] = int(raw.bones?.[b], 0, 9999, 0);
    p.upgrades[b] = int(raw.upgrades?.[b], 0, MAX_UPGRADE, 0);
  }
  if (Array.isArray(raw.inventory)) {
    p.inventory = [...new Set(raw.inventory.filter((id) => typeof id === 'string' && Object.hasOwn(ITEMS, id)))];
  }
  for (const slot of Object.keys(p.equipped)) {
    const id = raw.equipped?.[slot];
    if (p.inventory.includes(id) && ITEMS[id].slot === slot) p.equipped[slot] = id;
  }
  for (const c of CONSUMABLE_IDS) p.consumables[c] = int(raw.consumables?.[c], 0, MAX_STACK, p.consumables[c]);
  return p;
}

// Final combat stats. With useProgress=false (PvP) only the class counts.
export function computeStats(classId, profile, useProgress = true) {
  const c = CLASSES[classId] ?? CLASSES.warrior;
  const s = {
    hp: c.hp, speed: c.speed, armor: c.armor, crit: c.crit, phys: 1, magic: 1,
    lifesteal: 0, dashCd: c.dashCd,
  };
  if (!useProgress || !profile) return s;
  const lv = profile.level - 1;
  s.hp = Math.round(s.hp * (1 + lv * 0.04));
  s.phys += lv * 0.025 + profile.upgrades.arm * 0.06;
  s.magic += lv * 0.025 + profile.upgrades.skull * 0.06;
  s.armor += profile.upgrades.rib * 2;
  s.speed *= 1 + profile.upgrades.leg * 0.025;
  for (const id of Object.values(profile.equipped)) {
    const it = id && ITEMS[id];
    if (!it) continue;
    for (const [k, v] of Object.entries(it.stats)) {
      if (k === 'speed') s.speed *= 1 + v;
      else s[k] += v;
    }
  }
  return s;
}

export function addXp(profile, amount) {
  let gained = 0;
  profile.xp += amount;
  while (profile.level < MAX_LEVEL && profile.xp >= xpForLevel(profile.level)) {
    profile.xp -= xpForLevel(profile.level);
    profile.level += 1;
    gained += 1;
  }
  return gained;
}

// reward: {coins, xp, bones:{}, items:[], consumables:{}}. Returns levels gained.
export function applyReward(profile, reward) {
  profile.coins += reward.coins ?? 0;
  const levels = addXp(profile, reward.xp ?? 0);
  for (const [b, n] of Object.entries(reward.bones ?? {})) profile.bones[b] += n;
  for (const id of reward.items ?? []) {
    if (profile.inventory.includes(id)) profile.coins += Math.floor(ITEMS[id].price / 4);
    else profile.inventory.push(id);
  }
  for (const [c, n] of Object.entries(reward.consumables ?? {})) {
    profile.consumables[c] = Math.min(MAX_STACK, profile.consumables[c] + n);
  }
  return levels;
}

export function buyItem(profile, id) {
  const it = ITEMS[id];
  if (!it || profile.inventory.includes(id) || profile.coins < it.price) return false;
  profile.coins -= it.price;
  profile.inventory.push(id);
  return true;
}
export function buyConsumable(profile, id) {
  const c = CONSUMABLES[id];
  if (!c || profile.coins < c.price || profile.consumables[id] >= MAX_STACK) return false;
  profile.coins -= c.price;
  profile.consumables[id] += 1;
  return true;
}
export function toggleEquip(profile, id) {
  const it = ITEMS[id];
  if (!it || !profile.inventory.includes(id)) return false;
  profile.equipped[it.slot] = profile.equipped[it.slot] === id ? null : id;
  return true;
}
export function upgradeBone(profile, bone) {
  if (!Object.hasOwn(BONES, bone)) return false;
  const lv = profile.upgrades[bone];
  const cost = upgradeCost(lv);
  if (lv >= MAX_UPGRADE || profile.bones[bone] < cost) return false;
  profile.bones[bone] -= cost;
  profile.upgrades[bone] += 1;
  return true;
}
