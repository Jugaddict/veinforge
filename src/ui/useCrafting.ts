import { CraftingEngine, type CraftRequest, type CraftResult } from '../systems/Crafting';

export interface CraftingHook {
  engine: CraftingEngine;
  attempt: (request: CraftRequest) => CraftResult;
  craft: (inputs: string[], heat: number, toolHardness: number) => CraftResult;
  lastResult: () => CraftResult | undefined;
}

export function useCrafting(engine: CraftingEngine = new CraftingEngine()): CraftingHook {
  let last: CraftResult | undefined;

  const remember = (result: CraftResult): CraftResult => {
    last = result;
    return result;
  };

  return {
    engine,
    attempt: (request) => remember(engine.attempt(request)),
    craft: (inputs, heat, toolHardness) => remember(engine.craft(inputs, heat, toolHardness)),
    lastResult: () => last
  };
}
