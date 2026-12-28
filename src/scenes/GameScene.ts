import Phaser from 'phaser';
import { MovementController, type LandingInfo } from '../systems/Movement';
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
  private solids?: Phaser.Physics.Arcade.StaticGroup;
  private ladders?: Phaser.Physics.Arcade.StaticGroup;
  private hud?: Phaser.GameObjects.Text;
  private lastLandingText = 'none';

  constructor() { super('GameScene'); }

  create() {
    this.add.text(10, 10, 'Veinforge v0.1 — WASD/Arrows move, Space jump, Shift sprint, Ctrl/C crouch', { color: '#fff' });
    this.world = new WorldGenerator(this);
    this.world.generate();

    this.buildMovementWorld();

    this.movement = new MovementController(this, 400, 430);
    this.movement.bindWorld({ solids: this.solids, ladders: this.ladders });
    this.movement.setLandHandler((info) => this.onPlayerLand(info));
    this.physics.add.collider(this.movement.getPlayer(), this.solids!);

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
    this.add.text(10, 248, 'Ladder (left)  Wall + ledge (right)  Ceiling block (center)', { color: '#9ad' });

    this.hud = this.add.text(10, 560, '', { color: '#efe6c9', fontSize: '12px' }).setDepth(20);
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);
    this.refreshHud();
  }

  /**
   * WorldGen currently draws terrain only. These static bodies give the
   * movement controller a ground plane, climbable wall, ladder, ledge, and ceiling.
   */
  private buildMovementWorld() {
    this.solids = this.physics.add.staticGroup();
    this.ladders = this.physics.add.staticGroup();

    this.addSolid(400, 550, 800, 100, 0x2c4a08, 0.15);
    this.addSolid(700, 400, 24, 200, 0x6b5344, 0.95);
    this.addSolid(690, 292, 180, 16, 0x7a6248, 0.95, true);
    this.addSolid(430, 430, 90, 14, 0x7a6248, 0.95, true);
    this.addSolid(400, 300, 110, 14, 0x555555, 0.9);
    this.addSolid(150, 292, 120, 16, 0x7a6248, 0.95, true);

    const ladder = this.add.rectangle(120, 388, 18, 224, 0xc4a35a, 0.9);
    this.physics.add.existing(ladder, true);
    this.ladders.add(ladder);
    this.add.text(96, 268, 'Ladder', { color: '#e6d3a3', fontSize: '12px' });
    this.add.text(668, 268, 'Climb', { color: '#e6d3a3', fontSize: '12px' });
  }

  private addSolid(x: number, y: number, w: number, h: number, color: number, alpha: number, oneWay = false) {
    const rect = this.add.rectangle(x, y, w, h, color, alpha);
    this.physics.add.existing(rect, true);
    if (oneWay) {
      const body = rect.body as Phaser.Physics.Arcade.StaticBody;
      body.checkCollision.down = false;
      body.checkCollision.left = false;
      body.checkCollision.right = false;
    }
    this.solids!.add(rect);
    return rect;
  }

  private onPlayerLand(info: LandingInfo) {
    const kind = info.hardLanding ? 'hard landing' : 'landed';
    this.lastLandingText = `${kind}  fall ${info.fallDistance.toFixed(0)}px  impact ${info.impactSpeed.toFixed(0)}`;
  }

  private refreshHud() {
    if (!this.hud || !this.movement) return;
    const state = this.movement.getState();
    const contacts = this.movement.getContacts();
    const speed = Math.hypot(state.vx, state.vy);
    this.hud.setText(
      `mode ${state.mode}  spd ${speed.toFixed(0)}  vx ${state.vx.toFixed(0)}  ` +
        `ground ${contacts.grounded ? 'y' : 'n'}  climb ${this.movement.isClimbing() ? 'y' : 'n'}  ` +
        `fall ${state.fallDistance.toFixed(0)}  last ${this.lastLandingText}`,
    );
  }
}
