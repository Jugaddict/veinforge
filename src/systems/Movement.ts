import Phaser from 'phaser';
import {
  DEFAULT_MOVEMENT_CONFIG,
  clampDeltaMs,
  copyMovementState,
  createMovePose,
  createMovementContacts,
  createMovementInput,
  createMovementState,
  isRoughTile,
  isWaterTile,
  overlapsSolidBody,
  resolveFreeRoamMove,
  stepMovementInPlace,
  writeMovementContacts,
  writeMovementInput,
  type Facing,
  type MovementConfig,
  type MovementContacts,
  type MovementInput,
  type MovementState,
  type MovePose,
  type SolidSampler,
  type WorldBounds,
} from './movementSim';

export type { Facing, MovementConfig, MovementContacts, MovementInput, MovementState };
export { DEFAULT_MOVEMENT_CONFIG, createMovementState, stepMovementInPlace };

export interface MovementTerrain {
  isSolidAt(worldX: number, worldY: number): boolean;
  isBlockedAt?(worldX: number, worldY: number): boolean;
  getTileAt(worldX: number, worldY: number): number;
  getWorldSize?(): { width: number; height: number };
  getGroundLayer?(): Phaser.Tilemaps.TilemapLayer | undefined;
  getGroundColliders?(): Phaser.Physics.Arcade.StaticGroup | undefined;
}

export interface MovementWorld {
  solids?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];
  ladders?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];
  terrain?: MovementTerrain;
}

type BodyArcade = Phaser.Physics.Arcade.Body;
type FxSprite = Phaser.GameObjects.Image & {
  body: Phaser.Physics.Arcade.Body | Phaser.Physics.Arcade.StaticBody | null;
  vfAge: number;
  vfLife: number;
};
type FxKind = 'dust' | 'ripple';

const PLAYER_SIZE = 22;
const TEXTURE_SIZE = 32;
const FX_POOL_SIZE = 24;
const DUST_KEY = 'vf-fx-dust';
const RIPPLE_KEY = 'vf-fx-ripple';
const FX_CULL_PAD = 48;
/** Top-down WorldGen blocked tiles: water, boulder, cliff. Grass and dirt stay walkable. */
const BLOCKED_TILE_INDEXES = [4, 11, 12];

const PALETTE = {
  hat: 0xc46a22,
  hatDark: 0x7a3e12,
  skin: 0xa67c5d,
  jacket: 0x4c5340,
  jacketDark: 0x32362b,
  pants: 0x3a3933,
  boots: 0x221c16,
  pack: 0x5a4630,
  metal: 0x8d8778,
  strap: 0x2a241c,
};

export class MovementController {
  private scene: Phaser.Scene;
  private player: Phaser.Physics.Arcade.Sprite;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private wasd: {
    W: Phaser.Input.Keyboard.Key;
    A: Phaser.Input.Keyboard.Key;
    S: Phaser.Input.Keyboard.Key;
    D: Phaser.Input.Keyboard.Key;
  };
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private config: MovementConfig;
  private state: MovementState;
  private world: MovementWorld = {};
  private lastContacts: MovementContacts;
  private inputScratch: MovementInput;
  private contactScratch: MovementContacts;
  private poseScratch: MovePose;
  private boundsScratch: WorldBounds;
  private sampler: SolidSampler;
  private dustPool: Phaser.GameObjects.Group;
  private ripplePool: Phaser.GameObjects.Group;
  private dustSprites: FxSprite[] = [];
  private rippleSprites: FxSprite[] = [];
  private stepMs = 0;
  private lastTextureKey = '';

