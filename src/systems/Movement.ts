import Phaser from 'phaser';

export class MovementController {
  private player: Phaser.Physics.Arcade.Sprite;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private speed = 220;
  private jumpForce = 380;
  private coyoteTime = 100;
  private coyoteTimer = 0;
  private climbing = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.player = scene.physics.add.sprite(x, y, 'player');
    this.player.setBounce(0.05);
    this.player.setCollideWorldBounds(true);
    this.player.setDragX(800);
    this.cursors = scene.input.keyboard!.createCursorKeys();
  }

  update(delta: number) {
    const onGround = this.player.body!.touching.down;
    if (onGround) this.coyoteTimer = this.coyoteTime;
    else this.coyoteTimer -= delta;

    if (this.cursors.left.isDown) {
      this.player.setAccelerationX(-this.speed * 4);
    } else if (this.cursors.right.isDown) {
      this.player.setAccelerationX(this.speed * 4);
    } else {
      this.player.setAccelerationX(0);
    }

    if (this.cursors.up.isDown && (onGround || this.coyoteTimer > 0)) {
      this.player.setVelocityY(-this.jumpForce);
      this.coyoteTimer = 0;
    }

    if (this.climbing && this.cursors.up.isDown) {
      this.player.setVelocityY(-120);
    }
  }

  getPlayer() { return this.player; }
  setClimbing(v: boolean) { this.climbing = v; }
}
