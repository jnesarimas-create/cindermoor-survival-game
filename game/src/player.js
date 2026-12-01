// CINDERMOOR — the survivor: the keeper of the hearth. Position, facing,
// needs timers and the spear thrust live on the player object; movement and
// palisade collision live here. The needs themselves tick in creatures.js,
// where the world, the fire and the creatures all meet the player.
import { PLAYER, WORLD_H, WORLD_W } from './config.js';

export function createPlayer(x, y) {
  return {
    x, y, vx: 0, vy: 0, angle: -Math.PI / 2,
    health: PLAYER.maxHealth, hunger: PLAYER.maxHunger, warmth: PLAYER.maxWarmth,
    attackTimer: 0, attackAnim: 0, gatherTimer: 0, gatherTarget: null, gatherFlash: 0,
    torchLit: false, torchFuel: 0, moving: false, hurtFlash: 0, iframes: 0, dead: false,
    selected: 0, steps: 0,
  };
}

export function movePlayer(dt, player, dir, world) {
  if (player.dead) return;
  const speed = world.inBog(player.x, player.y) ? PLAYER.speed * 0.55 : PLAYER.speed;
  player.x += dir.x * speed * dt;
  player.y += dir.y * speed * dt;
  player.x = Math.max(50, Math.min(WORLD_W - 50, player.x));
  player.y = Math.max(50, Math.min(WORLD_H - 50, player.y));
  player.moving = dir.x !== 0 || dir.y !== 0;
  if (player.moving) {
    player.angle = Math.atan2(dir.y, dir.x);
    player.steps += dt * 9;
  }
  // Palisades block the player and the creatures alike.
  for (const s of world.state.structures) {
    if (s.kind !== 'palisade') continue;
    const dx = player.x - s.x;
    const dy = player.y - s.y;
    const d = Math.hypot(dx, dy);
    if (d < 46 && d > 0.01) {
      player.x = s.x + (dx / d) * 46;
      player.y = s.y + (dy / d) * 46;
    }
  }
}
