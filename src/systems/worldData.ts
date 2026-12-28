/** Pure, Phaser-free world generation. Same seed always yields identical data. */

export type SeedInput = string | number;

export const TILE_SIZE = 20;
export const WORLD_COLS = 128;
export const WORLD_ROWS = 30;
export const WORLD_WIDTH = TILE_SIZE * WORLD_COLS;
export const WORLD_HEIGHT = TILE_SIZE * WORLD_ROWS;

/** Tile indices written into the Phaser tilemap. -1 is empty air. */
export const TileId = {
  Air: -1,
  Grass: 0,
  Dirt: 1,
  Stone: 2,
  Sand: 3,
  Water: 4,
  Bedrock: 5,
  Moss: 6,
  Clay: 7,
  DryGrass: 8,
  CopperRock: 9,
  TinRock: 10,
  DeepStone: 11,
  Cave: 12
} as const;

export type TileIndex = (typeof TileId)[keyof typeof TileId];

export const TILE_COUNT = 13;

export const SOLID_TILES: ReadonlySet<number> = new Set([
  TileId.Grass,
  TileId.Dirt,
  TileId.Stone,
  TileId.Sand,
  TileId.Bedrock,
  TileId.Moss,
  TileId.Clay,
  TileId.DryGrass,
  TileId.CopperRock,
  TileId.TinRock,
  TileId.DeepStone
]);

export type BiomeId = 'meadow' | 'highland' | 'dunes' | 'wetland';
export type ResourceKind = 'copper' | 'tin';
export type NodeRichness = 'starter' | 'standard' | 'rich';
export type SalvageKind = 'wood_crate' | 'copper_scrap' | 'tin_scrap' | 'mixed_scrap' | 'rusted_barrel';

export interface ResourceNodeData {
  id: string;
  kind: ResourceKind;
  x: number;
  y: number;
  tileX: number;
  tileY: number;
  remaining: number;
  maxYield: number;
  richness: NodeRichness;
}

export interface SalvagePropData {
  id: string;
  kind: SalvageKind;
  x: number;
  y: number;
  tileX: number;
  tileY: number;
  yields: Record<string, number>;
}

export interface DecorationData {
  id: string;
  kind: 'tree' | 'bush' | 'rock' | 'reed';
  x: number;
  y: number;
}

export interface WorldData {
  seed: number;
  seedLabel: string;
  cols: number;
  rows: number;
  tileSize: number;
  width: number;
  height: number;
  tiles: number[][];
  biomes: BiomeId[];
  surfaceRows: number[];
  spawn: { x: number; y: number; tileX: number; tileY: number };
  nodes: ResourceNodeData[];
  salvage: SalvagePropData[];
  decorations: DecorationData[];
}

export interface WorldGenOptions {
  cols?: number;
  rows?: number;
  tileSize?: number;
}

const SALVAGE_YIELDS: Record<SalvageKind, Record<string, number>> = {
  wood_crate: { wood: 3 },
  copper_scrap: { copper: 2 },
  tin_scrap: { tin: 2 },
  mixed_scrap: { copper: 1, tin: 1 },
  rusted_barrel: { tin: 1, wood: 1 }
};

export function hashSeed(seed: SeedInput): number {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    const hashed = seed >>> 0;
    return hashed === 0 ? 1 : hashed;
  }
  const text = String(seed);
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619);
  }
  const hashed = hash >>> 0;
  return hashed === 0 ? 1 : hashed;
}

export function seedLabel(seed: SeedInput): string {
  return String(seed);
}

/** Mulberry32 — compact, deterministic 32-bit PRNG. */
export class SeededRng {
  private state: number;
  readonly seed: number;

  constructor(seed: SeedInput) {
    this.seed = hashSeed(seed);
    this.state = this.seed;
  }

  next(): number {
    this.state |= 0;
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = Math.imul(this.state ^ (this.state >>> 15), 1 | this.state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  float(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  int(min: number, max: number): number {
    return min + Math.floor(this.next() * (max - min + 1));
  }

  chance(probability: number): boolean {
    return this.next() < probability;
  }

  pick<T>(items: readonly T[]): T {
    return items[Math.floor(this.next() * items.length)]!;
  }

  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = items[i]!;
      items[i] = items[j]!;
      items[j] = tmp;
    }
    return items;
  }
}

class ValueNoise {
  private readonly perm: Uint8Array;

