import Phaser from 'phaser';
import { getSalvageDefinition, STARTER_PICKAXE_ID } from '../data/veins';
import { materialName } from '../data/materials';
import {
  describeHarvestSuccess,
  evaluateMine,
  harvestItemId
} from './worldHarvest';
import {
  INTERACT_SALVAGE_MASK,
  INTERACT_VEIN_MASK,
  WorldEntityStore,
  cullWorldEntities,
  findNearestWorldEntity
} from './worldEcs';
import {
  TILE_COUNT,
  TILE_SIZE,
  TileId,
  buildCollisionRects,
  generateWorldData,
  hashSeed,
  isBlockedAt,
  isBlockedTile,
  isSolidTile,
  tileAt,
  type LandmarkData,
  type ResourceKind,
  type ResourceNodeData,
  type SalvageKind,
  type SalvagePropData,
  type SeedInput,
  type WorldData,
  type WorldGenOptions
} from './worldData';

export type {
  BiomeId,
  CollisionRect,
  DecorationData,
  LandmarkData,
  NodeRichness,
  ResourceKind,
  ResourceNodeData,
  SalvageKind,
  SalvagePropData,
  SeedInput,
  WorldData,
  WorldGenOptions
} from './worldData';

export {
  TILE_SIZE,
  WORLD_COLS,
  WORLD_HEIGHT,
  WORLD_ROWS,
  WORLD_WIDTH,
  buildCollisionRects,
  generateWorldData,
  hashSeed,
  isBlockedAt,
  worldFingerprint
} from './worldData';

export { evaluateMine, harvestItemId } from './worldHarvest';

export interface HarvestResult {
  ok: boolean;
  nodeId: string;
  kind?: ResourceKind;
  itemId?: string;
  amount: number;
  remaining: number;
  depleted: boolean;
  message: string;
}

export interface SalvageResult {
  ok: boolean;
  propId: string;
  kind?: SalvageKind;
  yields: Record<string, number>;
  message: string;
}

export interface NearbyInteractable {
  type: 'node' | 'salvage';
  id: string;
  x: number;
  y: number;
  distance: number;
  label: string;
}

interface LiveNode extends ResourceNodeData {
  sprite: Phaser.GameObjects.Sprite;
  label: Phaser.GameObjects.Text;
}

interface LiveSalvage extends SalvagePropData {
  sprite: Phaser.GameObjects.Sprite;
  collected: boolean;
}

interface CullSprite {
  x: number;
  y: number;
  sprite: Phaser.GameObjects.GameObject & { setVisible(value: boolean): unknown };
}

const TILESET_KEY = 'veinforge-tiles';
const ATLAS_KEY = 'veinforge-atlas';
const NODE_RANGE = 42;
const SALVAGE_RANGE = 38;
const CULL_PAD = 64;
const ATLAS_FRAME = 32;

function nodeGlyph(kind: ResourceKind): string {
  if (kind === 'copper') return 'Cu';
  if (kind === 'tin') return 'Sn';
  if (kind === 'coal') return 'C';
  return 'Fe';
}

