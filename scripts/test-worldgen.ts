import {
  generateWorldData,
  hashSeed,
  isBlockedTile,
  worldFingerprint,
  WORLD_COLS,
  WORLD_ROWS,
  TileId
} from '../src/systems/worldData.ts';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function dist(tileX: number, tileY: number, spawn: { tileX: number; tileY: number }): number {
  return Math.hypot(tileX - spawn.tileX, tileY - spawn.tileY);
}

const seedA = 42;
const seedB = 99;
const seedText = 'veinforge-alpha';

const worldA1 = generateWorldData(seedA);
const worldA2 = generateWorldData(seedA);
const worldB = generateWorldData(seedB);
const worldText1 = generateWorldData(seedText);
const worldText2 = generateWorldData(seedText);
const worldFromHashed = generateWorldData(hashSeed(seedText));

assert(worldFingerprint(worldA1) === worldFingerprint(worldA2), 'numeric seed 42 was not deterministic');
assert(worldFingerprint(worldText1) === worldFingerprint(worldText2), 'string seed was not deterministic');
assert(worldFingerprint(worldA1) !== worldFingerprint(worldB), 'seeds 42 and 99 produced identical worlds');
assert(worldFingerprint(worldText1) !== worldFingerprint(worldA1), 'string seed matched numeric seed 42');
assert(worldText1.seed === worldFromHashed.seed, 'string seed hash was unstable');
assert(worldA1.cols === WORLD_COLS && worldA1.rows === WORLD_ROWS, 'world dimensions drifted');
assert(worldA1.nodes.some((node) => node.kind === 'copper' && node.richness === 'starter'), 'missing starter copper');
assert(worldA1.nodes.some((node) => node.kind === 'tin' && node.richness === 'starter'), 'missing starter tin');
assert(worldA1.nodes.some((node) => node.richness === 'rich'), 'missing rich deposits');
assert(worldA1.nodes.filter((node) => node.kind === 'tin').length >= 4, 'expected tin deposits beyond the starter ring');
assert(worldA1.nodes.filter((node) => node.kind === 'copper').length >= 4, 'expected copper deposits beyond the starter ring');
assert(worldA1.nodes.every((node) => node.itemId === 'copper_ore' || node.itemId === 'tin_ore' || node.itemId === 'coal' || node.itemId === 'iron_ore'), 'nodes must emit catalog item IDs');
assert(worldA1.salvage.length >= 4, 'expected salvage props across the world');
assert(worldA1.salvage.every((prop) => Object.keys(prop.yields).every((itemId) => ['wood', 'copper_ore', 'tin_ore', 'charcoal', 'coal'].includes(itemId))), 'salvage must emit catalog item IDs');
assert(worldA1.salvage.some((prop) => prop.kind === 'drop_pod'), 'missing spawn drop-pod wreck');
assert(worldA1.landmarks.some((landmark) => landmark.kind === 'drop_pod'), 'missing drop-pod landmark metadata');
assert(worldA1.tiles.flat().includes(TileId.Water), 'expected water bodies on the free-roam map');
assert(worldA1.tiles.flat().some((tile) => tile === TileId.Boulder || tile === TileId.Cliff), 'expected impassable highland obstacles');

const spawn = worldA1.spawn;
assert(!isBlockedTile(worldA1.tiles[spawn.tileY]![spawn.tileX]!), 'spawn tile is blocked');
for (const node of worldA1.nodes) {
  if (node.richness === 'starter') {
    assert(dist(node.tileX, node.tileY, spawn) <= 16, `starter node ${node.id} spawned too far from spawn`);
  }
  assert(!isBlockedTile(worldA1.tiles[node.tileY]![node.tileX]!), `node ${node.id} sits on a blocked tile`);
}

for (const prop of worldA1.salvage) {
  if (prop.kind === 'drop_pod') {
    assert(dist(prop.tileX, prop.tileY, spawn) <= 5, `drop-pod ${prop.id} is too far from spawn`);
  } else {
    assert(dist(prop.tileX, prop.tileY, spawn) >= 8, `salvage ${prop.id} blocked spawn`);
  }
  const overlap = worldA1.nodes.some((node) => node.tileX === prop.tileX && node.tileY === prop.tileY);
  assert(!overlap, `salvage ${prop.id} overlapped a resource node`);
}

const biomes = new Set(worldA1.biomes.flat());
assert(biomes.size >= 3, 'terrain lacked biome variety');
assert(biomes.has('meadow') && (biomes.has('forest') || biomes.has('highland') || biomes.has('wetland')), 'expected fbm biomes including meadow');
assert(worldA1.cols >= 128 && worldA1.rows >= 128, 'expected a larger free-roam world');

const uniqueTiles = new Set(worldA1.tiles.flat());
assert(uniqueTiles.size >= 5, 'terrain lacked tile variety');

console.log('WorldGen determinism checks passed');
console.log(`seed 42 fingerprint length: ${worldFingerprint(worldA1).length}`);
console.log(`seed 42 nodes: ${worldA1.nodes.length}, salvage: ${worldA1.salvage.length}, biomes: ${[...biomes].join(', ')}`);
console.log(`seed 99 nodes: ${worldB.nodes.length}, salvage: ${worldB.salvage.length}`);
console.log(`string seed hash: ${worldText1.seed}`);