  constructor(rng: SeededRng) {
    const source = new Uint8Array(256);
    for (let i = 0; i < 256; i++) source[i] = i;
    for (let i = 255; i > 0; i--) {
      const j = Math.floor(rng.next() * (i + 1));
      const tmp = source[i]!;
      source[i] = source[j]!;
      source[j] = tmp;
    }
    this.perm = new Uint8Array(512);
    for (let i = 0; i < 512; i++) this.perm[i] = source[i & 255]!;
  }

  private fade(t: number): number {
    return t * t * t * (t * (t * 6 - 15) + 10);
  }

  private lerp(a: number, b: number, t: number): number {
    return a + (b - a) * t;
  }

  private grad(ix: number, iy: number): number {
    return this.perm[(ix + this.perm[iy & 255]!) & 255]! / 255;
  }

  sample2(x: number, y: number): number {
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const fx = this.fade(x - x0);
    const fy = this.fade(y - y0);
    const v00 = this.grad(x0, y0);
    const v10 = this.grad(x0 + 1, y0);
    const v01 = this.grad(x0, y0 + 1);
    const v11 = this.grad(x0 + 1, y0 + 1);
    return this.lerp(this.lerp(v00, v10, fx), this.lerp(v01, v11, fx), fy);
  }

  sample1(x: number): number {
    return this.sample2(x, 0.37);
  }

  fbm1(x: number, octaves = 4, lacunarity = 2, gain = 0.5): number {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.sample1(x * freq) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }

