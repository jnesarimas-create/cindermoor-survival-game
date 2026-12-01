// CINDERMOOR — the diegetic HUD: carved cedar, brass and parchment, drawn on the
// same canvas as the world so the interface is part of the moor, not pasted over
// it. Health, Hunger and Warmth with numbers top-left; a brass Sun/Moon
// astrolabe top-right; the 8-slot hotbar bottom-centre; the field-journal
// Craft/Build drawer on the right; toasts and the objective line.
import { HOTBAR, ITEMS, PHASE_NAMES, PLAYER } from './config.js';

const CEDAR = '#5d4126';
const CEDAR_DARK = '#4a3220';
const BRASS = '#c9a24b';
const PARCHMENT = '#e8dcc4';
const INK = '#2e2418';

// Short item names for the journal's NEED indicator, so it never collides
// with the recipe name.
const SHORT = {
  timber: 'Timber', flint: 'Flint', berries: 'Berries', reeds: 'Reeds',
  resin: 'Resin', meat: 'Meat', spear: 'Spear', torch: 'Torch',
};

// Truncate a line with an ellipsis so it never runs past maxW — every
// journal line keeps its right padding.
function fitText(ctx, text, maxW) {
  if (ctx.measureText(text).width <= maxW) return text;
  let t = text;
  while (t.length > 1 && ctx.measureText(`${t}…`).width > maxW) t = t.slice(0, -1);
  return `${t}…`;
}

function panel(ctx, x, y, w, h, r = 8) {
  ctx.fillStyle = 'rgba(20,14,8,0.55)';
  ctx.beginPath();
  ctx.roundRect(x + 3, y + 3, w, h, r);
  ctx.fill();
  ctx.fillStyle = CEDAR;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
  ctx.stroke();
  ctx.strokeStyle = CEDAR_DARK;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.roundRect(x + 4, y + 4, w - 8, h - 8, r - 3);
  ctx.stroke();
}

function bar(ctx, x, y, w, h, value, max, color, label, num) {
  ctx.fillStyle = 'rgba(0,0,0,0.45)';
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, 4);
  ctx.fill();
  const frac = Math.max(0, Math.min(1, value / max));
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.roundRect(x + 1, y + 1, Math.max(6, (w - 2) * frac), h - 2, 3);
  ctx.fill();
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText(label, x, y - 5);
  ctx.textAlign = 'right';
  ctx.fillText(String(Math.ceil(num)), x + w, y - 5);
}

