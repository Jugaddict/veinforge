import { describe, expect, it } from 'vitest';
import { getItem } from '../src/data/items';
import { tools } from '../src/data/tools';
import { getVein, veinCatalog } from '../src/data/veins';
import { evaluateMine } from '../src/systems/worldHarvest';
import {
  INTERACT_SALVAGE_MASK,
  INTERACT_VEIN_MASK,
  WorldEntityKind,
  WorldEntityStore,
  cullWorldEntities,
  findNearestWorldEntity
} from '../src/systems/worldEcs';
import {
  BIOME_THRESHOLDS,
  FBM_CONFIG,
  WORLD_COLS,
  WORLD_ROWS,
  TileId,
  buildCollisionRects,
  generateWorldData,
  hashSeed,
  isBlockedTile,
  worldFingerprint
} from '../src/systems/worldData';

const jargon = /\b(schema|json|null|undefined|enum|validation|invalid payload|typeerror)\b/i;

function distFromSpawn(tileX: number, tileY: number, spawn: { tileX: number; tileY: number }): number {
  return Math.hypot(tileX - spawn.tileX, tileY - spawn.tileY);
}

describe('world generation determinism', () => {
  it('rebuilds the same 2D world for the same numeric or string seed', () => {
    expect(worldFingerprint(generateWorldData(42))).toBe(worldFingerprint(generateWorldData(42)));
    expect(worldFingerprint(generateWorldData('veinforge-alpha'))).toBe(
      worldFingerprint(generateWorldData('veinforge-alpha'))
    );
    expect(generateWorldData('veinforge-alpha').seed).toBe(generateWorldData(hashSeed('veinforge-alpha')).seed);
  });

  it('builds distinct worlds for distinct seeds', () => {
    expect(worldFingerprint(generateWorldData(42))).not.toBe(worldFingerprint(generateWorldData(99)));
    expect(worldFingerprint(generateWorldData('veinforge-alpha'))).not.toBe(worldFingerprint(generateWorldData(42)));
  });

  it('keeps a square free-roam grid with biome variety', () => {
    const world = generateWorldData(42);
    expect(world.cols).toBe(WORLD_COLS);
    expect(world.rows).toBe(WORLD_ROWS);
    expect(world.tiles).toHaveLength(WORLD_ROWS);
    expect(world.tiles[0]).toHaveLength(WORLD_COLS);
    const biomes = new Set(world.biomes.flat());
    expect(biomes.has('meadow')).toBe(true);
    expect(biomes.has('highland') || biomes.has('wetland') || biomes.has('forest')).toBe(true);
    expect(biomes.size).toBeGreaterThanOrEqual(3);
    expect(new Set(world.tiles.flat()).size).toBeGreaterThanOrEqual(5);
    expect(world.cols).toBeGreaterThanOrEqual(128);
    expect(FBM_CONFIG.elevation.octaves).toBeGreaterThanOrEqual(4);
    expect(FBM_CONFIG.elevation.octaves).toBeLessThanOrEqual(6);
    expect(FBM_CONFIG.moisture.octaves).toBeGreaterThanOrEqual(2);
    expect(FBM_CONFIG.moisture.octaves).toBeLessThanOrEqual(4);
    expect(FBM_CONFIG.lacunarity).toBe(2);
    expect(FBM_CONFIG.gain).toBe(0.5);
    expect(FBM_CONFIG.veinCenters.octaves).toBe(2);
    expect(BIOME_THRESHOLDS.highlandElevation).toBeGreaterThan(BIOME_THRESHOLDS.wetlandElevation);
  });
});

