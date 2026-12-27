import Phaser from 'phaser';

export class GameScene extends Phaser.Scene {
  constructor() { super('GameScene'); }
  preload() {}
  create() {
    this.add.text(100, 100, 'Veinforge - Loading systems...', { color: '#fff' });
  }
  update() {}
}
