// CINDERMOOR — gathering: the work channel. Press E by a resource and the
// keeper works it until the ring closes — woodchips fly, then the yield
// lands in the hotbar. Stand too far away or lose the resource and the
// channel breaks.
import { PLAYER } from './config.js';

export function createGathering(world, inventory, audio) {
  let chipTimer = 0;

  function tick(dt, player) {
    if (player.gatherFlash > 0) player.gatherFlash -= dt;
    if (!player.gatherTarget) return;
    const target = player.gatherTarget;
    const d = Math.hypot(target.x - player.x, target.y - player.y);
    if (d > PLAYER.gatherRange + 20 || !world.state.resources.includes(target)) {
      player.gatherTarget = null;
      return;
    }
    player.gatherTimer -= dt;
    chipTimer -= dt;
    if (chipTimer <= 0) {
      chipTimer = 0.12;
      world.spawnParticle({
        kind: 'chip',
        x: target.x + (Math.random() - 0.5) * 16,
        y: target.y - 14,
        vx: (Math.random() - 0.5) * 90,
        vy: -50 - Math.random() * 50,
        life: 0.5, size: 3,
        color: target.kind === 'pine' || target.kind === 'resin' ? '#c9a06a' : target.kind === 'basalt' ? '#8d929e' : '#d95b43',
      });
    }
    if (player.gatherTimer <= 0) {
      world.gather(target, inventory);
      if (audio) audio.chop();
      // Gather swing flash (Rev 4): a brief arc at the yield, so the
      // harvest reads as a swing, not a silent counter tick.
      player.gatherFlash = 0.35;
      player.gatherTarget = null;
    }
  }

  function start(player) {
    const target = world.nearestResource(player.x, player.y, PLAYER.gatherRange);
    if (target) {
      player.gatherTarget = target;
      player.gatherTimer = PLAYER.gatherSeconds;
      return true;
    }
    return false;
  }

  return { tick, start };
}
