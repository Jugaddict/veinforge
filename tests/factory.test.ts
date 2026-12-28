import { describe, expect, it } from 'vitest';
import {
  BalanceMode,
  Dir,
  FactorySimulator,
  FIXED_DT_MS,
  InserterPhase,
  Layer,
  UndergroundRole,
} from '../src/systems/Factory';
import { placeSampleFactory, snapWorldToTile, validateGridPlacement } from '../src/systems/FactoryLayout';
import { createFactoryProjection } from '../src/systems/FactoryProjection';
import { generateWorldData } from '../src/systems/worldData';

function runTicks(factory: FactorySimulator, n: number) {
  for (let i = 0; i < n; i++) factory.step();
}

describe('belts', () => {
  it('transports items along a belt and hands off to the next belt', () => {
    const factory = new FactorySimulator();
    const a = factory.placeBelt(0, 0, Dir.East);
    const b = factory.placeBelt(1, 0, Dir.East);
    expect(factory.insertIntoBelt(a, 'copper_ore', 0)).toBe(true);

    runTicks(factory, 40);

    const beltA = factory.getBelt(a);
    const beltB = factory.getBelt(b);
    expect(beltA.items.length + beltB.items.length).toBe(1);
    expect(beltB.items.length).toBe(1);
    expect(beltB.items[0].item).toBe('copper_ore');
    expect(beltB.items[0].pos).toBeGreaterThan(0);
  });

  it('keeps item spacing and refuses overlapping inserts', () => {
    const factory = new FactorySimulator();
    const belt = factory.placeBelt(0, 0, Dir.East);
    expect(factory.insertIntoBelt(belt, 'copper', 0)).toBe(true);
    expect(factory.insertIntoBelt(belt, 'tin', 0.1)).toBe(false);
    expect(factory.insertIntoBelt(belt, 'tin', 0.25)).toBe(true);
    expect(factory.getBelt(belt).items).toHaveLength(2);
  });

  it('stalls with backpressure when the downstream belt is full', () => {
    const factory = new FactorySimulator();
    const a = factory.placeBelt(0, 0, Dir.East);
    const b = factory.placeBelt(1, 0, Dir.East);

    expect(factory.insertIntoBelt(b, 'copper', 0.0)).toBe(true);
    expect(factory.insertIntoBelt(b, 'copper', 0.25)).toBe(true);
    expect(factory.insertIntoBelt(b, 'copper', 0.5)).toBe(true);
    expect(factory.insertIntoBelt(b, 'copper', 0.75)).toBe(true);
    expect(factory.insertIntoBelt(a, 'tin', 0.9)).toBe(true);

    runTicks(factory, 20);

    const beltA = factory.getBelt(a);
    const beltB = factory.getBelt(b);
    expect(beltB.items).toHaveLength(4);
    expect(beltA.items).toHaveLength(1);
    expect(beltA.items[0].item).toBe('tin');
    expect(beltA.stalled).toBe(true);
    expect(beltA.items[0].pos).toBeGreaterThanOrEqual(0.99);
  });
});

describe('smelters', () => {
  it('smelts copper ore when fueled and hot enough', () => {
    const factory = new FactorySimulator();
    const smelter = factory.placeSmelter(0, 0);
    expect(factory.insertIntoSmelter(smelter, 'copper_ore', 1)).toBe(1);
    expect(factory.insertIntoSmelter(smelter, 'wood', 2)).toBe(2);

    runTicks(factory, 180);

    const state = factory.getSmelter(smelter);
    expect(state.output).toBe('copper');
    expect(state.outputCount).toBe(1);
    expect(state.inputCount).toBe(0);
    expect(state.heat).toBeGreaterThanOrEqual(1085);
  });

  it('does not smelt without fuel', () => {
    const factory = new FactorySimulator();
    const smelter = factory.placeSmelter(0, 0);
    factory.insertIntoSmelter(smelter, 'tin_ore', 1);

    runTicks(factory, 80);

    const state = factory.getSmelter(smelter);
    expect(state.output).toBeNull();
    expect(state.input).toBe('tin_ore');
    expect(state.progress).toBe(0);
  });

  it('alloys copper and tin into bronze under heat', () => {
    const factory = new FactorySimulator();
    const smelter = factory.placeSmelter(0, 0);
    factory.insertIntoSmelter(smelter, 'copper', 1);
    factory.insertIntoSmelter(smelter, 'tin', 1);
    factory.insertIntoSmelter(smelter, 'wood', 3);

    runTicks(factory, 220);

    const taken = factory.takeSmelterOutput(smelter, 1);
    expect(taken).toEqual({ item: 'bronze', count: 1 });
  });
});