function tileNoise(tile: number, x: number, y: number): number {
  let n = Math.imul(tile + 17, 374761393) + Math.imul(x + 3, 668265263) + Math.imul(y + 5, 1274126177);
  n = Math.imul(n ^ (n >>> 13), 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function mixChannel(a: number, b: number, t: number): number {
  return Math.round(a + (b - a) * t);
}

function mixColor(a: number, b: number, t: number): number {
  const ar = (a >> 16) & 255;
  const ag = (a >> 8) & 255;
  const ab = a & 255;
  const br = (b >> 16) & 255;
  const bg = (b >> 8) & 255;
  const bb = b & 255;
  return (mixChannel(ar, br, t) << 16) | (mixChannel(ag, bg, t) << 8) | mixChannel(ab, bb, t);
}

function salvageLabel(kind: SalvageKind): string {
  return getSalvageDefinition(kind)?.label ?? kind.replace(/_/g, ' ');
}

export class WorldGenerator {
  private data: WorldData;
  private map?: Phaser.Tilemaps.Tilemap;
  private groundLayer?: Phaser.Tilemaps.TilemapLayer;
  private obstacleColliders?: Phaser.Physics.Arcade.StaticGroup;
  private nodes: LiveNode[] = [];
  private salvage: LiveSalvage[] = [];
  private decorations: CullSprite[] = [];
  private landmarks: CullSprite[] = [];
  private generated = false;
  private equippedTool: string | null = STARTER_PICKAXE_ID;
  private readonly entities = new WorldEntityStore();
  private readonly viewScratch = { left: 0, top: 0, right: 0, bottom: 0 };
  private visibleEntities = 0;
  private culledEntities = 0;

  constructor(
    private scene: Phaser.Scene,
    private seed: SeedInput = 42,
    private options: WorldGenOptions = {}
  ) {
    this.data = generateWorldData(this.seed, this.options);
  }

  generate(): WorldData {
    this.clearVisuals();
    this.data = generateWorldData(this.seed, this.options);
    this.entities.loadWorld(this.data);
    this.ensureTextures();
    this.drawTerrain();
    this.buildObstacleColliders();
    this.drawDecorations();
    this.drawLandmarks();
    this.drawNodes();
    this.drawSalvage();
    this.generated = true;
    return this.getWorldData();
  }

  getEntityStore(): WorldEntityStore {
    return this.entities;
  }

  regenerate(seed: SeedInput): WorldData {
    this.seed = seed;
    return this.generate();
  }

  getSeed(): number {
    return this.data.seed;
  }

  getSeedLabel(): string {
    return this.data.seedLabel;
  }

  getSeedInput(): SeedInput {
    return this.seed;
  }

  getWorldData(): WorldData {
    return {
      ...this.data,
      tiles: this.data.tiles.map((row) => row.slice()),
      biomes: this.data.biomes.map((row) => row.slice()),
      nodes: this.data.nodes.map((node) => ({ ...node })),
      salvage: this.data.salvage.map((prop) => ({ ...prop, yields: { ...prop.yields } })),
      decorations: this.data.decorations.map((deco) => ({ ...deco })),
      landmarks: this.data.landmarks.map((landmark) => ({ ...landmark }))
    };
  }

  getSpawnPoint(): { x: number; y: number } {
    return { x: this.data.spawn.x, y: this.data.spawn.y };
  }

  getWorldSize(): { width: number; height: number } {
    return { width: this.data.width, height: this.data.height };
  }

  getGroundLayer(): Phaser.Tilemaps.TilemapLayer | undefined {
    return this.groundLayer;
  }

  getGroundColliders(): Phaser.Physics.Arcade.StaticGroup | undefined {
    return this.obstacleColliders;
  }

  getObstacleColliders(): Phaser.Physics.Arcade.StaticGroup | undefined {
    return this.obstacleColliders;
  }

  getCullStats(): { visible: number; culled: number } {
    return { visible: this.visibleEntities, culled: this.culledEntities };
  }

  cullToCamera(camera: Phaser.Cameras.Scene2D.Camera): void {
    const view = camera.worldView;
    this.viewScratch.left = view.x - CULL_PAD;
    this.viewScratch.top = view.y - CULL_PAD;
    this.viewScratch.right = view.right + CULL_PAD;
    this.viewScratch.bottom = view.bottom + CULL_PAD;
    const stats = cullWorldEntities(this.entities, this.viewScratch);
    this.applyEntityVisibility();
    this.visibleEntities = stats.visible;
    this.culledEntities = stats.culled;
  }

  private applyEntityVisibility(): void {
    const store = this.entities;
    for (let i = 0; i < store.count; i++) {
      const visible = store.visible[i] === 1;
      const kind = store.kind[i]!;
      if (kind === 1) {
        const node = this.nodes[store.spriteIndex[i]!];
        if (!node) continue;
        node.sprite.setVisible(visible);
        node.label.setVisible(visible);
      } else if (kind === 2 || kind === 3) {
        const prop = this.salvage[store.spriteIndex[i]!];
        if (!prop || prop.collected) continue;
        prop.sprite.setVisible(visible);
      } else if (kind === 4) {
        const deco = this.decorations[store.spriteIndex[i]!];
        deco?.sprite.setVisible(visible);
      } else if (kind === 5) {
        const landmark = this.landmarks[store.spriteIndex[i]!];
        landmark?.sprite.setVisible(visible);
      }
    }
  }

  getLandmarks(): LandmarkData[] {
    return this.data.landmarks.map((landmark) => ({ ...landmark }));
  }

  setEquippedTool(toolId: string | null): void {
    this.equippedTool = toolId;
  }

  getEquippedTool(): string | null {
    return this.equippedTool;
  }

  getResourceNodes(kind?: ResourceKind): ResourceNodeData[] {
    return this.nodes
      .filter((node) => (kind ? node.kind === kind : true))
      .map((node) => this.publicNode(node));
  }

  getNode(id: string): ResourceNodeData | undefined {
    const node = this.nodes.find((entry) => entry.id === id);
    return node ? this.publicNode(node) : undefined;
  }

  getSalvageProps(): SalvagePropData[] {
    return this.salvage
      .filter((prop) => !prop.collected)
      .map((prop) => this.publicSalvage(prop));
  }

  getSalvage(id: string): SalvagePropData | undefined {
    const prop = this.salvage.find((entry) => entry.id === id && !entry.collected);
    return prop ? this.publicSalvage(prop) : undefined;
  }

  getNearestNode(x: number, y: number, maxDistance = NODE_RANGE, kind?: ResourceKind): ResourceNodeData | undefined {
    const hit = findNearestWorldEntity(this.entities, x, y, maxDistance, INTERACT_VEIN_MASK);
    if (!hit) return undefined;
    const node = this.nodes.find((entry) => entry.id === this.entities.ids[hit.id]);
    if (!node) return undefined;
    if (kind && node.kind !== kind) {
      let best: LiveNode | undefined;
      let bestDist = maxDistance;
      for (let i = 0; i < this.entities.count; i++) {
        if (this.entities.active[i] === 0 || this.entities.kind[i] !== 1) continue;
        const candidate = this.nodes.find((entry) => entry.id === this.entities.ids[i]);
        if (!candidate || candidate.kind !== kind) continue;
        const dist = Math.hypot(this.entities.x[i]! - x, this.entities.y[i]! - y);
        if (dist <= bestDist) {
          best = candidate;
          bestDist = dist;
        }
      }
      return best ? this.publicNode(best) : undefined;
    }
    node.remaining = this.entities.remaining[hit.id]!;
    return this.publicNode(node);
  }

  getNearestSalvage(x: number, y: number, maxDistance = SALVAGE_RANGE): SalvagePropData | undefined {
    const hit = findNearestWorldEntity(this.entities, x, y, maxDistance, INTERACT_SALVAGE_MASK);
    if (!hit) return undefined;
    const prop = this.salvage.find((entry) => entry.id === this.entities.ids[hit.id] && !entry.collected);
    return prop ? this.publicSalvage(prop) : undefined;
  }

  getNearbyInteractable(x: number, y: number): NearbyInteractable | undefined {
    const node = this.getNearestNode(x, y);
    const prop = this.getNearestSalvage(x, y);
    const nodeDist = node ? Phaser.Math.Distance.Between(x, y, node.x, node.y) : Number.POSITIVE_INFINITY;
    const propDist = prop ? Phaser.Math.Distance.Between(x, y, prop.x, prop.y) : Number.POSITIVE_INFINITY;
    if (!node && !prop) return undefined;
    if (node && nodeDist <= propDist) {
      return {
        type: 'node',
        id: node.id,
        x: node.x,
        y: node.y,
        distance: nodeDist,
        label: `${materialName(node.itemId)} (${node.remaining}/${node.maxYield})`
      };
    }
    if (prop) {
      return {
        type: 'salvage',
        id: prop.id,
        x: prop.x,
        y: prop.y,
        distance: propDist,
        label: salvageLabel(prop.kind)
      };
    }
    return undefined;
  }

  harvestNode(id: string, amount = 1, toolId: string | null = this.equippedTool): HarvestResult {
    const node = this.nodes.find((entry) => entry.id === id);
    if (!node) {
      return { ok: false, nodeId: id, amount: 0, remaining: 0, depleted: true, message: 'No resource node found.' };
    }
    const check = evaluateMine(this.publicNode(node), toolId);
    if (!check.ok) {
      return {
        ok: false,
        nodeId: id,
        kind: node.kind,
        itemId: harvestItemId(node),
        amount: 0,
        remaining: node.remaining,
        depleted: node.remaining <= 0,
        message: check.message
      };
    }
    const taken = Math.max(1, Math.min(amount, node.remaining));
    node.remaining -= taken;
    const stored = this.data.nodes.find((entry) => entry.id === id);
    if (stored) stored.remaining = node.remaining;
    this.entities.setVeinRemaining(id, node.remaining);
    this.refreshNodeVisual(node);
    return {
      ok: true,
      nodeId: id,
      kind: node.kind,
      itemId: harvestItemId(node),
      amount: taken,
      remaining: node.remaining,
      depleted: node.remaining <= 0,
      message: describeHarvestSuccess(node, taken, node.remaining)
    };
  }

  salvageProp(id: string): SalvageResult {
    const prop = this.salvage.find((entry) => entry.id === id);
    if (!prop || prop.collected) {
      return { ok: false, propId: id, yields: {}, message: 'Nothing left to salvage.' };
    }
    prop.collected = true;
    prop.sprite.setVisible(false);
    prop.sprite.disableInteractive();
    this.entities.deactivateSalvage(id);
    this.data.salvage = this.data.salvage.filter((entry) => entry.id !== id);
    return {
      ok: true,
      propId: id,
      kind: prop.kind,
      yields: { ...prop.yields },
      message: `Salvaged ${salvageLabel(prop.kind)}: ${formatYields(prop.yields)}.`
    };
  }

  interactNearest(x: number, y: number, toolId: string | null = this.equippedTool): HarvestResult | SalvageResult | undefined {
    const nearby = this.getNearbyInteractable(x, y);
    if (!nearby) return undefined;
    if (nearby.type === 'node') return this.harvestNode(nearby.id, 1, toolId);
    return this.salvageProp(nearby.id);
  }

  isSolidAt(worldX: number, worldY: number): boolean {
    return isSolidTile(this.getTileAt(worldX, worldY));
  }

  isBlockedAt(worldX: number, worldY: number): boolean {
    return isBlockedAt(this.data, worldX, worldY);
  }

  getTileAt(worldX: number, worldY: number): number {
    return tileAt(this.data, worldX, worldY);
  }

  destroy(): void {
    this.clearVisuals();
    this.generated = false;
  }

  private publicNode(node: LiveNode): ResourceNodeData {
    return {
      id: node.id,
      kind: node.kind,
      veinId: node.veinId,
      itemId: node.itemId,
      x: node.x,
      y: node.y,
      tileX: node.tileX,
      tileY: node.tileY,
      remaining: node.remaining,
      maxYield: node.maxYield,
      richness: node.richness,
      depth: node.depth,
      requiredHardness: node.requiredHardness,
      minToolTier: node.minToolTier,
      starterAccessible: node.starterAccessible
    };
  }

  private publicSalvage(prop: LiveSalvage): SalvagePropData {
    return {
      id: prop.id,
      kind: prop.kind,
      x: prop.x,
      y: prop.y,
      tileX: prop.tileX,
      tileY: prop.tileY,
      yields: { ...prop.yields }
    };
  }

  private ensureTextures(): void {
    if (!this.scene.textures.exists(TILESET_KEY)) {
      this.buildTileset();
    }
    if (!this.scene.textures.exists(ATLAS_KEY)) {
      this.buildAtlas();
    }
    if (!this.scene.textures.exists('player')) {
      this.buildPlayerTexture();
    }
  }

  private buildTileset(): void {
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);

    const paint = (index: number, colorAt: (x: number, y: number, n: number) => number) => {
      const origin = index * TILE_SIZE;
      for (let y = 0; y < TILE_SIZE; y++) {
        for (let x = 0; x < TILE_SIZE; x++) {
          g.fillStyle(colorAt(x, y, tileNoise(index, x, y)), 1);
          g.fillRect(origin + x, y, 1, 1);
        }
      }
    };

    const soil = (n: number, wet = false) => {
      const base = wet ? 0x3d3428 : 0x4a3828;
      const dark = wet ? 0x2c261e : 0x34261c;
      const light = wet ? 0x524838 : 0x5c4634;
      return n > 0.82 ? light : n < 0.18 ? dark : mixColor(base, dark, n * 0.35);
    };

    paint(TileId.Grass, (_x, _y, n) => {
      if (n > 0.88) return 0x5a6840;
      if (n > 0.55) return 0x4d5c34;
      if (n < 0.16) return 0x3a3224;
      return n > 0.28 ? 0x3f4c2c : 0x465434;
    });

    paint(TileId.Dirt, (_x, y, n) => {
      const crack = y % 7 === 0 && n > 0.62;
      return crack ? 0x2a2018 : soil(n);
    });

    paint(TileId.Stone, (x, y, n) => {
      const crack = (x + y * 2) % 11 === 0 && n > 0.45;
      if (crack) return 0x3a3630;
      return n > 0.78 ? 0x6a655c : n < 0.2 ? 0x45423c : 0x56524a;
    });

    paint(TileId.Sand, (x, y, n) => {
      const ripple = Math.sin((x + y * 0.4) * 0.7) > 0.35;
      if (n > 0.9) return 0xc4ae78;
      if (ripple) return 0xa89060;
      return n < 0.2 ? 0x8a7348 : 0x9a8454;
    });

    paint(TileId.Water, (x, y, n) => {
      const band = (y + Math.floor(x / 3)) % 5 === 0;
      if (band) return 0x2f4c52;
      return n > 0.7 ? 0x3a5c60 : 0x243e44;
    });

    paint(TileId.Trail, (_x, _y, n) => (n > 0.7 ? 0x6a5640 : n < 0.25 ? 0x4a3a2a : 0x5a4634));

    paint(TileId.Moss, (x, y, n) => {
      if ((x + y) % 8 === 0) return 0x2c3824;
      if (n > 0.6) return 0x3f4e30;
      return soil(n, true);
    });

    paint(TileId.Clay, (_x, y, n) => {
      if (y % 5 === 0) return 0x5a3c2c;
      return n > 0.75 ? 0x7a5440 : n < 0.22 ? 0x4e3428 : 0x684838;
    });

    paint(TileId.DryGrass, (_x, _y, n) => (n > 0.6 ? 0x7a6a3c : n < 0.22 ? 0x4a3828 : 0x655830));

    paint(TileId.CopperRock, (x, y, n) => {
      const host = n > 0.78 ? 0x5e5a52 : n < 0.2 ? 0x45423c : 0x524e46;
      if (n > 0.86) return 0x3f9a7c;
      if (n > 0.72) return 0xc46a2d;
      if ((x === 8 || x === 15) && y > 7 && y < 17) return 0xa85a28;
      return host;
    });

    paint(TileId.TinRock, (x, y, n) => {
      const host = n > 0.78 ? 0x5e5a52 : n < 0.2 ? 0x45423c : 0x524e46;
      if (n > 0.88) return 0xd7e6ef;
      if (n > 0.74) return 0x8fb0c4;
      if ((x + y) % 9 === 0) return 0xb7c9d4;
      return host;
    });

    paint(TileId.Boulder, (x, y, n) => {
      const dx = x - 12;
      const dy = y - 12;
      if (dx * dx + dy * dy > 90) return 0x3f4c2c;
      if (n > 0.8) return 0x6a655c;
      return 0x4a463e;
    });

    paint(TileId.Cliff, (x, y, n) => {
      if (x < 3 || y < 3) return 0x2e2c28;
      if ((x + y) % 6 === 0) return 0x3a3832;
      return n > 0.7 ? 0x4e4a44 : 0x3c3a34;
    });

    paint(TileId.CoalRock, (_x, y, n) => {
      if (n > 0.9) return 0x8a9094;
      if (n > 0.7 || y === 11) return 0x1c1e20;
      return 0x3a3834;
    });

    paint(TileId.IronRock, (x, y, n) => {
      const host = n > 0.75 ? 0x4e4a44 : 0x3e3a36;
      if (n > 0.86) return 0xc46a3a;
      if (n > 0.7) return 0x8a4030;
      if (x === 10 && y > 6 && y < 18) return 0xa05038;
      return host;
    });

    paint(TileId.Clearing, (_x, _y, n) => (n > 0.75 ? 0x6a5a40 : n < 0.2 ? 0x4a3c2c : 0x5a4a34));

    paint(TileId.Forest, (x, y, n) => {
      if (n > 0.82) return 0x2c3a24;
      if ((x + y) % 7 === 0) return 0x24301e;
      return n < 0.2 ? 0x3a3224 : 0x314028;
    });

    g.generateTexture(TILESET_KEY, TILE_COUNT * TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private buildPlayerTexture(): void {
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x3d4a3a, 1);
    g.fillCircle(12, 12, 10);
    g.fillStyle(0x6a4a32, 1);
    g.fillCircle(12, 12, 6);
    g.fillStyle(0xc4a882, 1);
    g.fillCircle(12, 10, 4);
    g.fillStyle(0x2a241c, 1);
    g.fillRect(10, 9, 1, 1);
    g.fillRect(13, 9, 1, 1);
    g.generateTexture('player', 24, 24);
    g.destroy();
  }

  private buildAtlas(): void {
    const frames = [
      'node-copper', 'node-tin', 'node-coal', 'node-iron',
      'salvage-wood_crate', 'salvage-copper_scrap', 'salvage-tin_scrap',
      'salvage-mixed_scrap', 'salvage-rusted_barrel', 'salvage-charcoal_pit',
      'deco-tree', 'deco-bush', 'deco-rock', 'deco-reed', 'landmark-mine',
      'salvage-drop_pod', 'landmark-drop-pod'
    ];
    const cols = 5;
    const rows = Math.ceil(frames.length / cols);
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    const drawFrame = (index: number, paint: (ox: number, oy: number) => void) => {
      const ox = (index % cols) * ATLAS_FRAME;
      const oy = Math.floor(index / cols) * ATLAS_FRAME;
      paint(ox, oy);
    };

    drawFrame(0, (ox, oy) => {
      g.fillStyle(0x3f3b34, 1);
      g.fillCircle(ox + 16, oy + 17, 12);
      g.fillStyle(0xc46a2d, 1);
      g.fillCircle(ox + 16, oy + 16, 9);
      g.fillStyle(0x3f9a7c, 1);
      g.fillCircle(ox + 12, oy + 13, 2);
    });
    drawFrame(1, (ox, oy) => {
      g.fillStyle(0x3f3b34, 1);
      g.fillCircle(ox + 16, oy + 17, 12);
      g.fillStyle(0xd5e2ea, 1);
      g.fillCircle(ox + 16, oy + 16, 9);
      g.fillStyle(0x9ec4de, 1);
      g.fillCircle(ox + 19, oy + 14, 2);
    });
    drawFrame(2, (ox, oy) => {
      g.fillStyle(0x3f3b34, 1);
      g.fillCircle(ox + 16, oy + 17, 12);
      g.fillStyle(0x2a2c2e, 1);
      g.fillCircle(ox + 16, oy + 16, 9);
      g.fillStyle(0xb8c0c6, 1);
      g.fillCircle(ox + 13, oy + 13, 2);
    });
    drawFrame(3, (ox, oy) => {
      g.fillStyle(0x3f3b34, 1);
      g.fillCircle(ox + 16, oy + 17, 12);
      g.fillStyle(0xb55232, 1);
      g.fillCircle(ox + 16, oy + 16, 9);
      g.fillStyle(0xe08a4a, 1);
      g.fillCircle(ox + 18, oy + 13, 2);
    });
    drawFrame(4, (ox, oy) => {
      g.fillStyle(0x6a4e32, 1);
      g.fillRect(ox + 7, oy + 9, 18, 14);
      g.fillStyle(0x5a4028, 1);
      g.fillRect(ox + 7, oy + 15, 18, 2);
    });
    drawFrame(5, (ox, oy) => {
      g.fillStyle(0xb86a32, 1);
      g.fillTriangle(ox + 8, oy + 22, ox + 16, oy + 8, ox + 24, oy + 22);
    });
    drawFrame(6, (ox, oy) => {
      g.fillStyle(0xb7c8d2, 1);
      g.fillTriangle(ox + 8, oy + 22, ox + 16, oy + 8, ox + 24, oy + 22);
    });
    drawFrame(7, (ox, oy) => {
      g.fillStyle(0x8a6a48, 1);
      g.fillTriangle(ox + 8, oy + 22, ox + 16, oy + 8, ox + 24, oy + 22);
    });
    drawFrame(8, (ox, oy) => {
      g.fillStyle(0x6a4030, 1);
      g.fillCircle(ox + 16, oy + 16, 9);
      g.fillStyle(0x8a4a32, 1);
      g.fillRect(ox + 8, oy + 15, 16, 2);
    });
    drawFrame(9, (ox, oy) => {
      g.fillStyle(0x2a2622, 1);
      g.fillEllipse(ox + 16, oy + 17, 18, 12);
      g.fillStyle(0xb85a28, 1);
      g.fillCircle(ox + 14, oy + 16, 2);
    });
    drawFrame(10, (ox, oy) => {
      g.fillStyle(0x3a4a2c, 1);
      g.fillCircle(ox + 16, oy + 16, 10);
      g.fillStyle(0x2c3824, 1);
      g.fillCircle(ox + 18, oy + 18, 5);
    });
    drawFrame(11, (ox, oy) => {
      g.fillStyle(0x3d4a30, 1);
      g.fillEllipse(ox + 16, oy + 17, 16, 10);
    });
    drawFrame(12, (ox, oy) => {
      g.fillStyle(0x5c5850, 1);
      g.fillCircle(ox + 16, oy + 16, 6);
    });
    drawFrame(13, (ox, oy) => {
      g.fillStyle(0x5a6840, 1);
      g.fillRect(ox + 15, oy + 8, 3, 16);
    });
    drawFrame(14, (ox, oy) => {
      g.fillStyle(0x4a3424, 1);
      g.fillRect(ox + 4, oy + 10, 24, 16);
      g.fillStyle(0x6a4a2c, 1);
      g.fillRect(ox + 4, oy + 8, 24, 4);
    });
    drawFrame(15, (ox, oy) => {
      g.fillStyle(0x6a4030, 1);
      g.fillRoundedRect(ox + 6, oy + 8, 20, 16, 3);
      g.fillStyle(0xc46a22, 1);
      g.fillRect(ox + 8, oy + 10, 16, 4);
      g.fillStyle(0x8a8478, 1);
      g.fillRect(ox + 10, oy + 16, 12, 5);
    });
    drawFrame(16, (ox, oy) => {
      g.fillStyle(0x5a4630, 1);
      g.fillRect(ox + 5, oy + 12, 22, 12);
      g.fillStyle(0xc46a22, 1);
      g.fillRect(ox + 7, oy + 8, 18, 6);
      g.fillStyle(0x2a241c, 1);
      g.fillRect(ox + 14, oy + 14, 4, 8);
    });

    g.generateTexture(ATLAS_KEY, cols * ATLAS_FRAME, rows * ATLAS_FRAME);
    g.destroy();
    const texture = this.scene.textures.get(ATLAS_KEY);
    frames.forEach((name, index) => {
      texture.add(
        name,
        0,
        (index % cols) * ATLAS_FRAME,
        Math.floor(index / cols) * ATLAS_FRAME,
        ATLAS_FRAME,
        ATLAS_FRAME
      );
    });
  }

  private drawTerrain(): void {
    this.map = this.scene.make.tilemap({
      tileWidth: this.data.tileSize,
      tileHeight: this.data.tileSize,
      width: this.data.cols,
      height: this.data.rows
    });
    const tileset = this.map.addTilesetImage(TILESET_KEY, TILESET_KEY, this.data.tileSize, this.data.tileSize, 0, 0, 0);
    if (!tileset) {
      throw new Error('Failed to create world tileset.');
    }
    const layer = this.map.createBlankLayer('ground', tileset, 0, 0, this.data.cols, this.data.rows);
    if (!layer) {
      throw new Error('Failed to create world tile layer.');
    }
    for (let row = 0; row < this.data.rows; row++) {
      for (let col = 0; col < this.data.cols; col++) {
        layer.putTileAt(this.data.tiles[row]![col]!, col, row);
      }
    }
    layer.setDepth(0);
    layer.setCullPadding(4, 4);
    layer.skipCull = false;
    this.groundLayer = layer;
  }

  private buildObstacleColliders(): void {
    this.obstacleColliders = this.scene.physics.add.staticGroup();
    for (const rect of buildCollisionRects(this.data)) {
      const body = this.scene.add.rectangle(rect.x, rect.y, rect.width, rect.height, 0x000000, 0);
      this.scene.physics.add.existing(body, true);
      this.obstacleColliders.add(body);
    }
  }

  private drawDecorations(): void {
    for (const deco of this.data.decorations) {
      const sprite = this.scene.add.sprite(deco.x, deco.y, ATLAS_KEY, `deco-${deco.kind}`).setDepth(1);
      this.decorations.push({ x: deco.x, y: deco.y, sprite });
      const entityId = this.entities.ids.indexOf(deco.id);
      if (entityId >= 0) this.entities.setSpriteIndex(entityId, this.decorations.length - 1);
    }
  }

  private drawLandmarks(): void {
    for (const landmark of this.data.landmarks) {
      const frame = landmark.kind === 'drop_pod' ? 'landmark-drop-pod' : 'landmark-mine';
      const sprite = this.scene.add.sprite(landmark.x, landmark.y, ATLAS_KEY, frame).setDepth(2);
      if (landmark.kind === 'drop_pod') sprite.setScale(1.25);
      this.landmarks.push({ x: landmark.x, y: landmark.y, sprite });
      const entityId = this.entities.ids.indexOf(landmark.id);
      if (entityId >= 0) this.entities.setSpriteIndex(entityId, this.landmarks.length - 1);
    }
  }

  private drawNodes(): void {
    this.nodes = [];
    this.data.nodes.forEach((node) => {
      const sprite = this.scene.add.sprite(node.x, node.y, ATLAS_KEY, `node-${node.kind}`).setDepth(3);
      sprite.setScale(node.richness === 'rich' ? 1.15 : 1);
      const label = this.scene.add.text(node.x, node.y + 14, nodeGlyph(node.kind), {
        fontSize: '10px',
        color: node.kind === 'tin' ? '#d7e6ef' : '#f0d2a8',
        stroke: '#1a1612',
        strokeThickness: 3
      }).setOrigin(0.5, 0).setDepth(3);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.scene.events.emit('world-node-down', { nodeId: node.id, pointer });
      });
      const live = { ...node, sprite, label };
      const entityId = this.entities.nodeIndexById.get(node.id);
      if (entityId !== undefined) this.entities.setSpriteIndex(entityId, this.nodes.length);
      this.nodes.push(live);
      return live;
    });
  }

  private drawSalvage(): void {
    this.salvage = [];
    this.data.salvage.forEach((prop) => {
      const sprite = this.scene.add.sprite(prop.x, prop.y, ATLAS_KEY, `salvage-${prop.kind}`).setDepth(3);
      sprite.setInteractive({ useHandCursor: true });
      sprite.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.scene.events.emit('world-salvage-down', { propId: prop.id, pointer });
      });
      const live = { ...prop, sprite, collected: false };
      const entityId = this.entities.salvageIndexById.get(prop.id);
      if (entityId !== undefined) this.entities.setSpriteIndex(entityId, this.salvage.length);
      this.salvage.push(live);
      return live;
    });
  }

  private refreshNodeVisual(node: LiveNode): void {
    const scale = node.remaining <= 0 ? 0.55 : (node.richness === 'rich' ? 1.15 : 1) * (0.75 + 0.25 * (node.remaining / node.maxYield));
    node.sprite.setScale(scale);
    node.sprite.setAlpha(node.remaining <= 0 ? 0.55 : 1);
    node.label.setText(node.remaining <= 0 ? 'spent' : nodeGlyph(node.kind));
    if (node.remaining <= 0) {
      node.sprite.disableInteractive();
    }
  }

  private clearVisuals(): void {
    if (!this.generated && !this.groundLayer && this.nodes.length === 0) return;
    this.groundLayer?.destroy();
    this.groundLayer = undefined;
    this.obstacleColliders?.clear(true, true);
    this.obstacleColliders = undefined;
    this.map?.destroy();
    this.map = undefined;
    for (const deco of this.decorations) deco.sprite.destroy();
    this.decorations = [];
    for (const landmark of this.landmarks) landmark.sprite.destroy();
    this.landmarks = [];
    for (const node of this.nodes) {
      node.sprite.destroy();
      node.label.destroy();
    }
    this.nodes = [];
    for (const prop of this.salvage) prop.sprite.destroy();
    this.salvage = [];
  }
}

function formatYields(yields: Record<string, number>): string {
  return Object.entries(yields)
    .map(([itemId, amount]) => `${amount} ${materialName(itemId)}`)
    .join(', ');
}

export function resolveSeedFromUrl(defaultSeed: SeedInput = 42): SeedInput {
  if (typeof window === 'undefined') return defaultSeed;
  const raw = new URLSearchParams(window.location.search).get('seed');
  if (raw === null || raw.trim() === '') return defaultSeed;
  const trimmed = raw.trim();
  const asNumber = Number(trimmed);
  if (Number.isFinite(asNumber) && String(asNumber) === trimmed) return asNumber;
  return trimmed;
}

export function writeSeedToUrl(seed: SeedInput): void {
  if (typeof window === 'undefined') return;
  const url = new URL(window.location.href);
  url.searchParams.set('seed', String(seed));
  window.history.replaceState({}, '', url);
}

export { hashSeed as hashWorldSeed };

export function isBlockedTileAt(tile: number): boolean {
  return isBlockedTile(tile);
}
