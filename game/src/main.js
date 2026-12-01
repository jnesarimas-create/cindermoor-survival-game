// CINDERMOOR — boot and the one loop: input every frame, the world in fixed
// 1/60 s steps, the renderer painting what is there. Screens: title, play,
// paused, game over. Every frame on screen comes from real play on the
// curated seed — there is no staging mode, no posed scene, no stat override:
// the capture driver plays the game with real keys and a real mouse.
import { STEP, SEED_DEFAULT, PLAYER, VIEW_H, VIEW_W, WORLD_GEN } from './config.js';
import { createRandom } from './rng.js';
import { createWorld } from './world.js';
import { createEntities } from './creatures.js';
import { createPlayer, movePlayer } from './player.js';
import { createInventory } from './inventory.js';
import { createCrafting } from './crafting.js';
import { createGathering } from './gathering.js';
import { attack } from './combat.js';
import { createRenderer } from './renderer.js';
import { drawHUD, drawTitle, drawGameOver, drawPaused } from './hud.js';
import { ACTION, createInput } from './input.js';
import { createAudio } from './audio.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : SEED_DEFAULT;

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const random = createRandom(seed);
const world = createWorld(random);
const entities = createEntities(random);
const inventory = createInventory();
const audio = createAudio();
const crafting = createCrafting(inventory, world, audio);
const gathering = createGathering(world, inventory, audio);
const renderer = createRenderer(canvas);

const player = createPlayer(WORLD_GEN.campX, WORLD_GEN.campY + 40);
const game = { world, entities, player, inventory, crafting, random };

world.reset(seed);
renderer.paintGround(world, createRandom(seed));
entities.reset(player);

let simTime = 0;

function announce(message) { status.textContent = message; }