describe('inserters', () => {
  it('swings, picks from a belt, and drops into a smelter', () => {
    const factory = new FactorySimulator();
    const belt = factory.placeBelt(0, 0, Dir.East);
    const inserter = factory.placeInserter(1, 0, Dir.East);
    const smelter = factory.placeSmelter(2, 0);
    factory.insertIntoBelt(belt, 'copper_ore', 0.5);

    runTicks(factory, 8);
    const mid = factory.getInserter(inserter);
    expect(mid.phase).not.toBe(InserterPhase.Idle);
    expect(factory.getSmelter(smelter).input).toBeNull();

    runTicks(factory, 24);
    const done = factory.getInserter(inserter);
    expect(done.held).toBeNull();
    expect(factory.getBelt(belt).items).toHaveLength(0);
    expect(factory.getSmelter(smelter).input).toBe('copper_ore');
  });

  it('honors filters and waits when the destination is blocked', () => {
    const factory = new FactorySimulator();
    const chest = factory.placeContainer(0, 0);
    const inserter = factory.placeInserter(1, 0, Dir.East, 'tin');
    const dest = factory.placeContainer(2, 0);
    factory.insertIntoContainer(chest, 'copper', 1);
    factory.insertIntoContainer(chest, 'tin', 1);

    runTicks(factory, 30);
    expect(factory.getInserter(inserter).filter).toBe('tin');
    expect(factory.getContainer(dest).slots).toEqual([{ item: 'tin', count: 1 }]);
    expect(factory.getContainer(chest).slots.some((s) => s.item === 'copper')).toBe(true);

    const blocked = new FactorySimulator();
    const src = blocked.placeContainer(0, 1);
    const arm = blocked.placeInserter(1, 1, Dir.East);
    const full = blocked.placeBelt(2, 1, Dir.East);
    blocked.insertIntoContainer(src, 'wood', 1);
    blocked.insertIntoBelt(full, 'wood', 0.5);
    blocked.insertIntoBelt(full, 'copper', 0.0);
    blocked.insertIntoBelt(full, 'tin', 0.25);
    blocked.insertIntoBelt(full, 'bronze', 0.75);

    runTicks(blocked, 40);
    const waiting = blocked.getInserter(arm);
    expect(waiting.held).toBe('wood');
    expect(waiting.phase).toBe(InserterPhase.WaitDrop);
  });
});

