import { materials } from './materials.ts';
import { stations } from './stations.ts';
import { tools } from './tools.ts';

export interface Item {
  id: string;
  name: string;
  kind: 'ore' | 'ingot' | 'alloy' | 'fuel' | 'tool' | 'station' | 'mold' | 'organic' | 'ceramic' | 'stone';
  materialId: string;
  hardness?: number;
  tier?: number;
  category?: string;
  capabilities?: string[];
  maxHeat?: number;
  stackable?: boolean;
}

function kindForMaterial(tags: string[]): Item['kind'] {
  if (tags.includes('ore')) return 'ore';
  if (tags.includes('alloy')) return 'alloy';
  if (tags.includes('fuel')) return 'fuel';
  if (tags.includes('organic')) return 'organic';
  if (tags.includes('ceramic')) return 'ceramic';
  if (tags.includes('stone')) return 'stone';
  if (tags.includes('metal')) return 'ingot';
  return 'ingot';
}

const materialItems: Item[] = Object.values(materials).map((material) => ({
  id: material.id,
  name: material.name,
  kind: kindForMaterial(material.tags),
  materialId: material.id,
  hardness: material.hardness,
  stackable: true
}));

const toolItems: Item[] = Object.values(tools).map((tool) => ({
  id: tool.id,
  name: tool.name,
  kind: tool.category === 'mold' ? 'mold' : 'tool',
  materialId: tool.materialId,
  hardness: tool.hardness,
  tier: tool.tier,
  category: tool.category,
  capabilities: tool.capabilities,
  stackable: false
}));

const stationItems: Item[] = Object.values(stations).map((station) => ({
  id: station.id,
  name: station.name,
  kind: 'station',
  materialId: station.id === 'campfire' || station.id === 'hands' || station.id === 'workbench' ? 'wood' : 'stone',
  maxHeat: station.maxHeat,
  stackable: false
}));

export const items: Record<string, Item> = Object.fromEntries(
  [...materialItems, ...toolItems, ...stationItems].map((item) => [item.id, item])
);

export const itemCatalog: Item[] = Object.values(items);

export function getItem(id: string): Item | undefined {
  return items[id];
}
