import Phaser from 'phaser';
import {
  DEFAULT_FREE_ROAM_CONFIG,
  createFreeRoamState,
  stepFreeRoam,
  type FreeRoamConfig,
  type FreeRoamState
} from './freeRoam';

export class FreeRoamController {
  private player: Phaser.Physics.Arcade.Sprite;
  private keys: Record<string, Phaser.Input.Keyboard.Key>;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private state: FreeRoamState;
  private solids?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[];

  constructor(
    private scene: Phaser.Scene,
    x: number,
    y: number,
    private config: FreeRoamConfig = DEFAULT_FREE_ROAM_CONFIG
  ) {
    this.state = createFreeRoamState();
    this.ensureTexture();
    this.player = scene.physics.add.sprite(x, y, 'player');
    this.player.setBounce(0);
    this.player.setCollideWorldBounds(true);
    this.player.setDrag(0, 0);
    this.player.setMaxVelocity(config.sprintSpeed + 20, config.sprintSpeed + 20);
    this.player.setDepth(10);
    const body = this.player.body as Phaser.Physics.Arcade.Body;
    body.setAllowGravity(false);
    body.setSize(16, 16, true);

    const keyboard = scene.input.keyboard!;
    this.cursors = keyboard.createCursorKeys();
    this.keys = keyboard.addKeys({
      a: Phaser.Input.Keyboard.KeyCodes.A,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      w: Phaser.Input.Keyboard.KeyCodes.W,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      shift: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      ctrl: Phaser.Input.Keyboard.KeyCodes.CTRL,
      c: Phaser.Input.Keyboard.KeyCodes.C
    }) as Record<string, Phaser.Input.Keyboard.Key>;
  }

  bindWorld(solids?: Phaser.Physics.Arcade.StaticGroup | Phaser.GameObjects.GameObject[]) {
    this.solids = solids;
    if (solids) this.scene.physics.add.collider(this.player, solids);
  }

  update(delta: number) {
    const left = this.cursors.left.isDown || this.keys.a.isDown;
    const right = this.cursors.right.isDown || this.keys.d.isDown;
    const up = this.cursors.up.isDown || this.keys.w.isDown;
    const down = this.cursors.down.isDown || this.keys.s.isDown;
    let moveX: -1 | 0 | 1 = 0;
    let moveY: -1 | 0 | 1 = 0;
    if (left && !right) moveX = -1;
    else if (right && !left) moveX = 1;
    if (up && !down) moveY = -1;
    else if (down && !up) moveY = 1;

    this.state = stepFreeRoam(
      this.state,
      {
        moveX,
        moveY,
        sprint: this.keys.shift.isDown,
        crouch: this.keys.ctrl.isDown || this.keys.c.isDown
      },
      delta,
      this.config
    );
    this.player.setVelocity(this.state.vx, this.state.vy);
  }

  getPlayer() {
    return this.player;
  }

  getState() {
    return this.state;
  }

  getSolids() {
    return this.solids;
  }

  private ensureTexture() {
    if (this.scene.textures.exists('player')) return;
    const g = this.scene.make.graphics({ x: 0, y: 0 });
    g.fillStyle(0xd0893a, 1);
    g.fillCircle(12, 12, 8);
    g.generateTexture('player', 24, 24);
    g.destroy();
  }
}
