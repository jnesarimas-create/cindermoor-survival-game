// CINDERMOOR — Rev 5 capture driver. Serves game/ on an ephemeral port,
// smoke-tests real play (real keys, real movement), then captures the four
// screenshots by PLAYING the game with real keyboard and mouse inputs on the
// curated seed 4207 — no staging, no posed scenes, no stat overrides. Each
// shot is a scripted play session: gather with E, craft by clicking the
// field journal, light a torch with the hotbar, wait for the real phase and
// weather, close on a real wolf and thrust with a real click. Vitals, light
// and creatures are whatever real play produces.
//
// Usage: node scripts/capture-shots.mjs [--run <tag>] [--quality 88]
// Writes screenshots/<name>.jpg and prints a JSON summary to stdout.
import { createReadStream, statSync, readFileSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '..');
const gameDir = join(root, 'game');
const shotsDir = join(root, 'screenshots');
const args = process.argv.slice(2);
const qualityIndex = args.indexOf('--quality');
const quality = qualityIndex === -1 ? 88 : Number(args[qualityIndex + 1]) || 88;
const runIndex = args.indexOf('--run');
const runTag = runIndex === -1 ? '' : args[runIndex + 1];

const require = createRequire(import.meta.url);
const { chromium } = require('/home/hatch/workspace/cindermoor-tools/node_modules/playwright-core/index.js');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
};

const CAMP = { x: 1800, y: 1300 };
const BRAZIER_POS = { x: CAMP.x + 200, y: CAMP.y + 40 };
const JOURNAL_X = 1114;
const rowY = (index) => 202 + index * 64 + 28;

function serve() {
  return new Promise((resolveListen) => {
    const server = createServer((request, response) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      let pathname;
      try { pathname = decodeURIComponent(url.pathname); } catch { response.writeHead(400).end('bad request'); return; }
      if (pathname.endsWith('/')) pathname += 'index.html';
      if (pathname === '/favicon.ico') { response.writeHead(204).end(); return; }
      const file = resolve(join(gameDir, normalize(pathname)));
      if (file !== gameDir && !file.startsWith(gameDir + sep)) { response.writeHead(403).end('forbidden'); return; }
      let size;
      try { const s = statSync(file); if (!s.isFile()) throw new Error('not a file'); size = s.size; }
      catch { response.writeHead(404).end('not found'); return; }
      response.writeHead(200, { 'content-type': MIME[extname(file).toLowerCase()] ?? 'application/octet-stream', 'content-length': size, 'cache-control': 'no-store' });
      createReadStream(file).pipe(response);
    });
    server.listen(0, '127.0.0.1', () => resolveListen(server));
  });
}

const shots = JSON.parse(readFileSync(join(root, 'shots.json'), 'utf8'));

const server = await serve();
const port = server.address().port;
const base = `http://127.0.0.1:${port}`;
const errors = [];
const results = { run: runTag || new Date().toISOString(), base, shots: [] };

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// --- Driver helpers: all state comes from the game's debug hooks, all action
// goes through real keys and a real mouse. ---------------------------------
async function state(page) { return page.evaluate(() => window.__debugState()); }
async function world(page) { return page.evaluate(() => window.__debugWorld()); }

function isDry(s) {
  return !s.raining && (s.rainAmount ?? 0) < 0.15;
}

async function setPace(page, target) {
  let s = await state(page);
  if (s.pace !== target) {
    await page.keyboard.press('KeyT');
    await sleep(200);
    s = await state(page);
  }
  return s;
}

async function waitFor(page, fn, timeoutMs, label, defendFn = defend) {
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await state(page);
    if (last.dead) throw new Error(`player died while waiting for ${label}`);
    if (fn(last)) return last;
    await eatIfHungry(page);
    await defendFn(page);
    await sleep(150);
  }
  throw new Error(`timeout waiting for ${label} (last: ${JSON.stringify(last)})`);
}

async function eatIfHungry(page) {
  const s = await state(page);
  if (s.hunger < 45 && s.berries > 0) {
    await page.keyboard.press('Digit3');
    await sleep(250);
  } else if (
    s.hunger < 45
    && s.berries <= 0
    && s.meat > 0
    && Math.hypot(s.x - CAMP.x, s.y - CAMP.y) <= 155
  ) {
    // Only press KeyF near the campfire: away from fire, KeyF invokes
    // eatSelected() and can accidentally light a held torch if slot 8 was
    // previously selected.
    await page.keyboard.press('KeyF');
    await sleep(250);
  }
}

// Near-hearth roast healer: KeyF by the campfire restores +34 Hunger and
// +8 Health even at full hunger. Prefers meat dropped by kills; keeps a
// berry reserve unless health or hunger drops critically low. Optional
// `maxHp` prevents shot01 from overshooting the 78-92 HP shutter band.
async function healAtHearth(page, minHp = 82, minHunger = 70, reserveBerries = 2, maxHp = 100) {
  for (let i = 0; i < 4; i += 1) {
    const s = await state(page);
    if (s.dead || s.screen !== 'play') return s;
    if (Math.hypot(s.x - CAMP.x, s.y - CAMP.y) > 155) return s;
    if (s.health >= minHp && s.hunger >= minHunger) return s;
    const canRoast = (
      s.meat > 0
      || s.berries > reserveBerries
      || (s.health < 55 && s.berries > 0)
      || (s.hunger < 45 && s.berries > 0)
    );
    if (canRoast && (s.health + 8 <= maxHp || s.hunger < 45)) {
      await page.keyboard.press('KeyF');
      await sleep(350);
      continue;
    }
    if (s.berries > reserveBerries && s.health + 4 <= maxHp && (s.health < minHp || s.hunger < minHunger)) {
      await page.keyboard.press('Digit3');
      await sleep(250);
      continue;
    }
    return s;
  }
  return state(page);
}