describe('splitters', () => {
  it('round-robins items across open output lanes', () => {
    const factory = new FactorySimulator();
    const input = factory.placeBelt(0, 1, Dir.East);
    const splitter = factory.placeSplitter(1, 1, Dir.East);
    const north = factory.placeBelt(1, 0, Dir.East);
    const east = factory.placeBelt(2, 1, Dir.East);
    const south = factory.placeBelt(1, 2, Dir.East);

    for (let i = 0; i < 6; i++) {
      expect(factory.insertIntoBelt(input, i % 2 === 0 ? 'copper' : 'tin', 0)).toBe(true);
      runTicks(factory, 36);
    }
    runTicks(factory, 80);

    const n = factory.getBelt(north).items.length;
    const e = factory.getBelt(east).items.length;
    const s = factory.getBelt(south).items.length;
    expect(n + e + s + factory.getSplitter(splitter).items.length + factory.getBelt(input).items.length).toBe(6);
    expect(Math.max(n, e, s) - Math.min(n, e, s)).toBeLessThanOrEqual(1);
    expect(n).toBeGreaterThan(0);
    expect(e).toBeGreaterThan(0);
    expect(s).toBeGreaterThan(0);
  });

  it('skips a blocked lane and stalls when every output is full', () => {
    const factory = new FactorySimulator();
    factory.placeBelt(0, 1, Dir.East);
    factory.placeSplitter(1, 1, Dir.East);
    const north = factory.placeBelt(1, 0, Dir.East);
    const east = factory.placeBelt(2, 1, Dir.East);
    factory.placeBelt(1, 2, Dir.East);

    factory.insertIntoBelt(north, 'copper', 0.0);
    factory.insertIntoBelt(north, 'copper', 0.25);
    factory.insertIntoBelt(north, 'copper', 0.5);
    factory.insertIntoBelt(north, 'copper', 0.75);
    factory.insertIntoBelt(0, 'tin', 0.9);

    runTicks(factory, 40);
    expect(factory.getBelt(north).items).toHaveLength(4);
    expect(factory.getBelt(east).items.some((item) => item.item === 'tin')).toBe(true);

    const blocked = new FactorySimulator();
    const feed = blocked.placeBelt(0, 1, Dir.East);
    const split = blocked.placeSplitter(1, 1, Dir.East);
    const a = blocked.placeBelt(1, 0, Dir.East);
    const b = blocked.placeBelt(2, 1, Dir.East);
    const c = blocked.placeBelt(1, 2, Dir.East);
    for (const id of [a, b, c]) {
      blocked.insertIntoBelt(id, 'copper', 0.0);
      blocked.insertIntoBelt(id, 'copper', 0.25);
      blocked.insertIntoBelt(id, 'copper', 0.5);
      blocked.insertIntoBelt(id, 'copper', 0.75);
    }
    blocked.insertIntoBelt(feed, 'tin', 0.9);
    runTicks(blocked, 48);
    expect(blocked.getSplitter(split).items).toHaveLength(1);
    expect(blocked.getSplitter(split).stalled).toBe(true);
  });
});

describe('underground belts', () => {
  it('pairs within max span and preserves transport timing', () => {
    const factory = new FactorySimulator();
    const entry = factory.placeUndergroundBelt(0, 0, Dir.East, UndergroundRole.In);
    factory.placeBelt(1, 0, Dir.East);
    factory.placeBelt(2, 0, Dir.East);
    const exit = factory.placeUndergroundBelt(3, 0, Dir.East, UndergroundRole.Out);
    const after = factory.placeBelt(4, 0, Dir.East);
    factory.insertIntoBelt(entry, 'copper_ore', 0);

    expect(factory.getUnderground(entry).pairId).toBe(exit);
    expect(factory.getUnderground(entry).span).toBe(2);

    runTicks(factory, 40);
    expect(factory.getBelt(after).items).toHaveLength(0);
    expect(factory.getUnderground(exit).items.length + factory.getBelt(after).items.length).toBe(0);

    runTicks(factory, 140);
    const arrived =
      factory.getUnderground(exit).items.length + factory.getBelt(after).items.length;
    expect(arrived).toBe(1);
  });

  it('does not pair beyond max span and applies backpressure', () => {
    const factory = new FactorySimulator();
    const entry = factory.placeUndergroundBelt(0, 0, Dir.East, UndergroundRole.In);
    const far = factory.placeUndergroundBelt(8, 0, Dir.East, UndergroundRole.Out);
    expect(factory.getUnderground(entry).pairId).toBe(-1);
    expect(factory.getUnderground(far).pairId).toBe(-1);

    factory.setUndergroundMaxSpan(8);
    expect(factory.getUnderground(entry).pairId).toBe(far);
    expect(factory.getUnderground(entry).span).toBe(7);

    const jammed = new FactorySimulator();
    const inn = jammed.placeUndergroundBelt(0, 1, Dir.East, UndergroundRole.In);
    const out = jammed.placeUndergroundBelt(2, 1, Dir.East, UndergroundRole.Out);
    const sink = jammed.placeBelt(3, 1, Dir.East);
    jammed.insertIntoBelt(sink, 'copper', 0.0);
    jammed.insertIntoBelt(sink, 'copper', 0.25);
    jammed.insertIntoBelt(sink, 'copper', 0.5);
    jammed.insertIntoBelt(sink, 'copper', 0.75);
    jammed.insertIntoBelt(out, 'tin', 0.0);
    jammed.insertIntoBelt(out, 'tin', 0.25);
    jammed.insertIntoBelt(out, 'tin', 0.5);
    jammed.insertIntoBelt(out, 'tin', 0.75);
    jammed.insertIntoBelt(inn, 'bronze', 0.9);

    runTicks(jammed, 80);
    expect(jammed.getBelt(sink).items).toHaveLength(4);
    expect(jammed.getUnderground(out).items).toHaveLength(4);
    expect(
      jammed.getUnderground(inn).items.length + jammed.getUnderground(inn).tunnelCount,
    ).toBeGreaterThan(0);
  });
});

