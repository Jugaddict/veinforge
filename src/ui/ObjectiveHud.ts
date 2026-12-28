import Phaser from 'phaser';
import type { FirstSession, FirstSessionSnapshot } from '../systems/FirstSession';

export class ObjectiveHud {
  private plate: Phaser.GameObjects.Rectangle;
  private title: Phaser.GameObjects.Text;
  private lines: Phaser.GameObjects.Text;
  private hint: Phaser.GameObjects.Text;
  private last = '';

  constructor(scene: Phaser.Scene) {
    this.plate = scene.add
      .rectangle(610, 286, 360, 128, 0x161310, 0.92)
      .setStrokeStyle(1, 0x8a4b2a, 0.95)
      .setScrollFactor(0)
      .setDepth(28);
    this.title = scene.add
      .text(438, 230, 'CLAIM HOOK', {
        color: '#e0b15a',
        fontSize: '11px',
        fontFamily: 'monospace'
      })
      .setScrollFactor(0)
      .setDepth(29);
    this.lines = scene.add
      .text(438, 246, '', {
        color: '#d8cbb0',
        fontSize: '11px',
        fontFamily: 'monospace',
        lineSpacing: 2
      })
      .setScrollFactor(0)
      .setDepth(29);
    this.hint = scene.add
      .text(438, 318, '', {
        color: '#c4b496',
        fontSize: '10px',
        fontFamily: 'monospace',
        wordWrap: { width: 340 }
      })
      .setScrollFactor(0)
      .setDepth(29);
  }

  render(session: FirstSession): void {
    this.renderSnapshot(session.snapshot());
  }

  renderSnapshot(snapshot: FirstSessionSnapshot): void {
    const body = snapshot.steps
      .map((step) => {
        const mark = step.done ? '[x]' : step.active ? '[>]' : '[ ]';
        return `${mark} ${step.index} ${step.title}`;
      })
      .join('\n');
    const text = `${body}\n${snapshot.hint}`;
    if (text === this.last) return;
    this.last = text;
    this.lines.setText(body);
    this.hint.setText(snapshot.hint);
    this.title.setText(snapshot.complete ? 'CLAIM HOOK  COMPLETE' : 'CLAIM HOOK');
  }

  destroy(): void {
    this.plate.destroy();
    this.title.destroy();
    this.lines.destroy();
    this.hint.destroy();
  }
}
