import Phaser from 'phaser';
import { MovementController } from '../systems/Movement';
import { CraftingEngine, type CraftRequest, type CraftResult } from '../systems/Crafting';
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
import { TILE_SIZE } from '../systems/worldData';
import { CraftingPanel } from '../ui/CraftingPanel';
import { InventoryPanel } from '../ui/InventoryPanel';
import { ObjectiveHud } from '../ui/ObjectiveHud';
import { useCrafting, type CraftingHook } from '../ui/useCrafting';
import { Inventory } from '../systems/Inventory';
import { FirstSession } from '../systems/FirstSession';
import { ClaimStations, isPlaceableStation } from '../systems/StationPlacement';
import { Workshop } from '../systems/Workshop';
import { BRONZE_PICKAXE_ID, STARTER_PICKAXE_ID } from '../data/veins';
import { materialName } from '../data/materials';
import { getTool } from '../data/tools';

interface GameSceneData {
  seed?: SeedInput;
}

const STARTER_TOOLS = [STARTER_PICKAXE_ID, 'copper_tongs', 'clay_crucible', 'clay_mold'];

export class GameScene extends Phaser.Scene {
  private movement?: MovementController;
  private crafting = new CraftingEngine();
  private workshop = Workshop.starter();
  private craftingHook: CraftingHook = useCrafting(this.crafting);
  private craftingPanel?: CraftingPanel;
  private firstSession = new FirstSession();
  private claimStations = new ClaimStations();
  private stationSprites: Phaser.GameObjects.Rectangle[] = [];
  private objectiveHud?: ObjectiveHud;
  private world?: WorldGenerator;
  private factory = new FactorySimulator();
  private factoryRenderer?: FactoryRenderer;
  private smelterId = -1;
  private inventory = Inventory.starter();
  private inventoryPanel?: InventoryPanel;
  private tools: string[] = [];
  private uiConsumedPointer = false;
  private holdingMine = false;
  private holdNodeId?: string;
  private lastMineTick = 0;
  private inventoryKey?: Phaser.Input.Keyboard.Key;
  private tabKey?: Phaser.Input.Keyboard.Key;
  private equippedPickaxe = STARTER_PICKAXE_ID;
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
  private feedCopperKey?: Phaser.Input.Keyboard.Key;
  private feedTinKey?: Phaser.Input.Keyboard.Key;
  private feedWoodKey?: Phaser.Input.Keyboard.Key;
  private takeOutputKey?: Phaser.Input.Keyboard.Key;
  private hotbarKeys: Phaser.Input.Keyboard.Key[] = [];
  private lookAheadX = 0;
  private lookAheadY = 0;
  private lastHudMode = '';
  private lastHudFacing = '';
  private lastHudSpeed = Number.NaN;
  private lastHudVx = Number.NaN;
  private lastHudVy = Number.NaN;
  private lastHudX = Number.NaN;
  private lastHudY = Number.NaN;
  private lastHudWater = '';
  private lastHudRough = '';
  private lastHudCrouch = '';
  private lastHudRenderer = '';
  private lastHudVisible = Number.NaN;
  private lastPrompt = '';

  constructor() { super('GameScene'); }

