// CINDERMOOR — combat: the spear thrust and the stake traps. A thrust hits
// every creature inside range and the forward arc, flashes it white, knocks
// it back 65 px so the keeper is never swarmed, and floats a bold
// dark-outlined crimson-gold damage number over it. A charging creature
// that crosses an armed stake trap is hurt and the trap bursts into flying
// splinters and sparks.
import { CREATURES, PLAYER, WORLD_H, WORLD_W } from './config.js';

export function attack(player, creatures, world, audio) {
  if (player.attackTimer > 0 || player.dead) return 0;
  player.attackTimer = PLAYER.attackCooldown;
  player.attackAnim = 0.4;
  let hits = 0;
  for (const c of creatures) {
    const dx = c.x - player.x;
    const dy = c.y - player.y;
    const dist = Math.hypot(dx, dy);
    if (dist > PLAYER.attackRange + CREATURES[c.kind].radius) continue;
    const angleTo = Math.atan2(dy, dx);
    let diff = Math.abs(angleTo - player.angle);
    if (diff > Math.PI) diff = Math.PI * 2 - diff;
    if (diff > PLAYER.attackArc) continue;
    c.hp -= PLAYER.attackDamage;
    c.hitFlash = 0.5;
    hits += 1;
    // Thrust sparks (Rev 5): a bright spark burst at the hit point, so the
    // first-hit frame shows arc + sparks + the -34 number together.
    world.burst(c.x, c.y - 10, 'spark', 7, { speed: 140, up: 80, size: 2.5, color: '#ffd98a' });
    // Spear knockback: a 65 px impulse straight away from the keeper, so a
    // thrust buys a clean melee standoff instead of a pile-up.
    const kd = Math.max(1, Math.hypot(dx, dy));
    c.x = Math.max(60, Math.min(WORLD_W - 60, c.x + (dx / kd) * 65));
    c.y = Math.max(60, Math.min(WORLD_H - 60, c.y + (dy / kd) * 65));
    world.addPopup(c.x, c.y - 36, `-${PLAYER.attackDamage}`, '#ff6a3c');
    if (audio) audio.hit();
  }
  return hits;
}

export function checkTrap(c, world, audio) {
  // Only a CHARGING creature springs the trap. A wandering or stalking
  // creature that drifts across it must not: the trap sits 150 px east of
  // the hearth and creatures wander the camp all session, so an
  // any-creature trigger springs it in ~4 of 5 sessions before the night
  // siege (rev3f-2, rev3g-1, rev3h-1, rev3i-1). A charging creature is
  // within 110 px of the keeper, so at the siege wait point (330 px west
  // of the hearth) no charging path crosses the trap at all.
  if (c.state !== 'charge') return false;
  for (const s of world.state.structures) {
    if (s.kind !== 'trap' || !s.armed) continue;
    if (Math.hypot(c.x - s.x, c.y - s.y) < 46) {
      s.armed = false;
      c.hp -= 45;
      c.hitFlash = 0.5;
      world.burst(s.x, s.y - 6, 'splinter', 12, { speed: 150, up: 90, size: 4, color: '#c9a06a' });
      world.burst(s.x, s.y - 6, 'spark', 8, { speed: 120, up: 70, size: 2.5, color: '#ffd98a' });
      world.addPopup(s.x, s.y - 30, 'Stake Trap!', '#ff9a7a');
      if (audio) audio.hit();
      return true;
    }
  }
  return false;
}