describe('2D free-roam terrain', () => {
  it('places water, obstacles, and a walkable spawn clearing', () => {
    const world = generateWorldData(42);
    const flat = world.tiles.flat();
    expect(flat.includes(TileId.Water)).toBe(true);
    expect(flat.some((tile) => tile === TileId.Boulder || tile === TileId.Cliff)).toBe(true);
    expect(isBlockedTile(world.tiles[world.spawn.tileY]![world.spawn.tileX]!)).toBe(false);
    expect(buildCollisionRects(world).length).toBeGreaterThan(4);
  });

  it('lets the player leave spawn in every cardinal direction on open ground', () => {
    const world = generateWorldData(42);
    const { tileX, tileY } = world.spawn;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      expect(isBlockedTile(world.tiles[tileY + dy]![tileX + dx]!)).toBe(false);
    }
  });
});

describe('data-driven veins and item contracts', () => {
  it('emits catalog item IDs for every node and salvage drop', () => {
    const world = generateWorldData(42);
    expect(veinCatalog.length).toBeGreaterThanOrEqual(6);
    for (const node of world.nodes) {
      const vein = getVein(node.veinId);
      expect(vein).toBeDefined();
      expect(node.itemId).toBe(vein?.itemId);
      expect(getItem(node.itemId)).toBeDefined();
      expect(isBlockedTile(world.tiles[node.tileY]![node.tileX]!)).toBe(false);
    }
    for (const prop of world.salvage) {
      expect(Object.keys(prop.yields).length).toBeGreaterThan(0);
      for (const itemId of Object.keys(prop.yields)) {
        expect(getItem(itemId), `salvage ${prop.id} yielded unknown item ${itemId}`).toBeDefined();
      }
    }
  });

  it('places starter, standard, and harder vein tiers radiating from spawn', () => {
    const world = generateWorldData(42);
    expect(world.nodes.some((node) => node.veinId === 'starter_copper')).toBe(true);
    expect(world.nodes.some((node) => node.veinId === 'starter_tin')).toBe(true);
    expect(world.nodes.some((node) => node.veinId === 'surface_copper')).toBe(true);
    expect(world.nodes.some((node) => node.veinId === 'deep_copper')).toBe(true);
    expect(world.nodes.some((node) => node.veinId === 'deep_tin')).toBe(true);
    expect(world.nodes.some((node) => node.kind === 'coal')).toBe(true);
    expect(world.nodes.some((node) => node.richness === 'rich')).toBe(true);

    const starter = world.nodes.filter((node) => node.richness === 'starter');
    const rich = world.nodes.filter((node) => node.richness === 'rich');
    const starterAvg = starter.reduce((sum, node) => sum + distFromSpawn(node.tileX, node.tileY, world.spawn), 0) / starter.length;
    const richAvg = rich.reduce((sum, node) => sum + distFromSpawn(node.tileX, node.tileY, world.spawn), 0) / rich.length;
    expect(richAvg).toBeGreaterThan(starterAvg);
  });

  it('clusters copper and tin veins instead of scattering isolated nodes', () => {
    const world = generateWorldData(42);
    const clustered = (kind: 'copper' | 'tin') => {
      const nodes = world.nodes.filter((node) => node.kind === kind);
      return nodes.some((node) =>
        nodes.some((other) => other.id !== node.id && Math.hypot(other.tileX - node.tileX, other.tileY - node.tileY) <= 6)
      );
    };
    expect(clustered('copper')).toBe(true);
    expect(clustered('tin')).toBe(true);
  });
});

