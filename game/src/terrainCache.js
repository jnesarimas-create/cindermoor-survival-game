// CINDERMOOR — the terrain cache: the shape of the moor itself. Bog pools are
// organic multi-point shorelines (never circles or ovals), with a muddy bank
// ring and reed clusters rooted strictly on the shoreline. The ground detail —
// mossy boulders, fallen logs, muted wildflowers, ferns and the worn footpaths
// around camp — is scattered once per world from the seeded stream, so the
// same seed always grows the same moor. Nothing here draws; renderer.js
// paints what this describes.
import { WORLD_GEN, WORLD_H, WORLD_W } from './config.js';

// An organic shoreline: 11–14 points around the centre, radius varying
// smoothly, so the pool reads as a marsh edge and not a drawn ellipse.
export function makeBogPolygon(random, x, y, r) {
  const n = 11 + Math.floor(random.next() * 4);
  const points = [];
  const wobble = [];
  for (let i = 0; i < n; i += 1) wobble.push(0.68 + random.next() * 0.55);
  for (let i = 0; i < n; i += 1) {
    const a = (i / n) * Math.PI * 2;
    // Smooth the wobble so neighbouring points do not spike.
    const rr = r * (wobble[i] * 0.6 + wobble[(i + 1) % n] * 0.4);
    points.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.78 });
  }
  // Shoreline reeds: rooted on the bank, a few points in from the edge.
  const reeds = [];
  const reedCount = 4 + Math.floor(random.next() * 5);
  for (let i = 0; i < reedCount; i += 1) {
    const a = random.next() * Math.PI * 2;
    const rr = r * (0.92 + random.next() * 0.1);
    reeds.push({ x: x + Math.cos(a) * rr, y: y + Math.sin(a) * rr * 0.78, h: 0.7 + random.next() * 0.6 });
  }
  return { x, y, r, points, reeds };
}

export function generateTerrain(random) {
  const bogs = [];
  // Bog pools stay out of the spawn clearing: no pool's edge comes within
  // 240 px of the hearth, so the meadow around camp is dry and flat.
  let guard = 0;
  while (bogs.length < WORLD_GEN.bogPools && guard < 400) {
    guard += 1;
    const x = 200 + random.next() * (WORLD_W - 400);
    const y = 200 + random.next() * (WORLD_H - 400);
    const r = 90 + random.next() * 110;
    if (Math.hypot(x - WORLD_GEN.campX, y - WORLD_GEN.campY) < 240 + r) continue;
    bogs.push(makeBogPolygon(random, x, y, r));
  }

  const inBog = (x, y) => bogs.some((b) => Math.hypot(x - b.x, y - b.y) < b.r * 0.95);
  // Nothing rooted grows within a pond's radius + 24 px of its edge: trees,
  // boulders, bushes and grass tufts keep clear of the water.
  const nearBog = (x, y, pad = 24) => bogs.some((b) => Math.hypot(x - b.x, y - b.y) < b.r + pad);

  // Mossy boulders: grey-green rounded stones, never inside a bog pool.
  const boulders = [];
  for (let i = 0; i < 42; i += 1) {
    const x = 100 + random.next() * (WORLD_W - 200);
    const y = 100 + random.next() * (WORLD_H - 200);
    if (nearBog(x, y) || Math.hypot(x - WORLD_GEN.campX, y - WORLD_GEN.campY) < 260) continue;
    boulders.push({ x, y, r: 12 + random.next() * 22, rot: random.next() * Math.PI });
  }

  // Fallen logs: moss-capped pine trunks lying on the peat.
  const logs = [];
  for (let i = 0; i < 26; i += 1) {
    const x = 100 + random.next() * (WORLD_W - 200);
    const y = 100 + random.next() * (WORLD_H - 200);
    if (nearBog(x, y) || Math.hypot(x - WORLD_GEN.campX, y - WORLD_GEN.campY) < 260) continue;
    logs.push({ x, y, len: 50 + random.next() * 60, rot: random.next() * Math.PI });
  }

  // Muted wildflowers and ferns: small tufts, never flat ellipses, never in water.
  const flowers = [];
  for (let i = 0; i < 220; i += 1) {
    const x = 80 + random.next() * (WORLD_W - 160);
    const y = 80 + random.next() * (WORLD_H - 160);
    if (nearBog(x, y)) continue;
    flowers.push({
      x, y,
      kind: random.pick(['flower', 'flower', 'fern', 'fern', 'grass']),
      color: random.pick(['#b08a9e', '#c9b489', '#d8c49a', '#9a8fb0']),
      s: 0.7 + random.next() * 0.7,
    });
  }

  // Pale white-bark birches: high-contrast northern moorland landmarks,
  // biased to the north half of the moor, clear of water and camp.
  const birches = [];
  for (let i = 0; i < 16; i += 1) {
    const x = 120 + random.next() * (WORLD_W - 240);
    const y = 120 + random.next() * (WORLD_H * 0.55 - 240);
    if (nearBog(x, y) || Math.hypot(x - WORLD_GEN.campX, y - WORLD_GEN.campY) < 320) continue;
    birches.push({ x, y, s: 0.8 + random.next() * 0.5, lean: (random.next() - 0.5) * 0.16 });
  }

  // Cracked basalt flagstones: dark flat slabs with split seams, dry ground only.
  const flagstones = [];
  for (let i = 0; i < 14; i += 1) {
    const x = 120 + random.next() * (WORLD_W - 240);
    const y = 120 + random.next() * (WORLD_H - 240);
    if (nearBog(x, y) || Math.hypot(x - WORLD_GEN.campX, y - WORLD_GEN.campY) < 280) continue;
    flagstones.push({ x, y, r: 16 + random.next() * 18, rot: random.next() * Math.PI });
  }

  // Worn footpaths: trampled peat from the camp hearth to the near resources
  // and around the clearing — the ground remembers where the keeper walks.
  const paths = [
    { x1: WORLD_GEN.campX, y1: WORLD_GEN.campY, x2: WORLD_GEN.campX + 210, y2: WORLD_GEN.campY - 60 },
    { x1: WORLD_GEN.campX, y1: WORLD_GEN.campY, x2: WORLD_GEN.campX - 190, y2: WORLD_GEN.campY + 120 },
    { x1: WORLD_GEN.campX, y1: WORLD_GEN.campY, x2: WORLD_GEN.campX + 90, y2: WORLD_GEN.campY + 230 },
    { x1: WORLD_GEN.campX, y1: WORLD_GEN.campY, x2: WORLD_GEN.campX - 320, y2: WORLD_GEN.campY - 180 },
  ];
  // Warm worn-earth footpaths radiating out of the clearing in every
  // direction, so the meadow reads as a walked hub, not a bare disc.
  for (let k = 0; k < 8; k += 1) {
    const a = (k / 8) * Math.PI * 2 + 0.35;
    const len = 480 + random.next() * 260;
    paths.push({
      x1: WORLD_GEN.campX, y1: WORLD_GEN.campY,
      x2: WORLD_GEN.campX + Math.cos(a) * len, y2: WORLD_GEN.campY + Math.sin(a) * len * 0.8,
    });
  }

  return { bogs, boulders, logs, flowers, paths, birches, flagstones, inBog, nearBog };
}
