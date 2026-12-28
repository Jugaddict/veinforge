import { describe, expect, it } from 'vitest';
import {
  DEFAULT_FREE_ROAM_CONFIG,
  createFreeRoamState,
  inRange2d,
  stepFreeRoam
} from '../src/systems/freeRoam';
import { generateWorldData } from '../src/systems/worldData';


describe('top-down free roam', () => {
  it('moves on both X and Y without gravity or jump', () => {
    let state = createFreeRoamState();
    state = stepFreeRoam(state, { moveX: 1, moveY: -1, sprint: false, crouch: false }, 200);
    expect(state.vx).toBeGreaterThan(0);
    expect(state.vy).toBeLessThan(0);
    expect(Math.hypot(state.vx, state.vy)).toBeLessThanOrEqual(DEFAULT_FREE_ROAM_CONFIG.walkSpeed + 1);
  });

  it('uses 2D distance for station and vein reach', () => {
    expect(inRange2d(0, 0, 30, 40, 50)).toBe(true);
    expect(inRange2d(0, 0, 30, 40, 49)).toBe(false);
  });

  it('builds a free-roam map with spawn-centered starter veins', () => {
    const world = generateWorldData(42);
    expect(world.rows).toBeGreaterThan(30);
    expect(world.spawn.tileY).toBeGreaterThan(8);
    expect(world.cols).toBeGreaterThan(30);
    const starter = world.nodes.filter((node) => node.richness === 'starter');
    expect(starter.length).toBeGreaterThanOrEqual(2);
    for (const node of starter) {
      expect(Math.hypot(node.tileX - world.spawn.tileX, node.tileY - world.spawn.tileY)).toBeLessThanOrEqual(16);
    }
  });
});
