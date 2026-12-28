import Phaser from 'phaser';
import {
  HOTBAR_SIZE,
  INVENTORY_COLS,
  INVENTORY_ROWS,
  type Inventory
} from '../systems/Inventory';

const SLOT = 42;
const GAP = 6;
const RUST = 0x8a4b2a;
const STEEL = 0x2b2e31;
const HIGHLIGHT = 0xd0893a;

interface DragOrigin {
  slot: number;
  x: number;
  y: number;
}

export class InventoryPanel {
  private container: Phaser.GameObjects.Container;
  private backdrop?: Phaser.GameObjects.Rectangle;
  private hotbarPlate?: Phaser.GameObjects.Rectangle;
  private slotZones: Phaser.GameObjects.Zone[] = [];
  private slotFrames: Phaser.GameObjects.Rectangle[] = [];
  private slotHolders: Phaser.GameObjects.Container[] = [];
  private icons: Array<Phaser.GameObjects.Container | undefined> = [];
  private gridVisible = false;
  private origin?: DragOrigin;
  private status?: Phaser.GameObjects.Text;

  constructor(
    private scene: Phaser.Scene,
    private inventory: Inventory,
    private onChange?: () => void
  ) {
    this.container = scene.add.container(0, 0).setScrollFactor(0).setDepth(50);
    this.hotbarPlate = scene.add
      .rectangle(206, scene.scale.height - 52, 412, 88, 0x161310, 0.98)
      .setStrokeStyle(2, 0x8a4b2a, 1)
      .setScrollFactor(0)
      .setDepth(48);
    this.backdrop = scene.add
      .rectangle(206, scene.scale.height - 142, 412, 268, 0x161310, 0.96)
      .setStrokeStyle(2, 0x8a4b2a, 1)
      .setScrollFactor(0)
      .setDepth(49)
      .setVisible(false);
    this.status = scene.add
      .text(16, scene.scale.height - 78, 'HOTBAR  1-8 select  ·  drag stacks  ·  Tab/I pack', {
        color: '#a89880',
        fontSize: '10px',
        fontFamily: 'monospace'
      })
      .setScrollFactor(0)
      .setDepth(61);
    this.buildSlots();
    this.refresh();
  }

  getContainer() {
    return this.container;
  }

  isOpen() {
    return this.gridVisible;
  }

  toggleGrid() {
    this.gridVisible = !this.gridVisible;
    this.backdrop?.setVisible(this.gridVisible);
    this.refresh();
  }

  selectHotbar(index: number): boolean {
    const ok = this.inventory.selectHotbar(index);
    if (ok) {
      this.paintSelection();
      this.placeStatus();
      this.status?.setText(this.gridVisible ? 'PACK  drag stacks  ·  Tab/I close' : 'HOTBAR  1-8 select  ·  drag stacks  ·  Tab/I pack');
      this.onChange?.();
    }
    return ok;
  }

  containsScreenPoint(x: number, y: number): boolean {
    const hits = this.scene.input.hitTestPointer({ x, y } as Phaser.Input.Pointer);
    return hits.some((obj) => this.container.list.includes(obj) || obj === this.status);
  }

  refresh(): void {
    const slots = this.inventory.getSlots();
    for (let i = 0; i < slots.length; i++) {
      const visible = this.gridVisible || i < HOTBAR_SIZE;
      const { x, y } = this.slotCenter(i);
      this.slotHolders[i]?.setPosition(x, y);
      this.slotZones[i]?.setVisible(visible);
      this.slotFrames[i]?.setVisible(visible);
      this.slotHolders[i]?.setVisible(visible);
      this.icons[i]?.destroy();
      this.icons[i] = undefined;
      const selected = i === this.inventory.getSelectedHotbarIndex() && i < HOTBAR_SIZE;
      this.slotFrames[i]?.setStrokeStyle(selected ? 3 : 2, selected ? HIGHLIGHT : RUST, 1);
      this.slotFrames[i]?.setFillStyle(selected ? 0x3a2a1c : STEEL, 0.92);
      const slot = slots[i];
      if (!slot || !visible) continue;
      this.icons[i] = this.makeIcon(i, slot.id, slot.quantity);
    }
    this.paintSelection();
    this.placeStatus();
    this.status?.setText(this.gridVisible ? 'PACK  drag stacks  ·  Tab/I close' : 'HOTBAR  1-8 select  ·  drag stacks  ·  Tab/I pack');
  }

