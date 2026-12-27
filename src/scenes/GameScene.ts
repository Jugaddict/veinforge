import Phaser from 'phaser';
import { MovementController } from '../systems/Movement';
import { CraftingEngine } from '../systems/Crafting';

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();

  constructor() { super('GameScene'); }

  create() {
    this.add.text(10, 10, 'Veinforge v0.1 - WASD/Arrows to move, Space/Up to jump', { color: '#fff' });
    this.movement = new MovementController(this, 400, 300);
    const result = this.crafting.craft(['copper', 'tin'], 1100, 3);
    this.add.text(10, 40, `Craft test: ${result.message}`, { color: result.success ? '#0f0' : '#f00' });
  }

  update() {
    this.movement?.update();
  }
}
