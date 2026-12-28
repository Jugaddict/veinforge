/** Pure, Phaser-free 2D free-roam world generation. Same seed always yields identical data. */

import { getItem } from '../data/items.ts';
import {
  getSalvageDefinition,
  getVein,
  salvageDefinitions,
  type VeinDefinition,
  type VeinKind
} from '../data/veins.ts';

export type SeedInput = string | number;

export const TILE_SIZE = 24;
export const WORLD_COLS = 128;
export const WORLD_ROWS = 128;
export const WORLD_WIDTH = TILE_SIZE * WORLD_COLS;
export const WORLD_HEIGHT = TILE_SIZE * WORLD_ROWS;

/** Tile indices written into the Phaser tilemap. */
export const TileId = {
  Grass: 0,
  Dirt: 1,
  Stone: 2,
  Sand: 3,
  Water: 4,
  Trail: 5,
  Moss: 6,
  Clay: 7,
  DryGrass: 8,
  CopperRock: 9,
  TinRock: 10,
  Boulder: 11,
  Cliff: 12,
  CoalRock: 13,
  IronRock: 14,
  Clearing: 15,
  Forest: 16
} as const;

export type TileIndex = (typeof TileId)[keyof typeof TileId];

export const TILE_COUNT = 17;

export const BLOCKED_TILES: ReadonlySet<number> = new Set([
  TileId.Water,
  TileId.Boulder,
  TileId.Cliff
]);

export const SOLID_TILES: ReadonlySet<number> = new Set([
  TileId.Boulder,
  TileId.Cliff
]);

/** Tunable multi-octave fbm settings from docs/FBM_GENERATION.md. */
export const FBM_CONFIG = {
  elevation: { scale: 0.03, octaves: 5, offsetX: 0, offsetY: 0 },
  moisture: { scale: 0.025, octaves: 3, offsetX: 4, offsetY: 2 },
  veinCenters: { scale: 0.1, octaves: 2 },
  lacunarity: 2.0,
  gain: 0.5
} as const;

/** Data-driven biome thresholds. Adjust these instead of scattering magic numbers. */
export const BIOME_THRESHOLDS = {
  highlandElevation: 0.68,
  wetlandElevation: 0.32,
  wetlandMoisture: 0.5,
  forestMoisture: 0.6,
  waterElevation: 0.3
} as const;

export type BiomeId = 'meadow' | 'highland' | 'wetland' | 'forest';
export type ResourceKind = VeinKind;
export type NodeRichness = 'starter' | 'standard' | 'rich';
export type SalvageKind =
  | 'wood_crate'
  | 'copper_scrap'
  | 'tin_scrap'
  | 'mixed_scrap'
  | 'rusted_barrel'
  | 'charcoal_pit'
  | 'drop_pod';

export interface ResourceNodeData {
  id: string;
  kind: ResourceKind;
  veinId: string;
  itemId: string;
  x: number;
  y: number;
  tileX: number;
  tileY: number;
  remaining: number;
  maxYield: number;
  richness: NodeRichness;
  depth: 'surface' | 'underground';
  requiredHardness: number;
  minToolTier: number;
  starterAccessible: boolean;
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

export interface LandmarkData {
  id: string;
  kind: 'mine_camp' | 'trail_marker' | 'drop_pod';
  x: number;
  y: number;
  tileX: number;
  tileY: number;
}

export interface CollisionRect {
  x: number;
  y: number;
  width: number;
  height: number;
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
  biomes: BiomeId[][];
  spawn: { x: number; y: number; tileX: number; tileY: number };
  nodes: ResourceNodeData[];
  salvage: SalvagePropData[];
  decorations: DecorationData[];
  landmarks: LandmarkData[];
}

export interface WorldGenOptions {
  cols?: number;
  rows?: number;
  tileSize?: number;
}

function salvageYields(kind: SalvageKind): Record<string, number> {
  const definition = getSalvageDefinition(kind);
  const yields = { ...(definition?.yields ?? {}) };
  for (const itemId of Object.keys(yields)) {
    if (!getItem(itemId)) {
      throw new Error(`Salvage ${kind} yields unknown item ${itemId}`);
    }
  }
  return yields;
}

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

