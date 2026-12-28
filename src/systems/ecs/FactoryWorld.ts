import { CraftingEngine } from '../Crafting';
import { EntityRegistry } from './EntityRegistry';
import { FactoryComponents } from './FactoryComponents';
import {
  ASSEMBLER_RECIPES,
  ASSEMBLER_SLOTS,
  ASSEMBLER_STACK,
  BELT_SLOTS,
  BELT_SPACING,
  CONTAINER_SLOTS,
  CONTAINER_STACK,
  DX,
  DY,
  EntityKind,
  INSERT_POS,
  ItemId,
  Layer,
  SMELT_RECIPES,
  SMELTER_STACK,
  UNDERGROUND_MAX_SPAN_DEFAULT,
  UndergroundRole,
  clampSpan,
  isFuel,
  isTransportKind,
  itemNameFromId,
  leftOf,
  opposite,
  packCoord,
  rightOf,
  type AssemblerRecipe,
  type Dir,
  type EntityKind as EntityKindType,
  type Layer as LayerType,
  type SmeltRecipe,
} from './factoryConstants';

/**
 * Factory ECS world: recycled IDs, typed-array components, and allocation-free
 * mutators that systems call while iterating those arrays.
 */
export class FactoryWorld {
  readonly ids = new EntityRegistry();
  readonly c = new FactoryComponents();
  readonly crafting = new CraftingEngine();
  readonly grid = new Map<number, number>();
  topologyDirty = true;
  undergroundMaxSpan = UNDERGROUND_MAX_SPAN_DEFAULT;
  nextPlaceX = 0;
  extractCount = 0;

  get slotCount() {
    return this.ids.slotCount;
  }

  get liveCount() {
    return this.ids.liveCount;
  }

  ensureSlot(id: number) {
    this.ids.ensureCapacity(id + 1);
    this.c.ensureCapacity(this.ids.capacity);
  }

  alloc(kind: EntityKindType, x: number, y: number, dir: Dir, layer: LayerType = Layer.Ground): number {
    const key = packCoord(x, y, layer);
    if (this.grid.has(key)) {
      throw new Error(`Cell ${x},${y} is occupied`);
    }
    const id = this.ids.allocate();
    this.ensureSlot(id);
    this.c.clearSlot(id);
    this.c.kind[id] = kind;
    this.c.posX[id] = x;
    this.c.posY[id] = y;
    this.c.dir[id] = dir;
    this.c.layer[id] = layer;
    this.c.alive[id] = 1;
    this.c.visible[id] = 1;
    this.grid.set(key, id);
    this.topologyDirty = true;
    return id;
  }

  remove(id: number): boolean {
    if (!this.isAlive(id)) return false;
    const key = packCoord(this.c.posX[id], this.c.posY[id], this.c.layer[id]);
    this.grid.delete(key);
    const pair = this.c.ugPair[id];
    if (pair >= 0 && this.isAlive(pair)) {
      this.c.ugPair[pair] = -1;
      this.c.ugSpan[pair] = 0;
    }
    this.c.clearSlot(id);
    this.ids.release(id);
    this.topologyDirty = true;
    return true;
  }

  isAlive(id: number): boolean {
    return id >= 0 && id < this.ids.slotCount && this.c.alive[id] === 1;
  }

  nextFreeX(): number {
    let x = this.nextPlaceX;
    while (this.grid.has(packCoord(x, 0))) x++;
    this.nextPlaceX = x + 1;
    return x;
  }

  beltCanAccept(id: number, pos: number): boolean {
    if (!this.isAlive(id) || this.c.beltCount[id] >= BELT_SLOTS) return false;
    const n = this.c.beltCount[id];
    const base = id * BELT_SLOTS;
    for (let s = 0; s < n; s++) {
      if (Math.abs(this.c.beltPos[base + s] - pos) < BELT_SPACING - 1e-6) return false;
    }
    return true;
  }

