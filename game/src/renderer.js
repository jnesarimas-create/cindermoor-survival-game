// CINDERMOOR — the renderer: paints the moor, its people and its creatures on
// one canvas. The ground is pre-painted once per world onto an offscreen
// canvas — layered peat and moss, woodcut crosshatching, worn footpaths,
// boulders, fallen logs, wildflowers, and organic bog pools with muddy banks
// and shoreline reeds. Everything that moves is drawn in y-order so the 3/4
// view reads, at thumbnail scale: a 1.35× keeper with fur trim and a chunky
// flint spear, articulated wolves with rim light and lunge telegraphs,
// bristled boars with dust-lane charges, a faceless flame-wisp, and
// structures that cast shadows. Light is carved by lighting.js.
import { VIEW_H, VIEW_W, WORLD_H, WORLD_W, FIRE, PLAYER } from './config.js';
import { drawLighting, lightLevel, shadowFor } from './lighting.js';

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

function tracePoly(g, points, close = true) {
  g.beginPath();
  const n = points.length;
  g.moveTo((points[0].x + points[n - 1].x) / 2, (points[0].y + points[n - 1].y) / 2);
  for (let i = 0; i < n; i += 1) {
    const p = points[i];
    const q = points[(i + 1) % n];
    g.quadraticCurveTo(p.x, p.y, (p.x + q.x) / 2, (p.y + q.y) / 2);
  }
  if (close) g.closePath();
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');
  const ground = document.createElement('canvas');
  ground.width = WORLD_W;
  ground.height = WORLD_H;
  const light = document.createElement('canvas');
  light.width = VIEW_W;
  light.height = VIEW_H;
  const lightCtx = light.getContext('2d');
  // Combat clock (Rev 5): last sim-time an attack or hit was live, so the
  // gather pill can stay hidden for 1.5 s after a fight.
  let lastCombatAt = -10;

  function paintGround(world, random) {
    const g = ground.getContext('2d');
    g.fillStyle = '#524a38';
    g.fillRect(0, 0, WORLD_W, WORLD_H);
    // Peat mottling: large soft blotches of brown, olive, sage and grey-green.
    for (let i = 0; i < 900; i += 1) {
      const x = random.next() * WORLD_W;
      const y = random.next() * WORLD_H;
      const r = 30 + random.next() * 120;
      g.fillStyle = random.pick(['#5a5138', '#4a4f31', '#625739', '#424a30', '#665c3d', '#55583a']);
      g.globalAlpha = 0.14 + random.next() * 0.18;
      g.beginPath();
      g.ellipse(x, y, r, r * 0.7, random.next() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    // Fine grain: thousands of tiny peat speckles.
    for (let i = 0; i < 3500; i += 1) {
      const x = random.next() * WORLD_W;
      const y = random.next() * WORLD_H;
      g.fillStyle = random.pick(['#3f4630', '#6d6244', '#55583a', '#2e3324']);
      g.globalAlpha = 0.25 + random.next() * 0.35;
      g.fillRect(x, y, 2 + random.next() * 2, 2 + random.next() * 2);
    }
    // Woodcut crosshatching (Rev 4): denser, darker strokes in the shadow
    // tones, so the ground reads as carved peat, not flat colour.
    g.globalAlpha = 0.09;
    g.lineWidth = 1.5;
    for (let i = 0; i < 1100; i += 1) {
      const x = random.next() * WORLD_W;
      const y = random.next() * WORLD_H;
      const len = 8 + random.next() * 14;
      g.strokeStyle = random.next() < 0.5 ? '#2e3324' : '#6d6244';
      g.beginPath();
      if (random.next() < 0.5) { g.moveTo(x, y); g.lineTo(x + len, y + len * 0.4); }
      else { g.moveTo(x, y); g.lineTo(x + len, y - len * 0.4); }
      g.stroke();
    }
    g.globalAlpha = 1;
    // Mossy pebbles (Rev 4): tiny grey-green stones scattered on the peat.
    for (let i = 0; i < 320; i += 1) {
      const px = random.next() * WORLD_W;
      const py = random.next() * WORLD_H;
      g.fillStyle = random.pick(['#6d6f66', '#5c6b3e', '#7a7d74']);
      g.globalAlpha = 0.3 + random.next() * 0.4;
      g.beginPath();
      g.ellipse(px, py, 2 + random.next() * 2.5, 1.5 + random.next() * 1.5, random.next() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Grass tufts (Rev 5): small sage-green blade clusters scattered on the
    // peat, so the ground reads as living moor between the pebbles.
    for (let i = 0; i < 260; i += 1) {
      const tx = random.next() * WORLD_W;
      const ty = random.next() * WORLD_H;
      g.strokeStyle = random.pick(['#5c6b3e', '#6d7a45', '#4a5a34']);
      g.globalAlpha = 0.4 + random.next() * 0.35;
      g.lineWidth = 1.5;
      for (let b = -1; b <= 1; b += 1) {
        g.beginPath();
        g.moveTo(tx + b * 3, ty);
        g.quadraticCurveTo(tx + b * 3 + 2, ty - 6, tx + b * 4 + 2, ty - 9 - random.next() * 4);
        g.stroke();
      }
    }
    // Moss patches (Rev 5): soft olive blotches hugging the ground.
    for (let i = 0; i < 140; i += 1) {
      const mx = random.next() * WORLD_W;
      const my = random.next() * WORLD_H;
      g.fillStyle = random.pick(['#5c6b3e', '#4f6034', '#66713f']);
      g.globalAlpha = 0.18 + random.next() * 0.2;
      g.beginPath();
      g.ellipse(mx, my, 6 + random.next() * 14, 4 + random.next() * 8, random.next() * Math.PI, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    // Organic bog pools: layered mud banks, deep gradient water, shoreline reeds.
    for (const bog of world.state.bogs) {
      // Layered mud-bank edges (Rev 5): three soft concentric strokes, dark
      // outer mud fading to a pale inner lip — no dashed white shoreline.
      g.strokeStyle = '#3d3020';
      g.lineWidth = 22;
      g.globalAlpha = 0.55;
      tracePoly(g, bog.points);
      g.stroke();
      g.strokeStyle = '#4a3b28';
      g.lineWidth = 14;
      g.globalAlpha = 0.85;
      tracePoly(g, bog.points);
      g.stroke();
      g.strokeStyle = '#5a4a30';
      g.lineWidth = 7;
      g.globalAlpha = 0.6;
      tracePoly(g, bog.points);
      g.stroke();
      // Deep water: a radial depth gradient, darkest at the centre.
      g.globalAlpha = 1;
      const wgrad = g.createRadialGradient(bog.x, bog.y, bog.r * 0.1, bog.x, bog.y, bog.r);
      wgrad.addColorStop(0, '#0d1a15');
      wgrad.addColorStop(0.55, '#16241f');
      wgrad.addColorStop(1, '#24402f');
      g.fillStyle = wgrad;
      tracePoly(g, bog.points);
      g.fill();
      // Shallow inner contour.
      const inner = bog.points.map((p) => ({ x: bog.x + (p.x - bog.x) * 0.58, y: bog.y + (p.y - bog.y) * 0.58 }));
      g.fillStyle = 'rgba(36,64,47,0.55)';
      tracePoly(g, inner);
      g.fill();
      // A pale glint where the light catches the water.
      g.strokeStyle = 'rgba(190,210,200,0.25)';
      g.lineWidth = 3;
      g.beginPath();
      g.ellipse(bog.x - bog.r * 0.15, bog.y - bog.r * 0.12, bog.r * 0.4, bog.r * 0.2, -0.3, Math.PI * 1.05, Math.PI * 1.6);
      g.stroke();
      // Reeds rooted strictly on the shoreline.
      for (const reed of bog.reeds) {
        g.strokeStyle = '#5d7a3e';
        g.lineWidth = 2.5;
        for (let b = -1; b <= 1; b += 1) {
          g.beginPath();
          g.moveTo(reed.x + b * 5, reed.y);
          g.quadraticCurveTo(reed.x + b * 5 + 3, reed.y - 18 * reed.h, reed.x + b * 5 + 6, reed.y - 30 * reed.h);
          g.stroke();
        }
      }
    }
    // Mossy boulders.
    for (const b of world.state.terrain.boulders) {
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.rot);
      g.fillStyle = '#6d6f66';
      g.beginPath();
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        const rr = b.r * (0.85 + ((i * 37) % 10) / 40);
        if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.75);
        else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.75);
      }
      g.closePath();
      g.fill();
      g.fillStyle = '#5c6b3e';
      g.globalAlpha = 0.8;
      g.beginPath();
      g.ellipse(0, -b.r * 0.25, b.r * 0.7, b.r * 0.35, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.fillStyle = 'rgba(220,225,210,0.25)';
      g.beginPath();
      g.ellipse(-b.r * 0.3, -b.r * 0.4, b.r * 0.3, b.r * 0.15, -0.4, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // Fallen logs: moss-capped pine trunks.
    for (const l of world.state.terrain.logs) {
      g.save();
      g.translate(l.x, l.y);
      g.rotate(l.rot);
      g.fillStyle = '#5d4126';
      g.beginPath();
      g.roundRect(-l.len / 2, -7, l.len, 14, 7);
      g.fill();
      g.fillStyle = '#8a6a42';
      g.beginPath();
      g.ellipse(l.len / 2, 0, 5, 7, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = '#6d4a2a';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(l.len / 2, 0, 3, 4.5, 0, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = '#5c6b3e';
      g.globalAlpha = 0.7;
      g.beginPath();
      g.roundRect(-l.len / 2 + 4, -7, l.len - 8, 5, 2);
      g.fill();
      g.globalAlpha = 1;
      g.restore();
    }
    // Muted wildflowers, ferns and grass tufts — small, never flat ellipses.
    for (const f of world.state.terrain.flowers) {
      g.save();
      g.translate(f.x, f.y);
      if (f.kind === 'flower') {
        g.fillStyle = f.color;
        for (let i = 0; i < 5; i += 1) {
          const a = (i / 5) * Math.PI * 2;
          g.beginPath();
          g.arc(Math.cos(a) * 3 * f.s, Math.sin(a) * 3 * f.s - 3, 2.2 * f.s, 0, Math.PI * 2);
          g.fill();
        }
        g.fillStyle = '#e0a83c';
        g.beginPath();
        g.arc(0, -3, 1.8 * f.s, 0, Math.PI * 2);
        g.fill();
      } else if (f.kind === 'fern') {
        g.strokeStyle = '#5c7a3e';
        g.lineWidth = 1.6;
        for (let i = -2; i <= 2; i += 1) {
          g.beginPath();
          g.moveTo(i * 3 * f.s, 0);
          g.quadraticCurveTo(i * 4 * f.s, -8 * f.s, i * 6 * f.s, -12 * f.s - Math.abs(i));
          g.stroke();
        }
      } else {
        g.strokeStyle = '#6d7a45';
        g.lineWidth = 1.6;
        g.beginPath();
        g.moveTo(0, 0); g.lineTo(2, -7 * f.s);
        g.moveTo(3, 0); g.lineTo(6, -6 * f.s);
        g.stroke();
      }
      g.restore();
    }
    // Heather clusters (Rev 4): the generated patches, painted as small
    // purple-mauve tufts — they were grown but never drawn before.
    for (const h of world.state.heather) {
      if (world.state.terrain.inBog(h.x, h.y)) continue;
      g.fillStyle = ['#b08a9e', '#9a8fb0', '#c9b489'][h.hue];
      g.globalAlpha = 0.75;
      for (let k = 0; k < 5; k += 1) {
        const a = (k / 5) * Math.PI * 2 + h.x * 0.01;
        g.beginPath();
        g.arc(h.x + Math.cos(a) * h.r * 0.45, h.y + Math.sin(a) * h.r * 0.3, 2.5, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.globalAlpha = 1;
    // Worn footpaths from the hearth to the near resources.
    for (const p of world.state.terrain.paths) {
      const mx = (p.x1 + p.x2) / 2 + (p.y2 - p.y1) * 0.12;
      const my = (p.y1 + p.y2) / 2 - (p.x2 - p.x1) * 0.12;
      g.strokeStyle = '#6b5f45';
      g.globalAlpha = 0.3;
      g.lineWidth = 30;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(p.x1, p.y1);
      g.quadraticCurveTo(mx, my, p.x2, p.y2);
      g.stroke();
      g.globalAlpha = 0.18;
      g.lineWidth = 16;
      g.beginPath();
      g.moveTo(p.x1, p.y1);
      g.quadraticCurveTo(mx, my, p.x2, p.y2);
      g.stroke();
      g.globalAlpha = 1;
    }
    // Cracked basalt flagstones: dark flat slabs with split seams.
    for (const f of world.state.terrain.flagstones) {
      g.save();
      g.translate(f.x, f.y);
      g.rotate(f.rot);
      g.fillStyle = '#4a4d52';
      g.beginPath();
      for (let i = 0; i < 6; i += 1) {
        const a = (i / 6) * Math.PI * 2;
        const rr = f.r * (0.85 + ((i * 53) % 10) / 50);
        if (i === 0) g.moveTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.7);
        else g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 0.7);
      }
      g.closePath();
      g.fill();
      g.fillStyle = 'rgba(200,205,215,0.18)';
      g.beginPath();
      g.ellipse(-f.r * 0.25, -f.r * 0.2, f.r * 0.4, f.r * 0.18, -0.3, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(20,20,24,0.7)';
      g.lineWidth = 1.5;
      g.beginPath();
      g.moveTo(-f.r * 0.6, -f.r * 0.1);
      g.lineTo(-f.r * 0.1, f.r * 0.15);
      g.lineTo(f.r * 0.5, -f.r * 0.05);
      g.moveTo(f.r * 0.1, -f.r * 0.4);
      g.lineTo(-f.r * 0.05, f.r * 0.05);
      g.stroke();
      g.restore();
    }
    // Pale white-bark birches: a light trunk with black bark dashes and a
    // sparse yellow-green crown — the north moor's high-contrast landmark.
    for (const b of world.state.terrain.birches) {
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.lean);
      const s = b.s;
      g.fillStyle = 'rgba(0,0,0,0.22)';
      g.beginPath();
      g.ellipse(3 * s, 4 * s, 16 * s, 5 * s, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#e8e4da';
      g.beginPath();
      g.moveTo(-4 * s, 0);
      g.lineTo(-3 * s, -58 * s);
      g.lineTo(3 * s, -58 * s);
      g.lineTo(4 * s, 0);
      g.closePath();
      g.fill();
      g.fillStyle = '#1a1a1c';
      for (let i = 0; i < 6; i += 1) {
        const by = -8 * s - i * 8 * s;
        g.fillRect(-3.5 * s + (i % 2) * 2 * s, by, 3.5 * s, 1.6 * s);
      }
      // Branch forks reaching up into the crown.
      g.strokeStyle = '#3a2c1e';
      g.lineWidth = 2 * s;
      g.beginPath();
      g.moveTo(0, -56 * s); g.lineTo(-9 * s, -66 * s);
      g.moveTo(0, -56 * s); g.lineTo(8 * s, -70 * s);
      g.moveTo(0, -52 * s); g.lineTo(0, -72 * s);
      g.stroke();
      // Three-cluster irregular golden-sage crown (Rev 4): gold, sage and
      // olive, each cluster a different size and tilt.
      g.fillStyle = '#b0a45a';
      g.beginPath();
      g.ellipse(-10 * s, -62 * s, 17 * s, 9 * s, -0.25, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#93ad58';
      g.beginPath();
      g.ellipse(9 * s, -69 * s, 15 * s, 8 * s, 0.22, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#7a9a4a';
      g.beginPath();
      g.ellipse(0, -76 * s, 12 * s, 7 * s, 0, 0, Math.PI * 2);
      g.fill();
      // Dappled shade under the crown: broken dark blobs on the ground.
      g.fillStyle = 'rgba(0,0,0,0.14)';
      g.beginPath();
      g.ellipse(-12 * s, 6 * s, 12 * s, 4 * s, 0, 0, Math.PI * 2);
      g.ellipse(10 * s, 8 * s, 9 * s, 3.5 * s, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // The worn camp clearing: pale trampled peat around the hearth — a dry,
    // flat 240 px-radius meadow.
    const clear = g.createRadialGradient(WORLD_W / 2, WORLD_H / 2, 20, WORLD_W / 2, WORLD_H / 2, 240);
    clear.addColorStop(0, 'rgba(107,95,69,0.6)');
    clear.addColorStop(1, 'rgba(107,95,69,0)');
    g.fillStyle = clear;
    g.beginPath();
    g.ellipse(WORLD_W / 2, WORLD_H / 2, 240, 182, 0, 0, Math.PI * 2);
    g.fill();
    // Beaten-earth ring around the hearth (Rev 4): a worn dirt band with
    // flat flagstones set into it, so the camp reads as lived-in ground.
    g.strokeStyle = '#6b5f45';
    g.globalAlpha = 0.5;
    g.lineWidth = 20;
    g.beginPath();
    g.ellipse(WORLD_W / 2, WORLD_H / 2, 105, 80, 0, 0, Math.PI * 2);
    g.stroke();
    g.globalAlpha = 1;
    for (let i = 0; i < 9; i += 1) {
      const a = (i / 9) * Math.PI * 2 + 0.2;
      const rr = 78 + random.next() * 42;
      const fx = WORLD_W / 2 + Math.cos(a) * rr;
      const fy = WORLD_H / 2 + Math.sin(a) * rr * 0.78;
      g.save();
      g.translate(fx, fy);
      g.rotate(random.next() * Math.PI);
      g.fillStyle = '#4a4d52';
      g.globalAlpha = 0.9;
      g.beginPath();
      g.ellipse(0, 0, 16 + random.next() * 8, 10 + random.next() * 5, 0, 0, Math.PI * 2);
      g.fill();
      g.globalAlpha = 1;
      g.restore();
    }
  }

  function groundShadow(g, x, y, w, shadow) {
    g.save();
    g.fillStyle = `rgba(0,0,0,${shadow.alpha})`;
    g.beginPath();
    g.ellipse(x + shadow.dx * shadow.len * 34, y + 4 + shadow.dy * shadow.len * 10, w * (0.7 + shadow.len * 0.3), w * 0.28, 0, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawPine(g, x, y, scale, sway, resin, shadow) {
    groundShadow(g, x, y, 30 * scale, shadow);
    g.save();
    g.translate(x, y);
    g.rotate(Math.sin(sway) * 0.02);
    // Bark trunk with vertical scoring.
    g.fillStyle = '#3a2c1e';
    g.fillRect(-3.5 * scale, -26 * scale, 7 * scale, 26 * scale);
    g.strokeStyle = '#2a1f14';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(-1 * scale, -24 * scale); g.lineTo(-1 * scale, -2 * scale);
    g.moveTo(1.5 * scale, -24 * scale); g.lineTo(1.5 * scale, -2 * scale);
    g.stroke();
    // Jagged bough edge (Rev 5): a zigzag down each side of the tier
    // triangle, so the pine silhouette reads as ragged boughs, not a cone.
    const jaggedTier = (halfW, apexY, baseY, inset) => {
      g.beginPath();
      g.moveTo(0, apexY);
      for (let i = 1; i <= 3; i += 1) {
        const f = i / 3;
        g.lineTo(-halfW * f + (i % 2 ? 3.5 : -3.5) * scale, apexY + (baseY - apexY) * f);
      }
      g.lineTo(halfW - inset, baseY);
      for (let i = 3; i >= 1; i -= 1) {
        const f = i / 3;
        g.lineTo(halfW * f + (i % 2 ? -3.5 : 3.5) * scale, apexY + (baseY - apexY) * f);
      }
      g.closePath();
    };
    // Multi-tiered boughs: each tier a lit top and a dark underside.
    const tiers = [
      { w: 52, top: -26, h: 34, c: '#2c4a2a', u: '#1d3319' },
      { w: 42, top: -50, h: 32, c: '#33552c', u: '#223a1c' },
      { w: 32, top: -72, h: 30, c: '#2c4a2a', u: '#1d3319' },
      { w: 20, top: -92, h: 26, c: '#3a5c30', u: '#27431f' },
    ];
    for (const tier of tiers) {
      const w = tier.w * scale;
      const h = tier.h * scale;
      const top = tier.top * scale;
      g.fillStyle = tier.u;
      jaggedTier(w / 2, top - h * 0.5, top + h * 0.5, 0);
      g.fill();
      g.fillStyle = tier.c;
      jaggedTier(w / 2 - 3 * scale, top - h * 0.62, top + h * 0.32, 3 * scale);
      g.fill();
      // Needle scatter along the tier edges.
      g.strokeStyle = 'rgba(20,40,16,0.7)';
      g.lineWidth = 1.5;
      for (let k = -2; k <= 2; k += 1) {
        g.beginPath();
        g.moveTo(k * w * 0.18, top + h * 0.3);
        g.lineTo(k * w * 0.18 + 3 * scale, top + h * 0.3 + 6 * scale);
        g.stroke();
      }
    }
    if (resin) {
      g.fillStyle = '#e0a83c';
      for (let i = 0; i < 5; i += 1) {
        g.beginPath();
        g.arc((i - 2) * 7 * scale, -14 * scale - (i % 2) * 18 * scale, 3 * scale, 0, Math.PI * 2);
        g.fill();
      }
    }
    g.restore();
  }

  function drawBasalt(g, x, y, scale) {
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.ellipse(4, 8, 22 * scale, 7 * scale, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6d7078';
    g.beginPath();
    g.moveTo(-22 * scale, 6 * scale);
    g.lineTo(-14 * scale, -18 * scale);
    g.lineTo(2 * scale, -26 * scale);
    g.lineTo(20 * scale, -8 * scale);
    g.lineTo(16 * scale, 8 * scale);
    g.closePath();
    g.fill();
    g.fillStyle = '#8d929e';
    g.beginPath();
    g.moveTo(-14 * scale, -18 * scale);
    g.lineTo(2 * scale, -26 * scale);
    g.lineTo(10 * scale, -12 * scale);
    g.lineTo(-4 * scale, -8 * scale);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(220,225,235,0.35)';
    g.beginPath();
    g.moveTo(-8 * scale, -16 * scale);
    g.lineTo(0, -22 * scale);
    g.lineTo(4 * scale, -14 * scale);
    g.closePath();
    g.fill();
    g.restore();
  }

  function drawBerry(g, x, y, scale, t) {
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(0,0,0,0.25)';
    g.beginPath();
    g.ellipse(0, 4, 26 * scale, 7 * scale, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#3d5230';
    g.beginPath();
    g.ellipse(0, -8 * scale, 26 * scale, 16 * scale, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2c3d22';
    g.beginPath();
    g.ellipse(0, -2 * scale, 22 * scale, 8 * scale, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#d95b43';
    const twinkle = 0.75 + 0.25 * Math.sin(t * 3 + x);
    for (let i = 0; i < 7; i += 1) {
      const a = (i / 7) * Math.PI * 2;
      g.globalAlpha = twinkle;
      g.beginPath();
      g.arc(Math.cos(a) * 16 * scale, -8 * scale + Math.sin(a) * 9 * scale, 3.4 * scale, 0, Math.PI * 2);
      g.fill();
    }
    g.globalAlpha = 1;
    g.restore();
  }

  function drawReeds(g, x, y, scale, t) {
    g.save();
    g.translate(x, y);
    g.strokeStyle = '#7ba05b';
    g.lineWidth = 3 * scale;
    for (let i = -3; i <= 3; i += 1) {
      const sway = Math.sin(t * 1.4 + i + x * 0.01) * 4;
      g.beginPath();
      g.moveTo(i * 6 * scale, 0);
      g.quadraticCurveTo(i * 6 * scale + sway, -20 * scale, i * 6 * scale + sway * 1.6, -34 * scale - Math.abs(i) * -2);
      g.stroke();
    }
    g.fillStyle = '#5d4030';
    g.beginPath();
    g.arc(-6 * scale, -36 * scale, 2.5 * scale, 0, Math.PI * 2);
    g.arc(6 * scale, -38 * scale, 2.5 * scale, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawCampfire(g, x, y, t, lit, shadow) {
    groundShadow(g, x, y, 34, shadow);
    g.save();
    g.translate(x, y);
    // Stone ring.
    g.fillStyle = '#7a7d84';
    for (let i = 0; i < 8; i += 1) {
      const a = (i / 8) * Math.PI * 2;
      g.beginPath();
      g.arc(Math.cos(a) * 26, Math.sin(a) * 17, 6.5, 0, Math.PI * 2);
      g.fill();
    }
    // Glowing red coal bed.
    if (lit) {
      const pulse = 0.75 + 0.25 * Math.sin(t * 6 + x);
      g.fillStyle = `rgba(200,60,20,${0.55 * pulse})`;
      g.beginPath();
      g.ellipse(0, 2, 20, 9, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = `rgba(255,110,30,${0.8 * pulse})`;
      for (const [cx, cy, cr] of [[-8, 0, 4], [2, 3, 5], [9, -1, 4], [-2, -3, 3.5], [6, 4, 3]]) {
        g.beginPath();
        g.arc(cx, cy, cr, 0, Math.PI * 2);
        g.fill();
      }
    }
    // Crossed charred logs.
    g.strokeStyle = '#2e2018';
    g.lineWidth = 7;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-16, 5); g.lineTo(16, -5);
    g.moveTo(16, 5); g.lineTo(-16, -5);
    g.stroke();
    g.strokeStyle = 'rgba(255,120,40,0.5)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(-12, 4); g.lineTo(12, -4);
    g.stroke();
    if (lit) {
      const flick = 1 + 0.18 * Math.sin(t * 11 + x) + 0.1 * Math.sin(t * 23);
      const flame = (h, w, color) => {
        g.fillStyle = color;
        g.beginPath();
        g.moveTo(0, -h * flick);
        g.quadraticCurveTo(w, -h * 0.4, 0, 0);
        g.quadraticCurveTo(-w, -h * 0.4, 0, -h * flick);
        g.fill();
      };
      flame(40, 15, '#c93c14');
      flame(34, 13, '#e8702a');
      flame(24, 9, '#f4a63c');
      flame(14, 5, '#ffe08a');
    }
    g.restore();
  }

  function drawPalisade(g, x, y, angle, shadow) {
    groundShadow(g, x, y, 40, shadow);
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    for (let i = -3; i <= 3; i += 1) {
      const h = 62 + ((i * 13) % 3) * 4;
      g.fillStyle = i % 2 ? '#7a5c38' : '#8a6a42';
      g.beginPath();
      g.moveTo(i * 13 - 7, -h);
      g.lineTo(i * 13 + 7, -h);
      g.lineTo(i * 13 + 7, 0);
      g.lineTo(i * 13 - 7, 0);
      g.closePath();
      g.fill();
      g.beginPath();
      g.moveTo(i * 13 - 7, -h);
      g.lineTo(i * 13, -h - 12);
      g.lineTo(i * 13 + 7, -h);
      g.closePath();
      g.fill();
      g.strokeStyle = 'rgba(40,26,12,0.6)';
      g.lineWidth = 1;
      g.beginPath();
      g.moveTo(i * 13, -h + 6);
      g.lineTo(i * 13, -8);
      g.stroke();
    }
    // Two horizontal cross-rails, bound.
    g.fillStyle = '#5d4126';
    g.fillRect(-52, -44, 104, 7);
    g.fillRect(-52, -20, 104, 7);
    g.strokeStyle = '#c9a24b';
    g.lineWidth = 1.5;
    for (const bx of [-39, 0, 39]) {
      g.beginPath();
      g.moveTo(bx - 4, -48); g.lineTo(bx + 4, -40);
      g.moveTo(bx - 4, -24); g.lineTo(bx + 4, -16);
      g.stroke();
    }
    g.restore();
  }

  function drawTrap(g, x, y, armed, shadow) {
    groundShadow(g, x, y, 32, shadow);
    g.save();
    g.translate(x, y);
    // Dark earth trench with a mounded rim.
    g.fillStyle = '#2e2018';
    g.beginPath();
    g.ellipse(0, 0, 32, 15, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#4a3b28';
    g.beginPath();
    g.ellipse(0, -2, 34, 9, 0, Math.PI, Math.PI * 2);
    g.fill();
    if (armed) {
      for (let i = -2; i <= 2; i += 1) {
        const lean = i * 4;
        g.strokeStyle = '#8a6a42';
        g.lineWidth = 4;
        g.beginPath();
        g.moveTo(i * 11, 8);
        g.lineTo(i * 11 + lean, -18);
        g.stroke();
        g.fillStyle = '#e8dcc4';
        g.beginPath();
        g.moveTo(i * 11 + lean - 3, -18);
        g.lineTo(i * 11 + lean + 2, -28);
        g.lineTo(i * 11 + lean + 5, -16);
        g.closePath();
        g.fill();
      }
    } else {
      // Sprung: spikes splayed flat, darkened.
      g.strokeStyle = '#5d4126';
      g.lineWidth = 4;
      for (let i = -2; i <= 2; i += 1) {
        g.beginPath();
        g.moveTo(i * 11, 6);
        g.lineTo(i * 11 + 14, -2);
        g.stroke();
      }
    }
    g.restore();
  }

  function drawBrazier(g, x, y, t, shadow) {
    groundShadow(g, x, y, 30, shadow);
    g.save();
    g.translate(x, y);
    // Forged iron tripod.
    g.strokeStyle = '#2e2e32';
    g.lineWidth = 6;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-14, -4); g.lineTo(-20, 26);
    g.moveTo(14, -4); g.lineTo(20, 26);
    g.moveTo(0, -2); g.lineTo(0, 26);
    g.stroke();
    // Iron bowl.
    g.fillStyle = '#3a3d44';
    g.beginPath();
    g.ellipse(0, -6, 28, 11, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#55585f';
    g.beginPath();
    g.ellipse(0, -8, 28, 8, 0, Math.PI, Math.PI * 2);
    g.fill();
    // Roaring orange coals.
    const flick = 1 + 0.15 * Math.sin(t * 13 + y);
    g.fillStyle = '#ff7a20';
    for (const [cx, cy, cr] of [[-12, -8, 5], [0, -10, 6], [12, -8, 5], [-5, -6, 4], [7, -6, 4]]) {
      g.beginPath();
      g.arc(cx, cy, cr * flick, 0, Math.PI * 2);
      g.fill();
    }
    const flame = (h, w, color) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, -h * flick);
      g.quadraticCurveTo(w, -h * 0.4, 0, -8);
      g.quadraticCurveTo(-w, -h * 0.4, 0, -h * flick);
      g.fill();
    };
    flame(44, 15, '#e8702a');
    flame(32, 11, '#f4a63c');
    flame(20, 7, '#ffe08a');
    g.restore();
  }

  function drawLeanTo(g, x, y, shadow) {
    groundShadow(g, x, y, 44, shadow);
    g.save();
    g.translate(x, y);
    // Two front poles.
    g.strokeStyle = '#4a3220';
    g.lineWidth = 5;
    g.lineCap = 'round';
    g.beginPath();
    g.moveTo(-30, 0); g.lineTo(-26, -46);
    g.moveTo(30, 0); g.lineTo(26, -46);
    g.stroke();
    // Dark interior.
    g.fillStyle = '#1d160e';
    g.beginPath();
    g.moveTo(-28, 0);
    g.lineTo(28, 0);
    g.lineTo(24, -40);
    g.lineTo(-24, -40);
    g.closePath();
    g.fill();
    // Sloped thatch roof.
    g.fillStyle = '#a98d5f';
    g.beginPath();
    g.moveTo(-34, -38);
    g.lineTo(34, -38);
    g.lineTo(26, -52);
    g.lineTo(-26, -52);
    g.closePath();
    g.fill();
    // Pitched thatch-and-pole rafters (Rev 4): poles run up the slope over
    // the thatch, and the roof shades darker on the far side.
    g.strokeStyle = '#4a3220';
    g.lineWidth = 3.5;
    for (const rx of [-24, -8, 8, 24]) {
      g.beginPath();
      g.moveTo(rx, -38);
      g.lineTo(rx * 0.75, -53);
      g.stroke();
    }
    g.fillStyle = 'rgba(60,40,20,0.3)';
    g.beginPath();
    g.moveTo(0, -38);
    g.lineTo(34, -38);
    g.lineTo(26, -52);
    g.lineTo(0, -52);
    g.closePath();
    g.fill();
    g.strokeStyle = '#7a5c38';
    g.lineWidth = 1.5;
    for (let i = 0; i < 4; i += 1) {
      g.beginPath();
      g.moveTo(-30 + i * 3, -40 - i * 3);
      g.lineTo(30 - i * 3, -40 - i * 3);
      g.stroke();
    }
    // Thatch fringe along the roof lip.
    g.strokeStyle = '#c9a06a';
    g.lineWidth = 1.5;
    for (let i = -4; i <= 4; i += 1) {
      g.beginPath();
      g.moveTo(i * 7, -38);
      g.lineTo(i * 7 + 2, -33);
      g.stroke();
    }
    // Bedroll under the roof.
    g.fillStyle = '#5d4030';
    g.beginPath();
    g.roundRect(-16, -6, 32, 8, 4);
    g.fill();
    g.restore();
  }

  function drawBoar(g, x, y, angle, t, flash, state) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(1.6, 1.6);
    const trotting = state === 'charge' || state === 'stalk';
    const bob = trotting ? Math.sin(t * 12) * 2 : Math.sin(t * 3) * 1;
    // Charge telegraph: dust lane along the charge line.
    if (state === 'charge') {
      g.save();
      g.globalAlpha = 0.2;
      g.fillStyle = '#c9b489';
      for (let i = 0; i < 5; i += 1) {
        const px = -30 - i * 18;
        const pr = 8 + ((t * 40 + i * 23) % 14);
        g.beginPath();
        g.arc(px, bob + Math.sin(i * 2.2) * 8, pr, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 0.12;
      g.strokeStyle = '#c9b489';
      g.lineWidth = 26;
      g.beginPath();
      g.moveTo(-120, 0);
      g.lineTo(10, 0);
      g.stroke();
      g.restore();
    }
    // Ground shadow.
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(0, 14, 26, 7, 0, 0, Math.PI * 2);
    g.fill();
    // Four stub legs, trotting, with dark hooves.
    g.strokeStyle = '#3a2418';
    g.lineWidth = 5;
    g.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const lx = -16 + (i % 2) * 30;
      const ly = i < 2 ? -8 : 8;
      const swing = trotting ? Math.sin(t * 12 + i * Math.PI) * 5 : 0;
      g.beginPath();
      g.moveTo(lx, ly * 0.6);
      g.lineTo(lx + swing, 12);
      g.stroke();
      // Four distinct trotting hooves (Rev 4, Rev 5): dark, square and
      // separated — grounded, with no pale outline (the old white stroke
      // read as floating "C" marks under the feet).
      g.fillStyle = '#160d04';
      g.beginPath();
      g.roundRect(lx + swing - 3.5, 10, 7, 5, 1.5);
      g.fill();
    }
    // Stocky body.
    g.fillStyle = '#5d4030';
    g.beginPath();
    g.ellipse(0, bob, 28, 18, 0, 0, Math.PI * 2);
    g.fill();
    // Hit-flash: a translucent white overlay on the body only, never a blob.
    if (flash) {
      g.save();
      g.globalAlpha = 0.5;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(0, bob, 28, 18, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    // Dark layered fur ridge (Rev 4, Rev 5): a low dark stripe along the
    // spine with two staggered rows of short rounded bristles rooted in it,
    // so the back reads as smooth layered fur, not a row of loose spikes.
    g.fillStyle = '#2e1a0e';
    g.beginPath();
    g.ellipse(0, bob - 12, 24, 5, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#241608';
    for (let i = -3; i <= 3; i += 1) {
      const bx = i * 7;
      const by = -13 + bob - Math.abs(i) * 0.8;
      const tip = -20 + bob - Math.abs(i) * 0.5;
      g.beginPath();
      g.moveTo(bx - 3.5, by + 2);
      g.lineTo(bx + 1, tip);
      g.lineTo(bx + 4.5, by + 2);
      g.closePath();
      g.fill();
    }
    g.fillStyle = '#3a2418';
    for (let i = -2; i <= 2; i += 1) {
      const bx = i * 7 + 3.5;
      const by = -11 + bob - Math.abs(i) * 0.8;
      g.beginPath();
      g.moveTo(bx - 2.5, by + 2);
      g.lineTo(bx + 1, by - 5.5);
      g.lineTo(bx + 3.5, by + 2);
      g.closePath();
      g.fill();
    }
    // Head with a sharpened wedge snout.
    g.fillStyle = '#4a2f22';
    g.beginPath();
    g.ellipse(26, bob - 2, 13, 10, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#6d4a35';
    g.beginPath();
    g.moveTo(32, bob - 6);
    g.lineTo(44, bob - 2);
    g.lineTo(32, bob + 6);
    g.closePath();
    g.fill();
    // Curved ivory tusks.
    g.strokeStyle = '#e8dcc4';
    g.lineWidth = 2.5;
    g.beginPath();
    g.moveTo(34, bob + 4);
    g.quadraticCurveTo(42, bob + 2, 44, bob - 6);
    g.stroke();
    g.beginPath();
    g.moveTo(34, bob + 6);
    g.quadraticCurveTo(40, bob + 6, 42, bob + 1);
    g.stroke();
    // Eye.
    g.fillStyle = '#1a1210';
    g.beginPath();
    g.arc(29, bob - 6, 2.2, 0, Math.PI * 2);
    g.fill();
    g.restore();
  }

  function drawWolf(g, x, y, angle, t, flash, state, rimAngle) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(1.7, 1.7);
    const trotting = state === 'charge' || state === 'stalk';
    const bob = trotting ? Math.sin(t * 12) * 2 : Math.sin(t * 2.5) * 1;
    // Ground shadow.
    g.fillStyle = 'rgba(0,0,0,0.32)';
    g.beginPath();
    g.ellipse(0, 14, 26, 7, 0, 0, Math.PI * 2);
    g.fill();
    // Four legs, articulated trot — slim, lean.
    g.strokeStyle = '#2e2e36';
    g.lineWidth = 4;
    g.lineCap = 'round';
    for (let i = 0; i < 4; i += 1) {
      const lx = -15 + (i % 2) * 28;
      const ly = i < 2 ? -7 : 7;
      const swing = trotting ? Math.sin(t * 12 + i * Math.PI * 0.9) * 7 : Math.sin(t * 2 + i) * 1.5;
      g.beginPath();
      g.moveTo(lx, ly * 0.6);
      g.lineTo(lx + swing, 12);
      g.stroke();
    }
    // Tail, curved with a tuft.
    g.strokeStyle = '#3a3a44';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(-24, bob - 2);
    g.quadraticCurveTo(-38, bob - 8, -42, bob - 18 + Math.sin(t * 5) * 3);
    g.stroke();
    // Lean tapered body: deep chest, narrow hips — a quadrupedal canine,
    // not a wide capsule. The spine slopes down from the shoulders.
    g.fillStyle = '#3a3a44';
    g.beginPath();
    g.moveTo(-26, bob - 1);
    g.quadraticCurveTo(-12, bob - 13, 8, bob - 11);
    g.quadraticCurveTo(22, bob - 10, 27, bob - 2);
    g.quadraticCurveTo(25, bob + 7, 10, bob + 8);
    g.quadraticCurveTo(-8, bob + 9, -24, bob + 4);
    g.closePath();
    g.fill();
    // Hit-flash: a translucent white overlay on the body only, never a blob.
    if (flash) {
      g.save();
      g.globalAlpha = 0.5;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(-26, bob - 1);
      g.quadraticCurveTo(-12, bob - 13, 8, bob - 11);
      g.quadraticCurveTo(22, bob - 10, 27, bob - 2);
      g.quadraticCurveTo(25, bob + 7, 10, bob + 8);
      g.quadraticCurveTo(-8, bob + 9, -24, bob + 4);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Lighter belly, tucked under the chest.
    g.fillStyle = '#55555e';
    g.beginPath();
    g.ellipse(4, bob + 6, 14, 4.5, 0, 0, Math.PI * 2);
    g.fill();
    // Head: wedge with snout, pointed ears.
    g.fillStyle = '#3a3a44';
    g.beginPath();
    g.moveTo(18, bob - 10);
    g.lineTo(38, bob - 4);
    g.lineTo(38, bob + 4);
    g.lineTo(18, bob + 6);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(20, bob - 10);
    g.lineTo(24, bob - 22);
    g.lineTo(30, bob - 10);
    g.closePath();
    g.fill();
    g.beginPath();
    g.moveTo(28, bob - 9);
    g.lineTo(33, bob - 21);
    g.lineTo(38, bob - 8);
    g.closePath();
    g.fill();
    // Snout and nose.
    g.fillStyle = '#2c2c34';
    g.beginPath();
    g.ellipse(38, bob, 5, 3.5, 0, 0, Math.PI * 2);
    g.fill();
    // Glowing amber eyes.
    const glow = (ex, ey) => {
      const grad = g.createRadialGradient(ex, ey, 0, ex, ey, 7);
      grad.addColorStop(0, 'rgba(255,180,60,0.9)');
      grad.addColorStop(1, 'rgba(255,180,60,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(ex, ey, 7, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#ffb43c';
      g.beginPath();
      g.arc(ex, ey, 2.4, 0, Math.PI * 2);
      g.fill();
    };
    glow(30, bob - 6);
    glow(34, bob - 1);
    g.restore();
  }

  function drawLurker(g, x, y, angle, t, flash) {
    g.save();
    g.translate(x, y);
    g.rotate(angle);
    g.scale(1.35, 1.35);
    const bob = Math.sin(t * 3) * 2;
    g.fillStyle = 'rgba(0,0,0,0.3)';
    g.beginPath();
    g.ellipse(0, 15, 26, 7, 0, 0, Math.PI * 2);
    g.fill();
    g.fillStyle = '#2c4438';
    g.beginPath();
    g.ellipse(0, bob, 28, 17, 0, 0, Math.PI * 2);
    g.fill();
    // Hit-flash: a translucent white overlay on the body only, never a blob.
    if (flash) {
      g.save();
      g.globalAlpha = 0.5;
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.ellipse(0, bob, 28, 17, 0, 0, Math.PI * 2);
      g.fill();
      g.restore();
    }
    g.fillStyle = '#3d5c4a';
    g.beginPath();
    g.ellipse(0, bob + 7, 20, 7, 0, 0, Math.PI * 2);
    g.fill();
    // Pale green eyes.
    const glow = (ex, ey) => {
      const grad = g.createRadialGradient(ex, ey, 0, ex, ey, 8);
      grad.addColorStop(0, 'rgba(201,214,107,0.9)');
      grad.addColorStop(1, 'rgba(201,214,107,0)');
      g.fillStyle = grad;
      g.beginPath();
      g.arc(ex, ey, 8, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#c9d66b';
      g.beginPath();
      g.arc(ex, ey, 3, 0, Math.PI * 2);
      g.fill();
    };
    glow(20, bob - 8);
    glow(20, bob + 4);
    g.strokeStyle = '#1d2b26';
    g.lineWidth = 3;
    for (let i = -1; i <= 1; i += 1) {
      g.beginPath();
      g.moveTo(i * 10, -14 + bob);
      g.quadraticCurveTo(i * 12, -24 + bob, i * 10, -30 + bob);
      g.stroke();
    }
    g.restore();
  }

  function drawWisp(g, x, y, t, flash) {
    const pulse = 1 + 0.22 * Math.sin(t * 4 + x * 0.1);
    g.save();
    g.translate(x, y);
    g.scale(1.3, 1.3);
    // Cold halo.
    const halo = g.createRadialGradient(0, -6, 4, 0, -6, 44 * pulse);
    halo.addColorStop(0, 'rgba(127,212,232,0.28)');
    halo.addColorStop(0.6, 'rgba(138,127,232,0.12)');
    halo.addColorStop(1, 'rgba(138,127,232,0)');
    g.fillStyle = halo;
    g.beginPath();
    g.arc(0, -6, 44 * pulse, 0, Math.PI * 2);
    g.fill();
    // Tattered flame: violet outer, cyan mid, pale core — no face.
    const flameLayer = (h, w, color, wobble) => {
      g.fillStyle = color;
      g.beginPath();
      g.moveTo(0, -h * pulse);
      g.quadraticCurveTo(w + wobble, -h * 0.35, w * 0.4, 2);
      g.quadraticCurveTo(0, 8, -w * 0.4, 2);
      g.quadraticCurveTo(-w - wobble, -h * 0.35, 0, -h * pulse);
      g.fill();
    };
    flameLayer(34, 13, 'rgba(138,127,232,0.85)', Math.sin(t * 3) * 4);
    flameLayer(26, 9, 'rgba(127,212,232,0.9)', Math.sin(t * 5 + 1) * 3);
    flameLayer(16, 5, flash ? '#ffffff' : '#e8fbff', 0);
    // Glowing core rings.
    g.strokeStyle = `rgba(232,251,255,${0.55 + 0.3 * Math.sin(t * 4)})`;
    g.lineWidth = 1.5;
    g.beginPath();
    g.arc(0, -8, (8 + 2 * Math.sin(t * 4)) * pulse, 0, Math.PI * 2);
    g.stroke();
    g.strokeStyle = 'rgba(127,212,232,0.4)';
    g.beginPath();
    g.arc(0, -8, (14 + 3 * Math.sin(t * 3 + 1)) * pulse, 0, Math.PI * 2);
    g.stroke();
    // Drifting smoke tendrils.
    g.strokeStyle = 'rgba(159,190,220,0.35)';
    g.lineWidth = 2.5;
    for (let i = 0; i < 3; i += 1) {
      const ph = t * 1.5 + i * 2.1;
      g.beginPath();
      g.moveTo(-6 + i * 6, 4);
      g.quadraticCurveTo(-10 + i * 6 + Math.sin(ph) * 6, 18, -4 + i * 5 + Math.sin(ph + 1) * 8, 32 + (i % 2) * 6);
      g.stroke();
    }
    g.restore();
  }

  function drawPlayer(g, player, hasSpear, t) {
    g.save();
    g.translate(player.x, player.y);
    g.scale(1.6, 1.6);
    if (player.hurtFlash > 0) g.globalAlpha = 0.6 + 0.4 * Math.sin(t * 30);
    const stride = player.moving ? Math.sin(player.steps) : 0;
    const bob = player.moving ? Math.abs(Math.sin(player.steps)) * 2 : Math.sin(t * 2) * 0.8;
    // Grounded contact shadow: dark and tight under the boots.
    g.fillStyle = 'rgba(0,0,0,0.42)';
    g.beginPath();
    g.ellipse(0, 13, 19, 7, 0, 0, Math.PI * 2);
    g.fill();
    // Striding boots.
    g.fillStyle = '#2e2018';
    g.beginPath();
    g.roundRect(-9, 6 + stride * 2, 7, 8, 2);
    g.fill();
    g.beginPath();
    g.roundRect(2, 6 - stride * 2, 7, 8, 2);
    g.fill();
    // Dark ranger cloak with a crisp dark woodcut outline.
    g.fillStyle = '#4a3b28';
    g.beginPath();
    g.moveTo(0, -28 + bob * 0.4);
    g.quadraticCurveTo(16, -6, 13, 12);
    g.lineTo(-13, 12);
    g.quadraticCurveTo(-16, -6, 0, -28 + bob * 0.4);
    g.fill();
    g.strokeStyle = '#1a1410';
    g.lineWidth = 2.5;
    g.stroke();
    // Rich cream-ivory fur-trimmed mantle at the shoulders: a deep
    // zigzag collar over a second ivory band, so the silhouette reads
    // as fur, not flat cloth.
    g.fillStyle = '#f2e8d0';
    g.beginPath();
    g.moveTo(-14, -14 + bob * 0.4);
    g.lineTo(-9, -23 + bob * 0.4);
    g.lineTo(-5, -15 + bob * 0.4);
    g.lineTo(0, -24 + bob * 0.4);
    g.lineTo(5, -15 + bob * 0.4);
    g.lineTo(9, -23 + bob * 0.4);
    g.lineTo(14, -14 + bob * 0.4);
    g.lineTo(12, -8 + bob * 0.4);
    g.lineTo(-12, -8 + bob * 0.4);
    g.closePath();
    g.fill();
    g.strokeStyle = '#1a1410';
    g.lineWidth = 1.5;
    g.stroke();
    g.fillStyle = '#e8d3a8';
    g.beginPath();
    g.moveTo(-12, -8 + bob * 0.4);
    g.lineTo(12, -8 + bob * 0.4);
    g.lineTo(10, -4 + bob * 0.4);
    g.lineTo(-10, -4 + bob * 0.4);
    g.closePath();
    g.fill();
    // Pack on the back.
    g.fillStyle = '#5d4030';
    g.beginPath();
    g.roundRect(-16, -14 + bob * 0.4, 8, 14, 3);
    g.fill();
    g.fillStyle = '#7a5c38';
    g.fillRect(-16, -8 + bob * 0.4, 8, 2);
    // Hood and face, outlined so the head reads at thumbnail scale.
    g.fillStyle = '#3a2c1e';
    g.beginPath();
    g.arc(0, -21 + bob * 0.4, 9.5, 0, Math.PI * 2);
    g.fill();
    g.strokeStyle = '#1a1410';
    g.lineWidth = 2;
    g.stroke();
    g.fillStyle = '#e8d3a8';
    g.beginPath();
    g.arc(3, -21 + bob * 0.4, 5, -1.2, 1.2);
    g.fill();
    g.fillStyle = '#1a1410';
    g.beginPath();
    g.arc(4.5, -22.5 + bob * 0.4, 1.1, 0, Math.PI * 2);
    g.fill();
    // Chunky Flint Spear, held diagonally at the side (Rev 4): a fixed
    // diagonal offset from the facing angle, carried low at the hip, so the
    // shaft never bisects the keeper's face when facing up or down.
    if (hasSpear) {
      const thrust = player.attackAnim > 0 ? (0.3 - player.attackAnim) * 170 : 0;
      g.save();
      g.rotate(player.angle + 0.55);
      g.translate(thrust, 12);
      g.strokeStyle = '#6d4a2a';
      g.lineWidth = 6;
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(-22, 4);
      g.lineTo(38, 4);
      g.stroke();
      // Binding wraps at the head.
      g.strokeStyle = '#c9a24b';
      g.lineWidth = 2;
      for (const bx of [30, 34, 38]) {
        g.beginPath();
        g.moveTo(bx, 0);
        g.lineTo(bx, 8);
        g.stroke();
      }
      // Pale chipped flint head.
      g.fillStyle = '#d8d2c2';
      g.beginPath();
      g.moveTo(38, 4);
      g.lineTo(54, -2);
      g.lineTo(59, 4);
      g.lineTo(54, 10);
      g.closePath();
      g.fill();
      g.fillStyle = '#b8b2a2';
      g.beginPath();
      g.moveTo(46, 4);
      g.lineTo(54, 0);
      g.lineTo(54, 8);
      g.closePath();
      g.fill();
      g.restore();
    }
    // Torch flame in the off hand.
    if (player.torchLit) {
      g.save();
      g.rotate(player.angle + 2.4);
      g.strokeStyle = '#6d4a2a';
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(22, 0);
      g.stroke();
      const flick = 1 + 0.2 * Math.sin(t * 15);
      g.fillStyle = '#f4a63c';
      g.beginPath();
      g.moveTo(22, -11 * flick);
      g.quadraticCurveTo(29, -2, 22, 3);
      g.quadraticCurveTo(15, -2, 22, -11 * flick);
      g.fill();
      g.fillStyle = '#ffe08a';
      g.beginPath();
      g.moveTo(22, -6 * flick);
      g.quadraticCurveTo(25, -1, 22, 2);
      g.quadraticCurveTo(19, -1, 22, -6 * flick);
      g.fill();
      g.restore();
    }
    g.restore();
  }

  // Build-mode ghost: a translucent green silhouette of the actual
  // structure being placed — the keeper sees what the building will be.
  function drawGhost(g, kind, x, y) {
    g.save();
    g.translate(x, y);
    g.fillStyle = 'rgba(127,176,105,0.5)';
    g.strokeStyle = '#c9e8b8';
    g.lineWidth = 2;
    if (kind === 'palisade') {
      for (let i = -3; i <= 3; i += 1) {
        const h = 56 + ((i * 13) % 3) * 4;
        g.beginPath();
        g.moveTo(i * 13 - 7, -h);
        g.lineTo(i * 13, -h - 12);
        g.lineTo(i * 13 + 7, -h);
        g.lineTo(i * 13 + 7, 0);
        g.lineTo(i * 13 - 7, 0);
        g.closePath();
        g.fill();
        g.stroke();
      }
      g.fillRect(-52, -44, 104, 7);
    } else if (kind === 'brazier') {
      g.lineWidth = 5;
      g.beginPath();
      g.moveTo(-14, -4); g.lineTo(-20, 26);
      g.moveTo(14, -4); g.lineTo(20, 26);
      g.moveTo(0, -2); g.lineTo(0, 26);
      g.stroke();
      g.beginPath();
      g.ellipse(0, -6, 28, 11, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(0, -44);
      g.quadraticCurveTo(13, -18, 0, -8);
      g.quadraticCurveTo(-13, -18, 0, -44);
      g.fill();
    } else if (kind === 'lean-to') {
      g.beginPath();
      g.moveTo(-34, -38);
      g.lineTo(34, -38);
      g.lineTo(26, -52);
      g.lineTo(-26, -52);
      g.closePath();
      g.fill();
      g.stroke();
      g.lineWidth = 4;
      g.beginPath();
      g.moveTo(-30, 0); g.lineTo(-26, -46);
      g.moveTo(30, 0); g.lineTo(26, -46);
      g.stroke();
      g.beginPath();
      g.roundRect(-16, -6, 32, 8, 4);
      g.fill();
    } else if (kind === 'trap') {
      g.beginPath();
      g.ellipse(0, 0, 32, 15, 0, 0, Math.PI * 2);
      g.fill();
      g.stroke();
      g.lineWidth = 3;
      for (let i = -2; i <= 2; i += 1) {
        g.beginPath();
        g.moveTo(i * 11, 8);
        g.lineTo(i * 11 + i * 4, -18);
        g.stroke();
      }
    } else {
      // Campfire: stone ring and flame.
      for (let i = 0; i < 8; i += 1) {
        const a = (i / 8) * Math.PI * 2;
        g.beginPath();
        g.arc(Math.cos(a) * 26, Math.sin(a) * 17, 6.5, 0, Math.PI * 2);
        g.fill();
      }
      g.beginPath();
      g.moveTo(0, -40);
      g.quadraticCurveTo(15, -16, 0, 0);
      g.quadraticCurveTo(-15, -16, 0, -40);
      g.fill();
    }
    g.restore();
  }

  function draw(game, t) {
    const { world, entities, player, inventory, crafting } = game;
    const camX = clamp(player.x - VIEW_W / 2, 0, WORLD_W - VIEW_W);
    const camY = clamp(player.y - VIEW_H / 2, 0, WORLD_H - VIEW_H);
    ctx.clearRect(0, 0, VIEW_W, VIEW_H);
    ctx.drawImage(ground, camX, camY, VIEW_W, VIEW_H, 0, 0, VIEW_W, VIEW_H);
    const shadow = shadowFor(world);

    // Combat clock (Rev 5): the E-pill stays hidden for 1.5 s after any
    // attack or hit, so it never prints over a fight.
    if (player.attackAnim > 0 || player.hurtFlash > 0 || entities.creatures.some((c) => c.hitFlash > 0)) lastCombatAt = t;

    // Ground-level telegraphs, before anything that stands on the moor.
    for (const c of entities.creatures) {
      const dx = player.x - c.x;
      const dy = player.y - c.y;
      const dist = Math.hypot(dx, dy);
      if (c.kind === 'wolf' && (c.state === 'stalk' || c.state === 'charge') && dist < 340) {
        const ang = Math.atan2(dy, dx);
        const sx = c.x - camX;
        const sy = c.y - camY;
        const grad = ctx.createLinearGradient(sx, sy, sx + Math.cos(ang) * dist * 0.85, sy + Math.sin(ang) * dist * 0.85);
        grad.addColorStop(0, 'rgba(232,80,40,0.38)');
        grad.addColorStop(1, 'rgba(232,80,40,0.08)');
        ctx.save();
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        const spread = 0.3;
        ctx.lineTo(sx + Math.cos(ang - spread) * dist * 0.85, sy + Math.sin(ang - spread) * dist * 0.85);
        ctx.lineTo(sx + Math.cos(ang + spread) * dist * 0.85, sy + Math.sin(ang + spread) * dist * 0.85);
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(255,120,60,0.65)';
        ctx.lineWidth = 1.5;
        ctx.stroke();
        ctx.restore();
      }
    }

    // Everything that stands on the moor, in y-order for the 3/4 view.
    const drawables = [];
    const camp = { x: WORLD_W / 2, y: WORLD_H / 2 };
    for (const r of world.state.resources) drawables.push({ y: r.y, draw: (g) => {
      if (r.kind === 'pine' || r.kind === 'resin') {
        // Canopy fade (Rev 5): a pine whose canopy (centre ~55 px above its
        // base) hangs within 48 px of the keeper or any creature fades to
        // 0.45 alpha, so a tree can never hide the protagonist or a fighting
        // wolf.
        const nearFighter = [player, ...entities.creatures].some((e) =>
          Math.hypot(r.x - e.x, (r.y - 55) - e.y) < 48 || Math.hypot(r.x - e.x, r.y - e.y) < 48);
        g.save();
        if (nearFighter) g.globalAlpha = 0.45;
        drawPine(g, r.x - camX, r.y - camY, 1, r.sway + t * 0.3, r.kind === 'resin', shadow);
        // Warm firelight rim (Rev 5): a short amber highlight on the trunk
        // side facing the hearth, for trees within ~500 px of camp.
        if (Math.hypot(r.x - camp.x, r.y - camp.y) < 500) {
          const side = camp.x >= r.x ? 1 : -1;
          g.strokeStyle = 'rgba(244,166,60,0.5)';
          g.lineWidth = 2;
          g.beginPath();
          g.moveTo(r.x - camX + side * 3.5, r.y - camY - 24);
          g.lineTo(r.x - camX + side * 3.5, r.y - camY - 2);
          g.stroke();
        }
        g.restore();
      }
      else if (r.kind === 'basalt') drawBasalt(g, r.x - camX, r.y - camY, 1);
      else if (r.kind === 'berry') drawBerry(g, r.x - camX, r.y - camY, 1, t);
      else if (r.kind === 'reed') drawReeds(g, r.x - camX, r.y - camY, 1, t);
    } });
    // Chopped stumps (Rev 5): felled pines leave a visible stump behind.
    for (const st of world.state.stumps) drawables.push({ y: st.y, draw: (g) => {
      g.save();
      g.translate(st.x - camX, st.y - camY);
      g.fillStyle = 'rgba(0,0,0,0.25)';
      g.beginPath();
      g.ellipse(2, 4, 16, 5, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#5d4126';
      g.beginPath();
      g.ellipse(0, 0, 14, 9, 0, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#8a6a42';
      g.beginPath();
      g.ellipse(0, -2, 11, 6.5, 0, 0, Math.PI * 2);
      g.fill();
      g.strokeStyle = 'rgba(90,60,30,0.8)';
      g.lineWidth = 1;
      g.beginPath();
      g.ellipse(0, -2, 7, 4, 0, 0, Math.PI * 2);
      g.stroke();
      g.beginPath();
      g.ellipse(0, -2, 3.5, 2, 0, 0, Math.PI * 2);
      g.stroke();
      g.restore();
    } });
    for (const s of world.state.structures) drawables.push({ y: s.y, draw: (g) => {
      if (s.kind === 'campfire') drawCampfire(g, s.x - camX, s.y - camY, t, world.state.campfire.lit, shadow);
      else if (s.kind === 'palisade') drawPalisade(g, s.x - camX, s.y - camY, s.angle, shadow);
      else if (s.kind === 'trap') drawTrap(g, s.x - camX, s.y - camY, s.armed, shadow);
      else if (s.kind === 'brazier') drawBrazier(g, s.x - camX, s.y - camY, t, shadow);
      else if (s.kind === 'lean-to') drawLeanTo(g, s.x - camX, s.y - camY, shadow);
    } });
    for (const c of entities.creatures) drawables.push({ y: c.y, draw: (g) => {
      const flash = c.hitFlash > 0;
      const rim = Math.atan2(camp.y - c.y, camp.x - c.x) - c.angle;
      if (c.kind === 'boar') drawBoar(g, c.x - camX, c.y - camY, c.angle, t, flash, c.state);
      else if (c.kind === 'wolf') drawWolf(g, c.x - camX, c.y - camY, c.angle, t, flash, c.state, rim);
      else if (c.kind === 'lurker') drawLurker(g, c.x - camX, c.y - camY, c.angle, t, flash);
      else if (c.kind === 'wisp') drawWisp(g, c.x - camX, c.y - camY, t, flash);
    } });
    drawables.push({ y: player.y, draw: (g) => drawPlayer(g, { ...player, x: player.x - camX, y: player.y - camY }, inventory.has('spear', 1), t) });
    drawables.sort((a, b) => a.y - b.y);
    for (const d of drawables) d.draw(ctx);

    // Spear swipe arc while the thrust animates: a sharp curved arc — a
    // bright core edged in ember orange — so the thrust reads at a glance.
    if (player.attackAnim > 0) {
      const a = player.attackAnim / 0.4;
      const px = player.x - camX;
      const py = player.y - camY;
      ctx.save();
      ctx.globalAlpha = a * 0.85;
      ctx.strokeStyle = '#ff8a3c';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(px, py, 78, player.angle - 0.85, player.angle + 0.85);
      ctx.stroke();
      ctx.globalAlpha = a;
      ctx.strokeStyle = '#fff3c0';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(px, py, 72, player.angle - 0.85, player.angle + 0.85);
      ctx.stroke();
      ctx.restore();
    }

    // Gather swing flash (Rev 4): a brief amber arc at the yield, so the
    // harvest reads as a swing, not a silent counter tick.
    if (player.gatherFlash > 0) {
      const ga = clamp(player.gatherFlash / 0.35, 0, 1);
      ctx.save();
      ctx.globalAlpha = ga * 0.8;
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.arc(player.x - camX, player.y - camY, 52, player.angle - 0.9, player.angle + 0.9);
      ctx.stroke();
      ctx.restore();
    }

    // Gather channel ring over the resource being worked.
    if (player.gatherTarget) {
      const r = player.gatherTarget;
      const p = 1 - player.gatherTimer / 0.9;
      ctx.save();
      ctx.strokeStyle = '#ffd98a';
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(r.x - camX, r.y - camY - 20, 22, -Math.PI / 2, -Math.PI / 2 + p * Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Build-mode ghost: a green translucent preview of the structure itself.
    if (crafting.buildMode) {
      const gx = player.x + Math.cos(player.angle) * 90 - camX;
      const gy = player.y + Math.sin(player.angle) * 90 - camY;
      ctx.save();
      drawGhost(ctx, crafting.buildMode, gx, gy);
      ctx.fillStyle = '#a8d89a';
      ctx.font = 'bold 13px Georgia, serif';
      ctx.textAlign = 'center';
      ctx.fillText(`Place ${crafting.buildMode} — click or press F`, gx, gy - 58);
      ctx.restore();
    }

    // Particles that do not glow: woodchips, splinters, dust.
    ctx.save();
    for (const p of world.state.particles) {
      if (p.kind === 'ember' || p.kind === 'spark') continue;
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.fillStyle = p.color;
      ctx.fillRect(p.x - camX - p.size / 2, p.y - camY - p.size / 2, p.size, p.size);
    }
    ctx.restore();

    // Popups: floating harvest and damage text — always dark-outlined so
    // they read on any ground, and damage numbers are bigger and bolder.
    ctx.save();
    ctx.textAlign = 'center';
    for (const p of world.state.popups) {
      const dmg = p.text.startsWith('-');
      ctx.font = dmg ? 'bold 18px Georgia, serif' : 'bold 15px Georgia, serif';
      const px = p.x - camX;
      const py = p.y - camY + (p.dy || 0) - (1.4 - p.life) * 30;
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1);
      ctx.lineWidth = 4;
      ctx.strokeStyle = '#1a1410';
      ctx.strokeText(p.text, px, py);
      ctx.fillStyle = p.color;
      ctx.fillText(p.text, px, py);
    }
    ctx.restore();

    // Gather prompt: name what is in reach, so the player never guesses.
    // Suppressed (Rev 5) whenever a hostile creature is within 220 px or
    // within 1.5 s of an attack/hit, so the pill never prints over a fight.
    const hostileNear = entities.creatures.some((c) => c.kind !== 'wisp' && Math.hypot(c.x - player.x, c.y - player.y) < 220);
    if (!player.gatherTarget && !player.dead && !hostileNear && t - lastCombatAt >= 1.5) {
      const near = world.nearestResource(player.x, player.y, PLAYER.gatherRange);
      if (near) {
        const label = { pine: 'Pine Timber', basalt: 'Basalt Flint', berry: 'Ember-Berries', reed: 'Bog-Reeds', resin: 'Pine Resin' }[near.kind];
        ctx.save();
        ctx.font = 'bold 14px Georgia, serif';
        ctx.textAlign = 'center';
        const text = `E — Gather ${label}`;
        const w = ctx.measureText(text).width + 24;
        ctx.fillStyle = 'rgba(20,14,8,0.7)';
        ctx.beginPath();
        ctx.roundRect(player.x - camX - w / 2, player.y - camY - 72, w, 26, 6);
        ctx.fill();
        ctx.fillStyle = '#ffd98a';
        ctx.fillText(text, player.x - camX, player.y - camY - 54);
        ctx.restore();
      }
    }

    // Light: darkness, firelight bloom, phase wash, rain, frost-mist.
    drawLighting(ctx, lightCtx, light, game, t, camX, camY);

    // Glowing particles over the dark: embers and sparks.
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    for (const p of world.state.particles) {
      if (p.kind !== 'ember' && p.kind !== 'spark') continue;
      ctx.globalAlpha = clamp(p.life / p.max, 0, 1) * 0.9;
      ctx.fillStyle = p.color;
      ctx.beginPath();
      ctx.arc(p.x - camX, p.y - camY, p.size, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    return { camX, camY, level: lightLevel(world) };
  }

  return { draw, paintGround, lightLevel };
}
