import type { FactoryWorld } from './FactoryWorld';
import {
  AMBIENT_HEAT,
  ASSEMBLER_RECIPES,
  EntityKind,
  FUELED_HEAT,
  HEAT_FALL,
  HEAT_RISE,
  ItemId,
  SMELT_RECIPES,
  WOOD_BURN_TICKS,
} from './factoryConstants';

/** Smelt, alloy, and assemble using CraftingEngine checks with no per-tick allocations. */
export function productionSystem(world: FactoryWorld) {
  tickSmelters(world);
  tickAssemblers(world);
}

function tickSmelters(world: FactoryWorld) {
  const c = world.c;
  let w = 0;
  for (let i = 0; i < c.awakeSmelterCount; i++) {
    const id = c.awakeSmelters[i];
    if (!world.isAlive(id) || c.kind[id] !== EntityKind.Smelter) continue;
    advanceSmelter(world, id);
    if (world.smelterNeedsTick(id)) {
      c.awakeSmelters[w++] = id;
      c.smeltAwake[id] = 1;
    } else {
      c.smeltAwake[id] = 0;
    }
  }
  c.awakeSmelterCount = w;
}

function advanceSmelter(world: FactoryWorld, id: number) {
  const c = world.c;
  if (c.smeltBurn[id] > 0) {
    c.smeltBurn[id]--;
    c.smeltHeat[id] = Math.min(FUELED_HEAT, c.smeltHeat[id] + HEAT_RISE);
  } else if (c.smeltFuelCount[id] > 0 && world.smelterWantsFuel(id)) {
    c.smeltFuelCount[id]--;
    if (c.smeltFuelCount[id] === 0) c.smeltFuel[id] = ItemId.None;
    c.smeltBurn[id] = WOOD_BURN_TICKS;
    c.smeltHeat[id] = Math.min(FUELED_HEAT, c.smeltHeat[id] + HEAT_RISE);
  } else {
    c.smeltHeat[id] = Math.max(AMBIENT_HEAT, c.smeltHeat[id] - HEAT_FALL);
  }

  const recipeIndex = world.matchSmeltRecipe(id);
  c.smeltRecipe[id] = recipeIndex;
  if (recipeIndex < 0) {
    c.smeltProgress[id] = 0;
    return;
  }

  const recipe = SMELT_RECIPES[recipeIndex];
  if (c.smeltHeat[id] < recipe.minHeat) return;
  if (c.smeltBurn[id] === 0 && c.smeltFuelCount[id] === 0) return;
  if (!world.smelterCanOutput(id, recipe.output, recipe.outputCount)) return;

  if (recipe.output === ItemId.Bronze) {
    if (!world.crafting.canAlloyBronze(c.smeltHeat[id])) return;
  }

  c.smeltProgress[id] += 1 / recipe.duration;
  if (c.smeltProgress[id] + 1e-6 < 1) return;

  world.consumeSmeltRecipe(id, recipe);
  world.smelterPushOutput(id, recipe.output, recipe.outputCount);
  c.smeltProgress[id] = 0;
}

function tickAssemblers(world: FactoryWorld) {
  const c = world.c;
  let w = 0;
  for (let i = 0; i < c.awakeAssemblerCount; i++) {
    const id = c.awakeAssemblers[i];
    if (!world.isAlive(id) || c.kind[id] !== EntityKind.Assembler) continue;
    advanceAssembler(world, id);
    if (world.assemblerNeedsTick(id)) {
      c.awakeAssemblers[w++] = id;
      c.asmAwake[id] = 1;
    } else {
      c.asmAwake[id] = 0;
    }
  }
  c.awakeAssemblerCount = w;
}

function advanceAssembler(world: FactoryWorld, id: number) {
  const c = world.c;
  if (c.asmPowered[id] === 0) {
    c.asmProgress[id] = 0;
    return;
  }

  if (c.asmBurn[id] > 0) {
    c.asmBurn[id]--;
  } else if (c.asmFuelCount[id] > 0 && world.assemblerWantsFuel(id)) {
    c.asmFuelCount[id]--;
    if (c.asmFuelCount[id] === 0) c.asmFuel[id] = ItemId.None;
    c.asmBurn[id] = WOOD_BURN_TICKS;
  }

  const recipeIndex = world.matchAssemblerRecipe(id);
  c.asmRecipe[id] = recipeIndex;
  if (recipeIndex < 0) {
    c.asmProgress[id] = 0;
    return;
  }

  const recipe = ASSEMBLER_RECIPES[recipeIndex];
  if (recipe.minHeat > 0 && c.asmBurn[id] === 0 && c.asmFuelCount[id] === 0) return;
  if (!world.assemblerCanOutput(id, recipe.output, recipe.outputCount)) return;

  c.asmProgress[id] += 1 / recipe.duration;
  if (c.asmProgress[id] + 1e-6 < 1) return;

  if (!world.finishAssemblerCraft(recipe)) {
    c.asmProgress[id] = 1;
    return;
  }

  world.consumeAssemblerInputs(id, recipe);
  world.assemblerPushOutput(id, recipe.output, recipe.outputCount);
  c.asmProgress[id] = 0;
}