  beltInsert(id: number, item: number, pos: number): boolean {
    if (item === ItemId.None || !this.beltCanAccept(id, pos)) return false;
    const n = this.c.beltCount[id];
    const base = id * BELT_SLOTS;
    let slot = n;
    while (slot > 0 && this.c.beltPos[base + slot - 1] < pos) {
      this.c.beltItem[base + slot] = this.c.beltItem[base + slot - 1];
      this.c.beltPos[base + slot] = this.c.beltPos[base + slot - 1];
      slot--;
    }
    this.c.beltItem[base + slot] = item;
    this.c.beltPos[base + slot] = pos;
    this.c.beltCount[id] = n + 1;
    this.wakeBelt(id);
    return true;
  }

  beltFindSlot(id: number, filter: number): number {
    const n = this.c.beltCount[id];
    if (n === 0) return -1;
    const base = id * BELT_SLOTS;
    let best = -1;
    let bestDist = Infinity;
    for (let s = 0; s < n; s++) {
      const item = this.c.beltItem[base + s];
      if (filter !== ItemId.None && item !== filter) continue;
      const dist = Math.abs(this.c.beltPos[base + s] - INSERT_POS);
      if (dist < bestDist) {
        best = s;
        bestDist = dist;
      }
    }
    return best;
  }

  beltPeek(id: number, filter: number): number {
    const slot = this.beltFindSlot(id, filter);
    return slot < 0 ? ItemId.None : this.c.beltItem[id * BELT_SLOTS + slot];
  }

  beltExtract(id: number, filter: number): number {
    const slot = this.beltFindSlot(id, filter);
    if (slot < 0) return ItemId.None;
    const item = this.c.beltItem[id * BELT_SLOTS + slot];
    this.removeBeltSlot(id, slot);
    return item;
  }

  removeBeltSlot(id: number, slot: number) {
    const n = this.c.beltCount[id];
    if (n === 0 || slot < 0 || slot >= n) return;
    const base = id * BELT_SLOTS;
    for (let s = slot; s < n - 1; s++) {
      this.c.beltItem[base + s] = this.c.beltItem[base + s + 1];
      this.c.beltPos[base + s] = this.c.beltPos[base + s + 1];
    }
    this.c.beltCount[id] = n - 1;
    if (this.c.beltCount[id] === 0) this.c.beltStalled[id] = 0;
  }

  smelterCanAccept(id: number, item: number): boolean {
    if (isFuel(item)) {
      return this.c.smeltFuelCount[id] === 0 || (this.c.smeltFuel[id] === item && this.c.smeltFuelCount[id] < SMELTER_STACK);
    }
    if (this.c.smeltInCount[id] === 0 || (this.c.smeltIn[id] === item && this.c.smeltInCount[id] < SMELTER_STACK)) return true;
    if (this.c.smeltIn2Count[id] === 0 || (this.c.smeltIn2[id] === item && this.c.smeltIn2Count[id] < SMELTER_STACK)) return true;
    return false;
  }

  smelterAccept(id: number, item: number, count: number): number {
    if (item === ItemId.None || count <= 0) return 0;
    let left = count;
    if (isFuel(item)) {
      if (this.c.smeltFuelCount[id] === 0) this.c.smeltFuel[id] = item;
      if (this.c.smeltFuel[id] !== item) return 0;
      const space = SMELTER_STACK - this.c.smeltFuelCount[id];
      const moved = Math.min(space, left);
      this.c.smeltFuelCount[id] += moved;
      if (moved > 0) this.wakeSmelter(id);
      return moved;
    }

    left -= this.fillSmelterSlot(id, 0, item, left);
    if (left > 0) left -= this.fillSmelterSlot(id, 1, item, left);
    const moved = count - left;
    if (moved > 0) this.wakeSmelter(id);
    return moved;
  }

  fillSmelterSlot(id: number, slot: 0 | 1, item: number, count: number): number {
    const itemArr = slot === 0 ? this.c.smeltIn : this.c.smeltIn2;
    const countArr = slot === 0 ? this.c.smeltInCount : this.c.smeltIn2Count;
    if (countArr[id] === 0) itemArr[id] = item;
    if (itemArr[id] !== item) return 0;
    const space = SMELTER_STACK - countArr[id];
    const moved = Math.min(space, count);
    countArr[id] += moved;
    return moved;
  }