  fbm2(x: number, y: number, octaves = 4, lacunarity = FBM_CONFIG.lacunarity, gain = FBM_CONFIG.gain): number {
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

function biomeFor(moisture: number, elevation: number): BiomeId {
  if (elevation > BIOME_THRESHOLDS.highlandElevation) return 'highland';
  if (elevation < BIOME_THRESHOLDS.wetlandElevation && moisture > BIOME_THRESHOLDS.wetlandMoisture) return 'wetland';
  if (moisture > BIOME_THRESHOLDS.forestMoisture) return 'forest';
  return 'meadow';
}

function groundTile(biome: BiomeId): number {
  if (biome === 'wetland') return TileId.Moss;
  if (biome === 'highland') return TileId.DryGrass;
  if (biome === 'forest') return TileId.Forest;
  return TileId.Grass;
}

function oreTileFor(kind: ResourceKind): number {
  if (kind === 'tin') return TileId.TinRock;
  if (kind === 'coal') return TileId.CoalRock;
  if (kind === 'iron') return TileId.IronRock;
  return TileId.CopperRock;
}

export function isBlockedTile(tile: number): boolean {
  return BLOCKED_TILES.has(tile);
}

export function isSolidTile(tile: number): boolean {
  return SOLID_TILES.has(tile);
}

function tileDistance(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(ax - bx, ay - by);
}

function inBounds(col: number, row: number, cols: number, rows: number): boolean {
  return col >= 1 && row >= 1 && col < cols - 1 && row < rows - 1;
}

export function generateWorldData(seed: SeedInput = 42, options: WorldGenOptions = {}): WorldData {
  const cols = options.cols ?? WORLD_COLS;
  const rows = options.rows ?? WORLD_ROWS;
  const tileSize = options.tileSize ?? TILE_SIZE;
  const hashed = hashSeed(seed);
  const rng = new SeededRng(hashed);
  const elevationNoise = new ValueNoise(new SeededRng(hashed ^ 0x9e3779b9));
  const moistNoise = new ValueNoise(new SeededRng(hashed ^ 0x85ebca6b));
  const ruggedNoise = new ValueNoise(new SeededRng(hashed ^ 0xc2b2ae35));
  const trailNoise = new ValueNoise(new SeededRng(hashed ^ 0x27d4eb2f));
  const oreNoise = new ValueNoise(new SeededRng(hashed ^ 0x165667b1));
  const veinCenterNoise = new ValueNoise(new SeededRng(hashed ^ 0x94d049bb));

  const spawnCol = Math.floor(cols / 2);
  const spawnRow = Math.floor(rows / 2);
  const tiles: number[][] = Array.from({ length: rows }, () => Array<number>(cols).fill(TileId.Grass));
  const biomes: BiomeId[][] = Array.from({ length: rows }, () => Array<BiomeId>(cols).fill('meadow'));

  for (let row = 0; row < rows; row++) {
    for (let col = 0; col < cols; col++) {
      const elevation = elevationNoise.fbm2(
        col * FBM_CONFIG.elevation.scale + FBM_CONFIG.elevation.offsetX,
        row * FBM_CONFIG.elevation.scale + FBM_CONFIG.elevation.offsetY,
        FBM_CONFIG.elevation.octaves
      );
      const moisture = moistNoise.fbm2(
        col * FBM_CONFIG.moisture.scale + FBM_CONFIG.moisture.offsetX,
        row * FBM_CONFIG.moisture.scale + FBM_CONFIG.moisture.offsetY,
        FBM_CONFIG.moisture.octaves
      );
      const rugged = ruggedNoise.fbm2(col / 14 + 8, row / 14 + 3, 3);
      const biome = biomeFor(moisture, elevation);
      biomes[row]![col] = biome;

      const dist = tileDistance(col, row, spawnCol, spawnRow);
      if (dist <= 6) {
        tiles[row]![col] = TileId.Clearing;
        biomes[row]![col] = 'meadow';
        continue;
      }

      if (elevation < BIOME_THRESHOLDS.waterElevation && dist > 8) {
        tiles[row]![col] = TileId.Water;
        continue;
      }

      if (biome === 'highland' && (rugged > 0.68 || elevation > BIOME_THRESHOLDS.highlandElevation) && dist > 10) {
        tiles[row]![col] = rugged > 0.76 ? TileId.Cliff : TileId.Boulder;
        continue;
      }

      if (elevation < BIOME_THRESHOLDS.wetlandElevation && biome !== 'wetland') {
        tiles[row]![col] = TileId.Dirt;
        continue;
      }

      if (biome === 'highland' && rng.chance(0.04) && dist > 12) {
        tiles[row]![col] = TileId.Boulder;
        continue;
      }

      const trail = Math.abs(trailNoise.fbm2(col / 11, row / 11, 3) - 0.5);
      if (trail < 0.035 && dist > 5 && tiles[row]![col] !== TileId.Water) {
        tiles[row]![col] = TileId.Trail;
        continue;
      }

      if (biome === 'wetland' && elevation < 0.4) {
        tiles[row]![col] = TileId.Clay;
      } else if (oreNoise.fbm2(col / 9, row / 9, 3) > 0.74 && biome === 'highland') {
        tiles[row]![col] = TileId.Stone;
      } else {
        tiles[row]![col] = groundTile(biome);
      }
    }
  }

  // Shoreline dirt around water so lakes read as grounded basins.
  for (let row = 1; row < rows - 1; row++) {
    for (let col = 1; col < cols - 1; col++) {
      if (tiles[row]![col] === TileId.Water) continue;
      const nearWater =
        tiles[row - 1]![col] === TileId.Water ||
        tiles[row + 1]![col] === TileId.Water ||
        tiles[row]![col - 1] === TileId.Water ||
        tiles[row]![col + 1] === TileId.Water;
      if (nearWater && !isBlockedTile(tiles[row]![col]!)) {
        tiles[row]![col] = TileId.Dirt;
      }
    }
  }

  const occupied = new Set<string>();
  const occupy = (col: number, row: number, radius = 1) => {
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) occupied.add(`${col + dx},${row + dy}`);
    }
  };
  const isFree = (col: number, row: number, radius = 1) => {
    if (!inBounds(col, row, cols, rows)) return false;
    if (isBlockedTile(tiles[row]![col]!)) return false;
    for (let dy = -radius; dy <= radius; dy++) {
      for (let dx = -radius; dx <= radius; dx++) {
        if (occupied.has(`${col + dx},${row + dy}`)) return false;
      }
    }
    return true;
  };

