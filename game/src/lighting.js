// CINDERMOOR — light: the dark carved out of the moor by flame. Each phase
// reads differently at a glance: bright cool sunlit-mist day, copper-amber
// dusk with long shadows, deep Prussian-indigo night held back only by the
// hearth and the torch. The darkness is a mask with soft multi-stop radial
// feathered cutouts (never a hard circle), and the fires bloom additively
// over the top. Rain streaks and frost-mist drift are weather, so they live
// here too.
import { VIEW_H, VIEW_W, FIRE } from './config.js';

function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }

export function lightLevel(world) {
  const time = world.state.time;
  if (time < 0.16) return 0.55 + (time / 0.16) * 0.45;
  if (time < 0.5) return 1;
  if (time < 0.66) return 1 - ((time - 0.5) / 0.16) * 0.45;
  return 0.38;
}

// How long a tree's ground shadow is, and which way it falls, for this phase.
export function shadowFor(world) {
  const phase = world.phase();
  const time = world.state.time;
  if (phase === 1) return { len: 0.5, dx: 0.5, dy: 0.35, alpha: 0.12 };
  if (phase === 2) {
    const k = (time - 0.5) / 0.16;
    return { len: 1.4 + k * 0.9, dx: -1, dy: 0.28, alpha: 0.22 };
  }
  if (phase === 0) return { len: 0.9, dx: 0.8, dy: 0.3, alpha: 0.15 };
  return { len: 0.25, dx: 0.3, dy: 0.2, alpha: 0.08 };
}

