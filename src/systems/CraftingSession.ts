import { getItem } from '../data/items';
import { resolveMaterialId } from '../data/materials';
import { getProcess, type ProcessDefinition } from '../data/processes';
import { getStation } from '../data/stations';
import { getTool } from '../data/tools';

import { CraftingEngine, type CraftIngredient, type CraftResult } from './Crafting';
import type { Inventory } from './Inventory';
import { Mining } from './Mining';
import type { Workshop } from './Workshop';

export interface HarvestLike {
  ok: boolean;
  kind?: string;
  amount: number;
  message: string;
}

const TECH_JARGON = /\b(schema|json|null|undefined|enum|validation|invalid payload|typeerror)\b/i;

export function batchFor(process: ProcessDefinition): CraftIngredient[] {
  if (process.id === 'alloy_bronze') {
    return [
      { id: 'copper', quantity: 9 },
      { id: 'tin', quantity: 1 }
    ];
  }
  if (process.id === 'alloy_brass') {
    return [
      { id: 'copper', quantity: 2 },
      { id: 'zinc', quantity: 1 }
    ];
  }
  if (process.id === 'alloy_pewter') {
    return [
      { id: 'tin', quantity: 9 },
      { id: 'lead', quantity: 1 }
    ];
  }
  if (process.id === 'alloy_steel') {
    return [
      { id: 'iron', quantity: 1 },
      { id: 'carbon', quantity: 1 }
    ];
  }
  return process.inputs.map((input) => ({ id: input.material, quantity: input.quantity }));
}

export class CraftingSession {
  private mining: Mining;

  constructor(
    private engine: CraftingEngine,
    private inventory: Inventory,
    private workshop: Workshop
  ) {
    this.mining = new Mining(engine);
  }

  getInventory(): Inventory {
    return this.inventory;
  }

  getWorkshop(): Workshop {
    return this.workshop;
  }

  craft(processId: string, inputs?: CraftIngredient[]): CraftResult {
    const process = getProcess(processId);
    if (!process) {
      return this.fail('That recipe is not on the shop card.');
    }

    const batch = this.resolveBatch(process, inputs);
    const missing = batch.find((entry) => {
      const id = typeof entry === 'string' ? entry : entry.id;
      const quantity = typeof entry === 'string' ? 1 : (entry.quantity ?? 1);
      return this.inventory.countMatching(id) < quantity;
    });
    if (missing) {
      const id = typeof missing === 'string' ? missing : missing.id;
      const quantity = typeof missing === 'string' ? 1 : (missing.quantity ?? 1);
      return this.fail(
        `Hopper short: need ${quantity} ${this.inventory.describeItem(resolveMaterialId(id))} in the bag. Stock stays put.`
      );
    }

    if (this.workshop.needsFuel(process.minHeat) && this.workshop.getCharges() <= 0) {
      return this.fail(this.workshop.coldMessage());
    }

    const requestInputs = this.actualInputs(batch);
    const result = this.engine.attempt({
      inputs: requestInputs,
      station: this.workshop.getSelectedId(),
      heat: this.workshop.heat(),
      tools: this.inventory.bestTools().map((tool) => tool.id),
      processId
    });
    if (!result.success) return result;

    for (const entry of requestInputs) {
      const id = typeof entry === 'string' ? entry : entry.id;
      const quantity = typeof entry === 'string' ? 1 : (entry.quantity ?? 1);
      this.inventory.remove(id, quantity);
    }

    if (process.minHeat > 0) this.workshop.consumeCharge();

    for (const output of result.outputs ?? []) {
      this.grant(output.id, output.quantity);
    }

    return result;
  }

  mine(kind: string, harvest?: () => HarvestLike): CraftResult {
    const check = this.mining.check(kind, this.inventory.getActiveTool());
    if (!check.success) return check;
    if (!harvest) return check;

    const harvested = harvest();
    if (!harvested.ok) {
      return this.fail(harvested.message);
    }

    const ore = check.output ?? `${kind}_ore`;
    this.inventory.add(ore, harvested.amount);
    return {
      success: true,
      message: harvested.message,
      output: ore,
      outputs: [{ id: ore, quantity: harvested.amount }],
      processId: check.processId
    };
  }

  private resolveBatch(process: ProcessDefinition, inputs?: CraftIngredient[]): CraftIngredient[] {
    return inputs && inputs.length > 0 ? inputs : batchFor(process);
  }

  private actualInputs(batch: CraftIngredient[]): CraftIngredient[] {
    return batch.map((entry) => {
      const id = typeof entry === 'string' ? entry : entry.id;
      const quantity = typeof entry === 'string' ? 1 : (entry.quantity ?? 1);
      if (this.inventory.count(id) >= quantity) return { id, quantity };
      const resolved = resolveMaterialId(id);
      const match = this.inventory.entries().find((item) => resolveMaterialId(item.id) === resolved && item.quantity >= quantity);
      return { id: match?.id ?? id, quantity };
    });
  }

  private grant(id: string, quantity: number): void {
    if (getStation(id)) {
      this.inventory.add(id, quantity);
      return;
    }
    if (getTool(id) || getItem(id)?.kind === 'tool' || getItem(id)?.kind === 'mold') {
      this.inventory.addTool(id);
      return;
    }
    this.inventory.add(id, quantity);
  }

  private fail(message: string): CraftResult {
    const safe = TECH_JARGON.test(message)
      ? 'The work fails. The charge stays in the hopper and the melt will not take.'
      : message;
    return { success: false, message: safe };
  }
}
