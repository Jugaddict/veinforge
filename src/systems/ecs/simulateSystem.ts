import type { FactoryWorld } from './FactoryWorld';
import { backpressureSystem } from './backpressureSystem';
import { inserterSystem } from './inserterSystem';
import { logisticsSystem, mergerSystem, undergroundSystem } from './logisticsSystem';
import { productionSystem } from './productionSystem';
import { topologySystem } from './topologySystem';

/** Deterministic factory tick: topology, logistics, production, inserters, backpressure. */
export function simulateFactoryTick(world: FactoryWorld) {
  topologySystem(world);
  undergroundSystem(world);
  logisticsSystem(world);
  mergerSystem(world);
  productionSystem(world);
  inserterSystem(world);
  backpressureSystem(world);
}
