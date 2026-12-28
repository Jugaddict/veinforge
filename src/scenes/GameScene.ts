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

interface GameSceneData {
  seed?: SeedInput;
}

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();
  private world?: WorldGenerator;
  private factory = new FactorySimulator();
  private inventory: Record<string, number> = { copper: 0, tin: 0, wood: 0 };
  private hudSeed?: Phaser.GameObjects.Text;
  private hudInventory?: Phaser.GameObjects.Text;
  private hudPrompt?: Phaser.GameObjects.Text;
  private hudStatus?: Phaser.GameObjects.Text;
  private interactKey?: Phaser.Input.Keyboard.Key;
  private regenKey?: Phaser.Input.Keyboard.Key;
  private seedPromptKey?: Phaser.Input.Keyboard.Key;

  constructor() { super('GameScene'); }

  create(data: GameSceneData = {}) {
    this.events.off('world-harvest');
    this.events.off('world-salvage');
    this.factory = new FactorySimulator();
    this.inventory = { copper: 0, tin: 0, wood: 0 };

    const seed = data.seed ?? resolveSeedFromUrl(42);
    writeSeedToUrl(seed);

    this.world = new WorldGenerator(this, seed);
    const worldData = this.world.generate();
    const spawn = this.world.getSpawnPoint();
    const size = this.world.getWorldSize();

    this.physics.world.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBackgroundColor(0x87b7d9);

    this.add.rectangle(168, 108, 336, 196, 0x101418, 0.58).setScrollFactor(0).setDepth(19);
    this.add.text(10, 10, 'Veinforge v0.1 - Arrows to move/jump', { color: '#fff' }).setScrollFactor(0).setDepth(20);
    this.hudSeed = this.add.text(10, 70, '', { color: '#ccc', fontSize: '13px' }).setScrollFactor(0).setDepth(20);
    this.hudInventory = this.add.text(10, 90, '', { color: '#f4f0e6', fontSize: '13px' }).setScrollFactor(0).setDepth(20);
    this.hudPrompt = this.add.text(10, 110, '', { color: '#ffe08a', fontSize: '13px' }).setScrollFactor(0).setDepth(20);
    this.hudStatus = this.add.text(10, 170, 'E mine/salvage · N new seed · P enter seed', { color: '#f4f0e6', fontSize: '12px' }).setScrollFactor(0).setDepth(20);

    const result = this.crafting.craft(['copper', 'tin'], 1100, 3);
    this.add.text(10, 40, `Craft: ${result.message}`, { color: result.success ? '#0f0' : '#f00' }).setScrollFactor(0).setDepth(20);
    this.add.text(10, 190, this.factory.addMachine('smelter'), { color: '#aaf' }).setScrollFactor(0).setDepth(20);

    this.movement = new MovementController(this, spawn.x, spawn.y);
    const player = this.movement.getPlayer();
    player.setBounce(0);
    const ground = this.world.getGroundColliders();
    if (ground) this.physics.add.collider(player, ground);
    this.cameras.main.startFollow(player, true, 0.12, 0.12);

    this.events.on('world-harvest', (harvest: HarvestResult) => this.applyHarvest(harvest));
    this.events.on('world-salvage', (salvage: SalvageResult) => this.applySalvage(salvage));

    this.interactKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.regenKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.seedPromptKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);

    this.refreshHud(worldData.seedLabel);
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);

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

  private applyHarvest(result: HarvestResult) {
    if (result.ok && result.kind) {
      this.inventory[result.kind] = (this.inventory[result.kind] ?? 0) + result.amount;
    }
    this.hudStatus?.setText(result.message);
    this.refreshHud(this.world?.getSeedLabel() ?? '');
  }

  private applySalvage(result: SalvageResult) {
    if (result.ok) {
      for (const [material, amount] of Object.entries(result.yields)) {
        this.inventory[material] = (this.inventory[material] ?? 0) + amount;
      }
    }
    this.hudStatus?.setText(result.message);
    this.refreshHud(this.world?.getSeedLabel() ?? '');
  }

  private refreshHud(seedLabel: string) {
    const nodes = this.world?.getResourceNodes() ?? [];
    const copper = nodes.filter((node) => node.kind === 'copper' && node.remaining > 0).length;
    const tin = nodes.filter((node) => node.kind === 'tin' && node.remaining > 0).length;
    const salvage = this.world?.getSalvageProps().length ?? 0;
    this.hudSeed?.setText(`World seed ${seedLabel}  ·  copper nodes ${copper}  ·  tin nodes ${tin}  ·  salvage ${salvage}`);
    this.hudInventory?.setText(
      `Inventory  copper ${this.inventory.copper ?? 0}  tin ${this.inventory.tin ?? 0}  wood ${this.inventory.wood ?? 0}`
    );
  }
}
