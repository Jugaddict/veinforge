import Phaser from 'phaser';
import {
  DEFAULT_MOVEMENT_CONFIG,
  createMovementState,
  stepMovement,
  type LandingInfo,
  type MovementConfig,
  type MovementContacts,
  type MovementInput,
  type MovementState,
} from './movementSim';

export type { LandingInfo, MovementConfig, MovementContacts, MovementInput, MovementState };
export { DEFAULT_MOVEMENT_CONFIG, createMovementState, stepMovement };

export interface MovementWorld {
  solids?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];
  ladders?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];
}

type BodyArcade = Phaser.Physics.Arcade.Body;

const PLAYER_WIDTH = 20;
const PLAYER_HEIGHT = 36;

export class MovementController {
  private scene: Phaser.Scene;
  private player: Phaser.Physics.Arcade.Sprite;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private config: MovementConfig;
  private state: MovementState;
  private world: MovementWorld = {};
  private climbOverride = false;
  private jumpWasDown = false;
  private onLand?: (info: LandingInfo) => void;
  private lastContacts: MovementContacts;
  private wasOnLadder = false;
  private lastUp = false;

  constructor(scene: Phaser.Scene, x: number, y: number, config: MovementConfig = DEFAULT_MOVEMENT_CONFIG) {
    this.scene = scene;
    this.config = config;
    this.state = createMovementState();
    this.ensurePlayerTexture();

    this.player = scene.physics.add.sprite(x, y, 'player');
    this.player.setBounce(0);
    this.player.setCollideWorldBounds(true);
    this.player.setDrag(0, 0);
    this.player.setMaxVelocity(config.sprintSpeed + 40, config.maxFallSpeed);
    this.player.setDepth(10);

    const body = this.body();
    body.setAllowGravity(false);
    body.setSize(PLAYER_WIDTH, PLAYER_HEIGHT, false);
    body.setOffset(0, 0);

    const keyboard = scene.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    this.keys = keyboard.addKeys({
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
      shift: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      ctrl: Phaser.Input.Keyboard.KeyCodes.CTRL,
      c: Phaser.Input.Keyboard.KeyCodes.C,
    }) as Record<string, Phaser.Input.Keyboard.Key>;

    this.lastContacts = this.readContacts();
  }

  bindWorld(world: MovementWorld) {
    this.world = world;
  }

  setLandHandler(handler: (info: LandingInfo) => void) {
    this.onLand = handler;
  }

