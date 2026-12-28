import Phaser from 'phaser';
import {
  DEFAULT_MOVEMENT_CONFIG,
  createMovementState,
  isRoughTile,
  isWaterTile,
  stepMovement,
  type Facing,
  type MovementConfig,
  type MovementContacts,
  type MovementInput,
  type MovementState,
} from './movementSim';

export type { Facing, MovementConfig, MovementContacts, MovementInput, MovementState };
export { DEFAULT_MOVEMENT_CONFIG, createMovementState, stepMovement };

export interface MovementTerrain {
  isSolidAt(worldX: number, worldY: number): boolean;
  getTileAt(worldX: number, worldY: number): number;
  getWorldSize?(): { width: number; height: number };
}

export interface MovementWorld {
  solids?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];
  ladders?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];
  terrain?: MovementTerrain;
}

type BodyArcade = Phaser.Physics.Arcade.Body;

const PLAYER_SIZE = 22;
const TEXTURE_SIZE = 32;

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
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private config: MovementConfig;
  private state: MovementState;
  private world: MovementWorld = {};
  private lastContacts: MovementContacts;
  private dust: Phaser.GameObjects.GameObject[] = [];
  private stepMs = 0;

  constructor(scene: Phaser.Scene, x: number, y: number, config: MovementConfig = DEFAULT_MOVEMENT_CONFIG) {
    this.scene = scene;
    this.config = config;
    this.state = createMovementState();
    this.ensurePlayerTextures();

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
    this.cursors = keyboard.createCursorKeys();
    this.keys = keyboard.addKeys({
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      shift: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      ctrl: Phaser.Input.Keyboard.KeyCodes.CTRL,
      c: Phaser.Input.Keyboard.KeyCodes.C,
    }) as Record<string, Phaser.Input.Keyboard.Key>;

    this.lastContacts = this.readContacts(0, 0);
    this.unstickFromTerrain();
  }

  bindWorld(world: MovementWorld) {
    this.unbindWorld();
    this.world = world;
    this.unstickFromTerrain();
    this.lastContacts = this.readContacts(0, 0);
  }

  unbindWorld() {
    this.world = {};
  }

  respawn(x: number, y: number) {
    this.state = createMovementState();
    this.player.setPosition(x, y);
    this.player.setVelocity(0, 0);
    this.player.setTexture(this.textureKey('s', false, false));
    this.player.setScale(1);
    this.unstickFromTerrain();
    this.lastContacts = this.readContacts(0, 0);
  }

  update(delta?: number) {
    const dtMs = delta ?? this.scene.game.loop.delta;
    const dt = Math.max(0, dtMs) / 1000;
    const input = this.readInput();
    const preview = this.readContacts(this.state.vx, this.state.vy);
    const result = stepMovement(this.state, preview, input, dtMs, this.config);
    this.state = result.state;

    this.moveWithCollision(result.vx, result.vy, dt);
    this.lastContacts = this.readContacts(this.state.vx, this.state.vy);
    this.syncVisuals(dtMs);
    this.player.setVelocity(0, 0);
  }

  destroy() {
    for (const puff of this.dust) puff.destroy();
    this.dust = [];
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

  private readInput(): MovementInput {
    const left = this.cursors.left.isDown || this.keys.a.isDown;
    const right = this.cursors.right.isDown || this.keys.d.isDown;
    const up = this.cursors.up.isDown || this.keys.w.isDown;
    const down = this.cursors.down.isDown || this.keys.s.isDown;
    return {
      moveX: (right ? 1 : 0) - (left ? 1 : 0),
      moveY: (down ? 1 : 0) - (up ? 1 : 0),
      sprint: this.keys.shift.isDown,
      crouch: this.keys.ctrl.isDown || this.keys.c.isDown,
    };
  }

  private readContacts(vx: number, vy: number): MovementContacts {
    const radius = this.config.radius;
    const x = this.player.x;
    const y = this.player.y;
    return {
      blockedLeft: this.blockedAt(x - radius - 1, y) || (vx < 0 && this.blockedAt(x - radius - 2, y)),
      blockedRight: this.blockedAt(x + radius + 1, y) || (vx > 0 && this.blockedAt(x + radius + 2, y)),
      blockedUp: this.blockedAt(x, y - radius - 1) || (vy < 0 && this.blockedAt(x, y - radius - 2)),
      blockedDown: this.blockedAt(x, y + radius + 1) || (vy > 0 && this.blockedAt(x, y + radius + 2)),
      inWater: this.sampleTile(x, y, isWaterTile),
      roughTerrain: this.sampleTile(x, y, isRoughTile),
      x,
      y,
    };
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

  private blockedAt(x: number, y: number): boolean {
    const bounds = this.scene.physics.world.bounds;
    if (x < bounds.left + 2 || x > bounds.right - 2 || y < bounds.top + 2 || y > bounds.bottom - 2) {
      return true;
    }
    return Boolean(this.world.terrain?.isSolidAt(x, y));
  }

  private overlapsSolid(x: number, y: number): boolean {
    const r = this.config.radius;
    return (
      this.blockedAt(x, y) ||
      this.blockedAt(x - r, y - r) ||
      this.blockedAt(x + r, y - r) ||
      this.blockedAt(x - r, y + r) ||
      this.blockedAt(x + r, y + r) ||
      this.blockedAt(x, y - r) ||
      this.blockedAt(x, y + r) ||
      this.blockedAt(x - r, y) ||
      this.blockedAt(x + r, y)
    );
  }

  private moveWithCollision(vx: number, vy: number, dt: number) {
    const nextX = this.player.x + vx * dt;
    if (!this.overlapsSolid(nextX, this.player.y)) {
      this.player.x = nextX;
    } else {
      this.state.vx = 0;
    }

    const nextY = this.player.y + vy * dt;
    if (!this.overlapsSolid(this.player.x, nextY)) {
      this.player.y = nextY;
    } else {
      this.state.vy = 0;
    }

    const bounds = this.scene.physics.world.bounds;
    const r = this.config.radius;
    this.player.x = Phaser.Math.Clamp(this.player.x, bounds.left + r, bounds.right - r);
    this.player.y = Phaser.Math.Clamp(this.player.y, bounds.top + r, bounds.bottom - r);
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
    if (this.player.texture.key !== key) this.player.setTexture(key);
    this.player.setScale(crouching ? 0.86 : 1);

    const speed = Math.hypot(this.state.vx, this.state.vy);
    if (speed < 18) return;
    this.stepMs += dtMs;
    const cadence = sprinting ? 140 : crouching ? 260 : 190;
    if (this.stepMs < cadence) return;
    this.stepMs = 0;
    if (this.lastContacts.inWater) {
      this.spawnRipple();
    } else {
      this.spawnFootDust();
    }
  }

  private spawnFootDust() {
    const puff = this.scene.add.ellipse(
      this.player.x - this.state.vx * 0.03,
      this.player.y - this.state.vy * 0.03 + 6,
      7,
      4,
      0x8d7656,
      0.55,
    );
    puff.setDepth(9);
    this.dust.push(puff);
    this.scene.tweens.add({
      targets: puff,
      alpha: 0,
      scaleX: 1.4,
      duration: 220,
      onComplete: () => {
        puff.destroy();
        this.dust = this.dust.filter((entry) => entry !== puff);
      },
    });
  }

  private spawnRipple() {
    const ripple = this.scene.add.ellipse(this.player.x, this.player.y + 4, 10, 5, 0x7f9aa3, 0.45);
    ripple.setStrokeStyle(1, 0xb7c9ce, 0.5);
    ripple.setDepth(9);
    this.dust.push(ripple);
    this.scene.tweens.add({
      targets: ripple,
      scaleX: 1.8,
      scaleY: 1.6,
      alpha: 0,
      duration: 280,
      onComplete: () => {
        ripple.destroy();
        this.dust = this.dust.filter((entry) => entry !== ripple);
      },
    });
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
