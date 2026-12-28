import { describe, expect, it } from 'vitest';
import {
  Dir,
  FactorySimulator,
  FIXED_DT_MS,
  InserterPhase,
} from '../src/systems/Factory';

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

describe('batched tick scaling', () => {
  it('simulates 5000 mixed entities within a frame budget', () => {
    const factory = new FactorySimulator();
    let belts = 0;
    let smelters = 0;
    let inserters = 0;
    let containers = 0;

    // 50 rows of a repeating logistics tile: belt, belt, inserter, smelter, belt.
    for (let y = 0; y < 50; y++) {
      for (let x = 0; x < 100; x++) {
        const lane = x % 5;
        if (lane === 0 || lane === 1 || lane === 4) {
          const id = factory.placeBelt(x, y, Dir.East);
          if (lane === 0) factory.insertIntoBelt(id, y % 2 === 0 ? 'copper_ore' : 'tin_ore', 0);
          belts++;
        } else if (lane === 2) {
          factory.placeInserter(x, y, Dir.East);
          inserters++;
        } else {
          const id = factory.placeSmelter(x, y);
          factory.insertIntoSmelter(id, 'wood', 4);
          smelters++;
        }
      }
    }

    expect(factory.getEntityCount()).toBe(5000);
    expect(belts).toBe(3000);
    expect(inserters).toBe(1000);
    expect(smelters).toBe(1000);
    expect(containers).toBe(0);

    factory.tick(FIXED_DT_MS);
    const warmup = factory.getTickStats();
    expect(warmup.ticksSimulated).toBe(1);

    const samples: number[] = [];
    for (let i = 0; i < 60; i++) {
      const t0 = performance.now();
      factory.step();
      samples.push(performance.now() - t0);
    }
    samples.sort((a, b) => a - b);
    const avg = samples.reduce((s, v) => s + v, 0) / samples.length;
    const p95 = samples[Math.floor(samples.length * 0.95)];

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
        maxTickMs: Number(samples[samples.length - 1].toFixed(3)),
      }),
    );
  });
});
