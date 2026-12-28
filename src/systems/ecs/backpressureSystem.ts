import type { FactoryWorld } from './FactoryWorld';
import {
  EntityKind,
  InserterPhase,
  SMELT_RECIPES,
  ASSEMBLER_RECIPES,
} from './factoryConstants';

/**
 * Refresh stall flags after movement, production, and inserter transfer.
 * Machines and belts stay stalled while outputs/lanes are full and clear when space frees.
 */
export function backpressureSystem(world: FactoryWorld) {
  const c = world.c;
  const n = world.slotCount;
  for (let id = 0; id < n; id++) {
    if (!c.alive[id]) continue;
    const kind = c.kind[id];
    if (kind === EntityKind.Belt || kind === EntityKind.Splitter || kind === EntityKind.Merger || kind === EntityKind.UndergroundBelt) {
      if (c.beltCount[id] === 0) c.beltStalled[id] = 0;
    } else if (kind === EntityKind.Smelter) {
      const recipeIndex = c.smeltRecipe[id];
      if (recipeIndex < 0) {
        c.smeltStalled[id] = 0;
      } else {
        const recipe = SMELT_RECIPES[recipeIndex];
        c.smeltStalled[id] = world.smelterCanOutput(id, recipe.output, recipe.outputCount) ? 0 : 1;
      }
    } else if (kind === EntityKind.Assembler) {
      const recipeIndex = c.asmRecipe[id];
      if (recipeIndex < 0) {
        c.asmStalled[id] = 0;
      } else {
        const recipe = ASSEMBLER_RECIPES[recipeIndex];
        c.asmStalled[id] = world.assemblerCanOutput(id, recipe.output, recipe.outputCount) ? 0 : 1;
      }
    } else if (kind === EntityKind.Inserter) {
      c.insStalled[id] = c.insPhase[id] === InserterPhase.WaitDrop ? 1 : 0;
    }
  }
}
