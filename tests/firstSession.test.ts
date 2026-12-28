import { describe, expect, it } from 'vitest';
import { CraftingEngine } from '../src/systems/Crafting';
import { CraftingSession } from '../src/systems/CraftingSession';
import { FirstSession } from '../src/systems/FirstSession';
import { Inventory } from '../src/systems/Inventory';
import { ClaimStations } from '../src/systems/StationPlacement';
import { Workshop } from '../src/systems/Workshop';
import { evaluateMine } from '../src/systems/worldHarvest';
import { generateWorldData } from '../src/systems/worldData';

describe('first-session objective state machine', () => {
  it('advances salvage, mine, place furnace, then heat craft in order', () => {
    const session = new FirstSession();
    expect(session.currentStep()).toBe('salvage_pod');
    expect(session.snapshot().steps[0]?.active).toBe(true);

    expect(session.noteSalvage('wood_crate', true)).toBe(false);
    expect(session.currentStep()).toBe('salvage_pod');
    expect(session.noteSalvage('drop_pod', true)).toBe(true);
    expect(session.currentStep()).toBe('mine_vein');

    expect(session.noteMine('iron', true)).toBe(false);
    expect(session.noteMine('copper', true)).toBe(true);
    expect(session.currentStep()).toBe('place_furnace');

    expect(session.noteFurnacePlaced(false)).toBe(false);
    expect(session.noteFurnacePlaced(true)).toBe(true);
    expect(session.currentStep()).toBe('heat_craft');

    expect(session.noteCraft('build_furnace', true)).toBe(false);
    expect(session.noteCraft('smelt_copper', false)).toBe(false);
    expect(session.noteCraft('alloy_bronze', true)).toBe(true);
    expect(session.currentStep()).toBe('complete');
    expect(session.isComplete()).toBe(true);
    expect(session.snapshot().steps.every((step) => step.done)).toBe(true);
  });

  it('keeps later flags without skipping the active guided step', () => {
    const session = new FirstSession();
    session.noteMine('tin', true);
    session.noteFurnacePlaced(true);
    expect(session.currentStep()).toBe('salvage_pod');
    session.noteSalvage('drop_pod', true);
    expect(session.currentStep()).toBe('heat_craft');
  });

  it('resets the claim hook for a new world', () => {
    const session = new FirstSession();
    session.noteSalvage('drop_pod', true);
    session.reset();
    expect(session.currentStep()).toBe('salvage_pod');
    expect(session.snapshot().hint).toMatch(/wreck|salvage|E/i);
  });
});

