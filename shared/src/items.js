export const BONES = {
  skull: { name: 'Cráneo de demonio', icon: '👿', desc: '+6% daño mágico' },
  rib: { name: 'Costillas de dragón', icon: '🐉', desc: '+2 defensa' },
  leg: { name: 'Piernas de caballero', icon: '🦵', desc: '+2.5% velocidad' },
  arm: { name: 'Brazos de gigante', icon: '💪', desc: '+6% daño físico' },
};
export const BONE_IDS = Object.keys(BONES);
export const MAX_UPGRADE = 10;
export const upgradeCost = (level) => 3 + level * 2;

export const RARITY = { common: '#b8b8b8', rare: '#4d9be6', epic: '#b266e0', legendary: '#e8b04a' };

// stats: phys/magic add to the damage multiplier, armor/hp are flat, speed/crit/lifesteal are fractions.
export const ITEMS = {
  rusty_blade: { name: 'Filo oxidado', slot: 'weapon', rarity: 'common', price: 80, stats: { phys: 0.1 } },
  bone_staff: { name: 'Báculo de hueso', slot: 'weapon', rarity: 'common', price: 80, stats: { magic: 0.1 } },
  grave_edge: { name: 'Acero sepulcral', slot: 'weapon', rarity: 'rare', price: 260, stats: { phys: 0.2, crit: 0.04 } },
  soul_rod: { name: 'Vara de almas', slot: 'weapon', rarity: 'rare', price: 260, stats: { magic: 0.22 } },
  kings_fang: { name: 'Colmillo del Rey', slot: 'weapon', rarity: 'legendary', price: 1200, stats: { phys: 0.35, magic: 0.35, crit: 0.08 } },
  leather_shroud: { name: 'Mortaja de cuero', slot: 'armor', rarity: 'common', price: 90, stats: { armor: 3, hp: 15 } },
  iron_ribs: { name: 'Coraza de hierro', slot: 'armor', rarity: 'rare', price: 300, stats: { armor: 7, hp: 30 } },
  wraith_cloak: { name: 'Capa espectral', slot: 'armor', rarity: 'epic', price: 550, stats: { armor: 4, speed: 0.1, crit: 0.05 } },
  crown_plate: { name: 'Placas coronadas', slot: 'armor', rarity: 'legendary', price: 1200, stats: { armor: 12, hp: 70 } },
  blood_ring: { name: 'Anillo de sangre', slot: 'relic', rarity: 'rare', price: 350, stats: { lifesteal: 0.05 } },
  swift_charm: { name: 'Amuleto veloz', slot: 'relic', rarity: 'common', price: 120, stats: { speed: 0.06 } },
  eye_of_doom: { name: 'Ojo de la perdición', slot: 'relic', rarity: 'epic', price: 600, stats: { crit: 0.14 } },
};
export const ITEM_IDS = Object.keys(ITEMS);

export const CONSUMABLES = {
  potion: { name: 'Poción de vida', icon: '🧪', price: 30, desc: 'Cura el 45% de la vida' },
  rage: { name: 'Elixir de furia', icon: '🔥', price: 55, desc: '+40% de daño durante 8 s' },
  bomb: { name: 'Bomba de hueso', icon: '💣', price: 45, desc: 'Explosión en el punto apuntado' },
};
export const CONSUMABLE_IDS = Object.keys(CONSUMABLES);
export const MAX_STACK = 9;

const WEIGHTS = { common: 60, rare: 28, epic: 9, legendary: 3 };

export function rollItem(rng, bonus = 0) {
  const pool = ITEM_IDS.map((id) => {
    const r = ITEMS[id].rarity;
    return [id, WEIGHTS[r] * (r === 'common' ? 1 : 1 + bonus)];
  });
  let roll = rng() * pool.reduce((s, [, w]) => s + w, 0);
  for (const [id, w] of pool) if ((roll -= w) <= 0) return id;
  return pool[0][0];
}
