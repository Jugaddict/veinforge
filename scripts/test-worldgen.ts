import {
  generateWorldData,
  hashSeed,
  worldFingerprint,
  WORLD_COLS,
  WORLD_ROWS
} from '../src/systems/worldData.ts';

function assert(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(message);
}

function fingerprintsEqual(a: string, b: string): boolean {
  return a === b;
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

assert(fingerprintsEqual(worldFingerprint(worldA1), worldFingerprint(worldA2)), 'numeric seed 42 was not deterministic');
assert(fingerprintsEqual(worldFingerprint(worldText1), worldFingerprint(worldText2)), 'string seed was not deterministic');
assert(worldFingerprint(worldA1) !== worldFingerprint(worldB), 'seeds 42 and 99 produced identical worlds');
assert(worldFingerprint(worldText1) !== worldFingerprint(worldA1), 'string seed matched numeric seed 42');
assert(worldText1.seed === worldFromHashed.seed, 'string seed hash was unstable');
assert(worldA1.cols === WORLD_COLS && worldA1.rows === WORLD_ROWS, 'world dimensions drifted');
assert(worldA1.nodes.some((node) => node.kind === 'copper' && node.richness === 'starter'), 'missing starter copper');
assert(worldA1.nodes.some((node) => node.kind === 'tin' && node.richness === 'starter'), 'missing starter tin');
assert(worldA1.nodes.some((node) => node.richness === 'rich'), 'missing rich deposits');
assert(worldA1.nodes.filter((node) => node.kind === 'tin').length >= 4, 'expected tin deposits beyond the starter ring');
assert(worldA1.nodes.filter((node) => node.kind === 'copper').length >= 4, 'expected copper deposits beyond the starter ring');
assert(worldA1.salvage.length >= 4, 'expected salvage props across the world');

const spawnCol = worldA1.spawn.tileX;
for (const node of worldA1.nodes) {
  const dist = Math.abs(node.tileX - spawnCol);
  if (node.richness === 'starter') {
    assert(dist <= 16, `starter node ${node.id} spawned too far from spawn`);
  }
}

for (const prop of worldA1.salvage) {
  assert(Math.abs(prop.tileX - spawnCol) >= 8, `salvage ${prop.id} blocked spawn`);
  const overlap = worldA1.nodes.some((node) => node.tileX === prop.tileX);
  assert(!overlap, `salvage ${prop.id} overlapped a resource node`);
}

const biomes = new Set(worldA1.biomes);
assert(biomes.size >= 2, 'terrain lacked biome variety');

const uniqueTiles = new Set(worldA1.tiles.flat());
assert(uniqueTiles.size >= 5, 'terrain lacked tile variety');

const wetWorld = generateWorldData(7);
assert(wetWorld.tiles.flat().includes(4), 'expected water in low wetland basins for seed 7');

console.log('WorldGen determinism checks passed');
console.log(`seed 42 fingerprint length: ${worldFingerprint(worldA1).length}`);
console.log(`seed 42 nodes: ${worldA1.nodes.length}, salvage: ${worldA1.salvage.length}, biomes: ${[...biomes].join(', ')}`);
console.log(`seed 99 nodes: ${worldB.nodes.length}, salvage: ${worldB.salvage.length}`);
console.log(`string seed hash: ${worldText1.seed}`);