function drawIcon(ctx, icon, x, y, size) {
  ctx.save();
  ctx.translate(x, y);
  const s = size / 24;
  ctx.scale(s, s);
  ctx.lineWidth = 2;
  if (icon === 'timber') {
    ctx.fillStyle = '#a9805a';
    ctx.fillRect(-9, -3, 18, 6);
    ctx.strokeStyle = '#5d4126';
    ctx.strokeRect(-9, -3, 18, 6);
    ctx.beginPath();
    ctx.arc(9, 0, 3, -Math.PI / 2, Math.PI / 2);
    ctx.fillStyle = '#c9a06a';
    ctx.fill();
  } else if (icon === 'flint') {
    ctx.fillStyle = '#8d929e';
    ctx.beginPath();
    ctx.moveTo(-8, 6);
    ctx.lineTo(-4, -8);
    ctx.lineTo(6, -6);
    ctx.lineTo(9, 4);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'berries') {
    ctx.fillStyle = '#d95b43';
    for (const [bx, by] of [[-5, 2], [4, -2], [0, 6]]) { ctx.beginPath(); ctx.arc(bx, by, 4, 0, Math.PI * 2); ctx.fill(); }
  } else if (icon === 'reeds') {
    ctx.strokeStyle = '#7ba05b';
    ctx.lineWidth = 2.5;
    for (let i = -1; i <= 1; i += 1) { ctx.beginPath(); ctx.moveTo(i * 6, 9); ctx.quadraticCurveTo(i * 6 + 3, -2, i * 6, -9); ctx.stroke(); }
  } else if (icon === 'resin') {
    ctx.fillStyle = '#e0a83c';
    ctx.beginPath();
    ctx.moveTo(0, -10);
    ctx.quadraticCurveTo(8, 0, 0, 10);
    ctx.quadraticCurveTo(-8, 0, 0, -10);
    ctx.fill();
  } else if (icon === 'meat') {
    ctx.fillStyle = '#b06a5e';
    ctx.beginPath();
    ctx.ellipse(0, 0, 9, 6, 0.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#e8dcc4';
    ctx.beginPath();
    ctx.moveTo(8, -4);
    ctx.lineTo(12, -8);
    ctx.stroke();
  } else if (icon === 'spear') {
    ctx.strokeStyle = '#6d4a2a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-10, 8);
    ctx.lineTo(6, -6);
    ctx.stroke();
    ctx.fillStyle = '#c9c2b4';
    ctx.beginPath();
    ctx.moveTo(6, -6);
    ctx.lineTo(12, -10);
    ctx.lineTo(10, -2);
    ctx.closePath();
    ctx.fill();
  } else if (icon === 'torch') {
    ctx.strokeStyle = '#6d4a2a';
    ctx.lineWidth = 2.5;
    ctx.beginPath();
    ctx.moveTo(-6, 9);
    ctx.lineTo(2, -3);
    ctx.stroke();
    ctx.fillStyle = '#f4a63c';
    ctx.beginPath();
    ctx.moveTo(2, -11);
    ctx.quadraticCurveTo(8, -3, 2, 1);
    ctx.quadraticCurveTo(-4, -3, 2, -11);
    ctx.fill();
  }
  ctx.restore();
}

export function drawHUD(ctx, game, t) {
  const { world, player, inventory, crafting } = game;
  const W = 1280;
  const H = 800;

  // Top-left: cedar vitals panel.
  panel(ctx, 16, 16, 300, 126);
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'left';
  ctx.fillText('SURVIVOR', 28, 40);
  bar(ctx, 28, 58, 276, 12, player.health, PLAYER.maxHealth, '#a83c32', 'Health', player.health);
  bar(ctx, 28, 86, 276, 12, player.hunger, PLAYER.maxHunger, '#c98a2e', 'Hunger', player.hunger);
  bar(ctx, 28, 114, 276, 12, player.warmth, PLAYER.maxWarmth, '#4a90c9', 'Warmth', player.warmth);

  // Top-right: brass astrolabe — sun/moon dial and the day + phase.
  ctx.save();
  ctx.translate(W - 84, 74);
  ctx.fillStyle = 'rgba(20,14,8,0.55)';
  ctx.beginPath();
  ctx.arc(3, 3, 58, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#2e2418';
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = BRASS;
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(0, 0, 56, 0, Math.PI * 2);
  ctx.stroke();
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.arc(0, 0, 44, 0, Math.PI * 2);
  ctx.stroke();
  const phase = world.phase();
  const sunAngle = -Math.PI / 2 + world.state.time * Math.PI * 2;
  const sx = Math.cos(sunAngle) * 44;
  const sy = Math.sin(sunAngle) * 44;
  const isNight = phase === 3;
  ctx.fillStyle = isNight ? '#dfe8f4' : '#f4c63c';
  ctx.beginPath();
  ctx.arc(sx, sy, isNight ? 9 : 11, 0, Math.PI * 2);
  ctx.fill();
  if (isNight) {
    ctx.fillStyle = '#2e2418';
    ctx.beginPath();
    ctx.arc(sx + 4, sy - 2, 8, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 13px Georgia, serif';
  ctx.textAlign = 'center';
  ctx.fillText(`DAY ${world.state.day}`, 0, 4);
  ctx.restore();
  // Top-right: cedar backing card behind the day / phase / pace / weather
  // text, so terrain and rain never bleed through the letters.
  panel(ctx, W - 352, 16, 196, 88, 8);
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 15px Georgia, serif';
  ctx.textAlign = 'right';
  ctx.fillText(`DAY ${world.state.day} · ${PHASE_NAMES[phase]}`, W - 168, 46);
  ctx.font = '12px Georgia, serif';
  ctx.fillStyle = '#d8c49a';
  ctx.fillText(world.state.pace === 2 ? 'Pace 2×  [T]' : 'Pace 1×  [T]', W - 168, 66);
  if (world.state.raining) {
    ctx.fillStyle = '#bcd2e8';
    ctx.fillText('Rain — Warmth drains', W - 168, 88);
  } else if (phase === 3) {
    // A dry night is a frost-mist night: the mist pulls Warmth down.
    ctx.fillStyle = '#c9d6f2';
    ctx.fillText('Frost Mist — Warmth drains', W - 168, 88);
  }

  // Bottom-centre: the 8-slot hotbar.
  const slotW = 62;
  const barW = slotW * 8 + 18;
  const barX = (W - barW) / 2;
  const barY = H - 78;
  panel(ctx, barX, barY, barW, 62);
  for (let i = 0; i < 8; i += 1) {
    const slot = inventory.slot(i);
    const x = barX + 9 + i * slotW;
    const y = barY + 8;
    ctx.fillStyle = player.selected === i ? 'rgba(201,162,75,0.45)' : 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.roundRect(x, y, 54, 46, 5);
    ctx.fill();
    ctx.strokeStyle = player.selected === i ? '#ffd98a' : 'rgba(201,162,75,0.5)';
    ctx.lineWidth = player.selected === i ? 2 : 1;
    ctx.beginPath();
    ctx.roundRect(x, y, 54, 46, 5);
    ctx.stroke();
    drawIcon(ctx, ITEMS[slot.key].icon, x + 27, y + 17, 26);
    ctx.fillStyle = '#f4e3c2';
    ctx.font = 'bold 12px Georgia, serif';
    ctx.textAlign = 'right';
    ctx.fillText(slot.count > 0 ? String(slot.count) : '', x + 50, y + 42);
    ctx.fillStyle = '#d8c49a';
    ctx.font = '10px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(String(i + 1), x + 4, y + 12);
  }

  // Toasts: a single compact event banner, top-centre — a dark-cedar pill
  // with a thin brass border (Rev 4), so it stays crisp over dark ground
  // instead of grey text fading into the moor.
  ctx.textAlign = 'center';
  world.state.toasts.forEach((toast, i) => {
    ctx.globalAlpha = Math.min(1, toast.life);
    const tw = ctx.measureText(toast.text).width + 28;
    ctx.fillStyle = CEDAR_DARK;
    ctx.beginPath();
    ctx.roundRect((W - tw) / 2, 16 + i * 30, tw, 24, 12);
    ctx.fill();
    ctx.strokeStyle = BRASS;
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect((W - tw) / 2, 16 + i * 30, tw, 24, 12);
    ctx.stroke();
    ctx.fillStyle = '#f4e3c2';
    ctx.font = '13px Georgia, serif';
    ctx.fillText(toast.text, W / 2, 33 + i * 30);
    ctx.globalAlpha = 1;
  });

  // Right: the field-journal Craft/Build drawer (key C).
  if (crafting.journalOpen) {
    const dw = 300;
    const dx = W - dw - 16;
    const dy = 150;
    const dh = 46 + crafting.recipes().length * 64;
    panel(ctx, dx, dy, dw, dh);
    ctx.fillStyle = '#f4e3c2';
    ctx.font = 'bold 15px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText('FIELD JOURNAL — CRAFT & BUILD', dx + 14, dy + 26);
    ctx.font = '11px Georgia, serif';
    ctx.fillStyle = '#d8c49a';
    ctx.fillText('Click a recipe to craft · [B] places a building', dx + 14, dy + 42);
    crafting.recipes().forEach((recipe, i) => {
      const ry = dy + 52 + i * 64;
      const afford = inventory.canAfford(recipe.cost);
      ctx.fillStyle = afford ? 'rgba(0,0,0,0.3)' : 'rgba(0,0,0,0.15)';
      ctx.beginPath();
      ctx.roundRect(dx + 10, ry, dw - 20, 56, 5);
      ctx.fill();
      // Right-hand indicator first, so the name knows how much room it has:
      // green CRAFT when covered, red NEED with a short item name otherwise.
      ctx.font = 'bold 13px Georgia, serif';
      const miss = afford ? null : inventory.missing(recipe.cost);
      const rightText = afford ? '● CRAFT' : `NEED ${miss.need} ${SHORT[miss.item]}`;
      const rightW = ctx.measureText(rightText).width;
      const rightX = dx + dw - 20;
      // A compact BUILD pill for build recipes, drawn after the name.
      const pillW = recipe.build ? ctx.measureText('BUILD').width + 14 : 0;
      const nameMaxW = (rightX - rightW - 16) - (dx + 20) - (pillW ? pillW + 8 : 0);
      const nameText = fitText(ctx, `${i + 1}. ${recipe.name}`, Math.max(40, nameMaxW));
      ctx.fillStyle = afford ? '#f4e3c2' : '#8a7a5e';
      ctx.textAlign = 'left';
      ctx.fillText(nameText, dx + 20, ry + 18);
      if (recipe.build) {
        const px = dx + 20 + ctx.measureText(nameText).width + 8;
        ctx.fillStyle = '#7fb069';
        ctx.beginPath();
        ctx.roundRect(px, ry + 6, pillW, 16, 8);
        ctx.fill();
        ctx.fillStyle = '#1d2b16';
        ctx.font = 'bold 10px Georgia, serif';
        ctx.textAlign = 'center';
        ctx.fillText('BUILD', px + pillW / 2, ry + 18);
        ctx.font = 'bold 13px Georgia, serif';
      }
      ctx.textAlign = 'right';
      ctx.fillStyle = afford ? '#7fb069' : '#c96a5a';
      ctx.fillText(rightText, rightX, ry + 18);
      ctx.textAlign = 'left';
      ctx.font = '11px Georgia, serif';
      // Subtitle and cost are truncated to keep >= 12 px right padding.
      ctx.fillStyle = '#d8c49a';
      ctx.fillText(fitText(ctx, recipe.text, dw - 32), dx + 20, ry + 34);
      const costText = Object.entries(recipe.cost).map(([item, n]) => `${n} ${ITEMS[item].name}`).join(' · ');
      ctx.fillStyle = afford ? '#ffd98a' : '#a08a68';
      ctx.fillText(fitText(ctx, costText, dw - 32), dx + 20, ry + 48);
    });
  } else if (crafting.buildMode) {
    ctx.fillStyle = 'rgba(20,14,8,0.65)';
    ctx.beginPath();
    ctx.roundRect(W - 330, 150, 314, 30, 6);
    ctx.fill();
    ctx.fillStyle = '#ffd98a';
    ctx.font = '13px Georgia, serif';
    ctx.textAlign = 'left';
    ctx.fillText(`Placing ${crafting.buildMode} — click or [F] to set down`, W - 318, 169);
  }

  // Hint line, first minute only: centred cleanly directly above the
  // hotbar, clear of the action.
  if (world.state.day === 1 && world.state.time < 0.5 && !crafting.journalOpen) {
    const hint = 'WASD move · E gather · Space thrust · 1–8 hotbar · C journal · B build · F use fire';
    ctx.globalAlpha = 0.75;
    ctx.font = '12px Georgia, serif';
    const hw = ctx.measureText(hint).width + 28;
    ctx.fillStyle = 'rgba(20,14,8,0.55)';
    ctx.beginPath();
    ctx.roundRect((W - hw) / 2, barY - 34, hw, 26, 6);
    ctx.fill();
    ctx.fillStyle = '#d8c49a';
    ctx.textAlign = 'center';
    ctx.fillText(hint, W / 2, barY - 17);
    ctx.globalAlpha = 1;
  }
}

export function drawTitle(ctx) {
  ctx.fillStyle = 'rgba(10,14,36,0.72)';
  ctx.fillRect(0, 0, 1280, 800);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 64px Georgia, serif';
  ctx.fillText('CINDERMOOR', 640, 260);
  ctx.fillStyle = '#c9a24b';
  ctx.font = 'italic 22px Georgia, serif';
  ctx.fillText('A survival game on the northern peat moor', 640, 300);
  ctx.fillStyle = '#e8dcc4';
  ctx.font = '16px Georgia, serif';
  ctx.fillText('Gather by day. Build before dusk. Hold the firelight through the night.', 640, 360);
  ctx.fillText('Bristleboar by day · Cinderwolf at dusk · Bog-Lurker in the rain · Hollow Wisp after dark', 640, 392);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText('Press SPACE or click to begin  ·  WASD move · E gather · C craft · B build · F use fire', 640, 470);
  ctx.fillStyle = '#8a7a5e';
  ctx.font = '13px Georgia, serif';
  ctx.fillText('Seed 4207 · a 72-second day · 2× pace on [T]', 640, 520);
}

export function drawGameOver(ctx, game) {
  ctx.fillStyle = 'rgba(10,8,8,0.78)';
  ctx.fillRect(0, 0, 1280, 800);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 52px Georgia, serif';
  ctx.fillText('THE MOOR KEEPS YOU', 640, 300);
  ctx.fillStyle = '#e8dcc4';
  ctx.font = '18px Georgia, serif';
  ctx.fillText(`You survived ${game.world.state.day} day${game.world.state.day === 1 ? '' : 's'} — ${game.world.state.stats.gathered} gathered, ${game.world.state.stats.built} built, ${game.world.state.stats.creaturesSlain} creatures slain.`, 640, 350);
  ctx.fillStyle = '#ffd98a';
  ctx.font = 'bold 18px Georgia, serif';
  ctx.fillText('Press SPACE to try the moor again', 640, 420);
}

export function drawPaused(ctx) {
  ctx.fillStyle = 'rgba(10,14,36,0.6)';
  ctx.fillRect(0, 0, 1280, 800);
  ctx.textAlign = 'center';
  ctx.fillStyle = '#f4e3c2';
  ctx.font = 'bold 44px Georgia, serif';
  ctx.fillText('PAUSED', 640, 380);
  ctx.font = '16px Georgia, serif';
  ctx.fillText('Press P or Esc to return to the moor', 640, 420);
}
