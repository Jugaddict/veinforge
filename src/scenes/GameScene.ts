import Phaser from 'phaser';
import { MovementController } from '../systems/Movement';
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
import { FactoryRenderer } from '../systems/FactoryRenderer';
import { placeSampleFactory } from '../systems/FactoryLayout';
import { CraftingPanel } from '../ui/CraftingPanel';
import { InventoryPanel } from '../ui/InventoryPanel';
import { useCrafting } from '../ui/useCrafting';

interface GameSceneData {
  seed?: SeedInput;
}

const MINE_HOLD_MS = 280;

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();
  private inventory = Inventory.starter();
  private workshop = Workshop.starter();
  private mining = new Mining(this.crafting);
  private craftingHook = useCrafting(this.crafting, this.inventory, this.workshop);
  private craftingPanel?: CraftingPanel;
  private inventoryPanel?: InventoryPanel;
  private world?: WorldGenerator;
  private factory = new FactorySimulator();
  private factoryRenderer?: FactoryRenderer;
  private hudSeed?: Phaser.GameObjects.Text;
  private hudInventory?: Phaser.GameObjects.Text;
  private hudPrompt?: Phaser.GameObjects.Text;
  private hudStatus?: Phaser.GameObjects.Text;
  private hudFactory?: Phaser.GameObjects.Text;
  private movementHud?: Phaser.GameObjects.Text;
  private interactKey?: Phaser.Input.Keyboard.Key;
  private regenKey?: Phaser.Input.Keyboard.Key;
  private seedPromptKey?: Phaser.Input.Keyboard.Key;
  private inventoryKey?: Phaser.Input.Keyboard.Key;
  private tabKey?: Phaser.Input.Keyboard.Key;
  private uiConsumedPointer = false;
  private holdingMine = false;
  private holdNodeId?: string;
  private lastMineTick = 0;

  constructor() { super('GameScene'); }

  create(data: GameSceneData = {}) {
    this.events.off('world-harvest');
    this.events.off('world-salvage');
    this.events.off('world-station');
    this.events.off('world-node-down');
    this.events.off('world-salvage-down');
    this.events.off('world-station-down');
    this.factory = new FactorySimulator();
    this.factoryRenderer?.destroy();
    this.factoryRenderer = undefined;
    this.inventory = Inventory.starter();
    this.workshop = Workshop.starter();
    this.mining = new Mining(this.crafting);
    this.craftingHook = useCrafting(this.crafting, this.inventory, this.workshop);
    this.uiConsumedPointer = false;
    this.holdingMine = false;
    this.holdNodeId = undefined;
    this.lastMineTick = 0;

    const selectStation = this.craftingHook.selectStation;
    this.craftingHook.selectStation = (stationId: string) => {
      const player = this.movement?.getPlayer();
      const station = this.world?.getStations().find((entry) => entry.id === stationId);
      if (player && station && this.world && !this.world.inRange(player.x, player.y, station.x, station.y, 56)) {
        return { success: false, message: 'Move closer to that station. The bench is out of reach.' };
      }
      return selectStation(stationId);
    };

    this.input.dragDistanceThreshold = 8;
    this.input.dragTimeThreshold = 150;
    this.input.topOnly = true;
    this.input.keyboard?.addCapture('W,A,S,D,SPACE');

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
    this.physics.world.gravity.y = 0;
    this.cameras.main.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setBackgroundColor(0x2a3324);

    this.add.rectangle(200, 108, 384, 220, 0x161310, 0.88).setScrollFactor(0).setDepth(30)
      .setStrokeStyle(2, 0x8a4b2a, 1);
    this.add.text(16, 14, 'WASD / ARROWS  FREE ROAM    SHIFT SPRINT    CTRL SNEAK    TAB/I BAG', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(31);

    const panelX = Math.max(808, this.scale.width - 468);
    this.craftingPanel = new CraftingPanel(this, this.craftingHook, this.inventory, this.workshop);
    this.craftingPanel.mountGameplay(panelX, 12);
    this.craftingPanel.render({
      success: true,
      message: 'Shop floor live. Walk the claim, work nearby veins and stations, and run recipes from the bag.'
    });
    this.inventoryPanel = new InventoryPanel(this, this.inventory, () => {
      this.craftingPanel?.refresh();
      this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
    });

    const sample = placeSampleFactory(this.factory, worldData);
    this.factoryRenderer = new FactoryRenderer(this, this.factory, undefined, 'topdown');
    this.hudFactory = this.add.text(16, 168, sample.message, {
      color: '#d0893a',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(31);

    this.hudSeed = this.add.text(16, 34, '', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(31);
    this.hudInventory = this.add.text(16, 68, '', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(31);
    this.hudPrompt = this.add.text(16, 104, '', {
      color: '#f0c27a',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(31);
    this.hudStatus = this.add.text(16, 124, 'E / HOLD CLICK MINE    N NEW SEED    P ENTER SEED', {
      color: '#e6dcc8',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(31);
    this.add.text(16, 188, 'OBJECTIVE  salvage · mine copper/tin · feed a firebox · craft bronze', {
      color: '#f0c27a',
      fontSize: '11px',
      fontFamily: 'monospace',
      wordWrap: { width: 360 }
    }).setScrollFactor(0).setDepth(31);
    this.movementHud = this.add.text(16, this.scale.height - 118, '', {
      color: '#cbb89a',
      fontSize: '11px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(31);

    this.movement = new MovementController(this, spawn.x, spawn.y);
    this.bindMovementToWorld();
    const player = this.movement.getPlayer();
    this.cameras.main.startFollow(player, true, 0.14, 0.14);
    this.world.setInteractor(player.x, player.y);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardownWorld());
    this.events.on('world-node-down', (payload: { nodeId: string; pointer: Phaser.Input.Pointer }) => {
      this.onWorldNodeDown(payload.nodeId, payload.pointer);
    });
    this.events.on('world-salvage-down', (payload: { propId: string; pointer: Phaser.Input.Pointer }) => {
      this.onWorldSalvageDown(payload.propId, payload.pointer);
    });
    this.events.on('world-station-down', (payload: { id: string; pointer: Phaser.Input.Pointer }) => {
      this.onWorldStationDown(payload.id, payload.pointer);
    });

    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.uiConsumedPointer || this.pointerOverUi(pointer)) {
        this.uiConsumedPointer = true;
        return;
      }
    });
    this.input.on('pointerup', () => this.clearPointerHold());
    this.input.on('pointerupoutside', () => this.clearPointerHold());

    this.interactKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.regenKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.seedPromptKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    this.inventoryKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.I);
    this.tabKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.TAB);
    this.input.keyboard?.addCapture('TAB');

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
    this.hudInventory?.setText(`BAG  ${this.inventory.summary(8)}`);

    const player = this.movement?.getPlayer();
    if (player && this.world) {
      this.world.setInteractor(player.x, player.y);
      const nearby = this.world.getNearbyInteractable(player.x, player.y);
      this.hudPrompt?.setText(nearby ? `E  ${nearby.label}  ${nearby.distance.toFixed(0)}px` : '');
    }

    if (this.holdingMine && this.holdNodeId && this.world) {
      if (_time - this.lastMineTick >= MINE_HOLD_MS) {
        this.lastMineTick = _time;
        this.applyHarvest(this.world.harvestNode(this.holdNodeId, 1));
      }
    }

    if (this.interactKey && Phaser.Input.Keyboard.JustDown(this.interactKey) && player && this.world) {
      const outcome = this.world.interactNearest(player.x, player.y);
      if (outcome && 'nodeId' in outcome) this.applyHarvest(outcome);
      else if (outcome && outcome.propId && this.world.getStations().some((station) => station.id === outcome.propId)) {
        this.applyStation(outcome.propId);
      } else if (outcome) this.applySalvage(outcome);
    }

    if ((this.inventoryKey && Phaser.Input.Keyboard.JustDown(this.inventoryKey))
      || (this.tabKey && Phaser.Input.Keyboard.JustDown(this.tabKey))) {
      this.inventoryPanel?.toggleGrid();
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
  getInventory() { return this.inventory.snapshot(); }
  getBag() { return this.inventory; }
  getWorkshop() { return this.workshop; }
  getFactory() { return this.factory; }
  getCraftingPanel() { return this.craftingPanel; }

  private bindMovementToWorld() {
    if (!this.movement || !this.world) return;
    this.movement.bindWorld({ terrain: this.world });
  }

  private updateCameraLookAhead() {
    if (!this.movement) return;
    const state = this.movement.getState();
    const lookX = Phaser.Math.Clamp(state.vx * 0.16, -56, 56);
    const lookY = Phaser.Math.Clamp(state.vy * 0.16, -40, 40);
    this.cameras.main.setFollowOffset(-lookX, -lookY);
  }

  private regenerateWorld(seed: SeedInput) {
    this.scene.restart({ seed });
  }

  private teardownWorld() {
    this.inventoryPanel?.destroy();
    this.inventoryPanel = undefined;
    this.movement?.destroy();
    this.movement = undefined;
    this.factoryRenderer?.destroy();
    this.factoryRenderer = undefined;
    this.world?.destroy();
    this.world = undefined;
  }

  private pointerOverUi(pointer: Phaser.Input.Pointer): boolean {
    const hits = this.input.hitTestPointer(pointer);
    return hits.some((obj) => {
      const scroll = (obj as unknown as { scrollFactorX?: number }).scrollFactorX;
      return scroll === 0;
    });
  }

  private worldPoint(pointer: Phaser.Input.Pointer): { x: number; y: number } {
    return this.cameras.main.getWorldPoint(pointer.x, pointer.y);
  }

  private onWorldNodeDown(nodeId: string, pointer: Phaser.Input.Pointer) {
    if (this.uiConsumedPointer || this.pointerOverUi(pointer)) return;
    const world = this.worldPoint(pointer);
    const node = this.world?.getNode(nodeId);
    const player = this.movement?.getPlayer();
    if (!node || !player || !this.world) return;
    if (!this.world.inRange(world.x, world.y, node.x, node.y, 28) && !this.world.inRange(player.x, player.y, node.x, node.y, 52)) {
      return;
    }
    this.holdingMine = true;
    this.holdNodeId = nodeId;
    this.lastMineTick = this.time.now;
    this.applyHarvest(this.world.harvestNode(nodeId, 1));
  }

  private onWorldSalvageDown(propId: string, pointer: Phaser.Input.Pointer) {
    if (this.uiConsumedPointer || this.pointerOverUi(pointer) || !this.world) return;
    this.worldPoint(pointer);
    this.applySalvage(this.world.salvageProp(propId));
  }

  private onWorldStationDown(stationId: string, pointer: Phaser.Input.Pointer) {
    if (this.uiConsumedPointer || this.pointerOverUi(pointer)) return;
    this.worldPoint(pointer);
    this.applyStation(stationId);
  }

  private clearPointerHold() {
    this.holdingMine = false;
    this.holdNodeId = undefined;
    this.uiConsumedPointer = false;
  }

  private applyHarvest(result: HarvestResult) {
    if (result.ok && result.kind) {
      this.inventory.add(oreForVein(result.kind), result.amount);
    }
    const message = result.ok && result.kind
      ? `Pick bit the ${result.kind} face. Bagged ${result.amount} ${oreForVein(result.kind).replace(/_/g, ' ')}. ${result.remaining} left in the vein.`
      : result.message;
    this.hudStatus?.setText(message);
    this.craftingPanel?.render({ success: result.ok, message });
    this.inventoryPanel?.refresh();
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
    this.inventoryPanel?.refresh();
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
    this.inventoryPanel?.refresh();
  }

  private syncWorldStations() {
    if (!this.world) return;
    if (this.workshop.owns('furnace')) this.world.placeStation('furnace');
    if (this.workshop.owns('forge')) this.world.placeStation('forge');
  }

  private refreshFactoryHud() {
    if (!this.hudFactory) return;
    const stats = this.factory.getTickStats();
    this.hudFactory.setText(
      `Factory  entities ${stats.entityCount}  awake belts ${stats.awakeBelts}  ` +
        `smelters ${stats.awakeSmelters}  assemblers ${stats.awakeAssemblers ?? 0}  tick ${stats.simMs.toFixed(2)}ms`
    );
  }

  private refreshMovementHud() {
    if (!this.movementHud || !this.movement) return;
    const state = this.movement.getState();
    const contacts = this.movement.getContacts();
    const speed = Math.hypot(state.vx, state.vy);
    this.movementHud.setText(
      `RIG ${state.mode.toUpperCase()}  FACE ${String(state.facing).toUpperCase()}  ` +
        `SPD ${speed.toFixed(0)}  VX ${state.vx.toFixed(0)}  VY ${state.vy.toFixed(0)}  ` +
        `H2O ${contacts.inWater ? 'Y' : 'N'}  RG ${contacts.roughTerrain ? 'Y' : 'N'}`
    );
  }
}
