export interface Tool {
  id: string;
  name: string;
  category: string;
  tier: number;
  hardness: number;
  capabilities: string[];
  materialId: string;
}

export const tools: Record<string, Tool> = {
  wooden_tongs: {
    id: 'wooden_tongs',
    name: 'wooden tongs',
    category: 'tongs',
    tier: 0,
    hardness: 2,
    capabilities: ['hold'],
    materialId: 'wood'
  },
  copper_tongs: {
    id: 'copper_tongs',
    name: 'copper tongs',
    category: 'tongs',
    tier: 1,
    hardness: 3,
    capabilities: ['hold'],
    materialId: 'copper'
  },
  iron_tongs: {
    id: 'iron_tongs',
    name: 'iron tongs',
    category: 'tongs',
    tier: 3,
    hardness: 4.5,
    capabilities: ['hold'],
    materialId: 'iron'
  },
  clay_crucible: {
    id: 'clay_crucible',
    name: 'clay crucible',
    category: 'crucible',
    tier: 1,
    hardness: 2,
    capabilities: ['melt'],
    materialId: 'clay'
  },
  stone_pickaxe: {
    id: 'stone_pickaxe',
    name: 'stone pickaxe',
    category: 'pickaxe',
    tier: 1,
    hardness: 4,
    capabilities: ['mine'],
    materialId: 'stone'
  },
  copper_pickaxe: {
    id: 'copper_pickaxe',
    name: 'copper pickaxe',
    category: 'pickaxe',
    tier: 1,
    hardness: 3,
    capabilities: ['mine'],
    materialId: 'copper'
  },
  bronze_pickaxe: {
    id: 'bronze_pickaxe',
    name: 'bronze pickaxe',
    category: 'pickaxe',
    tier: 2,
    hardness: 4,
    capabilities: ['mine'],
    materialId: 'bronze'
  },
  iron_pickaxe: {
    id: 'iron_pickaxe',
    name: 'iron pickaxe',
    category: 'pickaxe',
    tier: 3,
    hardness: 4.5,
    capabilities: ['mine'],
    materialId: 'iron'
  },
  steel_pickaxe: {
    id: 'steel_pickaxe',
    name: 'steel pickaxe',
    category: 'pickaxe',
    tier: 4,
    hardness: 5.5,
    capabilities: ['mine'],
    materialId: 'steel'
  },
  wooden_mallet: {
    id: 'wooden_mallet',
    name: 'wooden mallet',
    category: 'hammer',
    tier: 0,
    hardness: 2,
    capabilities: ['strike'],
    materialId: 'wood'
  },
  copper_hammer: {
    id: 'copper_hammer',
    name: 'copper hammer',
    category: 'hammer',
    tier: 1,
    hardness: 3,
    capabilities: ['strike'],
    materialId: 'copper'
  },
  bronze_hammer: {
    id: 'bronze_hammer',
    name: 'bronze hammer',
    category: 'hammer',
    tier: 2,
    hardness: 4,
    capabilities: ['strike'],
    materialId: 'bronze'
  },
  iron_hammer: {
    id: 'iron_hammer',
    name: 'iron hammer',
    category: 'hammer',
    tier: 3,
    hardness: 4.5,
    capabilities: ['strike'],
    materialId: 'iron'
  },
  steel_hammer: {
    id: 'steel_hammer',
    name: 'steel hammer',
    category: 'hammer',
    tier: 4,
    hardness: 5.5,
    capabilities: ['strike'],
    materialId: 'steel'
  },
  clay_mold: {
    id: 'clay_mold',
    name: 'clay mold',
    category: 'mold',
    tier: 1,
    hardness: 2,
    capabilities: ['cast'],
    materialId: 'clay'
  },
  stone_anvil: {
    id: 'stone_anvil',
    name: 'stone anvil',
    category: 'anvil',
    tier: 1,
    hardness: 6,
    capabilities: ['support'],
    materialId: 'stone'
  },
  iron_anvil: {
    id: 'iron_anvil',
    name: 'iron anvil',
    category: 'anvil',
    tier: 3,
    hardness: 4.5,
    capabilities: ['support'],
    materialId: 'iron'
  }
};

export const toolCatalog: Tool[] = Object.values(tools);

export function getTool(id: string): Tool | undefined {
  return tools[id];
}