  private paintSelection(): void {
    for (let i = 0; i < this.slotFrames.length; i++) {
      const selected = i === this.inventory.getSelectedHotbarIndex() && i < HOTBAR_SIZE;
      this.slotFrames[i]?.setStrokeStyle(selected ? 3 : 2, selected ? HIGHLIGHT : RUST, 1);
      this.slotFrames[i]?.setFillStyle(selected ? 0x3a2a1c : STEEL, 0.92);
    }
  }

  destroy(): void {
    this.container.destroy(true);
    this.backdrop?.destroy();
    this.hotbarPlate?.destroy();
    this.status?.destroy();
  }

  private buildSlots(): void {
    const total = INVENTORY_COLS * INVENTORY_ROWS;
    for (let i = 0; i < total; i++) {
      const { x, y } = this.slotCenter(i);
      const frame = this.scene.add
        .rectangle(0, 0, SLOT, SLOT, STEEL, 0.92)
        .setStrokeStyle(2, RUST, 1)
        .setScrollFactor(0);
      const zone = this.scene.add.zone(0, 0, SLOT, SLOT).setScrollFactor(0);
      zone.setInteractive({ dropZone: true, useHandCursor: true });
      zone.setData('slot', i);
      zone.on('pointerdown', (pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation();
        pointer.event?.stopPropagation?.();
        if (i < HOTBAR_SIZE) this.selectHotbar(i);
      });
      const holder = this.scene.add.container(x, y, [frame, zone]).setScrollFactor(0);
      this.container.add(holder);
      this.slotHolders.push(holder);
      this.slotFrames.push(frame);
      this.slotZones.push(zone);
    }

    this.scene.input.on('dragstart', (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject) => {
      const slot = gameObject.getData('slot') as number | undefined;
      if (slot === undefined) return;
      this.container.bringToTop(gameObject);
      this.origin = { slot, x: (gameObject as Phaser.GameObjects.Container).x, y: (gameObject as Phaser.GameObjects.Container).y };
    });

    this.scene.input.on('drag', (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject, dragX: number, dragY: number) => {
      if (gameObject.getData('slot') === undefined) return;
      (gameObject as Phaser.GameObjects.Container).setPosition(dragX, dragY);
    });

    this.scene.input.on('dragenter', (_pointer: Phaser.Input.Pointer, _gameObject: Phaser.GameObjects.GameObject, dropZone: Phaser.GameObjects.Zone) => {
      const index = dropZone.getData('slot') as number | undefined;
      if (index === undefined) return;
      this.slotFrames[index]?.setStrokeStyle(3, HIGHLIGHT, 1);
      this.slotFrames[index]?.setFillStyle(0x3a2a1c, 0.96);
    });

    this.scene.input.on('dragleave', (_pointer: Phaser.Input.Pointer, _gameObject: Phaser.GameObjects.GameObject, dropZone: Phaser.GameObjects.Zone) => {
      const index = dropZone.getData('slot') as number | undefined;
      if (index === undefined) return;
      this.slotFrames[index]?.setStrokeStyle(2, RUST, 1);
      this.slotFrames[index]?.setFillStyle(STEEL, 0.92);
    });

    this.scene.input.on(
      'drop',
      (
        _pointer: Phaser.Input.Pointer,
        gameObject: Phaser.GameObjects.GameObject,
        dropZone: Phaser.GameObjects.Zone
      ) => {
        const from = gameObject.getData('slot') as number | undefined;
        const to = dropZone.getData('slot') as number | undefined;
        if (from === undefined || to === undefined) return;
        const result = this.inventory.moveSlot(from, to);
        if (result.ok) this.onChange?.();
        this.refresh();
        this.status?.setText(result.message);
        this.status?.setColor(result.ok ? '#c6d48a' : '#e08a4a');
      }
    );

    this.scene.input.on(
      'dragend',
      (_pointer: Phaser.Input.Pointer, gameObject: Phaser.GameObjects.GameObject, dropped: boolean) => {
        if (gameObject.getData('slot') === undefined) return;
        for (const frame of this.slotFrames) {
          frame.setStrokeStyle(2, RUST, 1);
          frame.setFillStyle(STEEL, 0.92);
        }
        if (!dropped && this.origin) {
          this.scene.tweens.add({
            targets: gameObject,
            x: this.origin.x,
            y: this.origin.y,
            duration: 140,
            ease: 'Quad.easeOut'
          });
        }
        this.origin = undefined;
      }
    );
  }

