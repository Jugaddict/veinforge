import { CraftingEngine } from './Crafting';
import { materials } from '../data/materials';
import { getProcess } from '../data/processes';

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

const ITEM_NAMES = ['', 'copper_ore', 'tin_ore', 'copper', 'tin', 'bronze', 'wood', 'bronze_pickaxe'] as const;
const ITEM_IDS: Record<string, number> = {
  copper_ore: ItemId.CopperOre,
  tin_ore: ItemId.TinOre,
  copper: ItemId.Copper,
  tin: ItemId.Tin,
  bronze: ItemId.Bronze,
  wood: ItemId.Wood,
  bronze_pickaxe: ItemId.BronzePickaxe,
};

const DX = [0, 1, 0, -1];
const DY = [-1, 0, 1, 0];

export const BELT_SLOTS = 4;
const BELT_SPACING = 0.25;
const BELT_SPEED = 1 / 32;
const BELT_TICKS_PER_TILE = 32;
const BELT_END = 1;
const INSERT_POS = 0.5;

const INSERTER_SWING_TICKS = 10;
const INSERTER_CAPACITY = 1;

const SMELTER_STACK = 50;
export const CONTAINER_SLOTS = 8;
const CONTAINER_STACK = 50;
export const ASSEMBLER_SLOTS = 3;
const ASSEMBLER_STACK = 50;
const SPLITTER_OUTPUTS = 3;

const AMBIENT_HEAT = 20;
const FUELED_HEAT = 1200;
const WOOD_BURN_TICKS = 90;
const HEAT_RISE = 40;
const HEAT_FALL = 8;

const INITIAL_CAPACITY = 64;

export const UNDERGROUND_MAX_SPAN_DEFAULT = 5;
export const UNDERGROUND_MAX_SPAN_CAP = 16;
const MAX_TUNNEL_SLOTS = (UNDERGROUND_MAX_SPAN_CAP + 1) * BELT_SLOTS;

interface SmeltRecipe {
  inputA: number;
  inputACount: number;
  inputB: number;
  inputBCount: number;
  output: number;
  outputCount: number;
  duration: number;
  minHeat: number;
}