// Wait out multi-day transitions safely INSIDE the campfire's 260 px
// firelight (warmth stays 100, night creatures stay out of firelight, and
// KeyF roasting heals chip damage). Optional `burnMeat` lets shot03 roast
// away kill-dropped meat overnight so dry dawn starts with 0 meat.
async function waitSafeAtHearth(
  page,
  fn,
  timeoutMs,
  label,
  { pace = 2, minHp = 82, maxHp = 100, reserveBerries = 2, standX = CAMP.x, standY = CAMP.y + 60, burnMeat = false } = {},
) {
  await walkTo(page, standX, standY, 20000, 40, defendFocus);
  await setPace(page, pace);
  const deadline = Date.now() + timeoutMs;
  let last = null;
  while (Date.now() < deadline) {
    last = await state(page);
    if (last.dead) throw new Error(`player died while waiting for ${label}`);
    if (fn(last)) return last;
    if (Math.hypot(last.x - standX, last.y - standY) > 110) {
      try { await walkTo(page, standX, standY, 4000, 40, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
    }
    if (burnMeat && last.meat > 0 && Math.hypot(last.x - CAMP.x, last.y - CAMP.y) <= 155) {
      await page.keyboard.press('KeyF');
      await sleep(280);
    }
    await healAtHearth(page, minHp, 65, reserveBerries, maxHp);
    await eatIfHungry(page);
    await defendFocus(page);
    await sleep(120);
  }
  throw new Error(`timeout waiting for ${label} (last: ${JSON.stringify(last)})`);
}

// If a creature is on top of the keeper, thrust at it: aim with a real mouse
// click at its screen position (the click aims and attacks). Keeps the
// keeper alive through the unarmed gather phase. `range` is the distance
// that counts as "on top": 75 px normally, 55 px when the driver is timing
// a creature's approach and must not knock it back early.
let lastDefendAt = 0;
async function defend(page, range = 75) {
  const now = Date.now();
  if (now - lastDefendAt < 250) return;
  lastDefendAt = now;
  const w = await world(page);
  const s = await state(page);
  // Never click on the title or game-over screens: a click there would
  // restart the game and the driver would play on obliviously.
  if (s.dead || s.screen !== 'play') return;
  const near = w.creatures
    .map((c) => ({ c, d: Math.hypot(c.x - s.x, c.y - s.y) }))
    .filter(({ d }) => d < range)
    .sort((a, b) => a.d - b.d)[0];
  if (!near) return;
  const camX = Math.max(0, Math.min(2320, s.x - 640));
  const camY = Math.max(0, Math.min(1800, s.y - 400));
  await page.mouse.click(near.c.x - camX, near.c.y - camY);
  await sleep(120);
}

// Focused spear defense: keep thrusting the SAME creature until it dies
// instead of spreading thrusts across whoever is nearest. Optional `opts`
// lets shot01/shot04 exclude a target creature (`skipId`) or tighten range.
let focusTargetId = null;
async function defendFocus(page, opts = {}) {
  const maxRange = opts.maxRange ?? 100;
  const skipId = opts.skipId ?? null;
  const w = await world(page);
  const s = await state(page);
  if (s.dead || s.screen !== 'play' || s.journalOpen || s.buildMode !== null) return;
  let target = null;
  if (focusTargetId !== null && focusTargetId !== skipId) {
    target = w.creatures.find((c) => c.id === focusTargetId) || null;
    if (target && Math.hypot(target.x - s.x, target.y - s.y) > maxRange + 10) { target = null; focusTargetId = null; }
  }
  if (!target) {
    const near = w.creatures
      .filter((c) => c.id !== skipId)
      .map((c) => ({ c, d: Math.hypot(c.x - s.x, c.y - s.y) }))
      .filter(({ d }) => d < maxRange)
      .sort((a, b) => a.d - b.d)[0];
    if (!near) return;
    target = near.c;
    focusTargetId = target.id;
  }
  const camX = Math.max(0, Math.min(2320, s.x - 640));
  const camY = Math.max(0, Math.min(1800, s.y - 400));
  await page.mouse.click(target.x - camX, target.y - camY);
}

function inBog(w, x, y) {
  return w.bogs.some((b) => Math.hypot(x - b.x, y - b.y) < b.r * 0.95);
}

function wispVisible(w, px, py, minD = 120, maxD = 480) {
  const camX = Math.max(0, Math.min(2320, px - 640));
  const camY = Math.max(0, Math.min(1800, py - 400));
  return w.creatures.find((c) => c.kind === 'wisp'
    && Math.hypot(c.x - px, c.y - py) >= minD
    && Math.hypot(c.x - px, c.y - py) <= maxD
    && c.x - camX >= 55 && c.x - camX <= 1225
    && c.y - camY >= 55 && c.y - camY <= 745) || null;
}

// Rev 5: true when no edge-clipped creature sits within `margin` px (default
// 55 px, shrunk from 150 px so it no longer collides with the 320 px
// campClear ring while still blocking sliced-off border sprites).
function borderClear(w, s, margin = 55) {
  const camX = Math.max(0, Math.min(2320, s.x - 640));
  const camY = Math.max(0, Math.min(1800, s.y - 400));
  return !w.creatures.some((c) => {
    const sx = c.x - camX;
    const sy = c.y - camY;
    if (sx < -25 || sx > 1305 || sy < -25 || sy > 825) return false;
    return sx < margin || sx > 1280 - margin || sy < margin || sy > 800 - margin;
  });
}

function borderIntruder(w, s, margin = 55) {
  const camX = Math.max(0, Math.min(2320, s.x - 640));
  const camY = Math.max(0, Math.min(1800, s.y - 400));
  return w.creatures
    .map((c) => ({ c, sx: c.x - camX, sy: c.y - camY, d: Math.hypot(c.x - s.x, c.y - s.y) }))
    .filter(({ sx, sy }) => (
      sx >= -25 && sx <= 1305 && sy >= -25 && sy <= 825
      && (sx < margin || sx > 1280 - margin || sy < margin || sy > 800 - margin)
    ))
    .sort((a, b) => a.d - b.d)[0] || null;
}

function steeringKeys(dx, dy, dead) {
  const want = new Set();
  if (dx > dead) want.add('KeyD');
  else if (dx < -dead) want.add('KeyA');
  if (dy > dead) want.add('KeyS');
  else if (dy < -dead) want.add('KeyW');
  if (want.size === 0) {
    if (Math.abs(dx) >= Math.abs(dy)) want.add(dx >= 0 ? 'KeyD' : 'KeyA');
    else want.add(dy >= 0 ? 'KeyS' : 'KeyW');
  }
  return want;
}

function jogKeys(jog, dx, dy) {
  const want = new Set();
  const mode = jog % 4;
  if (mode === 0) { want.add('KeyA'); want.add(dy >= 0 ? 'KeyS' : 'KeyW'); }
  else if (mode === 1) { want.add('KeyD'); want.add(dy >= 0 ? 'KeyS' : 'KeyW'); }
  else if (mode === 2) { want.add(dx >= 0 ? 'KeyD' : 'KeyA'); want.add('KeyW'); }
  else { want.add(dx >= 0 ? 'KeyD' : 'KeyA'); want.add('KeyS'); }
  return want;
}

// Walk to (x, y) with real held keys, steering every 150 ms. Stops within
// `arrive` px. Throws on timeout or death.
async function walkTo(page, x, y, timeoutMs = 20000, arrive = 55, defendFn = defend) {
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of [...want]) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  const dead = Math.min(24, Math.max(5, Math.floor(arrive * 0.5)));
  const deadline = Date.now() + timeoutMs;
  let lastPos = null;
  let lastMoveAt = Date.now();
  let jog = 0;
  let jogUntil = 0;
  let activeJog = null;
  try {
    while (Date.now() < deadline) {
      const s = await state(page);
      if (s.dead) throw new Error('player died while walking');
      const dx = x - s.x;
      const dy = y - s.y;
      const dist = Math.hypot(dx, dy);
      if (dist < arrive) return s;
      const now = Date.now();
      if (lastPos && Math.hypot(s.x - lastPos.x, s.y - lastPos.y) > 6) lastMoveAt = now;
      lastPos = { x: s.x, y: s.y };
      let want;
      if (now < jogUntil && activeJog) {
        want = activeJog;
      } else if (now - lastMoveAt > 1500) {
        activeJog = jogKeys(jog, dx, dy);
        jog += 1;
        jogUntil = now + 450;
        lastMoveAt = now;
        want = activeJog;
      } else {
        want = steeringKeys(dx, dy, dead);
      }
      await setKeys(want);
      await eatIfHungry(page);
      await defendFn(page);
      await sleep(150);
    }
    throw new Error(`walkTo timeout (${x}, ${y})`);
  } finally {
    for (const k of [...held]) await page.keyboard.up(k);
  }
}

// Nudge the keeper a few px toward (x, y) with real keys — just enough to
// set the facing angle without closing the distance or attacking.
async function nudgeToward(page, x, y, durationMs = 60) {
  const s = await state(page);
  const dx = x - s.x;
  const dy = y - s.y;
  const keys = [];
  if (dx > 20) keys.push('KeyD');
  else if (dx < -20) keys.push('KeyA');
  if (dy > 20) keys.push('KeyS');
  else if (dy < -20) keys.push('KeyW');
  if (!keys.length) return;
  for (const k of keys) await page.keyboard.down(k);
  await sleep(durationMs);
  for (const k of keys) await page.keyboard.up(k);
}

// Walk to (x, y) without defending or eating: used when timing a creature's
// approach or lining up a quiet facing angle. Uses dynamic deadband +
// sideways stuck-jog so tight `arrive` thresholds never stall.
async function walkToQuiet(page, x, y, timeoutMs = 8000, arrive = 40) {
  const held = new Set();
  const setKeys = async (want) => {
    for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
    for (const k of [...want]) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
  };
  const dead = Math.min(24, Math.max(5, Math.floor(arrive * 0.5)));
  const deadline = Date.now() + timeoutMs;
  let lastPos = null;
  let lastMoveAt = Date.now();
  let jog = 0;
  let jogUntil = 0;
  let activeJog = null;
  try {
    while (Date.now() < deadline) {
      const s = await state(page);
      if (s.dead) throw new Error('player died while walking');
      const dx = x - s.x;
      const dy = y - s.y;
      if (Math.hypot(dx, dy) < arrive) return s;
      const now = Date.now();
      if (lastPos && Math.hypot(s.x - lastPos.x, s.y - lastPos.y) > 5) lastMoveAt = now;
      lastPos = { x: s.x, y: s.y };
      let want;
      if (now < jogUntil && activeJog) {
        want = activeJog;
      } else if (now - lastMoveAt > 1200) {
        activeJog = jogKeys(jog, dx, dy);
        jog += 1;
        jogUntil = now + 450;
        lastMoveAt = now;
        want = activeJog;
      } else {
        want = steeringKeys(dx, dy, dead);
      }
      await setKeys(want);
      await sleep(110);
    }
    throw new Error(`walkToQuiet timeout (${x}, ${y})`);
  } finally {
    for (const k of [...held]) await page.keyboard.up(k);
  }
}

// One E channel on the resource already in reach: press E, wait for the
// channel to start, wait for it to finish.
async function runChannel(page, kind, defendRange = 75) {
  await page.keyboard.press('KeyE');
  await sleep(250);
  let s = await state(page);
  if (s.gatherTarget !== kind) {
    await page.keyboard.press('KeyE');
    await sleep(250);
    s = await state(page);
    if (s.gatherTarget !== kind) {
      const w = await world(page);
      const near = w.resources
        .map((r) => ({ r, d: Math.hypot(r.x - s.x, r.y - s.y) }))
        .sort((a, b) => a.d - b.d).slice(0, 3)
        .map(({ r, d }) => `${r.kind}@${Math.round(d)}px`).join(', ');
      throw new Error(`gather did not start on ${kind} (target=${s.gatherTarget}, nearest: ${near})`);
    }
  }
  const deadline = Date.now() + 6000;
  while (Date.now() < deadline) {
    s = await state(page);
    if (s.dead) throw new Error('player died mid-channel');
    if (s.gatherTarget === null) return s;
    await defend(page, defendRange);
    await sleep(120);
  }
  throw new Error('channel did not finish');
}

// Gather the nearest node of `kind` near (nearX, nearY) until it is spent.
// Deprioritises nodes within 150 px of the stake trap (CAMP.x+150, CAMP.y+80)
// and falls back to the second candidate if the first node fails to start.
async function gatherNode(page, kind, nearX, nearY, countKey) {
  const w = await world(page);
  const cands = w.resources.filter((r) => r.kind === kind)
    .sort((a, b) => {
      const trapA = Math.hypot(a.x - (CAMP.x + 150), a.y - (CAMP.y + 80)) < 150 ? 1000 : 0;
      const trapB = Math.hypot(b.x - (CAMP.x + 150), b.y - (CAMP.y + 80)) < 150 ? 1000 : 0;
      return (trapA + Math.hypot(a.x - nearX, a.y - nearY)) - (trapB + Math.hypot(b.x - nearX, b.y - nearY));
    });
  if (!cands.length) throw new Error(`no ${kind} resource found`);
  let lastErr = null;
  for (const target of cands.slice(0, 2)) {
    try {
      await walkTo(page, target.x, target.y, 25000, 55, defendFocus);
      const before = (await state(page))[countKey];
      for (let ch = 0; ch < 5; ch += 1) {
        await page.keyboard.press('KeyE');
        await sleep(250);
        let s = await state(page);
        if (s.gatherTarget !== kind) {
          await walkTo(page, target.x, target.y, 8000, 35, defendFocus);
          await page.keyboard.press('KeyE');
          await sleep(250);
          s = await state(page);
          if (s.gatherTarget !== kind) throw new Error(`gather did not start on ${kind}`);
        }
        const deadline = Date.now() + 15000;
        while (Date.now() < deadline) {
          s = await state(page);
          if (s.dead) throw new Error('player died mid-gather');
          if (s.gatherTarget === null) break;
          await defendFocus(page);
          await sleep(150);
        }
        s = await state(page);
        if (s[countKey] > before) return s[countKey];
        const w2 = await world(page);
        if (!w2.resources.some((r) => r.kind === kind && Math.hypot(r.x - target.x, r.y - target.y) < 5)) {
          throw new Error(`gather ${kind}: node spent with no yield`);
        }
      }
      throw new Error(`gather ${kind}: node not spent after 5 channels`);
    } catch (e) {
      if (/player died/.test(e.message)) throw e;
      lastErr = e;
    }
  }
  throw lastErr;
}

// State-safe journal open/close: check `journalOpen` before pressing KeyC so
// a missed or extra toggle can never desync subsequent craftRecipe clicks.
async function openJournal(page) {
  let s = await state(page);
  for (let i = 0; i < 4 && !s.journalOpen; i += 1) {
    await page.keyboard.press('KeyC');
    await sleep(280);
    s = await state(page);
  }
  if (!s.journalOpen) throw new Error('failed to open journal');
  return s;
}

async function closeJournal(page) {
  let s = await state(page);
  for (let i = 0; i < 4 && s.journalOpen; i += 1) {
    await page.keyboard.press('KeyC');
    await sleep(250);
    s = await state(page);
  }
  return s;
}

// Cancel an armed build ghost WITHOUT pressing Escape (Escape pauses the
// simulation loop and froze rev5i at t=0.539). Uses right-click on the
// canvas (retrying after closing the journal if open), then hotbar Digit1.
async function cancelBuildMode(page) {
  let s = await state(page);
  if (s.buildMode === null) return s;
  await page.mouse.click(640, 400, { button: 'right' });
  await sleep(180);
  s = await state(page);
  if (s.buildMode === null) return s;
  if (s.journalOpen) {
    await closeJournal(page);
    await page.mouse.click(640, 400, { button: 'right' });
    await sleep(180);
    s = await state(page);
    if (s.buildMode === null) return s;
  }
  await page.keyboard.press('Digit1');
  await sleep(180);
  return state(page);
}

async function craftRecipe(page, index, { keepOpen = false, expectBuild = false } = {}) {
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const sOpen = await openJournal(page);
    if (!sOpen.journalOpen) continue;
    await page.mouse.click(JOURNAL_X, rowY(index));
    await sleep(350);
    const sAfter = await state(page);
    if (!expectBuild || sAfter.buildMode !== null) {
      if (!keepOpen) await closeJournal(page);
      return state(page);
    }
    console.log(`craftRecipe(${index}): buildMode remained null, retrying (${attempt + 1}/3)`);
  }
  if (!keepOpen) await closeJournal(page);
  return state(page);
}

// The spear: gather basalt/pine if needed, then click the spear recipe.
async function ensureSpear(page) {
  let s = await state(page);
  if (s.spear >= 1) return s;
  if (s.flint < 2) await gatherNode(page, 'basalt', CAMP.x - 100, CAMP.y, 'flint');
  s = await state(page);
  if (s.timber < 1) await gatherNode(page, 'pine', CAMP.x - 100, CAMP.y, 'timber');
  await craftRecipe(page, 0);
  s = await state(page);
  if (s.spear < 1) throw new Error('spear craft failed');
  return s;
}

// The torch CANNOT be extinguished (run-2 finding): Digit8 LIGHTS a torch
// (handleActions -> eatSelected consumes it, 120 s fuel) and does nothing
// while one is lit — the game has no extinguish path. This is a pure state
// check; never press Digit8 except for the one intentional light.
async function extinguishTorchIfLit(page) {
  const s = await state(page);
  if (s.torchLit) console.log(`shot04: torch lit (cannot extinguish; burns out in <=120s), warmth=${Math.round(s.warmth)}`);
  return s;
}

// The torch, crafted but NOT lit: shot 04 lights it only at the fight, so
// the frost-mist wait can pull Warmth down first.
async function ensureTorchCrafted(page, nearX = CAMP.x - 360, nearY = CAMP.y) {
  let s = await state(page);
  if (s.torch >= 1 || s.torchLit) return s;
  if (s.resin < 1) await gatherNode(page, 'resin', nearX, nearY, 'resin');
  s = await state(page);
  if (s.timber < 1) await gatherNode(page, 'pine', nearX, nearY, 'timber');
  await craftRecipe(page, 1);
  s = await state(page);
  if (s.torch < 1) throw new Error('torch craft failed');
  return s;
}

