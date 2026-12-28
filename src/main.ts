import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';

const config: Phaser.Types.Core.GameConfig = {
  // Prefer WebGL; AUTO keeps a Canvas fallback if WebGL is unavailable.
  type: Phaser.WEBGL,
  width: 800,
  height: 600,
  backgroundColor: '#6d7c82',
  render: {
    antialias: false,
    pixelArt: true,
    roundPixels: true,
    powerPreference: 'high-performance',
  },
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 0 }, debug: false } },
  scene: [GameScene],
  parent: 'game'
};

new Phaser.Game(config);
