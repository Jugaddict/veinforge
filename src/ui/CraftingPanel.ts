import Phaser from 'phaser';
import type { CraftingHook } from './useCrafting';
import type { CraftRequest, CraftResult } from '../systems/Crafting';

export interface CraftAction {
  label: string;
  request: CraftRequest;
}

export class CraftingPanel {
  private status: Phaser.GameObjects.Text;

  constructor(
    private scene: Phaser.Scene,
    private crafting: CraftingHook
  ) {
    this.status = this.scene.add
      .text(10, 258, 'Craft: waiting', { color: '#d8cbb0', fontSize: '11px', wordWrap: { width: 330 } })
      .setScrollFactor(0)
      .setDepth(21);
  }

  setHook(crafting: CraftingHook): void {
    this.crafting = crafting;
  }

  attempt(request: CraftRequest): CraftResult {
    const result = this.crafting.attempt(request);
    this.render(result);
    return result;
  }

  addActions(actions: CraftAction[], startY = 128): void {
    actions.forEach((action, index) => {
      this.addButton(action.label, 10, startY + index * 22, () => this.attempt(action.request));
    });
  }

  addProcessActions(
    actions: Array<{ label: string; run: () => CraftResult | { success: boolean; message: string } }>,
    startY = 118
  ): void {
    actions.forEach((action, index) => {
      this.addButton(action.label, 10, startY + index * 18, () => {
        const result = action.run();
        this.render({ success: result.success, message: result.message });
      });
    });
  }

  private addButton(label: string, x: number, y: number, onPress: () => void): void {
    const button = this.scene.add
      .text(x, y, label, { color: '#e0b15a', backgroundColor: '#2a241c', fontSize: '11px' })
      .setInteractive({ useHandCursor: true })
      .setScrollFactor(0)
      .setDepth(20);
    button.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
      event.stopPropagation();
      onPress();
    });
  }

  render(result: CraftResult): void {
    this.status.setText(`Craft: ${result.message}`);
    this.status.setColor(result.success ? '#8fbf6a' : '#d07050');
  }
}
