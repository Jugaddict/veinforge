import { getItem } from '../data/items';
import { getMaterial, materialName, resolveMaterialId } from '../data/materials';
import { getStation } from '../data/stations';
import { getTool, type Tool } from '../data/tools';

export interface InventoryEntry {
  id: string;
  quantity: number;
}

export interface InventorySlot {
  id: string;
  quantity: number;
}

export interface SlotMoveResult {
  ok: boolean;
  action: 'none' | 'move' | 'swap' | 'merge';
  message: string;
}

export const INVENTORY_COLS = 8;
export const INVENTORY_ROWS = 5;
export const INVENTORY_SIZE = INVENTORY_COLS * INVENTORY_ROWS;
export const HOTBAR_SIZE = 8;
export const STACK_LIMIT = 50;

const STARTER_COUNTS: Record<string, number> = {
  wood: 10,
  clay: 6,
  stone: 12
};

const STARTER_TOOLS = ['stone_pickaxe', 'copper_tongs', 'clay_crucible', 'clay_mold'];

export class Inventory {
  private slots: Array<InventorySlot | null> = Array.from({ length: INVENTORY_SIZE }, () => null);
  private activeToolId?: string;
  private selectedHotbar = 0;

  static starter(): Inventory {
    const bag = new Inventory();
    for (const toolId of STARTER_TOOLS) {
      bag.addTool(toolId);
    }
    for (const [id, quantity] of Object.entries(STARTER_COUNTS)) {
      bag.add(id, quantity);
    }
    bag.selectHotbar(0);
    return bag;
  }

  getSlots(): Array<InventorySlot | null> {
    return this.slots.map((slot) => (slot ? { ...slot } : null));
  }

  getSlot(index: number): InventorySlot | null {
    const slot = this.slots[index];
    return slot ? { ...slot } : null;
  }

