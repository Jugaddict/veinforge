import { getItem } from '../data/items';
import { getMaterial, materialName, resolveMaterialId } from '../data/materials';
import { getStation } from '../data/stations';
import { getTool, type Tool } from '../data/tools';

export interface InventoryEntry {
  id: string;
  quantity: number;
}

const STARTER_COUNTS: Record<string, number> = {
  wood: 10,
  clay: 6,
  stone: 12
};

const STARTER_TOOLS = ['stone_pickaxe', 'copper_tongs', 'clay_crucible', 'clay_mold', 'stone_anvil'];

export class Inventory {
  private counts = new Map<string, number>();
  private tools = new Set<string>();
  private activeToolId?: string;

  static starter(): Inventory {
    const bag = new Inventory();
    for (const [id, quantity] of Object.entries(STARTER_COUNTS)) {
      bag.add(id, quantity);
    }
    for (const toolId of STARTER_TOOLS) {
      bag.addTool(toolId);
    }
    bag.equip('stone_pickaxe');
    return bag;
  }

  add(id: string, quantity = 1): void {
    if (!id || quantity <= 0) return;
    if (getTool(id)) {
      for (let i = 0; i < quantity; i++) this.addTool(id);
      return;
    }
    this.counts.set(id, this.count(id) + quantity);
  }

  addTool(id: string): boolean {
    if (!getTool(id)) return false;
    this.tools.add(id);
    if (!this.activeToolId) this.activeToolId = id;
    return true;
  }

  count(id: string): number {
    if (getTool(id)) return this.tools.has(id) ? 1 : 0;
    return this.counts.get(id) ?? 0;
  }

  has(id: string, quantity = 1): boolean {
    return this.countMatching(id) >= quantity;
  }

  countMatching(id: string): number {
    if (getTool(id) || getStation(id)) return this.count(id);
    const resolved = resolveMaterialId(id);
    let total = 0;
    for (const [itemId, quantity] of this.counts) {
      if (itemId === id || resolveMaterialId(itemId) === resolved) total += quantity;
    }
    return total;
  }

  remove(id: string, quantity = 1): boolean {
    if (quantity <= 0) return true;
    if (getTool(id)) {
      if (!this.tools.has(id)) return false;
      this.tools.delete(id);
      if (this.activeToolId === id) this.activeToolId = this.listTools()[0]?.id;
      return true;
    }
    const current = this.count(id);
    if (current < quantity) return false;
    const next = current - quantity;
    if (next <= 0) this.counts.delete(id);
    else this.counts.set(id, next);
    return true;
  }

  consumeMatching(id: string, quantity = 1): boolean {
    if (quantity <= 0) return true;
    if (this.count(id) >= quantity) return this.remove(id, quantity);

    const resolved = resolveMaterialId(id);
    const candidates = [...this.counts.keys()].filter(
      (itemId) => itemId === id || resolveMaterialId(itemId) === resolved
    );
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

  snapshot(): Record<string, number> {
    const bag: Record<string, number> = {};
    for (const [id, quantity] of this.counts) bag[id] = quantity;
    for (const toolId of this.tools) bag[toolId] = 1;
    return bag;
  }

  entries(): InventoryEntry[] {
    return Object.entries(this.snapshot())
      .filter(([, quantity]) => quantity > 0)
      .map(([id, quantity]) => ({ id, quantity }))
      .sort((a, b) => a.id.localeCompare(b.id));
  }

  listTools(): Tool[] {
    return [...this.tools]
      .map((id) => getTool(id))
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
    if (!this.tools.has(id) || !getTool(id)) return false;
    this.activeToolId = id;
    return true;
  }

  getActiveTool(): Tool | undefined {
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
}
