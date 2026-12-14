// Ability kinds: melee (arc hit), projectile, spin (area), volley, summon, shadow (dash strike).
export const CLASSES = {
  warrior: {
    name: 'Warrior', desc: 'Espada y mucha vida. Domina el cuerpo a cuerpo.',
    hp: 180, speed: 6.4, armor: 6, crit: 0.08, scaling: 'phys', dashCd: 1.8,
    primary: { name: 'Tajo', icon: '⚔️', kind: 'melee', damage: 24, range: 2.7, arc: 2.2, cd: 0.55, knock: 0.5 },
    secondary: { name: 'Torbellino', icon: '🌀', kind: 'spin', damage: 40, range: 3.8, cd: 6, knock: 2.2 },
  },
  archer: {
    name: 'Archer', desc: 'Arco a distancia y gran movilidad.',
    hp: 105, speed: 7.9, armor: 1, crit: 0.12, scaling: 'phys', dashCd: 1.1,
    primary: { name: 'Flecha', icon: '🏹', kind: 'projectile', damage: 17, speed: 26, range: 20, cd: 0.42, proj: 'arrow' },
    secondary: { name: 'Lluvia de flechas', icon: '🎯', kind: 'volley', damage: 17, speed: 24, range: 17, cd: 5, count: 7, spread: 0.95, proj: 'arrow' },
  },
  necromancer: {
    name: 'Necromancer', desc: 'Magia oscura e invocación de esqueletos.',
    hp: 115, speed: 6.6, armor: 2, crit: 0.06, scaling: 'magic', dashCd: 1.7,
    primary: { name: 'Orbe oscuro', icon: '🔮', kind: 'projectile', damage: 22, speed: 18, range: 17, cd: 0.62, proj: 'orb', splash: 1.6 },
    secondary: { name: 'Alzar muertos', icon: '💀', kind: 'summon', damage: 11, count: 2, max: 4, life: 22, cd: 9 },
  },
  assassin: {
    name: 'Assassin', desc: 'Dos dagas, ataques veloces y críticos.',
    hp: 110, speed: 8.2, armor: 2, crit: 0.35, scaling: 'phys', dashCd: 1.3,
    primary: { name: 'Puñaladas', icon: '🗡️', kind: 'melee', damage: 13, range: 2.2, arc: 1.7, cd: 0.26, knock: 0.15 },
    secondary: { name: 'Golpe sombrío', icon: '🌑', kind: 'shadow', damage: 34, distance: 7, width: 1.6, cd: 5.5 },
  },
};
export const CLASS_IDS = Object.keys(CLASSES);
