import Phaser from 'phaser';
import { MovementController } from '../systems/Movement';
import { CraftingEngine } from '../systems/Crafting';
import { WorldGenerator } from '../systems/WorldGen';
import { FactorySimulator } from '../systems/Factory';

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();
  private world?: WorldGenerator;
  private factory = new FactorySimulator();

  constructor() { super('GameScene'); }

  create() {
    this.add.text(10, 10, 'Veinforge v0.1 - Arrows to move/jump', { color: '#fff' });
    this.world = new WorldGenerator(this);
    this.world.generate();
    this.movement = new MovementController(this, 400, 400);
    const result = this.crafting.craft(['copper', 'tin'], 1100, 3);
    this.add.text(10, 40, `Craft: ${result.message}`, { color: result.success ? '#0f0' : '#f00' });
    this.add.text(10, 100, this.factory.addMachine('smelter'), { color: '#aaf' });
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);
  }
}
