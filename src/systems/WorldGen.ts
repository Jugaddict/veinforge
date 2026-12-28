import Phaser from 'phaser';
import {
  TILE_COUNT,
  TILE_SIZE,
  TileId,
  generateWorldData,
  hashSeed,
  isBlockingTile,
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
  DecorationData,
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
  generateWorldData,
  hashSeed,
  worldFingerprint
} from './worldData';

export interface HarvestResult {
  ok: boolean;
  nodeId: string;
  kind?: ResourceKind;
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
  type: 'node' | 'salvage' | 'station';
  id: string;
  x: number;
  y: number;
  distance: number;
  label: string;
}

export interface WorldStationData {
  id: string;
  x: number;
  y: number;
}

export interface HarvestGateResult {
  allow: boolean;
  message?: string;
}

export type HarvestGate = (node: ResourceNodeData) => HarvestGateResult;

interface LiveNode extends ResourceNodeData {
  sprite: Phaser.GameObjects.Container;
  body: Phaser.GameObjects.Arc;
  label: Phaser.GameObjects.Text;
}

interface LiveSalvage extends SalvagePropData {
  sprite: Phaser.GameObjects.Container;
  collected: boolean;
}

interface LiveStation extends WorldStationData {
  sprite: Phaser.GameObjects.Container;
}

const TILESET_KEY = 'veinforge-tiles';
const NODE_RANGE = 52;
const SALVAGE_RANGE = 48;
const STATION_RANGE = 56;

function nodeColor(kind: ResourceKind, remaining: number, maxYield: number): number {
  if (remaining <= 0) return 0x555555;
  const t = remaining / maxYield;
  if (kind === 'copper') return t > 0.5 ? 0xb87333 : 0x8a5424;
  return t > 0.5 ? 0xc0c6ce : 0x8b9198;
}

function salvageColor(kind: SalvageKind): number {
  switch (kind) {
    case 'wood_crate': return 0x8b5a2b;
    case 'copper_scrap': return 0xb87333;
    case 'tin_scrap': return 0xb0b7c0;
    case 'mixed_scrap': return 0x9a7b4f;
    case 'rusted_barrel': return 0x6e4b3a;
  }
}

function salvageLabel(kind: SalvageKind): string {
  switch (kind) {
    case 'wood_crate': return 'crate';
    case 'copper_scrap': return 'copper scrap';
    case 'tin_scrap': return 'tin scrap';
    case 'mixed_scrap': return 'mixed scrap';
    case 'rusted_barrel': return 'barrel';
  }
}

