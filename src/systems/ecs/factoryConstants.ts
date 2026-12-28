import { materials } from '../../data/materials';

/** Fixed logistics rate. Scene `tick(delta)` is in milliseconds. */
export const TICK_HZ = 60;
export const FIXED_DT_MS = 1000 / TICK_HZ;
export const MAX_CATCHUP_TICKS = 4;

export const Dir = {
  North: 0,
  East: 1,
  South: 2,
  West: 3,
} as const;
export type Dir = (typeof Dir)[keyof typeof Dir];

export const EntityKind = {
  None: 0,
  Belt: 1,
  Smelter: 2,
  Inserter: 3,
  Container: 4,
  Splitter: 5,
  UndergroundBelt: 6,
  Assembler: 7,
  Merger: 8,
} as const;
export type EntityKind = (typeof EntityKind)[keyof typeof EntityKind];

export const InserterPhase = {
  Idle: 0,
  ToPickup: 1,
  ToDrop: 2,
  WaitDrop: 3,
} as const;
export type InserterPhase = (typeof InserterPhase)[keyof typeof InserterPhase];

export const UndergroundRole = {
  In: 1,
  Out: 2,
} as const;
export type UndergroundRole = (typeof UndergroundRole)[keyof typeof UndergroundRole];

export const Layer = {
  Underground: 0,
  Ground: 1,
  Elevated: 2,
} as const;
export type Layer = (typeof Layer)[keyof typeof Layer];

export const BalanceMode = {
  RoundRobin: 0,
  Manifold: 1,
} as const;
export type BalanceMode = (typeof BalanceMode)[keyof typeof BalanceMode];

export const ItemId = {
  None: 0,
  CopperOre: 1,
  TinOre: 2,
  Copper: 3,
  Tin: 4,
  Bronze: 5,
  Wood: 6,
  BronzePickaxe: 7,
} as const;
export type ItemId = (typeof ItemId)[keyof typeof ItemId];

export const ITEM_NAMES = ['', 'copper_ore', 'tin_ore', 'copper', 'tin', 'bronze', 'wood', 'bronze_pickaxe'] as const;
export const ITEM_IDS: Record<string, number> = {
  copper_ore: ItemId.CopperOre,
  tin_ore: ItemId.TinOre,
  copper: ItemId.Copper,
  tin: ItemId.Tin,
  bronze: ItemId.Bronze,
  wood: ItemId.Wood,
  bronze_pickaxe: ItemId.BronzePickaxe,
};

export const DX = [0, 1, 0, -1];
export const DY = [-1, 0, 1, 0];

export const BELT_SLOTS = 4;
export const BELT_SPACING = 0.25;
export const BELT_SPEED = 1 / 32;
export const BELT_TICKS_PER_TILE = 32;
export const BELT_END = 1;
export const INSERT_POS = 0.5;

export const INSERTER_SWING_TICKS = 10;
export const INSERTER_CAPACITY = 1;

export const SMELTER_STACK = 50;
export const CONTAINER_SLOTS = 8;
export const CONTAINER_STACK = 50;
export const ASSEMBLER_SLOTS = 3;
export const ASSEMBLER_STACK = 50;
export const SPLITTER_OUTPUTS = 3;

export const AMBIENT_HEAT = 20;
export const FUELED_HEAT = 1200;
export const WOOD_BURN_TICKS = 90;
export const HEAT_RISE = 40;
export const HEAT_FALL = 8;

export const INITIAL_CAPACITY = 64;

export const UNDERGROUND_MAX_SPAN_DEFAULT = 5;
export const UNDERGROUND_MAX_SPAN_CAP = 16;
export const MAX_TUNNEL_SLOTS = (UNDERGROUND_MAX_SPAN_CAP + 1) * BELT_SLOTS;

/** Manifold overflow order: primary forward, then left, then right. */
export const MANIFOLD_ORDER = [1, 0, 2] as const;

export interface SmeltRecipe {
  inputA: number;
  inputACount: number;
  inputB: number;
  inputBCount: number;
  output: number;
  outputCount: number;
  duration: number;
  minHeat: number;
}

export const SMELT_RECIPES: SmeltRecipe[] = [
  {
    inputA: ItemId.Copper,
    inputACount: 1,
    inputB: ItemId.Tin,
    inputBCount: 1,
    output: ItemId.Bronze,
    outputCount: 1,
    duration: 60,
    minHeat: 1000,
  },
  {
    inputA: ItemId.CopperOre,
    inputACount: 1,
    inputB: ItemId.None,
    inputBCount: 0,
    output: ItemId.Copper,
    outputCount: 1,
    duration: 45,
    minHeat: materials.copper.meltingPoint,
  },
  {
    inputA: ItemId.TinOre,
    inputACount: 1,
    inputB: ItemId.None,
    inputBCount: 0,
    output: ItemId.Tin,
    outputCount: 1,
    duration: 30,
    minHeat: materials.tin.meltingPoint,
  },
];

export interface AssemblerRecipe {
  processId: string;
  inputs: { item: number; count: number }[];
  output: number;
  outputCount: number;
  duration: number;
  minHeat: number;
  station: string;
  tools: readonly string[];
}

export const ASSEMBLER_RECIPES: AssemblerRecipe[] = [
  {
    processId: 'cast_bronze_pickaxe',
    inputs: [{ item: ItemId.Bronze, count: 1 }],
    output: ItemId.BronzePickaxe,
    outputCount: 1,
    duration: 90,
    minHeat: 950,
    station: 'furnace',
    tools: ['copper_tongs', 'clay_mold'],
  },
];

export function itemIdFromName(name: string): number {
  return ITEM_IDS[name] ?? ItemId.None;
}

export function itemNameFromId(id: number): string {
  return ITEM_NAMES[id] ?? '';
}

export function packCoord(x: number, y: number, layer: number = Layer.Ground): number {
  return layer * 4_294_967_296 + (x + 32768) * 65536 + (y + 32768);
}

export function opposite(dir: number): number {
  return dir ^ 2;
}

export function leftOf(dir: number): number {
  return (dir + 3) & 3;
}

export function rightOf(dir: number): number {
  return (dir + 1) & 3;
}

export function isFuel(item: number): boolean {
  return item === ItemId.Wood;
}

export function isTransportKind(kind: number): boolean {
  return (
    kind === EntityKind.Belt ||
    kind === EntityKind.Splitter ||
    kind === EntityKind.UndergroundBelt ||
    kind === EntityKind.Merger
  );
}

export function clampSpan(span: number): number {
  if (!Number.isFinite(span)) return UNDERGROUND_MAX_SPAN_DEFAULT;
  return Math.max(0, Math.min(UNDERGROUND_MAX_SPAN_CAP, Math.floor(span)));
}

export function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}
