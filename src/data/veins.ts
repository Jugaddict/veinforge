import { getMaterial } from './materials.ts';
import { getTool, type Tool } from './tools.ts';

export type VeinKind = 'copper' | 'tin' | 'coal' | 'iron';
export type VeinRichness = 'starter' | 'standard' | 'rich';
export type VeinDepth = 'surface' | 'underground';
export type VeinTier = 0 | 1 | 2 | 3 | 4;

export interface VeinDefinition {
  id: string;
  kind: VeinKind;
  itemId: string;
  materialId: string;
  richness: VeinRichness;
  depth: VeinDepth;
  tier: VeinTier;
  starterAccessible: boolean;
  minToolTier: number;
  requiredHardness: number;
  yieldMin: number;
  yieldMax: number;
  biomes?: string[];
  tileHint: 'copper' | 'tin' | 'coal' | 'iron';
  label: string;
}

/**
 * Data-driven vein catalog. New progression tiers can be added here without
 * changing WorldGen placement or harvest rules.
 *
 * Starter surface copper/tin stay workable from spawn. Deeper rich copper and
 * tin ask for a bronze pickaxe. Iron is a later-tier hook that bronze cannot
 * bite.
 */
export const veins: VeinDefinition[] = [
  {
    id: 'starter_copper',
    kind: 'copper',
    itemId: 'copper_ore',
    materialId: 'copper_ore',
    richness: 'starter',
    depth: 'surface',
    tier: 0,
    starterAccessible: true,
    minToolTier: 0,
    requiredHardness: 0,
    yieldMin: 10,
    yieldMax: 12,
    biomes: ['meadow'],
    tileHint: 'copper',
    label: 'surface copper vein'
  },
  {
    id: 'starter_tin',
    kind: 'tin',
    itemId: 'tin_ore',
    materialId: 'tin_ore',
    richness: 'starter',
    depth: 'surface',
    tier: 0,
    starterAccessible: true,
    minToolTier: 0,
    requiredHardness: 0,
    yieldMin: 8,
    yieldMax: 10,
    biomes: ['meadow'],
    tileHint: 'tin',
    label: 'surface stream tin'
  },
  {
    id: 'surface_copper',
    kind: 'copper',
    itemId: 'copper_ore',
    materialId: 'copper_ore',
    richness: 'standard',
    depth: 'surface',
    tier: 1,
    starterAccessible: false,
    minToolTier: 1,
    requiredHardness: 3,
    yieldMin: 14,
    yieldMax: 20,
    biomes: ['highland', 'meadow', 'forest'],
    tileHint: 'copper',
    label: 'copper vein'
  },
  {
    id: 'surface_tin',
    kind: 'tin',
    itemId: 'tin_ore',
    materialId: 'tin_ore',
    richness: 'standard',
    depth: 'surface',
    tier: 1,
    starterAccessible: false,
    minToolTier: 1,
    requiredHardness: 2.5,
    yieldMin: 12,
    yieldMax: 18,
    biomes: ['wetland', 'meadow', 'forest'],
    tileHint: 'tin',
    label: 'stream tin deposit'
  },
  {
    id: 'deep_copper',
    kind: 'copper',
    itemId: 'copper_ore',
    materialId: 'copper_ore',
    richness: 'rich',
    depth: 'underground',
    tier: 2,
    starterAccessible: false,
    minToolTier: 2,
    requiredHardness: 4,
    yieldMin: 24,
    yieldMax: 36,
    tileHint: 'copper',
    label: 'deep copper vein'
  },
  {
    id: 'deep_tin',
    kind: 'tin',
    itemId: 'tin_ore',
    materialId: 'tin_ore',
    richness: 'rich',
    depth: 'underground',
    tier: 2,
    starterAccessible: false,
    minToolTier: 2,
    requiredHardness: 4,
    yieldMin: 20,
    yieldMax: 32,
    tileHint: 'tin',
    label: 'deep tin vein'
  },
  {
    id: 'coal_seam',
    kind: 'coal',
    itemId: 'coal',
    materialId: 'coal',
    richness: 'standard',
    depth: 'underground',
    tier: 1,
    starterAccessible: false,
    minToolTier: 1,
    requiredHardness: 2.5,
    yieldMin: 8,
    yieldMax: 16,
    tileHint: 'coal',
    label: 'coal seam'
  },
  {
    id: 'deep_iron',
    kind: 'iron',
    itemId: 'iron_ore',
    materialId: 'iron_ore',
    richness: 'rich',
    depth: 'underground',
    tier: 3,
    starterAccessible: false,
    minToolTier: 3,
    requiredHardness: 5,
    yieldMin: 16,
    yieldMax: 28,
    tileHint: 'iron',
    label: 'deep iron vein'
  }
];

export const veinCatalog: VeinDefinition[] = veins;

const veinIndex = new Map(veins.map((vein) => [vein.id, vein]));

export function getVein(id: string): VeinDefinition | undefined {
  return veinIndex.get(id);
}

export function veinsFor(kind: VeinKind, richness?: VeinRichness, depth?: VeinDepth): VeinDefinition[] {
  return veins.filter((vein) => {
    if (vein.kind !== kind) return false;
    if (richness && vein.richness !== richness) return false;
    if (depth && vein.depth !== depth) return false;
    return true;
  });
}

export function materialHardnessForVein(vein: VeinDefinition): number {
  return getMaterial(vein.materialId)?.hardness ?? vein.requiredHardness;
}

export interface SalvageDefinition {
  kind: string;
  label: string;
  yields: Record<string, number>;
}

export const salvageDefinitions: SalvageDefinition[] = [
  { kind: 'wood_crate', label: 'crate', yields: { wood: 3 } },
  { kind: 'copper_scrap', label: 'copper scrap', yields: { copper_ore: 2 } },
  { kind: 'tin_scrap', label: 'tin scrap', yields: { tin_ore: 2 } },
  { kind: 'mixed_scrap', label: 'mixed scrap', yields: { copper_ore: 1, tin_ore: 1 } },
  { kind: 'rusted_barrel', label: 'barrel', yields: { tin_ore: 1, wood: 1 } },
  { kind: 'charcoal_pit', label: 'charcoal pit', yields: { charcoal: 2, wood: 1 } },
  { kind: 'drop_pod', label: 'drop-pod wreck', yields: { wood: 4, copper_ore: 1, tin_ore: 1 } }
];

export const salvageCatalog: SalvageDefinition[] = salvageDefinitions;

const salvageIndex = new Map(salvageDefinitions.map((entry) => [entry.kind, entry]));

export function getSalvageDefinition(kind: string): SalvageDefinition | undefined {
  return salvageIndex.get(kind);
}

export const STARTER_PICKAXE_ID = 'stone_pickaxe';
export const BRONZE_PICKAXE_ID = 'bronze_pickaxe';

export function resolvePickaxe(toolId?: string | null): Tool | undefined {
  if (!toolId) return undefined;
  const tool = getTool(toolId);
  if (!tool || tool.category !== 'pickaxe' || !tool.capabilities.includes('mine')) return undefined;
  return tool;
}
