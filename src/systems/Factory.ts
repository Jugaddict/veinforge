import { createFactoryProjection, type FactoryProjection } from './FactoryProjection';
import { TILE_SIZE } from './worldData';
import { FactoryWorld } from './ecs/FactoryWorld';
import { cullViewportSystem, type ViewportBounds } from './ecs/cullingSystem';
import { simulateFactoryTick } from './ecs/simulateSystem';
import { topologySystem } from './ecs/topologySystem';
import type { FactoryRenderState } from './ecs/factoryRenderState';
import {
  ASSEMBLER_RECIPES,
  ASSEMBLER_SLOTS,
  BELT_SLOTS,
  CONTAINER_SLOTS,
  Dir,
  EntityKind,
  FIXED_DT_MS,
  InserterPhase,
  ItemId,
  Layer,
  MAX_CATCHUP_TICKS,
  SPLITTER_OUTPUTS,
  UNDERGROUND_MAX_SPAN_DEFAULT,
  UndergroundRole,
  BalanceMode,
  DX,
  DY,
  clampSpan,
  isTransportKind,
  itemIdFromName,
  itemNameFromId,
  nowMs,
  packCoord,
} from './ecs/factoryConstants';

export {
  TICK_HZ,
  FIXED_DT_MS,
  MAX_CATCHUP_TICKS,
  Dir,
  EntityKind,
  InserterPhase,
  UndergroundRole,
  Layer,
  BalanceMode,
  ItemId,
  BELT_SLOTS,
  CONTAINER_SLOTS,
  ASSEMBLER_SLOTS,
  UNDERGROUND_MAX_SPAN_DEFAULT,
  UNDERGROUND_MAX_SPAN_CAP,
  itemIdFromName,
  itemNameFromId,
} from './ecs/factoryConstants';
export type { FactoryRenderState } from './ecs/factoryRenderState';
export type { ViewportBounds } from './ecs/cullingSystem';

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

export interface TickStats {
  ticksSimulated: number;
  simMs: number;
  entityCount: number;
  awakeBelts: number;
  awakeSmelters: number;
  awakeInserters: number;
  awakeAssemblers: number;
  visibleCount: number;
}

const DEFAULT_CULL_PROJECTION = createFactoryProjection('topdown', TILE_SIZE);

/**
 * Public factory facade. Simulation lives in a lightweight SoA ECS world;
 * this class preserves placement helpers, logistics layers, and GameScene APIs.
 */
export class FactorySimulator {
  readonly world = new FactoryWorld();
  private accumulatorMs = 0;
  private lastVisibleCount = 0;
  private cullBounds: ViewportBounds = { left: 0, top: 0, right: 0, bottom: 0 };
  private lastStats: TickStats = {
    ticksSimulated: 0,
    simMs: 0,
    entityCount: 0,
    awakeBelts: 0,
    awakeSmelters: 0,
    awakeInserters: 0,
    awakeAssemblers: 0,
    visibleCount: 0,
  };

  private renderState: FactoryRenderState;

  constructor(options: FactoryOptions = {}) {
    this.world.undergroundMaxSpan = clampSpan(options.undergroundMaxSpan ?? UNDERGROUND_MAX_SPAN_DEFAULT);
    const c = this.world.c;
    this.renderState = {
      count: 0,
      liveCount: 0,
      kind: c.kind,
      posX: c.posX,
      posY: c.posY,
      dir: c.dir,
      layer: c.layer,
      alive: c.alive,
      visible: c.visible,
      beltCount: c.beltCount,
      beltItem: c.beltItem,
      beltPos: c.beltPos,
      beltStalled: c.beltStalled,
      smeltIn: c.smeltIn,
      smeltInCount: c.smeltInCount,
      smeltOut: c.smeltOut,
      smeltOutCount: c.smeltOutCount,
      smeltProgress: c.smeltProgress,
      smeltHeat: c.smeltHeat,
      smeltBurn: c.smeltBurn,
      smeltStalled: c.smeltStalled,
      insPhase: c.insPhase,
      insSwing: c.insSwing,
      insHeld: c.insHeld,
      insHeldCount: c.insHeldCount,
      insStalled: c.insStalled,
      chestItem: c.chestItem,
      chestCount: c.chestCount,
      splitCursor: c.splitCursor,
      ugRole: c.ugRole,
      ugPair: c.ugPair,
      asmItem: c.asmItem,
      asmCount: c.asmCount,
      asmOut: c.asmOut,
      asmOutCount: c.asmOutCount,
      asmProgress: c.asmProgress,
      asmBurn: c.asmBurn,
      asmPowered: c.asmPowered,
      asmStalled: c.asmStalled,
    };
  }

