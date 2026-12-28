import { describe, expect, it } from 'vitest';
import { CraftingEngine } from '../src/systems/Crafting';
import { useCrafting } from '../src/ui/useCrafting';

const engine = new CraftingEngine();
const jargon = /\b(schema|json|null|undefined|enum|validation|invalid payload|typeerror)\b/i;

const bronzeTools = ['copper_tongs', 'clay_crucible'];
const steelTools = ['iron_tongs', 'clay_crucible'];

function bronzeRequest(overrides: Record<string, unknown> = {}) {
  return {
    inputs: [
      { id: 'copper', quantity: 9 },
      { id: 'tin', quantity: 1 }
    ],
    heat: 1100,
    station: 'furnace',
    tools: bronzeTools,
    ...overrides
  };
}

describe('core alloys', () => {
  it('alloys copper and tin into bronze under furnace heat', () => {
    const result = engine.attempt(bronzeRequest());
    expect(result.success).toBe(true);
    expect(result.output).toBe('bronze');
    expect(result.message).toMatch(/bronze/i);
  });

  it('alloys iron and carbon into steel under high forge heat', () => {
    const result = engine.attempt({
      inputs: [
        { id: 'iron', quantity: 1 },
        { id: 'carbon', quantity: 1 }
      ],
      heat: 1300,
      station: 'forge',
      tools: steelTools
    });
    expect(result.success).toBe(true);
    expect(result.output).toBe('steel');
    expect(result.message).toMatch(/steel/i);
  });

  it('accepts charcoal as the carbon source for steel', () => {
    const result = engine.attempt({
      inputs: [
        { id: 'iron', quantity: 1 },
        { id: 'charcoal', quantity: 1 }
      ],
      heat: 1300,
      station: 'forge',
      tools: steelTools
    });
    expect(result.success).toBe(true);
    expect(result.output).toBe('steel');
  });

  it('alloys copper and zinc into brass', () => {
    const result = engine.attempt({
      inputs: [
        { id: 'copper', quantity: 2 },
        { id: 'zinc', quantity: 1 }
      ],
      heat: 1000,
      station: 'furnace',
      tools: bronzeTools
    });
    expect(result.success).toBe(true);
    expect(result.output).toBe('brass');
  });

  it('alloys tin and lead into pewter over a campfire', () => {
    const result = engine.attempt({
      inputs: [
        { id: 'tin', quantity: 9 },
        { id: 'lead', quantity: 1 }
      ],
      heat: 300,
      station: 'campfire',
      tools: bronzeTools
    });
    expect(result.success).toBe(true);
    expect(result.output).toBe('pewter');
  });

  it('keeps the legacy craft helper working for a counted bronze mix', () => {
    const result = engine.craft(
      ['copper', 'copper', 'copper', 'copper', 'copper', 'copper', 'copper', 'copper', 'copper', 'tin'],
      1100,
      3
    );
    expect(result.success).toBe(true);
    expect(result.output).toBe('bronze');
  });
});