  occupy(spawnCol, spawnRow, 4);

  const forceWalkable = (col: number, row: number) => {
    if (!inBounds(col, row, cols, rows)) return;
    if (isBlockedTile(tiles[row]![col]!)) tiles[row]![col] = TileId.Clearing;
  };

  const nodes: ResourceNodeData[] = [];
  const placeNode = (vein: VeinDefinition, col: number, row: number, maxYield: number): boolean => {
    if (!isFree(col, row, 1)) return false;
    if (!getItem(vein.itemId)) return false;
    nodes.push({
      id: `${vein.id}-${nodes.length}`,
      kind: vein.kind,
      veinId: vein.id,
      itemId: vein.itemId,
      x: col * tileSize + tileSize / 2,
      y: row * tileSize + tileSize / 2,
      tileX: col,
      tileY: row,
      remaining: maxYield,
      maxYield,
      richness: vein.richness,
      depth: vein.depth,
      requiredHardness: vein.requiredHardness,
      minToolTier: vein.minToolTier,
      starterAccessible: vein.starterAccessible
    });
    occupy(col, row, 1);
    tiles[row]![col] = oreTileFor(vein.kind);
    return true;
  };

  const candidatesInBand = (minDist: number, maxDist: number, biomePref?: string[]): Array<{ col: number; row: number }> => {
    const cells: Array<{ col: number; row: number }> = [];
    for (let row = 2; row < rows - 2; row++) {
      for (let col = 2; col < cols - 2; col++) {
        const dist = tileDistance(col, row, spawnCol, spawnRow);
        if (dist < minDist || dist > maxDist) continue;
        if (biomePref && biomePref.length > 0 && !biomePref.includes(biomes[row]![col]!)) continue;
        cells.push({ col, row });
      }
    }
    return rng.shuffle(cells);
  };