describe('world entity SoA ECS', () => {
  it('loads veins, salvage, and the drop-pod into typed component arrays', () => {
    const world = generateWorldData(42);
    const store = new WorldEntityStore();
    store.loadWorld(world);
    expect(store.count).toBe(world.nodes.length + world.salvage.length + world.decorations.length + world.landmarks.length);
    expect(store.nodeIndexById.size).toBe(world.nodes.length);
    expect([...store.kind.slice(0, store.count)].includes(WorldEntityKind.DropPod)).toBe(true);
    expect([...store.kind.slice(0, store.count)].includes(WorldEntityKind.Vein)).toBe(true);
  });

  it('culls offscreen entities and finds the nearest vein without allocating hit objects', () => {
    const world = generateWorldData(42);
    const store = new WorldEntityStore();
    store.loadWorld(world);
    const copper = world.nodes.find((node) => node.kind === 'copper' && node.richness === 'starter')!;
    const stats = cullWorldEntities(store, {
      left: copper.x - 40,
      top: copper.y - 40,
      right: copper.x + 40,
      bottom: copper.y + 40
    });
    expect(stats.visible).toBeGreaterThan(0);
    expect(stats.culled).toBeGreaterThan(0);
    const hit = findNearestWorldEntity(store, copper.x, copper.y, 8, INTERACT_VEIN_MASK);
    expect(hit).toBeDefined();
    expect(store.ids[hit!.id]).toBe(copper.id);
    const wreck = world.salvage.find((prop) => prop.kind === 'drop_pod')!;
    const salvageHit = findNearestWorldEntity(store, wreck.x, wreck.y, 8, INTERACT_SALVAGE_MASK);
    expect(store.ids[salvageHit!.id]).toBe(wreck.id);
  });
});

describe('first-session spawn guarantees', () => {
  it('keeps spawn walkable with a nearby drop-pod wreck and starter copper/tin on many seeds', () => {
    for (const seed of [1, 7, 42, 99, 'veinforge-alpha', 'drop-pod-check']) {
      const world = generateWorldData(seed);
      expect(isBlockedTile(world.tiles[world.spawn.tileY]![world.spawn.tileX]!)).toBe(false);
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
        expect(isBlockedTile(world.tiles[world.spawn.tileY + dy]![world.spawn.tileX + dx]!)).toBe(false);
      }
      const wreck = world.salvage.find((prop) => prop.kind === 'drop_pod');
      expect(wreck, `seed ${seed} missing drop-pod wreck`).toBeDefined();
      expect(distFromSpawn(wreck!.tileX, wreck!.tileY, world.spawn)).toBeLessThanOrEqual(5);
      expect(wreck!.yields.wood).toBeGreaterThan(0);
      expect(world.landmarks.some((landmark) => landmark.kind === 'drop_pod')).toBe(true);
      const copper = world.nodes.find((node) => node.kind === 'copper' && node.richness === 'starter');
      const tin = world.nodes.find((node) => node.kind === 'tin' && node.richness === 'starter');
      expect(copper, `seed ${seed} missing starter copper`).toBeDefined();
      expect(tin, `seed ${seed} missing starter tin`).toBeDefined();
      expect(distFromSpawn(copper!.tileX, copper!.tileY, world.spawn)).toBeLessThanOrEqual(8);
      expect(distFromSpawn(tin!.tileX, tin!.tileY, world.spawn)).toBeLessThanOrEqual(8);
      expect(evaluateMine(copper!, null).ok).toBe(true);
      expect(evaluateMine(tin!, null).ok).toBe(true);
    }
  });
});

describe('starter accessibility', () => {
  it('keeps starter copper and tin near spawn and harvestable without a bronze pickaxe', () => {
    const world = generateWorldData(42);
    const starters = world.nodes.filter((node) => node.richness === 'starter');
    expect(starters.some((node) => node.kind === 'copper')).toBe(true);
    expect(starters.some((node) => node.kind === 'tin')).toBe(true);
    for (const node of starters) {
      expect(distFromSpawn(node.tileX, node.tileY, world.spawn)).toBeLessThanOrEqual(16);
      expect(node.starterAccessible).toBe(true);
      expect(evaluateMine(node, null).ok).toBe(true);
      expect(evaluateMine(node, 'stone_pickaxe').ok).toBe(true);
    }
  });
});