describe('hardness checks', () => {
  it('lets a steel pickaxe bite iron ore', () => {
    const result = engine.attempt({
      inputs: ['iron_ore'],
      tools: ['steel_pickaxe'],
      processId: 'mine_iron_ore'
    });
    expect(result.success).toBe(true);
    expect(result.output).toBe('iron_ore');
  });

  it('fails when a bronze pickaxe is too soft for iron ore', () => {
    const result = engine.attempt({
      inputs: ['iron_ore'],
      tools: ['bronze_pickaxe'],
      processId: 'mine_iron_ore'
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/harder than the tool|glances off|edge chatter/i);
  });

  it('fails when a bronze hammer cannot outmatch a bronze billet', () => {
    const result = engine.attempt({
      inputs: ['bronze'],
      heat: 800,
      station: 'forge',
      tools: ['bronze_hammer', 'stone_anvil'],
      processId: 'forge_bronze_billet'
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/harder than the tool|too soft|glances off|edge chatter/i);
  });

  it('lets a steel hammer forge a bronze billet', () => {
    const result = engine.attempt({
      inputs: ['bronze'],
      heat: 800,
      station: 'forge',
      tools: ['steel_hammer', 'stone_anvil'],
      processId: 'forge_bronze_billet'
    });
    expect(result.success).toBe(true);
  });
});

describe('tool requirements', () => {
  it('fails bronze alloying when no tools are provided', () => {
    const result = engine.attempt(bronzeRequest({ tools: [] }));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/tongs|crucible|bare hands/i);
  });

  it('fails when the wrong tool category is used', () => {
    const result = engine.attempt(bronzeRequest({ tools: ['copper_hammer', 'clay_crucible'] }));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/tongs/i);
  });

  it('fails when tongs are too crude for the work', () => {
    const result = engine.attempt(bronzeRequest({ tools: ['wooden_tongs', 'clay_crucible'] }));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/crude|tongs|soft/i);
  });

  it('fails steel alloying when copper tongs lack the needed tier', () => {
    const result = engine.attempt({
      inputs: [
        { id: 'iron', quantity: 1 },
        { id: 'carbon', quantity: 1 }
      ],
      heat: 1300,
      station: 'forge',
      tools: ['copper_tongs', 'clay_crucible']
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/crude|tongs|sturdier/i);
  });

  it('fails mining when a hammer is used instead of a pickaxe', () => {
    const result = engine.attempt({
      inputs: ['copper_ore'],
      tools: ['copper_hammer'],
      processId: 'mine_copper_ore'
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/pickaxe/i);
  });
});

describe('heat and station checks', () => {
  it('fails bronze when heat is missing', () => {
    const result = engine.attempt(bronzeRequest({ heat: 0, station: undefined }));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/heat|cold|furnace|firebox|heat soak/i);
  });

  it('fails bronze when heat is too low', () => {
    const result = engine.attempt(bronzeRequest({ heat: 800 }));
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/too cool|copper and tin|heat soak|unbonded/i);
  });

  it('fails steel in a furnace that cannot reach forge heat', () => {
    const result = engine.attempt({
      inputs: [
        { id: 'iron', quantity: 1 },
        { id: 'carbon', quantity: 1 }
      ],
      heat: 1200,
      station: 'furnace',
      tools: steelTools
    });
    expect(result.success).toBe(false);
    expect(result.message).toMatch(/forge|furnace|heat/i);
  });
});

describe('failure messages in game language', () => {
  const cases: Array<{ name: string; run: () => ReturnType<CraftingEngine['attempt']>; pattern: RegExp }> = [
    {
      name: 'missing inputs',
      run: () => engine.attempt({ inputs: [] }),
      pattern: /empty|nothing|hopper/i
    },
    {
      name: 'missing tin',
      run: () => engine.attempt(bronzeRequest({ inputs: [{ id: 'copper', quantity: 9 }] })),
      pattern: /tin is missing|copper and tin/i
    },
    {
      name: 'incompatible metals',
      run: () =>
        engine.attempt(
          bronzeRequest({
            inputs: [
              { id: 'copper', quantity: 9 },
              { id: 'tin', quantity: 1 },
              { id: 'iron', quantity: 1 }
            ]
          })
        ),
      pattern: /refuse|does not belong|will not join/i
    },
    {
      name: 'wrong bronze proportions',
      run: () =>
        engine.attempt(
          bronzeRequest({
            inputs: [
              { id: 'copper', quantity: 1 },
              { id: 'tin', quantity: 1 }
            ]
          })
        ),
      pattern: /too much tin/i
    },
    {
      name: 'wrong steel proportions',
      run: () =>
        engine.attempt({
          inputs: [
            { id: 'iron', quantity: 1 },
            { id: 'carbon', quantity: 4 }
          ],
          heat: 1300,
          station: 'forge',
          tools: steelTools
        }),
      pattern: /too much carbon/i
    },
    {
      name: 'unknown material',
      run: () => engine.attempt({ inputs: ['moon_dust'] }),
      pattern: /not workable/i
    }
  ];

  for (const testCase of cases) {
    it(`explains ${testCase.name} without technical jargon`, () => {
      const result = testCase.run();
      expect(result.success).toBe(false);
      expect(result.message).toMatch(testCase.pattern);
      expect(result.message).not.toMatch(jargon);
    });
  }
});

describe('crafting UI hook', () => {
  it('stores the latest player-facing craft result', () => {
    const hook = useCrafting(engine);
    const result = hook.attempt(bronzeRequest());
    expect(result.success).toBe(true);
    expect(hook.lastResult()?.output).toBe('bronze');
    expect(hook.lastResult()?.message).toBe(result.message);
  });
});
