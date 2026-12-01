// CINDERMOOR — the creatures: Bristleboar by day, Cinderwolf at dusk and
// night, Bog-Lurker in the rain, Hollow Wisp in the deep night. Each one
// wanders until it can act, then stalks and charges the keeper; wolves and
// wisps will not cross firelight. The survivor's needs tick here too — hunger
// always, warmth at night and in the rain, warmth back by the fire — because
// this is where the world, the fire and the creatures all meet the player.
// The spear itself lives in combat.js.
import { CREATURES, PLAYER, WORLD_GEN, WORLD_H, WORLD_W } from './config.js';
import { checkTrap } from './combat.js';

export const EVENT_NONE = 0;
export const EVENT_PLAYER_HIT = 1;
export const EVENT_CREATURE_SLAIN = 2;
export const EVENT_TRAP_SPRUNG = 4;

let nextId = 1;

export function spawnCreature(kind, random, player) {
  const def = CREATURES[kind];
  const angle = random.next() * Math.PI * 2;
  const dist = 700 + random.next() * 500;
  return {
    id: nextId++,
    kind,
    x: Math.max(80, Math.min(WORLD_W - 80, player.x + Math.cos(angle) * dist)),
    y: Math.max(80, Math.min(WORLD_H - 80, player.y + Math.sin(angle) * dist)),
    vx: 0, vy: 0, angle,
    hp: def.hp, maxHp: def.hp,
    state: 'wander', stateTimer: random.range(1, 3),
    attackTimer: 0, hitFlash: 0, wanderAngle: random.next() * Math.PI * 2,
  };
}

