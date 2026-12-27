import Phaser from 'phaser';

export class WorldGenerator {
  constructor(private scene: Phaser.Scene, private seed: number = 42) {}

  generate() {
    const graphics = this.scene.add.graphics();
    graphics.fillStyle(0x3a5f0b);
    graphics.fillRect(0, 500, 800, 100);

    for (let i = 0; i < 5; i++) {
      const x = (this.seed * (i + 1) * 137) % 700 + 50;
      this.scene.add.rectangle(x, 520, 20, 20, 0xb87333).setInteractive();
    }
    for (let i = 0; i < 3; i++) {
      const x = (this.seed * (i + 2) * 211) % 700 + 50;
      this.scene.add.rectangle(x, 540, 16, 16, 0xaaaaaa).setInteractive();
    }
    this.scene.add.text(10, 70, 'World generated (seed 42) - copper (brown), tin (gray)', { color: '#ccc' });
  }
}
