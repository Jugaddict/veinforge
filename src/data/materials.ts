export interface Material {
  id: string;
  name: string;
  hardness: number;
  meltingPoint: number;
  tags: string[];
  aliases?: string[];
}

export const materials: Record<string, Material> = {
  copper_ore: {
    id: 'copper_ore',
    name: 'copper ore',
    hardness: 3,
    meltingPoint: 1085,
    tags: ['ore', 'metal']
  },
  tin_ore: {
    id: 'tin_ore',
    name: 'stream tin',
    hardness: 2.5,
    meltingPoint: 232,
    tags: ['ore', 'metal']
  },
  iron_ore: {
    id: 'iron_ore',
    name: 'iron ore',
    hardness: 5,
    meltingPoint: 1538,
    tags: ['ore', 'metal']
  },
  zinc_ore: {
    id: 'zinc_ore',
    name: 'zinc ore',
    hardness: 4,
    meltingPoint: 420,
    tags: ['ore', 'metal']
  },
  lead_ore: {
    id: 'lead_ore',
    name: 'lead ore',
    hardness: 2.5,
    meltingPoint: 327,
    tags: ['ore', 'metal']
  },
  copper: { id: 'copper', name: 'copper', hardness: 3, meltingPoint: 1085, tags: ['metal'] },
  tin: { id: 'tin', name: 'tin', hardness: 1.5, meltingPoint: 232, tags: ['metal'] },
  iron: { id: 'iron', name: 'iron', hardness: 4, meltingPoint: 1538, tags: ['metal'] },
  zinc: { id: 'zinc', name: 'zinc', hardness: 2.5, meltingPoint: 420, tags: ['metal'] },
  lead: { id: 'lead', name: 'lead', hardness: 1.5, meltingPoint: 327, tags: ['metal'] },
  carbon: {
    id: 'carbon',
    name: 'carbon',
    hardness: 1.5,
    meltingPoint: 0,
    tags: ['fuel', 'carbon'],
    aliases: ['charcoal', 'coal']
  },
  charcoal: {
    id: 'charcoal',
    name: 'charcoal',
    hardness: 1.5,
    meltingPoint: 0,
    tags: ['fuel', 'carbon'],
    aliases: ['carbon']
  },
  coal: {
    id: 'coal',
    name: 'coal',
    hardness: 2.5,
    meltingPoint: 0,
    tags: ['fuel', 'carbon'],
    aliases: ['carbon']
  },
  bronze: { id: 'bronze', name: 'bronze', hardness: 4, meltingPoint: 950, tags: ['alloy', 'metal'] },
  brass: { id: 'brass', name: 'brass', hardness: 3.5, meltingPoint: 930, tags: ['alloy', 'metal'] },
  pewter: { id: 'pewter', name: 'pewter', hardness: 1.8, meltingPoint: 230, tags: ['alloy', 'metal'] },
  steel: { id: 'steel', name: 'steel', hardness: 5.5, meltingPoint: 1425, tags: ['alloy', 'metal'] },
  wood: { id: 'wood', name: 'wood', hardness: 2, meltingPoint: 0, tags: ['organic', 'fuel'] },
  stone: { id: 'stone', name: 'stone', hardness: 6, meltingPoint: 0, tags: ['stone'] },
  clay: { id: 'clay', name: 'clay', hardness: 1.5, meltingPoint: 0, tags: ['ceramic'] }
};

export const materialCatalog: Material[] = Object.values(materials);

const aliasIndex = new Map<string, string>();
for (const material of materialCatalog) {
  aliasIndex.set(material.id, material.id);
  for (const alias of material.aliases ?? []) {
    if (!aliasIndex.has(alias)) aliasIndex.set(alias, material.id);
  }
}

export function getMaterial(id: string): Material | undefined {
  const resolved = aliasIndex.get(id) ?? id;
  return materials[resolved] ?? materials[id];
}

export function resolveMaterialId(id: string): string {
  if (id === 'charcoal' || id === 'coal' || id === 'carbon') return 'carbon';
  return aliasIndex.get(id) ?? id;
}

export function materialName(id: string): string {
  return getMaterial(id)?.name ?? id.replace(/_/g, ' ');
}
