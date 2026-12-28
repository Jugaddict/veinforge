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
const MACHINE_POOL = 2048;
const ITEM_POOL = 4096;
const ARM_POOL = 1024;
const EFFECT_POOL = 2048;

export class FactoryRenderer {
  private tileSize: number;
  private projection: FactoryProjection;
  private machines: Phaser.GameObjects.Group;
  private items: Phaser.GameObjects.Group;
  private arms: Phaser.GameObjects.Group;
  private effects: Phaser.GameObjects.Group;
  private visibleIds: Int32Array = new Int32Array(64);
  private liveMachines: Phaser.GameObjects.Image[] = [];
  private liveItems: Phaser.GameObjects.Image[] = [];
  private liveArms: Phaser.GameObjects.Image[] = [];
  private liveEffects: Phaser.GameObjects.Image[] = [];
  private machineUsed = 0;
  private itemUsed = 0;
  private armUsed = 0;
  private effectUsed = 0;

  constructor(
    private scene: Phaser.Scene,
    private factory: FactorySimulator,
    tileSize = TILE_SIZE,
    mode: ProjectionMode = 'topdown',
  ) {
    this.tileSize = tileSize;
    this.projection = createFactoryProjection(mode, tileSize);
    ensureFactoryAtlas(scene);
    this.machines = this.createPool(MACHINE_POOL);
    this.items = this.createPool(ITEM_POOL);
    this.arms = this.createPool(ARM_POOL);
    this.effects = this.createPool(EFFECT_POOL);
    this.prewarm(this.machines, MACHINE_POOL);
    this.prewarm(this.items, ITEM_POOL);
    this.prewarm(this.arms, ARM_POOL);
    this.prewarm(this.effects, EFFECT_POOL);
    this.liveMachines = new Array(MACHINE_POOL);
    this.liveItems = new Array(ITEM_POOL);
    this.liveArms = new Array(ARM_POOL);
    this.liveEffects = new Array(EFFECT_POOL);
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

    this.releaseLive();
    this.machineUsed = 0;
    this.itemUsed = 0;
    this.armUsed = 0;
    this.effectUsed = 0;

    let visible = 0;
    this.ensureVisibleCapacity(state.count);
    for (let id = 0; id < state.count; id++) {
      if (!state.alive[id]) continue;
      if (!tileVisible(this.projection, state.posX[id], state.posY[id], left, top, right, bottom)) continue;
      this.visibleIds[visible++] = id;
    }

    this.sortVisible(state, visible);

    for (let i = 0; i < visible; i++) {
      this.drawEntity(state, this.visibleIds[i], anim, time);
    }
  }

  destroy() {
    this.releaseLive();
    this.machines.destroy(true);
    this.items.destroy(true);
    this.arms.destroy(true);
    this.effects.destroy(true);
  }

  private createPool(maxSize: number): Phaser.GameObjects.Group {
    return this.scene.add.group({
      classType: Phaser.GameObjects.Image,
      maxSize,
      runChildUpdate: false,
    });
  }

  private prewarm(group: Phaser.GameObjects.Group, count: number) {
    const n = Math.min(count, group.maxSize);
    for (let i = 0; i < n; i++) {
      const sprite = this.scene.add.image(0, 0, FACTORY_ATLAS_KEY);
      this.resetSprite(sprite);
      sprite.setActive(false);
      sprite.setVisible(false);
      group.add(sprite);
    }
  }

