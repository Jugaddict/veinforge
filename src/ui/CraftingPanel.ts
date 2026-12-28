import Phaser from 'phaser';
import { fuelCatalog } from '../data/fuels';
import { getProcess } from '../data/processes';
import { stationCatalog } from '../data/stations';
import { batchFor } from '../systems/CraftingSession';
import type { Inventory } from '../systems/Inventory';
import type { Workshop } from '../systems/Workshop';
import type { CraftingHook } from './useCrafting';
import type { CraftRequest, CraftResult } from '../systems/Crafting';

export interface CraftAction {
  label: string;
  request?: CraftRequest;
  processId?: string;
}

const RECIPE_IDS = [
  'make_charcoal',
  'smelt_tin',
  'build_furnace',
  'smelt_copper',
  'alloy_bronze',
  'cast_bronze_pickaxe',
  'cast_copper_hammer',
  'alloy_pewter',
  'alloy_brass',
  'smelt_iron',
  'build_forge',
  'alloy_steel',
  'forge_steel_pickaxe'
];

const STEEL = 0x2b2e31;
const CHARCOAL = 0x161310;
const RUST = 0x8a4b2a;
const AMBER = 0xd0893a;
const RIVET = 0x6d6256;
const OK = '#c6d48a';
const FAIL = '#e08a4a';
const TEXT = '#e6dcc8';
const MUTED = '#a89880';

export class CraftingPanel {
  private status: Phaser.GameObjects.Text;
  private bagText?: Phaser.GameObjects.Text;
  private toolText?: Phaser.GameObjects.Text;
  private stationText?: Phaser.GameObjects.Text;
  private heatFill?: Phaser.GameObjects.Rectangle;
  private mohsFill?: Phaser.GameObjects.Rectangle;
  private statusLamp?: Phaser.GameObjects.Arc;
  private extras: Phaser.GameObjects.GameObject[] = [];
  private originX = 808;
  private originY = 12;
  private panelW = 456;
  private heatBarW = 220;

  constructor(
    private scene: Phaser.Scene,
    private crafting: CraftingHook,
    private inventory?: Inventory,
    private workshop?: Workshop
  ) {
    this.status = this.scene.add
      .text(10, 40, 'SHOP LOG  idle', { color: TEXT, wordWrap: { width: 330 }, fontFamily: 'monospace' })
      .setScrollFactor(0)
      .setDepth(20);
  }

  attempt(request: CraftRequest): CraftResult {
    const result = this.crafting.attempt(request);
    this.render(result);
    return result;
  }

  addActions(actions: CraftAction[], startY = 128): void {
    actions.forEach((action, index) => {
      const button = this.makeButton(10, startY + index * 22, action.label, () => {
        if (action.processId) this.runProcess(action.processId);
        else if (action.request) this.attempt(action.request);
      });
      this.extras.push(button);
    });
  }