function runGame() {
  const input = createInput(canvas);
  let screen = 'title';
  let accumulator = 0;
  let last = performance.now();

  function startGame() {
    random.reset(seed);
    world.reset(seed);
    renderer.paintGround(world, createRandom(seed));
    entities.reset(player);
    const fresh = createPlayer(WORLD_GEN.campX, WORLD_GEN.campY + 40);
    Object.assign(player, fresh);
    game.player = player;
    const inv = createInventory();
    Object.assign(inventory.counts, inv.counts);
    crafting.journalOpen = false;
    crafting.buildMode = null;
    screen = 'play';
    announce('Playing. Gather by day, build before dusk.');
  }

  function journalClick(mx, my) {
    if (!crafting.journalOpen) return false;
    const dw = 300;
    const dx = 1280 - dw - 16;
    const dy = 150;
    if (mx < dx || mx > dx + dw || my < dy || my > dy + 46 + crafting.recipes().length * 64) return false;
    const index = Math.floor((my - (dy + 52)) / 64);
    const recipe = crafting.recipes()[index];
    if (!recipe) return true;
    // Build recipes arm the placement ghost and leave the journal open, so
    // the keeper can see the cost and the camp at the same time.
    if (!crafting.craft(recipe.id, player)) {
      world.addToast(`Not enough for ${recipe.name}.`);
    }
    return true;
  }

  function hotbarClick(mx, my) {
    const slotW = 62;
    const barW = slotW * 8 + 18;
    const barX = (1280 - barW) / 2;
    const barY = 800 - 78;
    if (mx < barX || mx > barX + barW || my < barY || my > barY + 62) return false;
    const index = Math.floor((mx - barX - 9) / slotW);
    if (index < 0 || index > 7) return false;
    player.selected = index;
    crafting.eatSelected(player, index);
    return true;
  }

  function handleActions() {
    const actions = input.takeActions();
    const hotbar = input.takeHotbar();
    if (hotbar >= 0) {
      player.selected = hotbar;
      crafting.eatSelected(player, hotbar);
    }
    if ((actions & (ACTION.CONFIRM | ACTION.ATTACK)) && (screen === 'title' || screen === 'over')) { audio.unlock(); startGame(); return; }
    if (screen !== 'play') {
      if (actions & ACTION.PAUSE && screen === 'paused') { screen = 'play'; announce('Playing.'); }
      return;
    }
    if (actions & ACTION.PAUSE) { screen = 'paused'; announce('Paused.'); return; }
    if (actions & ACTION.JOURNAL) { crafting.journalOpen = !crafting.journalOpen; return; }
    if (actions & ACTION.BUILD) { crafting.journalOpen = true; return; }
    if (actions & ACTION.PACE) {
      world.state.pace = world.state.pace === 1 ? 2 : 1;
      world.addToast(world.state.pace === 2 ? 'Pace 2× — the day runs twice as fast.' : 'Pace 1×.');
      return;
    }
    if (actions & ACTION.USE) {
      if (crafting.buildMode) { crafting.placeBuild(player); return; }
      if (world.fireAt(player.x, player.y)) {
        if (!crafting.cookAtFire(player)) crafting.stokeFire(player);
      } else {
        crafting.eatSelected(player, player.selected);
      }
      return;
    }
    if (actions & ACTION.GATHER) {
      gathering.start(player);
      return;
    }
    // A mouse click aims first: set the facing angle from the click point
    // BEFORE the thrust fires, so the spear goes where the player clicked.
    // (The queued ATTACK action from the same mousedown must not fire first
    // with the stale facing angle and spend the 0.45 s cooldown, or every
    // click-thrust would miss a target the keeper is not already facing.)
    if (input.takeClick()) {
      const m = input.mouse();
      if (journalClick(m.x, m.y)) return;
      if (hotbarClick(m.x, m.y)) return;
      if (crafting.buildMode) { crafting.placeBuild(player); return; }
      player.angle = Math.atan2(m.y - 400, m.x - 640);
      attack(player, entities.creatures, world, audio);
    }
    if (actions & ACTION.ATTACK) {
      if (crafting.buildMode) { crafting.placeBuild(player); return; }
      attack(player, entities.creatures, world, audio);
    }
  }

  function step() {
    const dir = input.direction();
    movePlayer(STEP, player, dir, world);
    gathering.tick(STEP, player);
    world.step(STEP);
    const events = entities.update(STEP, player, world, inventory, audio, (x, y) => crafting.shelterAt(x, y));
    if (events & 1) announce('A creature strikes you!');
    if (player.dead) {
      screen = 'over';
      announce(`The moor keeps you. You survived ${world.state.day} day.`);
    }
    simTime += STEP;
    audio.setWind(world.state.raining ? 0.9 : world.phase() === 3 ? 0.6 : 0.3);
    audio.setFire(world.fireAt(player.x, player.y) ? 1 : player.torchLit ? 0.5 : 0);
    audio.tick();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === 'play') {
      while (accumulator >= STEP && screen === 'play') {
        step();
        accumulator -= STEP;
      }
    } else if (screen === 'title') {
      while (accumulator >= STEP) {
        world.step(STEP);
        simTime += STEP;
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    const ctx = canvas.getContext('2d');
    renderer.draw(game, simTime);
    if (screen === 'title') drawTitle(ctx);
    else if (screen === 'over') { drawHUD(ctx, game, simTime); drawGameOver(ctx, game); }
    else if (screen === 'paused') { drawHUD(ctx, game, simTime); drawPaused(ctx); }
    else drawHUD(ctx, game, simTime);
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === 'play') { screen = 'paused'; announce('Paused.'); }
  });
  window.__debugState = () => ({
    screen, x: player.x, y: player.y, day: world.state.day, phase: world.phase(),
    health: player.health, hunger: player.hunger, warmth: player.warmth,
    timber: inventory.counts.timber, flint: inventory.counts.flint, spear: inventory.counts.spear,
    torch: inventory.counts.torch, torchLit: player.torchLit, berries: inventory.counts.berries,
    reeds: inventory.counts.reeds, resin: inventory.counts.resin, meat: inventory.counts.meat,
    creatures: entities.creatures.length,
    time: world.state.time, raining: world.state.raining, rainAmount: world.state.rainAmount, pace: world.state.pace,
    greenRows: crafting.recipes().filter((r) => inventory.canAfford(r.cost)).length,
    frostMist: world.phase() === 3 && !world.state.raining,
    stormToday: world.state.stormToday,
    journalOpen: crafting.journalOpen, buildMode: crafting.buildMode,
    gatherTarget: player.gatherTarget ? player.gatherTarget.kind : null,
    trapArmed: world.state.structures.some((s) => s.kind === 'trap' && s.armed),
    dead: player.dead,
  });
  // Read-only introspection for the capture driver: where things are, so real
  // keys and a real mouse can be driven at them. No state is changed here.
  window.__debugWorld = () => ({
    camp: { x: WORLD_GEN.campX, y: WORLD_GEN.campY },
    bogs: world.state.bogs.map((b) => ({ x: b.x, y: b.y, r: b.r })),
    resources: world.state.resources.map((r) => ({ kind: r.kind, x: r.x, y: r.y, hp: r.hp })),
    stumps: world.state.stumps.map((s) => ({ x: s.x, y: s.y })),
    creatures: entities.creatures.map((c) => ({ id: c.id, kind: c.kind, x: c.x, y: c.y, hp: c.hp, maxHp: c.maxHp, state: c.state, hitFlash: c.hitFlash })),
    structures: world.state.structures.map((s) => ({ kind: s.kind, x: s.x, y: s.y, armed: s.armed })),
  });

  announce('Cindermoor. Press Space or click to begin.');
  requestAnimationFrame(frame);
}

runGame();