const KIND_FOR_KEY = { timber: 'pine', flint: 'basalt', resin: 'resin', reeds: 'reed', berries: 'berry' };
async function gatherTargets(page, targets, nearX, nearY, deadlineMs = 150000) {
  const deadline = Date.now() + deadlineMs;
  let rounds = 0;
  while (Date.now() < deadline) {
    const s = await state(page);
    if (s.dead) throw new Error('player died gathering');
    // Check completion FIRST so we never stall warming up after all targets
    // are already collected.
    const need = Object.entries(targets).filter(([key, want]) => (s[key] ?? 0) < want);
    if (need.length === 0) return s;

    if (s.health < 45 && s.berries > 0) {
      await page.keyboard.press('Digit3');
      await sleep(220);
      continue;
    }
    if (s.health < 58 && s.meat > 0) {
      await walkTo(page, CAMP.x, CAMP.y + 55, 15000, 40, defendFocus);
      await healAtHearth(page, 85, 70, 2);
      continue;
    }
    if (s.health < 58 && s.berries > 2) {
      await page.keyboard.press('Digit3');
      await sleep(220);
      continue;
    }
    if (s.health < 50) {
      await walkTo(page, CAMP.x, CAMP.y + 55, 15000, 40, defendFocus);
      await healAtHearth(page, 80, 65, 2);
      continue;
    }
    if (s.warmth < 42) {
      await walkTo(page, CAMP.x, CAMP.y + 55, 15000, 40, defendFocus);
      await healAtHearth(page, 80, 65, 2);
      const warmTimeout = Math.min(60000, Math.max(25000, deadline - Date.now()));
      await waitFor(
        page,
        (s2) => s2.warmth >= 70,
        warmTimeout,
        'warm up',
        async (p) => {
          await healAtHearth(p, 80, 65, 2);
          await defendFocus(p);
        },
      );
      continue;
    }
    const [key] = need[0];
    await gatherNode(page, KIND_FOR_KEY[key], nearX, nearY, key);
    rounds += 1;
    if (rounds > 36) throw new Error('gatherTargets: too many rounds');
  }
  throw new Error('gatherTargets: deadline');
}

// Top the keeper's hunger up toward 80 at the hearth and mend toward 90 HP.
// Optional `reserveBerries` protects shot03's journal berry rows from decay.
async function topUpHunger(page, reserveBerries = 0) {
  for (let i = 0; i < 6; i += 1) {
    const s = await state(page);
    if (s.dead) return s;
    if (s.hunger >= 80 && s.health >= 90) return s;
    if (
      s.meat > 0
      || s.berries > reserveBerries
      || (s.health < 55 && s.berries > 0)
      || (s.hunger < 45 && s.berries > 0)
    ) {
      await page.keyboard.press('KeyF');
      await sleep(500);
      continue;
    }
    return s;
  }
  return state(page);
}

// Shot-01 hearth top-up: mend toward the upper 88-92 HP part of the 78-92
// band without overshooting past 92 HP (roast adds +8 HP, raw berry +4 HP),
// so a single -11 HP bite during the ~400 ms screenshot stays inside 78-92.
async function topUpShot01(page) {
  for (let i = 0; i < 6; i += 1) {
    const s = await state(page);
    if (s.dead) return s;
    if (s.health >= 88 && s.hunger >= 75) return s;
    if (Math.hypot(s.x - CAMP.x, s.y - CAMP.y) <= 155 && s.health <= 84 && (s.meat > 0 || s.berries > 4)) {
      await page.keyboard.press('KeyF');
      await sleep(450);
      continue;
    }
    if (s.berries > 0 && s.health <= 88 && (s.health < 88 || s.hunger < 75)) {
      await page.keyboard.press('Digit3');
      await sleep(250);
      continue;
    }
    return s;
  }
  return state(page);
}

// Place the Brazier 90 px east of the keeper's stand point -> ~200 px east
// of the hearth.
async function placeBrazier(page) {
  await closeJournal(page);
  await walkTo(page, CAMP.x + 20, CAMP.y + 40, 15000, 40, defendFocus);
  await walkTo(page, CAMP.x + 110, CAMP.y + 40, 8000, 30, defendFocus);
  const sArmed = await craftRecipe(page, 7, { expectBuild: true }); // Brazier
  if (sArmed.buildMode === null) throw new Error('brazier buildMode did not arm');
  await page.mouse.click(700, 400);
  await sleep(400);
  const s = await state(page);
  if (s.buildMode !== null) throw new Error('brazier did not place');
  const w = await world(page);
  if (!w.structures.some((st) => st.kind === 'brazier')) throw new Error('no brazier in the world after placing');
  return s;
}

// Place the Lean-To north of the keeper's stand point (approaching from
// south so the keeper faces north). Uses state-safe craftRecipe and verifies
// buildMode armed before clicking, trying small screen offsets if blocked.
async function placeLeanTo(page) {
  let lastErr = null;
  const clickOffsets = [
    [640, 300],
    [640, 285],
    [675, 305],
    [605, 305],
    [640, 325],
  ];
  for (let t = 0; t < 3; t += 1) {
    try {
      await cancelBuildMode(page);
      await closeJournal(page);
      await walkTo(page, CAMP.x - 90, CAMP.y + 400, 15000, 30, defendFocus);
      await walkTo(page, CAMP.x - 90, CAMP.y + 210, 15000, 30, defendFocus);
      const sArmed = await craftRecipe(page, 8, { expectBuild: true }); // Lean-To
      if (sArmed.buildMode === null) {
        throw new Error(`lean-to buildMode did not arm (timber=${sArmed.timber}, reeds=${sArmed.reeds}, journal=${sArmed.journalOpen})`);
      }
      for (const [cx, cy] of clickOffsets) {
        await page.mouse.click(cx, cy);
        await sleep(380);
        const s = await state(page);
        const w = await world(page);
        if (w.structures.some((st) => st.kind === 'lean-to')) return s;
        if (s.buildMode === null) break;
      }
      const sEnd = await state(page);
      if (sEnd.buildMode !== null) throw new Error('lean-to did not place');
      throw new Error('no lean-to in the world after placing');
    } catch (e) {
      lastErr = e;
      console.log(`placeLeanTo: try ${t + 1} failed: ${e.message}`);
      await cancelBuildMode(page);
      await closeJournal(page);
    }
  }
  throw lastErr;
}

async function startSession(page) {
  focusTargetId = null;
  await page.goto(`${base}/index.html?seed=4207`, { waitUntil: 'load' });
  await page.waitForFunction(() => typeof window.__debugState === 'function', null, { timeout: 10000 });
  await page.keyboard.press('Space');
  await sleep(400);
  const s = await state(page);
  if (s.screen !== 'play') throw new Error('game did not start on Space');
  await page.keyboard.press('KeyT'); // 2x pace
  await sleep(200);
  return s;
}