  /** Scene-compatible helper used by GameScene. Places a machine on the next free cell. */
  addMachine(type: string) {
    const t = type.toLowerCase();
    const x = this.world.nextFreeX();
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
    const stats = this.lastStats;
    stats.ticksSimulated = ticks;
    stats.simMs = nowMs() - start;
    stats.entityCount = this.world.liveCount;
    stats.awakeBelts = this.world.c.awakeBeltCount;
    stats.awakeSmelters = this.world.c.awakeSmelterCount;
    stats.awakeInserters = this.world.c.awakeInserterCount;
    stats.awakeAssemblers = this.world.c.awakeAssemblerCount;
    stats.visibleCount = this.lastVisibleCount;
  }

  /** Advance exactly one logistics tick. Tests and headless sims can call this directly. */
  step() {
    this.simulateFixed();
  }

  getEntityCount() {
    return this.world.liveCount;
  }

  getSlotCount() {
    return this.world.slotCount;
  }

  getTickStats(): TickStats {
    return this.lastStats;
  }

  getUndergroundMaxSpan(): number {
    return this.world.undergroundMaxSpan;
  }

  setUndergroundMaxSpan(span: number) {
    this.world.setUndergroundMaxSpan(span);
  }

  placeBelt(x: number, y: number, dir: Dir, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.Belt, x, y, dir, layer);
    this.world.c.beltNext[id] = -1;
    return id;
  }

  placeSmelter(x: number, y: number, dir: Dir = Dir.East, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.Smelter, x, y, dir, layer);
    this.world.c.smeltHeat[id] = 20;
    this.world.c.smeltRecipe[id] = -1;
    return id;
  }

  placeInserter(x: number, y: number, dir: Dir, filter?: string | null, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.Inserter, x, y, dir, layer);
    this.world.c.insFilter[id] = filter ? itemIdFromName(filter) : ItemId.None;
    this.world.c.insPickup[id] = -1;
    this.world.c.insDrop[id] = -1;
    this.world.wakeInserter(id);
    return id;
  }

  placeContainer(x: number, y: number, layer: Layer = Layer.Ground): number {
    return this.world.alloc(EntityKind.Container, x, y, Dir.East, layer);
  }

  placeSplitter(x: number, y: number, dir: Dir, mode: BalanceMode = BalanceMode.RoundRobin, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.Splitter, x, y, dir, layer);
    this.world.c.beltNext[id] = -1;
    this.world.c.splitCursor[id] = 0;
    this.world.c.splitMode[id] = mode;
    const base = id * SPLITTER_OUTPUTS;
    this.world.c.splitOut[base] = -1;
    this.world.c.splitOut[base + 1] = -1;
    this.world.c.splitOut[base + 2] = -1;
    return id;
  }

  placeMerger(x: number, y: number, dir: Dir, mode: BalanceMode = BalanceMode.RoundRobin, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.Merger, x, y, dir, layer);
    this.world.c.beltNext[id] = -1;
    this.world.c.mergeCursor[id] = 0;
    this.world.c.mergeMode[id] = mode;
    const base = id * SPLITTER_OUTPUTS;
    this.world.c.mergeIn[base] = -1;
    this.world.c.mergeIn[base + 1] = -1;
    this.world.c.mergeIn[base + 2] = -1;
    return id;
  }

  placeUndergroundBelt(x: number, y: number, dir: Dir, role: UndergroundRole, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.UndergroundBelt, x, y, dir, layer);
    this.world.c.beltNext[id] = -1;
    this.world.c.ugRole[id] = role;
    this.world.c.ugPair[id] = -1;
    this.world.c.ugSpan[id] = 0;
    this.world.c.ugTunCount[id] = 0;
    return id;
  }

  placeUndergroundPair(x: number, y: number, dir: Dir, span: number): { entry: number; exit: number } {
    const clamped = clampSpan(span);
    if (clamped > this.world.undergroundMaxSpan) {
      throw new Error(`Underground span ${span} exceeds max ${this.world.undergroundMaxSpan}`);
    }
    const exitX = x + DX[dir] * (clamped + 1);
    const exitY = y + DY[dir] * (clamped + 1);
    const entry = this.placeUndergroundBelt(x, y, dir, UndergroundRole.In);
    const exit = this.placeUndergroundBelt(exitX, exitY, dir, UndergroundRole.Out);
    return { entry, exit };
  }

  placeAssembler(x: number, y: number, dir: Dir = Dir.East, layer: Layer = Layer.Ground): number {
    const id = this.world.alloc(EntityKind.Assembler, x, y, dir, layer);
    this.world.c.asmRecipe[id] = -1;
    this.world.c.asmPowered[id] = 1;
    return id;
  }

  removeEntity(id: number): boolean {
    return this.world.remove(id);
  }

  setInserterFilter(id: number, filter: string | null) {
    this.assertKind(id, EntityKind.Inserter);
    this.world.c.insFilter[id] = filter ? itemIdFromName(filter) : ItemId.None;
    this.world.wakeInserter(id);
  }

  setAssemblerPowered(id: number, powered: boolean) {
    this.assertKind(id, EntityKind.Assembler);
    this.world.c.asmPowered[id] = powered ? 1 : 0;
    if (powered) this.world.wakeAssembler(id);
  }

  insertIntoBelt(id: number, item: string, pos = 0): boolean {
    if (!this.world.isAlive(id) || !isTransportKind(this.world.c.kind[id])) {
      throw new Error(`Entity ${id} is not kind ${EntityKind.Belt}`);
    }
    return this.world.beltInsert(id, itemIdFromName(item), pos);
  }

  insertIntoSmelter(id: number, item: string, count = 1): number {
    this.assertKind(id, EntityKind.Smelter);
    return this.world.smelterAccept(id, itemIdFromName(item), count);
  }

  insertIntoContainer(id: number, item: string, count = 1): number {
    this.assertKind(id, EntityKind.Container);
    return this.world.containerAccept(id, itemIdFromName(item), count);
  }

  insertIntoAssembler(id: number, item: string, count = 1): number {
    this.assertKind(id, EntityKind.Assembler);
    return this.world.assemblerAccept(id, itemIdFromName(item), count);
  }

  takeSmelterOutput(id: number, count = 1): { item: string; count: number } | null {
    this.assertKind(id, EntityKind.Smelter);
    const item = this.world.smelterExtractOutput(id, count);
    return item !== ItemId.None ? { item: itemNameFromId(item), count: this.world.extractCount } : null;
  }

  takeAssemblerOutput(id: number, count = 1): { item: string; count: number } | null {
    this.assertKind(id, EntityKind.Assembler);
    const item = this.world.assemblerExtractOutput(id, count);
    return item !== ItemId.None ? { item: itemNameFromId(item), count: this.world.extractCount } : null;
  }

  /** Live SoA buffers for allocation-free rendering. Array identities change only when capacity grows. */
  getRenderState(): FactoryRenderState {
    const state = this.renderState;
    const c = this.world.c;
    state.count = this.world.slotCount;
    state.liveCount = this.world.liveCount;
    state.kind = c.kind;
    state.posX = c.posX;
    state.posY = c.posY;
    state.dir = c.dir;
    state.layer = c.layer;
    state.alive = c.alive;
    state.visible = c.visible;
    state.beltCount = c.beltCount;
    state.beltItem = c.beltItem;
    state.beltPos = c.beltPos;
    state.beltStalled = c.beltStalled;
    state.smeltIn = c.smeltIn;
    state.smeltInCount = c.smeltInCount;
    state.smeltOut = c.smeltOut;
    state.smeltOutCount = c.smeltOutCount;
    state.smeltProgress = c.smeltProgress;
    state.smeltHeat = c.smeltHeat;
    state.smeltBurn = c.smeltBurn;
    state.smeltStalled = c.smeltStalled;
    state.insPhase = c.insPhase;
    state.insSwing = c.insSwing;
    state.insHeld = c.insHeld;
    state.insHeldCount = c.insHeldCount;
    state.insStalled = c.insStalled;
    state.chestItem = c.chestItem;
    state.chestCount = c.chestCount;
    state.splitCursor = c.splitCursor;
    state.ugRole = c.ugRole;
    state.ugPair = c.ugPair;
    state.asmItem = c.asmItem;
    state.asmCount = c.asmCount;
    state.asmOut = c.asmOut;
    state.asmOutCount = c.asmOutCount;
    state.asmProgress = c.asmProgress;
    state.asmBurn = c.asmBurn;
    state.asmPowered = c.asmPowered;
    state.asmStalled = c.asmStalled;
    return state;
  }

  /** Viewport culling system. Writes visibility flags from camera bounds. */
  cullViewport(
    left: number,
    top: number,
    right: number,
    bottom: number,
    projection: FactoryProjection = DEFAULT_CULL_PROJECTION,
  ): number {
    const bounds = this.cullBounds;
    bounds.left = left;
    bounds.top = top;
    bounds.right = right;
    bounds.bottom = bottom;
    this.lastVisibleCount = cullViewportSystem(this.world, bounds, projection);
    this.lastStats.visibleCount = this.lastVisibleCount;
    return this.lastVisibleCount;
  }

  getVisibleCount() {
    return this.lastVisibleCount;
  }

  getKind(id: number): EntityKind {
    if (!this.world.isAlive(id)) return EntityKind.None;
    return this.world.c.kind[id] as EntityKind;
  }

  getEntity(id: number): EntityPose {
    if (!this.world.isAlive(id)) {
      throw new Error(`Entity ${id} is not alive`);
    }
    return {
      id,
      kind: this.world.c.kind[id] as EntityKind,
      x: this.world.c.posX[id],
      y: this.world.c.posY[id],
      dir: this.world.c.dir[id] as Dir,
    };
  }

  getBelt(id: number): BeltView {
    this.ensureTopology();
    if (!this.world.isAlive(id) || !isTransportKind(this.world.c.kind[id])) {
      throw new Error(`Entity ${id} is not kind ${EntityKind.Belt}`);
    }
    return {
      id,
      x: this.world.c.posX[id],
      y: this.world.c.posY[id],
      dir: this.world.c.dir[id] as Dir,
      nextId: this.world.c.beltNext[id],
      items: this.readTransportItems(id),
      stalled: this.world.c.beltStalled[id] === 1,
    };
  }

  getSmelter(id: number): SmelterView {
    this.assertKind(id, EntityKind.Smelter);
    const c = this.world.c;
    return {
      id,
      x: c.posX[id],
      y: c.posY[id],
      input: c.smeltIn[id] ? itemNameFromId(c.smeltIn[id]) : null,
      inputCount: c.smeltInCount[id],
      input2: c.smeltIn2[id] ? itemNameFromId(c.smeltIn2[id]) : null,
      input2Count: c.smeltIn2Count[id],
      fuel: c.smeltFuel[id] ? itemNameFromId(c.smeltFuel[id]) : null,
      fuelCount: c.smeltFuelCount[id],
      output: c.smeltOut[id] ? itemNameFromId(c.smeltOut[id]) : null,
      outputCount: c.smeltOutCount[id],
      progress: c.smeltProgress[id],
      heat: c.smeltHeat[id],
      burning: c.smeltBurn[id] > 0,
    };
  }

  getInserter(id: number): InserterView {
    this.ensureTopology();
    this.assertKind(id, EntityKind.Inserter);
    const c = this.world.c;
    return {
      id,
      x: c.posX[id],
      y: c.posY[id],
      dir: c.dir[id] as Dir,
      phase: c.insPhase[id] as InserterPhase,
      swing: c.insSwing[id],
      held: c.insHeld[id] ? itemNameFromId(c.insHeld[id]) : null,
      heldCount: c.insHeldCount[id],
      filter: c.insFilter[id] ? itemNameFromId(c.insFilter[id]) : null,
      pickupId: c.insPickup[id],
      dropId: c.insDrop[id],
    };
  }

  getContainer(id: number): ContainerView {
    this.assertKind(id, EntityKind.Container);
    const slots: { item: string; count: number }[] = [];
    const base = id * CONTAINER_SLOTS;
    const c = this.world.c;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (c.chestCount[base + s] > 0) {
        slots.push({ item: itemNameFromId(c.chestItem[base + s]), count: c.chestCount[base + s] });
      }
    }
    return { id, x: c.posX[id], y: c.posY[id], slots };
  }

  getSplitter(id: number): SplitterView {
    this.ensureTopology();
    this.assertKind(id, EntityKind.Splitter);
    const base = id * SPLITTER_OUTPUTS;
    const c = this.world.c;
    return {
      id,
      x: c.posX[id],
      y: c.posY[id],
      dir: c.dir[id] as Dir,
      items: this.readTransportItems(id),
      stalled: c.beltStalled[id] === 1,
      outputs: [c.splitOut[base], c.splitOut[base + 1], c.splitOut[base + 2]],
      nextOutput: c.splitCursor[id],
    };
  }

  getUnderground(id: number): UndergroundView {
    this.ensureTopology();
    this.assertKind(id, EntityKind.UndergroundBelt);
    const c = this.world.c;
    return {
      id,
      x: c.posX[id],
      y: c.posY[id],
      dir: c.dir[id] as Dir,
      role: c.ugRole[id] as UndergroundRole,
      pairId: c.ugPair[id],
      span: c.ugSpan[id],
      items: this.readTransportItems(id),
      tunnelCount: c.ugRole[id] === UndergroundRole.In ? c.ugTunCount[id] : 0,
      stalled: c.beltStalled[id] === 1,
    };
  }

  getAssembler(id: number): AssemblerView {
    this.assertKind(id, EntityKind.Assembler);
    const c = this.world.c;
    const inputs: { item: string; count: number }[] = [];
    const base = id * ASSEMBLER_SLOTS;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (c.asmCount[base + s] > 0) {
        inputs.push({ item: itemNameFromId(c.asmItem[base + s]), count: c.asmCount[base + s] });
      }
    }
    const recipeIndex = c.asmRecipe[id];
    return {
      id,
      x: c.posX[id],
      y: c.posY[id],
      inputs,
      fuel: c.asmFuel[id] ? itemNameFromId(c.asmFuel[id]) : null,
      fuelCount: c.asmFuelCount[id],
      output: c.asmOut[id] ? itemNameFromId(c.asmOut[id]) : null,
      outputCount: c.asmOutCount[id],
      progress: c.asmProgress[id],
      recipe: recipeIndex >= 0 ? ASSEMBLER_RECIPES[recipeIndex].processId : null,
      burning: c.asmBurn[id] > 0,
      powered: c.asmPowered[id] === 1,
    };
  }

  entityAt(x: number, y: number, layer: Layer = Layer.Ground): number {
    return this.world.grid.get(packCoord(x, y, layer)) ?? -1;
  }

  canPlace(x: number, y: number, layer: Layer = Layer.Ground): boolean {
    return !this.world.grid.has(packCoord(x, y, layer));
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
    this.world.c.splitMode[id] = mode;
  }

  setMergerMode(id: number, mode: BalanceMode) {
    this.assertKind(id, EntityKind.Merger);
    this.world.c.mergeMode[id] = mode;
  }

  getLayer(id: number): Layer {
    if (!this.world.isAlive(id)) return Layer.Ground;
    return this.world.c.layer[id] as Layer;
  }

  private readTransportItems(id: number): { item: string; pos: number }[] {
    const items: { item: string; pos: number }[] = [];
    const n = Math.min(this.world.c.beltCount[id], BELT_SLOTS);
    const base = id * BELT_SLOTS;
    for (let s = 0; s < n; s++) {
      items.push({ item: itemNameFromId(this.world.c.beltItem[base + s]), pos: this.world.c.beltPos[base + s] });
    }
    return items;
  }

  private ensureTopology() {
    topologySystem(this.world);
  }

  private simulateFixed() {
    simulateFactoryTick(this.world);
  }

  private assertKind(id: number, kind: EntityKind) {
    if (!this.world.isAlive(id) || this.world.c.kind[id] !== kind) {
      throw new Error(`Entity ${id} is not kind ${kind}`);
    }
  }
}
