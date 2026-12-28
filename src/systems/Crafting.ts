import { getMaterial, materialName, resolveMaterialId } from '../data/materials';
import { getProcess, processes, type ProcessDefinition, type ProcessToolRequirement } from '../data/processes';
import { getStation } from '../data/stations';
import { getTool, type Tool } from '../data/tools';

export interface CraftResult {
  success: boolean;
  message: string;
  output?: string;
  outputs?: { id: string; quantity: number }[];
  processId?: string;
}

export type CraftIngredient = string | { id: string; quantity?: number };
export type CraftToolInput = string | { id: string };

export interface CraftRequest {
  inputs: CraftIngredient[];
  heat?: number;
  station?: string;
  tools?: CraftToolInput[];
  toolHardness?: number;
  processId?: string;
}

interface CountedInput {
  id: string;
  quantity: number;
}

const TECH_JARGON = /\b(schema|json|null|undefined|enum|validation|invalid payload|typeerror)\b/i;

export class CraftingEngine {
  craft(inputs: string[], heat: number, toolHardness: number): CraftResult {
    // Factory smelters still call the original 1 copper + 1 tin helper with hardness 0.
    if (this.isLegacyBronzePair(inputs)) {
      if (heat > 1000) {
        return {
          success: true,
          message: 'Copper and tin alloyed into bronze under heat.',
          output: 'bronze',
          outputs: [{ id: 'bronze', quantity: 1 }],
          processId: 'alloy_bronze'
        };
      }
      return this.fail('Copper and tin need heat to alloy. Place them in a furnace.');
    }

    return this.attempt({
      inputs,
      heat,
      toolHardness,
      tools: this.legacyTools(toolHardness)
    });
  }

  /** Allocation-free bronze alloy check used by factory smelter ticks. */
  canAlloyBronze(heat: number): boolean {
    return heat > 1000;
  }

  /**
   * Allocation-free process check for factory assemblers.
   * Inputs are assumed present; this validates station, heat, and tools only.
   */
  canCompleteProcess(processId: string, heat: number, stationId: string, toolIds: readonly string[]): boolean {
    const process = getProcess(processId);
    if (!process) return false;
    const station = getStation(stationId);
    if (!station) return false;
    if (process.stations.length > 0 && !process.stations.includes(station.id)) return false;
    if (station.maxHeat < process.minHeat) return false;
    if (heat < process.minHeat) return false;
    if (heat > station.maxHeat) return false;

    for (let r = 0; r < process.requiredTools.length; r++) {
      const requirement = process.requiredTools[r];
      let matched = false;
      for (let t = 0; t < toolIds.length; t++) {
        const tool = getTool(toolIds[t]);
        if (!tool || tool.category !== requirement.category) continue;
        if (tool.tier < requirement.minTier) continue;
        if (tool.hardness < requirement.minHardness) continue;
        const needed = requirement.capabilities;
        if (needed) {
          let hasAll = true;
          for (let c = 0; c < needed.length; c++) {
            if (!tool.capabilities.includes(needed[c])) {
              hasAll = false;
              break;
            }
          }
          if (!hasAll) continue;
        }
        matched = true;
        break;
      }
      if (!matched) return false;
    }
    return true;
  }

  attempt(request: CraftRequest): CraftResult {
    const inputs = this.normalizeInputs(request.inputs);
    if (inputs.length === 0) {
      return this.fail('Your hands are empty. There is nothing here to craft.');
    }

    const unknown = inputs.find((input) => !getMaterial(input.id));
    if (unknown) {
      return this.fail(`You turn the ${unknown.id.replace(/_/g, ' ')} over in your hands, but it is not workable material.`);
    }

    const process = this.resolveProcess(request, inputs);
    if (!process) {
      return this.fail(this.describeMismatch(inputs));
    }

    const missing = this.missingInputs(process, inputs);
    if (missing.length > 0) {
      return this.fail(this.missingMessage(process, missing));
    }

    const extras = this.extraInputs(process, inputs);
    if (extras.length > 0) {
      return this.fail(this.incompatibleMessage(process, extras, inputs));
    }

    const proportionFailure = this.checkProportions(process, inputs);
    if (proportionFailure) return proportionFailure;

    const heatFailure = this.checkHeat(process, request);
    if (heatFailure) return heatFailure;

    const tools = this.resolveTools(request);
    const toolFailure = this.checkTools(process, tools, request);
    if (toolFailure) return toolFailure;

    const hardnessFailure = this.checkHardness(process, tools);
    if (hardnessFailure) return hardnessFailure;

    const output = process.outputs[0];
    return {
      success: true,
      message: this.successMessage(process),
      output: output.item,
      outputs: process.outputs.map((entry) => ({ id: entry.item, quantity: entry.quantity })),
      processId: process.id
    };
  }