  smelterExtractOutput(id: number, count: number): number {
    this.extractCount = 0;
    if (this.c.smeltOutCount[id] === 0) return ItemId.None;
    const moved = Math.min(count, this.c.smeltOutCount[id]);
    const item = this.c.smeltOut[id];
    this.c.smeltOutCount[id] -= moved;
    if (this.c.smeltOutCount[id] === 0) this.c.smeltOut[id] = ItemId.None;
    this.extractCount = moved;
    this.wakeSmelter(id);
    return item;
  }

  smelterCanOutput(id: number, item: number, count: number): boolean {
    if (this.c.smeltOutCount[id] === 0) return count <= SMELTER_STACK;
    return this.c.smeltOut[id] === item && this.c.smeltOutCount[id] + count <= SMELTER_STACK;
  }

  smelterPushOutput(id: number, item: number, count: number) {
    if (this.c.smeltOutCount[id] === 0) this.c.smeltOut[id] = item;
    this.c.smeltOutCount[id] += count;
  }

  matchSmeltRecipe(id: number): number {
    for (let r = 0; r < SMELT_RECIPES.length; r++) {
      const recipe = SMELT_RECIPES[r];
      if (recipe.inputB !== ItemId.None) {
        const hasPair =
          (this.slotHas(this.c.smeltIn[id], this.c.smeltInCount[id], recipe.inputA, recipe.inputACount) &&
            this.slotHas(this.c.smeltIn2[id], this.c.smeltIn2Count[id], recipe.inputB, recipe.inputBCount)) ||
          (this.slotHas(this.c.smeltIn[id], this.c.smeltInCount[id], recipe.inputB, recipe.inputBCount) &&
            this.slotHas(this.c.smeltIn2[id], this.c.smeltIn2Count[id], recipe.inputA, recipe.inputACount));
        if (hasPair) return r;
      } else if (this.slotHas(this.c.smeltIn[id], this.c.smeltInCount[id], recipe.inputA, recipe.inputACount)) {
        return r;
      } else if (this.slotHas(this.c.smeltIn2[id], this.c.smeltIn2Count[id], recipe.inputA, recipe.inputACount)) {
        return r;
      }
    }
    return -1;
  }

  slotHas(item: number, count: number, need: number, needCount: number): boolean {
    return item === need && count >= needCount;
  }

  consumeSmeltRecipe(id: number, recipe: SmeltRecipe) {
    this.consumeFromSmelterInputs(id, recipe.inputA, recipe.inputACount);
    if (recipe.inputB !== ItemId.None) this.consumeFromSmelterInputs(id, recipe.inputB, recipe.inputBCount);
  }

  consumeFromSmelterInputs(id: number, item: number, count: number) {
    if (this.c.smeltIn[id] === item && this.c.smeltInCount[id] >= count) {
      this.c.smeltInCount[id] -= count;
      if (this.c.smeltInCount[id] === 0) this.c.smeltIn[id] = ItemId.None;
      return;
    }
    if (this.c.smeltIn2[id] === item && this.c.smeltIn2Count[id] >= count) {
      this.c.smeltIn2Count[id] -= count;
      if (this.c.smeltIn2Count[id] === 0) this.c.smeltIn2[id] = ItemId.None;
    }
  }

  smelterWantsFuel(id: number): boolean {
    if (this.c.smeltBurn[id] > 0) return false;
    return this.matchSmeltRecipe(id) >= 0 || this.c.smeltProgress[id] > 0 || this.c.smeltHeat[id] > 21;
  }

  smelterNeedsTick(id: number): boolean {
    return (
      this.c.smeltBurn[id] > 0 ||
      this.c.smeltProgress[id] > 0 ||
      this.c.smeltHeat[id] > 20.5 ||
      (this.matchSmeltRecipe(id) >= 0 && (this.c.smeltFuelCount[id] > 0 || this.c.smeltBurn[id] > 0))
    );
  }

