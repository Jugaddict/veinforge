import Phaser from 'phaser';
import { MovementController } from '../systems/Movement';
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
  private interactKey?: Phaser.Input.Keyboard.Key;
  private interactSpaceKey?: Phaser.Input.Keyboard.Key;
  private regenKey?: Phaser.Input.Keyboard.Key;
  private seedPromptKey?: Phaser.Input.Keyboard.Key;
  private lookAheadX = 0;
  private lookAheadY = 0;
  private lastHudMode = '';
  private lastHudFacing = '';
  private lastHudSpeed = Number.NaN;
  private lastHudVx = Number.NaN;
  private lastHudVy = Number.NaN;
  private lastHudWater = '';
  private lastHudRough = '';
  private lastHudCrouch = '';
  private lastPrompt = '';

  constructor() { super('GameScene'); }

  create(data: GameSceneData = {}) {
    this.events.off('world-harvest');
    this.events.off('world-salvage');
    this.factory = new FactorySimulator();
    this.factoryRenderer?.destroy();
    this.factoryRenderer = undefined;
    this.inventory = { copper: 0, tin: 0, wood: 0 };

    const seed = data.seed ?? resolveSeedFromUrl(42);
    writeSeedToUrl(seed);

    this.world = new WorldGenerator(this, seed);
    const worldData = this.world.generate();
    const spawn = this.world.getSpawnPoint();
    const size = this.world.getWorldSize();

    this.physics.world.setBounds(0, 0, size.width, size.height);
    this.physics.world.gravity.x = 0;
    this.physics.world.gravity.y = 0;
    this.cameras.main.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setBackgroundColor(0x6f8f78);

    this.add.rectangle(175, 112, 350, 224, 0x101418, 0.55).setScrollFactor(0).setDepth(19);
    this.add.rectangle(610, 70, 370, 124, 0x101418, 0.55).setScrollFactor(0).setDepth(19);
    this.add.text(10, 10, 'WASD/Arrows free-roam · Shift sprint · Ctrl/C sneak', {
      color: '#d7c4a3',
      fontSize: '12px',
      fontFamily: 'monospace',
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
    this.hudStatus = this.add.text(430, 88, 'E/Space mine/salvage · N new seed · P enter seed', {
      color: '#f4f0e6',
      fontSize: '12px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.add.rectangle(400, 584, 784, 28, 0x1a1712, 0.82)
      .setStrokeStyle(1, 0x8a5a2b, 0.9)
      .setScrollFactor(0)
      .setDepth(19);
    this.movementHud = this.add.text(12, 576, '', {
      color: '#d2c2a4',
      fontSize: '12px',
      fontFamily: 'monospace'
    })
      .setScrollFactor(0)
      .setDepth(20);

    this.movement = new MovementController(this, spawn.x, spawn.y);
    this.bindMovementToWorld();
    this.attachCameraFollow(spawn.x, spawn.y);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardownWorld());

    this.events.on('world-harvest', (harvest: HarvestResult) => this.applyHarvest(harvest));
    this.events.on('world-salvage', (salvage: SalvageResult) => this.applySalvage(salvage));

    this.interactKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.interactSpaceKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.regenKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.seedPromptKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    this.input.keyboard?.addCapture('W,A,S,D,SPACE,E,N,P,UP,DOWN,LEFT,RIGHT');
    this.input.dragDistanceThreshold = 8;
    this.input.dragTimeThreshold = 150;

    this.refreshWorldHud(worldData.seedLabel);
    this.refreshMovementHud();
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);
    this.factoryRenderer?.sync();
    this.refreshMovementHud();
    this.refreshFactoryHud();
    this.updateCameraLookAhead();

    const player = this.movement?.getPlayer();
    if (player && this.world) {
      const nearby = this.world.getNearbyInteractable(player.x, player.y);
      const prompt = nearby ? `E: ${nearby.label}` : '';
      if (prompt !== this.lastPrompt) {
        this.lastPrompt = prompt;
        this.hudPrompt?.setText(prompt);
      }
    }

    const interactPressed =
      (this.interactKey && Phaser.Input.Keyboard.JustDown(this.interactKey)) ||
      (this.interactSpaceKey && Phaser.Input.Keyboard.JustDown(this.interactSpaceKey));
    if (interactPressed && player && this.world) {
      const outcome = this.world.interactNearest(player.x, player.y);
      if (outcome && 'nodeId' in outcome) this.applyHarvest(outcome);
      else if (outcome) this.applySalvage(outcome);
    }

    if (this.regenKey && Phaser.Input.Keyboard.JustDown(this.regenKey)) {
      this.regenerateWorld(`${Date.now()}`);
    }

    if (this.seedPromptKey && Phaser.Input.Keyboard.JustDown(this.seedPromptKey)) {
      const entered = window.prompt('World seed', this.world?.getSeedLabel() ?? '42');
      if (entered !== null && entered.trim() !== '') {
        this.regenerateWorld(entered.trim());
      }
    }
  }

  getWorld() { return this.world; }
  getInventory() { return { ...this.inventory }; }
  getFactory() { return this.factory; }
  getCraftingPanel() { return this.craftingPanel; }

  private bindMovementToWorld() {
    if (!this.movement || !this.world) return;
    this.movement.bindWorld({ terrain: this.world });
    const size = this.world.getWorldSize();
    this.cameras.main.setBounds(0, 0, size.width, size.height);
  }

  private attachCameraFollow(x: number, y: number) {
    if (!this.movement) return;
    const player = this.movement.getPlayer();
    this.lookAheadX = 0;
    this.lookAheadY = 0;
    this.cameras.main.stopFollow();
    this.cameras.main.centerOn(x, y);
    this.cameras.main.startFollow(player, true, 0.14, 0.14);
    this.cameras.main.setFollowOffset(0, 0);
    this.cameras.main.setDeadzone(0, 0);
  }

  private updateCameraLookAhead() {
    if (!this.movement) return;
    const state = this.movement.getState();
    const targetX = Phaser.Math.Clamp(state.vx * 0.16, -56, 56);
    const targetY = Phaser.Math.Clamp(state.vy * 0.16, -40, 40);
    this.lookAheadX += (targetX - this.lookAheadX) * 0.18;
    this.lookAheadY += (targetY - this.lookAheadY) * 0.18;
    this.cameras.main.setFollowOffset(-this.lookAheadX, -this.lookAheadY);
  }

  private regenerateWorld(seed: SeedInput) {
    if (!this.world || !this.movement) return;
    this.movement.unbindWorld();
    const worldData = this.world.regenerate(seed);
    writeSeedToUrl(seed);

    const size = this.world.getWorldSize();
    this.physics.world.setBounds(0, 0, size.width, size.height);
    this.physics.world.gravity.x = 0;
    this.physics.world.gravity.y = 0;
    this.cameras.main.setBounds(0, 0, size.width, size.height);

    const spawn = this.world.getSpawnPoint();
    this.movement.respawn(spawn.x, spawn.y);
    this.bindMovementToWorld();
    this.attachCameraFollow(spawn.x, spawn.y);

    this.factory = new FactorySimulator();
    const sample = placeSampleFactory(this.factory, worldData);
    this.factoryRenderer?.destroy();
    this.factoryRenderer = new FactoryRenderer(this, this.factory, undefined, 'topdown');
    this.hudFactory?.setText(sample.message);

    this.inventory = { copper: 0, tin: 0, wood: 0 };
    this.lastPrompt = '';
    this.hudPrompt?.setText('');
    this.hudStatus?.setText('E/Space mine/salvage · N new seed · P enter seed');
    this.refreshWorldHud(worldData.seedLabel);
    this.refreshMovementHud();
  }

  private teardownWorld() {
    this.movement?.destroy();
    this.movement = undefined;
    this.world?.destroy();
    this.world = undefined;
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
    const mode = state.mode.toUpperCase();
    const facing = state.facing.toUpperCase();
    const speed = Math.round(Math.hypot(state.vx, state.vy));
    const vx = Math.round(state.vx);
    const vy = Math.round(state.vy);
    const water = contacts.inWater ? 'Y' : 'N';
    const rough = contacts.roughTerrain ? 'Y' : 'N';
    const crouch = state.crouching ? 'Y' : 'N';
    if (
      mode === this.lastHudMode &&
      facing === this.lastHudFacing &&
      speed === this.lastHudSpeed &&
      vx === this.lastHudVx &&
      vy === this.lastHudVy &&
      water === this.lastHudWater &&
      rough === this.lastHudRough &&
      crouch === this.lastHudCrouch
    ) {
      return;
    }
    this.lastHudMode = mode;
    this.lastHudFacing = facing;
    this.lastHudSpeed = speed;
    this.lastHudVx = vx;
    this.lastHudVy = vy;
    this.lastHudWater = water;
    this.lastHudRough = rough;
    this.lastHudCrouch = crouch;
    this.movementHud.setText(
      `RIG ${mode}  FACE ${facing}  SPD ${speed}  VX ${vx}  VY ${vy}  H2O ${water}  RG ${rough}  CRH ${crouch}`
    );
  }
}
