// Player movement, shared by the authoritative sim and client prediction.
import { DASH, PLAYER_RADIUS } from './constants.js';
import { resolveCollisions } from './collision.js';

// s: {x,z,dashT,dashCd,ddx,ddz}; input: {mx,mz,aim,dash}
export function stepMovement(s, input, stats, map, dt) {
  s.dashT = Math.max(0, s.dashT - dt);
  s.dashCd = Math.max(0, s.dashCd - dt);
  let { mx, mz } = input;
  const len = Math.hypot(mx, mz);
  if (len > 1) { mx /= len; mz /= len; }
  let dashed = false;
  if (input.dash && s.dashCd <= 0 && s.dashT <= 0) {
    s.dashT = DASH.duration;
    s.dashCd = stats.dashCd;
    s.ddx = len > 0.05 ? mx / Math.hypot(mx, mz) : Math.sin(input.aim);
    s.ddz = len > 0.05 ? mz / Math.hypot(mx, mz) : Math.cos(input.aim);
    dashed = true;
  }
  const vx = s.dashT > 0 ? s.ddx * DASH.speed : mx * stats.speed;
  const vz = s.dashT > 0 ? s.ddz * DASH.speed : mz * stats.speed;
  s.x += vx * dt;
  s.z += vz * dt;
  resolveCollisions(s, PLAYER_RADIUS, map);
  return dashed;
}
