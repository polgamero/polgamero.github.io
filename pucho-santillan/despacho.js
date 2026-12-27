import { gameState, resetVerb, updateActionBar, renderInventory } from './state.js';
import { DEFAULT_DESPACHO_CONFIG } from './sceneConfig.js';
import { findGridPath } from './pathfinding.js';

const STORAGE_KEY = 'pucho_despacho_dev_cfg_v1';

export class DespachoScene extends Phaser.Scene {
  constructor() {
    super('DespachoScene');
  }

  preload() {
    this.load.image('despacho', 'assets/despacho_limpio.png');
    this.load.spritesheet('pucho', 'assets/pucho_master.png', {
      frameWidth: 160,
      frameHeight: 180
    });
  }

  create() {
    this.add.image(0, 0, 'despacho').setOrigin(0, 0);

    // Cargar configuración guardada en localStorage o usar la por defecto
    this.cfg = this.loadSceneConfig();
    this.walkGrid = this.buildWalkGrid();

    const keyDataURI = this.createKeyTexture();
    this.registerAnimations();

    // Instanciar a Pucho Santillán
    this.pucho = this.add.sprite(this.cfg.puchoStart.x, this.cfg.puchoStart.y, 'pucho', 0);
    this.pucho.setOrigin(0.5, 1);
    this.pucho.play('idle');
    this.pucho.setDepth(20);
    this.updatePuchoScale();

    this.waypoints = [];
    this.pendingAction = null;
    this.isBusy = false;

    // Globo de diálogo siempre dentro de pantalla
    this.dialogText = this.add.text(576, 120, '', {
      fontFamily: '"Courier New", monospace',
      fontSize: '21px',
      fontStyle: 'bold',
      color: '#ffffff',
      backgroundColor: 'rgba(0, 0, 0, 0.72)',
      padding: { x: 10, y: 6 },
      stroke: '#000000',
      strokeThickness: 4,
      align: 'center',
      wordWrap: { width: 520 }
    }).setOrigin(0.5, 1).setDepth(200).setVisible(false);

    // Crear objetos y zonas interactivas desde this.cfg.hotspots
    this.hotspotObjects = {};
    this.setupHotspots(keyDataURI);

    // Inicializar herramientas de Desarrollador (F2)
    this.initDevTools();

    // Click en el canvas
    this.input.on('pointerdown', (pointer, currentlyOver) => {
      if (this.devMode) {
        this.handleDevPointerDown(pointer);
        return;
      }
      if (this.isBusy || currentlyOver.length > 0) return;

      this.pendingAction = null;
      this.navigateTo(pointer.x, pointer.y);
    });

    this.input.on('pointermove', (pointer) => {
      const coordsEl = document.getElementById('cursor-coords');
      if (coordsEl) coordsEl.textContent = `${Math.round(pointer.x)}, ${Math.round(pointer.y)}`;

      if (this.devMode) {
        this.handleDevPointerMove(pointer);
      }
    });

    this.input.on('pointerup', () => {
      this.draggingTarget = null;
    });
  }