  private isLegacyBronzePair(inputs: string[]): boolean {
    return inputs.length === 2 && inputs.includes('copper') && inputs.includes('tin');
  }

  private legacyTools(toolHardness: number): CraftToolInput[] {
    if (toolHardness >= 4) return ['iron_tongs', 'clay_crucible', 'iron_hammer', 'stone_anvil', 'iron_pickaxe'];
    if (toolHardness >= 3) return ['copper_tongs', 'clay_crucible', 'copper_hammer', 'stone_anvil', 'copper_pickaxe'];
    return ['wooden_tongs', 'clay_crucible', 'wooden_mallet', 'stone_pickaxe'];
  }

  private normalizeInputs(inputs: CraftIngredient[]): CountedInput[] {
    const counts = new Map<string, number>();
    for (const entry of inputs) {
      const rawId = typeof entry === 'string' ? entry : entry.id;
      const quantity = typeof entry === 'string' ? 1 : (entry.quantity ?? 1);
      if (!rawId || quantity <= 0) continue;
      const id = resolveMaterialId(rawId);
      counts.set(id, (counts.get(id) ?? 0) + quantity);
    }
    return [...counts.entries()].map(([id, quantity]) => ({ id, quantity }));
  }

  private resolveProcess(request: CraftRequest, inputs: CountedInput[]): ProcessDefinition | undefined {
    if (request.processId) return getProcess(request.processId);

    const provided = new Set(inputs.map((input) => input.id));
    const exact = processes.filter((process) => {
      const required = process.inputs.map((input) => resolveMaterialId(input.material));
      return required.every((id) => provided.has(id)) && [...provided].every((id) => required.includes(id));
    });
    if (exact.length === 1) return exact[0];
    if (exact.length > 1) {
      return exact.find((process) => process.strict) ?? exact[0];
    }

    const partial = processes
      .filter((process) => process.inputs.some((input) => provided.has(resolveMaterialId(input.material))))
      .sort((a, b) => Number(b.strict) - Number(a.strict) || b.inputs.length - a.inputs.length);
    return partial[0];
  }

  private missingInputs(process: ProcessDefinition, inputs: CountedInput[]): string[] {
    const provided = new Set(inputs.map((input) => input.id));
    return process.inputs
      .map((input) => resolveMaterialId(input.material))
      .filter((id) => !provided.has(id));
  }

  private extraInputs(process: ProcessDefinition, inputs: CountedInput[]): string[] {
    const required = new Set(process.inputs.map((input) => resolveMaterialId(input.material)));
    return inputs.map((input) => input.id).filter((id) => !required.has(id));
  }

  private checkProportions(process: ProcessDefinition, inputs: CountedInput[]): CraftResult | undefined {
    if (!process.ratios || process.ratios.length === 0) return undefined;
    const total = inputs.reduce((sum, input) => sum + input.quantity, 0);
    if (total <= 0) {
      return this.fail('The crucible is empty. There is nothing here to mix.');
    }

    for (const ratio of process.ratios) {
      const materialId = resolveMaterialId(ratio.material);
      const quantity = inputs.find((input) => input.id === materialId)?.quantity ?? 0;
      const fraction = quantity / total;
      if (fraction < ratio.minFraction) {
        return this.fail(this.tooLittleMessage(process, materialId));
      }
      if (fraction > ratio.maxFraction) {
        return this.fail(this.tooMuchMessage(process, materialId));
      }
    }
    return undefined;
  }