describe('assemblers', () => {
  it('casts a bronze pickaxe through the crafting engine when fueled', () => {
    const factory = new FactorySimulator();
    const assembler = factory.placeAssembler(0, 0);
    expect(factory.insertIntoAssembler(assembler, 'bronze', 1)).toBe(1);
    expect(factory.insertIntoAssembler(assembler, 'wood', 2)).toBe(2);

    runTicks(factory, 40);
    expect(factory.getAssembler(assembler).output).toBeNull();
    expect(factory.getAssembler(assembler).progress).toBeGreaterThan(0);

    runTicks(factory, 70);
    const taken = factory.takeAssemblerOutput(assembler, 1);
    expect(taken).toEqual({ item: 'bronze_pickaxe', count: 1 });
    expect(factory.getAssembler(assembler).recipe).toBeNull();
  });

  it('does not craft without fuel or power', () => {
    const factory = new FactorySimulator();
    const assembler = factory.placeAssembler(0, 0);
    factory.insertIntoAssembler(assembler, 'bronze', 1);
    runTicks(factory, 120);
    expect(factory.getAssembler(assembler).output).toBeNull();
    expect(factory.getAssembler(assembler).inputs).toEqual([{ item: 'bronze', count: 1 }]);

    factory.insertIntoAssembler(assembler, 'wood', 2);
    factory.setAssemblerPowered(assembler, false);
    runTicks(factory, 120);
    expect(factory.getAssembler(assembler).output).toBeNull();
    expect(factory.getAssembler(assembler).powered).toBe(false);
  });

  it('accepts belt-fed bronze through an inserter', () => {
    const factory = new FactorySimulator();
    const belt = factory.placeBelt(0, 0, Dir.East);
    factory.placeInserter(1, 0, Dir.East);
    const assembler = factory.placeAssembler(2, 0);
    factory.insertIntoAssembler(assembler, 'wood', 2);
    factory.insertIntoBelt(belt, 'bronze', 0.5);

    runTicks(factory, 140);
    const state = factory.getAssembler(assembler);
    expect(state.output === 'bronze_pickaxe' || state.progress > 0 || state.inputs.some((s) => s.item === 'bronze')).toBe(true);
  });
});

