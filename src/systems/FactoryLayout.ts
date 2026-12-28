import {
  Dir,
  FactorySimulator,
  UndergroundRole,
} from './Factory';
import { TILE_SIZE, TileId, type WorldData } from './worldData';
import { Layer } from './Factory';

const SAMPLE_WIDTH = 16;
const SAMPLE_HEIGHT = 3;

export interface SampleFactoryResult {
  originX: number;
  originY: number;
  row: number;
  entityCount: number;
  message: string;
}

export interface FactoryPad {
  originX: number;
  originY: number;
  width: number;
  height: number;
}

export function snapWorldToTile(worldX: number, worldY: number, tileSize = TILE_SIZE): { x: number; y: number } {
  return {
    x: Math.floor(worldX / tileSize),
    y: Math.floor(worldY / tileSize),
  };
}

export function validateGridPlacement(
  factory: FactorySimulator,
  worldX: number,
  worldY: number,
  layer: Layer = Layer.Ground,
  tileSize = TILE_SIZE,
): { ok: boolean; x: number; y: number; layer: Layer; reason: string } {
  const tile = snapWorldToTile(worldX, worldY, tileSize);
  const result = factory.validatePlacement(tile.x, tile.y, layer);
  return { ok: result.ok, x: tile.x, y: tile.y, layer, reason: result.reason };
}

function isOpenTile(data: WorldData, x: number, y: number): boolean {
  if (x < 0 || y < 0 || x >= data.cols || y >= data.rows) return false;
  return data.tiles[y]![x] === TileId.Air;
}

function padIsOpen(data: WorldData, originX: number, originY: number, width: number, height: number): boolean {
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (!isOpenTile(data, originX + x, originY + y)) return false;
    }
  }
  return true;
}

/** Find a 2D air pad near spawn for free-plane factory placement. */
export function findFactoryPad(
  data: WorldData,
  width = SAMPLE_WIDTH,
  height = SAMPLE_HEIGHT,
): FactoryPad {
  const spawnX = data.spawn.tileX;
  const spawnY = data.spawn.tileY;
  let best: (FactoryPad & { score: number }) | null = null;

  // Sit the pad on the air row just above the surface so the factory is not floating in the sky.
  const preferredBottom = Math.max(height, spawnY - 1);
  const minY = 1;
  const maxY = Math.max(minY, spawnY - 1);
  for (let originY = minY; originY <= maxY - height + 1; originY++) {
    for (let originX = 1; originX <= data.cols - width - 1; originX++) {
      if (!padIsOpen(data, originX, originY, width, height)) continue;
      const bottom = originY + height - 1;
      const midX = originX + width / 2;
      const dist = Math.abs(midX - (spawnX + 4));
      const floatPenalty = Math.abs(bottom - preferredBottom) * 24;
      const coversSpawn =
        spawnX >= originX && spawnX < originX + width && spawnY - 1 >= originY && spawnY - 1 < originY + height;
      const score = dist + floatPenalty + (coversSpawn ? 8 : 0);
      if (!best || score < best.score) {
        best = { originX, originY, width, height, score };
      }
    }
  }

  if (best) return best;
  return {
    originX: Math.max(1, Math.min(data.cols - width - 1, spawnX + 3)),
    originY: Math.max(1, spawnY - height),
    width,
    height,
  };
}

/**
 * Place a compact 4-way factory on a free-plane pad near spawn.
 * Main line runs east; splitter feeds a north lane; assembler sits on the south lane.
 */
export function placeSampleFactory(factory: FactorySimulator, data: WorldData): SampleFactoryResult {
  const pad = findFactoryPad(data, SAMPLE_WIDTH, SAMPLE_HEIGHT);
  const x = pad.originX;
  const y = pad.originY + 1;

  const input = factory.placeContainer(x, y);
  factory.insertIntoContainer(input, 'copper_ore', 24);
  factory.placeInserter(x + 1, y, Dir.East);
  factory.placeBelt(x + 2, y, Dir.East);
  factory.placeBelt(x + 3, y, Dir.East);
  factory.placeUndergroundBelt(x + 4, y, Dir.East, UndergroundRole.In);
  factory.placeUndergroundBelt(x + 7, y, Dir.East, UndergroundRole.Out);
  factory.placeSplitter(x + 8, y, Dir.East);

  factory.placeBelt(x + 9, y, Dir.East);
  factory.placeInserter(x + 10, y, Dir.East);
  const smelter = factory.placeSmelter(x + 11, y);
  factory.insertIntoSmelter(smelter, 'wood', 8);
  factory.insertIntoSmelter(smelter, 'copper_ore', 2);
  factory.placeInserter(x + 12, y, Dir.East);
  factory.placeContainer(x + 13, y);

  factory.placeBelt(x + 8, y - 1, Dir.East);
  factory.placeBelt(x + 9, y - 1, Dir.East);
  factory.placeInserter(x + 10, y - 1, Dir.East);
  factory.placeContainer(x + 11, y - 1);

  const bronzeChest = factory.placeContainer(x, y + 1);
  factory.insertIntoContainer(bronzeChest, 'bronze', 8);
  factory.insertIntoContainer(bronzeChest, 'wood', 8);
  factory.placeInserter(x + 1, y + 1, Dir.East);
  factory.placeAssembler(x + 2, y + 1, Dir.East);
  factory.placeInserter(x + 3, y + 1, Dir.East);
  factory.placeContainer(x + 4, y + 1);

  factory.placeBelt(x + 14, y, Dir.South);
  factory.placeContainer(x + 14, y + 1);

  return {
    originX: x,
    originY: y,
    row: y,
    entityCount: factory.getEntityCount(),
    message: `Sample factory running at tile ${x},${y}  ·  ${factory.getEntityCount()} machines`,
  };
}