describe('tool hardness checks', () => {
  it('lets a stone pickaxe work standard surface copper and tin', () => {
    const world = generateWorldData(42);
    const copper = world.nodes.find((node) => node.veinId === 'surface_copper');
    const tin = world.nodes.find((node) => node.veinId === 'surface_tin');
    expect(copper).toBeDefined();
    expect(tin).toBeDefined();
    expect(evaluateMine(copper!, 'stone_pickaxe').ok).toBe(true);
    expect(evaluateMine(tin!, 'stone_pickaxe').ok).toBe(true);
  });

  it('bounces a stone pickaxe off deep copper with game-language feedback', () => {
    const world = generateWorldData(42);
    const deep = world.nodes.find((node) => node.veinId === 'deep_copper');
    expect(deep).toBeDefined();
    const result = evaluateMine(deep!, 'stone_pickaxe');
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/bounces off|glances off|sturdier|bronze/i);
    expect(result.message).not.toMatch(jargon);
  });

  it('lets a bronze pickaxe break deep copper and tin', () => {
    const world = generateWorldData(42);
    const copper = world.nodes.find((node) => node.veinId === 'deep_copper');
    const tin = world.nodes.find((node) => node.veinId === 'deep_tin');
    expect(evaluateMine(copper!, 'bronze_pickaxe').ok).toBe(true);
    expect(evaluateMine(tin!, 'bronze_pickaxe').ok).toBe(true);
    expect(tools.bronze_pickaxe.hardness).toBeGreaterThanOrEqual(copper!.requiredHardness);
  });

  it('refuses deep iron until a harder pickaxe is in hand', () => {
    const world = generateWorldData(42);
    const iron = world.nodes.find((node) => node.veinId === 'deep_iron');
    expect(iron).toBeDefined();
    const bronze = evaluateMine(iron!, 'bronze_pickaxe');
    expect(bronze.ok).toBe(false);
    expect(bronze.message).toMatch(/bounces off|glances off|harder than the tool|sturdier/i);
    expect(bronze.message).not.toMatch(jargon);
    expect(evaluateMine(iron!, 'steel_pickaxe').ok).toBe(true);
  });

  it('asks for a pickaxe when a hammer strikes a locked vein', () => {
    const world = generateWorldData(42);
    const deep = world.nodes.find((node) => node.veinId === 'deep_copper');
    const result = evaluateMine(deep!, 'copper_hammer');
    expect(result.ok).toBe(false);
    expect(result.message).toMatch(/pickaxe/i);
    expect(result.message).not.toMatch(jargon);
  });
});

describe('salvage drops', () => {
  it('keeps salvage off the spawn pad and stocked with real items', () => {
    const world = generateWorldData(42);
    expect(world.salvage.length).toBeGreaterThanOrEqual(4);
    for (const prop of world.salvage) {
      if (prop.kind === 'drop_pod') {
        expect(distFromSpawn(prop.tileX, prop.tileY, world.spawn)).toBeLessThanOrEqual(5);
      } else {
        expect(distFromSpawn(prop.tileX, prop.tileY, world.spawn)).toBeGreaterThanOrEqual(8);
      }
      expect(isBlockedTile(world.tiles[prop.tileY]![prop.tileX]!)).toBe(false);
      expect(world.nodes.some((node) => node.tileX === prop.tileX && node.tileY === prop.tileY)).toBe(false);
      for (const [itemId, amount] of Object.entries(prop.yields)) {
        expect(amount).toBeGreaterThan(0);
        expect(['wood', 'copper_ore', 'tin_ore', 'charcoal', 'coal']).toContain(itemId);
      }
    }
    const yielded = new Set(world.salvage.flatMap((prop) => Object.keys(prop.yields)));
    expect(yielded.has('wood')).toBe(true);
    expect(world.salvage.some((prop) => prop.kind === 'wood_crate')).toBe(true);
  });

  it('always leaves a wood crate near spawn across several seeds', () => {
    for (const seed of [1, 7, 42, 99, 'veinforge-alpha']) {
      const world = generateWorldData(seed);
      const crate = world.salvage.find((prop) => prop.kind === 'wood_crate');
      expect(crate, `seed ${seed} missing a wood crate`).toBeDefined();
      expect(crate?.yields.wood).toBeGreaterThan(0);
    }
  });
});
