// CINDERMOOR — building: placing what the journal promises. A build recipe
// arms a placement ghost 90 px ahead of the keeper; click or F sets the
// structure down. A Lean-To Shelter halves the cold at night for anyone
// standing under it.
export function createBuilding(inventory, world, audio) {
  let buildMode = null;

  function startBuild(recipeId) {
    buildMode = recipeId;
    if (audio) audio.craft();
    return true;
  }

  function placeBuild(player) {
    if (!buildMode) return false;
    const x = player.x + Math.cos(player.angle) * 90;
    const y = player.y + Math.sin(player.angle) * 90;
    world.buildStructure(buildMode, x, y);
    if (audio) audio.build();
    buildMode = null;
    return true;
  }

  function shelterAt(x, y) {
    for (const s of world.state.structures) {
      if (s.kind === 'lean-to' && Math.hypot(s.x - x, s.y - y) < 150) return true;
    }
    return false;
  }

  return {
    get buildMode() { return buildMode; },
    set buildMode(v) { buildMode = v; },
    startBuild, placeBuild, shelterAt,
  };
}