export function createEntities(random) {
  const creatures = [];

  function reset(player) {
    creatures.length = 0;
    nextId = 1;
    creatures.push(spawnCreature('boar', random, player));
    creatures.push(spawnCreature('boar', random, player));
    creatures.push(spawnCreature('wolf', random, player));
  }

  function ensurePopulation(phase, raining, player) {
    const counts = { boar: 0, wolf: 0, lurker: 0, wisp: 0 };
    for (const c of creatures) counts[c.kind] += 1;
    if ((phase === 0 || phase === 1) && counts.boar < 3) creatures.push(spawnCreature('boar', random, player));
    if ((phase === 2 || phase === 3) && counts.wolf < 3) creatures.push(spawnCreature('wolf', random, player));
    if (raining && counts.lurker < 2) creatures.push(spawnCreature('lurker', random, player));
    if (phase === 3 && counts.wisp < 2) creatures.push(spawnCreature('wisp', random, player));
    if (creatures.length > 12) creatures.splice(0, creatures.length - 12);
  }

  function creatureCanAct(kind, phase, raining) {
    const def = CREATURES[kind];
    if (def.active === 'day') return phase === 0 || phase === 1;
    if (def.active === 'dusk') return phase === 2 || phase === 3;
    if (def.active === 'rain') return raining;
    return phase === 3;
  }

  function update(dt, player, world, inventory, audio, shelterAt) {
    let events = EVENT_NONE;
    const phase = world.phase();
    const raining = world.state.raining;
    ensurePopulation(phase, raining, player);

    // The survivor's needs tick: hunger always, warmth at night and in rain.
    // A dry night is a frost-mist night: the mist pulls Warmth down 2.2x
    // faster away from the fire, so the siege frame reads cold (~48–68).
    player.hunger = Math.max(0, player.hunger - PLAYER.hungerDrain * dt);
    const nearFire = world.fireAt(player.x, player.y) !== null;
    const torchWarm = player.torchLit;
    const sheltered = shelterAt ? shelterAt(player.x, player.y) : false;
    const frostMist = phase === 3 && !raining;
    const nightDrain = (sheltered ? PLAYER.warmthDrainNight / 2 : PLAYER.warmthDrainNight) * (frostMist ? 2.2 : 1);
    if (phase === 3 && !nearFire && !torchWarm) player.warmth = Math.max(0, player.warmth - nightDrain * dt);
    else if (raining && !nearFire && !torchWarm) player.warmth = Math.max(0, player.warmth - PLAYER.warmthDrainRain * dt);
    else if (nearFire) player.warmth = Math.min(PLAYER.maxWarmth, player.warmth + PLAYER.warmthGainFire * dt);
    else if (torchWarm) player.warmth = Math.min(PLAYER.maxWarmth, player.warmth + (PLAYER.warmthGainFire * dt) / 3);
    if (player.hunger <= 0) player.health = Math.max(0, player.health - PLAYER.starveDamage * dt);
    if (player.warmth <= 0) player.health = Math.max(0, player.health - PLAYER.freezeDamage * dt);
    if (player.torchLit) {
      player.torchFuel -= dt;
      if (player.torchFuel <= 0) { player.torchLit = false; world.addToast('Your torch has burned out.'); }
    }
    if (player.attackTimer > 0) player.attackTimer -= dt;
    if (player.attackAnim > 0) player.attackAnim -= dt;
    if (player.hurtFlash > 0) player.hurtFlash -= dt;
    if (player.iframes > 0) player.iframes -= dt;
    if (player.health <= 0 && !player.dead) player.dead = true;

    for (const c of creatures) {
      const def = CREATURES[c.kind];
      if (c.hitFlash > 0) c.hitFlash -= dt;
      if (c.attackTimer > 0) c.attackTimer -= dt;
      c.stateTimer -= dt;
      const dx = player.x - c.x;
      const dy = player.y - c.y;
      const dist = Math.hypot(dx, dy);
      const active = creatureCanAct(c.kind, phase, raining) && !player.dead;
      const fire = world.fireAt(c.x, c.y);
      // Creatures fear the firelight: wolves and wisps will not cross into it.
      const fireBlocked = fire && (c.kind === 'wolf' || c.kind === 'wisp') && dist > 120;

      if (!active) {
        c.state = 'wander';
        c.x += Math.cos(c.wanderAngle) * def.speed * 0.35 * dt;
        c.y += Math.sin(c.wanderAngle) * def.speed * 0.35 * dt;
        if (c.stateTimer <= 0) { c.wanderAngle = random.next() * Math.PI * 2; c.stateTimer = random.range(1.5, 4); }
      } else if (dist < 420 && !fireBlocked) {
        c.state = dist < 110 ? 'charge' : 'stalk';
        const speed = c.state === 'charge' ? def.chargeSpeed : def.speed;
        c.angle = Math.atan2(dy, dx);
        c.x += Math.cos(c.angle) * speed * dt;
        c.y += Math.sin(c.angle) * speed * dt;
        if (dist < def.radius + PLAYER.radius + 12 && c.attackTimer <= 0) {
          c.attackTimer = def.attackCooldown ?? 1.1;
          // 0.6 s invulnerability frames after a hit: one bite cannot chain
          // into a second while the keeper is still reeling.
          if (player.iframes <= 0) {
            player.health = Math.max(0, player.health - def.damage);
            // Rev 4: 1.0 s invulnerability frames after a hit (was 0.6 s):
            // one bite cannot chain into a second while the keeper is still
            // reeling, so a night siege ends at healthy HP, not 1 HP.
            player.iframes = 1.0;
            player.hurtFlash = 0.4;
            events |= EVENT_PLAYER_HIT;
            if (audio) audio.hurt();
          }
        }
      } else {
        c.state = 'wander';
        c.x += Math.cos(c.wanderAngle) * def.speed * 0.4 * dt;
        c.y += Math.sin(c.wanderAngle) * def.speed * 0.4 * dt;
        if (c.stateTimer <= 0) { c.wanderAngle = Math.atan2(dy, dx) + random.range(-0.8, 0.8); c.stateTimer = random.range(1, 2.5); }
      }
      c.x = Math.max(60, Math.min(WORLD_W - 60, c.x));
      c.y = Math.max(60, Math.min(WORLD_H - 60, c.y));

      // Hard entity separation, every tick: the survivor is never overlapped
      // by a creature — the creature is pushed out to playerRadius +
      // creatureRadius + 10 px, so the keeper always reads cleanly and the
      // melee fight keeps a visible standoff.
      const pdx = c.x - player.x;
      const pdy = c.y - player.y;
      const pd = Math.hypot(pdx, pdy);
      const minSep = PLAYER.radius + def.radius + 10;
      if (pd < minSep && pd > 0.01) {
        c.x = player.x + (pdx / pd) * minSep;
        c.y = player.y + (pdy / pd) * minSep;
      } else if (pd <= 0.01) {
        c.x = player.x + minSep;
      }

      // Stake traps: a charging creature that crosses an armed trap is hurt.
      if (checkTrap(c, world, audio)) events |= EVENT_TRAP_SPRUNG;
      if (c.hp <= 0) {
        c.dead = true;
        events |= EVENT_CREATURE_SLAIN;
        world.state.stats.creaturesSlain += 1;
        for (const [item, amount] of Object.entries(def.drops)) inventory.add(item, amount);
        world.addPopup(c.x, c.y - 30, `${def.name} slain  +${Object.values(def.drops).join(' ')}`, '#ffd98a');
      }
    }
    // Creatures never stack on each other either: pairwise pushout, so two
    // wolves cannot occupy the same silhouette in a siege frame.
    for (let i = 0; i < creatures.length; i += 1) {
      for (let j = i + 1; j < creatures.length; j += 1) {
        const a = creatures[i];
        const b = creatures[j];
        const cdx = b.x - a.x;
        const cdy = b.y - a.y;
        const cd = Math.hypot(cdx, cdy);
        const minC = CREATURES[a.kind].radius + CREATURES[b.kind].radius + 8;
        if (cd < minC && cd > 0.01) {
          const push = (minC - cd) / 2;
          const ux = cdx / cd;
          const uy = cdy / cd;
          a.x -= ux * push; a.y -= uy * push;
          b.x += ux * push; b.y += uy * push;
        }
      }
    }
    // Bog-water collision (Rev 4): land creatures never wade or spawn
    // inside bog water. A boar or wolf inside a pool is pushed out to its
    // bank every tick, so it effectively cannot enter. The Bog-Lurker is a
    // water creature and is left alone.
    for (const c of creatures) {
      if (c.kind !== 'boar' && c.kind !== 'wolf') continue;
      for (const b of world.state.bogs) {
        const bdx = c.x - b.x;
        const bdy = c.y - b.y;
        const bd = Math.hypot(bdx, bdy);
        const edge = b.r * 0.95 + 6;
        if (bd < edge) {
          if (bd > 0.01) { c.x = b.x + (bdx / bd) * edge; c.y = b.y + (bdy / bd) * edge; }
          else { c.x = b.x + edge; }
          break;
        }
      }
    }
    for (let i = creatures.length - 1; i >= 0; i -= 1) {
      if (creatures[i].dead) creatures.splice(i, 1);
    }
    return events;
  }

  return { creatures, reset, update, spawnCreature };
}
