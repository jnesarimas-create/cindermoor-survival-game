// CINDERMOOR — input: keyboard movement and actions, mouse aim, hotbar keys.
// Keys are read as a held set plus a one-frame action queue the loop consumes.
export const ACTION = {
  CONFIRM: 1,
  PAUSE: 2,
  GATHER: 4,
  ATTACK: 8,
  JOURNAL: 16,
  BUILD: 32,
  USE: 64,
  PACE: 128,
};

const KEY_ACTIONS = {
  Space: ACTION.ATTACK,
  KeyE: ACTION.GATHER,
  KeyC: ACTION.JOURNAL,
  KeyB: ACTION.BUILD,
  KeyF: ACTION.USE,
  KeyT: ACTION.PACE,
  Enter: ACTION.CONFIRM,
  Escape: ACTION.PAUSE,
  KeyP: ACTION.PAUSE,
};

export function createInput(canvas) {
  const held = new Set();
  let queued = 0;
  let hotbarSlot = -1;
  let mouse = { x: 0, y: 0, down: false };
  let clicked = false;

  function keyCode(event) { return event.code; }
  window.addEventListener('keydown', (event) => {
    if (event.repeat) return;
    held.add(keyCode(event));
    const action = KEY_ACTIONS[keyCode(event)];
    if (action) queued |= action;
    if (/^Digit[1-8]$/.test(keyCode(event))) hotbarSlot = Number(keyCode(event).slice(5)) - 1;
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(keyCode(event))) event.preventDefault();
  });
  window.addEventListener('keyup', (event) => { held.delete(keyCode(event)); });
  canvas.addEventListener('mousemove', (event) => {
    const rect = canvas.getBoundingClientRect();
    mouse = { x: (event.clientX - rect.left) * (canvas.width / rect.width), y: (event.clientY - rect.top) * (canvas.height / rect.height), down: mouse.down };
  });
  canvas.addEventListener('mousedown', (event) => { mouse.down = true; clicked = true; if (event.button === 0) queued |= ACTION.ATTACK; });
  window.addEventListener('mouseup', () => { mouse.down = false; });
  canvas.addEventListener('contextmenu', (event) => event.preventDefault());

  function axis(neg, pos) {
    return (held.has(pos) ? 1 : 0) - (held.has(neg) ? 1 : 0);
  }

  return {
    direction() {
      const x = axis('KeyA', 'KeyD') + axis('ArrowLeft', 'ArrowRight');
      const y = axis('KeyW', 'KeyS') + axis('ArrowUp', 'ArrowDown');
      const len = Math.hypot(x, y);
      return len > 0 ? { x: x / len, y: y / len } : { x: 0, y: 0 };
    },
    takeActions() { const a = queued; queued = 0; return a; },
    takeHotbar() { const s = hotbarSlot; hotbarSlot = -1; return s; },
    takeClick() { const c = clicked; clicked = false; return c; },
    mouse() { return mouse; },
    isDown(code) { return held.has(code); },
  };
}
