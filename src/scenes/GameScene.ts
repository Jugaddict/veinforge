import Phaser from 'phaser';
import { MovementController } from '../systems/Movement';
import { CraftingEngine } from '../systems/Crafting';
import { WorldGenerator } from '../systems/WorldGen';
import { FactorySimulator } from '../systems/Factory';
import { CraftingPanel } from '../ui/CraftingPanel';
import { useCrafting } from '../ui/useCrafting';

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();
  private craftingHook = useCrafting(this.crafting);
  private craftingPanel?: CraftingPanel;
  private world?: WorldGenerator;
  private factory = new FactorySimulator();

  constructor() { super('GameScene'); }

  create() {
    this.add.text(10, 10, 'Veinforge v0.1 - Arrows to move/jump', { color: '#fff' });
    this.world = new WorldGenerator(this);
    this.world.generate();
    this.movement = new MovementController(this, 400, 400);
    this.craftingPanel = new CraftingPanel(this, this.craftingHook);
    this.craftingPanel.attempt({
      inputs: [
        { id: 'copper', quantity: 9 },
        { id: 'tin', quantity: 1 }
      ],
      heat: 1100,
      station: 'furnace',
      tools: ['copper_tongs', 'clay_crucible']
    });
    this.craftingPanel.addActions([
      {
        label: 'Alloy bronze (9 copper + 1 tin, furnace)',
        request: {
          inputs: [
            { id: 'copper', quantity: 9 },
            { id: 'tin', quantity: 1 }
          ],
          heat: 1100,
          station: 'furnace',
          tools: ['copper_tongs', 'clay_crucible']
        }
      },
      {
        label: 'Alloy bronze with no heat',
        request: {
          inputs: [
            { id: 'copper', quantity: 9 },
            { id: 'tin', quantity: 1 }
          ],
          heat: 0,
          tools: ['copper_tongs', 'clay_crucible']
        }
      },
      {
        label: 'Alloy steel (iron + carbon, forge)',
        request: {
          inputs: [
            { id: 'iron', quantity: 1 },
            { id: 'carbon', quantity: 1 }
          ],
          heat: 1300,
          station: 'forge',
          tools: ['iron_tongs', 'clay_crucible']
        }
      },
      {
        label: 'Mine iron ore with bronze pickaxe',
        request: {
          inputs: ['iron_ore'],
          tools: ['bronze_pickaxe'],
          processId: 'mine_iron_ore'
        }
      }
    ]);
    this.add.text(10, 228, this.factory.addMachine('smelter'), { color: '#aaf' });
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);
  }
}