  constructor(scene: Phaser.Scene, x: number, y: number, config: MovementConfig = DEFAULT_MOVEMENT_CONFIG) {
    this.scene = scene;
    this.config = config;
    this.state = createMovementState();
    this.inputScratch = createMovementInput();
    this.contactScratch = createMovementContacts();
    this.lastContacts = createMovementContacts();
    this.poseScratch = createMovePose(x, y);
    this.boundsScratch = { left: 0, top: 0, right: 0, bottom: 0 };
    this.sampler = {
      isSolidAt: (worldX: number, worldY: number) => this.solidAt(worldX, worldY),
    };
    this.ensurePlayerTextures();
    this.ensureFxTextures();
    this.dustPool = this.createFxPool(DUST_KEY, this.dustSprites);
    this.ripplePool = this.createFxPool(RIPPLE_KEY, this.rippleSprites);

    this.player = scene.physics.add.sprite(x, y, this.textureKey('s', false, false));
    this.player.setOrigin(0.5, 0.5);
    this.player.setBounce(0);
    this.player.setCollideWorldBounds(true);
    this.player.setDrag(0, 0);
    this.player.setMaxVelocity(config.sprintSpeed + 40, config.sprintSpeed + 40);
    this.player.setDepth(10);

    const body = this.body();
    body.setAllowGravity(false);
    body.setSize(PLAYER_SIZE, PLAYER_SIZE, false);
    body.updateFromGameObject();

    const keyboard = scene.input.keyboard!;
    this.wasd = keyboard.addKeys('W,A,S,D') as {
      W: Phaser.Input.Keyboard.Key;
      A: Phaser.Input.Keyboard.Key;
      S: Phaser.Input.Keyboard.Key;
      D: Phaser.Input.Keyboard.Key;
    };
    this.cursors = keyboard.createCursorKeys();
    this.keys = keyboard.addKeys({
      shift: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      ctrl: Phaser.Input.Keyboard.KeyCodes.CTRL,
      c: Phaser.Input.Keyboard.KeyCodes.C,
    }) as Record<string, Phaser.Input.Keyboard.Key>;
    keyboard.addCapture('W,A,S,D,SPACE,SHIFT,UP,DOWN,LEFT,RIGHT');

    this.readContactsInto(this.lastContacts, 0, 0);
    this.unstickFromTerrain();
  }

  bindWorld(world: MovementWorld) {
    this.unbindWorld();
    this.world = world;
    this.syncWorldBounds();
    this.markTilemapCollision();
    this.unstickFromTerrain();
    this.readContactsInto(this.lastContacts, 0, 0);
  }

  unbindWorld() {
    this.world = {};
  }

  respawn(x: number, y: number) {
    copyMovementState(this.state, createMovementState());
    this.player.setPosition(x, y);
    this.player.setVelocity(0, 0);
    this.player.setTexture(this.textureKey('s', false, false));
    this.lastTextureKey = this.player.texture.key;
    this.player.setScale(1);
    this.stepMs = 0;
    this.recycleAllFx();
    this.syncWorldBounds();
    this.unstickFromTerrain();
    this.readContactsInto(this.lastContacts, 0, 0);
  }

  update(delta?: number) {
    const dtMs = clampDeltaMs(delta ?? this.scene.game.loop.delta);
    const dt = dtMs / 1000;
    this.readInputInto(this.inputScratch);
    this.readContactsInto(this.contactScratch, this.state.vx, this.state.vy);
    stepMovementInPlace(this.state, this.contactScratch, this.inputScratch, dtMs, this.config);

    this.moveWithCollision(this.state.vx, this.state.vy, dt);
    this.readContactsInto(this.lastContacts, this.state.vx, this.state.vy);
    this.syncVisuals(dtMs);
    this.tickFx(dtMs);
    this.player.setVelocity(0, 0);
  }

  destroy() {
    this.recycleAllFx();
    this.dustPool.destroy(true);
    this.ripplePool.destroy(true);
    this.player.destroy();
  }

  getPlayer() {
    return this.player;
  }

  getState(): MovementState {
    return this.state;
  }

  getContacts(): MovementContacts {
    return this.lastContacts;
  }

  isClimbing() {
    return false;
  }

  private body(): BodyArcade {
    return this.player.body as BodyArcade;
  }

  private textureKey(facing: Facing, crouching: boolean, sprinting: boolean): string {
    return `vf-survivor-${facing}-${crouching ? 'crouch' : sprinting ? 'sprint' : 'idle'}`;
  }

  private ensurePlayerTextures() {
    const facings: Facing[] = ['n', 's', 'e', 'w'];
    for (const facing of facings) {
      this.bakeTexture(this.textureKey(facing, false, false), facing, false, false);
      this.bakeTexture(this.textureKey(facing, true, false), facing, true, false);
      this.bakeTexture(this.textureKey(facing, false, true), facing, false, true);
    }
  }

  private bakeTexture(key: string, facing: Facing, crouching: boolean, sprinting: boolean) {
    if (this.scene.textures.exists(key)) return;
    const g = this.scene.make.graphics({ x: 0, y: 0 });
    drawSurvivor(g, facing, crouching, sprinting);
    g.generateTexture(key, TEXTURE_SIZE, TEXTURE_SIZE);
    g.destroy();
  }

