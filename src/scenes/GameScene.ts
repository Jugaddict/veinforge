import Phaser from 'phaser';
import { FreeRoamController } from '../systems/FreeRoamController';
import { CraftingEngine } from '../systems/Crafting';
import { Inventory } from '../systems/Inventory';
import { Mining, oreForVein } from '../systems/Mining';
import { Workshop } from '../systems/Workshop';
import {
  WorldGenerator,
  resolveSeedFromUrl,
  writeSeedToUrl,
  type HarvestResult,
  type SalvageResult,
  type SeedInput
} from '../systems/WorldGen';
import { FactorySimulator } from '../systems/Factory';
import { CraftingPanel } from '../ui/CraftingPanel';
import { useCrafting } from '../ui/useCrafting';

interface GameSceneData {
  seed?: SeedInput;
}

export class GameScene extends Phaser.Scene {
  private movement?: FreeRoamController;
  private crafting = new CraftingEngine();
  private inventory = Inventory.starter();
  private workshop = Workshop.starter();
  private mining = new Mining(this.crafting);
  private craftingHook = useCrafting(this.crafting, this.inventory, this.workshop);
  private craftingPanel?: CraftingPanel;
  private world?: WorldGenerator;
  private factory = new FactorySimulator();
  private hudSeed?: Phaser.GameObjects.Text;
  private hudInventory?: Phaser.GameObjects.Text;
  private hudPrompt?: Phaser.GameObjects.Text;
  private hudStatus?: Phaser.GameObjects.Text;
  private movementHud?: Phaser.GameObjects.Text;
  private interactKey?: Phaser.Input.Keyboard.Key;
  private regenKey?: Phaser.Input.Keyboard.Key;
  private seedPromptKey?: Phaser.Input.Keyboard.Key;

  constructor() { super('GameScene'); }