  loadSceneConfig() {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('No se pudo leer config guardada:', e);
    }
    return JSON.parse(JSON.stringify(DEFAULT_DESPACHO_CONFIG));
  }

  buildWalkGrid() {
    if (this.cfg.savedGrid) {
      return this.cfg.savedGrid.map(row => [...row]);
    }
    const { gridCols, gridRows, cellSize, initialWalkRects } = this.cfg;
    const grid = Array.from({ length: gridRows }, () => Array(gridCols).fill(0));

    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const cx = c * cellSize + cellSize / 2;
        const cy = r * cellSize + cellSize / 2;
        const insideAny = initialWalkRects.some(
          rect => cx >= rect.x && cx <= rect.x + rect.w && cy >= rect.y && cy <= rect.y + rect.h
        );
        if (insideAny) grid[r][c] = 1;
      }
    }
    return grid;
  }

  registerAnimations() {
    this.anims.create({
      key: 'idle',
      frames: this.anims.generateFrameNumbers('pucho', { start: 0, end: 3 }),
      frameRate: 3,
      repeat: -1
    });
    this.anims.create({
      key: 'walk',
      frames: this.anims.generateFrameNumbers('pucho', { start: 6, end: 11 }),
      frameRate: 8,
      repeat: -1
    });
    this.anims.create({
      key: 'walk_down',
      frames: this.anims.generateFrameNumbers('pucho', { start: 12, end: 15 }),
      frameRate: 7,
      repeat: -1
    });
    this.anims.create({
      key: 'walk_up',
      frames: this.anims.generateFrameNumbers('pucho', { start: 18, end: 21 }),
      frameRate: 7,
      repeat: -1
    });
    this.anims.create({
      key: 'talk',
      frames: this.anims.generateFrameNumbers('pucho', { start: 24, end: 26 }),
      frameRate: 6,
      repeat: -1
    });
    this.anims.create({
      key: 'reach_mid',
      frames: this.anims.generateFrameNumbers('pucho', { start: 30, end: 33 }),
      frameRate: 7,
      repeat: 0
    });
    this.anims.create({
      key: 'crouch_pickup',
      frames: this.anims.generateFrameNumbers('pucho', { start: 36, end: 39 }),
      frameRate: 7,
      repeat: 0
    });
    this.anims.create({
      key: 'light_smoke',
      frames: this.anims.generateFrameNumbers('pucho', { start: 42, end: 45 }),
      frameRate: 5,
      repeat: 0
    });
  }

  navigateTo(destX, destY) {
    const cs = this.cfg.cellSize;
    const startCol = Math.floor(this.pucho.x / cs);
    const startRow = Math.floor(this.pucho.y / cs);
    const endCol = Math.floor(destX / cs);
    const endRow = Math.floor(destY / cs);

    const cellPath = findGridPath(this.walkGrid, startCol, startRow, endCol, endRow);
    if (cellPath.length === 0) return;

    // Convertir celdas a coordenadas de píxeles (saltando la celda inicial)
    const points = cellPath.slice(1).map((cell, idx, arr) => {
      if (idx === arr.length - 1 && this.walkGrid[endRow]?.[endCol] === 1) {
        return { x: destX, y: destY };
      }
      return {
        x: cell.c * cs + cs / 2,
        y: cell.r * cs + cs / 2
      };
    });

    if (points.length === 0) {
      if (this.pendingAction) {
        const act = this.pendingAction;
        this.pendingAction = null;
        act();
      }
      return;
    }

    this.waypoints = points;
  }

  playInteraction(animKey, faceRight, onComplete) {
    this.isBusy = true;
    this.pucho.setFlipX(!faceRight);
    this.pucho.play(animKey);
    this.pucho.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => {
      this.isBusy = false;
      this.pucho.play('idle', true);
      if (onComplete) onComplete();
    });
  }

  setupHotspots(keyDataURI) {
    this.cfg.hotspots.forEach(hs => {
      let gameObj;
      if (hs.id === 'llave_bronce') {
        if (gameState.flags.llaveAgarrada) return;
        gameObj = this.add.image(hs.x, hs.y, 'llave_icon').setScale(hs.scale || 2.0).setDepth(8);
      } else {
        gameObj = this.add.zone(hs.x, hs.y, hs.w, hs.h);
      }

      this.hotspotObjects[hs.id] = gameObj;
      gameObj.setInteractive({ useHandCursor: true });

      gameObj.on('pointerover', () => {
        if (this.devMode) return;
        gameState.hoveredTarget = hs.label;
        updateActionBar();
      });

      gameObj.on('pointerout', () => {
        if (this.devMode) return;
        gameState.hoveredTarget = '';
        updateActionBar();
      });

      gameObj.on('pointerdown', () => {
        if (this.devMode || this.isBusy) return;
        this.pendingAction = () => this.executeHotspotAction(hs, keyDataURI);
        this.navigateTo(hs.walkX, hs.walkY);
      });
    });
  }

  executeHotspotAction(hs, keyDataURI) {
    if (hs.id === 'llave_bronce') {
      if (gameState.currentVerb === 'Mirar') {
        this.pucho.setFlipX(!hs.faceRight);
        this.say('Es la llave vieja del cajón. Tiene olor a tabaco y humedad.');
      } else if (gameState.currentVerb === 'Recoger') {
        this.playInteraction('reach_mid', hs.faceRight, () => {
          this.hotspotObjects['llave_bronce']?.destroy();
          gameState.flags.llaveAgarrada = true;
          gameState.inventory.push({
            id: 'llave_bronce',
            name: 'Llave de bronce',
            icon: keyDataURI,
            description: 'Una llave pesada de bronce. Dice "Santillán" grabado.'
          });
          resetVerb();
          updateActionBar();
          renderInventory(() => this);
          this.say('Adentro del bolsillo. Nunca viene mal una llave.');
        });
      } else {
        this.say('Mejor la agarro primero.');
      }
    } else if (hs.id === 'puerta') {
      if (gameState.currentVerb === 'Mirar') {
        this.say('"Santillán - Investigaciones". Todavía se lee, aunque le falta barniz.');
      } else if (gameState.currentVerb === 'Abrir' || gameState.currentVerb === 'Usar') {
        this.playInteraction('reach_mid', hs.faceRight, () => {
          if (gameState.selectedItem && gameState.selectedItem.id === 'llave_bronce') {
            gameState.flags.puertaAbierta = true;
            resetVerb();
            updateActionBar();
            this.say('¡Clic! Abrió perfecto. Ya puedo salir a Avenida de Mayo.');
          } else if (gameState.flags.puertaAbierta) {
            this.say('Ya está destrabada. Listo para patear la calle.');
          } else {
            this.say('Está cerrada con llave desde adentro. Clásico martes.');
          }
        });
      } else {
        this.say('No tiene sentido hacer eso con la puerta.');
      }
    } else if (hs.id === 'cenicero') {
      if (gameState.currentVerb === 'Usar' || gameState.currentVerb === 'Recoger') {
        this.playInteraction('light_smoke', hs.faceRight, () => {
          this.say('Una pitada más para aclarar las ideas...');
        });
      } else {
        this.pucho.setFlipX(!hs.faceRight);
        this.say('Lleno de colillas de Particulares sin filtro.');
      }
    } else if (hs.id === 'ventana') {
      this.pucho.setFlipX(!hs.faceRight);
      this.say('Avenida de Mayo al anochecer... Allá al fondo se ve la cúpula del Barolo.');
    }
  }

  say(text) {
    this.dialogText.setText(text);
    this.dialogText.setVisible(true);

    const halfW = this.dialogText.width / 2;
    const safeX = Phaser.Math.Clamp(this.pucho.x, halfW + 24, 1152 - halfW - 24);
    const spriteTopY = this.pucho.y - (this.pucho.displayHeight + 14);
    const safeY = Math.max(this.dialogText.height + 18, spriteTopY);

    this.dialogText.setPosition(safeX, safeY);

    if (!this.isBusy && this.waypoints.length === 0) {
      this.pucho.play('talk', true);
    }

    if (this.talkTimer) this.talkTimer.remove();
    this.talkTimer = this.time.delayedCall(3000, () => {
      this.dialogText.setVisible(false);
      if (this.waypoints.length === 0 && !this.isBusy) {
        this.pucho.play('idle', true);
      }
    });
  }

  updatePuchoScale() {
    const t = Phaser.Math.Clamp((this.pucho.y - 460) / (640 - 460), 0, 1);
    const scale = Phaser.Math.Linear(this.cfg.scaleMin, this.cfg.scaleMax, t);
    this.pucho.setScale(scale);
  }

  update(time, delta) {
    if (this.waypoints.length === 0) return;

    const target = this.waypoints[0];
    const speed = 220 * (delta / 1000);
    const dist = Phaser.Math.Distance.Between(this.pucho.x, this.pucho.y, target.x, target.y);

    if (dist <= speed) {
      this.pucho.setPosition(target.x, target.y);
      this.updatePuchoScale();
      this.waypoints.shift();

      if (this.waypoints.length === 0) {
        this.pucho.play('idle', true);
        if (this.pendingAction) {
          const action = this.pendingAction;
          this.pendingAction = null;
          action();
        }
      }
    } else {
      const dx = target.x - this.pucho.x;
      const dy = target.y - this.pucho.y;

      if (Math.abs(dy) > Math.abs(dx) * 1.45) {
        this.pucho.setFlipX(false);
        this.pucho.play(dy > 0 ? 'walk_down' : 'walk_up', true);
      } else {
        this.pucho.setFlipX(dx < 0);
        this.pucho.play('walk', true);
      }

      const angle = Math.atan2(dy, dx);
      this.pucho.x += Math.cos(angle) * speed;
      this.pucho.y += Math.sin(angle) * speed;
      this.updatePuchoScale();
    }
  }

  // =========================================================
  // MODO EDITOR VISUAL EN VIVO (F2 / Botón DEV)
  // =========================================================
  initDevTools() {
    this.devMode = false;
    this.devTool = 'select';
    this.selectedHotspotId = this.cfg.hotspots[0]?.id || null;
    this.devGraphics = this.add.graphics().setDepth(150);

    const panel = document.getElementById('dev-panel');
    const toggleBtn = document.getElementById('dev-toggle-btn');
    const closeBtn = document.getElementById('dev-close-btn');

    const toggleDev = () => {
      this.devMode = !this.devMode;
      panel.classList.toggle('hidden', !this.devMode);
      this.drawDevOverlay();
    };

    toggleBtn.addEventListener('click', toggleDev);
    closeBtn.addEventListener('click', toggleDev);
    window.addEventListener('keydown', (e) => {
      if (e.key === 'F2') toggleDev();
    });

    // Herramientas
    document.querySelectorAll('.dev-tool').forEach(btn => {
      btn.addEventListener('click', () => {
        document.querySelectorAll('.dev-tool').forEach(b => b.classList.remove('active'));
        btn.classList.add('active');
        this.devTool = btn.dataset.tool;
      });
    });

    const brushSlider = document.getElementById('brush-size');
    brushSlider.addEventListener('input', () => {
      document.getElementById('brush-val').textContent = brushSlider.value;
    });

    // Sliders de escala de Pucho
    const sMin = document.getElementById('scale-min');
    const sMax = document.getElementById('scale-max');
    sMin.value = this.cfg.scaleMin;
    sMax.value = this.cfg.scaleMax;
    document.getElementById('scale-min-val').textContent = this.cfg.scaleMin.toFixed(2);
    document.getElementById('scale-max-val').textContent = this.cfg.scaleMax.toFixed(2);

    sMin.addEventListener('input', () => {
      this.cfg.scaleMin = parseFloat(sMin.value);
      document.getElementById('scale-min-val').textContent = this.cfg.scaleMin.toFixed(2);
      this.updatePuchoScale();
    });
    sMax.addEventListener('input', () => {
      this.cfg.scaleMax = parseFloat(sMax.value);
      document.getElementById('scale-max-val').textContent = this.cfg.scaleMax.toFixed(2);
      this.updatePuchoScale();
    });

    // Selector e inputs de Hotspots
    const select = document.getElementById('hotspot-select');
    this.cfg.hotspots.forEach(hs => {
      const opt = document.createElement('option');
      opt.value = hs.id;
      opt.textContent = `${hs.label} (${hs.id})`;
      select.appendChild(opt);
    });

    select.addEventListener('change', () => {
      this.selectedHotspotId = select.value;
      this.syncHotspotInputs();
      this.drawDevOverlay();
    });

    ['hs-x', 'hs-y', 'hs-w', 'hs-h', 'hs-wx', 'hs-wy'].forEach(inputId => {
      document.getElementById(inputId).addEventListener('input', () => {
        this.applyHotspotInputs();
      });
    });

    this.syncHotspotInputs();

    // Guardar, Copiar JSON y Resetear
    document.getElementById('dev-save-local').addEventListener('click', () => {
      this.cfg.savedGrid = this.walkGrid;
      this.cfg.puchoStart = { x: Math.round(this.pucho.x), y: Math.round(this.pucho.y) };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.cfg));
      this.say('¡Configuración guardada en este navegador!');
    });

    document.getElementById('dev-copy-json').addEventListener('click', () => {
      this.cfg.savedGrid = this.walkGrid;
      const out = document.getElementById('dev-json-out');
      out.value = JSON.stringify(this.cfg, null, 2);
      out.select();
      navigator.clipboard?.writeText(out.value);
      this.say('JSON copiado al portapapeles.');
    });

    document.getElementById('dev-reset-default').addEventListener('click', () => {
      localStorage.removeItem(STORAGE_KEY);
      location.reload();
    });
  }

  syncHotspotInputs() {
    const hs = this.cfg.hotspots.find(h => h.id === this.selectedHotspotId);
    if (!hs) return;
    document.getElementById('hs-x').value = Math.round(hs.x);
    document.getElementById('hs-y').value = Math.round(hs.y);
    document.getElementById('hs-w').value = hs.type === 'item' ? (hs.scale || 2) : Math.round(hs.w);
    document.getElementById('hs-h').value = Math.round(hs.h);
    document.getElementById('hs-wx').value = Math.round(hs.walkX);
    document.getElementById('hs-wy').value = Math.round(hs.walkY);
  }

  applyHotspotInputs() {
    const hs = this.cfg.hotspots.find(h => h.id === this.selectedHotspotId);
    if (!hs) return;
    hs.x = parseFloat(document.getElementById('hs-x').value) || 0;
    hs.y = parseFloat(document.getElementById('hs-y').value) || 0;
    const wVal = parseFloat(document.getElementById('hs-w').value) || 1;
    if (hs.type === 'item') {
      hs.scale = wVal;
      hs.w = 16 * wVal;
      hs.h = 10 * wVal;
    } else {
      hs.w = wVal;
      hs.h = parseFloat(document.getElementById('hs-h').value) || 20;
    }
    hs.walkX = parseFloat(document.getElementById('hs-wx').value) || 0;
    hs.walkY = parseFloat(document.getElementById('hs-wy').value) || 0;

    const obj = this.hotspotObjects[hs.id];
    if (obj) {
      obj.setPosition(hs.x, hs.y);
      if (hs.type === 'item') obj.setScale(hs.scale);
      else obj.setSize(hs.w, hs.h);
    }
    this.drawDevOverlay();
  }

  handleDevPointerDown(pointer) {
    if (this.devTool === 'draw_walk' || this.devTool === 'erase_walk') {
      this.paintWalkCell(pointer.x, pointer.y, this.devTool === 'draw_walk' ? 1 : 0);
      return;
    }

    // Modo mover/seleccionar
    // 1. Chequear si agarró a Pucho
    if (Math.abs(pointer.x - this.pucho.x) < 45 && Math.abs(pointer.y - (this.pucho.y - 80)) < 90) {
      this.draggingTarget = { type: 'pucho' };
      return;
    }

    // 2. Chequear si agarró el punto WalkX/WalkY del hotspot seleccionado
    const selHs = this.cfg.hotspots.find(h => h.id === this.selectedHotspotId);
    if (selHs && Phaser.Math.Distance.Between(pointer.x, pointer.y, selHs.walkX, selHs.walkY) < 16) {
      this.draggingTarget = { type: 'walkpoint', hs: selHs };
      return;
    }

    // 3. Chequear si agarró algún hotspot
    for (const hs of this.cfg.hotspots) {
      if (Math.abs(pointer.x - hs.x) <= hs.w / 2 + 10 && Math.abs(pointer.y - hs.y) <= hs.h / 2 + 10) {
        this.selectedHotspotId = hs.id;
        document.getElementById('hotspot-select').value = hs.id;
        this.syncHotspotInputs();
        this.draggingTarget = { type: 'hotspot', hs };
        this.drawDevOverlay();
        return;
      }
    }
  }

  handleDevPointerMove(pointer) {
    if (!pointer.isDown) return;

    if (this.devTool === 'draw_walk' || this.devTool === 'erase_walk') {
      this.paintWalkCell(pointer.x, pointer.y, this.devTool === 'draw_walk' ? 1 : 0);
      return;
    }

    if (!this.draggingTarget) return;

    if (this.draggingTarget.type === 'pucho') {
      this.pucho.setPosition(Math.round(pointer.x), Math.round(pointer.y));
      this.updatePuchoScale();
    } else if (this.draggingTarget.type === 'hotspot') {
      const hs = this.draggingTarget.hs;
      hs.x = Math.round(pointer.x);
      hs.y = Math.round(pointer.y);
      const obj = this.hotspotObjects[hs.id];
      if (obj) obj.setPosition(hs.x, hs.y);
      this.syncHotspotInputs();
    } else if (this.draggingTarget.type === 'walkpoint') {
      const hs = this.draggingTarget.hs;
      hs.walkX = Math.round(pointer.x);
      hs.walkY = Math.round(pointer.y);
      this.syncHotspotInputs();
    }

    this.drawDevOverlay();
  }

  paintWalkCell(px, py, val) {
    const cs = this.cfg.cellSize;
    const centerC = Math.floor(px / cs);
    const centerR = Math.floor(py / cs);
    const radius = parseInt(document.getElementById('brush-size').value, 10) - 1;

    for (let r = centerR - radius; r <= centerR + radius; r++) {
      for (let c = centerC - radius; c <= centerC + radius; c++) {
        if (r >= 0 && r < this.cfg.gridRows && c >= 0 && c < this.cfg.gridCols) {
          this.walkGrid[r][c] = val;
        }
      }
    }
    this.drawDevOverlay();
  }

  drawDevOverlay() {
    this.devGraphics.clear();
    if (!this.devMode) return;

    const cs = this.cfg.cellSize;
    // Dibujar celdas caminables en verde translúcido
    for (let r = 0; r < this.cfg.gridRows; r++) {
      for (let c = 0; c < this.cfg.gridCols; c++) {
        if (this.walkGrid[r][c] === 1) {
          this.devGraphics.fillStyle(0x00ff66, 0.25);
          this.devGraphics.fillRect(c * cs, r * cs, cs - 1, cs - 1);
        }
      }
    }

    // Dibujar cajas de hotspots
    this.cfg.hotspots.forEach(hs => {
      const isSelected = hs.id === this.selectedHotspotId;
      this.devGraphics.lineStyle(isSelected ? 3 : 1.5, isSelected ? 0x55ffff : 0xffaa00, 1);
      this.devGraphics.strokeRect(hs.x - hs.w / 2, hs.y - hs.h / 2, hs.w, hs.h);

      if (isSelected) {
        // Punto amarillo = donde se paran los pies de Pucho al interactuar
        this.devGraphics.lineStyle(1.5, 0xffff00, 0.8);
        this.devGraphics.lineBetween(hs.x, hs.y, hs.walkX, hs.walkY);
        this.devGraphics.fillStyle(0xffff00, 1);
        this.devGraphics.fillCircle(hs.walkX, hs.walkY, 7);
      }
    });
  }

  createKeyTexture() {
    const canvas = document.createElement('canvas');
    canvas.width = 16;
    canvas.height = 10;
    const ctx = canvas.getContext('2d');

    ctx.fillStyle = '#000000';
    ctx.fillRect(1, 2, 6, 6);
    ctx.fillRect(6, 4, 9, 3);
    ctx.fillRect(11, 6, 4, 3);

    ctx.fillStyle = '#e6a82e';
    ctx.fillRect(2, 3, 4, 4);
    ctx.fillRect(6, 5, 8, 1);
    ctx.fillRect(11, 6, 1, 2);
    ctx.fillRect(13, 6, 1, 2);
    ctx.clearRect(3, 4, 2, 2);

    this.textures.addCanvas('llave_icon', canvas);
    return canvas.toDataURL();
  }
}