  private ensureFxTextures() {
    if (!this.scene.textures.exists(DUST_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 });
      g.fillStyle(0x8d7656, 0.7);
      g.fillEllipse(8, 5, 12, 7);
      g.generateTexture(DUST_KEY, 16, 10);
      g.destroy();
    }
    if (!this.scene.textures.exists(RIPPLE_KEY)) {
      const g = this.scene.make.graphics({ x: 0, y: 0 });
      g.lineStyle(1.5, 0xb7c9ce, 0.85);
      g.strokeEllipse(10, 6, 16, 8);
      g.fillStyle(0x7f9aa3, 0.28);
      g.fillEllipse(10, 6, 14, 7);
      g.generateTexture(RIPPLE_KEY, 20, 12);
      g.destroy();
    }
  }

  private createFxPool(textureKey: string, cache: FxSprite[]): Phaser.GameObjects.Group {
    const group = this.scene.add.group({
      maxSize: FX_POOL_SIZE,
      classType: Phaser.GameObjects.Image,
      runChildUpdate: false,
    });
    for (let i = 0; i < FX_POOL_SIZE; i++) {
      const sprite = this.scene.add.image(-9999, -9999, textureKey) as FxSprite;
      this.scene.physics.add.existing(sprite);
      const body = sprite.body as Phaser.Physics.Arcade.Body;
      body.setAllowGravity(false);
      body.enable = false;
      sprite.setDepth(9);
      sprite.setActive(false);
      sprite.setVisible(false);
      sprite.vfAge = 0;
      sprite.vfLife = 220;
      group.add(sprite);
      cache.push(sprite);
    }
    return group;
  }

  private readInputInto(target: MovementInput) {
    const left = this.wasd.A.isDown || this.cursors.left.isDown;
    const right = this.wasd.D.isDown || this.cursors.right.isDown;
    const up = this.wasd.W.isDown || this.cursors.up.isDown;
    const down = this.wasd.S.isDown || this.cursors.down.isDown;
    writeMovementInput(
      target,
      (right ? 1 : 0) - (left ? 1 : 0),
      (down ? 1 : 0) - (up ? 1 : 0),
      this.keys.shift.isDown,
      this.keys.ctrl.isDown || this.keys.c.isDown,
    );
  }

  private readContactsInto(target: MovementContacts, vx: number, vy: number) {
    const radius = this.config.radius;
    const x = this.player.x;
    const y = this.player.y;
    writeMovementContacts(
      target,
      this.blockedAt(x - radius - 1, y) || (vx < 0 && this.blockedAt(x - radius - 2, y)),
      this.blockedAt(x + radius + 1, y) || (vx > 0 && this.blockedAt(x + radius + 2, y)),
      this.blockedAt(x, y - radius - 1) || (vy < 0 && this.blockedAt(x, y - radius - 2)),
      this.blockedAt(x, y + radius + 1) || (vy > 0 && this.blockedAt(x, y + radius + 2)),
      this.sampleTile(x, y, isWaterTile),
      this.sampleTile(x, y, isRoughTile),
      x,
      y,
    );
  }

  private sampleTile(x: number, y: number, predicate: (tile: number) => boolean): boolean {
    const terrain = this.world.terrain;
    if (!terrain) return false;
    return (
      predicate(terrain.getTileAt(x, y)) ||
      predicate(terrain.getTileAt(x - 6, y)) ||
      predicate(terrain.getTileAt(x + 6, y)) ||
      predicate(terrain.getTileAt(x, y - 6)) ||
      predicate(terrain.getTileAt(x, y + 6))
    );
  }

  private writeBounds(target: WorldBounds): WorldBounds {
    const size = this.world.terrain?.getWorldSize?.();
    if (size) {
      target.left = 0;
      target.top = 0;
      target.right = size.width;
      target.bottom = size.height;
      return target;
    }
    const bounds = this.scene.physics.world.bounds;
    target.left = bounds.left;
    target.top = bounds.top;
    target.right = bounds.right;
    target.bottom = bounds.bottom;
    return target;
  }

  private syncWorldBounds() {
    const size = this.world.terrain?.getWorldSize?.();
    if (!size) return;
    this.scene.physics.world.setBounds(0, 0, size.width, size.height);
  }

  private markTilemapCollision() {
    const layer = this.world.terrain?.getGroundLayer?.();
    if (!layer) return;
    layer.setCollision(BLOCKED_TILE_INDEXES);
  }

  private solidAt(x: number, y: number): boolean {
    const terrain = this.world.terrain;
    if (terrain?.isBlockedAt) return terrain.isBlockedAt(x, y);
    if (terrain?.isSolidAt(x, y)) return true;
    const layer = terrain?.getGroundLayer?.();
    if (!layer) return false;
    const tile = layer.getTileAtWorldXY(x, y);
    if (!tile) return false;
    if (tile.collides) return true;
    const index = tile.index;
    for (let i = 0; i < BLOCKED_TILE_INDEXES.length; i++) {
      if (BLOCKED_TILE_INDEXES[i] === index) return true;
    }
    return false;
  }

  private blockedAt(x: number, y: number): boolean {
    const bounds = this.writeBounds(this.boundsScratch);
    if (x < bounds.left + 2 || x > bounds.right - 2 || y < bounds.top + 2 || y > bounds.bottom - 2) {
      return true;
    }
    return this.solidAt(x, y);
  }

  private overlapsSolid(x: number, y: number): boolean {
    return overlapsSolidBody(this.sampler, x, y, this.config.radius, this.writeBounds(this.boundsScratch));
  }

  private moveWithCollision(vx: number, vy: number, dt: number) {
    const pose = this.poseScratch;
    pose.x = this.player.x;
    pose.y = this.player.y;
    pose.vx = vx;
    pose.vy = vy;
    resolveFreeRoamMove(pose, dt, this.config.radius, this.sampler, this.writeBounds(this.boundsScratch));
    this.player.x = pose.x;
    this.player.y = pose.y;
    this.state.vx = pose.vx;
    this.state.vy = pose.vy;
    this.body().updateFromGameObject();
  }

  private unstickFromTerrain() {
    if (!this.overlapsSolid(this.player.x, this.player.y)) return;
    const originX = this.player.x;
    const originY = this.player.y;
    for (let radius = 4; radius <= 96; radius += 4) {
      for (let angle = 0; angle < Math.PI * 2; angle += Math.PI / 8) {
        const x = originX + Math.cos(angle) * radius;
        const y = originY + Math.sin(angle) * radius;
        if (!this.overlapsSolid(x, y)) {
          this.player.setPosition(x, y);
          this.body().updateFromGameObject();
          return;
        }
      }
    }
  }

  private syncVisuals(dtMs: number) {
    const crouching = this.state.crouching;
    const sprinting = this.state.sprinting;
    const key = this.textureKey(this.state.facing, crouching, sprinting);
    if (this.lastTextureKey !== key) {
      this.player.setTexture(key);
      this.lastTextureKey = key;
    }
    const scale = crouching ? 0.86 : 1;
    if (this.player.scaleX !== scale) this.player.setScale(scale);

    const speed = Math.hypot(this.state.vx, this.state.vy);
    if (speed < 18) return;
    this.stepMs += dtMs;
    const cadence = sprinting ? 140 : crouching ? 260 : 190;
    if (this.stepMs < cadence) return;
    this.stepMs = 0;
    if (!this.isPlayerOnScreen()) return;
    if (this.lastContacts.inWater) this.spawnRipple();
    else this.spawnFootDust();
  }

  private isPlayerOnScreen(): boolean {
    const cam = this.scene.cameras.main;
    const x = this.player.x;
    const y = this.player.y;
    return (
      x >= cam.worldView.x - FX_CULL_PAD &&
      x <= cam.worldView.x + cam.worldView.width + FX_CULL_PAD &&
      y >= cam.worldView.y - FX_CULL_PAD &&
      y <= cam.worldView.y + cam.worldView.height + FX_CULL_PAD
    );
  }

  private acquireFx(group: Phaser.GameObjects.Group, cache: FxSprite[]): FxSprite | undefined {
    const dead = group.getFirstDead(false) as FxSprite | null;
    if (dead) return dead;

    let oldest: FxSprite | undefined;
    let oldestAge = -1;
    for (let i = 0; i < cache.length; i++) {
      const sprite = cache[i]!;
      if (sprite.vfAge > oldestAge) {
        oldestAge = sprite.vfAge;
        oldest = sprite;
      }
    }
    return oldest;
  }

  private activateFx(group: Phaser.GameObjects.Group, cache: FxSprite[], kind: FxKind, x: number, y: number, life: number) {
    const sprite = this.acquireFx(group, cache);
    if (!sprite) return;
    sprite.setPosition(x, y);
    sprite.setAlpha(kind === 'dust' ? 0.55 : 0.5);
    sprite.setScale(1);
    sprite.setActive(true);
    sprite.setVisible(true);
    sprite.vfAge = 0;
    sprite.vfLife = life;
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.enable = true;
      body.reset(x, y);
      body.setAllowGravity(false);
      body.setVelocity(0, 0);
    }
  }

  private spawnFootDust() {
    this.activateFx(
      this.dustPool,
      this.dustSprites,
      'dust',
      this.player.x - this.state.vx * 0.03,
      this.player.y - this.state.vy * 0.03 + 6,
      220,
    );
  }

  private spawnRipple() {
    this.activateFx(this.ripplePool, this.rippleSprites, 'ripple', this.player.x, this.player.y + 4, 280);
  }

  private tickFxGroup(cache: FxSprite[], kind: FxKind, dtMs: number) {
    const cam = this.scene.cameras.main;
    const view = cam.worldView;
    for (let i = 0; i < cache.length; i++) {
      const sprite = cache[i]!;
      if (!sprite.active) continue;
      const offscreen =
        sprite.x < view.x - FX_CULL_PAD ||
        sprite.x > view.x + view.width + FX_CULL_PAD ||
        sprite.y < view.y - FX_CULL_PAD ||
        sprite.y > view.y + view.height + FX_CULL_PAD;
      if (offscreen) {
        this.releaseFx(sprite);
        continue;
      }
      sprite.vfAge += dtMs;
      const t = sprite.vfAge / sprite.vfLife;
      if (t >= 1) {
        this.releaseFx(sprite);
        continue;
      }
      sprite.setAlpha((kind === 'dust' ? 0.55 : 0.5) * (1 - t));
      if (kind === 'dust') sprite.setScale(1 + 0.4 * t, 1 + 0.15 * t);
      else sprite.setScale(1 + 0.8 * t, 1 + 0.6 * t);
    }
  }

  private tickFx(dtMs: number) {
    this.tickFxGroup(this.dustSprites, 'dust', dtMs);
    this.tickFxGroup(this.rippleSprites, 'ripple', dtMs);
  }

  private releaseFx(sprite: FxSprite) {
    sprite.setActive(false);
    sprite.setVisible(false);
    sprite.vfAge = 0;
    const body = sprite.body as Phaser.Physics.Arcade.Body | null;
    if (body) {
      body.stop();
      body.enable = false;
    }
  }

  private recycleCache(cache: FxSprite[]) {
    for (let i = 0; i < cache.length; i++) this.releaseFx(cache[i]!);
  }

  private recycleAllFx() {
    this.recycleCache(this.dustSprites);
    this.recycleCache(this.rippleSprites);
  }
}

