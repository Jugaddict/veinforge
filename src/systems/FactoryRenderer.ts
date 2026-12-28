import Phaser from 'phaser';
import {
  ASSEMBLER_SLOTS,
  BELT_SLOTS,
  CONTAINER_SLOTS,
  Dir,
  EntityKind,
  FactorySimulator,
  UndergroundRole,
  type FactoryRenderState,
} from './Factory';
import { TILE_SIZE } from './worldData';
import {
  createFactoryProjection,
  tileScreenX,
  tileScreenY,
  tileVisible,
  type FactoryProjection,
  type ProjectionMode,
} from './FactoryProjection';
import { AtlasFrame, ensureFactoryAtlas, FACTORY_ATLAS_KEY } from './FactoryAtlas';

export { findFactoryPad, placeSampleFactory, type SampleFactoryResult } from './FactoryLayout';
export { createFactoryProjection, type FactoryProjection, type ProjectionMode } from './FactoryProjection';

const FACTORY_DEPTH = 6;
const CULL_MARGIN_TILES = 2;

export class FactoryRenderer {
  private tileSize: number;
  private projection: FactoryProjection;
  private machines: Phaser.GameObjects.Image[] = [];
  private items: Phaser.GameObjects.Image[] = [];
  private arms: Phaser.GameObjects.Image[] = [];
  private overlays: Phaser.GameObjects.Image[] = [];
  private visibleIds: Int32Array = new Int32Array(64);
  private machineUsed = 0;
  private itemUsed = 0;
  private armUsed = 0;
  private overlayUsed = 0;

  constructor(
    private scene: Phaser.Scene,
    private factory: FactorySimulator,
    tileSize = TILE_SIZE,
    mode: ProjectionMode = 'topdown',
  ) {
    this.tileSize = tileSize;
    this.projection = createFactoryProjection(mode, tileSize);
    ensureFactoryAtlas(scene);
  }

  sync() {
    const state = this.factory.getRenderState();
    const cam = this.scene.cameras.main;
    const margin = this.tileSize * CULL_MARGIN_TILES;
    const left = cam.worldView.x - margin;
    const right = cam.worldView.x + cam.worldView.width + margin;
    const top = cam.worldView.y - margin;
    const bottom = cam.worldView.y + cam.worldView.height + margin;
    const time = this.scene.time.now;
    const anim = Math.floor(time / 90) & 3;

    this.machineUsed = 0;
    this.itemUsed = 0;
    this.armUsed = 0;
    this.overlayUsed = 0;

    let visible = 0;
    this.ensureVisibleCapacity(state.count);
    for (let id = 0; id < state.count; id++) {
      if (!state.alive[id]) continue;
      if (!tileVisible(this.projection, state.posX[id], state.posY[id], left, top, right, bottom)) continue;
      this.visibleIds[visible++] = id;
    }

    this.sortVisible(state, visible);

    for (let i = 0; i < visible; i++) {
      this.drawEntity(state, this.visibleIds[i], anim);
    }

    this.hideUnused(this.machines, this.machineUsed);
    this.hideUnused(this.items, this.itemUsed);
    this.hideUnused(this.arms, this.armUsed);
    this.hideUnused(this.overlays, this.overlayUsed);
  }

  destroy() {
    this.destroyPool(this.machines);
    this.destroyPool(this.items);
    this.destroyPool(this.arms);
    this.destroyPool(this.overlays);
  }