  fbm2(x: number, y: number, octaves = 4, lacunarity = 2, gain = 0.5): number {
    let amp = 1;
    let freq = 1;
    let sum = 0;
    let norm = 0;
    for (let i = 0; i < octaves; i++) {
      sum += this.sample2(x * freq, y * freq) * amp;
      norm += amp;
      amp *= gain;
      freq *= lacunarity;
    }
    return sum / norm;
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function smoothHeights(heights: number[], passes = 2): number[] {
  let current = heights.slice();
  for (let p = 0; p < passes; p++) {
    const next = current.slice();
    for (let i = 1; i < current.length - 1; i++) {
      next[i] = Math.round((current[i - 1]! + current[i]! * 2 + current[i + 1]!) / 4);
    }
    current = next;
  }
  return current;
}

function biomeFor(moisture: number, rugged: number, heightNorm: number): BiomeId {
  if (moisture > 0.57 && heightNorm > 0.46) return 'wetland';
  if (moisture < 0.42) return 'dunes';
  if (rugged > 0.6 && heightNorm < 0.5) return 'highland';
  return 'meadow';
}

function surfaceTile(biome: BiomeId): number {
  if (biome === 'dunes') return TileId.Sand;
  if (biome === 'wetland') return TileId.Moss;
  if (biome === 'highland') return TileId.DryGrass;
  return TileId.Grass;
}

function subsurfaceTile(biome: BiomeId): number {
  if (biome === 'dunes') return TileId.Sand;
  if (biome === 'wetland') return TileId.Clay;
  return TileId.Dirt;
}

function isSolid(tile: number): boolean {
  return SOLID_TILES.has(tile);
}

function surfaceRowAt(tiles: number[][], col: number): number {
  for (let row = 0; row < tiles.length; row++) {
    if (isSolid(tiles[row]![col]!)) return row;
  }
  return tiles.length - 2;
}

function columnClear(
  occupied: Set<string>,
  col: number,
  radius: number
): boolean {
  for (let dx = -radius; dx <= radius; dx++) {
    if (occupied.has(String(col + dx))) return false;
  }
  return true;
}

function markOccupied(occupied: Set<string>, col: number, radius: number): void {
  for (let dx = -radius; dx <= radius; dx++) occupied.add(String(col + dx));
}

export function generateWorldData(seed: SeedInput = 42, options: WorldGenOptions = {}): WorldData {
  const cols = options.cols ?? WORLD_COLS;
  const rows = options.rows ?? WORLD_ROWS;
  const tileSize = options.tileSize ?? TILE_SIZE;
  const hashed = hashSeed(seed);
  const rng = new SeededRng(hashed);
  const heightNoise = new ValueNoise(new SeededRng(hashed ^ 0x9e3779b9));
  const moistNoise = new ValueNoise(new SeededRng(hashed ^ 0x85ebca6b));
  const ruggedNoise = new ValueNoise(new SeededRng(hashed ^ 0xc2b2ae35));
  const caveNoise = new ValueNoise(new SeededRng(hashed ^ 0x27d4eb2f));
  const oreNoise = new ValueNoise(new SeededRng(hashed ^ 0x165667b1));

  const minSurface = 8;
  const maxSurface = rows - 8;
  const rawHeights: number[] = [];
  const biomes: BiomeId[] = [];

  for (let col = 0; col < cols; col++) {
    const nx = col / 28;
    const heightSample = heightNoise.fbm1(nx, 5);
    const ridge = Math.abs(heightNoise.fbm1(nx * 0.55 + 12, 3) - 0.5) * 2;
    const moisture = moistNoise.fbm1(nx * 0.7 + 4, 4);
    const rugged = ruggedNoise.fbm1(nx * 0.9 + 8, 3);
    const combined = heightSample * 0.72 + ridge * 0.28;
    const surface = Math.round(minSurface + combined * (maxSurface - minSurface));
    rawHeights.push(clamp(surface, minSurface, maxSurface));
    const heightNorm = (surface - minSurface) / Math.max(1, maxSurface - minSurface);
    biomes.push(biomeFor(moisture, rugged, heightNorm));
  }

  const surfaceRows = smoothHeights(rawHeights, 2);
  const spawnCol = Math.floor(cols / 2);
  const spawnSurface = surfaceRows[spawnCol]!;
  const clearingRadius = 7;
  for (let col = spawnCol - clearingRadius; col <= spawnCol + clearingRadius; col++) {
    if (col < 0 || col >= cols) continue;
    const falloff = Math.abs(col - spawnCol) / clearingRadius;
    surfaceRows[col] = Math.round(spawnSurface * (1 - falloff * 0.15) + surfaceRows[col]! * (falloff * 0.15));
    biomes[col] = 'meadow';
  }
  for (let col = spawnCol - 3; col <= spawnCol + 3; col++) {
    if (col >= 0 && col < cols) surfaceRows[col] = spawnSurface;
  }

  const sortedHeights = surfaceRows.slice().sort((a, b) => a - b);
  const waterTable = sortedHeights[Math.floor(cols * 0.7)]!;
  const tiles: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(TileId.Air));

  for (let col = 0; col < cols; col++) {
    const surface = surfaceRows[col]!;
    const biome = biomes[col]!;
    const dirtDepth = biome === 'highland' ? 2 : biome === 'dunes' ? 4 : 3;

    if (surface > waterTable && Math.abs(col - spawnCol) > clearingRadius) {
      for (let row = waterTable; row < surface; row++) {
        tiles[row]![col] = TileId.Water;
      }
    } else if (biome === 'wetland' && surface > spawnSurface && Math.abs(col - spawnCol) > clearingRadius) {
      for (let row = Math.max(0, surface - 2); row < surface; row++) {
        tiles[row]![col] = TileId.Water;
      }
    }

    for (let row = surface; row < rows; row++) {
      const depth = row - surface;
      if (row >= rows - 2) {
        tiles[row]![col] = TileId.Bedrock;
      } else if (depth === 0) {
        tiles[row]![col] = surfaceTile(biome);
      } else if (depth <= dirtDepth) {
        tiles[row]![col] = subsurfaceTile(biome);
      } else if (row > rows - 7) {
        tiles[row]![col] = TileId.DeepStone;
      } else {
        const ore = oreNoise.fbm2(col / 9, row / 7, 3);
        if (ore > 0.72) tiles[row]![col] = TileId.CopperRock;
        else if (ore < 0.28) tiles[row]![col] = TileId.TinRock;
        else tiles[row]![col] = TileId.Stone;
      }
    }
  }

  // Carve coherent caves below the surface, keeping spawn footing intact.
  for (let row = 0; row < rows - 3; row++) {
    for (let col = 2; col < cols - 2; col++) {
      const surface = surfaceRows[col]!;
      if (row < surface + 4) continue;
      if (Math.abs(col - spawnCol) <= 5 && row <= spawnSurface + 8) continue;
      const cave = caveNoise.fbm2(col / 11, row / 8, 4);
      const pocket = caveNoise.sample2(col / 5.5, row / 5.5);
      if (cave > 0.64 && pocket > 0.58 && tiles[row]![col] !== TileId.Bedrock) {
        tiles[row]![col] = TileId.Cave;
      }
    }
  }

  for (let col = 0; col < cols; col++) {
    const surface = surfaceRowAt(tiles, col);
    for (let row = surface + 1; row < rows; row++) {
      if (tiles[row]![col] === TileId.Air) tiles[row]![col] = TileId.Cave;
    }
  }

  // Natural stone outcrops away from spawn.
  for (let i = 0; i < 10; i++) {
    const col = rng.int(4, cols - 5);
    if (Math.abs(col - spawnCol) < 12) continue;
    if (biomes[col] !== 'highland' && !rng.chance(0.35)) continue;
    const height = rng.int(1, 3);
    const surface = surfaceRows[col]!;
    for (let h = 1; h <= height; h++) {
      const row = surface - h;
      if (row < 1) break;
      tiles[row]![col] = TileId.Stone;
      if (rng.chance(0.5) && col + 1 < cols) tiles[row]![col + 1] = TileId.Stone;
    }
    surfaceRows[col] = surfaceRowAt(tiles, col);
  }

  const occupied = new Set<string>();
  for (let col = spawnCol - 4; col <= spawnCol + 4; col++) occupied.add(String(col));

  const nodes: ResourceNodeData[] = [];
  const placeNode = (
    kind: ResourceKind,
    col: number,
    richness: NodeRichness,
    maxYield: number
  ): boolean => {
    if (col < 2 || col >= cols - 2) return false;
    if (!columnClear(occupied, col, 1)) return false;
    const row = surfaceRowAt(tiles, col);
    if (row <= 1 || row >= rows - 2) return false;
    if (row > 0 && tiles[row - 1]![col] === TileId.Water) return false;
    const x = col * tileSize + tileSize / 2;
    const y = row * tileSize - 8;
    nodes.push({
      id: `${kind}-${nodes.length}`,
      kind,
      x,
      y,
      tileX: col,
      tileY: row,
      remaining: maxYield,
      maxYield,
      richness
    });
    markOccupied(occupied, col, 1);
    return true;
  };

  const tryPlaceNear = (
    kind: ResourceKind,
    preferredCols: number[],
    richness: NodeRichness,
    maxYield: number
  ): boolean => {
    for (const col of preferredCols) {
      if (placeNode(kind, col, richness, maxYield)) return true;
    }
    return false;
  };

  // Starter-accessible copper and tin around the spawn clearing.
  tryPlaceNear('copper', [spawnCol - 8, spawnCol - 9, spawnCol - 7, spawnCol - 10], 'starter', 12);
  tryPlaceNear('copper', [spawnCol + 8, spawnCol + 9, spawnCol + 7, spawnCol + 10], 'starter', 10);
  tryPlaceNear('tin', [spawnCol - 12, spawnCol - 13, spawnCol - 11, spawnCol + 12], 'starter', 10);
  tryPlaceNear('tin', [spawnCol + 13, spawnCol + 14, spawnCol + 11, spawnCol - 14], 'starter', 8);

  const copperTargets: number[] = [];
  const tinTargets: number[] = [];
  for (let col = 3; col < cols - 3; col++) {
    if (Math.abs(col - spawnCol) < 16) continue;
    if (biomes[col] === 'highland' || biomes[col] === 'meadow') copperTargets.push(col);
    if (biomes[col] === 'dunes' || biomes[col] === 'wetland' || biomes[col] === 'meadow') tinTargets.push(col);
  }
  rng.shuffle(copperTargets);
  rng.shuffle(tinTargets);

  const placeFarDeposits = (
    kind: ResourceKind,
    preferred: number[],
    targetCount: number,
    richYield: [number, number],
    standardYield: [number, number]
  ): number => {
    let placed = 0;
    const tryCols = (columns: number[]) => {
      for (const col of columns) {
        if (placed >= targetCount) break;
        const rich = Math.abs(col - spawnCol) > cols * 0.28;
        const yieldRange = rich ? richYield : standardYield;
        if (placeNode(kind, col, rich ? 'rich' : 'standard', rng.int(yieldRange[0], yieldRange[1]))) {
          placed++;
        }
      }
    };
    tryCols(preferred);
    if (placed < targetCount) {
      const fallback: number[] = [];
      for (let col = 3; col < cols - 3; col++) {
        if (Math.abs(col - spawnCol) >= 16) fallback.push(col);
      }
      rng.shuffle(fallback);
      tryCols(fallback);
    }
    return placed;
  };

  placeFarDeposits('copper', copperTargets, 8, [24, 36], [14, 20]);
  placeFarDeposits('tin', tinTargets, 7, [20, 32], [12, 18]);

  const salvage: SalvagePropData[] = [];
  const salvageKinds: SalvageKind[] = ['wood_crate', 'copper_scrap', 'tin_scrap', 'mixed_scrap', 'rusted_barrel'];
  const tryPlaceSalvage = (col: number): boolean => {
    if (col < 2 || col >= cols - 2) return false;
    if (Math.abs(col - spawnCol) < 8) return false;
    if (!columnClear(occupied, col, 0)) return false;
    const row = surfaceRowAt(tiles, col);
    if (row <= 1 || (row > 0 && tiles[row - 1]![col] === TileId.Water)) return false;
    const kind = rng.pick(salvageKinds);
    salvage.push({
      id: `salvage-${salvage.length}`,
      kind,
      x: col * tileSize + tileSize / 2,
      y: row * tileSize - 7,
      tileX: col,
      tileY: row,
      yields: { ...SALVAGE_YIELDS[kind] }
    });
    markOccupied(occupied, col, 0);
    return true;
  };

  const clusterCount = 7;
  for (let cluster = 0; cluster < clusterCount; cluster++) {
    let center = rng.int(4, cols - 5);
    let attempts = 0;
    while ((Math.abs(center - spawnCol) < 10 || !columnClear(occupied, center, 0)) && attempts < 32) {
      center = rng.int(4, cols - 5);
      attempts++;
    }
    if (Math.abs(center - spawnCol) < 10) continue;
    const members = rng.int(2, 4);
    for (let m = 0; m < members; m++) {
      tryPlaceSalvage(clamp(center + rng.int(-2, 2), 2, cols - 3));
    }
  }

  if (salvage.length < 8) {
    const fallback: number[] = [];
    for (let col = 3; col < cols - 3; col++) fallback.push(col);
    rng.shuffle(fallback);
    for (const col of fallback) {
      if (salvage.length >= 8) break;
      tryPlaceSalvage(col);
    }
  }

  const decorations: DecorationData[] = [];
  for (let col = 2; col < cols - 2; col++) {
    if (Math.abs(col - spawnCol) <= 3) continue;
    if (!rng.chance(biomes[col] === 'meadow' ? 0.18 : biomes[col] === 'wetland' ? 0.22 : 0.08)) continue;
    if (!columnClear(occupied, col, 0)) continue;
    const row = surfaceRowAt(tiles, col);
    if (row <= 1 || (row > 0 && tiles[row - 1]![col] === TileId.Water)) continue;
    const kind =
      biomes[col] === 'wetland' ? 'reed' :
      biomes[col] === 'highland' ? (rng.chance(0.5) ? 'rock' : 'bush') :
      biomes[col] === 'dunes' ? 'rock' :
      rng.chance(0.55) ? 'tree' : 'bush';
    decorations.push({
      id: `deco-${decorations.length}`,
      kind,
      x: col * tileSize + tileSize / 2,
      y: row * tileSize
    });
  }

  const spawnRow = surfaceRowAt(tiles, spawnCol);
  return {
    seed: hashed,
    seedLabel: seedLabel(seed),
    cols,
    rows,
    tileSize,
    width: cols * tileSize,
    height: rows * tileSize,
    tiles,
    biomes,
    surfaceRows: surfaceRows.map((_, col) => surfaceRowAt(tiles, col)),
    spawn: {
      tileX: spawnCol,
      tileY: spawnRow,
      x: spawnCol * tileSize + tileSize / 2,
      y: spawnRow * tileSize - 20
    },
    nodes,
    salvage,
    decorations
  };
}

export function worldFingerprint(data: WorldData): string {
  return JSON.stringify({
    seed: data.seed,
    tiles: data.tiles,
    biomes: data.biomes,
    spawn: data.spawn,
    nodes: data.nodes,
    salvage: data.salvage,
    decorations: data.decorations
  });
}

export function isSolidTile(tile: number): boolean {
  return isSolid(tile);
}