  update(delta?: number) {
    const dt = delta ?? this.scene.game.loop.delta;
    const input = this.readInput();
    const contacts = this.readContacts();
    this.lastContacts = contacts;

    const result = stepMovement(this.state, contacts, input, dt, this.config);
    this.state = result.state;

    this.applyCrouch(result.crouching);
    this.setOneWayPassThrough(this.state.mode === 'climb' && result.vy > 0);
    this.player.setVelocity(result.vx, result.vy);
    this.snapToGround(result.vy);
    this.player.setFlipX(this.state.facing < 0);

    if (result.landed) this.onLand?.(result.landed);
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

  getLastLanding(): LandingInfo | null {
    return this.state.lastLanding;
  }

  /** Kept for older scene stubs that toggled climb from the outside. */
  setClimbing(v: boolean) {
    this.climbOverride = v;
    if (v) this.state.mode = 'climb';
  }

  isClimbing() {
    return this.state.mode === 'climb' || this.climbOverride;
  }

  private body(): BodyArcade {
    return this.player.body as BodyArcade;
  }

  private ensurePlayerTexture() {
    if (this.scene.textures.exists('player')) return;
    const g = this.scene.make.graphics({ x: 0, y: 0 });
    g.fillStyle(0xe8c170, 1);
    g.fillRoundedRect(0, 0, PLAYER_WIDTH, PLAYER_HEIGHT, 3);
    g.fillStyle(0x3b2a14, 1);
    g.fillRect(12, 8, 4, 4);
    g.generateTexture('player', PLAYER_WIDTH, PLAYER_HEIGHT);
    g.destroy();
  }

  private readInput(): MovementInput {
    const left = this.cursors.left.isDown || this.keys.a.isDown;
    const right = this.cursors.right.isDown || this.keys.d.isDown;
    const up = this.cursors.up.isDown || this.keys.w.isDown;
    const down = this.cursors.down.isDown || this.keys.s.isDown;
    const climbContext =
      this.state.mode === 'climb' ||
      this.lastContacts.onLadder ||
      this.lastContacts.wallLeft ||
      this.lastContacts.wallRight;
    // Up/W jumps on open ground, but climbs when a ladder or wall is in reach.
    const jumpDown = this.keys.space.isDown || (up && !climbContext);
    const jumpPressed = jumpDown && !this.jumpWasDown;
    const jumpReleased = !jumpDown && this.jumpWasDown;
    this.jumpWasDown = jumpDown;

    let moveX: -1 | 0 | 1 = 0;
    if (left && !right) moveX = -1;
    else if (right && !left) moveX = 1;

    return {
      moveX,
      up,
      down,
      jump: jumpDown,
      jumpPressed,
      jumpReleased,
      sprint: this.keys.shift.isDown,
      crouch:
        this.keys.ctrl.isDown ||
        this.keys.c.isDown ||
        (down && this.probeGrounded() && !this.nearLadder()),
    };
  }

  private readContacts(): MovementContacts {
    const body = this.body();
    const grounded = this.probeGrounded();
    const ceiling = Boolean(body.blocked.up || body.touching.up);
    const wallLeft = Boolean(body.blocked.left || body.touching.left);
    const wallRight = Boolean(body.blocked.right || body.touching.right);
    const onLadder = this.climbOverride || this.overlapsAny(this.world.ladders) || this.nearLadder();
    const ledge = this.probeLedges(wallLeft, wallRight);
    const dismountUp = this.wasOnLadder && !onLadder && this.lastUp && this.state.vy <= 0;
    this.wasOnLadder = onLadder;
    this.lastUp = this.cursors.up.isDown || this.keys.w.isDown;

    return {
      grounded,
      ceiling,
      wallLeft,
      wallRight,
      onLadder,
      ledgeLeft: ledge.left,
      ledgeRight: ledge.right,
      dismountUp,
      y: this.player.y,
    };
  }

  private probeGrounded(): boolean {
    const body = this.body();
    if (body.blocked.down || body.touching.down) return true;
    if (body.velocity.y < -20) return false;

    const feet = body.bottom;
    const left = body.left + 2;
    const right = body.right - 2;
    return this.solidObjects().some((obj) => {
      const other = (obj as Phaser.Types.Physics.Arcade.GameObjectWithBody).body as
        | Phaser.Physics.Arcade.StaticBody
        | BodyArcade
        | undefined;
      if (!other) return false;
      const overlapsX = right > other.left && left < other.right;
      return overlapsX && feet >= other.top - 1 && feet <= other.top + 5;
    });
  }

  private nearLadder(): boolean {
    if (!this.world.ladders) return false;
    const objects = Array.isArray(this.world.ladders) ? this.world.ladders : this.world.ladders.getChildren();
    const body = this.body();
    return objects.some((obj) => {
      const other = (obj as Phaser.Types.Physics.Arcade.GameObjectWithBody).body as
        | Phaser.Physics.Arcade.StaticBody
        | BodyArcade
        | undefined;
      if (!other) return false;
      const overlapsX = body.right > other.left && body.left < other.right;
      const nearTop = body.bottom >= other.top - 18 && body.bottom <= other.top + 8;
      return overlapsX && nearTop;
    });
  }

  private overlapsAny(group?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[]): boolean {
    if (!group) return false;
    const objects = Array.isArray(group) ? group : group.getChildren();
    const playerBody = this.body();
    return objects.some((obj) => {
      const other = (obj as Phaser.Types.Physics.Arcade.GameObjectWithBody).body as
        | Phaser.Physics.Arcade.StaticBody
        | BodyArcade
        | undefined;
      if (!other) return false;
      return (
        playerBody.right > other.left &&
        playerBody.left < other.right &&
        playerBody.bottom > other.top &&
        playerBody.top < other.bottom
      );
    });
  }

  private solidObjects(): Phaser.GameObjects.GameObject[] {
    if (!this.world.solids) return [];
    return Array.isArray(this.world.solids) ? this.world.solids : this.world.solids.getChildren();
  }

  private probeLedges(wallLeft: boolean, wallRight: boolean): { left: boolean; right: boolean } {
    return {
      left: wallLeft && this.canMantle(-1),
      right: wallRight && this.canMantle(1),
    };
  }

  private canMantle(dir: 1 | -1): boolean {
    const body = this.body();
    const probeX = dir < 0 ? body.left - 4 : body.right + 4;
    const headY = body.top + 4;
    const chestY = body.center.y;
    const solids = this.solidObjects();

    const wallAtChest = solids.some((obj) => this.pointInObject(probeX, chestY, obj)) || this.nearWorldWall(dir);
    const wallAtHead = solids.some((obj) => this.pointInObject(probeX, headY, obj)) || (this.nearWorldWall(dir) && headY <= 2);
    const spaceAboveHead = !solids.some((obj) => this.pointInObject(probeX, body.top - 8, obj));

    return wallAtChest && !wallAtHead && spaceAboveHead && body.velocity.y <= 40;
  }

  private nearWorldWall(dir: 1 | -1): boolean {
    const bounds = this.scene.physics.world.bounds;
    const body = this.body();
    if (dir < 0) return body.left <= bounds.left + 2;
    return body.right >= bounds.right - 2;
  }

  private pointInObject(x: number, y: number, obj: Phaser.GameObjects.GameObject): boolean {
    const body = (obj as Phaser.Types.Physics.Arcade.GameObjectWithBody).body as Phaser.Physics.Arcade.StaticBody | BodyArcade | undefined;
    if (!body) return false;
    return x >= body.left && x <= body.right && y >= body.top && y <= body.bottom;
  }

  private applyCrouch(crouching: boolean) {
    const body = this.body();
    const height = crouching ? this.config.crouchHeight : this.config.standHeight;
    const offsetY = PLAYER_HEIGHT - height;
    if (body.height === height && body.offset.y === offsetY) return;

    // Keep the sprite planted. Arcade preUpdate rebuilds the body from sprite + offset,
    // so moving the sprite here would shove the feet through the floor.
    body.setSize(PLAYER_WIDTH, height, false);
    body.setOffset(0, offsetY);
    body.updateFromGameObject();
    this.syncBodyPrev();
  }

  private setOneWayPassThrough(passThrough: boolean) {
    for (const obj of this.solidObjects()) {
      const other = (obj as Phaser.Types.Physics.Arcade.GameObjectWithBody).body as
        | Phaser.Physics.Arcade.StaticBody
        | undefined;
      if (!other || other.checkCollision.down !== false) continue;
      other.checkCollision.up = !passThrough;
    }
  }

  private snapToGround(vy: number) {
    if (vy < -10) return;
    const body = this.body();
    const feet = body.bottom;
    let supportTop: number | null = null;
    const droppingThroughPlatform = this.state.mode === 'climb' && vy > 0;

    for (const obj of this.solidObjects()) {
      const other = (obj as Phaser.Types.Physics.Arcade.GameObjectWithBody).body as
        | Phaser.Physics.Arcade.StaticBody
        | BodyArcade
        | undefined;
      if (!other) continue;
      if (droppingThroughPlatform && other.checkCollision.down === false) continue;
      const overlapsX = body.right - 2 > other.left && body.left + 2 < other.right;
      if (!overlapsX) continue;
      if (feet >= other.top - 2 && feet <= other.top + 10) {
        supportTop = supportTop === null ? other.top : Math.min(supportTop, other.top);
      }
    }

    if (supportTop === null) return;
    const drift = body.bottom - supportTop;
    if (Math.abs(drift) > 0.01) {
      this.player.y -= drift;
      body.updateFromGameObject();
      this.syncBodyPrev();
    }
  }

  private syncBodyPrev() {
    const body = this.body();
    body.prev.x = body.position.x;
    body.prev.y = body.position.y;
    body.prevFrame.x = body.position.x;
    body.prevFrame.y = body.position.y;
  }
}
