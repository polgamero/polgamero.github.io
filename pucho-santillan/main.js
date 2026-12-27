import { initUI } from './state.js';
import { DespachoScene } from './despacho.js';

const config = {
  type: Phaser.AUTO,
  parent: 'phaser-container',
  width: 1152,
  height: 662,
  pixelArt: true,
  scene: [DespachoScene]
};

const game = new Phaser.Game(config);

initUI(() => game.scene.getScene('DespachoScene'));
