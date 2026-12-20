import { WORLD_SIZE_X, WORLD_SIZE_Z } from '../core/constants.js';
import { BLOCK_IDS } from '../world/BlockRegistry.js';

const BLOCK_MAP_COLORS = Object.freeze({
  [BLOCK_IDS.AIR]: [15, 23, 32],
  [BLOCK_IDS.GRASS]: [92, 168, 56],
  [BLOCK_IDS.DIRT]: [139, 94, 60],
  [BLOCK_IDS.STONE]: [130, 134, 140],
  [BLOCK_IDS.WOOD]: [110, 74, 42],
  [BLOCK_IDS.GLASS]: [185, 232, 255],
  [BLOCK_IDS.PLANKS]: [198, 154, 96],
  [BLOCK_IDS.COBBLESTONE]: [112, 116, 122],
  [BLOCK_IDS.BRICK]: [169, 75, 57],
  [BLOCK_IDS.SAND]: [228, 212, 158],
  [BLOCK_IDS.LEAVES]: [52, 118, 40],
  [BLOCK_IDS.LAMP]: [255, 224, 110],
  [BLOCK_IDS.SNOW]: [242, 248, 255],
  [BLOCK_IDS.BOOKSHELF]: [166, 122, 74],
  [BLOCK_IDS.GOLD]: [245, 197, 66],
  [BLOCK_IDS.WATER]: [42, 146, 224],
  [BLOCK_IDS.OBSIDIAN]: [45, 30, 62],
  [BLOCK_IDS.PORTAL]: [192, 132, 252],
  [BLOCK_IDS.CRAFTING_TABLE]: [166, 118, 66],
  [BLOCK_IDS.TNT]: [220, 38, 38],
  [BLOCK_IDS.DOOR_CLOSED]: [143, 94, 50],
  [BLOCK_IDS.DOOR_OPEN]: [143, 94, 50],
  [BLOCK_IDS.TORCH]: [251, 191, 36],
});

const DISPLAY_SIZE = 128;

export class Minimap {
  constructor(parentEl, world) {
    this.parentEl = parentEl;
    this.world = world;
    this.visible = true;

    // Cache terrain 64x64 untuk pembaruan O(1) per kolom
    this.cacheCanvas = document.createElement('canvas');
    this.cacheCanvas.width = WORLD_SIZE_X;
    this.cacheCanvas.height = WORLD_SIZE_Z;
    this.cacheCtx = this.cacheCanvas.getContext('2d');
    this.cacheCtx.imageSmoothingEnabled = false;

    this._build();
    this.refreshAll();
  }

  _build() {
    this.wrap = document.createElement('div');
    this.wrap.id = 'minimap-wrap';

    const header = document.createElement('button');
    header.id = 'minimap-header';
    header.type = 'button';
    header.textContent = 'Peta (M)';
    header.title = 'Tampilkan/Sembunyikan Peta (M)';
    header.addEventListener('mousedown', (e) => e.stopPropagation());
    header.addEventListener('pointerdown', (e) => e.stopPropagation());
    header.addEventListener('click', (e) => {
      e.stopPropagation();
      this.toggle();
    });

    this.canvas = document.createElement('canvas');
    this.canvas.id = 'minimap-canvas';
    this.canvas.width = DISPLAY_SIZE;
    this.canvas.height = DISPLAY_SIZE;
    this.canvas.addEventListener('mousedown', (e) => e.stopPropagation());
    this.canvas.addEventListener('pointerdown', (e) => e.stopPropagation());
    this.ctx = this.canvas.getContext('2d');
    this.ctx.imageSmoothingEnabled = false;

    this.wrap.appendChild(header);
    this.wrap.appendChild(this.canvas);
    this.parentEl.appendChild(this.wrap);
  }

  _paintPixel(x, z) {
    const { y, blockId } = this.world.getSurfaceColumnInfo(x, z);
    const rgb = BLOCK_MAP_COLORS[blockId] || BLOCK_MAP_COLORS[BLOCK_IDS.AIR];
    // Beri sedikit kontras ketinggian agar bukit terbaca jelas di peta 2D
    const elevFactor =
      blockId === BLOCK_IDS.WATER || blockId === BLOCK_IDS.LAMP
        ? 1.0
        : 0.78 + Math.max(0, Math.min(12, y)) * 0.025;
    const r = Math.min(255, Math.round(rgb[0] * elevFactor));
    const g = Math.min(255, Math.round(rgb[1] * elevFactor));
    const b = Math.min(255, Math.round(rgb[2] * elevFactor));
    this.cacheCtx.fillStyle = `rgb(${r},${g},${b})`;
    this.cacheCtx.fillRect(x, z, 1, 1);
  }

  refreshAll() {
    for (let z = 0; z < WORLD_SIZE_Z; z++) {
      for (let x = 0; x < WORLD_SIZE_X; x++) {
        this._paintPixel(x, z);
      }
    }
  }

  updateColumn(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || ix >= WORLD_SIZE_X || iz < 0 || iz >= WORLD_SIZE_Z) return;
    this._paintPixel(ix, iz);
  }

  renderPlayer(x, z, yaw, remotePeers = []) {
    if (!this.visible) return;
    const ctx = this.ctx;
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, DISPLAY_SIZE, DISPLAY_SIZE);
    ctx.drawImage(this.cacheCanvas, 0, 0, DISPLAY_SIZE, DISPLAY_SIZE);

    // Titik pemain co-op lain
    if (Array.isArray(remotePeers) && remotePeers.length > 0) {
      for (const peer of remotePeers) {
        const rx = (peer.x / WORLD_SIZE_X) * DISPLAY_SIZE;
        const rz = (peer.z / WORLD_SIZE_Z) * DISPLAY_SIZE;
        ctx.beginPath();
        ctx.arc(rx, rz, 3.8, 0, Math.PI * 2);
        ctx.fillStyle = peer.color || '#38bdf8';
        ctx.fill();
        ctx.lineWidth = 1.4;
        ctx.strokeStyle = '#0f172a';
        ctx.stroke();
      }
    }

    // Posisi pemain pada skala 128x128
    const px = (x / WORLD_SIZE_X) * DISPLAY_SIZE;
    const pz = (z / WORLD_SIZE_Z) * DISPLAY_SIZE;
    // Arah hadap kamera (fwdX = -sin(yaw), fwdZ = -cos(yaw))
    const angle = Math.atan2(-Math.cos(yaw), -Math.sin(yaw));

    ctx.save();
    ctx.translate(px, pz);
    ctx.rotate(angle);
    ctx.beginPath();
    ctx.moveTo(6, 0);
    ctx.lineTo(-4.5, -4);
    ctx.lineTo(-2.5, 0);
    ctx.lineTo(-4.5, 4);
    ctx.closePath();
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    ctx.lineWidth = 1.5;
    ctx.strokeStyle = '#0f172a';
    ctx.stroke();
    ctx.restore();
  }

  isVisible() {
    return this.visible;
  }

  setVisible(visible) {
    this.visible = Boolean(visible);
    this.canvas.classList.toggle('hidden', !this.visible);
    this.wrap.classList.toggle('collapsed', !this.visible);
  }

  toggle() {
    this.setVisible(!this.visible);
    return this.visible;
  }
}
