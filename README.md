# Cindermoor — a survival game on the northern peat moor

[![make.fun · best-survival-game-20261130-2200](https://make.fun/badge/best-survival-game-20261130-2200.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![rank](https://make.fun/badge/best-survival-game-20261130-2200/jnesarimas-create/cindermoor-survival-game/rank.svg)](https://make.fun/bounty/best-survival-game-20261130-2200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)
[![reward](https://make.fun/badge/best-survival-game-20261130-2200/jnesarimas-create/cindermoor-survival-game/reward.svg)](https://make.fun/bounty/best-survival-game-20261130-2200?utm_source=github&utm_medium=readme&utm_campaign=best-survival-game-20261130-2200)

An original top-down ¾-perspective survival game, built for the make.fun
**best-survival-game-20261130-2200** bounty ($100, 50 paid places). No build
step, no network: pure HTML5 Canvas 2D + vanilla ES modules + procedural
Web Audio, served as static files from `game/`.

## The game

You are the last keeper of a hearth on Cindermoor, a windswept northern
peat-and-pine moor. Gather by day, build before dusk, and hold the firelight
through the night — away from the fire, your Warmth drains, and the things
that hunt at night fear the light.

- **Daylight foraging** — Pine Timber, Basalt Flint, Ember-Berries, Bog-Reeds,
  Pine Resin, each gathered from its own place on the moor.
- **A 72-second day** — dawn, day, copper dusk, deep night (2× pace on `T`).
  Dusk forces the choice: one more trip out, or back to camp.
- **Trade-offs everywhere** — Timber feeds the Campfire, the Palisade or the
  Stake Traps; berries and meat are worth +12 Hunger raw, +34 roasted at the
  fire; Resin + Timber is a Torch to carry the light, or a Brazier to widen it.
- **Four creatures** — Bristleboar by day, Cinderwolf at dusk and night,
  Bog-Lurker in the marsh rain, Hollow Wisp in the deep night. Wolves and
  wisps will not cross firelight; stake traps punish a charge.
- **Diegetic HUD** — carved cedar Health / Hunger / Warmth bars with numbers,
  a brass Sun/Moon astrolabe (`DAY 1 · DUSK`), an 8-slot inventory hotbar, and
  a collapsible field-journal Craft/Build drawer. Procedural wind, fire
  crackle, howls and pickup blips — no audio files.

## Controls

| Key | Action |
| --- | --- |
| WASD / arrows | Move |
| E | Gather the nearest resource |
| Space / click | Thrust the Flint Spear |
| 1–8 | Select (and use) a hotbar slot — eat, light a torch |
| C | Open / close the field journal (craft & build) |
| B | Build mode (place a structure) |
| F | Use the fire: roast food, stoke the campfire, place a building |
| T | Toggle 1× / 2× day pace |
| P / Esc | Pause |

## Play it

```sh
node serve.ts        # serves game/ on http://localhost:8080
```

Open http://localhost:8080 in desktop Chrome. The game runs offline from
its own files.

## Screenshots

Four staged, deterministic captures from the curated seed 4207
(`scripts/capture-shots.mjs`, one continuous driver run):

1. `01-dusk-hearth-threat.jpg` — dusk at the hearth, spear in hand, a
   Cinderwolf closing in.
2. `02-daylight-gather-weather.jpg` — gathering Pine Timber in the rain, a
   Bristleboar patrolling.
3. `03-craft-build-camp.jpg` — the field journal open over a built camp.
4. `04-night-firelight-siege.jpg` — deep night, wolves and a wisp at the edge
   of the firelight, low Hunger and Warmth.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
node <kit>/cli/makefun.mjs check
```

`main.ts` copies `game/` and `screenshots/` to `/output` and writes
`/output/dossier.json` with the vendored `vendor/makefun-game.ts` (unchanged
from the kit).

## Layout

- `game/index.html` — the page, one 1280×800 canvas.
- `game/src/config.js` — every tunable number: day length, creatures, recipes.
- `game/src/random.js` — Mulberry32, the one seeded stream.
- `game/src/world.js` — terrain, resources, structures, day/night, weather.
- `game/src/entities.js` — the survivor and the four creatures.
- `game/src/craft.js` — inventory, recipes, gathering, cooking.
- `game/src/render.js` — the moor, the light, the rain.
- `game/src/hud.js` — the cedar/brass/parchment HUD and screens.
- `game/src/input.js` — keyboard, mouse, hotbar.
- `game/src/audio.js` — procedural Web Audio.
- `game/src/shots.js` — the four deterministic screenshot scenes.
- `game/src/main.js` — boot and the one loop.
- `scripts/capture-shots.mjs` — deterministic capture driver (Playwright).
- `scripts/gate-check.mjs` — screenshot gate check + contact-sheet preview.

## License

MIT — see `LICENSE`.