  const placeVeinClusters = (
    veinId: string,
    clusterCount: number,
    membersPerCluster: number,
    minDist: number,
    maxDist: number,
    yieldOverride?: number
  ): number => {
    const vein = getVein(veinId);
    if (!vein) return 0;
    let placed = 0;
    const preferred = candidatesInBand(minDist, maxDist, vein.biomes);
    const fallback = candidatesInBand(minDist, maxDist);
    const centers: Array<{ col: number; row: number }> = [];
    const seedOff = veinId.length * 17 + clusterCount * 3;
    for (let i = 0; i < clusterCount * 4 && centers.length < clusterCount * 3; i++) {
      const nx = veinCenterNoise.fbm2(i * FBM_CONFIG.veinCenters.scale, seedOff, FBM_CONFIG.veinCenters.octaves);
      const ny = veinCenterNoise.fbm2(seedOff, i * FBM_CONFIG.veinCenters.scale, FBM_CONFIG.veinCenters.octaves);
      const col = 8 + Math.floor(nx * (cols - 16));
      const row = 8 + Math.floor(ny * (rows - 16));
      const dist = tileDistance(col, row, spawnCol, spawnRow);
      if (dist < minDist || dist > maxDist) continue;
      if (vein.biomes && vein.biomes.length > 0 && !vein.biomes.includes(biomes[row]![col]!)) continue;
      if (isBlockedTile(tiles[row]![col]!)) continue;
      centers.push({ col, row });
    }
    if (centers.length < clusterCount) {
      for (const cell of preferred.length > 0 ? preferred : fallback) {
        if (centers.length >= clusterCount * 2) break;
        centers.push(cell);
      }
    }
    let clusters = 0;
    for (const center of centers) {
      if (clusters >= clusterCount) break;
      if (!isFree(center.col, center.row, 1) && membersPerCluster > 1) continue;
      let clusterPlaced = 0;
      for (let member = 0; member < membersPerCluster; member++) {
        const col = center.col + rng.int(-3, 3);
        const row = center.row + rng.int(-3, 3);
        if (vein.richness === 'starter' && tileDistance(col, row, spawnCol, spawnRow) > 15) continue;
        const amount = yieldOverride ?? rng.int(vein.yieldMin, vein.yieldMax);
        if (placeNode(vein, col, row, amount)) {
          clusterPlaced++;
          placed++;
        }
      }
      if (clusterPlaced > 0) clusters++;
    }
    if (placed === 0) {
      for (const cell of fallback) {
        if (placed >= clusterCount) break;
        const amount = yieldOverride ?? rng.int(vein.yieldMin, vein.yieldMax);
        if (placeNode(vein, cell.col, cell.row, amount)) placed++;
      }
    }
    return placed;
  };

  const placeGuaranteedStarter = (veinId: string, offsets: Array<[number, number]>, amount: number) => {
    const vein = getVein(veinId);
    if (!vein) return;
    for (const [dx, dy] of offsets) {
      const col = spawnCol + dx;
      const row = spawnRow + dy;
      forceWalkable(col, row);
      occupied.delete(`${col},${row}`);
      if (placeNode(vein, col, row, amount)) return;
    }
  };