  create(data: GameSceneData = {}) {
    this.events.off('world-harvest');
    this.events.off('world-salvage');
    this.events.off('world-node-down');
    this.events.off('world-salvage-down');
    this.factory = new FactorySimulator();
    this.factoryRenderer?.destroy();
    this.factoryRenderer = undefined;
    this.inventoryPanel?.destroy();
    this.inventory = Inventory.starter();
    this.workshop = Workshop.starter();
    this.craftingHook = useCrafting(this.crafting, this.inventory, this.workshop);
    this.firstSession.reset();
    this.claimStations.reset();
    this.clearStationSprites();
    this.uiConsumedPointer = false;
    this.holdingMine = false;
    this.holdNodeId = undefined;
    this.tools = [...STARTER_TOOLS];
    this.equippedPickaxe = this.inventory.miningToolId() ?? STARTER_PICKAXE_ID;

    const seed = data.seed ?? resolveSeedFromUrl(42);
    writeSeedToUrl(seed);

    this.world = new WorldGenerator(this, seed);
    this.world.setEquippedTool(this.equippedPickaxe);
    const worldData = this.world.generate();
    const spawn = this.world.getSpawnPoint();
    const size = this.world.getWorldSize();

    this.physics.world.setBounds(0, 0, size.width, size.height);
    this.physics.world.gravity.x = 0;
    this.physics.world.gravity.y = 0;
    this.cameras.main.setBounds(0, 0, size.width, size.height);
    this.cameras.main.setRoundPixels(true);
    this.cameras.main.setBackgroundColor(0x6d7c82);

    this.add.rectangle(175, 140, 350, 280, 0x1a1612, 0.94).setStrokeStyle(1, 0x6a4a32, 0.9).setScrollFactor(0).setDepth(19);
    this.add.rectangle(610, 106, 370, 196, 0x1a1612, 0.94).setStrokeStyle(1, 0x6a4a32, 0.9).setScrollFactor(0).setDepth(19);
    this.add.text(10, 10, 'WASD/Arrows free-roam · Shift sprint · Ctrl/C sneak · E/Space mine/salvage', {
      color: '#d8cbb0',
      fontSize: '12px',
      fontFamily: 'monospace',
      wordWrap: { width: 330 }
    }).setScrollFactor(0).setDepth(20);

    this.craftingPanel = new CraftingPanel(this, this.craftingHook);
    this.inventoryPanel = new InventoryPanel(this, this.inventory, () => {
      this.syncHeldTool();
      this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
    });
    this.objectiveHud?.destroy();
    this.objectiveHud = new ObjectiveHud(this);
    this.craftingPanel.addProcessActions([
      { label: 'Select workbench', run: () => this.craftingHook.selectStation('workbench') },
      { label: 'Select furnace', run: () => this.craftingHook.selectStation('furnace') },
      { label: 'Feed charcoal to firebox', run: () => this.craftingHook.addFuel('charcoal') },
      { label: 'Build furnace kit (8 stone + 4 clay)', run: () => this.craftProcess('build_furnace') },
      { label: 'Smelt copper ore under heat', run: () => this.craftProcess('smelt_copper') },
      { label: 'Alloy bronze under heat (9+1)', run: () => this.craftProcess('alloy_bronze') },
      { label: 'Cast bronze pickaxe under heat', run: () => this.craftProcess('cast_bronze_pickaxe') }
    ], 118);
    const sample = placeSampleFactory(this.factory, worldData);
    this.factoryRenderer = new FactoryRenderer(this, this.factory, undefined, 'topdown');
    this.smelterId = this.factory.entityAt(sample.originX + 11, sample.row);
    this.add.text(430, 128, 'Q/R/F feed ore+wood · T take smelter', {
      color: '#d4a054',
      fontSize: '11px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);

    this.hudSeed = this.add.text(430, 16, '', {
      color: '#e6d7b8',
      fontSize: '12px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.hudInventory = this.add.text(430, 48, '', {
      color: '#d8cbb0',
      fontSize: '12px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.hudPrompt = this.add.text(430, 80, '', { color: '#e0a24a', fontSize: '12px' }).setScrollFactor(0).setDepth(20);
    this.hudStatus = this.add.text(430, 98, 'E/Space mine/salvage · N new seed · P enter seed', {
      color: '#d8cbb0',
      fontSize: '12px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.hudFactory = this.add.text(430, 146, '', {
      color: '#c4b496',
      fontSize: '10px',
      wordWrap: { width: 350 }
    }).setScrollFactor(0).setDepth(20);
    this.movementHud = this.add.text(430, 176, '', {
      color: '#d2c2a4',
      fontSize: '12px',
      fontFamily: 'monospace'
    }).setScrollFactor(0).setDepth(20);

    this.movement = new MovementController(this, spawn.x, spawn.y);
    this.bindMovementToWorld();
    this.attachCameraFollow(spawn.x, spawn.y);

    this.events.once(Phaser.Scenes.Events.SHUTDOWN, () => this.teardownWorld());
    this.events.on('world-harvest', (harvest: HarvestResult) => this.applyHarvest(harvest));
    this.events.on('world-salvage', (salvage: SalvageResult) => this.applySalvage(salvage));
    this.events.on('world-node-down', (payload: { nodeId: string; pointer: Phaser.Input.Pointer }) => {
      this.onWorldNodeDown(payload.nodeId, payload.pointer);
    });
    this.events.on('world-salvage-down', (payload: { propId: string; pointer: Phaser.Input.Pointer }) => {
      this.onWorldSalvageDown(payload.propId, payload.pointer);
    });
    this.input.on('pointerdown', (pointer: Phaser.Input.Pointer) => {
      if (this.pointerOverUi(pointer)) {
        this.uiConsumedPointer = true;
        return;
      }
      this.tryPlaceHeldStation(pointer);
    });
    this.input.on('pointerup', () => this.clearPointerHold());
    this.input.on('pointerupoutside', () => this.clearPointerHold());

    this.interactKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.E);
    this.interactSpaceKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.SPACE);
    this.regenKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.N);
    this.seedPromptKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.P);
    this.feedCopperKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.Q);
    this.feedTinKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.R);
    this.feedWoodKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.F);
    this.takeOutputKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.T);
    this.hotbarKeys = [
      Phaser.Input.Keyboard.KeyCodes.ONE,
      Phaser.Input.Keyboard.KeyCodes.TWO,
      Phaser.Input.Keyboard.KeyCodes.THREE,
      Phaser.Input.Keyboard.KeyCodes.FOUR,
      Phaser.Input.Keyboard.KeyCodes.FIVE,
      Phaser.Input.Keyboard.KeyCodes.SIX,
      Phaser.Input.Keyboard.KeyCodes.SEVEN,
      Phaser.Input.Keyboard.KeyCodes.EIGHT
    ].map((code) => this.input.keyboard!.addKey(code));
    this.input.keyboard?.addCapture('W,A,S,D,SPACE,E,N,P,T,Q,R,F,ONE,TWO,THREE,FOUR,FIVE,SIX,SEVEN,EIGHT,UP,DOWN,LEFT,RIGHT');
    this.inventoryKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.I);
    this.tabKey = this.input.keyboard?.addKey(Phaser.Input.Keyboard.KeyCodes.TAB);
    this.input.keyboard?.addCapture('TAB,I');
    this.input.dragDistanceThreshold = 8;
    this.input.dragTimeThreshold = 150;
    this.input.topOnly = true;

    this.installInventoryCrafting();
    this.refreshWorldHud(worldData.seedLabel);
    this.refreshMovementHud();
    this.refreshFactoryHud();
  }

  update(_time: number, delta: number) {
    this.movement?.update(delta);
    this.world?.cullToCamera(this.cameras.main);
    this.factory.tick(delta);
    this.cullFactoryViewport();
    this.factoryRenderer?.sync();
    this.refreshMovementHud();
    this.refreshFactoryHud();
    this.updateCameraLookAhead();

    if (this.holdingMine && this.holdNodeId && this.world) {
      if (_time - this.lastMineTick >= 280) {
        this.lastMineTick = _time;
        this.applyHarvest(this.world.harvestNode(this.holdNodeId, 1, this.miningToolId()));
      }
    }

    if ((this.inventoryKey && Phaser.Input.Keyboard.JustDown(this.inventoryKey))
      || (this.tabKey && Phaser.Input.Keyboard.JustDown(this.tabKey))) {
      this.inventoryPanel?.toggleGrid();
    }

    this.hotbarKeys.forEach((key, index) => {
      if (Phaser.Input.Keyboard.JustDown(key)) {
        this.inventoryPanel?.selectHotbar(index);
        this.syncHeldTool();
      }
    });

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
      if (this.tryPlaceHeldStationAt(player.x, player.y)) {
        // Station kit in hand takes priority over mine/salvage.
      } else {
        const outcome = this.world.interactNearest(player.x, player.y, this.miningToolId());
        if (outcome && 'nodeId' in outcome) this.applyHarvest(outcome);
        else if (outcome) this.applySalvage(outcome);
      }
    }

    if (this.feedCopperKey && Phaser.Input.Keyboard.JustDown(this.feedCopperKey)) {
      this.feedSmelter('copper_ore');
    }
    if (this.feedTinKey && Phaser.Input.Keyboard.JustDown(this.feedTinKey)) {
      this.feedSmelter('tin_ore');
    }
    if (this.feedWoodKey && Phaser.Input.Keyboard.JustDown(this.feedWoodKey)) {
      this.feedSmelter('wood');
    }
    if (this.takeOutputKey && Phaser.Input.Keyboard.JustDown(this.takeOutputKey)) {
      this.takeSmelterOutput();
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
  getFactory() { return this.factory; }
  getCraftingPanel() { return this.craftingPanel; }
  getTools() { return this.tools.slice(); }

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
    this.world.setEquippedTool(this.equippedPickaxe);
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
    this.smelterId = this.factory.entityAt(sample.originX + 11, sample.row);
    this.hudFactory?.setText(sample.message);

    this.inventoryPanel?.destroy();
    this.inventory = Inventory.starter();
    this.workshop = Workshop.starter();
    this.craftingHook = useCrafting(this.crafting, this.inventory, this.workshop);
    if (this.craftingPanel) {
      this.craftingPanel.setHook(this.craftingHook);
      this.installInventoryCrafting();
    }
    this.firstSession.reset();
    this.claimStations.reset();
    this.clearStationSprites();
    this.inventoryPanel = new InventoryPanel(this, this.inventory, () => {
      this.syncHeldTool();
      this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
    });
    this.tools = [...STARTER_TOOLS];
    this.syncHeldTool();
    this.lastPrompt = '';
    this.hudPrompt?.setText('');
    this.hudStatus?.setText('E/Space mine/salvage/place · 1-8 hotbar · N new seed · P enter seed');
    this.refreshWorldHud(worldData.seedLabel);
    this.refreshMovementHud();
  }

  private teardownWorld() {
    this.inventoryPanel?.destroy();
    this.inventoryPanel = undefined;
    this.objectiveHud?.destroy();
    this.objectiveHud = undefined;
    this.clearStationSprites();
    this.movement?.destroy();
    this.movement = undefined;
    this.world?.destroy();
    this.world = undefined;
  }

  private applyHarvest(result: HarvestResult) {
    if (result.ok && result.itemId) {
      this.addItem(result.itemId, result.amount);
      this.firstSession.noteMine(result.kind ?? result.itemId, true);
    }
    this.hudStatus?.setText(result.message);
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private applySalvage(result: SalvageResult) {
    if (result.ok) {
      for (const [itemId, amount] of Object.entries(result.yields)) {
        this.addItem(itemId, amount);
      }
      this.firstSession.noteSalvage(result.kind ?? '', true);
    }
    this.hudStatus?.setText(result.message);
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private installInventoryCrafting() {
    if (!this.craftingPanel) return;
    const panel = this.craftingPanel;
    panel.attempt = (request: CraftRequest): CraftResult => {
      const result = this.craftFromInventory(request);
      panel.render(result);
      return result;
    };
  }

  private craftProcess(processId: string): CraftResult {
    const result = this.craftingHook.craftProcess(processId);
    this.afterCraft(result);
    return result;
  }

  private craftFromInventory(request: CraftRequest): CraftResult {
    if (request.processId) return this.craftProcess(request.processId);
    const needed = this.countRequestInputs(request);
    for (const [itemId, quantity] of Object.entries(needed)) {
      if (this.inventory.count(itemId) < quantity) {
        return {
          success: false,
          message: `Your pack is short on ${materialName(itemId)}. Mine or salvage more before this craft.`
        };
      }
    }
    const tools = request.tools ?? this.tools;
    const result = this.crafting.attempt({ ...request, tools });
    if (!result.success) return result;
    for (const [itemId, quantity] of Object.entries(needed)) {
      this.inventory.remove(itemId, quantity);
    }
    for (const output of result.outputs ?? (result.output ? [{ id: result.output, quantity: 1 }] : [])) {
      if (getTool(output.id)) {
        this.inventory.addTool(output.id);
        if (!this.tools.includes(output.id)) this.tools.push(output.id);
        if (output.id === BRONZE_PICKAXE_ID) {
          this.inventory.equip(BRONZE_PICKAXE_ID);
          this.syncHeldTool();
        }
      } else {
        this.addItem(output.id, output.quantity);
      }
    }
    this.afterCraft(result);
    return result;
  }

  private afterCraft(result: CraftResult): void {
    for (const output of result.outputs ?? []) {
      if (getTool(output.id) && !this.tools.includes(output.id)) this.tools.push(output.id);
    }
    this.firstSession.noteCraft(result.processId, result.success, result.success ? 1 : 0);
    this.inventoryPanel?.refresh();
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private countRequestInputs(request: CraftRequest): Record<string, number> {
    const counts: Record<string, number> = {};
    for (const entry of request.inputs) {
      const id = typeof entry === 'string' ? entry : entry.id;
      const quantity = typeof entry === 'string' ? 1 : (entry.quantity ?? 1);
      counts[id] = (counts[id] ?? 0) + quantity;
    }
    return counts;
  }

  private feedSmelter(itemId: string) {
    if (this.smelterId < 0) return;
    if (this.inventory.count(itemId) <= 0) {
      this.hudStatus?.setText(`Your pack has no ${materialName(itemId)} to feed the smelter.`);
      return;
    }
    const moved = this.factory.insertIntoSmelter(this.smelterId, itemId, 1);
    if (moved <= 0) {
      this.hudStatus?.setText(`The smelter will not take more ${materialName(itemId)} right now.`);
      return;
    }
    this.inventory.remove(itemId, moved);
    this.hudStatus?.setText(`Fed ${moved} ${materialName(itemId)} into the smelter.`);
    this.inventoryPanel?.refresh();
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private takeSmelterOutput() {
    if (this.smelterId < 0) return;
    const taken = this.factory.takeSmelterOutput(this.smelterId, 1);
    if (!taken) {
      this.hudStatus?.setText('The smelter has nothing ready to lift out.');
      return;
    }
    this.addItem(taken.item, taken.count);
    this.hudStatus?.setText(`Took ${taken.count} ${materialName(taken.item)} from the smelter.`);
    this.refreshWorldHud(this.world?.getSeedLabel() ?? '');
  }

  private addItem(itemId: string, amount: number) {
    this.inventory.add(itemId, amount);
    this.inventoryPanel?.refresh();
  }

  private pointerOverUi(pointer: Phaser.Input.Pointer): boolean {
    const hits = this.input.hitTestPointer(pointer);
    return hits.some((obj) => (obj as unknown as { scrollFactorX?: number }).scrollFactorX === 0);
  }

  private onWorldNodeDown(nodeId: string, pointer: Phaser.Input.Pointer) {
    if (this.uiConsumedPointer || this.pointerOverUi(pointer) || !this.world) return;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    const node = this.world.getNode(nodeId);
    const player = this.movement?.getPlayer();
    if (!node || !player) return;
    const nearPointer = Math.hypot(world.x - node.x, world.y - node.y) <= 28;
    const nearPlayer = Math.hypot(player.x - node.x, player.y - node.y) <= 56;
    if (!nearPointer && !nearPlayer) return;
    this.holdingMine = true;
    this.holdNodeId = nodeId;
    this.lastMineTick = this.time.now;
    if (isPlaceableStation(this.inventory.getHeldSlot()?.id)) return;
    this.applyHarvest(this.world.harvestNode(nodeId, 1, this.miningToolId()));
  }

  private onWorldSalvageDown(propId: string, pointer: Phaser.Input.Pointer) {
    if (this.uiConsumedPointer || this.pointerOverUi(pointer) || !this.world) return;
    this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    if (isPlaceableStation(this.inventory.getHeldSlot()?.id)) return;
    this.applySalvage(this.world.salvageProp(propId));
  }

  private clearPointerHold() {
    this.holdingMine = false;
    this.holdNodeId = undefined;
    this.uiConsumedPointer = false;
  }

  private refreshWorldHud(seedLabel: string) {
    const nodes = this.world?.getResourceNodes() ?? [];
    const copper = nodes.filter((node) => node.kind === 'copper' && node.remaining > 0).length;
    const tin = nodes.filter((node) => node.kind === 'tin' && node.remaining > 0).length;
    const salvage = this.world?.getSalvageProps().length ?? 0;
    const held = this.inventory.getHeldSlot();
    const pickaxe = held
      ? `${this.inventory.describeItem(held.id)}${this.miningToolId() ? ` Mohs ${getTool(this.miningToolId()!)?.hardness ?? 0}` : ''}`
      : 'empty hand';
    this.hudSeed?.setText(
      `World seed ${seedLabel}  ·  copper ${copper}  ·  tin ${tin}  ·  salvage ${salvage}  ·  ${pickaxe}`
    );
    this.hudInventory?.setText(`Pack  ${this.inventory.summary(8)}`);
    this.refreshObjectiveHud();
  }

  private refreshObjectiveHud() {
    this.objectiveHud?.render(this.firstSession);
  }

  private miningToolId(): string | null {
    return this.inventory.miningToolId();
  }

  private syncHeldTool() {
    this.equippedPickaxe = this.miningToolId() ?? '';
    this.world?.setEquippedTool(this.miningToolId());
  }

  private tryPlaceHeldStation(pointer: Phaser.Input.Pointer): boolean {
    if (!isPlaceableStation(this.inventory.getHeldSlot()?.id)) return false;
    const world = this.cameras.main.getWorldPoint(pointer.x, pointer.y);
    return this.tryPlaceHeldStationAt(world.x, world.y);
  }

  private tryPlaceHeldStationAt(x: number, y: number): boolean {
    const held = this.inventory.getHeldSlot();
    if (!held || !isPlaceableStation(held.id)) return false;
    const player = this.movement?.getPlayer();
    if (!player || !this.world) return false;
    const blocked = this.world.isBlockedAt(x, y);
    const result = this.claimStations.placeFromInventory(
      this.inventory,
      this.workshop,
      held.id,
      x,
      y,
      player.x,
      player.y,
      blocked
    );
    this.hudStatus?.setText(result.message);
    if (result.ok && result.station) {
      this.drawStation(result.station.stationId, result.station.x, result.station.y);
      if (result.station.stationId === 'furnace') this.firstSession.noteFurnacePlaced(true);
      this.inventoryPanel?.refresh();
      this.refreshWorldHud(this.world.getSeedLabel());
    }
    return true;
  }

  private drawStation(stationId: string, x: number, y: number) {
    const color = stationId === 'furnace' ? 0x6a4030 : stationId === 'forge' ? 0x4a4038 : 0x8a4b2a;
    const body = this.add.rectangle(x, y, 28, 22, color, 0.95).setStrokeStyle(2, 0xd0893a, 1).setDepth(4);
    const label = this.add
      .text(x, y - 18, stationId.replace(/_/g, ' '), {
        color: '#e0b15a',
        fontSize: '10px',
        fontFamily: 'monospace'
      })
      .setOrigin(0.5)
      .setDepth(5);
    this.stationSprites.push(body);
    this.stationSprites.push(label as unknown as Phaser.GameObjects.Rectangle);
  }

  private clearStationSprites() {
    for (const sprite of this.stationSprites) sprite.destroy();
    this.stationSprites = [];
  }

  private refreshFactoryHud() {
    if (!this.hudFactory) return;
    const stats = this.factory.getTickStats();
    let smelterText = '';
    if (this.smelterId >= 0) {
      const smelter = this.factory.getSmelter(this.smelterId);
      const input = smelter.input ? `${smelter.input}×${smelter.inputCount}` : 'empty';
      const fuel = smelter.fuel ? `${smelter.fuel}×${smelter.fuelCount}` : 'no fuel';
      const output = smelter.output ? `${smelter.output}×${smelter.outputCount}` : 'none';
      smelterText = `  smelter ${smelter.heat.toFixed(0)} in ${input} fuel ${fuel} out ${output}`;
    }
    this.hudFactory.setText(
      `Factory ${stats.entityCount} vis ${stats.visibleCount} belts ${stats.awakeBelts} ` +
        `smelt ${stats.awakeSmelters} asm ${stats.awakeAssemblers} ${stats.simMs.toFixed(1)}ms` +
        smelterText
    );
  }

  private cullFactoryViewport() {
    const cam = this.cameras.main;
    const margin = TILE_SIZE * 2;
    this.factory.cullViewport(
      cam.worldView.x - margin,
      cam.worldView.y - margin,
      cam.worldView.x + cam.worldView.width + margin,
      cam.worldView.y + cam.worldView.height + margin,
    );
  }

  private refreshMovementHud() {
    if (!this.movementHud || !this.movement) return;
    const state = this.movement.getState();
    const contacts = this.movement.getContacts();
    const player = this.movement.getPlayer();
    const mode = state.mode.toUpperCase();
    const facing = state.facing.toUpperCase();
    const speed = Math.round(Math.hypot(state.vx, state.vy));
    const vx = Math.round(state.vx);
    const vy = Math.round(state.vy);
    const x = Math.round(player.x);
    const y = Math.round(player.y);
    const water = contacts.inWater ? 'Y' : 'N';
    const rough = contacts.roughTerrain ? 'Y' : 'N';
    const crouch = state.crouching ? 'Y' : 'N';
    const renderer = this.game.renderer.type === Phaser.WEBGL ? 'WEBGL' : 'CANVAS';
    const visible = this.world?.getCullStats().visible ?? 0;
    if (
      mode === this.lastHudMode &&
      facing === this.lastHudFacing &&
      speed === this.lastHudSpeed &&
      vx === this.lastHudVx &&
      vy === this.lastHudVy &&
      x === this.lastHudX &&
      y === this.lastHudY &&
      water === this.lastHudWater &&
      rough === this.lastHudRough &&
      crouch === this.lastHudCrouch &&
      renderer === this.lastHudRenderer &&
      visible === this.lastHudVisible
    ) {
      return;
    }
    this.lastHudMode = mode;
    this.lastHudFacing = facing;
    this.lastHudSpeed = speed;
    this.lastHudVx = vx;
    this.lastHudVy = vy;
    this.lastHudX = x;
    this.lastHudY = y;
    this.lastHudWater = water;
    this.lastHudRough = rough;
    this.lastHudCrouch = crouch;
    this.lastHudRenderer = renderer;
    this.lastHudVisible = visible;
    this.movementHud.setText(
      `RIG ${mode}  FACE ${facing}  SPD ${speed}  VX ${vx}  VY ${vy}  ` +
        `XY ${x},${y}  H2O ${water}  RG ${rough}  CRH ${crouch}  ${renderer}  VIS ${visible}`
    );
  }
}
