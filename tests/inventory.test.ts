import { describe, expect, it } from 'vitest';
import { CraftingEngine } from '../src/systems/Crafting';
import { CraftingSession } from '../src/systems/CraftingSession';
import { Inventory } from '../src/systems/Inventory';
import { Mining } from '../src/systems/Mining';
import { Workshop } from '../src/systems/Workshop';
import { getTool } from '../src/data/tools';
import { useCrafting } from '../src/ui/useCrafting';

const jargon = /\b(schema|json|null|undefined|enum|validation|invalid payload|typeerror)\b/i;

function setup(options: { starter?: boolean } = {}) {
  const engine = new CraftingEngine();
  const inventory = options.starter === false ? new Inventory() : Inventory.starter();
  const workshop = Workshop.starter();
  const session = new CraftingSession(engine, inventory, workshop);
  return { engine, inventory, workshop, session };
}

function stockBronzeKit(inventory: Inventory, workshop: Workshop) {
  inventory.add('copper', 9);
  inventory.add('tin', 1);
  inventory.add('charcoal', 2);
  workshop.unlock('furnace');
  workshop.select('furnace');
}

describe('inventory-backed crafting', () => {
  it('consumes inputs and adds bronze on a successful alloy', () => {
    const { inventory, workshop, session } = setup();
    stockBronzeKit(inventory, workshop);
    expect(workshop.addFuel(inventory, 'charcoal').success).toBe(true);

    const beforeCharcoal = inventory.count('charcoal');
    const result = session.craft('alloy_bronze');

    expect(result.success).toBe(true);
    expect(result.output).toBe('bronze');
    expect(inventory.count('copper')).toBe(0);
    expect(inventory.count('tin')).toBe(0);
    expect(inventory.count('bronze')).toBe(1);
    expect(inventory.count('charcoal')).toBe(beforeCharcoal);
    expect(workshop.getCharges()).toBe(0);
  });

  it('consumes nothing when bronze fails for missing tin', () => {
    const { inventory, workshop, session } = setup();
    inventory.add('copper', 9);
    inventory.add('charcoal', 1);
    workshop.unlock('furnace');
    workshop.select('furnace');
    workshop.addFuel(inventory, 'charcoal');

    const snapshot = inventory.snapshot();
    const charges = workshop.getCharges();
    const result = session.craft('alloy_bronze');

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/tin|bag|hopper/i);
    expect(result.message).not.toMatch(jargon);
    expect(inventory.snapshot()).toEqual(snapshot);
    expect(workshop.getCharges()).toBe(charges);
    expect(inventory.count('bronze')).toBe(0);
  });

  it('consumes nothing when the alloy fails for low heat', () => {
    const { inventory, workshop, session } = setup();
    stockBronzeKit(inventory, workshop);
    inventory.add('wood', 1);
    workshop.addFuel(inventory, 'wood');

    const copper = inventory.count('copper');
    const tin = inventory.count('tin');
    const result = session.craft('alloy_bronze');

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/cool|heat|copper and tin|heat soak|unbonded|firebox/i);
    expect(inventory.count('copper')).toBe(copper);
    expect(inventory.count('tin')).toBe(tin);
    expect(inventory.count('bronze')).toBe(0);
    expect(workshop.getCharges()).toBe(1);
  });

  it('adds smelted copper to the bag and removes ore on success', () => {
    const { inventory, workshop, session } = setup();
    inventory.add('copper_ore', 1);
    inventory.add('charcoal', 1);
    workshop.unlock('furnace');
    workshop.select('furnace');
    workshop.addFuel(inventory, 'charcoal');

    const result = session.craft('smelt_copper');
    expect(result.success).toBe(true);
    expect(inventory.count('copper_ore')).toBe(0);
    expect(inventory.count('copper')).toBe(1);
  });
});

describe('fuel and station heat gating', () => {
  it('keeps a furnace cold until fuel is fed', () => {
    const { inventory, workshop, session } = setup();
    stockBronzeKit(inventory, workshop);

    expect(workshop.heat()).toBe(0);
    const result = session.craft('alloy_bronze');
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/cold|fuel|heat|firebox|under-fueled/i);
    expect(inventory.count('copper')).toBe(9);
    expect(inventory.count('bronze')).toBe(0);
  });

  it('caps wood heat on a campfire and refuses furnace work there', () => {
    const { inventory, workshop, session } = setup();
    inventory.add('tin_ore', 1);
    inventory.add('copper', 9);
    inventory.add('tin', 1);
    workshop.select('campfire');
    workshop.addFuel(inventory, 'wood');

    expect(workshop.heat()).toBe(550);
    const tin = session.craft('smelt_tin');
    expect(tin.success).toBe(true);
    expect(inventory.count('tin')).toBe(2);

    workshop.addFuel(inventory, 'wood');
    const bronze = session.craft('alloy_bronze');
    expect(bronze.success).toBe(false);
    expect(bronze.message).toMatch(/campfire|heat|furnace|cool|station/i);
    expect(inventory.count('copper')).toBe(9);
  });

  it('lets charcoal drive furnace heat high enough for copper and bronze', () => {
    const { workshop, inventory } = setup();
    workshop.unlock('furnace');
    workshop.select('furnace');
    inventory.add('charcoal', 1);
    workshop.addFuel(inventory, 'charcoal');
    expect(workshop.heat()).toBe(1100);
  });

  it('needs coal on a forge before steel can form', () => {
    const { inventory, workshop, session } = setup();
    inventory.add('iron', 1);
    inventory.add('charcoal', 2);
    inventory.add('coal', 1);
    inventory.addTool('iron_tongs');
    workshop.unlock('furnace');
    workshop.unlock('forge');

    workshop.select('furnace');
    workshop.addFuel(inventory, 'charcoal');
    const furnaceSteel = session.craft('alloy_steel');
    expect(furnaceSteel.success).toBe(false);
    expect(furnaceSteel.message).toMatch(/forge|furnace|heat/i);
    expect(inventory.count('iron')).toBe(1);
    expect(inventory.count('steel')).toBe(0);

    workshop.select('forge');
    workshop.addFuel(inventory, 'charcoal');
    expect(workshop.heat()).toBe(1100);
    const coolForge = session.craft('alloy_steel');
    expect(coolForge.success).toBe(false);
    expect(inventory.count('iron')).toBe(1);

    while (workshop.getCharges() > 0) {
      expect(session.craft('make_charcoal').success).toBe(true);
    }
    workshop.addFuel(inventory, 'coal');
    expect(workshop.heat()).toBe(1400);
    const steel = session.craft('alloy_steel');
    expect(steel.success).toBe(true);
    expect(inventory.count('steel')).toBe(1);
    expect(inventory.count('iron')).toBe(0);
  });

  it('refuses to feed fuel to a workbench', () => {
    const { inventory, workshop } = setup();
    workshop.select('workbench');
    const result = workshop.addFuel(inventory, 'wood');
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/no fire/i);
    expect(inventory.count('wood')).toBe(10);
  });
});