  // First-session guarantee: reachable starter copper and tin beside spawn on every seed.
  placeGuaranteedStarter('starter_copper', [[5, 0], [5, 1], [4, 2], [6, 0]], 12);
  placeGuaranteedStarter('starter_tin', [[-5, 0], [-5, 1], [-4, 2], [-6, 0]], 10);
  placeVeinClusters('starter_copper', 1, 2, 7, 14, 12);
  placeVeinClusters('starter_tin', 1, 2, 7, 15, 10);
  placeVeinClusters('surface_copper', 6, 3, 16, 42);
  placeVeinClusters('surface_tin', 5, 3, 16, 44);
  placeVeinClusters('deep_copper', 4, 3, 36, 60);
  placeVeinClusters('deep_tin', 4, 3, 36, 60);
  placeVeinClusters('coal_seam', 4, 3, 28, 58);
  placeVeinClusters('deep_iron', 3, 2, 46, 62);

  const salvage: SalvagePropData[] = [];
  const salvageKinds = salvageDefinitions
    .map((entry) => entry.kind as SalvageKind)
    .filter((kind) => kind !== 'drop_pod');
  const tryPlaceSalvage = (col: number, row: number, forcedKind?: SalvageKind): boolean => {
    const minDist = forcedKind === 'drop_pod' ? 2 : 8;
    if (tileDistance(col, row, spawnCol, spawnRow) < minDist) return false;
    if (!isFree(col, row, 0)) return false;
    const kind = forcedKind ?? rng.pick(salvageKinds);
    salvage.push({
      id: `salvage-${salvage.length}`,
      kind,
      x: col * tileSize + tileSize / 2,
      y: row * tileSize + tileSize / 2,
      tileX: col,
      tileY: row,
      yields: salvageYields(kind)
    });
    occupy(col, row, 0);
    return true;
  };

  const dropPodOffsets: Array<[number, number]> = [[2, 2], [2, -2], [-2, 2], [3, 1], [1, 3]];
  let dropPodPlaced = false;
  for (const [dx, dy] of dropPodOffsets) {
    const col = spawnCol + dx;
    const row = spawnRow + dy;
    forceWalkable(col, row);
    occupied.delete(`${col},${row}`);
    if (tryPlaceSalvage(col, row, 'drop_pod')) {
      dropPodPlaced = true;
      break;
    }
  }
  if (!dropPodPlaced) {
    forceWalkable(spawnCol + 2, spawnRow + 2);
    tryPlaceSalvage(spawnCol + 2, spawnRow + 2, 'drop_pod');
  }

  const starterSalvage: Array<{ kind: SalvageKind; min: number; max: number }> = [
    { kind: 'wood_crate', min: 8, max: 12 },
    { kind: 'charcoal_pit', min: 8, max: 13 }
  ];
  for (const entry of starterSalvage) {
    for (const cell of candidatesInBand(entry.min, entry.max)) {
      if (tryPlaceSalvage(cell.col, cell.row, entry.kind)) break;
    }
  }

  for (let cluster = 0; cluster < 12; cluster++) {
    const band = candidatesInBand(10, 56);
    const center = band[0];
    if (!center) continue;
    const members = rng.int(2, 4);
    for (let m = 0; m < members; m++) {
      tryPlaceSalvage(center.col + rng.int(-2, 2), center.row + rng.int(-2, 2));
    }
  }

  if (salvage.length < 8) {
    for (const cell of candidatesInBand(9, 56)) {
      if (salvage.length >= 8) break;
      tryPlaceSalvage(cell.col, cell.row);
    }
  }