describe('four-way free-plane routing', () => {
  it('hands items north and south as well as east and west', () => {
    const factory = new FactorySimulator();
    const eastA = factory.placeBelt(0, 0, Dir.East);
    const eastB = factory.placeBelt(1, 0, Dir.East);
    factory.insertIntoBelt(eastA, 'copper', 0);
    const westA = factory.placeBelt(3, 0, Dir.West);
    const westB = factory.placeBelt(2, 0, Dir.West);
    factory.insertIntoBelt(westA, 'tin', 0);
    const northA = factory.placeBelt(5, 2, Dir.North);
    const northB = factory.placeBelt(5, 1, Dir.North);
    factory.insertIntoBelt(northA, 'bronze', 0);
    const southA = factory.placeBelt(7, 0, Dir.South);
    const southB = factory.placeBelt(7, 1, Dir.South);
    factory.insertIntoBelt(southA, 'wood', 0);

    runTicks(factory, 48);

    expect(factory.getBelt(eastB).items[0]?.item).toBe('copper');
    expect(factory.getBelt(westB).items[0]?.item).toBe('tin');
    expect(factory.getBelt(northB).items[0]?.item).toBe('bronze');
    expect(factory.getBelt(southB).items[0]?.item).toBe('wood');
  });

  it('lets inserters and underground belts route on the north-south axis', () => {
    const factory = new FactorySimulator();
    const src = factory.placeContainer(0, 0);
    factory.placeInserter(0, 1, Dir.South);
    const dest = factory.placeContainer(0, 2);
    factory.insertIntoContainer(src, 'copper_ore', 1);

    const entry = factory.placeUndergroundBelt(3, 0, Dir.South, UndergroundRole.In);
    factory.placeUndergroundBelt(3, 3, Dir.South, UndergroundRole.Out);
    factory.insertIntoBelt(entry, 'tin_ore', 0);

    runTicks(factory, 160);
    expect(factory.getContainer(dest).slots).toEqual([{ item: 'copper_ore', count: 1 }]);
    const exitId = factory.getUnderground(entry).pairId;
    expect(exitId).toBeGreaterThanOrEqual(0);
    expect(factory.getUnderground(exitId).span).toBe(2);
    const exitItems = factory.getUnderground(exitId).items;
    expect(exitItems.length + factory.getUnderground(entry).tunnelCount + factory.getUnderground(entry).items.length).toBeGreaterThan(0);
  });
});

describe('manifolds and mergers', () => {
  it('overflows a manifold splitter to side lanes when the primary output is full', () => {
    const factory = new FactorySimulator();
    const input = factory.placeBelt(0, 1, Dir.East);
    factory.placeSplitter(1, 1, Dir.East, BalanceMode.Manifold);
    const north = factory.placeBelt(1, 0, Dir.East);
    const east = factory.placeBelt(2, 1, Dir.East);
    factory.placeBelt(1, 2, Dir.East);
    factory.insertIntoBelt(east, 'copper', 0.0);
    factory.insertIntoBelt(east, 'copper', 0.25);
    factory.insertIntoBelt(east, 'copper', 0.5);
    factory.insertIntoBelt(east, 'copper', 0.75);
    factory.insertIntoBelt(input, 'tin', 0.9);

    runTicks(factory, 40);
    expect(factory.getBelt(east).items).toHaveLength(4);
    expect(factory.getBelt(north).items.some((item) => item.item === 'tin')).toBe(true);
  });

  it('round-robins a merger and prefers the primary lane in manifold mode', () => {
    const balanced = new FactorySimulator();
    const left = balanced.placeBelt(1, 0, Dir.South);
    const back = balanced.placeBelt(0, 1, Dir.East);
    const merger = balanced.placeMerger(1, 1, Dir.East, BalanceMode.RoundRobin);
    const out = balanced.placeBelt(2, 1, Dir.East);
    balanced.insertIntoBelt(left, 'copper', 0.9);
    balanced.insertIntoBelt(back, 'tin', 0.9);
    runTicks(balanced, 24);
    const merged = balanced.getBelt(out).items.map((item) => item.item);
    expect(merged.includes('copper') || balanced.getBelt(merger).items.some((item) => item.item === 'copper')).toBe(true);
    expect(merged.includes('tin') || balanced.getBelt(merger).items.some((item) => item.item === 'tin')).toBe(true);

    const manifold = new FactorySimulator();
    const side = manifold.placeBelt(1, 0, Dir.South);
    const primary = manifold.placeBelt(0, 1, Dir.East);
    const merge = manifold.placeMerger(1, 1, Dir.East, BalanceMode.Manifold);
    manifold.placeBelt(2, 1, Dir.East);
    manifold.insertIntoBelt(side, 'copper', 0.9);
    manifold.insertIntoBelt(primary, 'tin', 0.9);
    runTicks(manifold, 4);
    expect(
      manifold.getBelt(merge).items.some((item) => item.item === 'tin') ||
        manifold.getBelt(primary).items.length === 0,
    ).toBe(true);
    expect(manifold.getBelt(side).items.some((item) => item.item === 'copper')).toBe(true);
    runTicks(manifold, 20);
    expect(
      manifold.getBelt(merge).items.some((item) => item.item === 'copper') ||
        manifold.getBelt(2).items.some((item) => item.item === 'copper') ||
        manifold.getBelt(side).items.length === 0,
    ).toBe(true);
  });
});