  mountGameplay(originX: number, originY: number): void {
    this.originX = originX;
    this.originY = originY;
    this.drawChassis();

    this.scene.add
      .text(originX + 16, originY + 12, 'VEINFORGE  //  SHOP FLOOR', {
        color: '#f0c27a',
        fontSize: '13px',
        fontFamily: 'monospace'
      })
      .setScrollFactor(0)
      .setDepth(21);

    this.bagText = this.makeReadout(originX + 16, originY + 36, 424);
    this.toolText = this.makeReadout(originX + 16, originY + 92, 300);
    this.stationText = this.makeReadout(originX + 16, originY + 128, 300);

    this.scene.add
      .rectangle(originX + 16, originY + 154, this.heatBarW, 8, 0x0d0b09)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(21)
      .setStrokeStyle(1, RUST, 0.9);
    this.heatFill = this.scene.add
      .rectangle(originX + 17, originY + 155, 2, 6, AMBER)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(22);

    this.scene.add
      .rectangle(originX + 16, originY + 114, 140, 8, 0x0d0b09)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(21)
      .setStrokeStyle(1, RUST, 0.9);
    this.mohsFill = this.scene.add
      .rectangle(originX + 17, originY + 115, 2, 6, 0xb7c27a)
      .setOrigin(0, 0)
      .setScrollFactor(0)
      .setDepth(22);

    this.statusLamp = this.scene.add.circle(originX + this.panelW - 28, originY + 22, 6, 0x5a5348).setScrollFactor(0).setDepth(22);
    this.status.setPosition(originX + 16, originY + 170);
    this.status.setStyle({
      wordWrap: { width: 424 },
      fontSize: '12px',
      fontFamily: 'monospace',
      color: TEXT
    });

    this.stampLabel(originX + 16, originY + 228, 'STATIONS   walk up in the claim or select here');
    this.drawStationButtons();

    this.stampLabel(originX + 16, originY + 294, 'FIREBOX FUEL');
    fuelCatalog.forEach((fuel, index) => {
      const button = this.makeButton(originX + 16 + index * 144, originY + 312, `${fuel.name.toUpperCase()}  ${fuel.heat}C`, () => {
        const result = this.crafting.addFuel(fuel.id);
        this.render({ success: result.success, message: result.message });
        this.refresh();
      });
      this.extras.push(button);
    });

    this.stampLabel(originX + 16, originY + 340, 'TOOL RACK   click to equip');
    this.stampLabel(originX + 16, originY + 412, 'RECIPES   INPUT -> OUTPUT   HEAT');

    RECIPE_IDS.forEach((processId, index) => {
      const col = index < 7 ? 0 : 1;
      const row = index < 7 ? index : index - 7;
      const button = this.makeButton(originX + 16 + col * 216, originY + 430 + row * 20, this.recipeLabel(processId), () => {
        this.runProcess(processId);
      });
      this.extras.push(button);
    });

    this.refresh();
  }

  refresh(): void {
    if (!this.inventory || !this.workshop) return;
    const active = this.inventory.getActiveTool();
    this.bagText?.setText(`BAG\n${this.formatBag()}`);
    this.toolText?.setText(
      active
        ? `TOOL  ${active.name.toUpperCase()}   MOHS ${active.hardness.toFixed(1)}`
        : 'TOOL  NONE   equip a pickaxe before the face'
    );
    const heat = this.workshop.heat();
    const maxHeat = this.workshop.maxHeat();
    const fuel = this.workshop.getFuelId();
    const lamp = heat <= 0 ? 'COLD' : heat < 600 ? 'CAMP' : heat < 1200 ? 'FURNACE' : 'FORGE';
    this.stationText?.setText(
      `STATION  ${this.workshop.getSelectedName().toUpperCase()}   ${heat} / ${maxHeat} C   ${lamp}` +
        (fuel ? `   ${fuel.toUpperCase()} x${this.workshop.getCharges()}` : '   FIREBOX EMPTY')
    );
    this.heatFill?.setSize(Math.max(2, this.heatBarW * (maxHeat > 0 ? heat / Math.max(maxHeat, 1) : 0)), 6);
    this.mohsFill?.setSize(Math.max(2, 140 * ((active?.hardness ?? 0) / 10)), 6);
    this.drawStationButtons();
    this.drawToolButtons();
  }

  private drawStationButtons(): void {
    this.extras = this.extras.filter((entry) => {
      const named = entry as Phaser.GameObjects.Text & { getData?: (key: string) => unknown };
      if (named.getData?.('stationButton')) {
        entry.destroy();
        return false;
      }
      return true;
    });
    stationCatalog
      .filter((station) => station.id !== 'blast_furnace')
      .forEach((station, index) => {
        const locked = this.workshop ? !this.workshop.owns(station.id) : false;
        const selected = this.workshop?.getSelectedId() === station.id;
        const button = this.makeButton(
          this.originX + 16 + (index % 3) * 144,
          this.originY + 246 + Math.floor(index / 3) * 22,
          `${selected ? '> ' : ''}${locked ? 'LOCK ' : ''}${station.name.toUpperCase()}`,
          () => {
            const result = this.crafting.selectStation(station.id);
            this.render({ success: result.success, message: result.message });
            this.refresh();
          }
        );
        button.setData('stationButton', true);
        this.extras.push(button);
      });
  }

  runProcess(processId: string): CraftResult {
    const result = this.crafting.craftProcess(processId);
    this.render(result);
    this.refresh();
    return result;
  }

