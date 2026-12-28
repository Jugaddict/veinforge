import type { FactoryProjection } from '../FactoryProjection';
import type { FactoryRenderState } from './factoryRenderState';
import type { I32 } from './typedArrays';

/**
 * Collect live, visible entity IDs from ECS component arrays.
 * The Phaser renderer consumes this list and never allocates per frame.
 */
export function collectVisibleRenderIds(state: FactoryRenderState, outIds: I32): number {
  let visible = 0;
  const n = state.count;
  const cap = outIds.length;
  for (let id = 0; id < n; id++) {
    if (!state.alive[id] || !state.visible[id]) continue;
    if (visible >= cap) break;
    outIds[visible++] = id;
  }
  return visible;
}

/** Sort visible IDs by layer, projection depth, then tile X without allocating. */
export function sortVisibleRenderIds(
  state: FactoryRenderState,
  ids: I32,
  count: number,
  projection: FactoryProjection,
) {
  for (let i = 1; i < count; i++) {
    const id = ids[i];
    const depth = state.layer[id] * 1000 + projection.depth(state.posX[id], state.posY[id]);
    let j = i - 1;
    while (j >= 0) {
      const other = ids[j];
      const otherDepth = state.layer[other] * 1000 + projection.depth(state.posX[other], state.posY[other]);
      if (otherDepth < depth || (otherDepth === depth && state.posX[other] <= state.posX[id])) break;
      ids[j + 1] = other;
      j--;
    }
    ids[j + 1] = id;
  }
}