  private checkHeat(process: ProcessDefinition, request: CraftRequest): CraftResult | undefined {
    const station = request.station ? getStation(request.station) : undefined;
    if (request.station && !station) {
      return this.fail('That workstation is not ready for this craft.');
    }

    if (process.stations.length > 0 && request.station && station && !process.stations.includes(station.id)) {
      return this.fail(this.wrongStationMessage(process, station.name));
    }

    if (process.minHeat <= 0) return undefined;

    const claimedHeat = request.heat;
    const stationHeat = station?.maxHeat;
    const availableHeat = claimedHeat ?? stationHeat ?? 0;

    if (availableHeat <= 0) {
      return this.fail(this.missingHeatMessage(process));
    }

    if (station && claimedHeat !== undefined && claimedHeat > station.maxHeat) {
      return this.fail(`The ${station.name} cannot hold that much heat. The fire tops out before the work is ready.`);
    }

    if (station && station.maxHeat < process.minHeat) {
      return this.fail(this.stationTooCoolMessage(process, station.name));
    }

    if (availableHeat < process.minHeat) {
      return this.fail(this.lowHeatMessage(process));
    }

    return undefined;
  }

  private resolveTools(request: CraftRequest): Tool[] {
    const ids = (request.tools ?? []).map((tool) => (typeof tool === 'string' ? tool : tool.id));
    if (ids.length === 0 && request.toolHardness !== undefined) {
      return this.legacyTools(request.toolHardness)
        .map((tool) => getTool(typeof tool === 'string' ? tool : tool.id))
        .filter((tool): tool is Tool => Boolean(tool));
    }
    return ids.map((id) => getTool(id)).filter((tool): tool is Tool => Boolean(tool));
  }

  private checkTools(process: ProcessDefinition, tools: Tool[], request: CraftRequest): CraftResult | undefined {
    if (process.requiredTools.length === 0) return undefined;

    const providedIds = (request.tools ?? []).map((tool) => (typeof tool === 'string' ? tool : tool.id));
    if (providedIds.length === 0 && request.toolHardness === undefined) {
      return this.fail(this.missingToolsMessage(process));
    }

    if (providedIds.some((id) => !getTool(id)) && request.toolHardness === undefined) {
      return this.fail('That is not a tool you can work with.');
    }

    if (tools.length === 0) {
      return this.fail(this.missingToolsMessage(process));
    }

    for (const requirement of process.requiredTools) {
      const match = tools.find((tool) => tool.category === requirement.category);
      if (!match) {
        return this.fail(this.wrongToolMessage(process, requirement));
      }
      if (match.tier < requirement.minTier) {
        return this.fail(`Your ${match.name} is too crude for this work. You need a sturdier ${requirement.category}.`);
      }
      const missingCapability = (requirement.capabilities ?? []).find((capability) => !match.capabilities.includes(capability));
      if (missingCapability) {
        return this.fail(`Your ${match.name} cannot do this job. You need a ${requirement.category} made for the work.`);
      }
      if (match.hardness < requirement.minHardness) {
        return this.fail(this.softToolMessage(match, requirement.category, process));
      }
    }

    return undefined;
  }

  private checkHardness(process: ProcessDefinition, tools: Tool[]): CraftResult | undefined {
    if (process.workpieceHardness === undefined) return undefined;
    const worker = tools.find((tool) => tool.category === 'pickaxe' || tool.category === 'hammer');
    if (!worker) {
      return this.fail(this.missingToolsMessage(process));
    }

    const needed = process.workpieceHardness;
    const tooSoft = process.hardnessMode === 'exceed' ? worker.hardness <= needed : worker.hardness < needed;
    if (tooSoft) {
      const workpiece = process.inputs[0]?.material ?? 'workpiece';
      return this.fail(
        `Your ${worker.name} glances off the ${materialName(workpiece)}. The ${materialName(workpiece)} is harder than the tool in your hand.`
      );
    }
    return undefined;
  }

