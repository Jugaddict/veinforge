import Phaser from 'phaser';

export class MovementController {
  private player: Phaser.Physics.Arcade.Sprite;
  private cursors: Phaser.Types.Input.Keyboard.CursorKeys;
  private speed = 200;
  private jumpForce = 350;
  private climbing = false;

  constructor(scene: Phaser.Scene, x: number, y: number) {
    this.player = scene.physics.add.sprite(x, y, 'player');
    this.player.setBounce(0.1);
    this.player.setCollideWorldBounds(true);
    this.cursors = scene.input.keyboard!.createCursorKeys();
  }

  update() {
    if (this.cursors.left.isDown) {
      this.player.setVelocityX(-this.speed);
    } else if (this.cursors.right.isDown) {
      this.player.setVelocityX(this.speed);
    } else {
      this.player.setVelocityX(0);
    }
    if (this.cursors.up.isDown && this.player.body!.touching.down) {
      this.player.setVelocityY(-this.jumpForce);
    }
    if (this.cursors.up.isDown && this.climbing) {
      this.player.setVelocityY(-this.speed * 0.5);
    }
  }

  getPlayer() { return this.player; }
}
