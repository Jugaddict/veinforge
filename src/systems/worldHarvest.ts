import { getItem } from '../data/items';
import { materialName } from '../data/materials';
import { getTool } from '../data/tools';
import {
  getVein,
  resolvePickaxe,
  type VeinDefinition
} from '../data/veins';
import type { ResourceNodeData } from './worldData';

const TECH_JARGON = /\b(schema|json|null|undefined|enum|validation|invalid payload|typeerror)\b/i;

export interface MineCheck {
  ok: boolean;
  message: string;
  toolId?: string;
  veinId: string;
}

function safeMessage(message: string): string {
  return TECH_JARGON.test(message)
    ? 'The strike fails, and the stone keeps its ore.'
    : message;
}

function veinLabel(node: ResourceNodeData, vein?: VeinDefinition): string {
  return vein?.label ?? `${node.kind} vein`;
}

export function evaluateMine(node: ResourceNodeData, toolId?: string | null): MineCheck {
  const vein = getVein(node.veinId);
  const label = veinLabel(node, vein);
  const starterAccessible = node.starterAccessible || vein?.starterAccessible === true;
  const requiredHardness = node.requiredHardness ?? vein?.requiredHardness ?? 0;
  const minToolTier = node.minToolTier ?? vein?.minToolTier ?? 0;
  const pickaxe = resolvePickaxe(toolId);
  const held = toolId ? getTool(toolId) : undefined;

  if (node.remaining <= 0) {
    return {
      ok: false,
      veinId: node.veinId,
      message: safeMessage(`The ${label} is spent. There is no ore left to break free.`)
    };
  }

  if (starterAccessible) {
    return {
      ok: true,
      veinId: node.veinId,
      toolId: pickaxe?.id,
      message: pickaxe
        ? `Your ${pickaxe.name} bites the ${label}.`
        : `You work the ${label} loose with a careful strike.`
    };
  }

  if (!toolId) {
    return {
      ok: false,
      veinId: node.veinId,
      message: safeMessage(`You need a pickaxe in hand before the ${label} will give up its ore.`)
    };
  }

  if (!held) {
    return {
      ok: false,
      veinId: node.veinId,
      message: safeMessage('That is not a tool you can mine with.')
    };
  }

  if (!pickaxe) {
    return {
      ok: false,
      veinId: node.veinId,
      toolId: held.id,
      message: safeMessage(`Your ${held.name} cannot mine this stone. You need a pickaxe for the ${label}.`)
    };
  }

  if (pickaxe.tier < minToolTier) {
    const needed = minToolTier >= 3 ? 'iron or steel' : 'bronze';
    return {
      ok: false,
      veinId: node.veinId,
      toolId: pickaxe.id,
      message: safeMessage(
        `Your ${pickaxe.name} bounces off the ${label}. You need a sturdier ${needed} pickaxe to break this rock.`
      )
    };
  }

  if (pickaxe.hardness < requiredHardness) {
    const oreName = materialName(node.itemId);
    return {
      ok: false,
      veinId: node.veinId,
      toolId: pickaxe.id,
      message: safeMessage(
        `Your ${pickaxe.name} glances off the ${label}. The ${oreName} is harder than the tool in your hand.`
      )
    };
  }

  return {
    ok: true,
    veinId: node.veinId,
    toolId: pickaxe.id,
    message: `Your ${pickaxe.name} bites the ${label}.`
  };
}

export function harvestItemId(node: ResourceNodeData): string {
  if (node.itemId && getItem(node.itemId)) return node.itemId;
  const vein = getVein(node.veinId);
  return vein?.itemId ?? node.itemId;
}

export function describeHarvestSuccess(
  node: ResourceNodeData,
  amount: number,
  remaining: number
): string {
  const itemName = materialName(harvestItemId(node));
  if (remaining <= 0) {
    return `Mined ${amount} ${itemName}. The vein is exhausted.`;
  }
  return `Mined ${amount} ${itemName}. ${remaining} left.`;
}
