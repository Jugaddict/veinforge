/** Pure, Phaser-free world generation. Same seed always yields identical data. */

export type SeedInput = string | number;

export const TILE_SIZE = 20;
export const WORLD_COLS = 96;
export const WORLD_ROWS = 96;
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

/** Walkable top-down ground. Kept as SOLID_TILES for older callers. */
export const SOLID_TILES: ReadonlySet<number> = new Set([
  TileId.Grass,
  TileId.Dirt,
  TileId.Sand,
  TileId.Moss,
  TileId.Clay,
  TileId.DryGrass,
  TileId.Cave
]);

/** Top-down obstacles: water, rock faces, and map-edge bedrock. */
export const BLOCKING_TILES: ReadonlySet<number> = new Set([
  TileId.Stone,
  TileId.Water,
  TileId.Bedrock,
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
  mixed_scrap: { copper: 1, tin: 1, zinc_ore: 1, lead_ore: 1 },
  rusted_barrel: { tin: 1, wood: 1, iron_ore: 1, coal: 1 }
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

export function isBlockingTile(tile: number): boolean {
  return BLOCKING_TILES.has(tile);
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

  const spawnCol = Math.floor(cols / 2);
  const spawnRow = Math.floor(rows / 2);
  const tiles: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(TileId.Grass));
  const biomeGrid: BiomeId[][] = Array.from({ length: rows }, () => Array<BiomeId>(cols).fill('meadow'));
  const biomes: BiomeId[] = [];
  const surfaceRows: number[] = [];

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const height = heightNoise.fbm2(col / 22, row / 22, 4);
      const moisture = moistNoise.fbm2(col / 18, row / 18, 4);
      const rugged = ruggedNoise.fbm2(col / 16, row / 16, 3);
      const biome = biomeFor(moisture, rugged, 1 - height);
      biomeGrid[row]![col] = biome;
      tiles[row]![col] = surfaceTile(biome);

      const distSpawn = Math.hypot(col - spawnCol, row - spawnRow);
      if (distSpawn <= 8) {
        biomeGrid[row]![col] = 'meadow';
        tiles[row]![col] = TileId.Grass;
        continue;
      }

      if (row === 0 || col === 0 || row === rows - 1 || col === cols - 1) {
        tiles[row]![col] = TileId.Bedrock;
        continue;
      }

      if (moisture > 0.62 && height < 0.42) {
        tiles[row]![col] = TileId.Water;
        continue;
      }

      const ore = oreNoise.fbm2(col / 9, row / 8, 3);
      if (biome === 'highland' && rugged > 0.58) {
        tiles[row]![col] = ore > 0.7 ? TileId.CopperRock : TileId.Stone;
      } else if (ore > 0.78) {
        tiles[row]![col] = TileId.CopperRock;
      } else if (ore < 0.22) {
        tiles[row]![col] = TileId.TinRock;
      } else if (caveNoise.fbm2(col / 12, row / 12, 3) > 0.68) {
        tiles[row]![col] = TileId.Cave;
      } else if (biome === 'wetland' && moisture > 0.55) {
        tiles[row]![col] = TileId.Clay;
      }
    }
  }

  for (let col = 0; col < cols; col++) {
    biomes.push(biomeGrid[spawnRow]![col]!);
    surfaceRows.push(spawnRow);
  }

  const occupied = new Set<string>();
  const occupy = (col: number, row: number) => occupied.add(`${col},${row}`);
  const isFree = (col: number, row: number) => !occupied.has(`${col},${row}`);
  for (let row = spawnRow - 4; row <= spawnRow + 4; row++) {
    for (let col = spawnCol - 4; col <= spawnCol + 4; col++) occupy(col, row);
  }

  const walkable = (col: number, row: number) => {
    if (col < 2 || row < 2 || col >= cols - 2 || row >= rows - 2) return false;
    return !isBlockingTile(tiles[row]![col]!);
  };

  const findWalkable = (col: number, row: number): { col: number; row: number } | undefined => {
    for (let radius = 0; radius <= 6; radius++) {
      for (let dy = -radius; dy <= radius; dy++) {
        for (let dx = -radius; dx <= radius; dx++) {
          const nextCol = col + dx;
          const nextRow = row + dy;
          if (walkable(nextCol, nextRow) && isFree(nextCol, nextRow)) return { col: nextCol, row: nextRow };
        }
      }
    }
    return undefined;
  };

  const nodes: ResourceNodeData[] = [];
  const placeNode = (
    kind: ResourceKind,
    col: number,
    row: number,
    richness: NodeRichness,
    maxYield: number
  ): boolean => {
    if (!columnClear(occupied, col, 1)) return false;
    const spot = findWalkable(col, row);
    if (!spot) return false;
    nodes.push({
      id: `${kind}-${nodes.length}`,
      kind,
      x: spot.col * tileSize + tileSize / 2,
      y: spot.row * tileSize + tileSize / 2,
      tileX: spot.col,
      tileY: spot.row,
      remaining: maxYield,
      maxYield,
      richness
    });
    occupy(spot.col, spot.row);
    markOccupied(occupied, spot.col, 1);
    tiles[spot.row]![spot.col] = kind === 'copper' ? TileId.CopperRock : TileId.TinRock;
    return true;
  };

  placeNode('copper', spawnCol - 8, spawnRow, 'starter', 12);
  placeNode('copper', spawnCol + 8, spawnRow + 2, 'starter', 10);
  placeNode('tin', spawnCol - 12, spawnRow - 3, 'starter', 10);
  placeNode('tin', spawnCol + 13, spawnRow + 4, 'starter', 8);

  const placeFarDeposits = (
    kind: ResourceKind,
    targetCount: number,
    richYield: [number, number],
    standardYield: [number, number]
  ): number => {
    let placed = 0;
    let attempts = 0;
    while (placed < targetCount && attempts < 240) {
      attempts++;
      const col = rng.int(3, cols - 4);
      const row = rng.int(3, rows - 4);
      const dist = Math.hypot(col - spawnCol, row - spawnRow);
      if (dist < 16) continue;
      const rich = dist > cols * 0.28;
      const yieldRange = rich ? richYield : standardYield;
      if (placeNode(kind, col, row, rich ? 'rich' : 'standard', rng.int(yieldRange[0], yieldRange[1]))) {
        placed++;
      }
    }
    return placed;
  };

  placeFarDeposits('copper', 8, [24, 36], [14, 20]);
  placeFarDeposits('tin', 7, [20, 32], [12, 18]);

  const salvage: SalvagePropData[] = [];
  const salvageKinds: SalvageKind[] = ['wood_crate', 'copper_scrap', 'tin_scrap', 'mixed_scrap', 'rusted_barrel'];
  const tryPlaceSalvage = (col: number, row: number): boolean => {
    if (Math.abs(col - spawnCol) < 8) return false;
    if (!columnClear(occupied, col, 0)) return false;
    const spot = findWalkable(col, row);
    if (!spot || Math.hypot(spot.col - spawnCol, spot.row - spawnRow) < 8) return false;
    const kind = rng.pick(salvageKinds);
    salvage.push({
      id: `salvage-${salvage.length}`,
      kind,
      x: spot.col * tileSize + tileSize / 2,
      y: spot.row * tileSize + tileSize / 2,
      tileX: spot.col,
      tileY: spot.row,
      yields: { ...SALVAGE_YIELDS[kind] }
    });
    occupy(spot.col, spot.row);
    markOccupied(occupied, spot.col, 0);
    return true;
  };

  for (let cluster = 0; cluster < 7; cluster++) {
    let col = rng.int(4, cols - 5);
    let row = rng.int(4, rows - 5);
    let attempts = 0;
    while ((Math.hypot(col - spawnCol, row - spawnRow) < 10 || !columnClear(occupied, col, 0)) && attempts < 32) {
      col = rng.int(4, cols - 5);
      row = rng.int(4, rows - 5);
      attempts++;
    }
    if (Math.hypot(col - spawnCol, row - spawnRow) < 10) continue;
    const members = rng.int(2, 4);
    for (let m = 0; m < members; m++) {
      tryPlaceSalvage(clamp(col + rng.int(-2, 2), 2, cols - 3), clamp(row + rng.int(-2, 2), 2, rows - 3));
    }
  }

  if (salvage.length < 8) {
    for (let i = 0; i < 40 && salvage.length < 8; i++) {
      tryPlaceSalvage(rng.int(3, cols - 4), rng.int(3, rows - 4));
    }
  }

  const decorations: DecorationData[] = [];
  for (let i = 0; i < 80; i++) {
    const col = rng.int(2, cols - 3);
    const row = rng.int(2, rows - 3);
    if (Math.hypot(col - spawnCol, row - spawnRow) <= 5) continue;
    if (!walkable(col, row) || !isFree(col, row)) continue;
    const biome = biomeGrid[row]![col]!;
    if (!rng.chance(biome === 'meadow' ? 0.55 : biome === 'wetland' ? 0.6 : 0.35)) continue;
    const kind =
      biome === 'wetland' ? 'reed' :
      biome === 'highland' ? (rng.chance(0.5) ? 'rock' : 'bush') :
      biome === 'dunes' ? 'rock' :
      rng.chance(0.55) ? 'tree' : 'bush';
    decorations.push({
      id: `deco-${decorations.length}`,
      kind,
      x: col * tileSize + tileSize / 2,
      y: row * tileSize + tileSize / 2
    });
    occupy(col, row);
  }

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
    surfaceRows,
    spawn: {
      tileX: spawnCol,
      tileY: spawnRow,
      x: spawnCol * tileSize + tileSize / 2,
      y: spawnRow * tileSize + tileSize / 2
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
  return isBlockingTile(tile);
}