  render(result: CraftResult): void {
    this.status.setText(`SHOP LOG  ${result.message}`);
    this.status.setColor(result.success ? OK : FAIL);
    this.statusLamp?.setFillStyle(result.success ? 0x8fbf5a : 0xc45c26);
  }

  private formatBag(): string {
    if (!this.inventory) return 'empty';
    const entries = this.inventory.entries().filter((entry) => entry.quantity > 0);
    if (entries.length === 0) return 'empty';
    return entries
      .slice(0, 12)
      .map((entry) => `${this.inventory?.describeItem(entry.id)} ${entry.quantity}`)
      .join('   ');
  }

  private recipeLabel(processId: string): string {
    const process = getProcess(processId);
    if (!process) return processId;
    const inputs = batchFor(process)
      .map((entry) => {
        const id = typeof entry === 'string' ? entry : entry.id;
        const quantity = typeof entry === 'string' ? 1 : (entry.quantity ?? 1);
        return `${quantity} ${id.replace(/_/g, ' ')}`;
      })
      .join(' + ');
    const output = process.outputs[0];
    const heat = process.minHeat > 0 ? `${process.minHeat}C` : 'COLD';
    return `${inputs} -> ${output.quantity} ${output.item.replace(/_/g, ' ')}  ${heat}`;
  }

  private drawChassis(): void {
    const x = this.originX;
    const y = this.originY;
    const w = this.panelW;
    const h = 748;
    this.scene.add.rectangle(x + w / 2, y + h / 2, w, h, CHARCOAL, 0.94).setScrollFactor(0).setDepth(19);
    this.scene.add.rectangle(x + w / 2, y + h / 2, w - 8, h - 8, STEEL, 0.55).setScrollFactor(0).setDepth(19);
    const border = this.scene.add.rectangle(x + w / 2, y + h / 2, w, h).setScrollFactor(0).setDepth(20);
    border.setStrokeStyle(2, RUST, 1);
    border.setFillStyle(0x000000, 0);
    for (const [rx, ry] of [
      [x + 10, y + 10],
      [x + w - 10, y + 10],
      [x + 10, y + h - 10],
      [x + w - 10, y + h - 10]
    ]) {
      this.scene.add.circle(rx, ry, 3, RIVET).setScrollFactor(0).setDepth(21);
    }
  }

  private makeReadout(x: number, y: number, width: number): Phaser.GameObjects.Text {
    return this.scene.add
      .text(x, y, '', {
        color: TEXT,
        fontSize: '11px',
        fontFamily: 'monospace',
        wordWrap: { width }
      })
      .setScrollFactor(0)
      .setDepth(21);
  }

  private stampLabel(x: number, y: number, label: string): void {
    this.scene.add
      .text(x, y, label, { color: MUTED, fontSize: '10px', fontFamily: 'monospace' })
      .setScrollFactor(0)
      .setDepth(21);
  }

  private drawToolButtons(): void {
    this.extras = this.extras.filter((entry) => {
      const named = entry as Phaser.GameObjects.Text & { getData?: (key: string) => unknown };
      if (named.getData?.('toolButton')) {
        entry.destroy();
        return false;
      }
      return true;
    });
    if (!this.inventory) return;
    this.inventory.listTools().forEach((tool, index) => {
      const active = this.inventory?.getActiveTool()?.id === tool.id;
      const button = this.makeButton(
        this.originX + 16 + (index % 2) * 216,
        this.originY + 358 + Math.floor(index / 2) * 18,
        `${active ? '> ' : ''}${tool.name}  M${tool.hardness}`,
        () => {
          this.crafting.equipTool(tool.id);
          const last = this.crafting.lastResult();
          if (last) this.render(last);
          this.refresh();
        }
      );
      button.setData('toolButton', true);
      this.extras.push(button);
    });
  }

  private makeButton(x: number, y: number, label: string, onClick: () => void): Phaser.GameObjects.Text {
    const button = this.scene.add
      .text(x, y, label, {
        color: '#f0c27a',
        backgroundColor: '#241c16',
        fontSize: '10px',
        fontFamily: 'monospace',
        padding: { x: 4, y: 2 }
      })
      .setInteractive({ useHandCursor: true })
      .setScrollFactor(0)
      .setDepth(22);
    button.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      onClick();
    });
    return button;
  }
}
