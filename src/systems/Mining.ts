import { getMaterial, materialName } from '../data/materials';
import type { Tool } from '../data/tools';
import { CraftingEngine, type CraftResult } from './Crafting';

const VEIN_PROCESS: Record<string, string> = {
  copper: 'mine_copper_ore',
  tin: 'mine_tin_ore',
  iron: 'mine_iron_ore'
};

export function oreForVein(kind: string): string {
  if (kind.endsWith('_ore')) return kind;
  return `${kind}_ore`;
}

export class Mining {
  constructor(private engine: CraftingEngine = new CraftingEngine()) {}

  check(kind: string, tool?: Tool): CraftResult {
    const ore = oreForVein(kind);
    const material = getMaterial(ore);
    if (!material) {
      return {
        success: false,
        message: `That ${kind.replace(/_/g, ' ')} is not workable face stone.`
      };
    }

    if (!tool) {
      return {
        success: false,
        message: 'You need a pickaxe in hand before the face will give up ore.'
      };
    }

    const processId = VEIN_PROCESS[kind] ?? VEIN_PROCESS[ore.replace(/_ore$/, '')];
    if (processId) {
      return this.engine.attempt({
        inputs: [ore],
        tools: [tool.id],
        processId
      });
    }

    if (tool.category !== 'pickaxe' || !tool.capabilities.includes('mine')) {
      return {
        success: false,
        message: `Your ${tool.name} is the wrong tool for this face. You need a pickaxe.`
      };
    }

    if (tool.hardness < material.hardness) {
      return {
        success: false,
        message: `Edge chatter: your ${tool.name} glances off the ${materialName(ore)}. The ${materialName(ore)} is harder than the tool.`
      };
    }

    return {
      success: true,
      message: `Pick bit the face. ${tool.name} took the ${materialName(ore)}.`,
      output: ore,
      outputs: [{ id: ore, quantity: 1 }]
    };
  }
}
