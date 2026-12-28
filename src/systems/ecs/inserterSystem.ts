import type { FactoryWorld } from './FactoryWorld';
import { EntityKind, INSERTER_SWING_TICKS, InserterPhase } from './factoryConstants';

/** Swing inserters, honor filters, and stall cleanly when destinations are full. */
export function inserterSystem(world: FactoryWorld) {
  const c = world.c;
  let w = 0;
  for (let i = 0; i < c.awakeInserterCount; i++) {
    const id = c.awakeInserters[i];
    if (!world.isAlive(id) || c.kind[id] !== EntityKind.Inserter) continue;
    advanceInserter(world, id);
    if (c.insPhase[id] !== InserterPhase.Idle || c.insHeldCount[id] > 0 || world.inserterHasWork(id)) {
      c.awakeInserters[w++] = id;
      c.insAwake[id] = 1;
    } else {
      c.insAwake[id] = 0;
    }
  }
  c.awakeInserterCount = w;

  for (let id = 0; id < world.slotCount; id++) {
    if (!c.alive[id] || c.kind[id] !== EntityKind.Inserter || c.insAwake[id]) continue;
    if (world.inserterHasWork(id)) world.wakeInserter(id);
  }
}

function advanceInserter(world: FactoryWorld, id: number) {
  const c = world.c;
  const phase = c.insPhase[id];
  if (phase === InserterPhase.Idle) {
    if (c.insHeldCount[id] > 0) {
      c.insPhase[id] = InserterPhase.ToDrop;
      c.insSwing[id] = 0;
      return;
    }
    if (!world.inserterCanPickup(id)) return;
    c.insPhase[id] = InserterPhase.ToPickup;
    c.insSwing[id] = 0;
    return;
  }

  if (phase === InserterPhase.ToPickup) {
    c.insSwing[id]++;
    if (c.insSwing[id] < INSERTER_SWING_TICKS) return;
    if (!world.tryPickup(id)) {
      c.insPhase[id] = InserterPhase.Idle;
      c.insSwing[id] = 0;
      return;
    }
    c.insPhase[id] = InserterPhase.ToDrop;
    c.insSwing[id] = 0;
    return;
  }

  if (phase === InserterPhase.ToDrop) {
    c.insSwing[id]++;
    if (c.insSwing[id] < INSERTER_SWING_TICKS) return;
    if (world.tryDrop(id)) {
      c.insPhase[id] = InserterPhase.Idle;
      c.insSwing[id] = 0;
    } else {
      c.insPhase[id] = InserterPhase.WaitDrop;
    }
    return;
  }

  if (phase === InserterPhase.WaitDrop) {
    if (world.tryDrop(id)) {
      c.insPhase[id] = InserterPhase.Idle;
      c.insSwing[id] = 0;
    }
  }
}