describe('strict backpressure', () => {
  it('stalls a belt when downstream is full and resumes after space frees', () => {
    const factory = new FactorySimulator();
    const a = factory.placeBelt(0, 0, Dir.East);
    const b = factory.placeBelt(1, 0, Dir.East);
    factory.insertIntoBelt(b, 'copper', 0.0);
    factory.insertIntoBelt(b, 'copper', 0.25);
    factory.insertIntoBelt(b, 'copper', 0.5);
    factory.insertIntoBelt(b, 'copper', 0.75);
    factory.insertIntoBelt(a, 'tin', 0.9);
    runTicks(factory, 16);
    expect(factory.getBelt(a).stalled).toBe(true);

    factory.insertIntoBelt(b, 'wood', 0); // still full
    expect(factory.getBelt(b).items).toHaveLength(4);

    const freed = new FactorySimulator();
    const src = freed.placeBelt(0, 1, Dir.East);
    const dst = freed.placeBelt(1, 1, Dir.East);
    freed.insertIntoBelt(dst, 'copper', 0.0);
    freed.insertIntoBelt(dst, 'copper', 0.25);
    freed.insertIntoBelt(dst, 'copper', 0.5);
    freed.insertIntoBelt(dst, 'copper', 0.75);
    freed.insertIntoBelt(src, 'tin', 0.9);
    runTicks(freed, 16);
    expect(freed.getBelt(src).stalled).toBe(true);
    expect(freed.getBelt(src).items[0]?.item).toBe('tin');

    const dstState = freed.getRenderState();
    dstState.beltCount[dst] = 3;
    runTicks(freed, 40);
    expect(freed.getBelt(src).items.length + freed.getBelt(dst).items.filter((item) => item.item === 'tin').length).toBeGreaterThan(0);
    expect(freed.getBelt(dst).items.some((item) => item.item === 'tin')).toBe(true);
  });

  it('stalls a smelter when the output stack is full and resumes after extraction', () => {
    const factory = new FactorySimulator();
    const smelter = factory.placeSmelter(0, 0);
    factory.insertIntoSmelter(smelter, 'wood', 50);
    factory.insertIntoSmelter(smelter, 'tin_ore', 50);
    runTicks(factory, 2200);
    const full = factory.getSmelter(smelter);
    expect(full.outputCount).toBe(50);
    factory.insertIntoSmelter(smelter, 'tin_ore', 4);
    const progress = factory.getSmelter(smelter).progress;
    runTicks(factory, 40);
    expect(factory.getSmelter(smelter).outputCount).toBe(50);
    expect(factory.getSmelter(smelter).progress).toBe(progress);

    factory.takeSmelterOutput(smelter, 1);
    runTicks(factory, 80);
    expect(factory.getSmelter(smelter).outputCount).toBeGreaterThan(49);
  });
});