  private makeIcon(slot: number, id: string, quantity: number): Phaser.GameObjects.Container {
    const { x, y } = this.slotCenter(slot);
    const swatch = this.scene.add.rectangle(0, 0, 28, 28, this.colorFor(id)).setStrokeStyle(1, 0x1b1612);
    const label = this.scene.add
      .text(0, -2, id.slice(0, 2).toUpperCase(), {
        color: '#f4efe4',
        fontSize: '9px',
        fontFamily: 'monospace'
      })
      .setOrigin(0.5);
    const badge = this.scene.add
      .text(12, 12, String(quantity), {
        color: '#f4efe4',
        fontSize: '9px',
        fontFamily: 'monospace',
        backgroundColor: '#1b1612'
      })
      .setOrigin(1, 1);
    const icon = this.scene.add.container(x, y, [swatch, label, badge]).setScrollFactor(0).setDepth(42);
    icon.setSize(32, 32);
    icon.setData('slot', slot);
    icon.setData('item', id);
    icon.setInteractive({ useHandCursor: true, draggable: true });
    this.scene.input.setDraggable(icon, true);
    icon.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      if (slot < HOTBAR_SIZE) this.selectHotbar(slot);
    });
    this.container.add(icon);
    return icon;
  }

  private placeStatus(): void {
    const y = this.gridVisible
      ? this.scene.scale.height - 36 - (INVENTORY_ROWS - 1) * (SLOT + GAP) - 48
      : this.scene.scale.height - 78;
    this.status?.setPosition(16, y);
    this.status?.setColor('#a89880');
  }

  private slotCenter(index: number): { x: number; y: number } {
    if (!this.gridVisible && index < HOTBAR_SIZE) {
      const startX = 16 + SLOT / 2;
      return { x: startX + index * (SLOT + GAP), y: this.scene.scale.height - 36 };
    }
    const col = index % INVENTORY_COLS;
    const row = Math.floor(index / INVENTORY_COLS);
    const startX = 16 + SLOT / 2;
    const startY = this.scene.scale.height - 36 - (INVENTORY_ROWS - 1) * (SLOT + GAP);
    return { x: startX + col * (SLOT + GAP), y: startY + row * (SLOT + GAP) };
  }

  private colorFor(id: string): number {
    if (id.includes('copper')) return 0xb87333;
    if (id.includes('tin')) return 0xc0c6ce;
    if (id.includes('iron') || id.includes('steel')) return 0x8b9198;
    if (id.includes('wood') || id.includes('charcoal')) return 0x8b5a2b;
    if (id.includes('clay')) return 0x8a5a3b;
    if (id.includes('stone')) return 0x6d7278;
    if (id.includes('bronze')) return 0xc48a3a;
    if (id.includes('furnace') || id.includes('forge')) return 0x6a4030;
    return 0x6d6256;
  }
}