export function drawLighting(ctx, lightCtx, light, game, t, camX, camY) {
  const { world, player } = game;
  const level = lightLevel(world);
  const phase = world.phase();

  // The darkness mask: one fill, then soft feathered cutouts for every light.
  // Dusk stays warm and readable — never a muddy brown-out.
  const darkAlpha = clamp((1 - level) * (phase === 2 ? 0.62 : 0.88), 0, 0.88);
  if (darkAlpha > 0.01) {
    lightCtx.clearRect(0, 0, VIEW_W, VIEW_H);
    lightCtx.fillStyle = phase === 2
      ? `rgba(58,32,18,${darkAlpha})`
      : phase === 3
        ? `rgba(8,14,40,${darkAlpha})`
        : `rgba(20,26,40,${darkAlpha})`;
    lightCtx.fillRect(0, 0, VIEW_W, VIEW_H);
    lightCtx.globalCompositeOperation = 'destination-out';
    const cut = (x, y, r) => {
      const grad = lightCtx.createRadialGradient(x, y, r * 0.08, x, y, r);
      grad.addColorStop(0, 'rgba(0,0,0,1)');
      grad.addColorStop(0.45, 'rgba(0,0,0,0.92)');
      grad.addColorStop(0.75, 'rgba(0,0,0,0.5)');
      grad.addColorStop(1, 'rgba(0,0,0,0)');
      lightCtx.fillStyle = grad;
      lightCtx.beginPath();
      lightCtx.arc(x, y, r, 0, Math.PI * 2);
      lightCtx.fill();
    };
    for (const s of world.state.structures) {
      if (s.kind === 'campfire' && world.state.campfire.lit) cut(s.x - camX, s.y - camY, FIRE.lightRadius * (0.95 + 0.08 * Math.sin(t * 9)));
      if (s.kind === 'brazier') cut(s.x - camX, s.y - camY, FIRE.brazierRadius * (0.97 + 0.05 * Math.sin(t * 7 + 2)));
    }
    if (player.torchLit) cut(player.x - camX, player.y - camY, FIRE.torchRadius * (0.96 + 0.06 * Math.sin(t * 12)));
    // The survivor always carries a little light, so the frame never goes black.
    cut(player.x - camX, player.y - camY, 95);
    lightCtx.globalCompositeOperation = 'source-over';
    ctx.drawImage(light, 0, 0);
  }

  // Warm additive bloom pooled around the fires — wide, soft, flickering.
  ctx.save();
  ctx.globalCompositeOperation = 'lighter';
  const bloom = (x, y, r, strength) => {
    const grad = ctx.createRadialGradient(x, y, 8, x, y, r);
    grad.addColorStop(0, `rgba(244,166,60,${strength})`);
    grad.addColorStop(0.55, `rgba(232,112,42,${strength * 0.45})`);
    grad.addColorStop(1, 'rgba(232,112,42,0)');
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const s of world.state.structures) {
    if (s.kind === 'campfire' && world.state.campfire.lit) bloom(s.x - camX, s.y - camY, 190, 0.22 + 0.04 * Math.sin(t * 9));
    if (s.kind === 'brazier') bloom(s.x - camX, s.y - camY, 260, 0.2 + 0.03 * Math.sin(t * 7 + 2));
  }
  if (player.torchLit) bloom(player.x - camX, player.y - camY, 120, 0.18 + 0.03 * Math.sin(t * 12));
  // Warm rim-glow rings (Rev 5): at dusk/night a thin amber ring hugs each
  // fire, so the hearth reads as a lit circle even at thumbnail scale.
  if (phase === 2 || phase === 3) {
    const ring = (x, y, r, a) => {
      ctx.strokeStyle = `rgba(244,166,60,${a})`;
      ctx.lineWidth = 2.5;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = `rgba(244,166,60,${a * 0.45})`;
      ctx.lineWidth = 5;
      ctx.beginPath();
      ctx.arc(x, y, r + 7, 0, Math.PI * 2);
      ctx.stroke();
    };
    for (const s of world.state.structures) {
      if (s.kind === 'campfire' && world.state.campfire.lit) ring(s.x - camX, s.y - camY, 42, 0.4 + 0.08 * Math.sin(t * 9));
      if (s.kind === 'brazier') ring(s.x - camX, s.y - camY, 52, 0.35 + 0.06 * Math.sin(t * 7 + 2));
    }
  }
  ctx.restore();

  // Phase wash: the tint that makes each shot unmistakable on the contact sheet.
  if (phase === 1) {
    // Bright sunlit day: cooler sage-emerald terrain under crisp pale
    // light, clearly separated from copper dusk and indigo night.
    ctx.fillStyle = 'rgba(198,222,196,0.13)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.fillStyle = 'rgba(255,250,226,0.08)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  } else if (phase === 2) {
    // Warm copper-amber twilight.
    ctx.fillStyle = 'rgba(232,112,42,0.17)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  } else if (phase === 3) {
    // Deep Prussian-indigo midnight, with drifting frost-mist.
    ctx.fillStyle = 'rgba(10,16,44,0.10)';
    ctx.fillRect(0, 0, VIEW_W, VIEW_H);
    ctx.save();
    for (let i = 0; i < 6; i += 1) {
      const mx = ((i * 317 + t * 12 * (1 + (i % 3) * 0.4)) % (VIEW_W + 400)) - 200;
      const my = 90 + ((i * 173) % 620) + Math.sin(t * 0.3 + i) * 24;
      const grad = ctx.createRadialGradient(mx, my, 10, mx, my, 190);
      grad.addColorStop(0, 'rgba(190,210,235,0.05)');
      grad.addColorStop(1, 'rgba(190,210,235,0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(mx, my, 190, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }

  // Rain: slanted streaks, plus concentric splash rings on the bog pools.
  // Brighter and longer in daylight (Rev 5), so the weather reads in shot 02.
  if (world.state.rainAmount > 0.05) {
    ctx.save();
    const dayRain = phase === 1;
    ctx.strokeStyle = `rgba(180,200,220,${(dayRain ? 0.5 : 0.35) * world.state.rainAmount})`;
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 90; i += 1) {
      const rx = ((i * 137 + t * 900) % (VIEW_W + 40)) - 20;
      const ry = ((i * 211 + t * 1400) % (VIEW_H + 40)) - 20;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(dayRain ? rx - 8 : rx - 6, dayRain ? ry + 22 : ry + 16);
      ctx.stroke();
    }
    // Raindrop rings blooming on the open water.
    ctx.strokeStyle = `rgba(200,220,235,${0.4 * world.state.rainAmount})`;
    ctx.lineWidth = 1.2;
    for (const bog of world.state.bogs) {
      const bx = bog.x - camX;
      const by = bog.y - camY;
      if (bx < -bog.r || bx > VIEW_W + bog.r || by < -bog.r || by > VIEW_H + bog.r) continue;
      for (let k = 0; k < 3; k += 1) {
        const cyc = ((t * 0.7 + k / 3 + bog.x * 0.001) % 1);
        const rr = 8 + cyc * bog.r * 0.5;
        ctx.globalAlpha = (1 - cyc) * 0.5 * world.state.rainAmount;
        ctx.beginPath();
        ctx.ellipse(bx + Math.sin(k * 2.1 + bog.y) * bog.r * 0.3, by + Math.cos(k * 1.7) * bog.r * 0.25, rr, rr * 0.7, 0, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
  return level;
}
