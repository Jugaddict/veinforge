import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';

const config: Phaser.Types.Core.GameConfig = {
  // AUTO prefers WebGL and falls back to Canvas when WebGL is unavailable.
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  backgroundColor: '#87b7d9',
  render: {
    antialias: false,
    pixelArt: true,
    roundPixels: true,
    powerPreference: 'high-performance',
  },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 300 }, debug: false } },
  scene: [GameScene],
  parent: 'game'
};

new Phaser.Game(config);