  private drawEntity(state: FactoryRenderState, id: number, anim: number) {
    const kind = state.kind[id];
    const tileX = state.posX[id];
    const tileY = state.posY[id];
    const dir = state.dir[id];
    const sx = tileScreenX(this.projection, tileX, tileY);
    const sy = tileScreenY(this.projection, tileX, tileY);
    const px = this.projection.mode === 'isometric' ? sx : sx + this.tileSize / 2;
    const py = this.projection.mode === 'isometric' ? sy + this.projection.tileHeight / 2 : sy + this.tileSize / 2;
    const depth = FACTORY_DEPTH + this.projection.depth(tileX, tileY) * 0.01;

    if (kind === EntityKind.Belt) {
      const stalled = state.beltStalled[id] === 1;
      this.place(this.nextMachine(), AtlasFrame.belt(dir, stalled ? 0 : anim, stalled), px, py, depth);
      this.drawBeltItems(state, id, dir, sx, sy, depth + 0.002);
      return;
    }
    if (kind === EntityKind.Splitter) {
      const stalled = state.beltStalled[id] === 1;
      this.place(this.nextMachine(), AtlasFrame.splitter(dir, stalled), px, py, depth);
      this.drawBeltItems(state, id, dir, sx, sy, depth + 0.002);
      return;
    }
    if (kind === EntityKind.UndergroundBelt) {
      const inbound = state.ugRole[id] === UndergroundRole.In;
      this.place(this.nextMachine(), AtlasFrame.underground(dir, inbound), px, py, depth);
      this.drawBeltItems(state, id, dir, sx, sy, depth + 0.002);
      return;
    }
    if (kind === EntityKind.Smelter) {
      const hot = state.smeltBurn[id] > 0 || state.smeltHeat[id] > 80;
      const work = state.smeltProgress[id] > 0;
      this.place(this.nextMachine(), AtlasFrame.smelter(work ? 'work' : hot ? 'hot' : 'idle'), px, py, depth);
      if (hot || work) this.place(this.nextOverlay(), AtlasFrame.overlay('molten'), px, py, depth + 0.002);
      if (state.smeltProgress[id] > 0) this.placeBar(px, py - this.tileSize / 2 + 3, state.smeltProgress[id], depth + 0.003);
      const cargo = state.smeltOutCount[id] > 0 ? state.smeltOut[id] : state.smeltInCount[id] > 0 ? state.smeltIn[id] : 0;
      if (cargo) this.place(this.nextItem(), AtlasFrame.item(cargo), px, py + 3, depth + 0.003);
      return;
    }
    if (kind === EntityKind.Inserter) {
      this.place(this.nextMachine(), AtlasFrame.inserter, px, py, depth);
      const arm = this.nextArm();
      this.place(arm, AtlasFrame.arm, px, py, depth + 0.002);
      arm.setRotation(this.inserterAngle(state, id));
      if (state.insHeldCount[id] > 0) {
        const angle = arm.rotation;
        this.place(
          this.nextItem(),
          AtlasFrame.item(state.insHeld[id]),
          px + Math.cos(angle) * this.tileSize * 0.42,
          py + Math.sin(angle) * this.tileSize * 0.42,
          depth + 0.003,
        );
      }
      return;
    }
    if (kind === EntityKind.Container) {
      const filled = this.containerFilled(state, id);
      this.place(this.nextMachine(), AtlasFrame.container(filled), px, py, depth);
      const item = this.firstChestItem(state, id);
      if (item) this.place(this.nextItem(), AtlasFrame.item(item), px, py + 2, depth + 0.002);
      return;
    }
    if (kind === EntityKind.Assembler) {
      const active = state.asmPowered[id] === 1 && (state.asmBurn[id] > 0 || state.asmProgress[id] > 0);
      this.place(this.nextMachine(), AtlasFrame.assembler(active), px, py, depth);
      if (state.asmProgress[id] > 0) this.placeBar(px, py + this.tileSize / 2 - 4, state.asmProgress[id], depth + 0.002);
      const cargo = state.asmOutCount[id] > 0 ? state.asmOut[id] : this.firstAsmItem(state, id);
      if (cargo) this.place(this.nextItem(), AtlasFrame.item(cargo), px, py + 1, depth + 0.003);
    }
  }

  private drawBeltItems(state: FactoryRenderState, id: number, dir: number, sx: number, sy: number, depth: number) {
    const n = Math.min(state.beltCount[id], BELT_SLOTS);
    const base = id * BELT_SLOTS;
    const size = this.tileSize;
    for (let s = 0; s < n; s++) {
      const t = state.beltPos[base + s];
      let ix = sx + size / 2;
      let iy = sy + size / 2;
      if (this.projection.mode === 'isometric') {
        iy = sy + this.projection.tileHeight / 2;
      }
      if (dir === Dir.East) ix = sx + 4 + t * (size - 8);
      else if (dir === Dir.West) ix = sx + size - 4 - t * (size - 8);
      else if (dir === Dir.South) iy = sy + 4 + t * (size - 8);
      else iy = sy + size - 4 - t * (size - 8);
      this.place(this.nextItem(), AtlasFrame.item(state.beltItem[base + s]), ix, iy, depth);
    }
  }

