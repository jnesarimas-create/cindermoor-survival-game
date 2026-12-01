// CINDERMOOR — world generation: a seeded peat-and-pine moor, grown once per
// world from the seeded stream. Resources, heather, the camp structures and
// the curated seed-4207 placements live here; the day-night rhythm and the
// weather live in dayNightWeather.js; the running state lives in world.js.
import { WORLD_GEN, WORLD_H, WORLD_W, RESOURCE, CAMPFIRE_FUEL_SECONDS, STORM_CHANCE_PER_DAY } from './config.js';
import { generateTerrain } from './terrainCache.js';

let nextId = 1;

export function generateWorld(random, state, seed) {
  nextId = 1;
  state.seed = seed;
  state.day = 1;
  state.time = 0.22;
  state.pace = 1;
  state.raining = false;
  state.rainAmount = 0;
  state.stormToday = random.chance(STORM_CHANCE_PER_DAY);
  state.resources = [];
  state.structures = [];
  state.popups = [];
  state.toasts = [];
  state.particles = [];
  state.campfire = { lit: true, fuel: CAMPFIRE_FUEL_SECONDS };
  state.stats = { gathered: 0, built: 0, creaturesSlain: 0 };

  const terrain = generateTerrain(random);
  state.terrain = terrain;
  state.bogs = terrain.bogs;

  const scatter = (count, minDist, avoidBog) => {
    const placed = [];
    let guard = 0;
    while (placed.length < count && guard < count * 40) {
      guard += 1;
      const x = 120 + random.next() * (WORLD_W - 240);
      const y = 120 + random.next() * (WORLD_H - 240);
      if (Math.hypot(x - WORLD_GEN.campX, y - WORLD_GEN.campY) < minDist) continue;
      // Rev 3: no tree, rock, bush or tuft within a pond's radius + 24 px.
      if (avoidBog && terrain.nearBog(x, y, 24)) continue;
      placed.push({ x, y });
    }
    return placed;
  };

  state.heather = scatter(WORLD_GEN.heatherPatches, 0, false).map((p) => ({ ...p, r: 14 + random.next() * 26, hue: random.pick([0, 1, 2]) }));
  for (const [kind, count, minDist] of [
    ['pine', WORLD_GEN.pineTrees, 260],
    ['basalt', WORLD_GEN.basaltRocks, 200],
    ['berry', WORLD_GEN.berryBushes, 180],
    ['reed', WORLD_GEN.reedBeds, 150],
    ['resin', WORLD_GEN.resinPines, 300],
  ]) {
    for (const p of scatter(count, minDist, kind === 'reed' ? false : true)) {
      const def = RESOURCE[kind];
      state.resources.push({ id: nextId++, kind, x: p.x, y: p.y, hp: def.hp, maxHp: def.hp, sway: random.next() * Math.PI * 2 });
    }
  }
  // Curated seed 4207 guarantees: a pine, a basalt and a berry bush within a
  // short walk of camp, so the first minutes always have something to gather.
  state.resources.push(
    { id: nextId++, kind: 'pine', x: WORLD_GEN.campX + 210, y: WORLD_GEN.campY - 60, hp: 3, maxHp: 3, sway: 0 },
    { id: nextId++, kind: 'basalt', x: WORLD_GEN.campX - 190, y: WORLD_GEN.campY + 120, hp: 3, maxHp: 3, sway: 0 },
    { id: nextId++, kind: 'berry', x: WORLD_GEN.campX + 90, y: WORLD_GEN.campY + 230, hp: 2, maxHp: 2, sway: 0 },
  );
  // The camp starts built: a lit campfire, one palisade, one stake trap.
  state.structures.push(
    { id: nextId++, kind: 'campfire', x: WORLD_GEN.campX, y: WORLD_GEN.campY, hp: 999 },
    { id: nextId++, kind: 'palisade', x: WORLD_GEN.campX - 130, y: WORLD_GEN.campY - 90, hp: 40, angle: 0.5 },
    { id: nextId++, kind: 'trap', x: WORLD_GEN.campX + 150, y: WORLD_GEN.campY + 80, hp: 20, armed: true },
  );
  return nextId;
}

export function nextStructureId() {
  return nextId++;
}
