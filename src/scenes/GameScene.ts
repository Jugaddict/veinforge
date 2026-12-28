import Phaser from 'phaser';
import { MovementController, type LandingInfo } from '../systems/Movement';
import { CraftingEngine } from '../systems/Crafting';
import {
  WorldGenerator,
  resolveSeedFromUrl,
  writeSeedToUrl,
  type HarvestResult,
  type SalvageResult,
  type SeedInput
} from '../systems/WorldGen';
import { FactorySimulator } from '../systems/Factory';
import { FactoryRenderer } from '../systems/FactoryRenderer';
import { placeSampleFactory } from '../systems/FactoryLayout';
import { CraftingPanel } from '../ui/CraftingPanel';
import { useCrafting } from '../ui/useCrafting';

interface GameSceneData {
  seed?: SeedInput;
}

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();
  private craftingHook = useCrafting(this.crafting);
  private craftingPanel?: CraftingPanel;
  private world?: WorldGenerator;
  private factory = new FactorySimulator();
  private factoryRenderer?: FactoryRenderer;
  private inventory: Record<string, number> = { copper: 0, tin: 0, wood: 0 };
  private hudSeed?: Phaser.GameObjects.Text;
  private hudInventory?: Phaser.GameObjects.Text;
  private hudPrompt?: Phaser.GameObjects.Text;
  private hudStatus?: Phaser.GameObjects.Text;
  private hudFactory?: Phaser.GameObjects.Text;
  private movementHud?: Phaser.GameObjects.Text;
  private lastLandingText = 'none';
  private interactKey?: Phaser.Input.Keyboard.Key;
  private regenKey?: Phaser.Input.Keyboard.Key;
  private seedPromptKey?: Phaser.Input.Keyboard.Key;

  constructor() { super('GameScene'); }

  create(data: GameSceneData = {}) {
    this.events.off('world-harvest');
    this.events.off('world-salvage');
    this.factory = new FactorySimulator();
    this.factoryRenderer?.destroy();
    this.factoryRenderer = undefined;
    this.inventory = { copper: 0, tin: 0, wood: 0 };
    this.lastLandingText = 'none';

    const seed = data.seed ?? resolveSeedFromUrl(42);
    writeSeedToUrl(seed);

    this.world = new WorldGenerator(this, seed);
    const worldData = this.world.generate();
    const spawn = this.world.getSpawnPoint();
    const size = this.world.getWorldSize();

    this.physics.world.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBackgroundColor(0x87b7d9);

    this.add.rectangle(175, 112, 350, 224, 0x101418, 0.55).setScrollFactor(0).setDepth(19);
    this.add.rectangle(610, 70, 370, 124, 0x101418, 0.55).setScrollFactor(0).setDepth(19);
    this.add.text(10, 10, 'WASD/Arrows move · Space jump · Shift sprint · Ctrl/C crouch', {
      color: '#fff',
      fontSize: '12px',
      wordWrap: { width: 330 }
    }).setScrollFactor(0).setDepth(20);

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
    ], 118);
    const sample = placeSampleFactory(this.factory, worldData);
    this.factoryRenderer = new FactoryRenderer(this, this.factory, undefined, 'topdown');
    this.hudFactory = this.add.text(10, 210, sample.message, { color: '#cfe0ff', fontSize: '12px' })
      .setScrollFactor(0)
      .setDepth(20);

    this.hudSeed = this.add.text(430, 16, '', {
      color: '#f4f0e6',
      fontSize: '12px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.hudInventory = this.add.text(430, 48, '', { color: '#f4f0e6', fontSize: '12px' }).setScrollFactor(0).setDepth(20);
    this.hudPrompt = this.add.text(430, 68, '', { color: '#ffe08a', fontSize: '12px' }).setScrollFactor(0).setDepth(20);
    this.hudStatus = this.add.text(430, 88, 'E mine/salvage · N new seed · P enter seed', {
      color: '#f4f0e6',
      fontSize: '12px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.movementHud = this.add.text(10, 576, '', { color: '#efe6c9', fontSize: '12px' })
      .setScrollFactor(0)
      .setDepth(20);

    this.movement = new MovementController(this, spawn.x, spawn.y);
    const ground = this.world.getGroundColliders();
    this.movement.bindWorld({ solids: ground });
    this.movement.setLandHandler((info) => this.onPlayerLand(info));
    const player = this.movement.getPlayer();
    if (ground) this.physics.add.collider(player, ground);
    this.cameras.main.startFollow(player, true, 0.12, 0.12);

    this.events.on('world-harvest', (harvest: HarvestResult) => this.applyHarvest(harvest));
    this.events.on('world-salvage', (salvage: SalvageResult) => this.applySalvage(salvage));

    this.interactKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.regenKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.seedPromptKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);

    this.refreshWorldHud(worldData.seedLabel);
    this.refreshMovementHud();
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);
    this.factoryRenderer?.sync();
    this.refreshMovementHud();
    this.refreshFactoryHud();

    const player = this.movement?.getPlayer();
    if (player && this.world) {
      const nearby = this.world.getNearbyInteractable(player.x, player.y);
      this.hudPrompt?.setText(nearby ? `E: ${nearby.label}` : '');
    }

    if (this.interactKey && Phaser.Input.Keyboard.JustDown(this.interactKey) && player && this.world) {
      const outcome = this.world.interactNearest(player.x, player.y);
      if (outcome && 'nodeId' in outcome) this.applyHarvest(outcome);
      else if (outcome) this.applySalvage(outcome);
    }

    if (this.regenKey && Phaser.Input.Keyboard.JustDown(this.regenKey)) {
      const nextSeed = `${Date.now()}`;
      this.scene.restart({ seed: nextSeed });
    }

    if (this.seedPromptKey && Phaser.Input.Keyboard.JustDown(this.seedPromptKey)) {
      const entered = window.prompt('World seed', this.world?.getSeedLabel() ?? '42');
      if (entered !== null && entered.trim() !== '') {
        this.scene.restart({ seed: entered.trim() });
      }
    }
  }

  getWorld() { return this.world; }
  getInventory() { return { ...this.inventory }; }
  getFactory() { return this.factory; }
  getCraftingPanel() { return this.craftingPanel; }

  private onPlayerLand(info: LandingInfo) {
    const kind = info.hardLanding ? 'hard landing' : 'landed';
    this.lastLandingText = `${kind}  fall ${info.fallDistance.toFixed(0)}px  impact ${info.impactSpeed.toFixed(0)}`;
  }

  private applyHarvest(result: HarvestResult) {
    if (result.ok && result.kind) {
      this.inventory[result.kind] = (this.inventory[result.kind] ?? 0) + result.amount;
    }
    this.hudStatus?.setText(result.message);
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private applySalvage(result: SalvageResult) {
    if (result.ok) {
      for (const [material, amount] of Object.entries(result.yields)) {
        this.inventory[material] = (this.inventory[material] ?? 0) + amount;
      }
    }
    this.hudStatus?.setText(result.message);
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private refreshWorldHud(seedLabel: string) {
    const nodes = this.world?.getResourceNodes() ?? [];
    const copper = nodes.filter((node) => node.kind === 'copper' && node.remaining > 0).length;
    const tin = nodes.filter((node) => node.kind === 'tin' && node.remaining > 0).length;
    const salvage = this.world?.getSalvageProps().length ?? 0;
    this.hudSeed?.setText(`World seed ${seedLabel}  ·  copper nodes ${copper}  ·  tin nodes ${tin}  ·  salvage ${salvage}`);
    this.hudInventory?.setText(
      `Inventory  copper ${this.inventory.copper ?? 0}  tin ${this.inventory.tin ?? 0}  wood ${this.inventory.wood ?? 0}`
    );
  }

  private refreshFactoryHud() {
    if (!this.hudFactory) return;
    const stats = this.factory.getTickStats();
    this.hudFactory.setText(
      `Factory  entities ${stats.entityCount}  awake belts ${stats.awakeBelts}  ` +
        `smelters ${stats.awakeSmelters}  assemblers ${stats.awakeAssemblers}  tick ${stats.simMs.toFixed(2)}ms`
    );
  }

  private refreshMovementHud() {
    if (!this.movementHud || !this.movement) return;
    const state = this.movement.getState();
    const contacts = this.movement.getContacts();
    const speed = Math.hypot(state.vx, state.vy);
    this.movementHud.setText(
      `mode ${state.mode}  spd ${speed.toFixed(0)}  vx ${state.vx.toFixed(0)}  ` +
        `ground ${contacts.grounded ? 'y' : 'n'}  climb ${this.movement.isClimbing() ? 'y' : 'n'}  ` +
        `fall ${state.fallDistance.toFixed(0)}  last ${this.lastLandingText}`
    );
  }
}
