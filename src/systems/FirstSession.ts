export type FirstSessionStepId = 'salvage_pod' | 'mine_vein' | 'place_furnace' | 'heat_craft' | 'complete';

export interface FirstSessionStepView {
  id: FirstSessionStepId;
  index: number;
  title: string;
  hint: string;
  done: boolean;
  active: boolean;
}

export interface FirstSessionSnapshot {
  step: FirstSessionStepId;
  complete: boolean;
  hint: string;
  steps: FirstSessionStepView[];
}

const STEPS: Array<{ id: Exclude<FirstSessionStepId, 'complete'>; title: string; hint: string }> = [
  {
    id: 'salvage_pod',
    title: 'Salvage the drop-pod wreck',
    hint: 'Walk the wreck beside spawn and press E. Strip the starter stock.'
  },
  {
    id: 'mine_vein',
    title: 'Mine a nearby copper or tin vein',
    hint: 'Keep a pickaxe on the hotbar. Strike a nearby vein and check the Mohs bite.'
  },
  {
    id: 'place_furnace',
    title: 'Place a furnace on the claim',
    hint: 'Craft a furnace from stone and clay, select it on the hotbar, then place it nearby.'
  },
  {
    id: 'heat_craft',
    title: 'Run the first heat-soak craft',
    hint: 'Feed charcoal to the furnace firebox, then smelt ore or alloy bronze under heat.'
  }
];

const HEAT_CRAFTS = new Set([
  'smelt_copper',
  'smelt_tin',
  'smelt_iron',
  'alloy_bronze',
  'alloy_brass',
  'alloy_pewter',
  'alloy_steel',
  'cast_bronze_pickaxe'
]);

export class FirstSession {
  private salvagedPod = false;
  private minedVein = false;
  private placedFurnace = false;
  private heatCrafted = false;

  reset(): void {
    this.salvagedPod = false;
    this.minedVein = false;
    this.placedFurnace = false;
    this.heatCrafted = false;
  }

  noteSalvage(kind: string, ok: boolean): boolean {
    if (!ok || kind !== 'drop_pod') return false;
    this.salvagedPod = true;
    return true;
  }

  noteMine(kind: string | undefined, ok: boolean): boolean {
    if (!ok || (kind !== 'copper' && kind !== 'tin' && kind !== 'copper_ore' && kind !== 'tin_ore')) {
      return false;
    }
    this.minedVein = true;
    return true;
  }

  noteFurnacePlaced(ok: boolean): boolean {
    if (!ok) return false;
    this.placedFurnace = true;
    return true;
  }

  noteCraft(processId: string | undefined, success: boolean, heat = 1): boolean {
    if (!success || heat <= 0 || !processId || !HEAT_CRAFTS.has(processId)) return false;
    this.heatCrafted = true;
    return true;
  }

  currentStep(): FirstSessionStepId {
    if (!this.salvagedPod) return 'salvage_pod';
    if (!this.minedVein) return 'mine_vein';
    if (!this.placedFurnace) return 'place_furnace';
    if (!this.heatCrafted) return 'heat_craft';
    return 'complete';
  }

  isComplete(): boolean {
    return this.currentStep() === 'complete';
  }

  snapshot(): FirstSessionSnapshot {
    const step = this.currentStep();
    const doneById: Record<Exclude<FirstSessionStepId, 'complete'>, boolean> = {
      salvage_pod: this.salvagedPod,
      mine_vein: this.minedVein,
      place_furnace: this.placedFurnace,
      heat_craft: this.heatCrafted
    };
    const steps = STEPS.map((entry, index) => ({
      id: entry.id,
      index: index + 1,
      title: entry.title,
      hint: entry.hint,
      done: doneById[entry.id],
      active: step === entry.id
    }));
    const active = steps.find((entry) => entry.active);
    return {
      step,
      complete: step === 'complete',
      hint: step === 'complete' ? 'Claim hook complete. The shop floor is yours to push.' : (active?.hint ?? ''),
      steps
    };
  }
}