describe('tool crafting and hardness progression', () => {
  it('crafts a bronze pickaxe into the bag without consuming the mold or tongs', () => {
    const { inventory, workshop, session } = setup();
    inventory.addTool('stone_anvil');
    inventory.add('bronze', 1);
    inventory.add('charcoal', 1);
    workshop.unlock('furnace');
    workshop.select('furnace');
    workshop.addFuel(inventory, 'charcoal');

    const result = session.craft('cast_bronze_pickaxe');
    expect(result.success).toBe(true);
    expect(inventory.count('bronze')).toBe(0);
    expect(inventory.count('bronze_pickaxe')).toBe(1);
    expect(inventory.count('clay_mold')).toBe(1);
    expect(inventory.count('copper_tongs')).toBe(1);
    expect(inventory.equip('bronze_pickaxe')).toBe(true);
    expect(inventory.getActiveTool()?.hardness).toBe(4);
  });

  it('builds a furnace from bag stone and clay, then unlocks it', () => {
    const { inventory, workshop, session } = setup();
    workshop.select('workbench');
    const result = session.craft('build_furnace');
    expect(result.success).toBe(true);
    expect(workshop.owns('furnace')).toBe(true);
    expect(inventory.count('stone')).toBe(4);
    expect(inventory.count('clay')).toBe(2);
    expect(workshop.select('furnace').success).toBe(true);
  });

  it('raises mining hardness from stone to bronze to steel', () => {
    const mining = new Mining();
    const stone = getTool('stone_pickaxe');
    const bronze = getTool('bronze_pickaxe');
    const steel = getTool('steel_pickaxe');

    expect(mining.check('copper', stone).success).toBe(true);
    expect(mining.check('iron', bronze).success).toBe(false);
    expect(mining.check('iron', bronze).message).toMatch(/glances off|harder than the tool|edge chatter/i);
    expect(mining.check('iron', steel).success).toBe(true);
  });
});

describe('mining hardness checks', () => {
  it('refuses to mine with no tool or the wrong tool', () => {
    const mining = new Mining();
    expect(mining.check('copper').success).toBe(false);
    expect(mining.check('copper').message).toMatch(/pickaxe/i);
    expect(mining.check('copper', getTool('copper_hammer')).message).toMatch(/pickaxe/i);
  });

  it('lets a copper pickaxe take copper ore and tin, then adds ore only after a successful harvest', () => {
    const { inventory, session } = setup({ starter: false });
    inventory.addTool('copper_pickaxe');
    inventory.equip('copper_pickaxe');

    let harvested = 0;
    const result = session.mine('copper', () => {
      harvested = 3;
      return { ok: true, kind: 'copper', amount: 1, message: 'Mined 1 copper. 2 left.' };
    });

    expect(result.success).toBe(true);
    expect(harvested).toBe(3);
    expect(inventory.count('copper_ore')).toBe(1);
  });

  it('does not harvest or add ore when the equipped pickaxe glances off iron', () => {
    const { inventory, session } = setup({ starter: false });
    inventory.addTool('bronze_pickaxe');
    inventory.equip('bronze_pickaxe');

    let harvestCalls = 0;
    const result = session.mine('iron', () => {
      harvestCalls += 1;
      return { ok: true, kind: 'iron', amount: 1, message: 'should not harvest' };
    });

    expect(result.success).toBe(false);
    expect(result.message).toMatch(/glances off|harder than the tool|edge chatter/i);
    expect(result.message).not.toMatch(jargon);
    expect(harvestCalls).toBe(0);
    expect(inventory.count('iron_ore')).toBe(0);
  });

  it('wires inventory crafting through the UI hook', () => {
    const { engine, inventory, workshop } = setup();
    stockBronzeKit(inventory, workshop);
    workshop.addFuel(inventory, 'charcoal');
    const hook = useCrafting(engine, inventory, workshop);
    const result = hook.craftProcess('alloy_bronze');
    expect(result.success).toBe(true);
    expect(hook.lastResult()?.output).toBe('bronze');
    expect(inventory.count('bronze')).toBe(1);
  });
});
