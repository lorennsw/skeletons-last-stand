export const ENEMIES = {
  skeleton: { name: 'Skeleton Warrior', hp: 55, damage: 10, speed: 3.9, range: 1.7, cd: 1.3, windup: 0.4, radius: 0.55, ai: 'melee', xp: 10, coins: 3, aggro: 40 },
  archer: { name: 'Skeleton Archer', hp: 40, damage: 9, speed: 3.6, range: 11, cd: 2.1, windup: 0.55, radius: 0.55, ai: 'ranged', proj: 'arrow', projSpeed: 15, xp: 13, coins: 4, aggro: 40 },
  zombie: { name: 'Zombie', hp: 95, damage: 14, speed: 2.3, range: 1.6, cd: 1.8, windup: 0.6, radius: 0.62, ai: 'melee', xp: 14, coins: 4, aggro: 40 },
  knight: { name: 'Dark Knight', hp: 210, damage: 24, speed: 3.1, range: 2.3, cd: 2.0, windup: 0.65, radius: 0.8, ai: 'melee', armor: 6, xp: 35, coins: 12, aggro: 40 },
  mage: { name: 'Skeleton Mage', hp: 60, damage: 16, speed: 3.0, range: 12, cd: 2.8, windup: 0.8, radius: 0.55, ai: 'ranged', proj: 'fire', projSpeed: 11, xp: 20, coins: 7, aggro: 40 },
  king: { name: 'Skeleton King', hp: 1500, damage: 30, speed: 3.0, range: 3.4, cd: 2.2, windup: 0.8, radius: 1.5, ai: 'boss', armor: 4, xp: 300, coins: 150, aggro: 60 },
};
export const ENEMY_IDS = Object.keys(ENEMIES);