function drawSurvivor(
  g: Phaser.GameObjects.Graphics,
  facing: Facing,
  crouching: boolean,
  sprinting: boolean,
) {
  const cx = 16;
  const cy = crouching ? 18 : 16;
  const bodyW = crouching ? 16 : sprinting ? 13 : 14;
  const bodyH = crouching ? 12 : 15;

  g.fillStyle(0x000000, 0.22);
  g.fillEllipse(cx, 27, 16, 6);

  g.fillStyle(PALETTE.boots, 1);
  if (facing === 'n' || facing === 's') {
    g.fillRect(cx - 6, cy + 6, 4, 4);
    g.fillRect(cx + 2, cy + 6, 4, 4);
  } else if (facing === 'e') {
    g.fillRect(cx + 2, cy + 5, 6, 4);
  } else {
    g.fillRect(cx - 8, cy + 5, 6, 4);
  }

  g.fillStyle(PALETTE.pants, 1);
  g.fillEllipse(cx, cy + 4, bodyW - 2, 8);

  g.fillStyle(PALETTE.jacketDark, 1);
  g.fillEllipse(cx, cy, bodyW + 2, bodyH);
  g.fillStyle(PALETTE.jacket, 1);
  g.fillEllipse(cx, cy - 1, bodyW, bodyH - 2);

  g.fillStyle(PALETTE.pack, 1);
  if (facing === 's') g.fillRect(cx - 5, cy - 2, 10, 7);
  if (facing === 'n') g.fillRect(cx - 5, cy + 1, 10, 6);
  if (facing === 'e') g.fillRect(cx - 8, cy - 3, 6, 8);
  if (facing === 'w') g.fillRect(cx + 2, cy - 3, 6, 8);

  g.fillStyle(PALETTE.strap, 1);
  g.fillRect(cx - 1, cy - 4, 2, 8);
  g.fillStyle(PALETTE.metal, 1);
  g.fillRect(cx - 1, cy, 2, 2);

  g.fillStyle(PALETTE.skin, 1);
  const headX = facing === 'e' ? cx + 2 : facing === 'w' ? cx - 2 : cx;
  const headY = facing === 'n' ? cy - 6 : cy - 5;
  g.fillCircle(headX, headY, crouching ? 4 : 5);

  g.fillStyle(PALETTE.hatDark, 1);
  g.fillEllipse(headX, headY - 2, 12, 6);
  g.fillStyle(PALETTE.hat, 1);
  g.fillEllipse(headX, headY - 3, 10, 5);
  if (facing === 's') g.fillRect(headX - 6, headY - 1, 12, 2);
  if (facing === 'e') g.fillRect(headX, headY - 1, 8, 2);
  if (facing === 'w') g.fillRect(headX - 8, headY - 1, 8, 2);
}