  private inserterAngle(state: FactoryRenderState, id: number): number {
    const dir = state.dir[id];
    const phase = state.insPhase[id];
    const swingT = Math.min(1, state.insSwing[id] / 10);
    let angle = dir === Dir.East ? 0 : dir === Dir.South ? Math.PI / 2 : dir === Dir.West ? Math.PI : -Math.PI / 2;
    if (phase === 1) angle += Math.PI * (1 - swingT);
    else if (phase === 2 || phase === 3) angle += Math.PI * swingT;
    else angle += Math.PI;
    return angle;
  }

  private containerFilled(state: FactoryRenderState, id: number): boolean {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (state.chestCount[base + s] > 0) return true;
    }
    return false;
  }

  private firstChestItem(state: FactoryRenderState, id: number): number {
    const base = id * CONTAINER_SLOTS;
    for (let s = 0; s < CONTAINER_SLOTS; s++) {
      if (state.chestCount[base + s] > 0) return state.chestItem[base + s];
    }
    return 0;
  }

  private firstAsmItem(state: FactoryRenderState, id: number): number {
    const base = id * ASSEMBLER_SLOTS;
    for (let s = 0; s < ASSEMBLER_SLOTS; s++) {
      if (state.asmCount[base + s] > 0) return state.asmItem[base + s];
    }
    return 0;
  }

  private placeBar(x: number, y: number, progress: number, depth: number) {
    const bar = this.nextOverlay();
    this.place(bar, AtlasFrame.overlay('bar'), x, y, depth);
    bar.setScale(Math.max(0.08, Math.min(1, progress)), 1);
  }

  private place(sprite: Phaser.GameObjects.Image, frame: string, x: number, y: number, depth: number) {
    sprite.setTexture(FACTORY_ATLAS_KEY, frame);
    sprite.setPosition(x, y);
    sprite.setDepth(depth);
    sprite.setVisible(true);
    sprite.setActive(true);
    sprite.setScale(1);
    if (sprite.rotation !== 0 && frame !== AtlasFrame.arm) sprite.setRotation(0);
  }

  private nextMachine() {
    return this.nextSprite(this.machines, this.machineUsed++);
  }
  private nextItem() {
    return this.nextSprite(this.items, this.itemUsed++);
  }
  private nextArm() {
    return this.nextSprite(this.arms, this.armUsed++);
  }
  private nextOverlay() {
    return this.nextSprite(this.overlays, this.overlayUsed++);
  }

  private nextSprite(pool: Phaser.GameObjects.Image[], index: number): Phaser.GameObjects.Image {
    let sprite = pool[index];
    if (!sprite) {
      sprite = this.scene.add.image(0, 0, FACTORY_ATLAS_KEY);
      sprite.setOrigin(0.5, 0.5);
      pool[index] = sprite;
    }
    return sprite;
  }

  private hideUnused(pool: Phaser.GameObjects.Image[], used: number) {
    for (let i = used; i < pool.length; i++) {
      pool[i].setVisible(false);
      pool[i].setActive(false);
    }
  }

  private destroyPool(pool: Phaser.GameObjects.Image[]) {
    for (let i = 0; i < pool.length; i++) pool[i].destroy();
    pool.length = 0;
  }

  private ensureVisibleCapacity(count: number) {
    if (this.visibleIds.length >= count) return;
    let cap = this.visibleIds.length;
    while (cap < count) cap *= 2;
    this.visibleIds = new Int32Array(cap);
  }

  private sortVisible(state: FactoryRenderState, count: number) {
    // Insertion sort is allocation-free and cheap for a camera-sized visible set.
    for (let i = 1; i < count; i++) {
      const id = this.visibleIds[i];
      const depth = this.projection.depth(state.posX[id], state.posY[id]);
      let j = i - 1;
      while (j >= 0) {
        const other = this.visibleIds[j];
        const otherDepth = this.projection.depth(state.posX[other], state.posY[other]);
        if (otherDepth < depth || (otherDepth === depth && state.posX[other] <= state.posX[id])) break;
        this.visibleIds[j + 1] = other;
        j--;
      }
      this.visibleIds[j + 1] = id;
    }
  }
}