export class WorldGenerator {
  private data: WorldData;
  private map?: Phaser.Tilemaps.Tilemap;
  private groundLayer?: Phaser.Tilemaps.TilemapLayer;
  private groundColliders?: Phaser.Physics.Arcade.StaticGroup;
  private nodes: LiveNode[] = [];
  private salvage: LiveSalvage[] = [];
  private stations: LiveStation[] = [];
  private decorations: Phaser.GameObjects.GameObject[] = [];
  private sky?: Phaser.GameObjects.Rectangle;
  private generated = false;
  private harvestGate?: HarvestGate;
  private interactor = { x: 0, y: 0 };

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
    this.ensureTextures();
    this.drawSky();
    this.drawTerrain();
    this.buildGroundColliders();
    this.drawDecorations();
    this.drawNodes();
    this.drawSalvage();
    this.drawStations();
    this.setInteractor(this.data.spawn.x, this.data.spawn.y);
    this.generated = true;
    return this.getWorldData();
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
      biomes: this.data.biomes.slice(),
      surfaceRows: this.data.surfaceRows.slice(),
      nodes: this.data.nodes.map((node) => ({ ...node })),
      salvage: this.data.salvage.map((prop) => ({ ...prop, yields: { ...prop.yields } })),
      decorations: this.data.decorations.map((deco) => ({ ...deco }))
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
    return this.groundColliders;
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
    let best: LiveNode | undefined;
    let bestDist = maxDistance;
    for (const node of this.nodes) {
      if (node.remaining <= 0) continue;
      if (kind && node.kind !== kind) continue;
      const dist = Phaser.Math.Distance.Between(x, y, node.x, node.y);
      if (dist <= bestDist) {
        best = node;
        bestDist = dist;
      }
    }
    return best ? this.publicNode(best) : undefined;
  }

  getNearestSalvage(x: number, y: number, maxDistance = SALVAGE_RANGE): SalvagePropData | undefined {
    let best: LiveSalvage | undefined;
    let bestDist = maxDistance;
    for (const prop of this.salvage) {
      if (prop.collected) continue;
      const dist = Phaser.Math.Distance.Between(x, y, prop.x, prop.y);
      if (dist <= bestDist) {
        best = prop;
        bestDist = dist;
      }
    }
    return best ? this.publicSalvage(best) : undefined;
  }

  getNearestStation(x: number, y: number, maxDistance = STATION_RANGE): WorldStationData | undefined {
    let best: LiveStation | undefined;
    let bestDist = maxDistance;
    for (const station of this.stations) {
      const dist = Phaser.Math.Distance.Between(x, y, station.x, station.y);
      if (dist <= bestDist) {
        best = station;
        bestDist = dist;
      }
    }
    return best ? { id: best.id, x: best.x, y: best.y } : undefined;
  }

  setInteractor(x: number, y: number): void {
    this.interactor = { x, y };
  }

  getStations(): WorldStationData[] {
    return this.stations.map((station) => ({ id: station.id, x: station.x, y: station.y }));
  }

  placeStation(id: string, x?: number, y?: number): WorldStationData | undefined {
    if (this.stations.some((station) => station.id === id)) {
      return this.stations.find((station) => station.id === id);
    }
    const spawn = this.getSpawnPoint();
    const offset = id === 'furnace' ? 36 : id === 'forge' ? -36 : 0;
    const station = this.makeStation(id, x ?? spawn.x + offset, y ?? spawn.y + 48);
    this.stations.push(station);
    return { id: station.id, x: station.x, y: station.y };
  }

  inRange(x: number, y: number, targetX: number, targetY: number, range: number): boolean {
    return Phaser.Math.Distance.Between(x, y, targetX, targetY) <= range;
  }

  getNearbyInteractable(x: number, y: number): NearbyInteractable | undefined {
    const node = this.getNearestNode(x, y);
    const prop = this.getNearestSalvage(x, y);
    const station = this.getNearestStation(x, y);
    const candidates: NearbyInteractable[] = [];
    if (node) {
      candidates.push({
        type: 'node',
        id: node.id,
        x: node.x,
        y: node.y,
        distance: Phaser.Math.Distance.Between(x, y, node.x, node.y),
        label: `${node.kind} vein (${node.remaining}/${node.maxYield})`
      });
    }
    if (prop) {
      candidates.push({
        type: 'salvage',
        id: prop.id,
        x: prop.x,
        y: prop.y,
        distance: Phaser.Math.Distance.Between(x, y, prop.x, prop.y),
        label: salvageLabel(prop.kind)
      });
    }
    if (station) {
      candidates.push({
        type: 'station',
        id: station.id,
        x: station.x,
        y: station.y,
        distance: Phaser.Math.Distance.Between(x, y, station.x, station.y),
        label: `${station.id.replace(/_/g, ' ')} station`
      });
    }
    candidates.sort((a, b) => a.distance - b.distance);
    return candidates[0];
  }

  setHarvestGate(gate?: HarvestGate): void {
    this.harvestGate = gate;
  }

  harvestNode(id: string, amount = 1): HarvestResult {
    const node = this.nodes.find((entry) => entry.id === id);
    if (!node) {
      return { ok: false, nodeId: id, amount: 0, remaining: 0, depleted: true, message: 'No resource node found.' };
    }
    if (node.remaining <= 0) {
      return {
        ok: false,
        nodeId: id,
        kind: node.kind,
        amount: 0,
        remaining: 0,
        depleted: true,
        message: `${node.kind} vein is depleted.`
      };
    }
    if (!this.inRange(this.interactor.x, this.interactor.y, node.x, node.y, NODE_RANGE)) {
      return {
        ok: false,
        nodeId: id,
        kind: node.kind,
        amount: 0,
        remaining: node.remaining,
        depleted: false,
        message: 'Move closer to the vein. The face is out of reach on this ground.'
      };
    }
    if (this.harvestGate) {
      const verdict = this.harvestGate(this.publicNode(node));
      if (!verdict.allow) {
        return {
          ok: false,
          nodeId: id,
          kind: node.kind,
          amount: 0,
          remaining: node.remaining,
          depleted: false,
          message: verdict.message ?? `The ${node.kind} vein will not yield.`
        };
      }
    }
    const taken = Math.max(1, Math.min(amount, node.remaining));
    node.remaining -= taken;
    const stored = this.data.nodes.find((entry) => entry.id === id);
    if (stored) stored.remaining = node.remaining;
    this.refreshNodeVisual(node);
    return {
      ok: true,
      nodeId: id,
      kind: node.kind,
      amount: taken,
      remaining: node.remaining,
      depleted: node.remaining <= 0,
      message: node.remaining <= 0
        ? `Mined ${taken} ${node.kind}. The vein is exhausted.`
        : `Mined ${taken} ${node.kind}. ${node.remaining} left.`
    };
  }

  salvageProp(id: string): SalvageResult {
    const prop = this.salvage.find((entry) => entry.id === id);
    if (!prop || prop.collected) {
      return { ok: false, propId: id, yields: {}, message: 'Nothing left to salvage.' };
    }
    if (!this.inRange(this.interactor.x, this.interactor.y, prop.x, prop.y, SALVAGE_RANGE)) {
      return { ok: false, propId: id, yields: {}, message: 'Move closer to the salvage. It is out of reach.' };
    }
    prop.collected = true;
    prop.sprite.setVisible(false);
    prop.sprite.iterate((child: Phaser.GameObjects.GameObject) => {
      if ('disableInteractive' in child) {
        (child as Phaser.GameObjects.Shape).disableInteractive();
      }
    });
    this.data.salvage = this.data.salvage.filter((entry) => entry.id !== id);
    return {
      ok: true,
      propId: id,
      kind: prop.kind,
      yields: { ...prop.yields },
      message: `Salvaged ${salvageLabel(prop.kind)}.`
    };
  }

  interactNearest(x: number, y: number): HarvestResult | SalvageResult | undefined {
    const nearby = this.getNearbyInteractable(x, y);
    if (!nearby) return undefined;
    if (nearby.type === 'node') return this.harvestNode(nearby.id, 1);
    if (nearby.type === 'station') {
      return {
        ok: true,
        propId: nearby.id,
        kind: undefined,
        yields: {},
        message: `Working the ${nearby.id.replace(/_/g, ' ')}.`
      };
    }
    return this.salvageProp(nearby.id);
  }

  isSolidAt(worldX: number, worldY: number): boolean {
    const tile = this.getTileAt(worldX, worldY);
    return isBlockingTile(tile);
  }

  getTileAt(worldX: number, worldY: number): number {
    const col = Math.floor(worldX / this.data.tileSize);
    const row = Math.floor(worldY / this.data.tileSize);
    if (row < 0 || col < 0 || row >= this.data.rows || col >= this.data.cols) return TileId.Air;
    return this.data.tiles[row]![col]!;
  }

  destroy(): void {
    this.clearVisuals();
    this.generated = false;
  }

  private publicNode(node: LiveNode): ResourceNodeData {
    return {
      id: node.id,
      kind: node.kind,
      x: node.x,
      y: node.y,
      tileX: node.tileX,
      tileY: node.tileY,
      remaining: node.remaining,
      maxYield: node.maxYield,
      richness: node.richness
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
    if (!this.scene.textures.exists('player')) {
      this.buildPlayerTexture();
    }
  }

  private buildTileset(): void {
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    const drawTile = (index: number, fill: number, accent?: number, speck?: number) => {
      const x = index * TILE_SIZE;
      g.fillStyle(fill, 1);
      g.fillRect(x, 0, TILE_SIZE, TILE_SIZE);
      if (accent !== undefined) {
        g.fillStyle(accent, 1);
        g.fillRect(x, 0, TILE_SIZE, 5);
      }
      if (speck !== undefined) {
        g.fillStyle(speck, 1);
        g.fillRect(x + 4, 8, 3, 3);
        g.fillRect(x + 12, 13, 2, 2);
      }
      g.lineStyle(1, 0x000000, 0.12);
      g.strokeRect(x + 0.5, 0.5, TILE_SIZE - 1, TILE_SIZE - 1);
    };

    drawTile(TileId.Grass, 0x5a3a1a, 0x3f8f2a);
    drawTile(TileId.Dirt, 0x6b4423);
    drawTile(TileId.Stone, 0x6d7278);
    drawTile(TileId.Sand, 0xc2b280, 0xd8c48a);
    drawTile(TileId.Water, 0x2b6ea3, 0x4f97c9);
    drawTile(TileId.Bedrock, 0x2f3338);
    drawTile(TileId.Moss, 0x4d5a32, 0x6b8f3a);
    drawTile(TileId.Clay, 0x8a5a3b);
    drawTile(TileId.DryGrass, 0x6a5330, 0x8a7a3a);
    drawTile(TileId.CopperRock, 0x6d7278, undefined, 0xb87333);
    drawTile(TileId.TinRock, 0x6d7278, undefined, 0xc0c6ce);
    drawTile(TileId.DeepStone, 0x4a4f55);
    drawTile(TileId.Cave, 0x1b1714);

    g.generateTexture(TILESET_KEY, TILE_COUNT * TILE_SIZE, TILE_SIZE);
    g.destroy();
  }

  private buildPlayerTexture(): void {
    const g = this.scene.make.graphics({ x: 0, y: 0 }, false);
    g.fillStyle(0x3a332c, 1);
    g.fillCircle(12, 12, 10);
    g.fillStyle(0xd0893a, 1);
    g.fillCircle(12, 12, 7);
    g.fillStyle(0x1b1f24, 1);
    g.fillRect(8, 10, 2, 2);
    g.fillRect(14, 10, 2, 2);
    g.generateTexture('player', 24, 24);
    g.destroy();
  }

  private drawSky(): void {
    this.sky = this.scene.add.rectangle(
      this.data.width / 2,
      this.data.height / 2,
      this.data.width,
      this.data.height,
      0x2a3324
    );
    this.sky.setDepth(-2);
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
        const tile = this.data.tiles[row]![col]!;
        if (tile >= 0) layer.putTileAt(tile, col, row);
      }
    }
    layer.setDepth(0);
    this.groundLayer = layer;
  }

  private buildGroundColliders(): void {
    this.groundColliders = this.scene.physics.add.staticGroup();
    for (let row = 0; row < this.data.rows; row++) {
      let col = 0;
      while (col < this.data.cols) {
        if (!isBlockingTile(this.data.tiles[row]![col]!)) {
          col++;
          continue;
        }
        let end = col;
        while (end + 1 < this.data.cols && isBlockingTile(this.data.tiles[row]![end + 1]!)) end++;
        const width = (end - col + 1) * this.data.tileSize;
        const x = col * this.data.tileSize + width / 2;
        const y = row * this.data.tileSize + this.data.tileSize / 2;
        const body = this.scene.add.rectangle(x, y, width, this.data.tileSize, 0x000000, 0);
        this.scene.physics.add.existing(body, true);
        this.groundColliders.add(body);
        col = end + 1;
      }
    }
  }

  private drawDecorations(): void {
    for (const deco of this.data.decorations) {
      if (deco.kind === 'tree') {
        this.decorations.push(this.scene.add.circle(deco.x, deco.y, 9, 0x2f7d32).setDepth(1));
        this.decorations.push(this.scene.add.circle(deco.x, deco.y, 3, 0x5a3a1a).setDepth(2));
      } else if (deco.kind === 'bush') {
        this.decorations.push(this.scene.add.circle(deco.x, deco.y, 6, 0x3d7a34).setDepth(1));
      } else if (deco.kind === 'reed') {
        this.decorations.push(this.scene.add.circle(deco.x, deco.y, 4, 0x6b8f3a).setDepth(1));
      } else {
        this.decorations.push(this.scene.add.circle(deco.x, deco.y, 5, 0x7a8086).setDepth(1));
      }
    }
  }

  private drawNodes(): void {
    this.nodes = this.data.nodes.map((node) => {
      const body = this.scene.add.circle(0, 0, node.richness === 'rich' ? 11 : 9, nodeColor(node.kind, node.remaining, node.maxYield));
      body.setStrokeStyle(2, node.kind === 'copper' ? 0x6d3f16 : 0x5c646c);
      const label = this.scene.add.text(0, 12, node.kind === 'copper' ? 'Cu' : 'Sn', {
        fontSize: '10px',
        color: '#f4f0e6'
      }).setOrigin(0.5, 0);
      const sprite = this.scene.add.container(node.x, node.y, [body, label]).setDepth(3);
      sprite.setSize(28, 28);
      body.setInteractive({ useHandCursor: true });
      body.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.scene.events.emit('world-node-down', { nodeId: node.id, pointer });
      });
      body.on('pointerover', () => body.setStrokeStyle(2, 0xfff3bf));
      body.on('pointerout', () => body.setStrokeStyle(2, node.kind === 'copper' ? 0x6d3f16 : 0x5c646c));
      return { ...node, sprite, body, label };
    });
  }

  private drawSalvage(): void {
    this.salvage = this.data.salvage.map((prop) => {
      const color = salvageColor(prop.kind);
      const shape =
        prop.kind === 'rusted_barrel'
          ? this.scene.add.rectangle(0, 0, 12, 16, color)
          : prop.kind === 'wood_crate'
            ? this.scene.add.rectangle(0, 0, 14, 12, color)
            : this.scene.add.triangle(0, 0, 0, 10, 8, -6, 16, 10, color);
      shape.setStrokeStyle(1, 0x1b1f24, 0.5);
      const sprite = this.scene.add.container(prop.x, prop.y, [shape]).setDepth(3);
      sprite.setSize(22, 20);
      shape.setInteractive({ useHandCursor: true });
      shape.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
        this.scene.events.emit('world-salvage-down', { propId: prop.id, pointer });
      });
      return { ...prop, sprite, collected: false };
    });
  }

  private drawStations(): void {
    this.stations = [];
    const spawn = this.getSpawnPoint();
    this.placeStation('workbench', spawn.x - 28, spawn.y + 28);
    this.placeStation('campfire', spawn.x + 28, spawn.y + 28);
    this.placeStation('hands', spawn.x, spawn.y - 28);
  }

  private makeStation(id: string, x: number, y: number): LiveStation {
    const color = id === 'campfire' ? 0xc45c26 : id === 'furnace' ? 0x8a4b2a : id === 'forge' ? 0xd0893a : 0x6d6256;
    const body = this.scene.add.rectangle(0, 0, 18, 18, color).setStrokeStyle(2, 0x1b1612);
    const label = this.scene.add.text(0, 12, id.slice(0, 2).toUpperCase(), {
      fontSize: '9px',
      color: '#e6dcc8',
      fontFamily: 'monospace'
    }).setOrigin(0.5, 0);
    const sprite = this.scene.add.container(x, y, [body, label]).setDepth(4);
    body.setInteractive({ useHandCursor: true });
    body.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      this.scene.events.emit('world-station-down', { id, x, y, pointer });
    });
    return { id, x, y, sprite };
  }

  private refreshNodeVisual(node: LiveNode): void {
    node.body.setFillStyle(nodeColor(node.kind, node.remaining, node.maxYield));
    const scale = node.remaining <= 0 ? 0.55 : 0.7 + 0.3 * (node.remaining / node.maxYield);
    node.body.setScale(scale);
    node.label.setText(node.remaining <= 0 ? 'spent' : node.kind === 'copper' ? 'Cu' : 'Sn');
    if (node.remaining <= 0) {
      node.body.disableInteractive();
    }
  }

  private clearVisuals(): void {
    if (!this.generated && !this.groundLayer && this.nodes.length === 0) return;
    this.sky?.destroy();
    this.sky = undefined;
    this.groundLayer?.destroy();
    this.groundLayer = undefined;
    this.groundColliders?.clear(true, true);
    this.groundColliders = undefined;
    this.map?.destroy();
    this.map = undefined;
    for (const deco of this.decorations) deco.destroy();
    this.decorations = [];
    for (const node of this.nodes) node.sprite.destroy();
    this.nodes = [];
    for (const prop of this.salvage) prop.sprite.destroy();
    this.salvage = [];
    for (const station of this.stations) station.sprite.destroy();
    this.stations = [];
  }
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