  private describeMismatch(inputs: CountedInput[]): string {
    const names = inputs.map((input) => materialName(input.id));
    if (names.length === 1) {
      return `${capitalize(names[0])} alone will not become a useful craft. The recipe is incomplete.`;
    }
    return `${joinNames(names)} will not join into a useful material under these conditions.`;
  }

  private missingMessage(process: ProcessDefinition, missing: string[]): string {
    const missingNames = missing.map((id) => materialName(id));
    if (process.id === 'alloy_bronze') {
      return `${capitalize(missingNames[0])} is missing. Copper and tin must both be in the crucible to make bronze.`;
    }
    if (process.id === 'alloy_steel') {
      return `${capitalize(missingNames[0])} is missing. Iron needs carbon in a hot forge before it can become steel.`;
    }
    return `${capitalize(joinNames(missingNames))} ${missingNames.length === 1 ? 'is' : 'are'} missing. The ${process.name} cannot finish without every ingredient.`;
  }

  private incompatibleMessage(process: ProcessDefinition, extras: string[], inputs: CountedInput[]): string {
    const extraNames = extras.map((id) => materialName(id));
    if (process.kind === 'alloy') {
      return `${capitalize(joinNames(inputs.map((input) => materialName(input.id))))} refuse to become one metal. ${capitalize(joinNames(extraNames))} ${extraNames.length === 1 ? 'does' : 'do'} not belong in this alloy.`;
    }
    return `${capitalize(joinNames(extraNames))} ${extraNames.length === 1 ? 'does' : 'do'} not belong in this ${process.name}.`;
  }

  private tooLittleMessage(process: ProcessDefinition, materialId: string): string {
    if (process.id === 'alloy_bronze') {
      return 'There is too little tin in the mix. Bronze wants a little tin stirred through mostly copper.';
    }
    if (process.id === 'alloy_steel') {
      return 'There is not enough carbon in the fire. The iron stays soft and will not take a steel temper.';
    }
    if (process.id === 'alloy_brass') {
      return 'There is too little zinc. Brass needs a healthy share of zinc with the copper.';
    }
    if (process.id === 'alloy_pewter') {
      return 'There is too little lead. Pewter needs a small measure of lead through the tin.';
    }
    return `There is too little ${materialName(materialId)} for ${process.name}.`;
  }

  private tooMuchMessage(process: ProcessDefinition, materialId: string): string {
    if (process.id === 'alloy_bronze') {
      return 'There is too much tin in the mix. Bronze is mostly copper, with only a little tin.';
    }
    if (process.id === 'alloy_steel') {
      return 'There is too much carbon. The iron turns sooty and brittle, more like crude cast metal than steel.';
    }
    if (process.id === 'alloy_brass') {
      return 'There is too much zinc. The mix fumes and will not settle into sound brass.';
    }
    if (process.id === 'alloy_pewter') {
      return 'There is too much lead. The metal stays dull and slumps instead of holding as pewter.';
    }
    return `There is too much ${materialName(materialId)} for ${process.name}.`;
  }

  private missingHeatMessage(process: ProcessDefinition): string {
    if (process.id === 'alloy_bronze') {
      return 'Copper and tin sit cold and stubborn. They need furnace heat before they will alloy into bronze.';
    }
    if (process.id === 'alloy_steel') {
      return 'Iron and carbon lie cold. Steel only forms when the forge is roaring hot.';
    }
    if (process.kind === 'smelt') {
      return `The ${materialName(process.inputs[0].material)} stays locked in stone. It needs heat to run free.`;
    }
    return `This work needs heat. The ${process.name} will not happen over a cold bench.`;
  }

  private lowHeatMessage(process: ProcessDefinition): string {
    if (process.id === 'alloy_bronze') {
      return 'The fire is too cool. Copper and tin will not marry until the copper runs like water.';
    }
    if (process.id === 'alloy_steel') {
      return 'The heat is too low. Iron and carbon need a fierce forge before they become steel.';
    }
    if (process.id === 'alloy_brass') {
      return 'The fire is too cool for brass. Copper and zinc need a furnace glow before they mix.';
    }
    if (process.id === 'alloy_pewter') {
      return 'The fire is too cool. Tin and lead need a steady melt before they become pewter.';
    }
    return `The fire is too cool for ${process.name}. Raise the heat and try again.`;
  }

