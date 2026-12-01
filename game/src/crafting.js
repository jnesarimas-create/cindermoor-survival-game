// CINDERMOOR — crafting: the field journal. Every recipe is a trade-off: the
// same Timber feeds the fire, the wall or the trap; berries and meat are
// worth +12 Hunger raw (+4 Health), +34 roasted at the fire (+8 Health).
// hearth itself — they need a campfire or brazier in reach. Build recipes
// arm the placement ghost in building.js instead of landing an item.
import { HOTBAR, RECIPES, PLAYER } from './config.js';
import { createBuilding } from './building.js';

export function createCrafting(inventory, world, audio) {
  let journalOpen = false;
  const building = createBuilding(inventory, world, audio);

  function craft(recipeId, player) {
    const recipe = RECIPES.find((r) => r.id === recipeId);
    if (!recipe || !inventory.canAfford(recipe.cost)) return false;
    if (recipe.cook) {
      if (!world.fireAt(player.x, player.y)) {
        world.addToast('Need a campfire or brazier to roast at.');
        return false;
      }
      inventory.spend(recipe.cost);
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.hungerGainRoasted);
      player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.healthGainRoasted);
      world.addPopup(player.x, player.y - 40, `${recipe.name}  +${PLAYER.hungerGainRoasted} Hunger  +${PLAYER.healthGainRoasted} Health`, '#ffd98a');
      if (audio) audio.eat();
      return true;
    }
    inventory.spend(recipe.cost);
    if (recipe.build) {
      building.startBuild(recipeId);
      return true;
    }
    inventory.add(recipeId, 1);
    if (audio) audio.craft();
    world.addToast(`${recipe.name} crafted.`);
    return true;
  }

  function placeBuild(player) { return building.placeBuild(player); }
  function shelterAt(x, y) { return building.shelterAt(x, y); }

  function cookAtFire(player) {
    const fire = world.fireAt(player.x, player.y);
    if (!fire) { world.addToast('No fire near enough to cook at.'); return false; }
    if (inventory.has('meat', 1)) {
      inventory.remove('meat', 1);
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.hungerGainRoasted);
      player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.healthGainRoasted);
      world.addPopup(player.x, player.y - 40, `Roasted meat  +${PLAYER.hungerGainRoasted} Hunger  +${PLAYER.healthGainRoasted} Health`, '#ffd98a');
      if (audio) audio.eat();
      return true;
    }
    if (inventory.has('berries', 1)) {
      inventory.remove('berries', 1);
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.hungerGainRoasted);
      player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.healthGainRoasted);
      world.addPopup(player.x, player.y - 40, `Roasted berries  +${PLAYER.hungerGainRoasted} Hunger  +${PLAYER.healthGainRoasted} Health`, '#ffd98a');
      if (audio) audio.eat();
      return true;
    }
    world.addToast('Nothing to roast — gather meat or berries first.');
    return false;
  }

  function eatSelected(player, selected) {
    const key = HOTBAR[selected];
    if (key === 'berries' && inventory.has('berries', 1)) {
      inventory.remove('berries', 1);
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.hungerGainRaw);
      player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.healthGainRaw);
      world.addPopup(player.x, player.y - 40, `Ate raw berries  +${PLAYER.hungerGainRaw} Hunger  +${PLAYER.healthGainRaw} Health`, '#e8dcc4');
      if (audio) audio.eat();
      return true;
    }
    if (key === 'meat' && inventory.has('meat', 1)) {
      inventory.remove('meat', 1);
      player.hunger = Math.min(PLAYER.maxHunger, player.hunger + PLAYER.hungerGainRaw);
      player.health = Math.min(PLAYER.maxHealth, player.health + PLAYER.healthGainRaw);
      world.addPopup(player.x, player.y - 40, `Ate raw meat  +${PLAYER.hungerGainRaw} Hunger  +${PLAYER.healthGainRaw} Health`, '#e8dcc4');
      if (audio) audio.eat();
      return true;
    }
    if (key === 'torch' && inventory.has('torch', 1) && !player.torchLit) {
      inventory.remove('torch', 1);
      player.torchLit = true;
      player.torchFuel = 120;
      world.addToast('Torch lit — it burns for two minutes.');
      return true;
    }
    return false;
  }

  function stokeFire(player) {
    if (!world.fireAt(player.x, player.y)) return false;
    if (!inventory.has('timber', 1)) { world.addToast('No timber to feed the fire.'); return false; }
    inventory.remove('timber', 1);
    world.state.campfire.fuel = Math.min(300, world.state.campfire.fuel + 60);
    world.state.campfire.lit = true;
    world.addPopup(player.x, player.y - 40, 'Fire stoked  +60s', '#ffd98a');
    return true;
  }

  return {
    get journalOpen() { return journalOpen; },
    set journalOpen(v) { journalOpen = v; },
    get buildMode() { return building.buildMode; },
    set buildMode(v) { building.buildMode = v; },
    craft, placeBuild, shelterAt, cookAtFire, eatSelected, stokeFire,
    recipes() { return RECIPES; },
  };
}
