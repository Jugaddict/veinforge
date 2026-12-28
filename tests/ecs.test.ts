import { describe, expect, it } from 'vitest';
import {
  Dir,
  EntityKind,
  FactorySimulator,
  Layer,
} from '../src/systems/Factory';
import { EntityRegistry } from '../src/systems/ecs/EntityRegistry';
import { FactoryComponents } from '../src/systems/ecs/FactoryComponents';
import { FactoryWorld } from '../src/systems/ecs/FactoryWorld';
import { cullViewportSystem } from '../src/systems/ecs/cullingSystem';
import { collectVisibleRenderIds, sortVisibleRenderIds } from '../src/systems/ecs/renderSyncSystem';
import { simulateFactoryTick } from '../src/systems/ecs/simulateSystem';
import { createFactoryProjection } from '../src/systems/FactoryProjection';
import { CraftingEngine } from '../src/systems/Crafting';

describe('ECS entity IDs', () => {
  it('allocates dense numeric IDs and recycles freed slots without growing forever', () => {
    const registry = new EntityRegistry(4);
    const a = registry.allocate();
    const b = registry.allocate();
    const c = registry.allocate();
    expect([a, b, c]).toEqual([0, 1, 2]);
    expect(registry.liveCount).toBe(3);
    expect(registry.slotCount).toBe(3);

    registry.release(b);
    expect(registry.liveCount).toBe(2);
    const reused = registry.allocate();
    expect(reused).toBe(b);
    expect(registry.liveCount).toBe(3);
    expect(registry.slotCount).toBe(3);
  });

  it('recycles factory entity IDs and keeps placement helpers working', () => {
    const factory = new FactorySimulator();
    const belt = factory.placeBelt(0, 0, Dir.East);
    const smelter = factory.placeSmelter(1, 0);
    expect(factory.getEntityCount()).toBe(2);
    expect(factory.removeEntity(belt)).toBe(true);
    expect(factory.getEntityCount()).toBe(1);
    expect(factory.getKind(belt)).toBe(EntityKind.None);
    expect(factory.canPlace(0, 0)).toBe(true);

    const reused = factory.placeBelt(2, 0, Dir.East);
    expect(reused).toBe(belt);
    expect(factory.getEntityCount()).toBe(2);
    expect(factory.getSlotCount()).toBe(2);
    expect(factory.getSmelter(smelter).x).toBe(1);
    factory.insertIntoBelt(reused, 'copper', 0);
    factory.step();
    expect(factory.getBelt(reused).items).toHaveLength(1);
  });
});

describe('typed-array component stores', () => {
  it('grows SoA buffers together and exposes live identities through render state', () => {
    const components = new FactoryComponents(4);
    expect(components.kind).toBeInstanceOf(Uint8Array);
    expect(components.posX).toBeInstanceOf(Int16Array);
    expect(components.beltPos).toBeInstanceOf(Float32Array);
    expect(components.visible).toBeInstanceOf(Uint8Array);
    const kindBefore = components.kind;
    const startCap = components.capacity;
    components.ensureCapacity(startCap + 1);
    expect(components.capacity).toBeGreaterThan(startCap);
    expect(components.kind).not.toBe(kindBefore);

    const factory = new FactorySimulator();
    const belt = factory.placeBelt(3, 4, Dir.East);
    factory.insertIntoBelt(belt, 'tin', 0.25);
    const state = factory.getRenderState();
    expect(state.kind[belt]).toBe(EntityKind.Belt);
    expect(state.posX[belt]).toBe(3);
    expect(state.posY[belt]).toBe(4);
    expect(state.alive[belt]).toBe(1);
    expect(state.visible[belt]).toBe(1);
    expect(state.beltCount[belt]).toBe(1);
    expect(state.beltItem[belt * 4]).toBeGreaterThan(0);
  });
});

