export interface CraftResult {
  success: boolean;
  message: string;
  output?: string;
}

export class CraftingEngine {
  craft(inputs: string[], heat: number, toolHardness: number): CraftResult {
    void toolHardness;
    if (inputs.includes('copper') && inputs.includes('tin') && heat > 1000) {
      return { success: true, message: 'Copper and tin alloyed into bronze under heat.', output: 'bronze' };
    }
    if (inputs.includes('copper') && inputs.includes('tin')) {
      return { success: false, message: 'Copper and tin need heat to alloy. Place them in a furnace.' };
    }
    return { success: false, message: 'No valid process for these materials under current conditions.' };
  }
}