  private drawEntity(state: FactoryRenderState, id: number, anim: number, time: number) {
    const kind = state.kind[id];
    const tileX = state.posX[id];
    const tileY = state.posY[id];
    const dir = state.dir[id];
    const sx = tileScreenX(this.projection, tileX, tileY);
    const sy = tileScreenY(this.projection, tileX, tileY);
    const px = this.projection.mode === 'isometric' ? sx : sx + this.tileSize / 2;
    let py = this.projection.mode === 'isometric' ? sy + this.projection.tileHeight / 2 : sy + this.tileSize / 2;
    const layer = state.layer[id];
    const depth = FACTORY_DEPTH + layer * 0.2 + this.projection.depth(tileX, tileY) * 0.01;
    if (layer === 2) py -= 2;
    else if (layer === 0) py += 2;

    if (kind === EntityKind.Belt) {
      const stalled = state.beltStalled[id] === 1;
      this.place(this.acquireMachine(), AtlasFrame.belt(dir, stalled ? 0 : anim, stalled), px, py, depth);
      this.drawBeltItems(state, id, dir, sx, sy, depth + 0.002);
      return;
    }
    if (kind === EntityKind.Splitter || kind === EntityKind.Merger) {
      const stalled = state.beltStalled[id] === 1;
      this.place(this.acquireMachine(), AtlasFrame.splitter(dir, stalled), px, py, depth);
      this.drawBeltItems(state, id, dir, sx, sy, depth + 0.002);
      return;
    }
    if (kind === EntityKind.UndergroundBelt) {
      const inbound = state.ugRole[id] === UndergroundRole.In;
      this.place(this.acquireMachine(), AtlasFrame.underground(dir, inbound), px, py, depth);
      this.drawBeltItems(state, id, dir, sx, sy, depth + 0.002);
      return;
    }
    if (kind === EntityKind.Smelter) {
      const hot = state.smeltBurn[id] > 0 || state.smeltHeat[id] > 80;
      const work = state.smeltProgress[id] > 0;
      this.place(this.acquireMachine(), AtlasFrame.smelter(work ? 'work' : hot ? 'hot' : 'idle'), px, py, depth);
      if (hot || work) {
        const glow = this.acquireEffect();
        this.place(glow, AtlasFrame.overlay('molten'), px, py, depth + 0.002);
        if (glow) glow.setAlpha(0.55 + 0.35 * Math.sin(time / 140));
        const spark = this.acquireEffect();
        this.place(spark, AtlasFrame.overlay('spark'), px, py - 2, depth + 0.003);
        if (spark) spark.setAlpha(0.4 + 0.4 * Math.sin(time / 90));
      }
      if (work) {
        const smoke = this.acquireEffect();
        this.place(smoke, AtlasFrame.overlay('smoke'), px, py - 6, depth + 0.003);
        if (smoke) smoke.setAlpha(0.45);
      }
      if (state.smeltProgress[id] > 0) this.placeBar(px, py - this.tileSize / 2 + 3, state.smeltProgress[id], depth + 0.003);
      const cargo = state.smeltOutCount[id] > 0 ? state.smeltOut[id] : state.smeltInCount[id] > 0 ? state.smeltIn[id] : 0;
      if (cargo) this.place(this.acquireItem(), AtlasFrame.item(cargo), px, py + 3, depth + 0.003);
      return;
    }
    if (kind === EntityKind.Inserter) {
      this.place(this.acquireMachine(), AtlasFrame.inserter, px, py, depth);
      const arm = this.acquireArm();
      this.place(arm, AtlasFrame.arm, px, py, depth + 0.002);
      if (arm) arm.setRotation(this.inserterAngle(state, id));
      if (state.insHeldCount[id] > 0 && arm) {
        const angle = arm.rotation;
        this.place(
          this.acquireItem(),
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
      this.place(this.acquireMachine(), AtlasFrame.container(filled), px, py, depth);
      const item = this.firstChestItem(state, id);
      if (item) this.place(this.acquireItem(), AtlasFrame.item(item), px, py + 2, depth + 0.002);
      return;
    }
    if (kind === EntityKind.Assembler) {
      const active = state.asmPowered[id] === 1 && (state.asmBurn[id] > 0 || state.asmProgress[id] > 0);
      this.place(this.acquireMachine(), AtlasFrame.assembler(active), px, py, depth);
      if (active) {
        const pulse = this.acquireEffect();
        this.place(pulse, AtlasFrame.overlay('pulse'), px, py, depth + 0.002);
        if (pulse) pulse.setAlpha(0.35 + 0.35 * Math.sin(time / 110));
      }
      if (state.asmProgress[id] > 0) this.placeBar(px, py + this.tileSize / 2 - 4, state.asmProgress[id], depth + 0.002);
      const cargo = state.asmOutCount[id] > 0 ? state.asmOut[id] : this.firstAsmItem(state, id);
      if (cargo) this.place(this.acquireItem(), AtlasFrame.item(cargo), px, py + 1, depth + 0.003);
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
      this.place(this.acquireItem(), AtlasFrame.item(state.beltItem[base + s]), ix, iy, depth);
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
    const bar = this.acquireEffect();
    this.place(bar, AtlasFrame.overlay('bar'), x, y, depth);
    if (bar) bar.setScale(Math.max(0.08, Math.min(1, progress)), 1);
  }

  private acquireMachine() {
    const sprite = this.machines.getFirstDead(false) as Phaser.GameObjects.Image | null;
    if (!sprite) return null;
    this.liveMachines[this.machineUsed++] = sprite;
    return sprite;
  }
  private acquireItem() {
    const sprite = this.items.getFirstDead(false) as Phaser.GameObjects.Image | null;
    if (!sprite) return null;
    this.liveItems[this.itemUsed++] = sprite;
    return sprite;
  }
  private acquireArm() {
    const sprite = this.arms.getFirstDead(false) as Phaser.GameObjects.Image | null;
    if (!sprite) return null;
    this.liveArms[this.armUsed++] = sprite;
    return sprite;
  }
  private acquireEffect() {
    const sprite = this.effects.getFirstDead(false) as Phaser.GameObjects.Image | null;
    if (!sprite) return null;
    this.liveEffects[this.effectUsed++] = sprite;
    return sprite;
  }

  private place(sprite: Phaser.GameObjects.Image | null, frame: string, x: number, y: number, depth: number) {
    if (!sprite) return;
    this.resetSprite(sprite);
    sprite.setTexture(FACTORY_ATLAS_KEY, frame);
    sprite.setPosition(x, y);
    sprite.setDepth(depth);
    sprite.setActive(true);
    sprite.setVisible(true);
  }

  private resetSprite(sprite: Phaser.GameObjects.Image) {
    sprite.setTexture(FACTORY_ATLAS_KEY);
    sprite.setOrigin(0.5, 0.5);
    sprite.setPosition(0, 0);
    sprite.setScale(1);
    sprite.setRotation(0);
    sprite.setAlpha(1);
    sprite.clearTint();
    sprite.setDepth(FACTORY_DEPTH);
    sprite.setFlip(false, false);
  }

  private releaseLive() {
    this.releaseList(this.liveMachines, this.machineUsed);
    this.releaseList(this.liveItems, this.itemUsed);
    this.releaseList(this.liveArms, this.armUsed);
    this.releaseList(this.liveEffects, this.effectUsed);
  }

  private releaseList(list: Phaser.GameObjects.Image[], used: number) {
    for (let i = 0; i < used; i++) {
      const sprite = list[i];
      if (!sprite) continue;
      this.resetSprite(sprite);
      sprite.setActive(false);
      sprite.setVisible(false);
      list[i] = sprite;
    }
  }

  private ensureVisibleCapacity(count: number) {
    if (this.visibleIds.length >= count) return;
    let cap = this.visibleIds.length;
    while (cap < count) cap *= 2;
    this.visibleIds = new Int32Array(cap);
  }

  private sortVisible(state: FactoryRenderState, count: number) {
    for (let i = 1; i < count; i++) {
      const id = this.visibleIds[i];
      const depth = state.layer[id] * 1000 + this.projection.depth(state.posX[id], state.posY[id]);
      let j = i - 1;
      while (j >= 0) {
        const other = this.visibleIds[j];
        const otherDepth = state.layer[other] * 1000 + this.projection.depth(state.posX[other], state.posY[other]);
        if (otherDepth < depth || (otherDepth === depth && state.posX[other] <= state.posX[id])) break;
        this.visibleIds[j + 1] = other;
        j--;
      }
      this.visibleIds[j + 1] = id;
    }
  }
}
