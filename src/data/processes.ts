export interface ProcessInput {
  material: string;
  quantity: number;
  aliases?: string[];
}

export interface ProcessOutput {
  item: string;
  quantity: number;
}

export interface ProcessRatio {
  material: string;
  minFraction: number;
  maxFraction: number;
}

export interface ProcessToolRequirement {
  category: string;
  minTier: number;
  minHardness: number;
  capabilities?: string[];
}

export interface ProcessDefinition {
  id: string;
  name: string;
  kind: 'mine' | 'smelt' | 'alloy' | 'cast' | 'forge' | 'craft';
  inputs: ProcessInput[];
  outputs: ProcessOutput[];
  ratios?: ProcessRatio[];
  minHeat: number;
  stations: string[];
  requiredTools: ProcessToolRequirement[];
  workpieceHardness?: number;
  hardnessMode?: 'meet' | 'exceed';
  strict: boolean;
}

const alloyTools: ProcessToolRequirement[] = [
  { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
  { category: 'crucible', minTier: 1, minHardness: 1, capabilities: ['melt'] }
];

const smeltTools: ProcessToolRequirement[] = [
  { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
  { category: 'crucible', minTier: 1, minHardness: 1, capabilities: ['melt'] }
];

export const processes: ProcessDefinition[] = [
  {
    id: 'mine_copper_ore',
    name: 'mine copper ore',
    kind: 'mine',
    inputs: [{ material: 'copper_ore', quantity: 1 }],
    outputs: [{ item: 'copper_ore', quantity: 1 }],
    minHeat: 0,
    stations: [],
    requiredTools: [{ category: 'pickaxe', minTier: 1, minHardness: 3, capabilities: ['mine'] }],
    workpieceHardness: 3,
    hardnessMode: 'meet',
    strict: false
  },
  {
    id: 'mine_tin_ore',
    name: 'gather stream tin',
    kind: 'mine',
    inputs: [{ material: 'tin_ore', quantity: 1 }],
    outputs: [{ item: 'tin_ore', quantity: 1 }],
    minHeat: 0,
    stations: [],
    requiredTools: [{ category: 'pickaxe', minTier: 1, minHardness: 2.5, capabilities: ['mine'] }],
    workpieceHardness: 2.5,
    hardnessMode: 'meet',
    strict: false
  },
  {
    id: 'mine_iron_ore',
    name: 'mine iron ore',
    kind: 'mine',
    inputs: [{ material: 'iron_ore', quantity: 1 }],
    outputs: [{ item: 'iron_ore', quantity: 1 }],
    minHeat: 0,
    stations: [],
    requiredTools: [{ category: 'pickaxe', minTier: 2, minHardness: 4, capabilities: ['mine'] }],
    workpieceHardness: 5,
    hardnessMode: 'meet',
    strict: false
  },
  {
    id: 'smelt_copper',
    name: 'smelt copper',
    kind: 'smelt',
    inputs: [{ material: 'copper_ore', quantity: 1 }],
    outputs: [{ item: 'copper', quantity: 1 }],
    minHeat: 1085,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: smeltTools,
    strict: true
  },
  {
    id: 'smelt_tin',
    name: 'smelt tin',
    kind: 'smelt',
    inputs: [{ material: 'tin_ore', quantity: 1 }],
    outputs: [{ item: 'tin', quantity: 1 }],
    minHeat: 232,
    stations: ['campfire', 'furnace', 'forge', 'blast_furnace'],
    requiredTools: smeltTools,
    strict: true
  },
  {
    id: 'smelt_iron',
    name: 'smelt iron',
    kind: 'smelt',
    inputs: [{ material: 'iron_ore', quantity: 1 }],
    outputs: [{ item: 'iron', quantity: 1 }],
    minHeat: 1200,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: smeltTools,
    strict: true
  },
  {
    id: 'smelt_zinc',
    name: 'smelt zinc',
    kind: 'smelt',
    inputs: [{ material: 'zinc_ore', quantity: 1 }],
    outputs: [{ item: 'zinc', quantity: 1 }],
    minHeat: 420,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: smeltTools,
    strict: true
  },
  {
    id: 'smelt_lead',
    name: 'smelt lead',
    kind: 'smelt',
    inputs: [{ material: 'lead_ore', quantity: 1 }],
    outputs: [{ item: 'lead', quantity: 1 }],
    minHeat: 327,
    stations: ['campfire', 'furnace', 'forge', 'blast_furnace'],
    requiredTools: smeltTools,
    strict: true
  },
  {
    id: 'alloy_bronze',
    name: 'alloy bronze',
    kind: 'alloy',
    inputs: [
      { material: 'copper', quantity: 1 },
      { material: 'tin', quantity: 1 }
    ],
    outputs: [{ item: 'bronze', quantity: 1 }],
    ratios: [{ material: 'tin', minFraction: 0.08, maxFraction: 0.2 }],
    minHeat: 1000,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: alloyTools,
    strict: true
  },
  {
    id: 'alloy_brass',
    name: 'alloy brass',
    kind: 'alloy',
    inputs: [
      { material: 'copper', quantity: 1 },
      { material: 'zinc', quantity: 1 }
    ],
    outputs: [{ item: 'brass', quantity: 1 }],
    ratios: [{ material: 'zinc', minFraction: 0.2, maxFraction: 0.45 }],
    minHeat: 950,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: alloyTools,
    strict: true
  },
  {
    id: 'alloy_pewter',
    name: 'alloy pewter',
    kind: 'alloy',
    inputs: [
      { material: 'tin', quantity: 1 },
      { material: 'lead', quantity: 1 }
    ],
    outputs: [{ item: 'pewter', quantity: 1 }],
    ratios: [{ material: 'lead', minFraction: 0.04, maxFraction: 0.25 }],
    minHeat: 250,
    stations: ['campfire', 'furnace', 'forge', 'blast_furnace'],
    requiredTools: alloyTools,
    strict: true
  },
  {
    id: 'alloy_steel',
    name: 'alloy steel',
    kind: 'alloy',
    inputs: [
      { material: 'iron', quantity: 1 },
      { material: 'carbon', quantity: 1, aliases: ['charcoal', 'coal'] }
    ],
    outputs: [{ item: 'steel', quantity: 1 }],
    ratios: [{ material: 'carbon', minFraction: 0.05, maxFraction: 0.5 }],
    minHeat: 1250,
    stations: ['forge', 'blast_furnace'],
    requiredTools: [
      { category: 'tongs', minTier: 3, minHardness: 4, capabilities: ['hold'] },
      { category: 'crucible', minTier: 1, minHardness: 1, capabilities: ['melt'] }
    ],
    strict: true
  },
  {
    id: 'make_charcoal',
    name: 'make charcoal',
    kind: 'craft',
    inputs: [{ material: 'wood', quantity: 1 }],
    outputs: [{ item: 'charcoal', quantity: 1 }],
    minHeat: 300,
    stations: ['campfire', 'furnace', 'forge', 'blast_furnace'],
    requiredTools: [],
    strict: false
  },
  {
    id: 'craft_clay_crucible',
    name: 'craft clay crucible',
    kind: 'craft',
    inputs: [{ material: 'clay', quantity: 2 }],
    outputs: [{ item: 'clay_crucible', quantity: 1 }],
    minHeat: 0,
    stations: ['hands', 'workbench'],
    requiredTools: [],
    strict: false
  },
  {
    id: 'craft_clay_mold',
    name: 'craft clay mold',
    kind: 'craft',
    inputs: [{ material: 'clay', quantity: 2 }],
    outputs: [{ item: 'clay_mold', quantity: 1 }],
    minHeat: 0,
    stations: ['hands', 'workbench'],
    requiredTools: [],
    strict: false
  },
  {
    id: 'craft_stone_pickaxe',
    name: 'craft stone pickaxe',
    kind: 'craft',
    inputs: [
      { material: 'stone', quantity: 2 },
      { material: 'wood', quantity: 1 }
    ],
    outputs: [{ item: 'stone_pickaxe', quantity: 1 }],
    minHeat: 0,
    stations: ['hands', 'workbench'],
    requiredTools: [],
    strict: false
  },
  {
    id: 'build_furnace',
    name: 'build furnace',
    kind: 'craft',
    inputs: [
      { material: 'stone', quantity: 8 },
      { material: 'clay', quantity: 4 }
    ],
    outputs: [{ item: 'furnace', quantity: 1 }],
    minHeat: 0,
    stations: ['hands', 'workbench'],
    requiredTools: [],
    strict: false
  },
  {
    id: 'build_forge',
    name: 'build forge',
    kind: 'craft',
    inputs: [
      { material: 'stone', quantity: 10 },
      { material: 'iron', quantity: 2 }
    ],
    outputs: [{ item: 'forge', quantity: 1 }],
    minHeat: 0,
    stations: ['workbench'],
    requiredTools: [{ category: 'hammer', minTier: 2, minHardness: 4, capabilities: ['strike'] }],
    strict: false
  },
  {
    id: 'cast_copper_tongs',
    name: 'cast copper tongs',
    kind: 'cast',
    inputs: [{ material: 'copper', quantity: 1 }],
    outputs: [{ item: 'copper_tongs', quantity: 1 }],
    minHeat: 1085,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: [
      { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
      { category: 'mold', minTier: 1, minHardness: 1, capabilities: ['cast'] }
    ],
    strict: false
  },
  {
    id: 'cast_copper_pickaxe',
    name: 'cast copper pickaxe',
    kind: 'cast',
    inputs: [{ material: 'copper', quantity: 1 }],
    outputs: [{ item: 'copper_pickaxe', quantity: 1 }],
    minHeat: 1085,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: [
      { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
      { category: 'mold', minTier: 1, minHardness: 1, capabilities: ['cast'] }
    ],
    strict: false
  },
  {
    id: 'cast_copper_hammer',
    name: 'cast copper hammer',
    kind: 'cast',
    inputs: [{ material: 'copper', quantity: 1 }],
    outputs: [{ item: 'copper_hammer', quantity: 1 }],
    minHeat: 1085,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: [
      { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
      { category: 'mold', minTier: 1, minHardness: 1, capabilities: ['cast'] }
    ],
    strict: false
  },
  {
    id: 'cast_bronze_pickaxe',
    name: 'cast bronze pickaxe',
    kind: 'cast',
    inputs: [{ material: 'bronze', quantity: 1 }],
    outputs: [{ item: 'bronze_pickaxe', quantity: 1 }],
    minHeat: 950,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: [
      { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
      { category: 'mold', minTier: 1, minHardness: 1, capabilities: ['cast'] }
    ],
    strict: false
  },
  {
    id: 'cast_bronze_hammer',
    name: 'cast bronze hammer',
    kind: 'cast',
    inputs: [{ material: 'bronze', quantity: 1 }],
    outputs: [{ item: 'bronze_hammer', quantity: 1 }],
    minHeat: 950,
    stations: ['furnace', 'forge', 'blast_furnace'],
    requiredTools: [
      { category: 'tongs', minTier: 1, minHardness: 2.5, capabilities: ['hold'] },
      { category: 'mold', minTier: 1, minHardness: 1, capabilities: ['cast'] }
    ],
    strict: false
  },
  {
    id: 'forge_iron_tongs',
    name: 'forge iron tongs',
    kind: 'forge',
    inputs: [{ material: 'iron', quantity: 1 }],
    outputs: [{ item: 'iron_tongs', quantity: 1 }],
    minHeat: 900,
    stations: ['forge', 'blast_furnace'],
    requiredTools: [
      { category: 'hammer', minTier: 3, minHardness: 4.5, capabilities: ['strike'] },
      { category: 'anvil', minTier: 1, minHardness: 4, capabilities: ['support'] },
      { category: 'tongs', minTier: 3, minHardness: 4, capabilities: ['hold'] }
    ],
    workpieceHardness: 4,
    hardnessMode: 'exceed',
    strict: false
  },
  {
    id: 'forge_steel_pickaxe',
    name: 'forge steel pickaxe',
    kind: 'forge',
    inputs: [{ material: 'steel', quantity: 1 }],
    outputs: [{ item: 'steel_pickaxe', quantity: 1 }],
    minHeat: 1100,
    stations: ['forge', 'blast_furnace'],
    requiredTools: [
      { category: 'hammer', minTier: 3, minHardness: 4.5, capabilities: ['strike'] },
      { category: 'anvil', minTier: 1, minHardness: 4, capabilities: ['support'] },
      { category: 'tongs', minTier: 3, minHardness: 4, capabilities: ['hold'] }
    ],
    workpieceHardness: 5.5,
    hardnessMode: 'meet',
    strict: false
  },
  {
    id: 'forge_iron_pickaxe',
    name: 'forge iron pickaxe',
    kind: 'forge',
    inputs: [{ material: 'iron', quantity: 1 }],
    outputs: [{ item: 'iron_pickaxe', quantity: 1 }],
    minHeat: 900,
    stations: ['forge', 'blast_furnace'],
    requiredTools: [
      { category: 'hammer', minTier: 3, minHardness: 4.5, capabilities: ['strike'] },
      { category: 'anvil', minTier: 1, minHardness: 4, capabilities: ['support'] },
      { category: 'tongs', minTier: 3, minHardness: 4, capabilities: ['hold'] }
    ],
    workpieceHardness: 4,
    hardnessMode: 'exceed',
    strict: false
  },
  {
    id: 'forge_bronze_billet',
    name: 'forge bronze billet',
    kind: 'forge',
    inputs: [{ material: 'bronze', quantity: 1 }],
    outputs: [{ item: 'bronze', quantity: 1 }],
    minHeat: 700,
    stations: ['forge', 'furnace'],
    requiredTools: [
      { category: 'hammer', minTier: 2, minHardness: 4, capabilities: ['strike'] },
      { category: 'anvil', minTier: 1, minHardness: 4, capabilities: ['support'] }
    ],
    workpieceHardness: 4,
    hardnessMode: 'exceed',
    strict: false
  }
];

export const processCatalog: ProcessDefinition[] = processes;

export function getProcess(id: string): ProcessDefinition | undefined {
  return processes.find((process) => process.id === id);
}