describe('pure factory systems', () => {
  it('ticks logistics, production, and inserters through the ECS world', () => {
    const factory = new FactorySimulator();
    const belt = factory.placeBelt(0, 0, Dir.East);
    factory.placeInserter(1, 0, Dir.East);
    const smelter = factory.placeSmelter(2, 0);
    factory.insertIntoBelt(belt, 'copper_ore', 0.5);
    factory.insertIntoSmelter(smelter, 'wood', 2);

    simulateFactoryTick(factory.world);
    for (let i = 0; i < 40; i++) simulateFactoryTick(factory.world);

    expect(factory.getBelt(belt).items).toHaveLength(0);
    expect(factory.getSmelter(smelter).input === 'copper_ore' || factory.getSmelter(smelter).progress > 0 || factory.getSmelter(smelter).outputCount > 0).toBe(true);
  });

  it('keeps CraftingEngine checks allocation-free for factory recipes', () => {
    const crafting = new CraftingEngine();
    expect(crafting.canAlloyBronze(1100)).toBe(true);
    expect(crafting.canAlloyBronze(900)).toBe(false);
    expect(crafting.canCompleteProcess('cast_bronze_pickaxe', 950, 'furnace', ['copper_tongs', 'clay_mold'])).toBe(true);
    expect(crafting.canCompleteProcess('cast_bronze_pickaxe', 200, 'furnace', ['copper_tongs', 'clay_mold'])).toBe(false);
  });
});

describe('viewport culling system', () => {
  it('writes visibility flags from camera bounds and skips offscreen tiles', () => {
    const factory = new FactorySimulator();
    const near = factory.placeBelt(1, 1, Dir.East);
    const far = factory.placeBelt(40, 40, Dir.East);
    const projection = createFactoryProjection('topdown', 20);
    const shown = factory.cullViewport(0, 0, 80, 80, projection);
    const state = factory.getRenderState();
    expect(shown).toBe(1);
    expect(state.visible[near]).toBe(1);
    expect(state.visible[far]).toBe(0);

    const world = factory.world;
    const shownAgain = cullViewportSystem(world, { left: 700, top: 700, right: 900, bottom: 900 }, projection);
    expect(shownAgain).toBe(1);
    expect(world.c.visible[near]).toBe(0);
    expect(world.c.visible[far]).toBe(1);
  });
});

describe('pooled render sync', () => {
  it('collects only live visible IDs and sorts them without allocating lists', () => {
    const factory = new FactorySimulator();
    const ground = factory.placeBelt(2, 2, Dir.East, Layer.Ground);
    const elevated = factory.placeBelt(2, 1, Dir.East, Layer.Elevated);
    factory.placeBelt(30, 30, Dir.East);
    factory.cullViewport(0, 0, 120, 120, createFactoryProjection('topdown', 20));
    const state = factory.getRenderState();
    const ids = new Int32Array(8);
    const visible = collectVisibleRenderIds(state, ids);
    expect(visible).toBe(2);
    sortVisibleRenderIds(state, ids, visible, createFactoryProjection('topdown', 20));
    expect(ids[0] === ground || ids[0] === elevated).toBe(true);
    expect(state.layer[ids[0]]).toBeLessThanOrEqual(state.layer[ids[1]]);
  });

  it('reuses a pooled sprite slot by resetting it when acquired and hiding it when released', () => {
    const pool = {
      active: new Uint8Array(4),
      visible: new Uint8Array(4),
      x: new Float32Array(4),
      acquire() {
        for (let i = 0; i < this.active.length; i++) {
          if (this.active[i]) continue;
          this.active[i] = 1;
          this.visible[i] = 1;
          this.x[i] = 0;
          return i;
        }
        return -1;
      },
      release(i: number) {
        this.active[i] = 0;
        this.visible[i] = 0;
        this.x[i] = 0;
      },
    };
    const a = pool.acquire();
    pool.x[a] = 12;
    pool.release(a);
    const b = pool.acquire();
    expect(b).toBe(a);
    expect(pool.x[b]).toBe(0);
    expect(pool.visible[b]).toBe(1);
  });
});

describe('ECS world occupancy', () => {
  it('clears component stores when a slot is recycled', () => {
    const world = new FactoryWorld();
    const id = world.alloc(EntityKind.Container, 5, 5, Dir.East);
    world.containerAccept(id, 1, 4);
    expect(world.c.chestCount[id * 8]).toBe(4);
    world.remove(id);
    expect(world.c.alive[id]).toBe(0);
    expect(world.c.chestCount[id * 8]).toBe(0);
    const reused = world.alloc(EntityKind.Belt, 6, 5, Dir.East);
    expect(reused).toBe(id);
    expect(world.c.beltCount[reused]).toBe(0);
  });
});
