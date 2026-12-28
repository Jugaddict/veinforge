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
      .text(10, 40, 'Craft: waiting', { color: '#d8cbb0', wordWrap: { width: 330 } })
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
      const button = this.scene.add
        .text(10, startY + index * 22, action.label, { color: '#e0b15a', backgroundColor: '#2a241c' })
        .setInteractive({ useHandCursor: true })
        .setScrollFactor(0)
        .setDepth(20);
      button.on('pointerdown', (_pointer: Phaser.Input.Pointer, _x: number, _y: number, event: Phaser.Types.Input.EventData) => {
        event.stopPropagation();
        this.attempt(action.request);
      });
    });
  }

  render(result: CraftResult): void {
    this.status.setText(`Craft: ${result.message}`);
    this.status.setColor(result.success ? '#8fbf6a' : '#d07050');
  }
}