// --- The four shots, each a real play session. -----------------------------
async function shot01(page, snapShot) {
  await startSession(page);
  await setPace(page, 1);
  // Craft spear first so the keeper is armed through the whole build.
  await ensureSpear(page);
  await gatherTargets(page, { timber: 6, flint: 2, resin: 1, reeds: 2, berries: 12 }, CAMP.x, CAMP.y);
  await placeBrazier(page);
  await placeLeanTo(page);
  await walkTo(page, CAMP.x, CAMP.y + 60, 15000, 40, defendFocus);
  await topUpShot01(page);

  // SW gate-rim anchor: 233 px from campfire (safely inside the 75-260 px
  // shutter band with overshoot margin) and 385 px from the eastern brazier,
  // so an outward wolf at 105-145 px is past both firelights and stalks with
  // its lunge cone drawn instead of hovering fire-blocked in wander.
  const RIM_X = CAMP.x - 165;
  const RIM_Y = CAMP.y + 165;
  const RIM_R = 235;

  const pickDuskWolf = (w, s) => {
    const wolves = w.creatures.filter((c) => c.kind === 'wolf');
    if (!wolves.length) return null;
    return wolves
      .map((c) => {
        const d = Math.hypot(c.x - s.x, c.y - s.y);
        const brazierD = Math.hypot(c.x - BRAZIER_POS.x, c.y - BRAZIER_POS.y);
        const activeBonus = c.state === 'stalk' ? -220 : (c.state === 'charge' ? -160 : 0);
        const brazierPenalty = brazierD < 320 ? 220 : 0;
        return { c, score: d + activeBonus + brazierPenalty };
      })
      .sort((a, b) => a.score - b.score)[0].c;
  };

  // Up to 4 dusk windows (Day 2-5): seed 4207 can run storm-heavy dusks.
  for (let duskTry = 0; duskTry < 4; duskTry += 1) {
    const minDay = 2 + duskTry;
    if (duskTry > 0) {
      // Wait for morning daylight first; restock berries if running low so
      // the keeper never enters later dusks locked below 78 HP.
      await waitSafeAtHearth(
        page,
        (s2) => s2.day >= minDay && s2.phase === 1,
        240000,
        `day-${minDay} morning`,
        { pace: 2, minHp: 88, maxHp: 92, reserveBerries: 1 },
      );
      const sMorn = await state(page);
      if (sMorn.berries < 5 && sMorn.time < 0.34) {
        await setPace(page, 1);
        try { await gatherNode(page, 'berry', CAMP.x - 180, CAMP.y + 140, 'berries'); } catch (e) { if (/player died/.test(e.message)) throw e; }
      }
    }

    await waitSafeAtHearth(
      page,
      (s2) => s2.day >= minDay && (s2.phase === 2 || (s2.phase === 1 && s2.time >= 0.40)),
      240000,
      `day-${minDay} pre-dusk`,
      { pace: 2, minHp: 88, maxHp: 92, reserveBerries: 1 },
    );
    await setPace(page, 1);
    await topUpShot01(page);

    // Pre-dusk wolf lure (t = 0.40..0.50): bring a wolf near the SW camp rim
    // BEFORE dusk begins so the dusk window starts with an approaching stalker.
    const lureDeadline = Date.now() + 20000;
    while (Date.now() < lureDeadline) {
      const s = await state(page);
      if (s.dead) throw new Error('player died during pre-dusk lure');
      if (s.phase !== 1) break;
      const w = await world(page);
      const wolf = pickDuskWolf(w, s);
      const defendOthers = (p) => defendFocus(p, { maxRange: 90, skipId: wolf?.id ?? null });
      await eatIfHungry(page);
      await defendOthers(page);
      if (s.health >= 50 && s.health <= 88 && s.berries > 0) {
        await page.keyboard.press('Digit3');
        await sleep(200);
      }
      if (!wolf) {
        try { await walkTo(page, RIM_X, RIM_Y, 500, 30, defendOthers); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
        continue;
      }
      const d = Math.hypot(wolf.x - s.x, wolf.y - s.y);
      if (d < 78) {
        // If HP > 92, allow a single -11 HP bite to drop cleanly into 82-89
        // instead of entering dusk locked above the 78-92 HP gate.
        if (s.health <= 92 || wolf.hp <= 34) {
          const camX = Math.max(0, Math.min(2320, s.x - 640));
          const camY = Math.max(0, Math.min(1800, s.y - 400));
          await page.mouse.click(wolf.x - camX, wolf.y - camY);
        }
        await sleep(90);
        continue;
      }
      let tx = RIM_X;
      let ty = RIM_Y;
      if (d > 260 && (wolf.state === 'wander' || d > 340)) {
        const ux = (wolf.x - s.x) / d;
        const uy = (wolf.y - s.y) / d;
        tx = s.x + ux * Math.min(150, d - 200);
        ty = s.y + uy * Math.min(150, d - 200);
        const cl = Math.hypot(tx - CAMP.x, ty - CAMP.y);
        if (cl > 420) {
          tx = CAMP.x + ((tx - CAMP.x) / cl) * 420;
          ty = CAMP.y + ((ty - CAMP.y) / cl) * 420;
        }
      }
      if (inBog(w, tx, ty)) { tx = RIM_X; ty = RIM_Y; }
      try { await walkTo(page, tx, ty, 350, 30, defendOthers); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
    }

    // Wait briefly if pre-dusk loop finished just before phase 2.
    const sCheck = await state(page);
    if (sCheck.phase === 1) {
      await waitFor(page, (s2) => s2.phase !== 1, 20000, 'dusk start', defendFocus);
    }

    // DRY DUSK CAPTURE LOOP — tight reactive steering (35 ms when a stalker
    // closes inside 220 px), holds the 235 px gate rim while a wolf stalks,
    // and fires the shutter immediately without pre-snap sleep delays.
    const held = new Set();
    const setKeys = async (want) => {
      for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
      for (const k of [...want]) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
    };
    const releaseKeys = async () => setKeys(new Set());

    const canShutterState = (sCand, wolfState) => {
      if (sCand.time > 0.642) return false;
      if (wolfState === 'stalk') return sCand.health >= 78 && sCand.health <= 92;
      // On charge, only fire when HP has room for a -11 HP bite during the
      // ~400 ms screenshot to stay inside 78-92.
      if (wolfState === 'charge') return sCand.health >= 89 && sCand.health <= 92;
      return false;
    };

    const tryShutter = async (sCand, dCand, wolfState, wolfObj, wSnap) => {
      if (!canShutterState(sCand, wolfState)) {
        console.log(`shot01: shutter skipped (state=${wolfState}, hp=${sCand.health}, t=${sCand.time.toFixed(3)})`);
        return null;
      }
      if (wolfObj && wSnap) {
        const pineNear = wSnap.resources.some((r) => (r.kind === 'pine' || r.kind === 'resin') && Math.hypot(r.x - wolfObj.x, r.y - wolfObj.y) < 70);
        if (pineNear) {
          console.log('shot01: shutter skipped, pine within 70px of wolf');
          return null;
        }
      }
      const cand = { ...sCand, wolfDist: Math.round(dCand) };
      if (!snapShot) return cand;
      const cap = await snapShot(cand);
      if (
        cap.ok
        && cap.stateAfter
        && !cap.stateAfter.dead
        && cap.stateAfter.health >= 78
        && cap.stateAfter.health <= 92
        && (sCand.health - cap.stateAfter.health) <= 11
        && cap.stateAfter.phase === 2
        && isDry(cap.stateAfter)
      ) {
        return { ...cand, _captured: cap };
      }
      console.log(`shot01: shutter rejected (wolf=${Math.round(dCand)}px/${wolfState}, hp ${sCand.health}->${cap.stateAfter?.health}, phase=${cap.stateAfter?.phase}, dry=${cap.stateAfter ? isDry(cap.stateAfter) : false}), continuing dusk`);
      return null;
    };

    const deadline = Date.now() + 28000;
    let lastLog = 0;
    let lastFaceAt = 0;
    try {
      while (Date.now() < deadline) {
        const s = await state(page);
        if (s.dead) throw new Error('player died waiting for the wolf');
        if (s.phase !== 2) {
          console.log(`shot01: day ${s.day} dusk ended (phase ${s.phase}), rolling to next day`);
          break;
        }
        const dry = isDry(s);
        const w = await world(page);
        const wolf = pickDuskWolf(w, s);
        const defendOthers = (p) => defendFocus(p, { maxRange: 90, skipId: wolf?.id ?? null });
        await eatIfHungry(page);
        await defendOthers(page);

        const distNow = wolf ? Math.hypot(wolf.x - s.x, wolf.y - s.y) : 9999;
        // Climb back into 88-92 HP whenever below 78, or below 89 when the
        // wolf is not already right outside the shutter window.
        if (
          s.berries > 0
          && ((s.health >= 50 && s.health < 78) || (s.health >= 78 && s.health <= 88 && distNow > 170))
        ) {
          await page.keyboard.press('Digit3');
          await sleep(180);
          continue;
        }
        if (Date.now() - lastLog > 1000) {
          lastLog = Date.now();
          const wd = wolf ? `${Math.round(distNow)}px/${wolf.state}(hp=${Math.round(wolf.hp)})` : 'none';
          const cd = Math.round(Math.hypot(s.x - CAMP.x, s.y - CAMP.y));
          console.log(`shot01 dusk (day ${s.day}, storm=${s.stormToday}): hp=${s.health} hunger=${Math.round(s.hunger)} warmth=${Math.round(s.warmth)} campD=${cd} dry=${dry} wolves=${w.creatures.filter((c) => c.kind === 'wolf').length} nearest=${wd} t=${s.time.toFixed(3)}`);
        }
        if (!wolf) {
          await releaseKeys();
          await sleep(100);
          continue;
        }

        const dist = distNow;
        const campDist = Math.hypot(s.x - CAMP.x, s.y - CAMP.y);
        const minShutter = 105;
        const maxShutter = 145;
        const pineClear = !w.resources.some((r) => (r.kind === 'pine' || r.kind === 'resin') && Math.hypot(r.x - wolf.x, r.y - wolf.y) < 70);

        // Immediate shutter fire: prefer stalk (full 78-92 HP band), allow
        // charge only at 89-92 HP so a mid-screenshot bite stays in 78-92.
        if (
          dry
          && canShutterState(s, wolf.state)
          && dist >= minShutter && dist <= maxShutter
          && campDist >= 75 && campDist <= 260
          && pineClear
        ) {
          await releaseKeys();
          const landed = await tryShutter(s, dist, wolf.state, wolf, w);
          if (landed) return landed;
          continue;
        }

        // Close-range wolf (< 82 px): thrust to knock back / finish glued
        // wounded wolves. If HP > 92 and wolf is fresh, allow 1 bite to drop
        // HP into 82-89.
        if (dist < 82) {
          await releaseKeys();
          if (s.health <= 92 || wolf.hp <= 34) {
            const camX = Math.max(0, Math.min(2320, s.x - 640));
            const camY = Math.max(0, Math.min(1800, s.y - 400));
            await page.mouse.click(wolf.x - camX, wolf.y - camY);
          }
          await sleep(65);
          const s2 = await state(page);
          const w2 = await world(page);
          const wolf2 = w2.creatures.find((c) => c.id === wolf.id);
          if (wolf2) {
            const d2 = Math.hypot(wolf2.x - s2.x, wolf2.y - s2.y);
            const cd2 = Math.hypot(s2.x - CAMP.x, s2.y - CAMP.y);
            const pineClear2 = !w2.resources.some((r) => (r.kind === 'pine' || r.kind === 'resin') && Math.hypot(r.x - wolf2.x, r.y - wolf2.y) < 70);
            if (s2.phase === 2 && isDry(s2) && canShutterState(s2, wolf2.state) && d2 >= 105 && d2 <= 145 && cd2 >= 75 && cd2 <= 260 && pineClear2) {
              const landed = await tryShutter(s2, d2, wolf2.state, wolf2, w2);
              if (landed) return landed;
            }
          }
          continue;
        }

        // Compute reactive steering target.
        let tx = RIM_X;
        let ty = RIM_Y;
        let holdStill = false;

        if (!dry) {
          if (s.time >= 0.645) {
            tx = CAMP.x;
            ty = CAMP.y + 60;
          } else if (dist < 145) {
            const ux = (wolf.x - s.x) / (dist || 1);
            const uy = (wolf.y - s.y) / (dist || 1);
            tx = s.x - ux * 75;
            ty = s.y - uy * 75;
            const tl = Math.hypot(tx - CAMP.x, ty - CAMP.y);
            if (tl > RIM_R) { tx = CAMP.x + ((tx - CAMP.x) / tl) * RIM_R; ty = CAMP.y + ((ty - CAMP.y) / tl) * RIM_R; }
          }
        } else if (wolf.state === 'wander') {
          if (dist > 240) {
            // Pull aggro from a distant wanderer; step just outside 260 px
            // firelight (285-330 px) so the wolf actually transitions to stalk.
            const ux = (wolf.x - s.x) / dist;
            const uy = (wolf.y - s.y) / dist;
            tx = s.x + ux * Math.min(130, dist - 165);
            ty = s.y + uy * Math.min(130, dist - 165);
            const capR = dist > 340 ? 330 : 285;
            const tl = Math.hypot(tx - CAMP.x, ty - CAMP.y);
            if (tl > capR) { tx = CAMP.x + ((tx - CAMP.x) / tl) * capR; ty = CAMP.y + ((ty - CAMP.y) / tl) * capR; }
          } else {
            // Close fire-blocked wanderer: step just outside the 260 px
            // firelight rim (285 px from camp, clear of brazier) to break the
            // wander lock and trigger stalk; the campDist > 245 branch then
            // pulls the keeper straight back inside the 75-260 px gate.
            const wcX = wolf.x - CAMP.x;
            const wcY = wolf.y - CAMP.y;
            const wcD = Math.hypot(wcX, wcY) || 1;
            tx = CAMP.x + (wcX / wcD) * 285;
            ty = CAMP.y + (wcY / wcD) * 285;
            if (Math.hypot(tx - BRAZIER_POS.x, ty - BRAZIER_POS.y) < 330) {
              tx = CAMP.x - 202;
              ty = CAMP.y + 202;
            }
          }
        } else if (campDist > 245) {
          // Wolf is stalking while keeper is outside the gate rim: step
          // straight inward ONLY to the 235 px gate edge (not all the way to
          // camp centre) so the stalk stays live outside firelight.
          const cuX = (s.x - CAMP.x) / (campDist || 1);
          const cuY = (s.y - CAMP.y) / (campDist || 1);
          tx = CAMP.x + cuX * RIM_R;
          ty = CAMP.y + cuY * RIM_R;
        } else if (dist > 215) {
          // Wolf stalking > 215 px away: shift along the 235 px gate rim
          // toward the wolf's bearing while staying clear of the brazier.
          const wcX = wolf.x - CAMP.x;
          const wcY = wolf.y - CAMP.y;
          const wcD = Math.hypot(wcX, wcY) || 1;
          tx = CAMP.x + (wcX / wcD) * RIM_R;
          ty = CAMP.y + (wcY / wcD) * RIM_R;
          if (Math.hypot(tx - BRAZIER_POS.x, ty - BRAZIER_POS.y) < 330) {
            tx = RIM_X;
            ty = RIM_Y;
          }
        } else if (dist > maxShutter) {
          // Wolf is stalking/charging in 146-215 px and keeper is already in
          // the gate: HOLD steady so relative closing speed stays low and the
          // wolf glides cleanly across 145->105 px. Face the wolf once around
          // 175-210 px while there is plenty of distance.
          holdStill = true;
          if (dist >= 175 && Date.now() - lastFaceAt > 1200) {
            lastFaceAt = Date.now();
            await releaseKeys();
            await nudgeToward(page, wolf.x, wolf.y, 25);
          }
        } else {
          // Inside minShutter (82-104 px) or charge below 89 HP: back directly
          // away while staying inside the 75-240 px band.
          const ux = (wolf.x - s.x) / (dist || 1);
          const uy = (wolf.y - s.y) / (dist || 1);
          tx = s.x - ux * 70;
          ty = s.y - uy * 70;
          const tl = Math.hypot(tx - CAMP.x, ty - CAMP.y);
          if (tl > RIM_R) { tx = CAMP.x + ((tx - CAMP.x) / tl) * RIM_R; ty = CAMP.y + ((ty - CAMP.y) / tl) * RIM_R; }
          else if (tl < 85 && tl > 1) { tx = CAMP.x + ((tx - CAMP.x) / tl) * 85; ty = CAMP.y + ((ty - CAMP.y) / tl) * 85; }
        }

        if (holdStill) {
          await releaseKeys();
        } else {
          if (inBog(w, tx, ty)) { tx = RIM_X; ty = RIM_Y; }
          const dx = tx - s.x;
          const dy = ty - s.y;
          if (Math.hypot(dx, dy) < 14) {
            await releaseKeys();
          } else {
            await setKeys(steeringKeys(dx, dy, 10));
          }
        }

        const tickMs = (dry && (wolf.state === 'stalk' || wolf.state === 'charge') && dist <= 220) ? 35 : 75;
        await sleep(tickMs);
      }
    } finally {
      await releaseKeys();
    }
  }
  throw new Error('no wolf closed to 105-145 px during a dry dusk across 4 days');
}

async function shot02(page) {
  await startSession(page);
  // 1x pace: the day must last for the rain wait and the timed gather.
  await page.keyboard.press('KeyT');
  await sleep(200);
  // Rainy daylight: wait for a real rain burst in the day phase. On a
  // storm day the rain starts within ~2 sim-seconds of the day phase, so
  // this is either quick (storm day 1) or ~70 s (storm day 2).
  await waitFor(page, (s) => s.raining && s.phase === 1, 90000, 'rain in daylight');
  const rained = true;
  // Two pine attempts: the boar's approach is timed, not guaranteed.
  for (let pineTry = 0; pineTry < 2; pineTry += 1) {
    const w = await world(page);
    const s0 = await state(page);
    if (s0.dead) throw new Error('player died before the gather');
    if (s0.phase !== 1 || !s0.raining) throw new Error('rain or daylight ended before the gather');
    let pine = null;
    let bestScore = Infinity;
    for (const r of w.resources.filter((r) => r.kind === 'pine')) {
      const bogD = Math.min(...w.bogs.map((b) => Math.hypot(b.x - r.x, b.y - r.y) - b.r), 9999);
      const boarD = Math.min(...w.creatures.filter((c) => c.kind === 'boar').map((c) => Math.hypot(c.x - r.x, c.y - r.y)), 9999);
      if (bogD > 500 || boarD < 300 || boarD > 550) continue;
      const walkD = Math.hypot(r.x - s0.x, r.y - s0.y);
      // Rev 5: palisade-avoidance — with the camera centred on the keeper at
      // this pine, the palisade (1670,1210) lands on screen at (2310-px,
      // 1610-py); penalise pines that put it in the top-right danger zone
      // (x > 780, y < 180) where the DAY panel clips it. (Note: "shift
      // framing southwest" would push the palisade further up-right into the
      // panel — the goal is the opposite, so the penalty does the work.)
      const palX = 2310 - r.x;
      const palY = 1610 - r.y;
      const palPenalty = (palX > 780 && palY < 180) ? 600 : 0;
      const score = Math.abs(boarD - 425) + walkD * 0.3 + Math.abs(bogD - 300) * 0.2 + palPenalty;
      if (score < bestScore) { bestScore = score; pine = r; }
    }
    if (!pine) {
      for (const r of w.resources.filter((r) => r.kind === 'pine')) {
        const bogD = Math.min(...w.bogs.map((b) => Math.hypot(b.x - r.x, b.y - r.y) - b.r), 9999);
        if (bogD > 500) continue;
        const walkD = Math.hypot(r.x - s0.x, r.y - s0.y);
        const palX = 2310 - r.x;
        const palY = 1610 - r.y;
        const palPenalty = (palX > 780 && palY < 180) ? 600 : 0;
        const score = walkD + Math.abs(bogD - 300) * 0.2 + palPenalty;
        if (score < bestScore) { bestScore = score; pine = r; }
      }
    }
    if (!pine) throw new Error('no pine near a bog at all');
    await walkTo(page, pine.x, pine.y, 25000, 55);
    await runChannel(page, 'pine', 55);
    await runChannel(page, 'pine', 55);
    const w3 = await world(page);
    const s3 = await state(page);
    const boar = w3.creatures.filter((c) => c.kind === 'boar')
      .sort((a, b) => Math.hypot(a.x - s3.x, a.y - s3.y) - Math.hypot(b.x - s3.x, b.y - s3.y))[0];
    if (!boar) throw new Error('boar vanished mid-gather');
    const bd = Math.hypot(boar.x - pine.x, boar.y - pine.y) || 1;
    const ex = pine.x + ((boar.x - pine.x) / bd) * 70;
    const ey = pine.y + ((boar.y - pine.y) / bd) * 70;
    try { await walkToQuiet(page, ex, ey, 4000, 25); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
    const wT = await world(page);
    const sT = await state(page);
    const boarNear = wT.creatures.filter((c) => c.kind === 'boar')
      .map((c) => ({ c, d: Math.hypot(c.x - sT.x, c.y - sT.y) }))
      .sort((a, b) => a.d - b.d)[0];
    if (boarNear && boarNear.d < 80) {
      const camX = Math.max(0, Math.min(2320, sT.x - 640));
      const camY = Math.max(0, Math.min(1800, sT.y - 400));
      await page.mouse.click(boarNear.c.x - camX, boarNear.c.y - camY);
      await sleep(150);
    }
    const before = (await state(page)).timber;
    await page.keyboard.press('KeyE');
    await sleep(200);
    const s5 = await state(page);
    if (s5.gatherTarget !== 'pine') throw new Error('final gather did not start');
    const wD = await world(page);
    const boarD = wD.creatures.filter((c) => c.kind === 'boar')
      .sort((a, b) => Math.hypot(a.x - s5.x, a.y - s5.y) - Math.hypot(b.x - s5.x, b.y - s5.y))[0];
    const walkKeys = new Set();
    if (boarD) {
      const ddx = s5.x - boarD.x;
      const ddy = s5.y - boarD.y;
      const dd = Math.hypot(ddx, ddy) || 1;
      if (ddx / dd > 0.35) walkKeys.add('KeyD');
      else if (ddx / dd < -0.35) walkKeys.add('KeyA');
      if (ddy / dd > 0.35) walkKeys.add('KeyS');
      else if (ddy / dd < -0.35) walkKeys.add('KeyW');
    }
    const doneDeadline = Date.now() + 6000;
    let final = null;
    const heldWalk = new Set();
    const walkStart = Date.now();
    try {
      while (Date.now() < doneDeadline) {
        const s6 = await state(page);
        if (s6.dead) throw new Error('player died on the final channel');
        if (s6.timber > before) { final = s6; break; }
        if (s6.gatherTarget === null) throw new Error('final channel ended without yield');
        const w6 = await world(page);
        const boar6 = w6.creatures.filter((c) => c.kind === 'boar')
          .map((c) => ({ c, d: Math.hypot(c.x - s6.x, c.y - s6.y) }))
          .sort((a, b) => a.d - b.d)[0];
        const boarD6 = boar6 ? boar6.d : 9999;
        if (boar6 && boar6.d < 80) {
          const camX = Math.max(0, Math.min(2320, s6.x - 640));
          const camY = Math.max(0, Math.min(1800, s6.y - 400));
          await page.mouse.click(boar6.c.x - camX, boar6.c.y - camY);
        }
        const wantWalk = boarD6 < 185 && (Date.now() - walkStart) < 500;
        if (wantWalk) {
          for (const k of walkKeys) {
            if (!heldWalk.has(k)) { await page.keyboard.down(k); heldWalk.add(k); }
          }
        } else {
          for (const k of [...heldWalk]) { await page.keyboard.up(k); heldWalk.delete(k); }
        }
        await sleep(80);
      }
    } finally {
      for (const k of [...heldWalk]) await page.keyboard.up(k);
    }
    if (!final) throw new Error('timber did not land');
    const w6 = await world(page);
    const boarDist = Math.min(...w6.creatures.filter((c) => c.kind === 'boar').map((c) => Math.hypot(c.x - final.x, c.y - final.y)), 9999);
    if (boarDist >= 120 && boarDist <= 250 && final.phase === 1) {
      return { ...final, rained, timberGained: true, boarDist: Math.round(boarDist) };
    }
    console.log(`shot02: pine attempt ${pineTry + 1} boar at ${Math.round(boarDist)} px, retrying`);
    const sRetry = await state(page);
    if (sRetry.phase !== 1 || !sRetry.raining) throw new Error('rain or daylight ended during the retry');
  }
  throw new Error('boar never landed 120-250 px at the timber yield');
}

async function shot03(page, snapShot) {
  await startSession(page);
  await setPace(page, 1);
  // Craft a spear FIRST so the keeper survives overnight waits.
  await ensureSpear(page);
  // Rev 5 material plan: NO resin gathered. Capped surplus on timber/flint/
  // reeds/berries (berries gathered last so road healing does not loop) so
  // gathering finishes quickly and still leaves timber >= 8, flint >= 6,
  // reeds >= 3, berries >= 6 AFTER Lean-To (timber 4, reeds 2) and arming
  // Stake Trap (row 6), keeping greenRows in 6-7 while the 3 NEED rows
  // (torch, roast-meat, brazier) stay red.
  await gatherTargets(page, { timber: 12, flint: 6, reeds: 5, berries: 9 }, CAMP.x, CAMP.y, 180000);
  await placeLeanTo(page);
  await walkTo(page, CAMP.x, CAMP.y + 60, 15000, 40, defendFocus);

  const SPOT_X = CAMP.x - 40;
  const SPOT_Y = CAMP.y + 250;

  const disarmAndClose = async () => {
    await cancelBuildMode(page);
    await closeJournal(page);
  };

  // Clear ALL kill-dropped meat (via KeyF at hearth) and resin (via Torch
  // craft) so Roast Meat, Torch, and Brazier stay NEED (greenRows 6-7).
  const spendNeedMaterials = async (maxMs = 15000) => {
    const deadline = Date.now() + maxMs;
    let sM = await state(page);
    if (sM.meat > 0 && Math.hypot(sM.x - CAMP.x, sM.y - CAMP.y) > 145) {
      await disarmAndClose();
      try { await walkTo(page, CAMP.x, CAMP.y + 55, 6000, 40, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
    }
    while (Date.now() < deadline) {
      sM = await state(page);
      if (sM.dead || sM.meat <= 0) break;
      if (Math.hypot(sM.x - CAMP.x, sM.y - CAMP.y) > 145) {
        try { await walkTo(page, CAMP.x, CAMP.y + 55, 3000, 40, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
        continue;
      }
      await page.keyboard.press('KeyF');
      await defendFocus(page);
      await sleep(320);
    }
    while (Date.now() < deadline) {
      const sR = await state(page);
      if (sR.dead || sR.resin <= 0 || sR.timber < 1) break;
      const beforeResin = sR.resin;
      await craftRecipe(page, 1); // Torch (1 resin + 1 timber)
      const afterR = await state(page);
      if (afterR.resin >= beforeResin) break;
    }
  };

  await spendNeedMaterials(22000);
  await topUpHunger(page, 6);

  const moveToPhotoSpot = async () => {
    await disarmAndClose();
    const sCur = await state(page);
    if (Math.hypot(sCur.x - SPOT_X, sCur.y - SPOT_Y) > 45) {
      try {
        await walkTo(page, SPOT_X, SPOT_Y, 8000, 30, defendFocus);
      } catch (e) {
        if (!/timeout/.test(e.message)) throw e;
        try {
          await walkTo(page, CAMP.x - 10, SPOT_Y + 20, 5000, 40, defendFocus);
        } catch (e2) {
          if (!/timeout/.test(e2.message)) throw e2;
        }
      }
    }
    await nudgeToward(page, SPOT_X, CAMP.y, 70);
  };

  let skipRainDay = 0;
  for (let dryTry = 0; dryTry < 6; dryTry += 1) {
    // Wait SAFELY INSIDE the hearth's 260 px firelight at 2x pace until dry
    // daylight arrives. Preserve >= 6 berries so berry-based rows stay green,
    // and burn off kill-dropped meat overnight so dry dawn starts clean.
    let dryStreak = 0;
    await waitSafeAtHearth(
      page,
      (s2) => {
        if (s2.day <= skipRainDay) { dryStreak = 0; return false; }
        const dry = isDry(s2);
        if (s2.day >= 2 && s2.phase === 1 && !s2.stormToday && dry && s2.time < 0.44) return true;
        // On a storm day, rain starts ~2 sim-s after dawn; only accept a
        // later dry lull (t >= 0.14) that holds steadily for ~2.5 s.
        if (s2.day >= 3 && s2.phase === 1 && dry && s2.time >= 0.14 && s2.time < 0.36) dryStreak += 1;
        else dryStreak = 0;
        return dryStreak >= 20;
      },
      240000,
      'dry day 2+',
      { pace: 2, minHp: 85, reserveBerries: 6, burnMeat: true },
    );
    await setPace(page, 1);
    await disarmAndClose();
    await spendNeedMaterials(12000);
    await topUpHunger(page, 6);

    // Verify material surplus AFTER spending resin/meat; restock quickly if
    // multi-day waits or torch-crafts dipped holdings below the 6-row mark.
    const sPreHold = await state(page);
    if ((sPreHold.greenRows < 6 || sPreHold.timber < 8 || sPreHold.flint < 5 || sPreHold.berries < 6 || sPreHold.reeds < 3) && sPreHold.time < 0.36) {
      console.log(`shot03: restocking before hold (green=${sPreHold.greenRows}, timber=${sPreHold.timber}, flint=${sPreHold.flint}, berries=${sPreHold.berries}, reeds=${sPreHold.reeds})`);
      try {
        await gatherTargets(page, { timber: 9, flint: 6, reeds: 4, berries: 8 }, CAMP.x, CAMP.y, 28000);
      } catch (e) {
        if (/player died/.test(e.message)) throw e;
      }
      await spendNeedMaterials(6000);
    }

    await moveToPhotoSpot();

    // Active-bounded camp clear + shrunk border margin (55 px, relaxing to
    // 30 px after 15 s or late daylight t >= 0.42). Actively drives off
    // camp intruders (< 320 px) instead of waiting passively for a full day.
    const holdStart = Date.now();
    const holdDeadline = holdStart + 65000;
    let lastHoldLog = 0;
    let lastShooAt = 0;
    while (Date.now() < holdDeadline) {
      const sNow = await state(page);
      if (sNow.dead) throw new Error('player died holding shot03 photo spot');
      if (!isDry(sNow) || (sNow.phase !== 1 && sNow.phase !== 2)) {
        console.log(`shot03: lost dry daylight (day=${sNow.day} phase=${sNow.phase} dry=${isDry(sNow)}), rolling to next day`);
        if (!isDry(sNow)) skipRainDay = sNow.day;
        break;
      }

      if (sNow.health < 68) {
        console.log(`shot03: HP ${sNow.health} during hold, mending at hearth`);
        await disarmAndClose();
        try { await walkTo(page, CAMP.x, CAMP.y + 60, 8000, 40, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
        await healAtHearth(page, 85, 70, 6);
        await moveToPhotoSpot();
        continue;
      }

      await eatIfHungry(page);
      await defendFocus(page, { maxRange: 105 });

      // Spend any meat/resin dropped by defensive kills so NEED rows stay clean.
      const sInv = await state(page);
      if (sInv.meat > 0) {
        await spendNeedMaterials(8000);
        await moveToPhotoSpot();
        continue;
      }
      if (sInv.resin > 0 && sInv.timber >= 1 && (sInv.timber > 5 || sInv.greenRows > 7)) {
        await craftRecipe(page, 1); // Torch
        continue;
      }

      const sCheck = await state(page);
      const wCheck = await world(page);
      const bMargin = (Date.now() - holdStart > 15000 || sCheck.time >= 0.42) ? 30 : 55;
      const nearestIntruder = wCheck.creatures
        .map((c) => ({ c, cd: Math.hypot(c.x - CAMP.x, c.y - CAMP.y), d: Math.hypot(c.x - sCheck.x, c.y - sCheck.y) }))
        .filter(({ cd }) => cd < 320)
        .sort((a, b) => a.d - b.d)[0];
      const bIntr = borderIntruder(wCheck, sCheck, bMargin);
      const bClear = !bIntr;

      if (Date.now() - lastHoldLog > 2000) {
        lastHoldLog = Date.now();
        const intr = nearestIntruder ? `${nearestIntruder.c.kind}@${Math.round(nearestIntruder.cd)}px` : 'none';
        const bStr = bIntr ? `${bIntr.c.kind}@(${Math.round(bIntr.sx)},${Math.round(bIntr.sy)})` : 'clear';
        console.log(`shot03 hold (day ${sCheck.day}): hp=${sCheck.health} dry=${isDry(sCheck)} campClear=${!nearestIntruder} intruder=${intr} borderClear=${bClear}(m=${bMargin},edge=${bStr}) green=${sCheck.greenRows} t=${sCheck.time.toFixed(3)}`);
      }

      // Bounded sally to clear any creature loitering inside the 320 px camp
      // radius so campClear does not stay blocked for an entire day.
      if (nearestIntruder && sCheck.health >= 72) {
        const ic = nearestIntruder.c;
        const tx = Math.max(CAMP.x - 320, Math.min(CAMP.x + 320, ic.x));
        const ty = Math.max(CAMP.y - 320, Math.min(CAMP.y + 320, ic.y));
        try {
          await walkTo(page, tx, ty, 900, 65, (p) => defendFocus(p, { maxRange: 115 }));
        } catch (e) {
          if (!/timeout/.test(e.message)) throw e;
        }
        await defendFocus(page, { maxRange: 115 });
        continue;
      }

      // If camp is clear but a non-wisp creature lingers in the border ring,
      // briefly shoo it if close (< 420 px); never chase a drifting wisp.
      if (!nearestIntruder && !bClear) {
        if (bIntr && bIntr.c.kind !== 'wisp' && bIntr.d < 420 && sCheck.health >= 78 && Date.now() - lastShooAt > 2500) {
          lastShooAt = Date.now();
          try {
            await walkTo(page, bIntr.c.x, bIntr.c.y, 700, 75, (p) => defendFocus(p, { maxRange: 115 }));
          } catch (e) {
            if (!/timeout/.test(e.message)) throw e;
          }
          await defendFocus(page, { maxRange: 115 });
          await moveToPhotoSpot();
          continue;
        }
        if (Math.hypot(sCheck.x - SPOT_X, sCheck.y - SPOT_Y) > 35) {
          await moveToPhotoSpot();
          continue;
        }
      }

      if (!nearestIntruder && bClear) {
        if (sCheck.greenRows > 7 && (sCheck.meat > 0 || (sCheck.resin > 0 && sCheck.timber >= 1))) {
          await spendNeedMaterials(6000);
          await moveToPhotoSpot();
          continue;
        }
        if (sCheck.greenRows < 6 || sCheck.greenRows > 7) {
          console.log(`shot03: greenRows=${sCheck.greenRows} outside 6-7 (timber=${sCheck.timber}, flint=${sCheck.flint}, berries=${sCheck.berries}, reeds=${sCheck.reeds}, resin=${sCheck.resin}, meat=${sCheck.meat}), skipping shutter`);
          await sleep(250);
          continue;
        }
        if (Math.hypot(sCheck.x - SPOT_X, sCheck.y - SPOT_Y) > 35) {
          await moveToPhotoSpot();
          continue;
        }
        await openJournal(page);
        const sOpen = await state(page);
        if (sOpen.buildMode !== 'trap') {
          await page.mouse.click(JOURNAL_X, rowY(6)); // Stake Trap
          await sleep(280);
        }

        const s = await state(page);
        const w2 = await world(page);
        const intruderAtShutter = w2.creatures
          .map((c) => ({ c, cd: Math.hypot(c.x - CAMP.x, c.y - CAMP.y) }))
          .filter(({ cd }) => cd < 320)
          .sort((a, b) => a.cd - b.cd)[0];
        const borderAtShutter = borderClear(w2, s, bMargin);

        if (s.buildMode !== 'trap' || !s.journalOpen) {
          console.log(`shot03: trap ghost/journal not armed (build=${s.buildMode} journal=${s.journalOpen}), retrying`);
          await disarmAndClose();
          continue;
        }
        if (!isDry(s) || (s.phase !== 1 && s.phase !== 2)) {
          await disarmAndClose();
          if (!isDry(s)) skipRainDay = s.day;
          break;
        }
        if (s.greenRows < 6 || s.greenRows > 7) {
          console.log(`shot03: greenRows shifted to ${s.greenRows} after arming trap (timber=${s.timber}, flint=${s.flint}, berries=${s.berries}, reeds=${s.reeds})`);
          await disarmAndClose();
          break;
        }
        if (intruderAtShutter || !borderAtShutter) {
          console.log(`shot03: pre-shutter check shifted (intruder=${intruderAtShutter ? `${intruderAtShutter.c.kind}@${Math.round(intruderAtShutter.cd)}px` : 'none'} border=${borderAtShutter}), holding`);
          await disarmAndClose();
          continue;
        }

        const cand = { ...s, builtLeanTo: true, campClear: true, greenRows: s.greenRows };
        if (!snapShot) return cand;

        const cap = await snapShot(cand);
        if (!cap.ok) {
          console.log(`shot03: snapShot rejected pre-capture: ${cap.reason}`);
          await disarmAndClose();
          continue;
        }
        const clearAfter = !cap.worldAfter?.creatures?.some((c) => Math.hypot(c.x - CAMP.x, c.y - CAMP.y) < 320);
        const borderAfter = cap.worldAfter && cap.stateAfter ? borderClear(cap.worldAfter, cap.stateAfter, bMargin) : false;
        if (
          cap.stateAfter
          && !cap.stateAfter.dead
          && isDry(cap.stateAfter)
          && (cap.stateAfter.phase === 1 || cap.stateAfter.phase === 2)
          && cap.stateAfter.journalOpen
          && cap.stateAfter.buildMode === 'trap'
          && clearAfter
          && borderAfter
        ) {
          return { ...cand, _captured: cap };
        }
        console.log(`shot03: post-shutter re-check failed (clearAfter=${clearAfter} borderAfter=${borderAfter} dry=${cap.stateAfter ? isDry(cap.stateAfter) : false}), continuing hold`);
        await disarmAndClose();
      }
      await sleep(180);
    }
  }
  throw new Error('could not capture dry daylight journal/trap frame');
}

async function shot04(page) {
  await startSession(page);
  await setPace(page, 1);

  // Build spear + brazier FIRST while warm (bias gathering west of camp so we
  // do not drag creatures over the eastern stake trap), skipping nodes whose
  // material is already stocked so Day 1 reaches WAIT_X before nightfall.
  await ensureSpear(page);
  let s0 = await state(page);
  if (s0.flint < 2) await gatherNode(page, 'basalt', CAMP.x - 120, CAMP.y, 'flint');
  s0 = await state(page);
  if (s0.resin < 1) await gatherNode(page, 'resin', CAMP.x - 120, CAMP.y, 'resin');
  s0 = await state(page);
  if (s0.timber < 2) await gatherNode(page, 'pine', CAMP.x - 120, CAMP.y, 'timber');
  await placeBrazier(page);

  // Stand west of the campfire (252 px west of the stake trap) when topping up.
  const HEARTH_WEST_X = CAMP.x - 95;
  const HEARTH_WEST_Y = CAMP.y + 20;
  const sPostBrazier = await state(page);
  if (sPostBrazier.hunger < 70 || sPostBrazier.health < 80) {
    await walkTo(page, HEARTH_WEST_X, HEARTH_WEST_Y, 15000, 40, defendFocus);
    await topUpHunger(page);
  }

  // Gather torch mats WEST of camp (outside firelight) and craft unlit torch.
  // WAIT_X is 380 px west of camp (strictly outside 260 px firelight and
  // 581 px from brazier) and only 100 px from EDGE so the return walk to
  // EDGE takes < 1 s instead of eating 4-5 s of the 20 s night.
  const WAIT_X = CAMP.x - 380;
  const WAIT_Y = CAMP.y;
  const WEST_CAP_X = CAMP.x - 180; // stay strictly west of stake trap (CAMP.x+150, CAMP.y+80)
  const EDGE_X = CAMP.x - 280; // 280 px west of campfire — outside 260 px firelight
  const EDGE_Y = CAMP.y + 10;
  const outsideFirelight = (x, y) =>
    Math.hypot(x - CAMP.x, y - CAMP.y) >= 340
    && Math.hypot(x - BRAZIER_POS.x, y - BRAZIER_POS.y) >= 420;

  await ensureTorchCrafted(page, WAIT_X, WAIT_Y);

  // Top up raw berries west of camp only if there is daylight/dusk headroom
  // left, so Day 1 never burns early Night 1 on extra berry gathering.
  const sPreBerry = await state(page);
  if (sPreBerry.berries < 5 && sPreBerry.phase !== 3 && sPreBerry.time < 0.56) {
    await gatherNode(page, 'berry', WAIT_X, WAIT_Y, 'berries');
  }

  // Wisp in the siege frame: upper half of the viewport (with top margin),
  // outside both firelight glows (390-700 px from campfire, >= 420 px from brazier).
  const wispSiegeFrame = (w, s) => {
    const camX = Math.max(0, Math.min(2320, s.x - 640));
    const camY = Math.max(0, Math.min(1800, s.y - 400));
    return w.creatures.find((c) => {
      if (c.kind !== 'wisp') return false;
      const sx = c.x - camX;
      const sy = c.y - camY;
      if (sx < 60 || sx > 1220 || sy < 55 || sy >= 400) return false;
      const fd = Math.hypot(c.x - CAMP.x, c.y - CAMP.y);
      const bd = Math.hypot(c.x - BRAZIER_POS.x, c.y - BRAZIER_POS.y);
      return fd >= 390 && fd <= 700 && bd >= 420;
    }) || null;
  };

  for (let nightTry = 0; nightTry < 2; nightTry += 1) {
    if (nightTry > 0) {
      // Night 1 ended during fight while torch was LIT: wait for natural
      // burnout at the west side of the hearth (no Digit8 extinguish exists).
      await extinguishTorchIfLit(page);
      await waitSafeAtHearth(
        page,
        (s2) => s2.day >= 2 && !s2.torchLit && (s2.phase === 1 || s2.phase === 2),
        180000,
        'day 2 (torch unlit) before night 2',
        { pace: 2, minHp: 90, reserveBerries: 2, standX: HEARTH_WEST_X, standY: HEARTH_WEST_Y },
      );
      await setPace(page, 1);
      await topUpHunger(page);
      await extinguishTorchIfLit(page);
      await ensureTorchCrafted(page, WAIT_X, WAIT_Y);
      const sN2 = await state(page);
      if (sN2.berries < 5 && sN2.phase === 1 && sN2.time < 0.45) {
        try { await gatherNode(page, 'berry', WAIT_X, WAIT_Y, 'berries'); } catch (e) { if (/player died/.test(e.message)) throw e; }
      }
    }

    await setPace(page, 1);
    await extinguishTorchIfLit(page);
    await walkTo(page, WAIT_X, WAIT_Y, 20000, 40, defendFocus);

    // Wait for nightfall strictly outside both firelights so afternoon/dusk
    // rain + cooling pull Warmth down before phase 3 begins. Use 2x pace
    // during early daylight so Night 2 setup reaches dusk quickly.
    const preNightDeadline = Date.now() + 120000;
    while (Date.now() < preNightDeadline) {
      const s2 = await state(page);
      if (s2.dead) throw new Error('player died waiting for nightfall');
      if (s2.phase === 3) break;
      const wantPace = (s2.phase === 1 && s2.time < 0.44) ? 2 : 1;
      if (s2.pace !== wantPace) await setPace(page, wantPace);
      if (s2.torchLit) await extinguishTorchIfLit(page);
      if (s2.warmth < 48) {
        await setPace(page, 1);
        await walkTo(page, CAMP.x - 150, CAMP.y, 10000, 40, defendFocus);
        await waitFor(page, (s3) => s3.warmth >= 58 || s3.phase === 3, 15000, 'brief warm-up', defendFocus);
        if ((await state(page)).phase !== 3) {
          await walkTo(page, WAIT_X, WAIT_Y, 10000, 40, defendFocus);
        }
      } else if (!outsideFirelight(s2.x, s2.y)) {
        try { await walkTo(page, WAIT_X, WAIT_Y, 4000, 40, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
      }
      await eatIfHungry(page);
      await defendFocus(page);
      await sleep(120);
    }

    await setPace(page, 1);

    // Verify outside firelight + torch unlit BEFORE starting frost-mist wait.
    let sStart = await state(page);
    if (!outsideFirelight(sStart.x, sStart.y)) {
      console.log(`shot04: pre-wait position inside firelight (${Math.round(sStart.x)},${Math.round(sStart.y)}), moving to WAIT_X`);
      await walkTo(page, WAIT_X, WAIT_Y, 8000, 40, defendFocus);
      sStart = await state(page);
    }
    // Keep burnout wait: a lit torch warms +0.56/s and cannot be extinguished.
    if (sStart.torchLit) {
      console.log('shot04: waiting for torch burnout before frost-mist wait');
      await waitFor(page, (s5) => !s5.torchLit, 130000, 'torch burnout', defendFocus);
      sStart = await state(page);
    }

    // Frost-mist wait (unlit torch, 1x pace): drain warmth into the upper-mid
    // cold band (<= 66, or <= 71 with a wisp near EDGE) while staying within
    // ~200 px of EDGE so the fight starts with 10-14 s of night remaining.
    const drainDeadline = Date.now() + 45000;
    let lurkerNear = false;
    let lastLog = 0;
    let nightEnded = false;
    let slopeRefWarmth = sStart.warmth;
    let slopeRefAt = Date.now();
    let drainCheckWarmth = sStart.warmth;
    let drainCheckAt = Date.now();
    let warmthSlope = 0;

    while (Date.now() < drainDeadline) {
      const s2 = await state(page);
      const w2 = await world(page);
      if (s2.dead) throw new Error('player died in the frost-mist wait');
      if (s2.phase !== 3) { nightEnded = true; break; }

      const now = Date.now();
      if (now - slopeRefAt >= 1200) {
        warmthSlope = (s2.warmth - slopeRefWarmth) / ((now - slopeRefAt) / 1000);
        slopeRefWarmth = s2.warmth;
        slopeRefAt = now;
      }

      const campD = Math.hypot(s2.x - CAMP.x, s2.y - CAMP.y);
      const brazD = Math.hypot(s2.x - BRAZIER_POS.x, s2.y - BRAZIER_POS.y);

      const wolves = w2.creatures
        .filter((c) => c.kind === 'wolf')
        .map((c) => ({ c, d: Math.hypot(c.x - s2.x, c.y - s2.y) }))
        .sort((a, b) => a.d - b.d);
      const nearestWolf = wolves[0] || null;
      const visWisp = wispVisible(w2, s2.x, s2.y, 100, 520);
      const edgeWisp = w2.creatures.find((c) =>
        c.kind === 'wisp'
        && Math.hypot(c.x - EDGE_X, c.y - EDGE_Y) < 520
        && c.y < EDGE_Y + 80
        && Math.hypot(c.x - CAMP.x, c.y - CAMP.y) >= 380) || null;
      const westWisp = w2.creatures
        .filter((c) => c.kind === 'wisp' && c.x <= CAMP.x + 80)
        .sort((a, b) => Math.hypot(a.x - s2.x, a.y - s2.y) - Math.hypot(b.x - s2.x, b.y - s2.y))[0] || null;
      lurkerNear = w2.creatures.some((c) => c.kind === 'lurker' && Math.hypot(c.x - s2.x, c.y - s2.y) < 550);

      if (now - lastLog > 1000) {
        lastLog = now;
        const near = w2.creatures
          .map((c) => ({ c, d: Math.hypot(c.x - s2.x, c.y - s2.y) }))
          .sort((a, b) => a.d - b.d).slice(0, 3)
          .map(({ c, d }) => `${c.kind}@${Math.round(d)}px/${c.state}`).join(', ');
        console.log(`shot04 frost-mist (night ${nightTry + 1}, pace=${s2.pace}): pos=(${Math.round(s2.x)},${Math.round(s2.y)}) campD=${Math.round(campD)} brazD=${Math.round(brazD)} torchLit=${s2.torchLit} mist=${s2.frostMist} hp=${s2.health} warmth=${s2.warmth.toFixed(1)} slope=${warmthSlope.toFixed(2)}/s hunger=${Math.round(s2.hunger)} t=${s2.time.toFixed(3)} near=[${near}]`);
      }

      // Flat-warmth / firelight guard: relocate farther west if warmth stalls.
      if (now - drainCheckAt > 2500) {
        if (s2.warmth >= drainCheckWarmth - 0.4) {
          console.log(`shot04: warmth not dropping (${drainCheckWarmth.toFixed(1)}->${s2.warmth.toFixed(1)}, torchLit=${s2.torchLit}, campD=${Math.round(campD)}), relocating farther west`);
          if (s2.torchLit) {
            await extinguishTorchIfLit(page);
            await waitFor(page, (s5) => !s5.torchLit || s5.phase !== 3, 130000, 'torch burnout', defendFocus);
          } else {
            const escapeX = Math.max(CAMP.x - 460, Math.min(CAMP.x - 400, s2.x - 80));
            const escapeY = CAMP.y - 40;
            try { await walkTo(page, escapeX, escapeY, 2000, 45, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
          }
        }
        drainCheckWarmth = (await state(page)).warmth;
        drainCheckAt = Date.now();
      }

      // Break early enough to leave 10-14 s for the EDGE fight: lit torch
      // warms only +0.56/s at EDGE, so breaking at 66-72 keeps warmth safely
      // inside 35-80 for the entire remainder of the night.
      if (s2.warmth <= 66) break;
      if (s2.warmth <= 71 && edgeWisp) break;
      if (s2.warmth <= 72 && visWisp && nearestWolf && nearestWolf.d < 340) break;
      if (s2.time >= 0.80 && s2.warmth <= 74) break;

      if (s2.health < 72 && s2.berries > 0) {
        await page.keyboard.press('Digit3');
        await sleep(200);
      }
      await eatIfHungry(page);
      await defendFocus(page);

      // Stay tethered near WAIT_X (never wandering 600+ px away from EDGE)
      // while biasing vertically toward the nearest west-side wisp.
      if (!edgeWisp && westWisp) {
        const tx = Math.max(CAMP.x - 450, Math.min(CAMP.x - 360, westWisp.x));
        const ty = Math.max(CAMP.y - 170, Math.min(CAMP.y + 170, westWisp.y + 120));
        if (outsideFirelight(tx, ty) && !inBog(w2, tx, ty) && Math.hypot(tx - s2.x, ty - s2.y) > 45) {
          try { await walkTo(page, tx, ty, 350, 45, defendFocus); } catch (e) { if (!/timeout/.test(e.message)) throw e; }
          continue;
        }
      }
      await sleep(120);
    }

    if (nightEnded) {
      if (nightTry === 0) {
        console.log('shot04: night 1 ended during frost-mist wait, rolling to night 2');
        continue;
      }
      throw new Error('night ended during the frost-mist wait');
    }

    // Light the torch right here on the west side (the ONE intentional Digit8).
    let s = await state(page);
    if (!s.torchLit) {
      await page.keyboard.press('Digit8');
      await sleep(320);
      s = await state(page);
      if (!s.torchLit) throw new Error('torch did not light');
    }

    // Night siege fight at EDGE (280 px west of campfire, strictly outside
    // firelight). First-hit frame against a LIVE wolf (50 HP -> 16 HP after
    // one 34-damage spear thrust) with a wisp in the upper siege frame.
    await walkTo(page, EDGE_X, EDGE_Y, 12000, 40, defendFocus);

    const held = new Set();
    const setKeys = async (want) => {
      for (const k of [...held]) if (!want.has(k)) { await page.keyboard.up(k); held.delete(k); }
      for (const k of [...want]) if (!held.has(k)) { await page.keyboard.down(k); held.add(k); }
    };
    const releaseKeys = async () => setKeys(new Set());

    const fightDeadline = Date.now() + 55000;
    let fightNightEnded = false;
    let lastFightLog = 0;
    try {
      while (Date.now() < fightDeadline) {
        const w = await world(page);
        const s3 = await state(page);
        if (s3.dead) throw new Error('player died closing on the wolf');
        if (s3.phase !== 3) { fightNightEnded = true; break; }
        if (!s3.trapArmed) throw new Error('stake trap sprung before the shot');

        if (s3.health < 72 && s3.berries > 0) {
          await page.keyboard.press('Digit3');
          await sleep(180);
        }
        await eatIfHungry(page);

        // Warmth guard: a lit torch warms +0.56/s everywhere, so once warmth
        // passes 80 it cannot drop again this night — roll to night 2.
        if (s3.warmth > 80) {
          console.log(`shot04: warmth ${s3.warmth.toFixed(1)} > 80 with torch lit, rolling to night 2`);
          fightNightEnded = true;
          break;
        }

        const siegeWisp = wispSiegeFrame(w, s3);
        const freshWolves = w.creatures
          .filter((c) => c.kind === 'wolf' && c.hp >= 49)
          .map((c) => ({ c, d: Math.hypot(c.x - s3.x, c.y - s3.y) }))
          .sort((a, b) => a.d - b.d);
        const wolf = freshWolves[0]?.c || null;
        const wolfD = freshWolves[0]?.d ?? 9999;

        if (Date.now() - lastFightLog > 1000) {
          lastFightLog = Date.now();
          const fStr = wolf ? `wolf@${Math.round(wolfD)}px/hp${Math.round(wolf.hp)}/${wolf.state} (fresh=${freshWolves.length})` : 'none';
          const wStr = siegeWisp ? `wisp@${Math.round(Math.hypot(siegeWisp.x - s3.x, siegeWisp.y - s3.y))}px/upper` : 'none';
          console.log(`shot04 fight (night ${nightTry + 1}): hp=${s3.health} warmth=${s3.warmth.toFixed(1)} t=${s3.time.toFixed(3)} foe=${fStr} wisp=${wStr}`);
        }

        // First-hit shutter trigger: wisp in upper siege frame + fresh wolf
        // within spear thrust reach.
        if (wolf && wolfD < 98 && siegeWisp && s3.health >= 50) {
          await releaseKeys();
          const camX = Math.max(0, Math.min(2320, s3.x - 640));
          const camY = Math.max(0, Math.min(1800, s3.y - 400));
          const hpBefore = wolf.hp;
          await page.mouse.click(wolf.x - camX, wolf.y - camY);
          await sleep(110);
          const w2 = await world(page);
          const wolf2 = w2.creatures.find((c) => c.id === wolf.id);
          if (wolf2 && wolf2.hp < hpBefore && wolf2.hp >= 16) {
            const frameDeadline = Date.now() + 900;
            while (Date.now() < frameDeadline) {
              const sW = await state(page);
              const wW = await world(page);
              const wisp = wispSiegeFrame(wW, sW);
              const wolfW = wW.creatures.find((c) => c.id === wolf.id);
              if (wisp && wolfW && wolfW.hp >= 16 && sW.phase === 3 && sW.torchLit && sW.trapArmed && sW.warmth >= 35 && sW.warmth <= 80 && sW.health >= 50) {
                return { ...sW, trigger: 'wolf', wispNear: true, lurkerNear, wispInFrame: true, firstHit: true, wolfHpAfter: Math.round(wolfW.hp) };
              }
              await sleep(75);
            }
            console.log(`shot04: first hit landed (wolf ${Math.round(hpBefore)}->${Math.round(wolf2.hp)} HP) but wisp left the siege frame, rolling on`);
          }
          await sleep(80);
          continue;
        }

        // Defense rule:
        // - When siegeWisp IS in frame, preserve the nearest fresh wolf so our
        //   controlled first-hit click fires on it (defend against all others).
        // - When siegeWisp is NOT in frame, never let a charging wolf chew the
        //   keeper at bite range (< 72 px): thrust it to protect HP (>= 50)
        //   and work with the next fresh wolf.
        const preserveWolf = Boolean(wolf && s3.health >= 55 && (siegeWisp || wolfD >= 72));
        await defendFocus(page, { maxRange: 85, skipId: preserveWolf ? wolf.id : null });

        // Reactive positioning around EDGE (strictly outside 268 px firelight
        // and west of WEST_CAP_X):
        let holdX = EDGE_X;
        let holdY = EDGE_Y;

        if (!siegeWisp && wolf && wolfD < 135) {
          // Kite earlier (< 135 px) when no wisp is in frame yet so we stay
          // out of bite range without spending the wolf.
          const ux = (s3.x - wolf.x) / (wolfD || 1);
          const uy = (s3.y - wolf.y) / (wolfD || 1);
          holdX = s3.x + ux * 95;
          holdY = s3.y + uy * 95;
        } else if (siegeWisp && wolf && wolfD >= 98) {
          // Wisp is already framed: step toward the fresh wolf (even if far)
          // within the EDGE band to pull aggro and close thrust distance fast.
          const ux = (wolf.x - s3.x) / (wolfD || 1);
          const uy = (wolf.y - s3.y) / (wolfD || 1);
          holdX = s3.x + ux * Math.min(120, wolfD - 82);
          holdY = s3.y + uy * Math.min(120, wolfD - 82);
        } else if (!siegeWisp) {
          // Actively frame the nearest wisp into the upper half of the viewport
          // (keeper y ~ wisp.y + 170) while pulling any distant wandering wolf.
          const nearWisp = w.creatures
            .filter((c) => c.kind === 'wisp' && Math.hypot(c.x - CAMP.x, c.y - CAMP.y) >= 380)
            .sort((a, b) => Math.hypot(a.x - s3.x, a.y - s3.y) - Math.hypot(b.x - s3.x, b.y - s3.y))[0] || null;
          if (nearWisp && Math.hypot(nearWisp.x - s3.x, nearWisp.y - s3.y) < 700) {
            holdY = nearWisp.y + 170;
            holdX = Math.min(WEST_CAP_X, EDGE_X + Math.max(-140, Math.min(80, (nearWisp.x - EDGE_X) * 0.4)));
          } else if (wolf && wolfD > 240) {
            const ux = (wolf.x - s3.x) / (wolfD || 1);
            const uy = (wolf.y - s3.y) / (wolfD || 1);
            holdX = s3.x + ux * 110;
            holdY = s3.y + uy * 110;
          }
        }

        // Clamp within 180 px of EDGE, west of WEST_CAP_X, and strictly
        // outside 268 px campfire firelight.
        const ed = Math.hypot(holdX - EDGE_X, holdY - EDGE_Y);
        if (ed > 180) {
          holdX = EDGE_X + ((holdX - EDGE_X) / ed) * 180;
          holdY = EDGE_Y + ((holdY - EDGE_Y) / ed) * 180;
        }
        if (holdX > WEST_CAP_X) holdX = WEST_CAP_X;
        const cd = Math.hypot(holdX - CAMP.x, holdY - CAMP.y);
        if (cd < 268) {
          holdX = CAMP.x + ((holdX - CAMP.x) / (cd || 1)) * 268;
          holdY = CAMP.y + ((holdY - CAMP.y) / (cd || 1)) * 268;
        }
        if (inBog(w, holdX, holdY)) { holdX = EDGE_X; holdY = EDGE_Y; }

        const dx = holdX - s3.x;
        const dy = holdY - s3.y;
        if (Math.hypot(dx, dy) < 18) {
          await releaseKeys();
        } else {
          await setKeys(steeringKeys(dx, dy, 10));
        }
        await sleep(75);
      }
    } finally {
      await releaseKeys();
    }

    if (fightNightEnded && nightTry === 0) {
      console.log('shot04: night 1 ended during fight, rolling to night 2');
      continue;
    }
    if (fightNightEnded) throw new Error('night ended before the thrust');
  }
  throw new Error('no first-hit wolf thrust landed with wisp in siege frame during the night');
}

const SHOT_FNS = {
  '01-dusk-hearth-threat.jpg': shot01,
  '02-daylight-gather-weather.jpg': shot02,
  '03-craft-build-camp.jpg': shot03,
  '04-night-firelight-siege.jpg': shot04,
};

const SHOT_CHECKS = {
  // 01 Cover MUST be DUSK (phase 2) — warm amber-copper light, never night
  // — with a stalking/charging wolf 105-145 px off, telegraph cone drawn,
  // keeper inside the clearing, HP 78-92 at the shutter.
  '01-dusk-hearth-threat.jpg': (s) => (s.phase === 2 && !s.raining && (s.rainAmount ?? 0) < 0.15 && s.wolfDist >= 105 && s.wolfDist <= 145 && s.health >= 78 && s.health <= 92) || `not a dry dusk wolf frame (phase ${s.phase}, raining ${s.raining}, wolf ${s.wolfDist}px, hp ${s.health})`,
  // 02 Bright Rainy Day: daylight, rain fell, the timber yield landed, and
  // the boar is 120–250 px off — visible, separated, unobstructed.
  '02-daylight-gather-weather.jpg': (s) => ((s.phase === 1 && s.rained && s.timberGained && s.boarDist >= 120 && s.boarDist <= 250)) || `not a rainy daylight gather (phase ${s.phase}, rained ${s.rained}, boar ${s.boarDist}px)`,
  // 03 Craft & Build: the Lean-To is built, the journal is open, and a
  // structure ghost is armed — an established camp, not a bare hearth.
  // Rev 5: 6-7 green CRAFT rows and 2-3 red NEED rows (materials spent/held).
  '03-craft-build-camp.jpg': (s) => ((s.phase === 1 || s.phase === 2) && !s.raining && (s.rainAmount ?? 0) < 0.15 && s.journalOpen && s.buildMode === 'trap' && s.builtLeanTo && (s.greenRows ?? 0) >= 6 && (s.greenRows ?? 0) <= 7 && s.campClear) || 'journal/trap ghost/lean-to/green rows/clear camp/dry not in place',
  // 04 Night Siege: deep night, torch lit, trap still armed, the frost mist
  // has pulled Warmth into the cold band, and the frame is a FIRST HIT on a
  // LIVE wolf (trigger wolf, wolfHpAfter >= 16) with the wisp in frame.
  '04-night-firelight-siege.jpg': (s) => (s.phase === 3 && s.torchLit && s.trapArmed && s.warmth >= 35 && s.warmth <= 80 && s.health >= 50 && s.wispInFrame && s.trigger === 'wolf' && (s.wolfHpAfter ?? 0) >= 16) || `not a cold lit first-hit night siege (phase ${s.phase}, warmth ${Math.round(s.warmth)}, hp ${s.health}, wisp ${s.wispInFrame}, trigger ${s.trigger}, wolfHp ${s.wolfHpAfter})`,
};

const POST_CHECKS = {
  // Reject shot 01 if dusk/dry shifted during the ~400 ms screenshot, or if
  // HP dropped outside the 78-92 band (accepts at most one -11 HP bite while
  // staying strictly inside 78-92).
  '01-dusk-hearth-threat.jpg': (before, after) => {
    if (!after || after.dead) return 'player dead or stateAfter missing';
    if (after.health < 78 || after.health > 92 || (before.health - after.health) > 11) {
      return `HP out of band during screenshot (${before.health}->${after.health})`;
    }
    if (after.phase !== 2 || !isDry(after)) return `phase/dry shifted during screenshot (phase=${after.phase}, dry=${isDry(after)})`;
    return true;
  },
};

const browser = await chromium.launch({
  executablePath: '/home/hatch/.cache/ms-playwright/chromium-1148/chrome-linux/chrome',
  args: ['--no-sandbox', '--disable-dev-shm-usage'],
});

try {
  // Smoke test: real play. Load the live game, start it, walk with real keys.
  const smoke = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  smoke.on('pageerror', (err) => errors.push(`smoke pageerror: ${err.message}`));
  smoke.on('console', (msg) => { if (msg.type() === 'error') errors.push(`smoke console: ${msg.text()}`); });
  await smoke.goto(`${base}/index.html?seed=4207`, { waitUntil: 'load' });
  await smoke.waitForFunction(() => typeof window.__debugState === 'function', null, { timeout: 10000 });
  const before = await smoke.evaluate(() => window.__debugState());
  await smoke.keyboard.press('Space');
  await smoke.waitForTimeout(400);
  await smoke.keyboard.down('KeyW');
  await smoke.waitForTimeout(1500);
  await smoke.keyboard.up('KeyW');
  const after = await smoke.evaluate(() => window.__debugState());
  const moved = Math.hypot(after.x - before.x, after.y - before.y);
  results.smoke = { before, after, movedPx: Math.round(moved), started: after.screen === 'play' };
  if (!results.smoke.started) errors.push('smoke: game did not start on Space');
  if (moved < 50) errors.push(`smoke: player barely moved (${Math.round(moved)}px)`);
  await smoke.close();

  // The four shots: one real play session each, one retry on failure.
  for (const shot of shots) {
    const fn = SHOT_FNS[shot.name];
    let lastErr = null;
    let finalState = null;
    for (let attempt = 1; attempt <= 2; attempt += 1) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
      page.on('pageerror', (err) => errors.push(`${shot.name} pageerror: ${err.message}`));
      page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`${shot.name} console: ${msg.text()}`); });
      const snapShot = async (candState) => {
        const check = SHOT_CHECKS[shot.name](candState);
        if (check !== true) return { ok: false, reason: check, bytes: 0, stateAfter: null, worldAfter: null };
        const outPath = join(shotsDir, shot.name);
        await page.screenshot({ path: outPath, type: 'jpeg', quality });
        const bytes = statSync(outPath).size;
        const stateAfter = await page.evaluate(() => window.__debugState?.() ?? null).catch(() => null);
        const worldAfter = await page.evaluate(() => window.__debugWorld?.() ?? null).catch(() => null);
        return { ok: true, bytes, stateAfter, worldAfter };
      };
      try {
        finalState = await fn(page, snapShot);
        if (!finalState || finalState.screen !== 'play' || finalState.dead) {
          throw new Error(`final state not playable: ${JSON.stringify(finalState)}`);
        }
        const check = SHOT_CHECKS[shot.name](finalState);
        if (check !== true) {
          const f = finalState;
          console.log(`${shot.name}: check failed state: hp=${f.health} hunger=${Math.round(f.hunger)} warmth=${Math.round(f.warmth)} day=${f.day} phase=${f.phase} t=${f.time?.toFixed(2)} raining=${f.raining} rain=${(f.rainAmount ?? 0).toFixed(2)} journal=${f.journalOpen} build=${f.buildMode} leanTo=${f.builtLeanTo} green=${f.greenRows} clear=${f.campClear} wolf=${f.wolfDist} boar=${f.boarDist} wisp=${f.wispInFrame} trap=${f.trapArmed} torch=${f.torchLit}`);
          throw new Error(`final state failed scene check (${shot.name}): ${check}`);
        }
        let bytes;
        let stateAfter;
        if (finalState._captured) {
          bytes = finalState._captured.bytes;
          stateAfter = finalState._captured.stateAfter;
          delete finalState._captured;
        } else {
          const outPath = join(shotsDir, shot.name);
          await page.screenshot({ path: outPath, type: 'jpeg', quality });
          bytes = statSync(outPath).size;
          stateAfter = await page.evaluate(() => window.__debugState?.() ?? null).catch(() => null);
        }
        const postCheck = POST_CHECKS[shot.name]?.(finalState, stateAfter);
        if (postCheck && postCheck !== true) {
          throw new Error(`post-screenshot check failed (${shot.name}): ${postCheck}`);
        }
        results.shots.push({ name: shot.name, attempt, bytes, state: finalState, stateAfter });
        console.log(`${shot.name}: ${bytes} bytes (attempt ${attempt})`);
        lastErr = null;
        break;
      } catch (err) {
        lastErr = err;
        console.log(`${shot.name}: attempt ${attempt} failed: ${err.message}`);
      } finally {
        await page.close();
      }
    }
    if (lastErr) errors.push(`${shot.name}: ${lastErr.message}`);
  }
} finally {
  await browser.close();
  server.close();
}

results.errors = errors;
writeFileSync(join(root, `capture-${runTag || 'latest'}.json`), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
if (errors.length > 0) {
  console.error(`DRIVER FAILED: ${errors.length} error(s)`);
  process.exitCode = 1;
} else {
  console.log('DRIVER OK: 4 shots captured by real play, smoke test passed, no page errors');
}