  assemblerCanAccept(id: number, item: number): boolean {
    if (isFuel(item)) {
      return this.c.asmFuelCount[id] === 0 || (this.c.asmFuel[id] === item && this.c.asmFuelCount[id] < ASSEMBLER_STACK);
    }
    if (!this.assemblerUsesItem(item)) return false;
    const base = id * ASSEMBLER_SLOTS;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (this.c.asmCount[base + s] === 0) return true;
      if (this.c.asmItem[base + s] === item && this.c.asmCount[base + s] < ASSEMBLER_STACK) return true;
    }
    return false;
  }

  assemblerUsesItem(item: number): boolean {
    for (let r = 0; r < ASSEMBLER_RECIPES.length; r++) {
      const inputs = ASSEMBLER_RECIPES[r].inputs;
      for (let i = 0; i < inputs.length; i++) {
        if (inputs[i].item === item) return true;
      }
    }
    return false;
  }

  assemblerAccept(id: number, item: number, count: number): number {
    if (item === ItemId.None || count <= 0) return 0;
    if (isFuel(item)) {
      if (this.c.asmFuelCount[id] === 0) this.c.asmFuel[id] = item;
      if (this.c.asmFuel[id] !== item) return 0;
      const space = ASSEMBLER_STACK - this.c.asmFuelCount[id];
      const moved = Math.min(space, count);
      this.c.asmFuelCount[id] += moved;
      if (moved > 0) this.wakeAssembler(id);
      return moved;
    }
    if (!this.assemblerUsesItem(item)) return 0;
    const base = id * ASSEMBLER_SLOTS;
    let left = count;
    for (let s = 0; s < ASSEMBLER_SLOTS && left > 0; s++) {
      if (this.c.asmItem[base + s] === item && this.c.asmCount[base + s] < ASSEMBLER_STACK) {
        const moved = Math.min(ASSEMBLER_STACK - this.c.asmCount[base + s], left);
        this.c.asmCount[base + s] += moved;
        left -= moved;
      }
    }
    for (let s = 0; s < ASSEMBLER_SLOTS && left > 0; s++) {
      if (this.c.asmCount[base + s] === 0) {
        const moved = Math.min(ASSEMBLER_STACK, left);
        this.c.asmItem[base + s] = item;
        this.c.asmCount[base + s] = moved;
        left -= moved;
      }
    }
    const moved = count - left;
    if (moved > 0) this.wakeAssembler(id);
    return moved;
  }

  assemblerExtractOutput(id: number, count: number): number {
    this.extractCount = 0;
    if (this.c.asmOutCount[id] === 0) return ItemId.None;
    const moved = Math.min(count, this.c.asmOutCount[id]);
    const item = this.c.asmOut[id];
    this.c.asmOutCount[id] -= moved;
    if (this.c.asmOutCount[id] === 0) this.c.asmOut[id] = ItemId.None;
    this.extractCount = moved;
    this.wakeAssembler(id);
    return item;
  }

  assemblerCanOutput(id: number, item: number, count: number): boolean {
    if (this.c.asmOutCount[id] === 0) return count <= ASSEMBLER_STACK;
    return this.c.asmOut[id] === item && this.c.asmOutCount[id] + count <= ASSEMBLER_STACK;
  }

  assemblerPushOutput(id: number, item: number, count: number) {
    if (this.c.asmOutCount[id] === 0) this.c.asmOut[id] = item;
    this.c.asmOutCount[id] += count;
  }

  matchAssemblerRecipe(id: number): number {
    for (let r = 0; r < ASSEMBLER_RECIPES.length; r++) {
      if (this.assemblerHasInputs(id, ASSEMBLER_RECIPES[r])) return r;
    }
    return -1;
  }

  assemblerHasInputs(id: number, recipe: AssemblerRecipe): boolean {
    for (let i = 0; i < recipe.inputs.length; i++) {
      const need = recipe.inputs[i];
      if (this.assemblerCountOf(id, need.item) < need.count) return false;
    }
    return true;
  }

  assemblerCountOf(id: number, item: number): number {
    const base = id * ASSEMBLER_SLOTS;
    let total = 0;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (this.c.asmItem[base + s] === item) total += this.c.asmCount[base + s];
    }
    return total;
  }

  consumeAssemblerInputs(id: number, recipe: AssemblerRecipe) {
    for (let i = 0; i < recipe.inputs.length; i++) {
      this.consumeAssemblerItem(id, recipe.inputs[i].item, recipe.inputs[i].count);
    }
  }

  consumeAssemblerItem(id: number, item: number, count: number) {
    const base = id * ASSEMBLER_SLOTS;
    let left = count;
    for (let s = 0; s < ASSEMBLER_SLOTS && left > 0; s++) {
      if (this.c.asmItem[base + s] !== item) continue;
      const take = Math.min(this.c.asmCount[base + s], left);
      this.c.asmCount[base + s] -= take;
      left -= take;
      if (this.c.asmCount[base + s] === 0) this.c.asmItem[base + s] = ItemId.None;
    }
  }

  assemblerWantsFuel(id: number): boolean {
    if (this.c.asmBurn[id] > 0) return false;
    const recipeIndex = this.matchAssemblerRecipe(id);
    if (recipeIndex < 0) return this.c.asmProgress[id] > 0;
    return ASSEMBLER_RECIPES[recipeIndex].minHeat > 0;
  }

  assemblerNeedsTick(id: number): boolean {
    if (this.c.asmPowered[id] === 0) return false;
    return (
      this.c.asmBurn[id] > 0 ||
      this.c.asmProgress[id] > 0 ||
      (this.matchAssemblerRecipe(id) >= 0 &&
        (this.c.asmFuelCount[id] > 0 || this.c.asmBurn[id] > 0 || this.assemblerRecipeNeedsNoHeat(id)))
    );
  }

  assemblerRecipeNeedsNoHeat(id: number): boolean {
    const recipeIndex = this.matchAssemblerRecipe(id);
    return recipeIndex >= 0 && ASSEMBLER_RECIPES[recipeIndex].minHeat <= 0;
  }

  finishAssemblerCraft(recipe: AssemblerRecipe): boolean {
    return this.crafting.canCompleteProcess(recipe.processId, recipe.minHeat, recipe.station, recipe.tools);
  }

  containerCanAccept(id: number, item: number): boolean {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.c.chestCount[base + s] === 0) return true;
      if (this.c.chestItem[base + s] === item && this.c.chestCount[base + s] < CONTAINER_STACK) return true;
    }
    return false;
  }

  containerAccept(id: number, item: number, count: number): number {
    if (item === ItemId.None || count <= 0) return 0;
    const base = id * CONTAINER_SLOTS;
    let left = count;
    for (let s = 0; s < CONTAINER_SLOTS && left > 0; s++) {
      if (this.c.chestItem[base + s] === item && this.c.chestCount[base + s] < CONTAINER_STACK) {
        const moved = Math.min(CONTAINER_STACK - this.c.chestCount[base + s], left);
        this.c.chestCount[base + s] += moved;
        left -= moved;
      }
    }
    for (let s = 0; s < CONTAINER_SLOTS && left > 0; s++) {
      if (this.c.chestCount[base + s] === 0) {
        const moved = Math.min(CONTAINER_STACK, left);
        this.c.chestItem[base + s] = item;
        this.c.chestCount[base + s] = moved;
        left -= moved;
      }
    }
    return count - left;
  }

  containerPeek(id: number, filter: number): number {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.c.chestCount[base + s] === 0) continue;
      const item = this.c.chestItem[base + s];
      if (filter === ItemId.None || filter === item) return item;
    }
    return ItemId.None;
  }

  containerExtract(id: number, filter: number): number {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (this.c.chestCount[base + s] === 0) continue;
      const item = this.c.chestItem[base + s];
      if (filter !== ItemId.None && filter !== item) continue;
      this.c.chestCount[base + s]--;
      if (this.c.chestCount[base + s] === 0) this.c.chestItem[base + s] = ItemId.None;
      return item;
    }
    return ItemId.None;
  }

  peekPickup(id: number, filter: number): number {
    if (!this.isAlive(id)) return ItemId.None;
    const kind = this.c.kind[id];
    if (isTransportKind(kind)) return this.beltPeek(id, filter);
    if (kind === EntityKind.Smelter) {
      const item = this.c.smeltOutCount[id] > 0 ? this.c.smeltOut[id] : ItemId.None;
      return filter === ItemId.None || filter === item ? item : ItemId.None;
    }
    if (kind === EntityKind.Assembler) {
      const item = this.c.asmOutCount[id] > 0 ? this.c.asmOut[id] : ItemId.None;
      return filter === ItemId.None || filter === item ? item : ItemId.None;
    }
    if (kind === EntityKind.Container) return this.containerPeek(id, filter);
    return ItemId.None;
  }

  extractOne(id: number, filter: number): number {
    if (!this.isAlive(id)) return ItemId.None;
    const kind = this.c.kind[id];
    if (isTransportKind(kind)) return this.beltExtract(id, filter);
    if (kind === EntityKind.Smelter) {
      if (filter !== ItemId.None && this.c.smeltOut[id] !== filter) return ItemId.None;
      return this.smelterExtractOutput(id, 1);
    }
    if (kind === EntityKind.Assembler) {
      if (filter !== ItemId.None && this.c.asmOut[id] !== filter) return ItemId.None;
      return this.assemblerExtractOutput(id, 1);
    }
    if (kind === EntityKind.Container) return this.containerExtract(id, filter);
    return ItemId.None;
  }

  canAccept(id: number, item: number): boolean {
    if (!this.isAlive(id)) return false;
    const kind = this.c.kind[id];
    if (isTransportKind(kind)) return this.beltCanAccept(id, INSERT_POS);
    if (kind === EntityKind.Smelter) return this.smelterCanAccept(id, item);
    if (kind === EntityKind.Assembler) return this.assemblerCanAccept(id, item);
    if (kind === EntityKind.Container) return this.containerCanAccept(id, item);
    return false;
  }

  acceptOne(id: number, item: number): boolean {
    if (!this.isAlive(id)) return false;
    const kind = this.c.kind[id];
    if (isTransportKind(kind)) return this.beltInsert(id, item, INSERT_POS);
    if (kind === EntityKind.Smelter) return this.smelterAccept(id, item, 1) === 1;
    if (kind === EntityKind.Assembler) return this.assemblerAccept(id, item, 1) === 1;
    if (kind === EntityKind.Container) return this.containerAccept(id, item, 1) === 1;
    return false;
  }

  inserterCanPickup(id: number): boolean {
    if (this.c.insHeldCount[id] >= 1) return false;
    const src = this.c.insPickup[id];
    if (src < 0) return false;
    const filter = this.c.insFilter[id];
    return this.peekPickup(src, filter) !== ItemId.None;
  }

  inserterHasWork(id: number): boolean {
    return this.c.insHeldCount[id] > 0 || this.inserterCanPickup(id);
  }

  tryPickup(id: number): boolean {
    if (!this.inserterCanPickup(id)) return false;
    const src = this.c.insPickup[id];
    const item = this.extractOne(src, this.c.insFilter[id]);
    if (item === ItemId.None) return false;
    this.c.insHeld[id] = item;
    this.c.insHeldCount[id] = 1;
    this.wakeEntity(src);
    return true;
  }

  tryDrop(id: number): boolean {
    const dest = this.c.insDrop[id];
    const item = this.c.insHeld[id];
    if (dest < 0 || item === ItemId.None || this.c.insHeldCount[id] === 0) return false;
    if (!this.canAccept(dest, item)) return false;
    if (!this.acceptOne(dest, item)) return false;
    this.c.insHeld[id] = ItemId.None;
    this.c.insHeldCount[id] = 0;
    this.wakeEntity(dest);
    return true;
  }

  tunnelCapacity(span: number): number {
    return Math.max(BELT_SLOTS, (span + 1) * BELT_SLOTS);
  }

  wakeBelt(id: number) {
    if (!this.isAlive(id) || this.c.beltAwake[id]) return;
    this.c.beltAwake[id] = 1;
    this.c.awakeBelts[this.c.awakeBeltCount++] = id;
  }

  wakeSmelter(id: number) {
    if (!this.isAlive(id) || this.c.smeltAwake[id]) return;
    this.c.smeltAwake[id] = 1;
    this.c.awakeSmelters[this.c.awakeSmelterCount++] = id;
  }

  wakeInserter(id: number) {
    if (!this.isAlive(id) || this.c.insAwake[id]) return;
    this.c.insAwake[id] = 1;
    this.c.awakeInserters[this.c.awakeInserterCount++] = id;
  }

  wakeAssembler(id: number) {
    if (!this.isAlive(id) || this.c.asmAwake[id]) return;
    this.c.asmAwake[id] = 1;
    this.c.awakeAssemblers[this.c.awakeAssemblerCount++] = id;
  }

  wakeEntity(id: number) {
    if (id < 0) return;
    const kind = this.c.kind[id];
    if (isTransportKind(kind)) this.wakeBelt(id);
    else if (kind === EntityKind.Smelter) this.wakeSmelter(id);
    else if (kind === EntityKind.Inserter) this.wakeInserter(id);
    else if (kind === EntityKind.Assembler) this.wakeAssembler(id);
  }

  compactAwakeBelts() {
    let w = 0;
    const n = this.slotCount;
    for (let id = 0; id < n; id++) {
      if (!this.c.alive[id] || !isTransportKind(this.c.kind[id])) continue;
      const tunnelBusy =
        this.c.kind[id] === EntityKind.UndergroundBelt &&
        this.c.ugRole[id] === UndergroundRole.In &&
        this.c.ugTunCount[id] > 0;
      if (this.c.beltCount[id] > 0 || tunnelBusy) {
        this.c.awakeBelts[w++] = id;
        this.c.beltAwake[id] = 1;
      } else {
        this.c.beltAwake[id] = 0;
      }
    }
    this.c.awakeBeltCount = w;
  }

  forEachTransportOut(id: number, visit: (next: number) => void) {
    const kind = this.c.kind[id];
    if (kind === EntityKind.Splitter) {
      const base = id * 3;
      for (let i = 0; i < 3; i++) {
        const next = this.c.splitOut[base + i];
        if (next >= 0) visit(next);
      }
      return;
    }
    const next = this.c.beltNext[id];
    if (next >= 0) visit(next);
  }

  bindSplitterOutputs(id: number) {
    const facing = this.c.dir[id];
    const base = id * 3;
    const dirs0 = leftOf(facing);
    const dirs1 = facing;
    const dirs2 = rightOf(facing);
    this.bindSplitterLane(id, base, 0, dirs0);
    this.bindSplitterLane(id, base, 1, dirs1);
    this.bindSplitterLane(id, base, 2, dirs2);
    this.c.beltNext[id] = this.c.splitOut[base + 1];
  }

  bindSplitterLane(id: number, base: number, index: number, dir: number) {
    const tx = this.c.posX[id] + DX[dir];
    const ty = this.c.posY[id] + DY[dir];
    const neighbor = this.grid.get(packCoord(tx, ty, this.c.layer[id])) ?? -1;
    this.c.splitOut[base + index] = neighbor >= 0 && this.isAlive(neighbor) && isTransportKind(this.c.kind[neighbor]) ? neighbor : -1;
  }

  bindMergerInputs(id: number) {
    const facing = this.c.dir[id];
    const base = id * 3;
    this.bindMergerLane(id, base, 0, leftOf(facing));
    this.bindMergerLane(id, base, 1, opposite(facing));
    this.bindMergerLane(id, base, 2, rightOf(facing));
  }

  bindMergerLane(id: number, base: number, index: number, dir: number) {
    const tx = this.c.posX[id] + DX[dir];
    const ty = this.c.posY[id] + DY[dir];
    const neighbor = this.grid.get(packCoord(tx, ty, this.c.layer[id])) ?? -1;
    this.c.mergeIn[base + index] = neighbor >= 0 && this.isAlive(neighbor) && isTransportKind(this.c.kind[neighbor]) ? neighbor : -1;
  }

  setUndergroundMaxSpan(span: number) {
    this.undergroundMaxSpan = clampSpan(span);
    this.topologyDirty = true;
  }

  itemName(id: number): string {
    return itemNameFromId(id);
  }
}
