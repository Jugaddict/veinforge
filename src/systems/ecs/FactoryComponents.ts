import {
  ASSEMBLER_SLOTS,
  BELT_SLOTS,
  CONTAINER_SLOTS,
  INITIAL_CAPACITY,
  MAX_TUNNEL_SLOTS,
  SPLITTER_OUTPUTS,
} from './factoryConstants';
import {
  growF32,
  growI8,
  growI16,
  growI32,
  growU8,
  growU16,
  type F32,
  type I8,
  type I16,
  type I32,
  type U8,
  type U16,
} from './typedArrays';

/** Named SoA component stores for factory entities. Array identities change only on capacity growth. */
export class FactoryComponents {
  capacity = 0;

  kind: U8 = new Uint8Array(0);
  posX: I16 = new Int16Array(0);
  posY: I16 = new Int16Array(0);
  dir: U8 = new Uint8Array(0);
  layer: U8 = new Uint8Array(0);
  alive: U8 = new Uint8Array(0);
  visible: U8 = new Uint8Array(0);

  beltCount: U8 = new Uint8Array(0);
  beltItem: U16 = new Uint16Array(0);
  beltPos: F32 = new Float32Array(0);
  beltNext: I32 = new Int32Array(0);
  beltStalled: U8 = new Uint8Array(0);
  beltAwake: U8 = new Uint8Array(0);
  beltOrder: I32 = new Int32Array(0);
  beltOrderCount = 0;
  awakeBelts: I32 = new Int32Array(0);
  awakeBeltCount = 0;

  smeltIn: U16 = new Uint16Array(0);
  smeltInCount: U16 = new Uint16Array(0);
  smeltIn2: U16 = new Uint16Array(0);
  smeltIn2Count: U16 = new Uint16Array(0);
  smeltFuel: U16 = new Uint16Array(0);
  smeltFuelCount: U16 = new Uint16Array(0);
  smeltOut: U16 = new Uint16Array(0);
  smeltOutCount: U16 = new Uint16Array(0);
  smeltProgress: F32 = new Float32Array(0);
  smeltHeat: F32 = new Float32Array(0);
  smeltBurn: U16 = new Uint16Array(0);
  smeltRecipe: I8 = new Int8Array(0);
  smeltStalled: U8 = new Uint8Array(0);
  smeltAwake: U8 = new Uint8Array(0);
  awakeSmelters: I32 = new Int32Array(0);
  awakeSmelterCount = 0;

  insPhase: U8 = new Uint8Array(0);
  insSwing: U8 = new Uint8Array(0);
  insHeld: U16 = new Uint16Array(0);
  insHeldCount: U8 = new Uint8Array(0);
  insFilter: U16 = new Uint16Array(0);
  insPickup: I32 = new Int32Array(0);
  insDrop: I32 = new Int32Array(0);
  insStalled: U8 = new Uint8Array(0);
  insAwake: U8 = new Uint8Array(0);
  awakeInserters: I32 = new Int32Array(0);
  awakeInserterCount = 0;

  chestItem: U16 = new Uint16Array(0);
  chestCount: U16 = new Uint16Array(0);

  splitOut: I32 = new Int32Array(0);
  splitCursor: U8 = new Uint8Array(0);
  splitMode: U8 = new Uint8Array(0);
  mergeIn: I32 = new Int32Array(0);
  mergeCursor: U8 = new Uint8Array(0);
  mergeMode: U8 = new Uint8Array(0);

  ugRole: U8 = new Uint8Array(0);
  ugPair: I32 = new Int32Array(0);
  ugSpan: U8 = new Uint8Array(0);
  ugTunCount: U8 = new Uint8Array(0);
  ugTunItem: U16 = new Uint16Array(0);
  ugTunWait: U16 = new Uint16Array(0);
  ugEntries: I32 = new Int32Array(0);
  ugEntryCount = 0;

  asmItem: U16 = new Uint16Array(0);
  asmCount: U16 = new Uint16Array(0);
  asmFuel: U16 = new Uint16Array(0);
  asmFuelCount: U16 = new Uint16Array(0);
  asmOut: U16 = new Uint16Array(0);
  asmOutCount: U16 = new Uint16Array(0);
  asmProgress: F32 = new Float32Array(0);
  asmRecipe: I8 = new Int8Array(0);
  asmBurn: U16 = new Uint16Array(0);
  asmPowered: U8 = new Uint8Array(0);
  asmStalled: U8 = new Uint8Array(0);
  asmAwake: U8 = new Uint8Array(0);
  awakeAssemblers: I32 = new Int32Array(0);
  awakeAssemblerCount = 0;

  scratchIndeg: I32 = new Int32Array(0);
  scratchQueue: I32 = new Int32Array(0);
  scratchOrder: I32 = new Int32Array(0);

  constructor(capacity = INITIAL_CAPACITY) {
    this.ensureCapacity(capacity);
  }

