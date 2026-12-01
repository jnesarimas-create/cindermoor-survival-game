// CINDERMOOR — inventory: the 8-slot hotbar. Timber, Flint, Berries, Reeds,
// Resin, Meat, Spear, Torch — the same eight slots the HUD draws, so what
// the player carries is always what the screen shows.
import { HOTBAR, ITEMS } from './config.js';

export function createInventory() {
  const counts = {};
  for (const key of HOTBAR) counts[key] = 0;
  counts.timber = 2;
  counts.flint = 1;
  counts.berries = 2;
  return {
    counts,
    add(item, amount) { counts[item] = (counts[item] ?? 0) + amount; },
    remove(item, amount) { counts[item] = Math.max(0, (counts[item] ?? 0) - amount); },
    has(item, amount) { return (counts[item] ?? 0) >= amount; },
    canAfford(cost) { return Object.entries(cost).every(([item, amount]) => (counts[item] ?? 0) >= amount); },
    spend(cost) { for (const [item, amount] of Object.entries(cost)) counts[item] -= amount; },
    slot(index) { const key = HOTBAR[index]; return { key, name: ITEMS[key].name, count: counts[key] ?? 0 }; },
    missing(cost) {
      for (const [item, amount] of Object.entries(cost)) {
        if ((counts[item] ?? 0) < amount) return { item, need: amount - (counts[item] ?? 0) };
      }
      return null;
    },
  };
}