describe('hotbar equip, placement, and slot-backed loop', () => {
  it('puts the stone pickaxe on hotbar slot 1 and drives the mining tool from the selected slot', () => {
    const bag = Inventory.starter();
    expect(bag.getSelectedHotbarIndex()).toBe(0);
    expect(bag.getHeldSlot()?.id).toBe('stone_pickaxe');
    expect(bag.miningToolId()).toBe('stone_pickaxe');

    bag.selectHotbar(4);
    expect(bag.getHeldSlot()?.id).toBe('wood');
    expect(bag.miningToolId()).toBeNull();

    bag.selectHotbar(0);
    expect(bag.miningToolId()).toBe('stone_pickaxe');
  });

  it('checks Mohs hardness from the equipped hotbar pickaxe', () => {
    const world = generateWorldData(42);
    const deep = world.nodes.find((node) => node.veinId === 'deep_copper' || node.veinId === 'deep_iron');
    const bag = Inventory.starter();
    bag.selectHotbar(0);
    expect(deep).toBeDefined();
    const glance = evaluateMine(deep!, bag.miningToolId());
    expect(glance.ok).toBe(false);
    expect(glance.message).toMatch(/pickaxe|harder|glances|bounces/i);

    bag.addTool('bronze_pickaxe');
    const bronzeSlot = bag.getSlots().findIndex((slot) => slot?.id === 'bronze_pickaxe');
    expect(bronzeSlot).toBeGreaterThanOrEqual(0);
    if (bronzeSlot < 8) bag.selectHotbar(bronzeSlot);
    else bag.equip('bronze_pickaxe');
    expect(bag.getActiveTool()?.id).toBe('bronze_pickaxe');
  });

  it('places a crafted furnace from the bag onto the claim and unlocks heat work', () => {
    const inventory = Inventory.starter();
    const workshop = Workshop.starter();
    const session = new CraftingSession(new CraftingEngine(), inventory, workshop);
    const claim = new ClaimStations();
    const hook = new FirstSession();

    workshop.select('workbench');
    expect(session.craft('build_furnace').success).toBe(true);
    expect(inventory.count('furnace')).toBe(1);
    expect(workshop.owns('furnace')).toBe(false);

    const furnaceSlot = inventory.getSlots().findIndex((slot) => slot?.id === 'furnace');
    expect(furnaceSlot).toBeGreaterThanOrEqual(0);
    if (furnaceSlot < 8) inventory.selectHotbar(furnaceSlot);
    else {
      const emptyHotbar = inventory.getSlots().slice(0, 8).findIndex((slot) => !slot);
      if (emptyHotbar >= 0) inventory.moveSlot(furnaceSlot, emptyHotbar);
      inventory.selectHotbar(inventory.getSlots().findIndex((slot) => slot?.id === 'furnace'));
    }
    expect(inventory.getHeldSlot()?.id).toBe('furnace');

    const placed = claim.placeFromInventory(inventory, workshop, 'furnace', 40, 40, 36, 38, false);
    expect(placed.ok).toBe(true);
    expect(inventory.count('furnace')).toBe(0);
    expect(workshop.owns('furnace')).toBe(true);
    expect(workshop.getSelectedId()).toBe('furnace');
    expect(hook.noteFurnacePlaced(placed.ok)).toBe(true);
  });

  it('refuses a far or blocked furnace footing without consuming the kit', () => {
    const inventory = new Inventory();
    const workshop = Workshop.starter();
    const claim = new ClaimStations();
    inventory.add('furnace', 1);

    const far = claim.placeFromInventory(inventory, workshop, 'furnace', 200, 200, 0, 0, false);
    expect(far.ok).toBe(false);
    expect(inventory.count('furnace')).toBe(1);

    const blocked = claim.placeFromInventory(inventory, workshop, 'furnace', 10, 10, 8, 8, true);
    expect(blocked.ok).toBe(false);
    expect(inventory.count('furnace')).toBe(1);
    expect(workshop.owns('furnace')).toBe(false);
  });

  it('lands mined ore and heat-crafted outputs in inventory slots', () => {
    const inventory = Inventory.starter();
    const workshop = Workshop.starter();
    const session = new CraftingSession(new CraftingEngine(), inventory, workshop);
    const hook = new FirstSession();

    inventory.add('copper_ore', 1);
    expect(inventory.getSlots().some((slot) => slot?.id === 'copper_ore' && slot.quantity >= 1)).toBe(true);
    hook.noteMine('copper', true);

    inventory.add('copper', 9);
    inventory.add('tin', 1);
    inventory.add('charcoal', 2);
    workshop.unlock('furnace');
    workshop.select('furnace');
    expect(workshop.addFuel(inventory, 'charcoal').success).toBe(true);

    const smelt = session.craft('smelt_copper');
    expect(smelt.success).toBe(true);
    expect(inventory.getSlots().some((slot) => slot?.id === 'copper')).toBe(true);

    expect(workshop.addFuel(inventory, 'charcoal').success).toBe(true);
    const bronze = session.craft('alloy_bronze');
    expect(bronze.success).toBe(true);
    expect(inventory.count('bronze')).toBe(1);
    expect(hook.noteCraft(bronze.processId, bronze.success)).toBe(true);
  });
});