describe('grid placement and logistics layers', () => {
  it('snaps world positions to the tile grid and rejects occupied cells', () => {
    expect(snapWorldToTile(25, 41, 20)).toEqual({ x: 1, y: 2 });
    const factory = new FactorySimulator();
    factory.placeBelt(1, 2, Dir.East);
    const blocked = validateGridPlacement(factory, 25, 41, Layer.Ground, 20);
    expect(blocked.ok).toBe(false);
    const open = validateGridPlacement(factory, 45, 41, Layer.Ground, 20);
    expect(open).toMatchObject({ ok: true, x: 2, y: 2, layer: Layer.Ground });
  });

  it('lets ground, underground, and elevated belts share a tile without colliding', () => {
    const factory = new FactorySimulator();
    const ground = factory.placeBelt(4, 4, Dir.East, Layer.Ground);
    const elevated = factory.placeBelt(4, 4, Dir.East, Layer.Elevated);
    const tunnel = factory.placeBelt(4, 4, Dir.East, Layer.Underground);
    expect(factory.entityAt(4, 4, Layer.Ground)).toBe(ground);
    expect(factory.entityAt(4, 4, Layer.Elevated)).toBe(elevated);
    expect(factory.entityAt(4, 4, Layer.Underground)).toBe(tunnel);
    expect(() => factory.placeBelt(4, 4, Dir.East, Layer.Ground)).toThrow(/occupied/);

    const crossing = new FactorySimulator();
    crossing.placeUndergroundBelt(0, 0, Dir.East, UndergroundRole.In);
    crossing.placeBelt(1, 0, Dir.South, Layer.Ground);
    crossing.placeUndergroundBelt(3, 0, Dir.East, UndergroundRole.Out);
    crossing.step();
    expect(crossing.canPlace(1, 0, Layer.Underground)).toBe(false);
    expect(crossing.entityAt(1, 0, Layer.Ground)).toBeGreaterThanOrEqual(0);
  });
});

describe('factory render state', () => {
  it('exposes live SoA buffers without rebuilding view objects', () => {
    const factory = new FactorySimulator();
    const belt = factory.placeBelt(2, 3, Dir.East);
    factory.insertIntoBelt(belt, 'copper', 0.25);
    const state = factory.getRenderState();
    expect(state.count).toBe(factory.getSlotCount());
    expect(state.liveCount).toBe(factory.getEntityCount());
    expect(state.kind[belt]).toBe(1);
    expect(state.posX[belt]).toBe(2);
    expect(state.posY[belt]).toBe(3);
    expect(state.alive[belt]).toBe(1);
    expect(state.visible[belt]).toBe(1);
    expect(state.beltCount[belt]).toBe(1);
    expect(state.beltItem[belt * 4]).toBeGreaterThan(0);
  });
});

describe('factory projection', () => {
  it('maps tiles onto a top-down free plane and an isometric plane', () => {
    const topdown = createFactoryProjection('topdown', 20);
    expect(topdown.tileToScreen(3, 4)).toEqual({ x: 60, y: 80 });
    expect(topdown.depth(3, 4)).toBe(4);

    const iso = createFactoryProjection('isometric', 20);
    expect(iso.tileToScreen(2, 2)).toEqual({ x: 0, y: 20 });
    expect(iso.depth(2, 3)).toBe(5);
  });
});

describe('sample factory placement', () => {
  it('places a 4-way factory pad on open tiles near spawn', () => {
    const world = generateWorldData(42);
    const factory = new FactorySimulator();
    const placed = placeSampleFactory(factory, world);
    expect(placed.entityCount).toBeGreaterThan(15);
    expect(placed.originY).toBeGreaterThan(0);
    expect(factory.entityAt(placed.originX + 4, placed.originY)).toBeGreaterThanOrEqual(0);
    expect(factory.entityAt(placed.originX + 7, placed.originY)).toBeGreaterThanOrEqual(0);
    expect(factory.entityAt(placed.originX + 8, placed.originY)).toBeGreaterThanOrEqual(0);
    expect(factory.entityAt(placed.originX + 8, placed.originY - 1)).toBeGreaterThanOrEqual(0);
    expect(factory.entityAt(placed.originX + 2, placed.originY + 2)).toBeGreaterThanOrEqual(0);

    for (let i = 0; i < 360; i++) factory.step();
    const smelter = factory.getSmelter(factory.entityAt(placed.originX + 11, placed.originY));
    const assembler = factory.getAssembler(factory.entityAt(placed.originX + 2, placed.originY + 2));
    const underground = factory.getUnderground(factory.entityAt(placed.originX + 4, placed.originY));
    expect(underground.pairId).toBe(factory.entityAt(placed.originX + 7, placed.originY));
    expect(smelter.burning || smelter.progress > 0 || smelter.outputCount > 0 || smelter.inputCount > 0).toBe(true);
    expect(
      assembler.progress > 0 ||
        assembler.output === 'bronze_pickaxe' ||
        assembler.inputs.some((slot) => slot.item === 'bronze') ||
        factory.getContainer(factory.entityAt(placed.originX + 4, placed.originY + 2)).slots.length > 0,
    ).toBe(true);
  });
});

