export const TICK_RATE = 30;
export const DT = 1 / TICK_RATE;
export const SNAPSHOT_EVERY = 2; // server sends a snapshot every N ticks
export const PLAYER_RADIUS = 0.55;
export const DASH = { duration: 0.18, speed: 24 };
export const PVP = { duration: 180, killLimit: 20, respawn: 3, protection: 1.5 };
export const MODES = {
  coop: { name: 'Cooperative Survival', min: 2, max: 4 },
  pvp: { name: 'PvP Arena', min: 2, max: 8 },
  dungeon: { name: 'Dungeon Run', min: 1, max: 4 },
};
export const PLAYER_COLORS = [0xd8a83e, 0xc0392b, 0x3f8ad8, 0x4fae62, 0x9b59b6, 0x1abc9c, 0xe67e22, 0xe8e8e8];
