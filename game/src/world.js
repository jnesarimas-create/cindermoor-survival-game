// CINDERMOOR — the world: the running state of the moor. Terrain, resources,
// the camp and its structures, the 72-second day and the weather all live
// here as state; generation lives in worldGen.js, the clock and weather in
// dayNightWeather.js, the ground shapes in terrainCache.js. Particles —
// woodchips, splinters, sparks, embers, dust — are spawned here and updated
// by the step, so the renderer only ever paints what is there.
import {
  RESOURCE, CAMPFIRE_FUEL_SECONDS, FIRE, WORLD_GEN,
} from './config.js';
import { generateWorld, nextStructureId } from './worldGen.js';
import { stepDayNight, phaseOf, phaseNameOf, EVENT_DUSK, EVENT_NIGHT, EVENT_DAY } from './dayNightWeather.js';

export const EVENT_NONE = 0;
export const EVENT_GATHERED = 1;
export const EVENT_BUILT = 2;
export { EVENT_DUSK, EVENT_NIGHT, EVENT_DAY };

const MAX_PARTICLES = 240;

export function createWorld(random) {
  const state = {
    seed: 0,
    day: 1,
    time: 0.22,
    pace: 1,
    raining: false,
    rainAmount: 0,
    stormToday: false,
    resources: [],
    structures: [],
    stumps: [],
    popups: [],
    toasts: [],
    particles: [],
    bogs: [],
    heather: [],
    terrain: null,
    campfire: { lit: true, fuel: CAMPFIRE_FUEL_SECONDS },
    stats: { gathered: 0, built: 0, creaturesSlain: 0 },
  };
  let emberTimer = 0;

  function reset(seed) {
    generateWorld(random, state, seed);
  }

  function phase() { return phaseOf(state.time); }
  function phaseName() { return phaseNameOf(state.time); }

  function addPopup(x, y, text, color) {
    // Lane stack (Rev 5): each live popup has already risen (1.4 - life) *
    // 30 px since it was added, so stacking only on the add-time offset let
    // a "-34" and a "Cinderwolf slain" drift to 14-18 px apart and overlap.
    // Place the new popup in the first vertical lane (>= 26 px from every
    // live popup's CURRENT risen position near this anchor) instead.
    const lanes = [0, -26, -52, -78, 26, 52, -104];
    let dy = lanes[lanes.length - 1];
    for (const lane of lanes) {
      const ny = y + lane;
      const clash = state.popups.some((p) => {
        if (Math.hypot(p.x - x, p.y - y) >= 60) return false;
        const py = p.y + (p.dy || 0) - (1.4 - p.life) * 30;
        return Math.abs(py - ny) < 26;
      });
      if (!clash) { dy = lane; break; }
    }
    state.popups.push({ x, y, dy, text, color: color ?? '#f4e3c2', life: 1.4, max: 1.4 });
  }

  function addToast(text) {
    // One compact event banner at a time: the newest event replaces the old.
    state.toasts = [{ text, life: 3.2 }];
  }

  function spawnParticle(p) {
    if (state.particles.length >= MAX_PARTICLES) state.particles.shift();
    state.particles.push({ life: p.life ?? 0.7, max: p.life ?? 0.7, ...p });
  }

  function burst(x, y, kind, n, opt = {}) {
    for (let i = 0; i < n; i += 1) {
      const a = Math.random() * Math.PI * 2;
      const sp = (opt.speed ?? 60) * (0.4 + Math.random() * 0.8);
      spawnParticle({
        kind,
        x, y,
        vx: Math.cos(a) * sp,
        vy: Math.sin(a) * sp - (opt.up ?? 30),
        life: 0.4 + Math.random() * 0.5,
        size: opt.size ?? 3,
        color: opt.color ?? '#e8b64c',
      });
    }
  }

  function nearestResource(x, y, range) {
    let best = null;
    let bestD = range;
    for (const r of state.resources) {
      const d = Math.hypot(r.x - x, r.y - y);
      if (d < bestD) { bestD = d; best = r; }
    }
    return best;
  }

  function gather(resource, inventory) {
    const def = RESOURCE[resource.kind];
    resource.hp -= 1;
    if (resource.hp <= 0) {
      state.resources = state.resources.filter((r) => r.id !== resource.id);
      // A felled pine/resin leaves a chopped stump behind (Rev 5), so the
      // +2 Timber popup connects to a visible harvest, not empty ground.
      if (resource.kind === 'pine' || resource.kind === 'resin') state.stumps.push({ x: resource.x, y: resource.y });
      inventory.add(def.yields, def.amount);
      state.stats.gathered += def.amount;
      burst(resource.x, resource.y - 10, 'chip', 7, { speed: 90, up: 60, size: 4, color: '#c9a06a' });
      // Gather juice (Rev 4): a pine yield also throws green leaves, so the
      // harvest reads as a living tree, not a bare counter.
      if (resource.kind === 'pine' || resource.kind === 'resin') {
        burst(resource.x, resource.y - 16, 'leaf', 5, { speed: 70, up: 40, size: 3, color: '#7ba05b' });
      }
      addPopup(resource.x, resource.y - 30, `+${def.amount} ${def.name}`, '#ffd98a');
      return EVENT_GATHERED;
    }
    addPopup(resource.x, resource.y - 30, def.name, '#e8dcc4');
    return EVENT_NONE;
  }

  function buildStructure(kind, x, y) {
    const struct = {
      id: nextStructureId(), kind, x, y,
      hp: kind === 'palisade' ? 40 : kind === 'trap' ? 20 : kind === 'lean-to' ? 30 : 999,
      angle: 0, armed: kind === 'trap',
    };
    state.structures.push(struct);
    state.stats.built += 1;
    if (kind === 'campfire') state.campfire.fuel = CAMPFIRE_FUEL_SECONDS;
    return EVENT_BUILT;
  }

  function fireAt(x, y) {
    let best = null;
    let bestR = 0;
    for (const s of state.structures) {
      if (s.kind !== 'campfire' && s.kind !== 'brazier') continue;
      const r = s.kind === 'brazier' ? FIRE.brazierRadius : FIRE.lightRadius;
      if (Math.hypot(s.x - x, s.y - y) < r) {
        if (!best || r > bestR) { best = s; bestR = r; }
      }
    }
    if (state.campfire.lit && Math.hypot(WORLD_GEN.campX - x, WORLD_GEN.campY - y) < FIRE.lightRadius) {
      if (!best || FIRE.lightRadius >= bestR) best = { kind: 'campfire', x: WORLD_GEN.campX, y: WORLD_GEN.campY };
    }
    return best;
  }

  function inBog(x, y) {
    return state.terrain ? state.terrain.inBog(x, y) : false;
  }

  function step(dt) {
    const out = stepDayNight(state, dt, random, addToast);
    for (const p of state.popups) p.life -= dt;
    state.popups = state.popups.filter((p) => p.life > 0);
    for (const t of state.toasts) t.life -= dt;
    state.toasts = state.toasts.filter((t) => t.life > 0);
    // Campfire and brazier embers rise while the fires burn.
    emberTimer -= dt;
    if (emberTimer <= 0) {
      emberTimer = 0.06;
      for (const s of state.structures) {
        if (s.kind === 'campfire' && state.campfire.lit) {
          spawnParticle({ kind: 'ember', x: s.x + (Math.random() - 0.5) * 20, y: s.y - 6, vx: (Math.random() - 0.5) * 12, vy: -28 - Math.random() * 22, life: 0.9 + Math.random() * 0.6, size: 2.5, color: '#f4a63c' });
        }
        if (s.kind === 'brazier') {
          spawnParticle({ kind: 'ember', x: s.x + (Math.random() - 0.5) * 24, y: s.y - 14, vx: (Math.random() - 0.5) * 10, vy: -34 - Math.random() * 20, life: 0.8 + Math.random() * 0.5, size: 2.5, color: '#ff8a3c' });
        }
      }
    }
    for (const p of state.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'ember' || p.kind === 'spark') p.vy -= 12 * dt;
      else p.vy += 60 * dt;
    }
    state.particles = state.particles.filter((p) => p.life > 0);
    return out;
  }

  return {
    state,
    reset,
    phase,
    phaseName,
    addPopup,
    addToast,
    spawnParticle,
    burst,
    nearestResource,
    gather,
    buildStructure,
    fireAt,
    step,
    inBog,
  };
}