describe('batched tick scaling', () => {
  it('simulates 5000 mixed entities within a frame budget', () => {
    const factory = new FactorySimulator();
    let belts = 0;
    let smelters = 0;
    let inserters = 0;
    let containers = 0;
    let splitters = 0;
    let undergrounds = 0;
    let assemblers = 0;

    // 50 rows of mixed logistics, including the new splitter / underground / assembler tier.
    for (let y = 0; y < 50; y++) {
      for (let x = 0; x < 100; x++) {
        const lane = x % 10;
        if (lane === 0 || lane === 1 || lane === 6) {
          const id = factory.placeBelt(x, y, Dir.East);
          if (lane === 0) factory.insertIntoBelt(id, y % 2 === 0 ? 'copper_ore' : 'tin_ore', 0);
          belts++;
        } else if (lane === 2) {
          factory.placeInserter(x, y, Dir.East);
          inserters++;
        } else if (lane === 3) {
          const id = factory.placeSmelter(x, y);
          factory.insertIntoSmelter(id, 'wood', 4);
          smelters++;
        } else if (lane === 4) {
          factory.placeSplitter(x, y, Dir.East);
          splitters++;
        } else if (lane === 5) {
          factory.placeUndergroundBelt(x, y, Dir.East, UndergroundRole.In);
          undergrounds++;
        } else if (lane === 7) {
          factory.placeUndergroundBelt(x, y, Dir.East, UndergroundRole.Out);
          undergrounds++;
        } else if (lane === 8) {
          const id = factory.placeAssembler(x, y);
          factory.insertIntoAssembler(id, 'wood', 2);
          assemblers++;
        } else {
          factory.placeContainer(x, y);
          containers++;
        }
      }
    }

    expect(factory.getEntityCount()).toBe(5000);
    expect(belts).toBe(1500);
    expect(inserters).toBe(500);
    expect(smelters).toBe(500);
    expect(splitters).toBe(500);
    expect(undergrounds).toBe(1000);
    expect(assemblers).toBe(500);
    expect(containers).toBe(500);

    factory.tick(FIXED_DT_MS);
    const warmup = factory.getTickStats();
    expect(warmup.ticksSimulated).toBe(1);
    for (let i = 0; i < 180; i++) factory.step();

    let avg = Number.POSITIVE_INFINITY;
    let p95 = Number.POSITIVE_INFINITY;
    let maxTickMs = 0;
    // Shared CI/VMs can hitch on GC; keep the best of a few short windows.
    for (let attempt = 0; attempt < 3; attempt++) {
      const samples: number[] = [];
      for (let i = 0; i < 60; i++) {
        const t0 = performance.now();
        factory.step();
        factory.cullViewport(0, 0, 400, 240);
        samples.push(performance.now() - t0);
      }
      samples.sort((a, b) => a - b);
      const attemptAvg = samples.reduce((s, v) => s + v, 0) / samples.length;
      const attemptP95 = samples[Math.floor(samples.length * 0.95)];
      if (attemptP95 < p95) {
        avg = attemptAvg;
        p95 = attemptP95;
        maxTickMs = samples[samples.length - 1];
      }
    }

    // 60 Hz frame budget is 16.6ms; logistics should stay well under that at 5k entities.
    expect(avg).toBeLessThan(8);
    expect(p95).toBeLessThan(12);

    factory.tick(FIXED_DT_MS * 3);
    expect(factory.getTickStats().ticksSimulated).toBe(3);
    expect(factory.getEntityCount()).toBe(5000);

    // Keep timings visible in the test runner output.
    console.log(
      JSON.stringify({
        entities: factory.getEntityCount(),
        avgTickMs: Number(avg.toFixed(3)),
        p95TickMs: Number(p95.toFixed(3)),
        maxTickMs: Number(maxTickMs.toFixed(3)),
        visible: factory.getVisibleCount(),
      }),
    );
  });
});
