// CINDERMOOR — configuration: every tunable number for the moor, the day-night
// rhythm, the creatures and the crafting trade-offs lives here, in one place.
export const SEED_DEFAULT = 4207;
export const STEP = 1 / 60;
export const VIEW_W = 1280;
export const VIEW_H = 800;
export const WORLD_W = 3600;
export const WORLD_H = 2600;

// A full day is 72 seconds of play. Phases are fractions of the day:
// dawn 0.00-0.16, day 0.16-0.50, dusk 0.50-0.66, night 0.66-1.00.
// The HUD pace toggle (key T) runs the clock at 2x, so a full day is 36 s.
export const DAY_SECONDS = 72;
export const PHASE = { DAWN_END: 0.16, DAY_END: 0.5, DUSK_END: 0.66 };
export const PHASE_NAMES = ['DAWN', 'DAY', 'DUSK', 'NIGHT'];

export const PLAYER = {
  radius: 16,
  speed: 210,
  gatherRange: 92,
  gatherSeconds: 0.9,
  // Rev 4: the spear is a polearm — 90 px of reach (was 62) and a 0.35 s
  // thrust (was 0.45), so a keeper who thrusts in time takes no bite: the
  // multi-day build stays survivable without weakening the creatures.
  attackRange: 90,
  attackArc: 1.15,
  attackCooldown: 0.35,
  attackDamage: 34,
  maxHealth: 100,
  maxHunger: 100,
  maxWarmth: 100,
  hungerDrain: 100 / 90,
  warmthDrainNight: 100 / 90,
  warmthDrainRain: 100 / 90,
  warmthGainFire: 100 / 60,
  hungerGainRaw: 12,
  hungerGainRoasted: 34,
  // Rev 4: food heals as well as feeds — a roasted meal restores 8 HP, a
  // raw bite 4 HP — so a keeper who eats at the hearth recovers from the
  // day's bites instead of bleeding out across a multi-day build.
  healthGainRoasted: 8,
  healthGainRaw: 4,
  starveDamage: 3,
  freezeDamage: 4,
};

// How many of each resource the curated seed 4207 places, and at what fixed
// distances from the camp hearth (so every screenshot is reproducible).
export const WORLD_GEN = {
  pineTrees: 90,
  basaltRocks: 34,
  berryBushes: 26,
  reedBeds: 30,
  resinPines: 14,
  heatherPatches: 160,
  bogPools: 9,
  campX: WORLD_W / 2,
  campY: WORLD_H / 2,
};

export const RESOURCE = {
  pine: { kind: 'pine', name: 'Pine Timber', yields: 'timber', amount: 2, hp: 3 },
  basalt: { kind: 'basalt', name: 'Basalt Flint', yields: 'flint', amount: 2, hp: 3 },
  berry: { kind: 'berry', name: 'Ember-Berry', yields: 'berries', amount: 3, hp: 2 },
  reed: { kind: 'reed', name: 'Bog-Reed', yields: 'reeds', amount: 2, hp: 2 },
  resin: { kind: 'resin', name: 'Pine Resin', yields: 'resin', amount: 1, hp: 2 },
};

export const ITEMS = {
  timber: { name: 'Pine Timber', color: '#a9805a', icon: 'timber' },
  flint: { name: 'Basalt Flint', color: '#8d929e', icon: 'flint' },
  berries: { name: 'Ember-Berries', color: '#d95b43', icon: 'berries' },
  reeds: { name: 'Bog-Reeds', color: '#7ba05b', icon: 'reeds' },
  resin: { name: 'Pine Resin', color: '#e0a83c', icon: 'resin' },
  meat: { name: 'Boar Meat', color: '#b06a5e', icon: 'meat' },
  spear: { name: 'Flint Spear', color: '#c9c2b4', icon: 'spear' },
  torch: { name: 'Pine Torch', color: '#e8b64c', icon: 'torch' },
};
export const HOTBAR = ['timber', 'flint', 'berries', 'reeds', 'resin', 'meat', 'spear', 'torch'];

// Crafting recipes: what the field journal offers, and what each one costs.
// Every recipe is a trade-off: the same Timber feeds the fire, the wall or the trap.
export const RECIPES = [
  { id: 'spear', name: 'Flint Spear', cost: { flint: 2, timber: 1 }, text: 'A flint head bound to pine. Space to thrust.' },
  { id: 'torch', name: 'Pine Torch', cost: { resin: 1, timber: 1 }, text: 'Resin-soaked pine. Carries the fire with you.' },
  { id: 'roast-berries', name: 'Roasted Ember-Berries', cost: { berries: 2, timber: 1 }, cook: true, text: 'Fire-roasted at the hearth. +34 Hunger, +8 Health.' },
  { id: 'roast-meat', name: 'Roasted Boar Meat', cost: { meat: 1, timber: 1 }, cook: true, text: 'Slow-roasted over coals. +34 Hunger, +8 Health.' },
  { id: 'campfire', name: 'Campfire', cost: { timber: 3, flint: 2 }, build: true, text: 'Stone ring, dry heart. Warmth, light, a place to roast.' },
  { id: 'palisade', name: 'Palisade', cost: { timber: 4 }, build: true, text: 'Sharpened pine wall. Wolves go around — or through you.' },
  { id: 'trap', name: 'Stake Trap', cost: { timber: 2, flint: 1 }, build: true, text: 'Buried stakes. A charging beast finds them first.' },
  { id: 'brazier', name: 'Brazier', cost: { timber: 2, flint: 2, resin: 1 }, build: true, text: 'A raised iron bowl of fire. Wide light, wide warmth.' },
  { id: 'lean-to', name: 'Lean-To', cost: { timber: 4, reeds: 2 }, build: true, text: 'Thatch roof on pine poles. Shelter halves the cold at night.' },
];

export const CREATURES = {
  // Rev 3: Day-1 damage tuned down ~30% so live play lands ~HP 78–88 at
  // Dusk and ~HP 58–74 during the Night Siege (was 20–36).
  // Rev 4: the wolf's bite cadence is 1.5 s (was 1.1 s) — a wolf that closes
  // during a long multi-day wait gets fewer bites in before the keeper's
  // spear answers, so a night siege ends at healthy HP, not 1 HP.
  boar: { name: 'Bristleboar', hp: 60, speed: 95, chargeSpeed: 230, damage: 8, radius: 20, active: 'day', drops: { meat: 2 } },
  wolf: { name: 'Cinderwolf', hp: 50, speed: 150, chargeSpeed: 265, damage: 11, radius: 17, active: 'dusk', attackCooldown: 1.5, drops: { meat: 1 } },
  lurker: { name: 'Bog-Lurker', hp: 80, speed: 60, chargeSpeed: 120, damage: 10, radius: 22, active: 'rain', drops: { meat: 1, reeds: 2 } },
  wisp: { name: 'Hollow Wisp', hp: 30, speed: 85, chargeSpeed: 140, damage: 7, radius: 13, active: 'night', drops: { resin: 1 } },
};

export const FIRE = { lightRadius: 260, warmthRadius: 200, brazierRadius: 340, torchRadius: 150 };
export const CAMPFIRE_FUEL_SECONDS = 240;
export const STORM_CHANCE_PER_DAY = 0.55;
// A storm day rains promptly: expected wait ~1.4 sim-seconds once the day
// phase begins, so a rainy daylight is a matter of minutes, not luck.
export const RAIN_START_PER_STEP = 0.012;
export const RAIN_STOP_PER_STEP = 0.002;
