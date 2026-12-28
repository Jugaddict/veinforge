import { INITIAL_CAPACITY } from './factoryConstants';
import { growI32, type I32 } from './typedArrays';

/**
 * Recycled numeric entity IDs. Slots stay dense up to `slotCount`; freed IDs
 * return to a stack so ticks never allocate entity objects.
 */
export class EntityRegistry {
  slotCount = 0;
  liveCount = 0;
  capacity = 0;
  freeIds: I32 = new Int32Array(0);
  freeCount = 0;

  constructor(capacity = INITIAL_CAPACITY) {
    this.ensureCapacity(capacity);
  }

  ensureCapacity(needed: number) {
    if (needed <= this.capacity) return;
    let cap = Math.max(INITIAL_CAPACITY, this.capacity);
    while (cap < needed) cap *= 2;
    this.freeIds = growI32(this.freeIds, cap);
    this.capacity = cap;
  }

  allocate(): number {
    let id: number;
    if (this.freeCount > 0) {
      id = this.freeIds[--this.freeCount];
    } else {
      this.ensureCapacity(this.slotCount + 1);
      id = this.slotCount++;
    }
    this.liveCount++;
    return id;
  }

  release(id: number) {
    if (id < 0 || id >= this.slotCount) return;
    this.ensureCapacity(this.freeCount + 1);
    this.freeIds[this.freeCount++] = id;
    if (this.liveCount > 0) this.liveCount--;
  }

  isAllocatedSlot(id: number): boolean {
    return id >= 0 && id < this.slotCount;
  }
}
