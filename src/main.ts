import Phaser from 'phaser';
import { GameScene } from './scenes/GameScene';

const config: Phaser.Types.Core.GameConfig = {
  type: Phaser.AUTO,
  width: 800,
  height: 600,
  backgroundColor: '#87b7d9',
  physics: { default: 'arcade', arcade: { gravity: { x: 0, y: 300 }, debug: false } },
  scene: [GameScene],
  parent: 'game'
};

new Phaser.Game(config);