const SMELT_RECIPES: SmeltRecipe[] = [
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

interface AssemblerRecipe {
  processId: string;
  inputs: { item: number; count: number }[];
  output: number;
  outputCount: number;
  duration: number;
  minHeat: number;
  station: string;
  tools: string[];
}

const ASSEMBLER_RECIPES: AssemblerRecipe[] = [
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

export interface FactoryOptions {
  undergroundMaxSpan?: number;
}

export interface BeltView {
  id: number;
  x: number;
  y: number;
  dir: Dir;
  nextId: number;
  items: { item: string; pos: number }[];
  stalled: boolean;
}

export interface SmelterView {
  id: number;
  x: number;
  y: number;
  input: string | null;
  inputCount: number;
  input2: string | null;
  input2Count: number;
  fuel: string | null;
  fuelCount: number;
  output: string | null;
  outputCount: number;
  progress: number;
  heat: number;
  burning: boolean;
}

export interface InserterView {
  id: number;
  x: number;
  y: number;
  dir: Dir;
  phase: InserterPhase;
  swing: number;
  held: string | null;
  heldCount: number;
  filter: string | null;
  pickupId: number;
  dropId: number;
}

export interface ContainerView {
  id: number;
  x: number;
  y: number;
  slots: { item: string; count: number }[];
}

export interface SplitterView {
  id: number;
  x: number;
  y: number;
  dir: Dir;
  items: { item: string; pos: number }[];
  stalled: boolean;
  outputs: number[];
  nextOutput: number;
}

export interface UndergroundView {
  id: number;
  x: number;
  y: number;
  dir: Dir;
  role: UndergroundRole;
  pairId: number;
  span: number;
  items: { item: string; pos: number }[];
  tunnelCount: number;
  stalled: boolean;
}

export interface AssemblerView {
  id: number;
  x: number;
  y: number;
  inputs: { item: string; count: number }[];
  fuel: string | null;
  fuelCount: number;
  output: string | null;
  outputCount: number;
  progress: number;
  recipe: string | null;
  burning: boolean;
  powered: boolean;
}

export interface EntityPose {
  id: number;
  kind: EntityKind;
  x: number;
  y: number;
  dir: Dir;
}

export interface FactoryRenderState {
  count: number;
  kind: Uint8Array;
  posX: Int16Array;
  posY: Int16Array;
  dir: Uint8Array;
  layer: Uint8Array;
  alive: Uint8Array;
  beltCount: Uint8Array;
  beltItem: Uint16Array;
  beltPos: Float32Array;
  beltStalled: Uint8Array;
  smeltIn: Uint16Array;
  smeltInCount: Uint16Array;
  smeltOut: Uint16Array;
  smeltOutCount: Uint16Array;
  smeltProgress: Float32Array;
  smeltHeat: Float32Array;
  smeltBurn: Uint16Array;
  insPhase: Uint8Array;
  insSwing: Uint8Array;
  insHeld: Uint16Array;
  insHeldCount: Uint8Array;
  chestItem: Uint16Array;
  chestCount: Uint16Array;
  splitCursor: Uint8Array;
  ugRole: Uint8Array;
  ugPair: Int32Array;
  asmItem: Uint16Array;
  asmCount: Uint16Array;
  asmOut: Uint16Array;
  asmOutCount: Uint16Array;
  asmProgress: Float32Array;
  asmBurn: Uint16Array;
  asmPowered: Uint8Array;
}

export interface TickStats {
  ticksSimulated: number;
  simMs: number;
  entityCount: number;
  awakeBelts: number;
  awakeSmelters: number;
  awakeInserters: number;
  awakeAssemblers: number;
}

export function itemIdFromName(name: string): number {
  return ITEM_IDS[name] ?? ItemId.None;
}

export function itemNameFromId(id: number): string {
  return ITEM_NAMES[id] ?? '';
}

function packCoord(x: number, y: number, layer: number = Layer.Ground): number {
  return layer * 4_294_967_296 + (x + 32768) * 65536 + (y + 32768);
}

function opposite(dir: number): number {
  return dir ^ 2;
}

function leftOf(dir: number): number {
  return (dir + 3) & 3;
}

function rightOf(dir: number): number {
  return (dir + 1) & 3;
}

function isFuel(item: number): boolean {
  return item === ItemId.Wood;
}

function isTransportKind(kind: number): boolean {
  return (
    kind === EntityKind.Belt ||
    kind === EntityKind.Splitter ||
    kind === EntityKind.UndergroundBelt ||
    kind === EntityKind.Merger
  );
}

function clampSpan(span: number): number {
  if (!Number.isFinite(span)) return UNDERGROUND_MAX_SPAN_DEFAULT;
  return Math.max(0, Math.min(UNDERGROUND_MAX_SPAN_CAP, Math.floor(span)));
}

type U8 = Uint8Array<ArrayBufferLike>;
type U16 = Uint16Array<ArrayBufferLike>;
type I8 = Int8Array<ArrayBufferLike>;
type I16 = Int16Array<ArrayBufferLike>;
type I32 = Int32Array<ArrayBufferLike>;
type F32 = Float32Array<ArrayBufferLike>;

/**
 * Cache-friendly factory logistics simulator.
 * Entity state lives in typed arrays; belts, smelters, and inserters tick in
 * separate batches. Empty belts and idle machines sleep until woken.
 */
export class FactorySimulator {
  private crafting = new CraftingEngine();
  private capacity = 0;
  private count = 0;
  private nextPlaceX = 0;
  private accumulatorMs = 0;
  private topologyDirty = true;
  private undergroundMaxSpan = UNDERGROUND_MAX_SPAN_DEFAULT;

  private kind: U8 = new Uint8Array(0);
  private posX: I16 = new Int16Array(0);
  private posY: I16 = new Int16Array(0);
  private dir: U8 = new Uint8Array(0);
  private layer: U8 = new Uint8Array(0);
  private alive: U8 = new Uint8Array(0);

  private beltCount: U8 = new Uint8Array(0);
  private beltItem: U16 = new Uint16Array(0);
  private beltPos: F32 = new Float32Array(0);
  private beltNext: I32 = new Int32Array(0);
  private beltStalled: U8 = new Uint8Array(0);
  private beltAwake: U8 = new Uint8Array(0);
  private beltOrder: I32 = new Int32Array(0);
  private beltOrderCount = 0;
  private awakeBelts: I32 = new Int32Array(0);
  private awakeBeltCount = 0;

  private smeltIn: U16 = new Uint16Array(0);
  private smeltInCount: U16 = new Uint16Array(0);
  private smeltIn2: U16 = new Uint16Array(0);
  private smeltIn2Count: U16 = new Uint16Array(0);
  private smeltFuel: U16 = new Uint16Array(0);
  private smeltFuelCount: U16 = new Uint16Array(0);
  private smeltOut: U16 = new Uint16Array(0);
  private smeltOutCount: U16 = new Uint16Array(0);
  private smeltProgress: F32 = new Float32Array(0);
  private smeltHeat: F32 = new Float32Array(0);
  private smeltBurn: U16 = new Uint16Array(0);
  private smeltRecipe: I8 = new Int8Array(0);
  private smeltAwake: U8 = new Uint8Array(0);
  private awakeSmelters: I32 = new Int32Array(0);
  private awakeSmelterCount = 0;

  private insPhase: U8 = new Uint8Array(0);
  private insSwing: U8 = new Uint8Array(0);
  private insHeld: U16 = new Uint16Array(0);
  private insHeldCount: U8 = new Uint8Array(0);
  private insFilter: U16 = new Uint16Array(0);
  private insPickup: I32 = new Int32Array(0);
  private insDrop: I32 = new Int32Array(0);
  private insAwake: U8 = new Uint8Array(0);
  private awakeInserters: I32 = new Int32Array(0);
  private awakeInserterCount = 0;

  private chestItem: U16 = new Uint16Array(0);
  private chestCount: U16 = new Uint16Array(0);

  private splitOut: I32 = new Int32Array(0);
  private splitCursor: U8 = new Uint8Array(0);
  private splitMode: U8 = new Uint8Array(0);
  private mergeIn: I32 = new Int32Array(0);
  private mergeCursor: U8 = new Uint8Array(0);
  private mergeMode: U8 = new Uint8Array(0);

  private ugRole: U8 = new Uint8Array(0);
  private ugPair: I32 = new Int32Array(0);
  private ugSpan: U8 = new Uint8Array(0);
  private ugTunCount: U8 = new Uint8Array(0);
  private ugTunItem: U16 = new Uint16Array(0);
  private ugTunWait: U16 = new Uint16Array(0);
  private ugEntries: I32 = new Int32Array(0);
  private ugEntryCount = 0;

  private asmItem: U16 = new Uint16Array(0);
  private asmCount: U16 = new Uint16Array(0);
  private asmFuel: U16 = new Uint16Array(0);
  private asmFuelCount: U16 = new Uint16Array(0);
  private asmOut: U16 = new Uint16Array(0);
  private asmOutCount: U16 = new Uint16Array(0);
  private asmProgress: F32 = new Float32Array(0);
  private asmRecipe: I8 = new Int8Array(0);
  private asmBurn: U16 = new Uint16Array(0);
  private asmPowered: U8 = new Uint8Array(0);
  private asmAwake: U8 = new Uint8Array(0);
  private awakeAssemblers: I32 = new Int32Array(0);
  private awakeAssemblerCount = 0;

  private renderState: FactoryRenderState = {
    count: 0,
    kind: this.kind,
    posX: this.posX,
    posY: this.posY,
    dir: this.dir,
    layer: this.layer,
    alive: this.alive,
    beltCount: this.beltCount,
    beltItem: this.beltItem,
    beltPos: this.beltPos,
    beltStalled: this.beltStalled,
    smeltIn: this.smeltIn,
    smeltInCount: this.smeltInCount,
    smeltOut: this.smeltOut,
    smeltOutCount: this.smeltOutCount,
    smeltProgress: this.smeltProgress,
    smeltHeat: this.smeltHeat,
    smeltBurn: this.smeltBurn,
    insPhase: this.insPhase,
    insSwing: this.insSwing,
    insHeld: this.insHeld,
    insHeldCount: this.insHeldCount,
    chestItem: this.chestItem,
    chestCount: this.chestCount,
    splitCursor: this.splitCursor,
    ugRole: this.ugRole,
    ugPair: this.ugPair,
    asmItem: this.asmItem,
    asmCount: this.asmCount,
    asmOut: this.asmOut,
    asmOutCount: this.asmOutCount,
    asmProgress: this.asmProgress,
    asmBurn: this.asmBurn,
    asmPowered: this.asmPowered,
  };

  private grid = new Map<number, number>();
  private lastStats: TickStats = {
    ticksSimulated: 0,
    simMs: 0,
    entityCount: 0,
    awakeBelts: 0,
    awakeSmelters: 0,
    awakeInserters: 0,
    awakeAssemblers: 0,
  };

  constructor(options: FactoryOptions = {}) {
    this.undergroundMaxSpan = clampSpan(options.undergroundMaxSpan ?? UNDERGROUND_MAX_SPAN_DEFAULT);
    this.ensureCapacity(INITIAL_CAPACITY);
  }

  /** Scene-compatible helper used by GameScene. Places a machine on the next free cell. */
  addMachine(type: string) {
    const t = type.toLowerCase();
    const x = this.nextFreeX();
    if (t.includes('underground')) this.placeUndergroundBelt(x, 0, Dir.East, UndergroundRole.In);
    else if (t.includes('merger')) this.placeMerger(x, 0, Dir.East);
    else if (t.includes('splitter')) this.placeSplitter(x, 0, Dir.East);
    else if (t.includes('assembler')) this.placeAssembler(x, 0, Dir.East);
    else if (t.includes('belt')) this.placeBelt(x, 0, Dir.East);
    else if (t.includes('inserter')) this.placeInserter(x, 0, Dir.East);
    else if (t.includes('chest') || t.includes('container')) this.placeContainer(x, 0);
    else this.placeSmelter(x, 0);
    return `Added ${type}. Total entities: ${this.getEntityCount()}`;
  }

  tick(delta: number) {
    const start = nowMs();
    this.accumulatorMs += Math.max(0, delta);
    let ticks = 0;
    while (this.accumulatorMs + 1e-6 >= FIXED_DT_MS && ticks < MAX_CATCHUP_TICKS) {
      this.simulateFixed();
      this.accumulatorMs -= FIXED_DT_MS;
      ticks++;
    }
    if (ticks === MAX_CATCHUP_TICKS) this.accumulatorMs = 0;
    this.lastStats = {
      ticksSimulated: ticks,
      simMs: nowMs() - start,
      entityCount: this.count,
      awakeBelts: this.awakeBeltCount,
      awakeSmelters: this.awakeSmelterCount,
      awakeInserters: this.awakeInserterCount,
      awakeAssemblers: this.awakeAssemblerCount,
    };
  }

  /** Advance exactly one logistics tick. Tests and headless sims can call this directly. */
  step() {
    this.simulateFixed();
  }

  getEntityCount() {
    return this.count;
  }

  getTickStats(): TickStats {
    return this.lastStats;
  }

  getUndergroundMaxSpan(): number {
    return this.undergroundMaxSpan;
  }

  setUndergroundMaxSpan(span: number) {
    this.undergroundMaxSpan = clampSpan(span);
    this.topologyDirty = true;
  }

  placeBelt(x: number, y: number, dir: Dir, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Belt, x, y, dir, layer);
    this.beltNext[id] = -1;
    this.topologyDirty = true;
    return id;
  }

  placeSmelter(x: number, y: number, dir: Dir = Dir.East, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Smelter, x, y, dir, layer);
    this.smeltHeat[id] = AMBIENT_HEAT;
    this.smeltRecipe[id] = -1;
    this.topologyDirty = true;
    return id;
  }

  placeInserter(x: number, y: number, dir: Dir, filter?: string | null, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Inserter, x, y, dir, layer);
    this.insFilter[id] = filter ? itemIdFromName(filter) : ItemId.None;
    this.insPickup[id] = -1;
    this.insDrop[id] = -1;
    this.topologyDirty = true;
    this.wakeInserter(id);
    return id;
  }

  placeContainer(x: number, y: number, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Container, x, y, Dir.East, layer);
    this.topologyDirty = true;
    return id;
  }

  placeSplitter(x: number, y: number, dir: Dir, mode: BalanceMode = BalanceMode.RoundRobin, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Splitter, x, y, dir, layer);
    this.beltNext[id] = -1;
    this.splitCursor[id] = 0;
    this.splitMode[id] = mode;
    const base = id * SPLITTER_OUTPUTS;
    this.splitOut[base] = -1;
    this.splitOut[base + 1] = -1;
    this.splitOut[base + 2] = -1;
    this.topologyDirty = true;
    return id;
  }

  placeMerger(x: number, y: number, dir: Dir, mode: BalanceMode = BalanceMode.RoundRobin, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Merger, x, y, dir, layer);
    this.beltNext[id] = -1;
    this.mergeCursor[id] = 0;
    this.mergeMode[id] = mode;
    const base = id * SPLITTER_OUTPUTS;
    this.mergeIn[base] = -1;
    this.mergeIn[base + 1] = -1;
    this.mergeIn[base + 2] = -1;
    this.topologyDirty = true;
    return id;
  }

  placeUndergroundBelt(x: number, y: number, dir: Dir, role: UndergroundRole, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.UndergroundBelt, x, y, dir, layer);
    this.beltNext[id] = -1;
    this.ugRole[id] = role;
    this.ugPair[id] = -1;
    this.ugSpan[id] = 0;
    this.ugTunCount[id] = 0;
    this.topologyDirty = true;
    return id;
  }

  placeUndergroundPair(x: number, y: number, dir: Dir, span: number): { entry: number; exit: number } {
    const clamped = clampSpan(span);
    if (clamped > this.undergroundMaxSpan) {
      throw new Error(`Underground span ${span} exceeds max ${this.undergroundMaxSpan}`);
    }
    const exitX = x + DX[dir] * (clamped + 1);
    const exitY = y + DY[dir] * (clamped + 1);
    const entry = this.placeUndergroundBelt(x, y, dir, UndergroundRole.In);
    const exit = this.placeUndergroundBelt(exitX, exitY, dir, UndergroundRole.Out);
    return { entry, exit };
  }

  placeAssembler(x: number, y: number, dir: Dir = Dir.East, layer: Layer = Layer.Ground): number {
    const id = this.alloc(EntityKind.Assembler, x, y, dir, layer);
    this.asmRecipe[id] = -1;
    this.asmPowered[id] = 1;
    this.topologyDirty = true;
    return id;
  }

  setInserterFilter(id: number, filter: string | null) {
    this.assertKind(id, EntityKind.Inserter);
    this.insFilter[id] = filter ? itemIdFromName(filter) : ItemId.None;
    this.wakeInserter(id);
  }

  setAssemblerPowered(id: number, powered: boolean) {
    this.assertKind(id, EntityKind.Assembler);
    this.asmPowered[id] = powered ? 1 : 0;
    if (powered) this.wakeAssembler(id);
  }

  insertIntoBelt(id: number, item: string, pos = 0): boolean {
    if (id < 0 || id >= this.count || !isTransportKind(this.kind[id])) {
      throw new Error(`Entity ${id} is not kind ${EntityKind.Belt}`);
    }
    return this.beltInsert(id, itemIdFromName(item), pos);
  }

  insertIntoSmelter(id: number, item: string, count = 1): number {
    this.assertKind(id, EntityKind.Smelter);
    return this.smelterAccept(id, itemIdFromName(item), count);
  }

  insertIntoContainer(id: number, item: string, count = 1): number {
    this.assertKind(id, EntityKind.Container);
    return this.containerAccept(id, itemIdFromName(item), count);
  }

  insertIntoAssembler(id: number, item: string, count = 1): number {
    this.assertKind(id, EntityKind.Assembler);
    return this.assemblerAccept(id, itemIdFromName(item), count);
  }

  takeSmelterOutput(id: number, count = 1): { item: string; count: number } | null {
    this.assertKind(id, EntityKind.Smelter);
    const taken = this.smelterExtractOutput(id, count);
    return taken ? { item: itemNameFromId(taken.item), count: taken.count } : null;
  }

  takeAssemblerOutput(id: number, count = 1): { item: string; count: number } | null {
    this.assertKind(id, EntityKind.Assembler);
    const taken = this.assemblerExtractOutput(id, count);
    return taken ? { item: itemNameFromId(taken.item), count: taken.count } : null;
  }

  /** Live SoA buffers for allocation-free rendering. Array identities change only when capacity grows. */
  getRenderState(): FactoryRenderState {
    const state = this.renderState;
    state.count = this.count;
    state.kind = this.kind;
    state.posX = this.posX;
    state.posY = this.posY;
    state.dir = this.dir;
    state.layer = this.layer;
    state.alive = this.alive;
    state.beltCount = this.beltCount;
    state.beltItem = this.beltItem;
    state.beltPos = this.beltPos;
    state.beltStalled = this.beltStalled;
    state.smeltIn = this.smeltIn;
    state.smeltInCount = this.smeltInCount;
    state.smeltOut = this.smeltOut;
    state.smeltOutCount = this.smeltOutCount;
    state.smeltProgress = this.smeltProgress;
    state.smeltHeat = this.smeltHeat;
    state.smeltBurn = this.smeltBurn;
    state.insPhase = this.insPhase;
    state.insSwing = this.insSwing;
    state.insHeld = this.insHeld;
    state.insHeldCount = this.insHeldCount;
    state.chestItem = this.chestItem;
    state.chestCount = this.chestCount;
    state.splitCursor = this.splitCursor;
    state.ugRole = this.ugRole;
    state.ugPair = this.ugPair;
    state.asmItem = this.asmItem;
    state.asmCount = this.asmCount;
    state.asmOut = this.asmOut;
    state.asmOutCount = this.asmOutCount;
    state.asmProgress = this.asmProgress;
    state.asmBurn = this.asmBurn;
    state.asmPowered = this.asmPowered;
    return state;
  }

  getKind(id: number): EntityKind {
    if (id < 0 || id >= this.count || !this.alive[id]) return EntityKind.None;
    return this.kind[id] as EntityKind;
  }

  getEntity(id: number): EntityPose {
    if (id < 0 || id >= this.count || !this.alive[id]) {
      throw new Error(`Entity ${id} is not alive`);
    }
    return {
      id,
      kind: this.kind[id] as EntityKind,
      x: this.posX[id],
      y: this.posY[id],
      dir: this.dir[id] as Dir,
    };
  }

  getBelt(id: number): BeltView {
    this.ensureTopology();
    if (id < 0 || id >= this.count || !isTransportKind(this.kind[id])) {
      throw new Error(`Entity ${id} is not kind ${EntityKind.Belt}`);
    }
    return {
      id,
      x: this.posX[id],
      y: this.posY[id],
      dir: this.dir[id] as Dir,
      nextId: this.beltNext[id],
      items: this.readTransportItems(id),
      stalled: this.beltStalled[id] === 1,
    };
  }

  getSmelter(id: number): SmelterView {
    this.assertKind(id, EntityKind.Smelter);
    return {
      id,
      x: this.posX[id],
      y: this.posY[id],
      input: this.smeltIn[id] ? itemNameFromId(this.smeltIn[id]) : null,
      inputCount: this.smeltInCount[id],
      input2: this.smeltIn2[id] ? itemNameFromId(this.smeltIn2[id]) : null,
      input2Count: this.smeltIn2Count[id],
      fuel: this.smeltFuel[id] ? itemNameFromId(this.smeltFuel[id]) : null,
      fuelCount: this.smeltFuelCount[id],
      output: this.smeltOut[id] ? itemNameFromId(this.smeltOut[id]) : null,
      outputCount: this.smeltOutCount[id],
      progress: this.smeltProgress[id],
      heat: this.smeltHeat[id],
      burning: this.smeltBurn[id] > 0,
    };
  }

  getInserter(id: number): InserterView {
    this.ensureTopology();
    this.assertKind(id, EntityKind.Inserter);
    return {
      id,
      x: this.posX[id],
      y: this.posY[id],
      dir: this.dir[id] as Dir,
      phase: this.insPhase[id] as InserterPhase,
      swing: this.insSwing[id],
      held: this.insHeld[id] ? itemNameFromId(this.insHeld[id]) : null,
      heldCount: this.insHeldCount[id],
      filter: this.insFilter[id] ? itemNameFromId(this.insFilter[id]) : null,
      pickupId: this.insPickup[id],
      dropId: this.insDrop[id],
    };
  }

  getContainer(id: number): ContainerView {
    this.assertKind(id, EntityKind.Container);
    const slots: { item: string; count: number }[] = [];
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.chestCount[base + s] > 0) {
        slots.push({ item: itemNameFromId(this.chestItem[base + s]), count: this.chestCount[base + s] });
      }
    }
    return { id, x: this.posX[id], y: this.posY[id], slots };
  }

  getSplitter(id: number): SplitterView {
    this.ensureTopology();
    this.assertKind(id, EntityKind.Splitter);
    const base = id * SPLITTER_OUTPUTS;
    return {
      id,
      x: this.posX[id],
      y: this.posY[id],
      dir: this.dir[id] as Dir,
      items: this.readTransportItems(id),
      stalled: this.beltStalled[id] === 1,
      outputs: [this.splitOut[base], this.splitOut[base + 1], this.splitOut[base + 2]],
      nextOutput: this.splitCursor[id],
    };
  }

  getUnderground(id: number): UndergroundView {
    this.ensureTopology();
    this.assertKind(id, EntityKind.UndergroundBelt);
    return {
      id,
      x: this.posX[id],
      y: this.posY[id],
      dir: this.dir[id] as Dir,
      role: this.ugRole[id] as UndergroundRole,
      pairId: this.ugPair[id],
      span: this.ugSpan[id],
      items: this.readTransportItems(id),
      tunnelCount: this.ugRole[id] === UndergroundRole.In ? this.ugTunCount[id] : 0,
      stalled: this.beltStalled[id] === 1,
    };
  }

  getAssembler(id: number): AssemblerView {
    this.assertKind(id, EntityKind.Assembler);
    const inputs: { item: string; count: number }[] = [];
    const base = id * ASSEMBLER_SLOTS;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (this.asmCount[base + s] > 0) {
        inputs.push({ item: itemNameFromId(this.asmItem[base + s]), count: this.asmCount[base + s] });
      }
    }
    const recipeIndex = this.asmRecipe[id];
    return {
      id,
      x: this.posX[id],
      y: this.posY[id],
      inputs,
      fuel: this.asmFuel[id] ? itemNameFromId(this.asmFuel[id]) : null,
      fuelCount: this.asmFuelCount[id],
      output: this.asmOut[id] ? itemNameFromId(this.asmOut[id]) : null,
      outputCount: this.asmOutCount[id],
      progress: this.asmProgress[id],
      recipe: recipeIndex >= 0 ? ASSEMBLER_RECIPES[recipeIndex].processId : null,
      burning: this.asmBurn[id] > 0,
      powered: this.asmPowered[id] === 1,
    };
  }

  entityAt(x: number, y: number, layer: Layer = Layer.Ground): number {
    return this.grid.get(packCoord(x, y, layer)) ?? -1;
  }

  canPlace(x: number, y: number, layer: Layer = Layer.Ground): boolean {
    return !this.grid.has(packCoord(x, y, layer));
  }

  validatePlacement(x: number, y: number, layer: Layer = Layer.Ground): { ok: boolean; reason: string } {
    if (!Number.isInteger(x) || !Number.isInteger(y)) return { ok: false, reason: 'Placement must snap to the tile grid.' };
    if (layer !== Layer.Underground && layer !== Layer.Ground && layer !== Layer.Elevated) {
      return { ok: false, reason: 'Unknown logistics layer.' };
    }
    if (!this.canPlace(x, y, layer)) return { ok: false, reason: `Cell ${x},${y} on layer ${layer} is occupied.` };
    return { ok: true, reason: '' };
  }

  setSplitterMode(id: number, mode: BalanceMode) {
    this.assertKind(id, EntityKind.Splitter);
    this.splitMode[id] = mode;
  }

  setMergerMode(id: number, mode: BalanceMode) {
    this.assertKind(id, EntityKind.Merger);
    this.mergeMode[id] = mode;
  }

  getLayer(id: number): Layer {
    if (id < 0 || id >= this.count) return Layer.Ground;
    return this.layer[id] as Layer;
  }

  private readTransportItems(id: number): { item: string; pos: number }[] {
    const items: { item: string; pos: number }[] = [];
    const n = Math.min(this.beltCount[id], BELT_SLOTS);
    const base = id * BELT_SLOTS;
    for (let s = 0; s < n; s++) {
      items.push({ item: itemNameFromId(this.beltItem[base + s]), pos: this.beltPos[base + s] });
    }
    return items;
  }

  private ensureTopology() {
    if (this.topologyDirty) this.rebuildTopology();
  }

  private simulateFixed() {
    this.ensureTopology();
    this.tickUndergroundTunnels();
    this.tickBelts();
    this.tickMergers();
    this.tickSmelters();
    this.tickAssemblers();
    this.tickInserters();
  }

  private tickBelts() {
    const n = this.beltOrderCount;
    for (let i = 0; i < n; i++) {
      const id = this.beltOrder[i];
      if (this.beltCount[id] === 0) {
        this.beltStalled[id] = 0;
        this.beltAwake[id] = 0;
        continue;
      }
      this.advanceBelt(id);
    }
    this.compactAwakeBelts();
  }

  private advanceBelt(id: number) {
    const base = id * BELT_SLOTS;
    let stalled = 0;
    let s = 0;
    const count = Math.min(this.beltCount[id], BELT_SLOTS);
    if (this.beltCount[id] !== count) this.beltCount[id] = count;

    while (s < this.beltCount[id]) {
      const pos = this.beltPos[base + s];
      let limit = BELT_END;
      if (s > 0) limit = this.beltPos[base + s - 1] - BELT_SPACING;
      let nextPos = pos + BELT_SPEED;
      if (nextPos > limit) nextPos = limit;

      if (s === 0 && nextPos >= BELT_END - 1e-6) {
        if (this.tryHandoff(id)) {
          this.removeBeltSlot(id, 0);
          continue;
        }
        nextPos = Math.min(limit, BELT_END);
        if (nextPos <= pos + 1e-8) stalled = 1;
      } else if (nextPos <= pos + 1e-8 && s > 0) {
        stalled = 1;
      }

      this.beltPos[base + s] = nextPos;
      s++;
    }

    this.beltStalled[id] = stalled;
    if (this.beltCount[id] > 0) this.wakeBelt(id);
  }

  private tryHandoff(id: number): boolean {
    const kind = this.kind[id];
    if (kind === EntityKind.Splitter) return this.trySplitterHandoff(id);
    if (kind === EntityKind.UndergroundBelt && this.ugRole[id] === UndergroundRole.In) {
      return this.tryTunnelEnter(id);
    }
    const next = this.beltNext[id];
    if (next < 0 || !isTransportKind(this.kind[next])) return false;
    // Mergers pull from their inputs so round-robin/manifold order stays deterministic.
    if (this.kind[next] === EntityKind.Merger) return false;
    const item = this.beltItem[id * BELT_SLOTS];
    if (!this.beltCanAccept(next, 0)) return false;
    this.beltInsert(next, item, 0);
    return true;
  }

  private trySplitterHandoff(id: number): boolean {
    const item = this.beltItem[id * BELT_SLOTS];
    const base = id * SPLITTER_OUTPUTS;
    if (this.splitMode[id] === BalanceMode.Manifold) {
      // Fill the primary forward lane first, then overflow to the sides.
      const order = [1, 0, 2];
      for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
        const dest = this.splitOut[base + order[i]];
        if (dest < 0 || !isTransportKind(this.kind[dest])) continue;
        if (!this.beltCanAccept(dest, 0)) continue;
        this.beltInsert(dest, item, 0);
        return true;
      }
      return false;
    }
    const start = this.splitCursor[id] % SPLITTER_OUTPUTS;
    for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
      const index = (start + i) % SPLITTER_OUTPUTS;
      const dest = this.splitOut[base + index];
      if (dest < 0 || !isTransportKind(this.kind[dest])) continue;
      if (!this.beltCanAccept(dest, 0)) continue;
      this.beltInsert(dest, item, 0);
      this.splitCursor[id] = (index + 1) % SPLITTER_OUTPUTS;
      return true;
    }
    return false;
  }

  private tickMergers() {
    for (let id = 0; id < this.count; id++) {
      if (this.kind[id] !== EntityKind.Merger || !this.alive[id]) continue;
      this.tryMergerPull(id);
    }
  }

  private tryMergerPull(id: number) {
    if (!this.beltCanAccept(id, INSERT_POS) && this.beltCount[id] >= BELT_SLOTS) return;
    const base = id * SPLITTER_OUTPUTS;
    if (this.mergeMode[id] === BalanceMode.Manifold) {
      const order = [1, 0, 2];
      for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
        if (this.pullMergerInput(id, this.mergeIn[base + order[i]])) return;
      }
      return;
    }
    const start = this.mergeCursor[id] % SPLITTER_OUTPUTS;
    for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
      const index = (start + i) % SPLITTER_OUTPUTS;
      if (this.pullMergerInput(id, this.mergeIn[base + index])) {
        this.mergeCursor[id] = (index + 1) % SPLITTER_OUTPUTS;
        return;
      }
    }
  }

  private pullMergerInput(id: number, src: number): boolean {
    if (src < 0 || !isTransportKind(this.kind[src])) return false;
    if (!this.beltCanAccept(id, INSERT_POS)) return false;
    const item = this.beltExtract(src, ItemId.None);
    if (item === ItemId.None) return false;
    this.beltInsert(id, item, INSERT_POS);
    this.wakeBelt(src);
    return true;
  }

  private tryTunnelEnter(id: number): boolean {
    const pair = this.ugPair[id];
    if (pair < 0) return false;
    const span = this.ugSpan[id];
    const cap = this.tunnelCapacity(span);
    if (this.ugTunCount[id] >= cap) return false;
    const item = this.beltItem[id * BELT_SLOTS];
    const slot = this.ugTunCount[id];
    const base = id * MAX_TUNNEL_SLOTS;
    this.ugTunItem[base + slot] = item;
    this.ugTunWait[base + slot] = span * BELT_TICKS_PER_TILE;
    this.ugTunCount[id] = slot + 1;
    this.wakeBelt(id);
    this.wakeBelt(pair);
    return true;
  }

  private tunnelCapacity(span: number): number {
    return Math.max(BELT_SLOTS, (span + 1) * BELT_SLOTS);
  }

  private tickUndergroundTunnels() {
    for (let i = 0; i < this.ugEntryCount; i++) {
      const id = this.ugEntries[i];
      const n = this.ugTunCount[id];
      if (n === 0) continue;
      const base = id * MAX_TUNNEL_SLOTS;
      for (let s = 0; s < n; s++) {
        if (this.ugTunWait[base + s] > 0) this.ugTunWait[base + s]--;
      }
      const pair = this.ugPair[id];
      if (pair < 0) continue;
      while (this.ugTunCount[id] > 0 && this.ugTunWait[base] === 0) {
        const item = this.ugTunItem[base];
        if (!this.beltCanAccept(pair, 0)) {
          this.beltStalled[id] = 1;
          break;
        }
        this.beltInsert(pair, item, 0);
        const left = this.ugTunCount[id] - 1;
        for (let s = 0; s < left; s++) {
          this.ugTunItem[base + s] = this.ugTunItem[base + s + 1];
          this.ugTunWait[base + s] = this.ugTunWait[base + s + 1];
        }
        this.ugTunCount[id] = left;
        this.wakeBelt(pair);
      }
    }
  }

  private tickSmelters() {
    let w = 0;
    for (let i = 0; i < this.awakeSmelterCount; i++) {
      const id = this.awakeSmelters[i];
      if (!this.alive[id] || this.kind[id] !== EntityKind.Smelter) continue;
      this.advanceSmelter(id);
      if (this.smelterNeedsTick(id)) {
        this.awakeSmelters[w++] = id;
        this.smeltAwake[id] = 1;
      } else {
        this.smeltAwake[id] = 0;
      }
    }
    this.awakeSmelterCount = w;
  }

  private advanceSmelter(id: number) {
    if (this.smeltBurn[id] > 0) {
      this.smeltBurn[id]--;
      this.smeltHeat[id] = Math.min(FUELED_HEAT, this.smeltHeat[id] + HEAT_RISE);
    } else if (this.smeltFuelCount[id] > 0 && this.smelterWantsFuel(id)) {
      this.smeltFuelCount[id]--;
      if (this.smeltFuelCount[id] === 0) this.smeltFuel[id] = ItemId.None;
      this.smeltBurn[id] = WOOD_BURN_TICKS;
      this.smeltHeat[id] = Math.min(FUELED_HEAT, this.smeltHeat[id] + HEAT_RISE);
    } else {
      this.smeltHeat[id] = Math.max(AMBIENT_HEAT, this.smeltHeat[id] - HEAT_FALL);
    }

    const recipeIndex = this.matchRecipe(id);
    this.smeltRecipe[id] = recipeIndex;
    if (recipeIndex < 0) {
      this.smeltProgress[id] = 0;
      return;
    }

    const recipe = SMELT_RECIPES[recipeIndex];
    if (this.smeltHeat[id] < recipe.minHeat) return;
    if (this.smeltBurn[id] === 0 && this.smeltFuelCount[id] === 0) return;
    if (!this.smelterCanOutput(id, recipe.output, recipe.outputCount)) return;

    if (recipe.output === ItemId.Bronze) {
      const alloy = this.crafting.craft(['copper', 'tin'], this.smeltHeat[id], 0);
      if (!alloy.success) return;
    }

    this.smeltProgress[id] += 1 / recipe.duration;
    if (this.smeltProgress[id] + 1e-6 < 1) return;

    this.consumeRecipeInputs(id, recipe);
    this.smelterPushOutput(id, recipe.output, recipe.outputCount);
    this.smeltProgress[id] = 0;
  }

  private smelterWantsFuel(id: number): boolean {
    if (this.smeltBurn[id] > 0) return false;
    return this.matchRecipe(id) >= 0 || this.smeltProgress[id] > 0 || this.smeltHeat[id] > AMBIENT_HEAT + 1;
  }

  private smelterNeedsTick(id: number): boolean {
    return (
      this.smeltBurn[id] > 0 ||
      this.smeltProgress[id] > 0 ||
      this.smeltHeat[id] > AMBIENT_HEAT + 0.5 ||
      (this.matchRecipe(id) >= 0 && (this.smeltFuelCount[id] > 0 || this.smeltBurn[id] > 0))
    );
  }

  private matchRecipe(id: number): number {
    for (let r = 0; r < SMELT_RECIPES.length; r++) {
      const recipe = SMELT_RECIPES[r];
      if (recipe.inputB !== ItemId.None) {
        const hasPair =
          (this.slotHas(this.smeltIn[id], this.smeltInCount[id], recipe.inputA, recipe.inputACount) &&
            this.slotHas(this.smeltIn2[id], this.smeltIn2Count[id], recipe.inputB, recipe.inputBCount)) ||
          (this.slotHas(this.smeltIn[id], this.smeltInCount[id], recipe.inputB, recipe.inputBCount) &&
            this.slotHas(this.smeltIn2[id], this.smeltIn2Count[id], recipe.inputA, recipe.inputACount));
        if (hasPair) return r;
      } else if (this.slotHas(this.smeltIn[id], this.smeltInCount[id], recipe.inputA, recipe.inputACount)) {
        return r;
      } else if (this.slotHas(this.smeltIn2[id], this.smeltIn2Count[id], recipe.inputA, recipe.inputACount)) {
        return r;
      }
    }
    return -1;
  }

  private slotHas(item: number, count: number, need: number, needCount: number): boolean {
    return item === need && count >= needCount;
  }

  private consumeRecipeInputs(id: number, recipe: SmeltRecipe) {
    this.consumeFromSmelterInputs(id, recipe.inputA, recipe.inputACount);
    if (recipe.inputB !== ItemId.None) this.consumeFromSmelterInputs(id, recipe.inputB, recipe.inputBCount);
  }

  private consumeFromSmelterInputs(id: number, item: number, count: number) {
    if (this.smeltIn[id] === item && this.smeltInCount[id] >= count) {
      this.smeltInCount[id] -= count;
      if (this.smeltInCount[id] === 0) this.smeltIn[id] = ItemId.None;
      return;
    }
    if (this.smeltIn2[id] === item && this.smeltIn2Count[id] >= count) {
      this.smeltIn2Count[id] -= count;
      if (this.smeltIn2Count[id] === 0) this.smeltIn2[id] = ItemId.None;
    }
  }

  private smelterCanOutput(id: number, item: number, count: number): boolean {
    if (this.smeltOutCount[id] === 0) return count <= SMELTER_STACK;
    return this.smeltOut[id] === item && this.smeltOutCount[id] + count <= SMELTER_STACK;
  }

  private smelterPushOutput(id: number, item: number, count: number) {
    if (this.smeltOutCount[id] === 0) this.smeltOut[id] = item;
    this.smeltOutCount[id] += count;
  }

  private tickAssemblers() {
    let w = 0;
    for (let i = 0; i < this.awakeAssemblerCount; i++) {
      const id = this.awakeAssemblers[i];
      if (!this.alive[id] || this.kind[id] !== EntityKind.Assembler) continue;
      this.advanceAssembler(id);
      if (this.assemblerNeedsTick(id)) {
        this.awakeAssemblers[w++] = id;
        this.asmAwake[id] = 1;
      } else {
        this.asmAwake[id] = 0;
      }
    }
    this.awakeAssemblerCount = w;
  }

  private advanceAssembler(id: number) {
    if (this.asmPowered[id] === 0) {
      this.asmProgress[id] = 0;
      return;
    }

    if (this.asmBurn[id] > 0) {
      this.asmBurn[id]--;
    } else if (this.asmFuelCount[id] > 0 && this.assemblerWantsFuel(id)) {
      this.asmFuelCount[id]--;
      if (this.asmFuelCount[id] === 0) this.asmFuel[id] = ItemId.None;
      this.asmBurn[id] = WOOD_BURN_TICKS;
    }

    const recipeIndex = this.matchAssemblerRecipe(id);
    this.asmRecipe[id] = recipeIndex;
    if (recipeIndex < 0) {
      this.asmProgress[id] = 0;
      return;
    }

    const recipe = ASSEMBLER_RECIPES[recipeIndex];
    if (recipe.minHeat > 0 && this.asmBurn[id] === 0 && this.asmFuelCount[id] === 0) return;
    if (!this.assemblerCanOutput(id, recipe.output, recipe.outputCount)) return;

    this.asmProgress[id] += 1 / recipe.duration;
    if (this.asmProgress[id] + 1e-6 < 1) return;

    if (!this.finishAssemblerCraft(recipe)) {
      this.asmProgress[id] = 1;
      return;
    }

    this.consumeAssemblerInputs(id, recipe);
    this.assemblerPushOutput(id, recipe.output, recipe.outputCount);
    this.asmProgress[id] = 0;
  }

  private finishAssemblerCraft(recipe: AssemblerRecipe): boolean {
    const process = getProcess(recipe.processId);
    if (!process) return false;
    const result = this.crafting.attempt({
      inputs: recipe.inputs.map((input) => ({ id: itemNameFromId(input.item), quantity: input.count })),
      heat: Math.max(recipe.minHeat, process.minHeat),
      station: recipe.station,
      tools: recipe.tools,
      processId: recipe.processId,
    });
    return result.success && (result.output === itemNameFromId(recipe.output) || result.outputs?.[0]?.id === itemNameFromId(recipe.output));
  }

  private assemblerWantsFuel(id: number): boolean {
    if (this.asmBurn[id] > 0) return false;
    const recipeIndex = this.matchAssemblerRecipe(id);
    if (recipeIndex < 0) return this.asmProgress[id] > 0;
    return ASSEMBLER_RECIPES[recipeIndex].minHeat > 0;
  }

  private assemblerNeedsTick(id: number): boolean {
    if (this.asmPowered[id] === 0) return false;
    return (
      this.asmBurn[id] > 0 ||
      this.asmProgress[id] > 0 ||
      (this.matchAssemblerRecipe(id) >= 0 && (this.asmFuelCount[id] > 0 || this.asmBurn[id] > 0 || this.assemblerRecipeNeedsNoHeat(id)))
    );
  }

  private assemblerRecipeNeedsNoHeat(id: number): boolean {
    const recipeIndex = this.matchAssemblerRecipe(id);
    return recipeIndex >= 0 && ASSEMBLER_RECIPES[recipeIndex].minHeat <= 0;
  }

  private matchAssemblerRecipe(id: number): number {
    for (let r = 0; r < ASSEMBLER_RECIPES.length; r++) {
      if (this.assemblerHasInputs(id, ASSEMBLER_RECIPES[r])) return r;
    }
    return -1;
  }

  private assemblerHasInputs(id: number, recipe: AssemblerRecipe): boolean {
    for (let i = 0; i < recipe.inputs.length; i++) {
      const need = recipe.inputs[i];
      if (this.assemblerCountOf(id, need.item) < need.count) return false;
    }
    return true;
  }

  private assemblerCountOf(id: number, item: number): number {
    const base = id * ASSEMBLER_SLOTS;
    let total = 0;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (this.asmItem[base + s] === item) total += this.asmCount[base + s];
    }
    return total;
  }

  private consumeAssemblerInputs(id: number, recipe: AssemblerRecipe) {
    for (let i = 0; i < recipe.inputs.length; i++) {
      this.consumeAssemblerItem(id, recipe.inputs[i].item, recipe.inputs[i].count);
    }
  }

  private consumeAssemblerItem(id: number, item: number, count: number) {
    const base = id * ASSEMBLER_SLOTS;
    let left = count;
    for (let s = 0; s < ASSEMBLER_SLOTS && left > 0; s++) {
      if (this.asmItem[base + s] !== item) continue;
      const take = Math.min(this.asmCount[base + s], left);
      this.asmCount[base + s] -= take;
      left -= take;
      if (this.asmCount[base + s] === 0) this.asmItem[base + s] = ItemId.None;
    }
  }

  private assemblerCanOutput(id: number, item: number, count: number): boolean {
    if (this.asmOutCount[id] === 0) return count <= ASSEMBLER_STACK;
    return this.asmOut[id] === item && this.asmOutCount[id] + count <= ASSEMBLER_STACK;
  }

  private assemblerPushOutput(id: number, item: number, count: number) {
    if (this.asmOutCount[id] === 0) this.asmOut[id] = item;
    this.asmOutCount[id] += count;
  }

  private tickInserters() {
    let w = 0;
    for (let i = 0; i < this.awakeInserterCount; i++) {
      const id = this.awakeInserters[i];
      if (!this.alive[id] || this.kind[id] !== EntityKind.Inserter) continue;
      this.advanceInserter(id);
      if (this.insPhase[id] !== InserterPhase.Idle || this.insHeldCount[id] > 0 || this.inserterHasWork(id)) {
        this.awakeInserters[w++] = id;
        this.insAwake[id] = 1;
      } else {
        this.insAwake[id] = 0;
      }
    }
    this.awakeInserterCount = w;

    // Idle inserters sleep, but a cheap scan wakes any that now have work.
    for (let id = 0; id < this.count; id++) {
      if (this.kind[id] !== EntityKind.Inserter || this.insAwake[id]) continue;
      if (this.inserterHasWork(id)) this.wakeInserter(id);
    }
  }

  private advanceInserter(id: number) {
    const phase = this.insPhase[id];
    if (phase === InserterPhase.Idle) {
      if (this.insHeldCount[id] > 0) {
        this.insPhase[id] = InserterPhase.ToDrop;
        this.insSwing[id] = 0;
        return;
      }
      if (!this.inserterCanPickup(id)) return;
      this.insPhase[id] = InserterPhase.ToPickup;
      this.insSwing[id] = 0;
      return;
    }

    if (phase === InserterPhase.ToPickup) {
      this.insSwing[id]++;
      if (this.insSwing[id] < INSERTER_SWING_TICKS) return;
      if (!this.tryPickup(id)) {
        this.insPhase[id] = InserterPhase.Idle;
        this.insSwing[id] = 0;
        return;
      }
      this.insPhase[id] = InserterPhase.ToDrop;
      this.insSwing[id] = 0;
      return;
    }

    if (phase === InserterPhase.ToDrop) {
      this.insSwing[id]++;
      if (this.insSwing[id] < INSERTER_SWING_TICKS) return;
      if (this.tryDrop(id)) {
        this.insPhase[id] = InserterPhase.Idle;
        this.insSwing[id] = 0;
      } else {
        this.insPhase[id] = InserterPhase.WaitDrop;
      }
      return;
    }

    if (phase === InserterPhase.WaitDrop) {
      if (this.tryDrop(id)) {
        this.insPhase[id] = InserterPhase.Idle;
        this.insSwing[id] = 0;
      }
    }
  }

  private inserterHasWork(id: number): boolean {
    return this.insHeldCount[id] > 0 || this.inserterCanPickup(id);
  }

  private inserterCanPickup(id: number): boolean {
    if (this.insHeldCount[id] >= INSERTER_CAPACITY) return false;
    const src = this.insPickup[id];
    if (src < 0) return false;
    const filter = this.insFilter[id];
    const item = this.peekPickup(src, filter);
    return item !== ItemId.None;
  }

  private tryPickup(id: number): boolean {
    if (!this.inserterCanPickup(id)) return false;
    const src = this.insPickup[id];
    const item = this.extractOne(src, this.insFilter[id]);
    if (item === ItemId.None) return false;
    this.insHeld[id] = item;
    this.insHeldCount[id] = 1;
    this.wakeEntity(src);
    return true;
  }

  private tryDrop(id: number): boolean {
    const dest = this.insDrop[id];
    const item = this.insHeld[id];
    if (dest < 0 || item === ItemId.None || this.insHeldCount[id] === 0) return false;
    if (!this.canAccept(dest, item)) return false;
    if (!this.acceptOne(dest, item)) return false;
    this.insHeld[id] = ItemId.None;
    this.insHeldCount[id] = 0;
    this.wakeEntity(dest);
    return true;
  }

  private peekPickup(id: number, filter: number): number {
    const kind = this.kind[id];
    if (isTransportKind(kind)) return this.beltPeek(id, filter);
    if (kind === EntityKind.Smelter) {
      const item = this.smeltOutCount[id] > 0 ? this.smeltOut[id] : ItemId.None;
      return filter === ItemId.None || filter === item ? item : ItemId.None;
    }
    if (kind === EntityKind.Assembler) {
      const item = this.asmOutCount[id] > 0 ? this.asmOut[id] : ItemId.None;
      return filter === ItemId.None || filter === item ? item : ItemId.None;
    }
    if (kind === EntityKind.Container) return this.containerPeek(id, filter);
    return ItemId.None;
  }

  private extractOne(id: number, filter: number): number {
    const kind = this.kind[id];
    if (isTransportKind(kind)) return this.beltExtract(id, filter);
    if (kind === EntityKind.Smelter) {
      if (filter !== ItemId.None && this.smeltOut[id] !== filter) return ItemId.None;
      const taken = this.smelterExtractOutput(id, 1);
      return taken ? taken.item : ItemId.None;
    }
    if (kind === EntityKind.Assembler) {
      if (filter !== ItemId.None && this.asmOut[id] !== filter) return ItemId.None;
      const taken = this.assemblerExtractOutput(id, 1);
      return taken ? taken.item : ItemId.None;
    }
    if (kind === EntityKind.Container) return this.containerExtract(id, filter);
    return ItemId.None;
  }

  private canAccept(id: number, item: number): boolean {
    const kind = this.kind[id];
    if (isTransportKind(kind)) return this.beltCanAccept(id, INSERT_POS);
    if (kind === EntityKind.Smelter) return this.smelterCanAccept(id, item);
    if (kind === EntityKind.Assembler) return this.assemblerCanAccept(id, item);
    if (kind === EntityKind.Container) return this.containerCanAccept(id, item);
    return false;
  }

  private acceptOne(id: number, item: number): boolean {
    const kind = this.kind[id];
    if (isTransportKind(kind)) return this.beltInsert(id, item, INSERT_POS);
    if (kind === EntityKind.Smelter) return this.smelterAccept(id, item, 1) === 1;
    if (kind === EntityKind.Assembler) return this.assemblerAccept(id, item, 1) === 1;
    if (kind === EntityKind.Container) return this.containerAccept(id, item, 1) === 1;
    return false;
  }

  private beltCanAccept(id: number, pos: number): boolean {
    if (this.beltCount[id] >= BELT_SLOTS) return false;
    const n = this.beltCount[id];
    const base = id * BELT_SLOTS;
    for (let s = 0; s < n; s++) {
      if (Math.abs(this.beltPos[base + s] - pos) < BELT_SPACING - 1e-6) return false;
    }
    return true;
  }

  private beltInsert(id: number, item: number, pos: number): boolean {
    if (item === ItemId.None || !this.beltCanAccept(id, pos)) return false;
    const n = this.beltCount[id];
    const base = id * BELT_SLOTS;
    let slot = n;
    while (slot > 0 && this.beltPos[base + slot - 1] < pos) {
      this.beltItem[base + slot] = this.beltItem[base + slot - 1];
      this.beltPos[base + slot] = this.beltPos[base + slot - 1];
      slot--;
    }
    this.beltItem[base + slot] = item;
    this.beltPos[base + slot] = pos;
    this.beltCount[id] = n + 1;
    this.wakeBelt(id);
    return true;
  }

  private beltFindSlot(id: number, filter: number): number {
    const n = this.beltCount[id];
    if (n === 0) return -1;
    const base = id * BELT_SLOTS;
    let best = -1;
    let bestDist = Infinity;
    for (let s = 0; s < n; s++) {
      const item = this.beltItem[base + s];
      if (filter !== ItemId.None && item !== filter) continue;
      const dist = Math.abs(this.beltPos[base + s] - INSERT_POS);
      if (dist < bestDist) {
        best = s;
        bestDist = dist;
      }
    }
    return best;
  }

  private beltPeek(id: number, filter: number): number {
    const slot = this.beltFindSlot(id, filter);
    return slot < 0 ? ItemId.None : this.beltItem[id * BELT_SLOTS + slot];
  }

  private beltExtract(id: number, filter: number): number {
    const slot = this.beltFindSlot(id, filter);
    if (slot < 0) return ItemId.None;
    const item = this.beltItem[id * BELT_SLOTS + slot];
    this.removeBeltSlot(id, slot);
    return item;
  }

  private removeBeltSlot(id: number, slot: number) {
    const n = this.beltCount[id];
    if (n === 0 || slot < 0 || slot >= n) return;
    const base = id * BELT_SLOTS;
    for (let s = slot; s < n - 1; s++) {
      this.beltItem[base + s] = this.beltItem[base + s + 1];
      this.beltPos[base + s] = this.beltPos[base + s + 1];
    }
    this.beltCount[id] = n - 1;
    if (this.beltCount[id] === 0) this.beltStalled[id] = 0;
  }

  private smelterCanAccept(id: number, item: number): boolean {
    if (isFuel(item)) {
      return this.smeltFuelCount[id] === 0 || (this.smeltFuel[id] === item && this.smeltFuelCount[id] < SMELTER_STACK);
    }
    if (this.smeltInCount[id] === 0 || (this.smeltIn[id] === item && this.smeltInCount[id] < SMELTER_STACK)) return true;
    if (this.smeltIn2Count[id] === 0 || (this.smeltIn2[id] === item && this.smeltIn2Count[id] < SMELTER_STACK)) return true;
    return false;
  }

  private smelterAccept(id: number, item: number, count: number): number {
    if (item === ItemId.None || count <= 0) return 0;
    let left = count;
    if (isFuel(item)) {
      if (this.smeltFuelCount[id] === 0) this.smeltFuel[id] = item;
      if (this.smeltFuel[id] !== item) return 0;
      const space = SMELTER_STACK - this.smeltFuelCount[id];
      const moved = Math.min(space, left);
      this.smeltFuelCount[id] += moved;
      if (moved > 0) this.wakeSmelter(id);
      return moved;
    }

    left -= this.fillSmelterSlot(id, 'in', item, left);
    if (left > 0) left -= this.fillSmelterSlot(id, 'in2', item, left);
    const moved = count - left;
    if (moved > 0) this.wakeSmelter(id);
    return moved;
  }

  private fillSmelterSlot(id: number, slot: 'in' | 'in2', item: number, count: number): number {
    const itemArr = slot === 'in' ? this.smeltIn : this.smeltIn2;
    const countArr = slot === 'in' ? this.smeltInCount : this.smeltIn2Count;
    if (countArr[id] === 0) itemArr[id] = item;
    if (itemArr[id] !== item) return 0;
    const space = SMELTER_STACK - countArr[id];
    const moved = Math.min(space, count);
    countArr[id] += moved;
    return moved;
  }

  private smelterExtractOutput(id: number, count: number): { item: number; count: number } | null {
    if (this.smeltOutCount[id] === 0) return null;
    const moved = Math.min(count, this.smeltOutCount[id]);
    const item = this.smeltOut[id];
    this.smeltOutCount[id] -= moved;
    if (this.smeltOutCount[id] === 0) this.smeltOut[id] = ItemId.None;
    this.wakeSmelter(id);
    return { item, count: moved };
  }

  private assemblerCanAccept(id: number, item: number): boolean {
    if (isFuel(item)) {
      return this.asmFuelCount[id] === 0 || (this.asmFuel[id] === item && this.asmFuelCount[id] < ASSEMBLER_STACK);
    }
    if (!this.assemblerUsesItem(item)) return false;
    const base = id * ASSEMBLER_SLOTS;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (this.asmCount[base + s] === 0) return true;
      if (this.asmItem[base + s] === item && this.asmCount[base + s] < ASSEMBLER_STACK) return true;
    }
    return false;
  }

  private assemblerUsesItem(item: number): boolean {
    for (let r = 0; r < ASSEMBLER_RECIPES.length; r++) {
      const inputs = ASSEMBLER_RECIPES[r].inputs;
      for (let i = 0; i < inputs.length; i++) {
        if (inputs[i].item === item) return true;
      }
    }
    return false;
  }

  private assemblerAccept(id: number, item: number, count: number): number {
    if (item === ItemId.None || count <= 0) return 0;
    if (isFuel(item)) {
      if (this.asmFuelCount[id] === 0) this.asmFuel[id] = item;
      if (this.asmFuel[id] !== item) return 0;
      const space = ASSEMBLER_STACK - this.asmFuelCount[id];
      const moved = Math.min(space, count);
      this.asmFuelCount[id] += moved;
      if (moved > 0) this.wakeAssembler(id);
      return moved;
    }
    if (!this.assemblerUsesItem(item)) return 0;
    const base = id * ASSEMBLER_SLOTS;
    let left = count;
    for (let s = 0; s < ASSEMBLER_SLOTS && left > 0; s++) {
      if (this.asmItem[base + s] === item && this.asmCount[base + s] < ASSEMBLER_STACK) {
        const moved = Math.min(ASSEMBLER_STACK - this.asmCount[base + s], left);
        this.asmCount[base + s] += moved;
        left -= moved;
      }
    }
    for (let s = 0; s < ASSEMBLER_SLOTS && left > 0; s++) {
      if (this.asmCount[base + s] === 0) {
        const moved = Math.min(ASSEMBLER_STACK, left);
        this.asmItem[base + s] = item;
        this.asmCount[base + s] = moved;
        left -= moved;
      }
    }
    const moved = count - left;
    if (moved > 0) this.wakeAssembler(id);
    return moved;
  }

  private assemblerExtractOutput(id: number, count: number): { item: number; count: number } | null {
    if (this.asmOutCount[id] === 0) return null;
    const moved = Math.min(count, this.asmOutCount[id]);
    const item = this.asmOut[id];
    this.asmOutCount[id] -= moved;
    if (this.asmOutCount[id] === 0) this.asmOut[id] = ItemId.None;
    this.wakeAssembler(id);
    return { item, count: moved };
  }

  private containerCanAccept(id: number, item: number): boolean {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.chestCount[base + s] === 0) return true;
      if (this.chestItem[base + s] === item && this.chestCount[base + s] < CONTAINER_STACK) return true;
    }
    return false;
  }

  private containerAccept(id: number, item: number, count: number): number {
    if (item === ItemId.None || count <= 0) return 0;
    const base = id * CONTAINER_SLOTS;
    let left = count;
    for (let s = 0; s < CONTAINER_SLOTS && left > 0; s++) {
      if (this.chestItem[base + s] === item && this.chestCount[base + s] < CONTAINER_STACK) {
        const moved = Math.min(CONTAINER_STACK - this.chestCount[base + s], left);
        this.chestCount[base + s] += moved;
        left -= moved;
      }
    }
    for (let s = 0; s < CONTAINER_SLOTS && left > 0; s++) {
      if (this.chestCount[base + s] === 0) {
        const moved = Math.min(CONTAINER_STACK, left);
        this.chestItem[base + s] = item;
        this.chestCount[base + s] = moved;
        left -= moved;
      }
    }
    return count - left;
  }

  private containerPeek(id: number, filter: number): number {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.chestCount[base + s] === 0) continue;
      const item = this.chestItem[base + s];
      if (filter === ItemId.None || filter === item) return item;
    }
    return ItemId.None;
  }

  private containerExtract(id: number, filter: number): number {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.chestCount[base + s] === 0) continue;
      const item = this.chestItem[base + s];
      if (filter !== ItemId.None && filter !== item) continue;
      this.chestCount[base + s]--;
      if (this.chestCount[base + s] === 0) this.chestItem[base + s] = ItemId.None;
      return item;
    }
    return ItemId.None;
  }

  private rebuildTopology() {
    this.pairUndergrounds();
    for (let id = 0; id < this.count; id++) {
      if (!this.alive[id]) continue;
      const facing = this.dir[id];
      const layer = this.layer[id];
      const nx = this.posX[id] + DX[facing];
      const ny = this.posY[id] + DY[facing];
      const ahead = this.grid.get(packCoord(nx, ny, layer)) ?? -1;
      if (this.kind[id] === EntityKind.Belt || this.kind[id] === EntityKind.Merger) {
        this.beltNext[id] = ahead >= 0 && isTransportKind(this.kind[ahead]) ? ahead : -1;
        if (this.kind[id] === EntityKind.Merger) this.bindMergerInputs(id);
      } else if (this.kind[id] === EntityKind.Splitter) {
        this.bindSplitterOutputs(id);
      } else if (this.kind[id] === EntityKind.UndergroundBelt) {
        if (this.ugRole[id] === UndergroundRole.Out) {
          this.beltNext[id] = ahead >= 0 && isTransportKind(this.kind[ahead]) ? ahead : -1;
        } else {
          this.beltNext[id] = this.ugPair[id];
        }
      } else if (this.kind[id] === EntityKind.Inserter) {
        const back = opposite(facing);
        const px = this.posX[id] + DX[back];
        const py = this.posY[id] + DY[back];
        this.insDrop[id] = ahead;
        this.insPickup[id] = this.grid.get(packCoord(px, py, layer)) ?? -1;
      }
    }
    this.rebuildBeltOrder();
    this.rebuildUndergroundEntries();
    this.topologyDirty = false;
  }

  private rebuildUndergroundEntries() {
    let n = 0;
    if (this.ugEntries.length < this.count) {
      this.ugEntries = new Int32Array(new ArrayBuffer(Math.max(this.count, this.capacity) * 4));
    }
    for (let id = 0; id < this.count; id++) {
      if (this.kind[id] === EntityKind.UndergroundBelt && this.ugRole[id] === UndergroundRole.In) {
        this.ugEntries[n++] = id;
      }
    }
    this.ugEntryCount = n;
  }

  private bindSplitterOutputs(id: number) {
    const facing = this.dir[id];
    const dirs = [leftOf(facing), facing, rightOf(facing)];
    const base = id * SPLITTER_OUTPUTS;
    for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
      const d = dirs[i];
      const tx = this.posX[id] + DX[d];
      const ty = this.posY[id] + DY[d];
      const neighbor = this.grid.get(packCoord(tx, ty, this.layer[id])) ?? -1;
      this.splitOut[base + i] = neighbor >= 0 && isTransportKind(this.kind[neighbor]) ? neighbor : -1;
    }
    this.beltNext[id] = this.splitOut[base + 1];
  }

  private bindMergerInputs(id: number) {
    const facing = this.dir[id];
    const dirs = [leftOf(facing), opposite(facing), rightOf(facing)];
    const base = id * SPLITTER_OUTPUTS;
    for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
      const d = dirs[i];
      const tx = this.posX[id] + DX[d];
      const ty = this.posY[id] + DY[d];
      const neighbor = this.grid.get(packCoord(tx, ty, this.layer[id])) ?? -1;
      this.mergeIn[base + i] = neighbor >= 0 && isTransportKind(this.kind[neighbor]) ? neighbor : -1;
    }
  }

  private pairUndergrounds() {
    this.grid.forEach((id, key) => {
      if (id < 0) this.grid.delete(key);
    });
    for (let id = 0; id < this.count; id++) {
      if (this.kind[id] !== EntityKind.UndergroundBelt) continue;
      this.ugPair[id] = -1;
      this.ugSpan[id] = 0;
    }
    for (let id = 0; id < this.count; id++) {
      if (this.kind[id] !== EntityKind.UndergroundBelt || this.ugRole[id] !== UndergroundRole.In) continue;
      const facing = this.dir[id];
      const layer = this.layer[id];
      for (let dist = 1; dist <= this.undergroundMaxSpan + 1; dist++) {
        const tx = this.posX[id] + DX[facing] * dist;
        const ty = this.posY[id] + DY[facing] * dist;
        const other = this.grid.get(packCoord(tx, ty, layer)) ?? -1;
        if (other < 0) continue;
        if (this.kind[other] !== EntityKind.UndergroundBelt) continue;
        if (this.ugRole[other] !== UndergroundRole.Out) continue;
        if (this.dir[other] !== facing) continue;
        if (this.layer[other] !== layer) continue;
        if (this.ugPair[other] >= 0) continue;
        this.ugPair[id] = other;
        this.ugPair[other] = id;
        this.ugSpan[id] = dist - 1;
        this.ugSpan[other] = dist - 1;
        for (let step = 1; step < dist; step++) {
          const mx = this.posX[id] + DX[facing] * step;
          const my = this.posY[id] + DY[facing] * step;
          const tunnelKey = packCoord(mx, my, Layer.Underground);
          if (!this.grid.has(tunnelKey)) this.grid.set(tunnelKey, -2);
        }
        break;
      }
    }
  }

  /** Downstream belts first so handoff sees space opened this tick. */
  private rebuildBeltOrder() {
    const n = this.count;
    const indeg = this._scratchIndeg(n);
    indeg.fill(0, 0, n);
    let beltTotal = 0;
    for (let id = 0; id < n; id++) {
      if (!isTransportKind(this.kind[id])) continue;
      beltTotal++;
      this.forEachTransportOut(id, (next) => {
        indeg[next]++;
      });
    }

    const queue = this._scratchQueue(n);
    let qh = 0;
    let qt = 0;
    // Start from sinks: belts that nothing feeds, then walk forward and reverse.
    // Kahn from sources (indegree 0) yields upstream-first; reverse for downstream-first.
    for (let id = 0; id < n; id++) {
      if (isTransportKind(this.kind[id]) && indeg[id] === 0) queue[qt++] = id;
    }

    const upstreamFirst = this._scratchOrder(n);
    let ordered = 0;
    while (qh < qt) {
      const id = queue[qh++];
      upstreamFirst[ordered++] = id;
      this.forEachTransportOut(id, (next) => {
        indeg[next]--;
        if (indeg[next] === 0) queue[qt++] = next;
      });
    }

    // Cycles (belt loops): append remaining belts so they still tick.
    if (ordered < beltTotal) {
      for (let id = 0; id < n; id++) {
        if (!isTransportKind(this.kind[id])) continue;
        let seen = false;
        for (let i = 0; i < ordered; i++) {
          if (upstreamFirst[i] === id) {
            seen = true;
            break;
          }
        }
        if (!seen) upstreamFirst[ordered++] = id;
      }
    }

    if (this.beltOrder.length < ordered) {
      this.beltOrder = new Int32Array(new ArrayBuffer(Math.max(ordered, this.capacity) * 4));
    }
    for (let i = 0; i < ordered; i++) this.beltOrder[i] = upstreamFirst[ordered - 1 - i];
    this.beltOrderCount = ordered;
  }

  private forEachTransportOut(id: number, visit: (next: number) => void) {
    const kind = this.kind[id];
    if (kind === EntityKind.Splitter) {
      const base = id * SPLITTER_OUTPUTS;
      for (let i = 0; i < SPLITTER_OUTPUTS; i++) {
        const next = this.splitOut[base + i];
        if (next >= 0) visit(next);
      }
      return;
    }
    const next = this.beltNext[id];
    if (next >= 0) visit(next);
  }

  private scratchIndeg: I32 = new Int32Array(0);
  private scratchQueue: I32 = new Int32Array(0);
  private scratchOrder: I32 = new Int32Array(0);

  private _scratchIndeg(n: number) {
    if (this.scratchIndeg.length < n) this.scratchIndeg = new Int32Array(new ArrayBuffer(n * 4));
    return this.scratchIndeg;
  }
  private _scratchQueue(n: number) {
    if (this.scratchQueue.length < n) this.scratchQueue = new Int32Array(new ArrayBuffer(n * 4));
    return this.scratchQueue;
  }
  private _scratchOrder(n: number) {
    if (this.scratchOrder.length < n) this.scratchOrder = new Int32Array(new ArrayBuffer(n * 4));
    return this.scratchOrder;
  }

  private compactAwakeBelts() {
    let w = 0;
    for (let id = 0; id < this.count; id++) {
      if (!isTransportKind(this.kind[id])) continue;
      const tunnelBusy = this.kind[id] === EntityKind.UndergroundBelt && this.ugRole[id] === UndergroundRole.In && this.ugTunCount[id] > 0;
      if (this.beltCount[id] > 0 || tunnelBusy) {
        this.awakeBelts[w++] = id;
        this.beltAwake[id] = 1;
      } else {
        this.beltAwake[id] = 0;
      }
    }
    this.awakeBeltCount = w;
  }

  private wakeBelt(id: number) {
    if (this.beltAwake[id]) return;
    this.beltAwake[id] = 1;
    this.awakeBelts[this.awakeBeltCount++] = id;
  }

  private wakeSmelter(id: number) {
    if (this.smeltAwake[id]) return;
    this.smeltAwake[id] = 1;
    this.awakeSmelters[this.awakeSmelterCount++] = id;
  }

  private wakeInserter(id: number) {
    if (this.insAwake[id]) return;
    this.insAwake[id] = 1;
    this.awakeInserters[this.awakeInserterCount++] = id;
  }

  private wakeAssembler(id: number) {
    if (this.asmAwake[id]) return;
    this.asmAwake[id] = 1;
    this.awakeAssemblers[this.awakeAssemblerCount++] = id;
  }

  private wakeEntity(id: number) {
    if (id < 0) return;
    const kind = this.kind[id];
    if (isTransportKind(kind)) this.wakeBelt(id);
    else if (kind === EntityKind.Smelter) this.wakeSmelter(id);
    else if (kind === EntityKind.Inserter) this.wakeInserter(id);
    else if (kind === EntityKind.Assembler) this.wakeAssembler(id);
  }

  private alloc(kind: EntityKind, x: number, y: number, dir: Dir, layer: Layer = Layer.Ground): number {
    const key = packCoord(x, y, layer);
    if (this.grid.has(key)) {
      throw new Error(`Cell ${x},${y} is occupied`);
    }
    this.ensureCapacity(this.count + 1);
    const id = this.count++;
    this.kind[id] = kind;
    this.posX[id] = x;
    this.posY[id] = y;
    this.dir[id] = dir;
    this.layer[id] = layer;
    this.alive[id] = 1;
    this.grid.set(key, id);
    return id;
  }

  private nextFreeX(): number {
    let x = this.nextPlaceX;
    while (this.grid.has(packCoord(x, 0))) x++;
    this.nextPlaceX = x + 1;
    return x;
  }

  private assertKind(id: number, kind: EntityKind) {
    if (id < 0 || id >= this.count || this.kind[id] !== kind) {
      throw new Error(`Entity ${id} is not kind ${kind}`);
    }
  }

  private ensureCapacity(needed: number) {
    if (needed <= this.capacity) return;
    let cap = Math.max(INITIAL_CAPACITY, this.capacity);
    while (cap < needed) cap *= 2;

    this.kind = growU8(this.kind, cap);
    this.posX = growI16(this.posX, cap);
    this.posY = growI16(this.posY, cap);
    this.dir = growU8(this.dir, cap);
    this.layer = growU8(this.layer, cap);
    this.alive = growU8(this.alive, cap);

    this.beltCount = growU8(this.beltCount, cap);
    this.beltItem = growU16(this.beltItem, cap * BELT_SLOTS);
    this.beltPos = growF32(this.beltPos, cap * BELT_SLOTS);
    this.beltNext = growI32(this.beltNext, cap, -1);
    this.beltStalled = growU8(this.beltStalled, cap);
    this.beltAwake = growU8(this.beltAwake, cap);
    this.awakeBelts = growI32(this.awakeBelts, cap);
    this.beltOrder = growI32(this.beltOrder, cap);

    this.smeltIn = growU16(this.smeltIn, cap);
    this.smeltInCount = growU16(this.smeltInCount, cap);
    this.smeltIn2 = growU16(this.smeltIn2, cap);
    this.smeltIn2Count = growU16(this.smeltIn2Count, cap);
    this.smeltFuel = growU16(this.smeltFuel, cap);
    this.smeltFuelCount = growU16(this.smeltFuelCount, cap);
    this.smeltOut = growU16(this.smeltOut, cap);
    this.smeltOutCount = growU16(this.smeltOutCount, cap);
    this.smeltProgress = growF32(this.smeltProgress, cap);
    this.smeltHeat = growF32(this.smeltHeat, cap);
    this.smeltBurn = growU16(this.smeltBurn, cap);
    this.smeltRecipe = growI8(this.smeltRecipe, cap, -1);
    this.smeltAwake = growU8(this.smeltAwake, cap);
    this.awakeSmelters = growI32(this.awakeSmelters, cap);

    this.insPhase = growU8(this.insPhase, cap);
    this.insSwing = growU8(this.insSwing, cap);
    this.insHeld = growU16(this.insHeld, cap);
    this.insHeldCount = growU8(this.insHeldCount, cap);
    this.insFilter = growU16(this.insFilter, cap);
    this.insPickup = growI32(this.insPickup, cap, -1);
    this.insDrop = growI32(this.insDrop, cap, -1);
    this.insAwake = growU8(this.insAwake, cap);
    this.awakeInserters = growI32(this.awakeInserters, cap);

    this.chestItem = growU16(this.chestItem, cap * CONTAINER_SLOTS);
    this.chestCount = growU16(this.chestCount, cap * CONTAINER_SLOTS);

    this.splitOut = growI32(this.splitOut, cap * SPLITTER_OUTPUTS, -1);
    this.splitCursor = growU8(this.splitCursor, cap);
    this.splitMode = growU8(this.splitMode, cap);
    this.mergeIn = growI32(this.mergeIn, cap * SPLITTER_OUTPUTS, -1);
    this.mergeCursor = growU8(this.mergeCursor, cap);
    this.mergeMode = growU8(this.mergeMode, cap);

    this.ugRole = growU8(this.ugRole, cap);
    this.ugPair = growI32(this.ugPair, cap, -1);
    this.ugSpan = growU8(this.ugSpan, cap);
    this.ugTunCount = growU8(this.ugTunCount, cap);
    this.ugTunItem = growU16(this.ugTunItem, cap * MAX_TUNNEL_SLOTS);
    this.ugTunWait = growU16(this.ugTunWait, cap * MAX_TUNNEL_SLOTS);
    this.ugEntries = growI32(this.ugEntries, cap);

    this.asmItem = growU16(this.asmItem, cap * ASSEMBLER_SLOTS);
    this.asmCount = growU16(this.asmCount, cap * ASSEMBLER_SLOTS);
    this.asmFuel = growU16(this.asmFuel, cap);
    this.asmFuelCount = growU16(this.asmFuelCount, cap);
    this.asmOut = growU16(this.asmOut, cap);
    this.asmOutCount = growU16(this.asmOutCount, cap);
    this.asmProgress = growF32(this.asmProgress, cap);
    this.asmRecipe = growI8(this.asmRecipe, cap, -1);
    this.asmBurn = growU16(this.asmBurn, cap);
    this.asmPowered = growU8(this.asmPowered, cap);
    this.asmAwake = growU8(this.asmAwake, cap);
    this.awakeAssemblers = growI32(this.awakeAssemblers, cap);

    this.capacity = cap;
  }
}

function nowMs(): number {
  return typeof performance !== 'undefined' ? performance.now() : Date.now();
}

function growU8(src: U8, cap: number): U8 {
  const next = new Uint8Array(new ArrayBuffer(cap));
  next.set(src);
  return next;
}
function growU16(src: U16, cap: number): U16 {
  const next = new Uint16Array(new ArrayBuffer(cap * 2));
  next.set(src);
  return next;
}
function growI8(src: I8, cap: number, fill = 0): I8 {
  const next = new Int8Array(new ArrayBuffer(cap));
  if (fill !== 0) next.fill(fill);
  next.set(src);
  return next;
}
function growI16(src: I16, cap: number): I16 {
  const next = new Int16Array(new ArrayBuffer(cap * 2));
  next.set(src);
  return next;
}
function growI32(src: I32, cap: number, fill = 0): I32 {
  const next = new Int32Array(new ArrayBuffer(cap * 4));
  if (fill !== 0) next.fill(fill);
  next.set(src);
  return next;
}
function growF32(src: F32, cap: number): F32 {
  const next = new Float32Array(new ArrayBuffer(cap * 4));
  next.set(src);
  return next;
}
