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
      .text(10, 40, 'Craft: waiting', { color: '#fff', wordWrap: { width: 330 } })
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
        .text(10, startY + index * 22, action.label, { color: '#ffdf7e', backgroundColor: '#222' })
        .setInteractive({ useHandCursor: true })
        .setScrollFactor(0)
        .setDepth(20);
      button.on('pointerdown', () => this.attempt(action.request));
    });
  }

  render(result: CraftResult): void {
    this.status.setText(`Craft: ${result.message}`);
    this.status.setColor(result.success ? '#0f0' : '#f00');
  }
}