  add(id: string, quantity = 1): void {
    if (!id || quantity <= 0) return;
    if (getTool(id)) {
      for (let i = 0; i < quantity; i++) this.addTool(id);
      return;
    }
    if (!this.canStack(id)) {
      for (let i = 0; i < quantity; i++) {
        const index = this.slots.findIndex((slot) => !slot);
        if (index < 0) return;
        this.slots[index] = { id, quantity: 1 };
      }
      return;
    }
    let remaining = quantity;
    for (const slot of this.slots) {
      if (!slot || slot.id !== id || slot.quantity >= STACK_LIMIT) continue;
      const space = STACK_LIMIT - slot.quantity;
      const moved = Math.min(space, remaining);
      slot.quantity += moved;
      remaining -= moved;
      if (remaining <= 0) return;
    }
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      if (this.slots[i]) continue;
      const moved = Math.min(STACK_LIMIT, remaining);
      this.slots[i] = { id, quantity: moved };
      remaining -= moved;
    }
  }

  addTool(id: string): boolean {
    if (!getTool(id) || this.count(id) > 0) return false;
    const index = this.slots.findIndex((slot) => !slot);
    if (index < 0) return false;
    this.slots[index] = { id, quantity: 1 };
    if (!this.activeToolId) this.activeToolId = id;
    return true;
  }

  count(id: string): number {
    return this.slots.reduce((sum, slot) => sum + (slot?.id === id ? slot.quantity : 0), 0);
  }

  has(id: string, quantity = 1): boolean {
    return this.countMatching(id) >= quantity;
  }

  countMatching(id: string): number {
    if (getTool(id) || getStation(id)) return this.count(id);
    const resolved = resolveMaterialId(id);
    return this.slots.reduce((sum, slot) => {
      if (!slot) return sum;
      if (slot.id === id || resolveMaterialId(slot.id) === resolved) return sum + slot.quantity;
      return sum;
    }, 0);
  }

  remove(id: string, quantity = 1): boolean {
    if (quantity <= 0) return true;
    if (this.count(id) < quantity) return false;
    let remaining = quantity;
    for (let i = 0; i < this.slots.length && remaining > 0; i++) {
      const slot = this.slots[i];
      if (!slot || slot.id !== id) continue;
      const take = Math.min(slot.quantity, remaining);
      slot.quantity -= take;
      remaining -= take;
      if (slot.quantity <= 0) this.slots[i] = null;
    }
    if (getTool(id) && this.activeToolId === id && this.count(id) === 0) {
      this.activeToolId = this.listTools()[0]?.id;
    }
    return remaining <= 0;
  }

  consumeMatching(id: string, quantity = 1): boolean {
    if (quantity <= 0) return true;
    if (this.count(id) >= quantity) return this.remove(id, quantity);

    const resolved = resolveMaterialId(id);
    const candidates = this.slots
      .filter((slot): slot is InventorySlot => Boolean(slot))
      .map((slot) => slot.id)
      .filter((itemId, index, all) => all.indexOf(itemId) === index)
      .filter((itemId) => itemId === id || resolveMaterialId(itemId) === resolved);
    let remaining = quantity;
    const plan: Array<{ id: string; quantity: number }> = [];
    for (const itemId of candidates) {
      if (remaining <= 0) break;
      const take = Math.min(this.count(itemId), remaining);
      if (take <= 0) continue;
      plan.push({ id: itemId, quantity: take });
      remaining -= take;
    }
    if (remaining > 0) return false;
    for (const step of plan) this.remove(step.id, step.quantity);
    return true;
  }

  place(index: number, id: string, quantity = 1): boolean {
    if (!this.isSlotIndex(index) || !id || quantity <= 0) return false;
    this.slots[index] = { id, quantity };
    if (getTool(id) && !this.activeToolId) this.activeToolId = id;
    return true;
  }

  moveSlot(from: number, to: number): SlotMoveResult {
    if (!this.isSlotIndex(from) || !this.isSlotIndex(to)) {
      return { ok: false, action: 'none', message: 'That rack slot is off the bench.' };
    }
    if (from === to) {
      return { ok: false, action: 'none', message: 'The stack is already in that slot.' };
    }
    const source = this.slots[from];
    if (!source) {
      return { ok: false, action: 'none', message: 'That slot is empty.' };
    }
    const target = this.slots[to];
    if (!target) {
      this.slots[to] = { ...source };
      this.slots[from] = null;
      return { ok: true, action: 'move', message: `Moved ${this.describeItem(source.id)} to slot ${to + 1}.` };
    }
    if (target.id === source.id && this.canStack(source.id)) {
      const space = STACK_LIMIT - target.quantity;
      if (space <= 0) {
        return { ok: false, action: 'none', message: `That ${this.describeItem(target.id)} stack is already full.` };
      }
      const moved = Math.min(space, source.quantity);
      target.quantity += moved;
      source.quantity -= moved;
      if (source.quantity <= 0) this.slots[from] = null;
      return { ok: true, action: 'merge', message: `Stacked ${this.describeItem(target.id)} to ${target.quantity}.` };
    }
    this.slots[from] = { ...target };
    this.slots[to] = { ...source };
    return {
      ok: true,
      action: 'swap',
      message: `Swapped ${this.describeItem(source.id)} with ${this.describeItem(target.id)}.`
    };
  }

  snapshot(): Record<string, number> {
    const bag: Record<string, number> = {};
    for (const slot of this.slots) {
      if (!slot) continue;
      bag[slot.id] = (bag[slot.id] ?? 0) + slot.quantity;
    }
    return bag;
  }

  entries(): InventoryEntry[] {
    return Object.entries(this.snapshot())
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ id, quantity }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  listTools(): Tool[] {
    return this.slots
      .filter((slot): slot is InventorySlot => Boolean(slot && getTool(slot.id)))
      .map((slot) => getTool(slot.id))
      .filter((tool): tool is Tool => Boolean(tool))
      .sort((a, b) => a.category.localeCompare(b.category) || b.tier - a.tier);
  }

  ownedToolIds(): string[] {
    return this.listTools().map((tool) => tool.id);
  }

  bestTools(): Tool[] {
    const best = new Map<string, Tool>();
    for (const tool of this.listTools()) {
      const current = best.get(tool.category);
      if (!current || tool.tier > current.tier || (tool.tier === current.tier && tool.hardness > current.hardness)) {
        best.set(tool.category, tool);
      }
    }
    return [...best.values()];
  }

  equip(id: string): boolean {
    if (this.count(id) <= 0 || !getTool(id)) return false;
    this.activeToolId = id;
    const hotbarIndex = this.slots.findIndex((slot, index) => index < HOTBAR_SIZE && slot?.id === id);
    if (hotbarIndex >= 0) this.selectedHotbar = hotbarIndex;
    return true;
  }

  selectHotbar(index: number): boolean {
    if (!Number.isInteger(index) || index < 0 || index >= HOTBAR_SIZE) return false;
    this.selectedHotbar = index;
    const held = this.slots[index];
    this.activeToolId = held && getTool(held.id) ? held.id : undefined;
    return true;
  }

  getSelectedHotbarIndex(): number {
    return this.selectedHotbar;
  }

  getHeldSlot(): InventorySlot | null {
    return this.getSlot(this.selectedHotbar);
  }

  miningToolId(): string | null {
    const held = this.getHeldSlot();
    const tool = held ? getTool(held.id) : undefined;
    if (tool?.category === 'pickaxe' && tool.capabilities.includes('mine')) return tool.id;
    return null;
  }

  getActiveTool(): Tool | undefined {
    const heldId = this.miningToolId();
    if (heldId) return getTool(heldId);
    return this.activeToolId ? getTool(this.activeToolId) : undefined;
  }

  describeItem(id: string): string {
    return getItem(id)?.name ?? getMaterial(id)?.name ?? materialName(id);
  }

  summary(limit = 8): string {
    const parts = this.entries()
      .slice(0, limit)
      .map((entry) => `${this.describeItem(entry.id)} ${entry.quantity}`);
    return parts.length > 0 ? parts.join('  ') : 'empty';
  }

  private canStack(id: string): boolean {
    return getItem(id)?.stackable !== false && !getTool(id);
  }

  private isSlotIndex(index: number): boolean {
    return Number.isInteger(index) && index >= 0 && index < this.slots.length;
  }
}
