import { tileVisible, type FactoryProjection } from '../FactoryProjection';
import type { FactoryWorld } from './FactoryWorld';
import type { U8, I16 } from './typedArrays';

export interface ViewportBounds {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

/**
 * Pure viewport culling: write visibility flags from camera bounds.
 * Returns the number of live entities marked visible.
 */
export function cullViewportSystem(
  world: FactoryWorld,
  bounds: ViewportBounds,
  projection: FactoryProjection,
): number {
  return cullComponentStores(
    world.slotCount,
    world.c.alive,
    world.c.posX,
    world.c.posY,
    world.c.visible,
    bounds,
    projection,
  );
}

export function cullComponentStores(
  slotCount: number,
  alive: U8,
  posX: I16,
  posY: I16,
  visible: U8,
  bounds: ViewportBounds,
  projection: FactoryProjection,
): number {
  let shown = 0;
  for (let id = 0; id < slotCount; id++) {
    if (!alive[id]) {
      visible[id] = 0;
      continue;
    }
    const onScreen = tileVisible(projection, posX[id], posY[id], bounds.left, bounds.top, bounds.right, bounds.bottom);
    visible[id] = onScreen ? 1 : 0;
    if (onScreen) shown++;
  }
  return shown;
}
