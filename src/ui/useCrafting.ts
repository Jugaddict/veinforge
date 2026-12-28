import { CraftingEngine, type CraftRequest, type CraftResult } from '../systems/Crafting';
import { CraftingSession } from '../systems/CraftingSession';
import type { Inventory } from '../systems/Inventory';
import type { Workshop, WorkshopResult } from '../systems/Workshop';

export interface CraftingHook {
  engine: CraftingEngine;
  session?: CraftingSession;
  attempt: (request: CraftRequest) => CraftResult;
  craft: (inputs: string[], heat: number, toolHardness: number) => CraftResult;
  craftProcess: (processId: string) => CraftResult;
  selectStation: (stationId: string) => WorkshopResult;
  addFuel: (fuelId: string) => WorkshopResult;
  equipTool: (toolId: string) => boolean;
  lastResult: () => CraftResult | undefined;
}

export function useCrafting(
  engine: CraftingEngine = new CraftingEngine(),
  inventory?: Inventory,
  workshop?: Workshop
): CraftingHook {
  let last: CraftResult | undefined;
  const session = inventory && workshop ? new CraftingSession(engine, inventory, workshop) : undefined;

  const remember = (result: CraftResult): CraftResult => {
    last = result;
    return result;
  };

  return {
    engine,
    session,
    attempt: (request) => remember(engine.attempt(request)),
    craft: (inputs, heat, toolHardness) => remember(engine.craft(inputs, heat, toolHardness)),
    craftProcess: (processId) => {
      if (!session) {
        return remember({ success: false, message: 'Shop bag is offline. No hopper is linked to this bench.' });
      }
      return remember(session.craft(processId));
    },
    selectStation: (stationId) => {
      if (!workshop) return { success: false, message: 'That station is cold iron. The shop floor is not ready.' };
      const result = workshop.select(stationId);
      remember({ success: result.success, message: result.message });
      return result;
    },
    addFuel: (fuelId) => {
      if (!workshop || !inventory) {
        return { success: false, message: 'No firebox is linked. Fuel has nowhere to burn.' };
      }
      const result = workshop.addFuel(inventory, fuelId);
      remember({ success: result.success, message: result.message });
      return result;
    },
    equipTool: (toolId) => {
      if (!inventory) return false;
      const ok = inventory.equip(toolId);
      remember({
        success: ok,
        message: ok
          ? `Tool rack: ${inventory.getActiveTool()?.name ?? toolId} in hand. Mohs ${inventory.getActiveTool()?.hardness ?? 0}.`
          : 'That tool is not on the rack.'
      });
      return ok;
    },
    lastResult: () => last
  };
}