  const landmarks: LandmarkData[] = [];
  const dropPod = salvage.find((prop) => prop.kind === 'drop_pod');
  if (dropPod) {
    landmarks.push({
      id: 'drop-pod-wreck',
      kind: 'drop_pod',
      tileX: dropPod.tileX,
      tileY: dropPod.tileY,
      x: dropPod.x,
      y: dropPod.y
    });
  }
  for (const cell of candidatesInBand(16, 54)) {
    if (landmarks.length >= 6) break;
    if (!isFree(cell.col, cell.row, 1)) continue;
    landmarks.push({
      id: `mine-camp-${landmarks.length}`,
      kind: 'mine_camp',
      tileX: cell.col,
      tileY: cell.row,
      x: cell.col * tileSize + tileSize / 2,
      y: cell.row * tileSize + tileSize / 2
    });
    occupy(cell.col, cell.row, 1);
    if (tiles[cell.row]![cell.col] !== TileId.Trail) tiles[cell.row]![cell.col] = TileId.Dirt;
  }

  const decorations: DecorationData[] = [];
  for (let row = 2; row < rows - 2; row++) {
    for (let col = 2; col < cols - 2; col++) {
      if (tileDistance(col, row, spawnCol, spawnRow) <= 5) continue;
      if (isBlockedTile(tiles[row]![col]!)) continue;
      if (occupied.has(`${col},${row}`)) continue;
      const biome = biomes[row]![col]!;
      const chance = biome === 'forest' ? 0.16 : biome === 'meadow' ? 0.08 : biome === 'wetland' ? 0.1 : 0.04;
      if (!rng.chance(chance)) continue;
      const kind =
        biome === 'wetland' ? 'reed' :
        biome === 'highland' ? (rng.chance(0.5) ? 'rock' : 'bush') :
        biome === 'forest' ? 'tree' :
        rng.chance(0.55) ? 'tree' : 'bush';
      decorations.push({
        id: `deco-${decorations.length}`,
        kind,
        x: col * tileSize + tileSize / 2,
        y: row * tileSize + tileSize / 2
      });
    }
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
    spawn: {
      tileX: spawnCol,
      tileY: spawnRow,
      x: spawnCol * tileSize + tileSize / 2,
      y: spawnRow * tileSize + tileSize / 2
    },
    nodes,
    salvage,
    decorations,
    landmarks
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
    decorations: data.decorations,
    landmarks: data.landmarks
  });
}

export function tileAt(data: WorldData, worldX: number, worldY: number): number {
  const col = Math.floor(worldX / data.tileSize);
  const row = Math.floor(worldY / data.tileSize);
  if (row < 0 || col < 0 || row >= data.rows || col >= data.cols) return TileId.Cliff;
  return data.tiles[row]![col]!;
}

export function isBlockedAt(data: WorldData, worldX: number, worldY: number): boolean {
  return isBlockedTile(tileAt(data, worldX, worldY));
}

/** Merge blocked tiles into rectangles Movement/GameScene can bind as Arcade solids. */
export function buildCollisionRects(data: Pick<WorldData, 'tiles' | 'cols' | 'rows' | 'tileSize'>): CollisionRect[] {
  const visited: boolean[][] = Array.from({ length: data.rows }, () => Array<boolean>(data.cols).fill(false));
  const rects: CollisionRect[] = [];

  for (let row = 0; row < data.rows; row++) {
    for (let col = 0; col < data.cols; col++) {
      if (visited[row]![col] || !isBlockedTile(data.tiles[row]![col]!)) continue;
      let width = 1;
      while (
        col + width < data.cols &&
        !visited[row]![col + width] &&
        isBlockedTile(data.tiles[row]![col + width]!)
      ) {
        width++;
      }
      let height = 1;
      grow: while (row + height < data.rows) {
        for (let dx = 0; dx < width; dx++) {
          if (visited[row + height]![col + dx] || !isBlockedTile(data.tiles[row + height]![col + dx]!)) {
            break grow;
          }
        }
        height++;
      }
      for (let dy = 0; dy < height; dy++) {
        for (let dx = 0; dx < width; dx++) visited[row + dy]![col + dx] = true;
      }
      rects.push({
        x: col * data.tileSize + (width * data.tileSize) / 2,
        y: row * data.tileSize + (height * data.tileSize) / 2,
        width: width * data.tileSize,
        height: height * data.tileSize
      });
    }
  }
  return rects;
}