  ensureCapacity(needed: number) {
    if (needed <= this.capacity) return;
    let cap = Math.max(INITIAL_CAPACITY, this.capacity);
    while (cap < needed) cap *= 2;

    this.kind = growU8(this.kind, cap);
    this.posX = growI16(this.posX, cap);
    this.posY = growI16(this.posY, cap);
    this.dir = growU8(this.dir, cap);
    this.layer = growU8(this.layer, cap);
    this.alive = growU8(this.alive, cap);
    this.visible = growU8(this.visible, cap);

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
    this.smeltStalled = growU8(this.smeltStalled, cap);
    this.smeltAwake = growU8(this.smeltAwake, cap);
    this.awakeSmelters = growI32(this.awakeSmelters, cap);

    this.insPhase = growU8(this.insPhase, cap);
    this.insSwing = growU8(this.insSwing, cap);
    this.insHeld = growU16(this.insHeld, cap);
    this.insHeldCount = growU8(this.insHeldCount, cap);
    this.insFilter = growU16(this.insFilter, cap);
    this.insPickup = growI32(this.insPickup, cap, -1);
    this.insDrop = growI32(this.insDrop, cap, -1);
    this.insStalled = growU8(this.insStalled, cap);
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
    this.asmStalled = growU8(this.asmStalled, cap);
    this.asmAwake = growU8(this.asmAwake, cap);
    this.awakeAssemblers = growI32(this.awakeAssemblers, cap);

    this.capacity = cap;
  }

  scratchIndegFor(n: number) {
    if (this.scratchIndeg.length < n) this.scratchIndeg = new Int32Array(new ArrayBuffer(n * 4));
    return this.scratchIndeg;
  }

  scratchQueueFor(n: number) {
    if (this.scratchQueue.length < n) this.scratchQueue = new Int32Array(new ArrayBuffer(n * 4));
    return this.scratchQueue;
  }

  scratchOrderFor(n: number) {
    if (this.scratchOrder.length < n) this.scratchOrder = new Int32Array(new ArrayBuffer(n * 4));
    return this.scratchOrder;
  }

  clearSlot(id: number) {
    this.kind[id] = 0;
    this.posX[id] = 0;
    this.posY[id] = 0;
    this.dir[id] = 0;
    this.layer[id] = 0;
    this.alive[id] = 0;
    this.visible[id] = 0;

    this.beltCount[id] = 0;
    this.beltNext[id] = -1;
    this.beltStalled[id] = 0;
    this.beltAwake[id] = 0;
    const beltBase = id * BELT_SLOTS;
    for (let s = 0; s < BELT_SLOTS; s++) {
      this.beltItem[beltBase + s] = 0;
      this.beltPos[beltBase + s] = 0;
    }

    this.smeltIn[id] = 0;
    this.smeltInCount[id] = 0;
    this.smeltIn2[id] = 0;
    this.smeltIn2Count[id] = 0;
    this.smeltFuel[id] = 0;
    this.smeltFuelCount[id] = 0;
    this.smeltOut[id] = 0;
    this.smeltOutCount[id] = 0;
    this.smeltProgress[id] = 0;
    this.smeltHeat[id] = 0;
    this.smeltBurn[id] = 0;
    this.smeltRecipe[id] = -1;
    this.smeltStalled[id] = 0;
    this.smeltAwake[id] = 0;

    this.insPhase[id] = 0;
    this.insSwing[id] = 0;
    this.insHeld[id] = 0;
    this.insHeldCount[id] = 0;
    this.insFilter[id] = 0;
    this.insPickup[id] = -1;
    this.insDrop[id] = -1;
    this.insStalled[id] = 0;
    this.insAwake[id] = 0;

    const chestBase = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      this.chestItem[chestBase + s] = 0;
      this.chestCount[chestBase + s] = 0;
    }

    const splitBase = id * SPLITTER_OUTPUTS;
    this.splitOut[splitBase] = -1;
    this.splitOut[splitBase + 1] = -1;
    this.splitOut[splitBase + 2] = -1;
    this.splitCursor[id] = 0;
    this.splitMode[id] = 0;
    this.mergeIn[splitBase] = -1;
    this.mergeIn[splitBase + 1] = -1;
    this.mergeIn[splitBase + 2] = -1;
    this.mergeCursor[id] = 0;
    this.mergeMode[id] = 0;

    this.ugRole[id] = 0;
    this.ugPair[id] = -1;
    this.ugSpan[id] = 0;
    this.ugTunCount[id] = 0;
    const tunBase = id * MAX_TUNNEL_SLOTS;
    for (let s = 0; s < MAX_TUNNEL_SLOTS; s++) {
      this.ugTunItem[tunBase + s] = 0;
      this.ugTunWait[tunBase + s] = 0;
    }

    const asmBase = id * ASSEMBLER_SLOTS;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      this.asmItem[asmBase + s] = 0;
      this.asmCount[asmBase + s] = 0;
    }
    this.asmFuel[id] = 0;
    this.asmFuelCount[id] = 0;
    this.asmOut[id] = 0;
    this.asmOutCount[id] = 0;
    this.asmProgress[id] = 0;
    this.asmRecipe[id] = -1;
    this.asmBurn[id] = 0;
    this.asmPowered[id] = 0;
    this.asmStalled[id] = 0;
    this.asmAwake[id] = 0;
  }
}