  create(data: GameSceneData = {}) {
    this.events.off('world-harvest');
    this.events.off('world-salvage');
    this.events.off('world-station');
    this.factory = new FactorySimulator();
    this.inventory = Inventory.starter();
    this.workshop = Workshop.starter();
    this.mining = new Mining(this.crafting);
    this.craftingHook = useCrafting(this.crafting, this.inventory, this.workshop);
    const selectStation = this.craftingHook.selectStation;
    this.craftingHook.selectStation = (stationId: string) => {
      const player = this.movement?.getPlayer();
      const station = this.world?.getStations().find((entry) => entry.id === stationId);
      if (player && station && this.world && !this.world.inRange(player.x, player.y, station.x, station.y, 56)) {
        const result = { success: false, message: 'Move closer to that station. The bench is out of reach.' };
        return result;
      }
      return selectStation(stationId);
    };

    const seed = data.seed ?? resolveSeedFromUrl(42);
    writeSeedToUrl(seed);

    this.world = new WorldGenerator(this, seed);
    const worldData = this.world.generate();
    this.world.setHarvestGate((node) => {
      const check = this.mining.check(node.kind, this.inventory.getActiveTool());
      return { allow: check.success, message: check.message };
    });
    const spawn = this.world.getSpawnPoint();
    const size = this.world.getWorldSize();

    this.physics.world.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBackgroundColor(0x2a3324);

    this.add.rectangle(200, 92, 384, 168, 0x161310, 0.82).setScrollFactor(0).setDepth(19)
      .setStrokeStyle(2, 0x8a4b2a, 1);
    this.add.text(16, 14, 'WASD / ARROWS  FREE ROAM    SHIFT SPRINT    CTRL CROUCH', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(20);

    const panelX = Math.max(808, this.scale.width - 468);
    this.craftingPanel = new CraftingPanel(this, this.craftingHook, this.inventory, this.workshop);
    this.craftingPanel.mountGameplay(panelX, 12);
    this.craftingPanel.render({
      success: true,
      message: 'Shop floor live. Walk the claim, work nearby veins and stations, and run recipes from the bag.'
    });
    this.add.text(16, 132, this.factory.addMachine('smelter'), {
      color: '#d0893a',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(20);

    this.hudSeed = this.add.text(16, 34, '', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(20);
    this.hudInventory = this.add.text(16, 68, '', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(20);
    this.hudPrompt = this.add.text(16, 104, '', {
      color: '#f0c27a',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(20);
    this.hudStatus = this.add.text(16, 148, 'E WORK NEARBY VEIN / STATION / SALVAGE    N NEW SEED    P ENTER SEED', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(20);
    this.movementHud = this.add.text(16, this.scale.height - 24, '', {
      color: '#cbb89a',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(20);

    this.movement = new FreeRoamController(this, spawn.x, spawn.y);
    const solids = this.world.getGroundColliders();
    this.movement.bindWorld(solids);
    const player = this.movement.getPlayer();
    this.cameras.main.startFollow(player, true, 0.14, 0.14);
    this.world.setInteractor(player.x, player.y);

    this.events.on('world-harvest', (harvest: HarvestResult) => this.applyHarvest(harvest));
    this.events.on('world-salvage', (salvage: SalvageResult) => this.applySalvage(salvage));
    this.events.on('world-station', (station: { id: string }) => this.applyStation(station.id));

    this.interactKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.regenKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.seedPromptKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);

    this.refreshWorldHud(worldData.seedLabel);
    this.refreshMovementHud();
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.factory.tick(delta);
    this.refreshMovementHud();
    this.hudInventory?.setText(`BAG  ${this.inventory.summary(8)}`);

    const player = this.movement?.getPlayer();
    if (player && this.world) {
      this.world.setInteractor(player.x, player.y);
      const nearby = this.world.getNearbyInteractable(player.x, player.y);
      this.hudPrompt?.setText(nearby ? `E  ${nearby.label}  ${nearby.distance.toFixed(0)}px` : '');
    }

    if (this.interactKey && Phaser.Input.Keyboard.JustDown(this.interactKey) && player && this.world) {
      const outcome = this.world.interactNearest(player.x, player.y);
      if (outcome && 'nodeId' in outcome) this.applyHarvest(outcome);
      else if (outcome && outcome.propId && this.world.getStations().some((station) => station.id === outcome.propId)) {
        this.applyStation(outcome.propId);
      } else if (outcome) this.applySalvage(outcome);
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
  getInventory() { return this.inventory.snapshot(); }
  getBag() { return this.inventory; }
  getWorkshop() { return this.workshop; }
  getFactory() { return this.factory; }
  getCraftingPanel() { return this.craftingPanel; }

  private applyHarvest(result: HarvestResult) {
    if (result.ok && result.kind) {
      this.inventory.add(oreForVein(result.kind), result.amount);
    }
    const message = result.ok && result.kind
      ? `Pick bit the ${result.kind} face. Bagged ${result.amount} ${oreForVein(result.kind).replace(/_/g, ' ')}. ${result.remaining} left in the vein.`
      : result.message;
    this.hudStatus?.setText(message);
    this.craftingPanel?.render({ success: result.ok, message });
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private applySalvage(result: SalvageResult) {
    if (result.ok) {
      for (const [material, amount] of Object.entries(result.yields)) {
        this.inventory.add(material, amount);
      }
    }
    const message = result.ok
      ? `Salvage broken down. ${Object.entries(result.yields).map(([id, amount]) => `${amount} ${id.replace(/_/g, ' ')}`).join(', ')} into the bag.`
      : result.message;
    this.hudStatus?.setText(message);
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private applyStation(stationId: string) {
    const player = this.movement?.getPlayer();
    const station = this.world?.getStations().find((entry) => entry.id === stationId);
    if (!player || !station || !this.world?.inRange(player.x, player.y, station.x, station.y, 56)) {
      const message = 'Move closer to that station. The bench is out of reach.';
      this.hudStatus?.setText(message);
      this.craftingPanel?.render({ success: false, message });
      return;
    }
    const result = this.workshop.select(stationId);
    this.hudStatus?.setText(result.message);
    this.craftingPanel?.render(result);
    this.craftingPanel?.refresh();
  }

  private refreshWorldHud(seedLabel: string) {
    const nodes = this.world?.getResourceNodes() ?? [];
    const copper = nodes.filter((node) => node.kind === 'copper' && node.remaining > 0).length;
    const tin = nodes.filter((node) => node.kind === 'tin' && node.remaining > 0).length;
    const salvage = this.world?.getSalvageProps().length ?? 0;
    this.hudSeed?.setText(`SEED ${seedLabel}   CU ${copper}   SN ${tin}   SALVAGE ${salvage}`);
    this.hudInventory?.setText(`BAG  ${this.inventory.summary(8)}`);
    this.syncWorldStations();
    this.craftingPanel?.refresh();
  }

  private syncWorldStations() {
    if (!this.world) return;
    if (this.workshop.owns('furnace')) this.world.placeStation('furnace');
    if (this.workshop.owns('forge')) this.world.placeStation('forge');
  }

  private refreshMovementHud() {
    if (!this.movementHud || !this.movement) return;
    const state = this.movement.getState();
    const player = this.movement.getPlayer();
    const speed = Math.hypot(state.vx, state.vy);
    this.movementHud.setText(
      `FREE ROAM   SPD ${speed.toFixed(0)}   VX ${state.vx.toFixed(0)}   VY ${state.vy.toFixed(0)}   ` +
        `X ${player.x.toFixed(0)}   Y ${player.y.toFixed(0)}`
    );
  }
}