  private stationTooCoolMessage(process: ProcessDefinition, stationName: string): string {
    if (process.id === 'alloy_steel') {
      return `A ${stationName} cannot wake steel. Iron and carbon need a forge.`;
    }
    return `A ${stationName} cannot reach the heat this ${process.name} needs.`;
  }

  private wrongStationMessage(process: ProcessDefinition, stationName: string): string {
    if (process.id === 'alloy_steel') {
      return `A ${stationName} is the wrong hearth for steel. Work iron and carbon at a forge.`;
    }
    return `A ${stationName} is the wrong place for ${process.name}.`;
  }

  private missingToolsMessage(process: ProcessDefinition): string {
    const categories = process.requiredTools.map((tool) => tool.category);
    if (process.kind === 'alloy' || process.kind === 'smelt') {
      return `Bare hands will not do. This work needs ${joinNames(categories)} to handle the hot crucible.`;
    }
    if (process.kind === 'mine') {
      return 'You need a pickaxe in hand before the stone will give up its ore.';
    }
    return `You are missing the tools for ${process.name}: ${joinNames(categories)}.`;
  }

  private wrongToolMessage(process: ProcessDefinition, requirement: ProcessToolRequirement): string {
    if (requirement.category === 'tongs') {
      return 'You need tongs to lift the crucible. Bare hands and the wrong tools will not survive this heat.';
    }
    if (requirement.category === 'crucible') {
      return 'There is no crucible to hold the melt. The metal has nowhere to alloy.';
    }
    if (requirement.category === 'pickaxe') {
      return 'You need a pickaxe for this stone. Other tools only scrape the surface.';
    }
    if (requirement.category === 'hammer') {
      return 'You need a hammer to forge this metal. The billet will not move without a proper strike.';
    }
    if (requirement.category === 'mold') {
      return 'There is no mold to receive the pour. The molten metal has nowhere to take shape.';
    }
    if (requirement.category === 'anvil') {
      return 'You need an anvil under the work. The metal cannot be forged on bare ground.';
    }
    return `You need a ${requirement.category} for ${process.name}.`;
  }

  private softToolMessage(tool: Tool, category: string, process: ProcessDefinition): string {
    if (category === 'tongs') {
      return `Your ${tool.name} cannot stand this heat. The tongs soften and fail before the metal is ready.`;
    }
    if (process.kind === 'mine') {
      return `Your ${tool.name} is too soft for this stone. The pick skids and chips instead of biting.`;
    }
    return `Your ${tool.name} is too soft for this work. It bends and skids instead of biting the metal.`;
  }

  private successMessage(process: ProcessDefinition): string {
    if (process.id === 'alloy_bronze') {
      return 'Copper and tin alloyed into bronze under heat.';
    }
    if (process.id === 'alloy_steel') {
      return 'Iron and carbon alloyed into steel in the forge heat.';
    }
    if (process.id === 'alloy_brass') {
      return 'Copper and zinc alloyed into brass under heat.';
    }
    if (process.id === 'alloy_pewter') {
      return 'Tin and lead alloyed into pewter over the fire.';
    }
    const outputName = process.outputs[0]?.item.replace(/_/g, ' ') ?? process.name;
    return `The ${process.name} succeeds. You now have ${outputName}.`;
  }

  private fail(message: string): CraftResult {
    const safe = TECH_JARGON.test(message)
      ? 'The work fails, and the materials refuse to cooperate.'
      : message;
    return { success: false, message: safe };
  }
}

function capitalize(value: string): string {
  return value.length === 0 ? value : value[0].toUpperCase() + value.slice(1);
}

function joinNames(names: string[]): string {
  if (names.length === 0) return 'those materials';
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(', ')}, and ${names[names.length - 1]}`;
}
