import {
  BLOCK_IDS,
  DEFAULT_HOTBAR_BLOCKS,
  ALL_CREATIVE_BLOCKS,
  getBlockDef,
} from '../world/BlockRegistry.js';
import { BLUEPRINTS } from '../world/Blueprints.js';
import { CRAFTING_RECIPES, matchCraftingGrid } from '../world/CraftingRecipes.js';
import { createBlockIconDataURL } from '../textures/TextureAtlas.js';

function getSlotKeyLabel(index) {
  return index === 9 ? '0' : String(index + 1);
}

function stopEvents(el) {
  el.addEventListener('mousedown', (e) => e.stopPropagation());
  el.addEventListener('pointerdown', (e) => e.stopPropagation());
}

export class HUD {
  constructor(container, callbacks = {}) {
    this.container = container;
    this.onSelectSlot = callbacks.onSelectSlot;
    this.onRequestPointerLock = callbacks.onRequestPointerLock;
    this.onToggleFly = callbacks.onToggleFly;
    this.onCycleTime = callbacks.onCycleTime;
    this.onCycleWeather = callbacks.onCycleWeather;
    this.onUndo = callbacks.onUndo;
    this.onSave = callbacks.onSave;
    this.onExport = callbacks.onExport;
    this.onImportFile = callbacks.onImportFile;
    this.onReset = callbacks.onReset;
    this.onToggleMute = callbacks.onToggleMute;
    this.onToggleTouch = callbacks.onToggleTouch;
    this.onToggleInventory = callbacks.onToggleInventory;
    this.onPickInventoryBlock = callbacks.onPickInventoryBlock;
    this.onPickBlueprint = callbacks.onPickBlueprint;
    this.onToggleCoop = callbacks.onToggleCoop;
    this.onConnectCoop = callbacks.onConnectCoop;
    this.onDisconnectCoop = callbacks.onDisconnectCoop;
    this.onOpenSecondTab = callbacks.onOpenSecondTab;
    this.onToggleFullscreen = callbacks.onToggleFullscreen;
    this.onToggleMode = callbacks.onToggleMode;
    this.onToggleCrafting = callbacks.onToggleCrafting;
    this.onCraftRecipe = callbacks.onCraftRecipe;

    this.hotbarBlocks = [...DEFAULT_HOTBAR_BLOCKS];
    this.selectedIndex = 0;
    this.slotButtons = [];
    this.slotIcons = [];
    this.slotCounts = [];
    this.gameMode = 'creative';
    this.health = 10;
    this.survivalBag = {};
    this.craftGrid = new Array(9).fill(0);
    this.activeRecipe = null;
    this.resetConfirming = false;
    this.resetTimer = null;
    this.toastTimer = null;
    this.portalFlashTimer = null;
    this.hurtFlashTimer = null;
    this.inventoryOpen = false;
    this.coopOpen = false;
    this.craftingOpen = false;
    this.inventoryTab = 'blocks';

    this._build();
  }

  _build() {
    this.container.innerHTML = '';

    // Overlay biru halus saat mata pemain berada di bawah air
    this.underwaterOverlay = document.createElement('div');
    this.underwaterOverlay.id = 'underwater-overlay';
    this.underwaterOverlay.setAttribute('aria-hidden', 'true');
    this.container.appendChild(this.underwaterOverlay);

    // Overlay kilat ungu singkat saat teleportasi lewat Portal
    this.portalOverlay = document.createElement('div');
    this.portalOverlay.id = 'portal-overlay';
    this.portalOverlay.setAttribute('aria-hidden', 'true');
    this.container.appendChild(this.portalOverlay);

    // Overlay merah singkat saat menerima damage jatuh di mode Survival
    this.hurtOverlay = document.createElement('div');
    this.hurtOverlay.id = 'hurt-overlay';
    this.hurtOverlay.setAttribute('aria-hidden', 'true');
    this.container.appendChild(this.hurtOverlay);

    // Crosshair tipis di tengah layar
    const crosshair = document.createElement('div');
    crosshair.id = 'crosshair';
    crosshair.setAttribute('aria-hidden', 'true');
    this.container.appendChild(crosshair);

    // Bar progres penghancuran tipis tepat di bawah crosshair
    this.breakProgressBar = document.createElement('div');
    this.breakProgressBar.id = 'break-progress';
    this.breakProgressBar.setAttribute('aria-hidden', 'true');
    this.breakProgressFill = document.createElement('div');
    this.breakProgressFill.id = 'break-progress-fill';
    this.breakProgressBar.appendChild(this.breakProgressFill);
    this.container.appendChild(this.breakProgressBar);

    // Toast notifikasi singkat di atas tengah
    this.toast = document.createElement('div');
    this.toast.id = 'hud-toast';
    this.toast.setAttribute('role', 'status');
    this.toast.setAttribute('aria-live', 'polite');
    this.container.appendChild(this.toast);

    // Wadah flex baris atas agar petunjuk kontrol & toolbar kanan tidak pernah bertumpuk
    this.topBar = document.createElement('div');
    this.topBar.id = 'top-bar';

    // Info kontrol ringkas di kiri atas + tombol Pointer Lock
    this.infoBar = document.createElement('div');
    this.infoBar.id = 'controls-hint';
    this.infoBar.innerHTML = `
      <span class="hint-text"><b>WASD</b> Gerak &nbsp;·&nbsp; <b>Spasi</b> Lompat &nbsp;·&nbsp; <b>E</b> Blok &nbsp;·&nbsp; <b>C</b> Craft &nbsp;·&nbsp; <b>F</b> Terbang &nbsp;·&nbsp; <b>M</b> Peta &nbsp;·&nbsp; <b>R</b> Cuaca</span>
    `;

    this.lockBtn = document.createElement('button');
    this.lockBtn.id = 'pointer-lock-btn';
    this.lockBtn.type = 'button';
    this.lockBtn.textContent = 'Lock Mouse';
    stopEvents(this.lockBtn);
    this.lockBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onRequestPointerLock) this.onRequestPointerLock();
    });
    this.infoBar.appendChild(this.lockBtn);
    this.topBar.appendChild(this.infoBar);

    // Kolom kanan atas berisi toolbar utilitas + pill koordinat/FPS
    this.topRightCol = document.createElement('div');
    this.topRightCol.id = 'top-right-col';

    this.topActions = document.createElement('div');
    this.topActions.id = 'top-actions';
    stopEvents(this.topActions);

    this.modeBtn = this._makeActionBtn('mode-btn', '✨ Kreatif', () => {
      if (this.onToggleMode) this.onToggleMode();
    });
    this.modeBtn.title = 'Ganti Mode Kreatif / Survival';

    this.timeBtn = this._makeActionBtn('time-btn', '☀️ Siang', () => {
      if (this.onCycleTime) this.onCycleTime();
    });

    this.weatherBtn = this._makeActionBtn('weather-btn', '🌤️', () => {
      if (this.onCycleWeather) this.onCycleWeather();
    });
    this.weatherBtn.title = 'Ubah Cuaca (R)';

    this.undoBtn = this._makeActionBtn('undo-btn', '↩', () => {
      if (this.onUndo) this.onUndo();
    });
    this.undoBtn.title = 'Undo (Ctrl+Z)';

    this.flyBtn = this._makeActionBtn('fly-btn', 'Terbang', () => {
      if (this.onToggleFly) this.onToggleFly();
    });

    this.saveBtn = this._makeActionBtn('save-btn', 'Simpan', () => {
      if (this.onSave) this.onSave();
    });

    this.exportBtn = this._makeActionBtn('export-btn', '⬇', () => {
      if (this.onExport) this.onExport();
    });
    this.exportBtn.title = 'Ekspor Dunia (.json)';

    this.importInput = document.createElement('input');
    this.importInput.id = 'import-file-input';
    this.importInput.type = 'file';
    this.importInput.accept = '.json,application/json';
    this.importInput.style.display = 'none';
    this.importInput.addEventListener('change', (e) => {
      const file = e.target.files && e.target.files[0];
      if (file && this.onImportFile) this.onImportFile(file);
      this.importInput.value = '';
    });
    this.container.appendChild(this.importInput);

    this.importBtn = this._makeActionBtn('import-btn', '⬆', () => {
      this.importInput.click();
    });
    this.importBtn.title = 'Impor Dunia (.json)';

    this.resetBtn = this._makeActionBtn('reset-btn', 'Reset', () => {
      this._handleResetClick();
    });

    this.muteBtn = this._makeActionBtn('mute-btn', '🔊 Suara', () => {
      if (this.onToggleMute) this.onToggleMute();
    });

    this.touchBtn = this._makeActionBtn('touch-toggle-btn', 'Sentuh', () => {
      if (this.onToggleTouch) this.onToggleTouch();
    });

    this.coopBtn = this._makeActionBtn('coop-btn', '👥 Co-op', () => {
      if (this.onToggleCoop) this.onToggleCoop();
    });
    this.coopBtn.title = 'Co-op Lokal (multi-tab)';

    this.fullscreenBtn = this._makeActionBtn('fullscreen-btn', '⛶', () => {
      if (this.onToggleFullscreen) this.onToggleFullscreen();
    });
    this.fullscreenBtn.title = 'Layar Penuh & Landscape HP';

    this.topActions.appendChild(this.modeBtn);
    this.topActions.appendChild(this.timeBtn);
    this.topActions.appendChild(this.weatherBtn);
    this.topActions.appendChild(this.undoBtn);
    this.topActions.appendChild(this.flyBtn);
    this.topActions.appendChild(this.saveBtn);
    this.topActions.appendChild(this.exportBtn);
    this.topActions.appendChild(this.importBtn);
    this.topActions.appendChild(this.resetBtn);
    this.topActions.appendChild(this.muteBtn);
    this.topActions.appendChild(this.touchBtn);
    this.topActions.appendChild(this.coopBtn);
    this.topActions.appendChild(this.fullscreenBtn);
    this.topRightCol.appendChild(this.topActions);

    this.statusPill = document.createElement('div');
    this.statusPill.id = 'status-pill';
    this.statusPill.textContent = 'XYZ 16, 7, 16 · 60 FPS';
    this.topRightCol.appendChild(this.statusPill);

    this.topBar.appendChild(this.topRightCol);
    this.container.appendChild(this.topBar);

    // Wrapper hotbar di bawah tengah
    const hotbarWrap = document.createElement('div');
    hotbarWrap.id = 'hotbar-wrap';

    this.blueprintBanner = document.createElement('div');
    this.blueprintBanner.id = 'blueprint-banner';
    hotbarWrap.appendChild(this.blueprintBanner);

    this.healthBar = document.createElement('div');
    this.healthBar.id = 'health-bar';
    this.healthBar.setAttribute('aria-label', 'Darah Pemain');
    hotbarWrap.appendChild(this.healthBar);

    this.blockLabel = document.createElement('div');
    this.blockLabel.id = 'selected-block-label';
    hotbarWrap.appendChild(this.blockLabel);

    const hotbarRow = document.createElement('div');
    hotbarRow.id = 'hotbar-row';
    stopEvents(hotbarRow);

    const hotbar = document.createElement('div');
    hotbar.id = 'hotbar';
    hotbar.setAttribute('role', 'toolbar');
    hotbar.setAttribute('aria-label', 'Hotbar Blok');
    stopEvents(hotbar);

    for (let idx = 0; idx < 10; idx++) {
      const keyLabel = getSlotKeyLabel(idx);
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'hotbar-slot';
      btn.dataset.slot = keyLabel;

      const num = document.createElement('span');
      num.className = 'slot-key';
      num.textContent = keyLabel;

      const img = document.createElement('img');
      img.className = 'slot-icon';
      img.draggable = false;

      const countBadge = document.createElement('span');
      countBadge.className = 'slot-count';
      countBadge.textContent = '';

      btn.appendChild(num);
      btn.appendChild(img);
      btn.appendChild(countBadge);

      stopEvents(btn);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.setSelectedIndex(idx);
        if (this.onSelectSlot) this.onSelectSlot(idx);
      });

      this.slotButtons.push(btn);
      this.slotIcons.push(img);
      this.slotCounts.push(countBadge);
      hotbar.appendChild(btn);
    }

    this.inventoryBtn = document.createElement('button');
    this.inventoryBtn.id = 'inventory-btn';
    this.inventoryBtn.type = 'button';
    this.inventoryBtn.title = 'Inventaris Kreatif (E)';
    this.inventoryBtn.textContent = 'Blok';
    stopEvents(this.inventoryBtn);
    this.inventoryBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onToggleInventory) this.onToggleInventory();
    });

    hotbarRow.appendChild(hotbar);
    hotbarRow.appendChild(this.inventoryBtn);
    hotbarWrap.appendChild(hotbarRow);
    this.container.appendChild(hotbarWrap);

    // Modal Inventaris Kreatif (21 blok + 5 cetak biru)
    this._buildInventoryModal();
    // Modal Co-op Lokal
    this._buildCoopModal();
    // Modal Meja Crafting 3x3
    this._buildCraftingModal();

    this.setHotbarBlocks(this.hotbarBlocks);
    this.setSelectedIndex(0);
    this.setBreakProgress(0);
    this.setFlying(false);
    this.setMuted(false);
    this.setTouchEnabled(false);
    this.setCanUndo(false);
    this.setActiveBlueprint(null);
  }

  _buildInventoryModal() {
    this.inventoryModal = document.createElement('div');
    this.inventoryModal.id = 'inventory-modal';
    this.inventoryModal.setAttribute('aria-hidden', 'true');
    stopEvents(this.inventoryModal);
    this.inventoryModal.addEventListener('click', (e) => {
      if (e.target === this.inventoryModal) {
        if (this.onToggleInventory) this.onToggleInventory(false);
        else this.closeInventory();
      }
    });

    const card = document.createElement('div');
    card.id = 'inventory-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'inventory-title');

    const header = document.createElement('div');
    header.id = 'inventory-header';

    this.inventoryTitle = document.createElement('div');
    this.inventoryTitle.id = 'inventory-title';
    this.inventoryTitle.textContent = 'Inventaris Kreatif — Isi Slot 1';

    const closeBtn = document.createElement('button');
    closeBtn.id = 'inventory-close-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.title = 'Tutup (ESC)';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onToggleInventory) this.onToggleInventory(false);
      else this.closeInventory();
    });

    header.appendChild(this.inventoryTitle);
    header.appendChild(closeBtn);
    card.appendChild(header);

    // Tab Blok (15) vs Bangunan (4)
    const tabs = document.createElement('div');
    tabs.id = 'inventory-tabs';

    this.tabBlocksBtn = document.createElement('button');
    this.tabBlocksBtn.id = 'inv-tab-blocks';
    this.tabBlocksBtn.type = 'button';
    this.tabBlocksBtn.className = 'inv-tab active';
    this.tabBlocksBtn.textContent = `Blok (${ALL_CREATIVE_BLOCKS.length})`;
    this.tabBlocksBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setInventoryTab('blocks');
    });

    this.tabBlueprintsBtn = document.createElement('button');
    this.tabBlueprintsBtn.id = 'inv-tab-blueprints';
    this.tabBlueprintsBtn.type = 'button';
    this.tabBlueprintsBtn.className = 'inv-tab';
    this.tabBlueprintsBtn.textContent = `Bangunan (${BLUEPRINTS.length})`;
    this.tabBlueprintsBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.setInventoryTab('blueprints');
    });

    tabs.appendChild(this.tabBlocksBtn);
    tabs.appendChild(this.tabBlueprintsBtn);
    card.appendChild(tabs);

    const grid = document.createElement('div');
    grid.id = 'inventory-grid';
    this.inventoryGrid = grid;

    ALL_CREATIVE_BLOCKS.forEach((blockId) => {
      const def = getBlockDef(blockId);
      const item = document.createElement('button');
      item.type = 'button';
      item.className = 'inv-item';
      item.dataset.blockId = String(blockId);
      item.dataset.block = def.key;

      if (def.emissive) {
        const badge = document.createElement('span');
        badge.className = 'inv-badge';
        badge.textContent = '✨';
        badge.title = 'Menyala di malam hari';
        item.appendChild(badge);
      }

      const icon = document.createElement('img');
      icon.className = 'inv-icon';
      icon.src = createBlockIconDataURL(blockId);
      icon.alt = def.name;
      icon.draggable = false;

      const label = document.createElement('span');
      label.className = 'inv-name';
      label.textContent = def.name;

      item.appendChild(icon);
      item.appendChild(label);

      item.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onPickInventoryBlock) this.onPickInventoryBlock(blockId);
      });

      grid.appendChild(item);
    });

    card.appendChild(grid);

    // Grid cetak biru bangunan instan
    const bpGrid = document.createElement('div');
    bpGrid.id = 'blueprint-grid';
    this.blueprintGrid = bpGrid;

    BLUEPRINTS.forEach((bp) => {
      const cardBtn = document.createElement('button');
      cardBtn.type = 'button';
      cardBtn.className = 'bp-card';
      cardBtn.dataset.blueprint = bp.id;

      const iconEl = document.createElement('div');
      iconEl.className = 'bp-icon';
      iconEl.textContent = bp.icon;

      const infoEl = document.createElement('div');
      infoEl.className = 'bp-info';

      const nameEl = document.createElement('div');
      nameEl.className = 'bp-name';
      nameEl.textContent = `${bp.name} (${bp.size[0]}×${bp.size[1]}×${bp.size[2]})`;

      const descEl = document.createElement('div');
      descEl.className = 'bp-desc';
      descEl.textContent = bp.desc;

      infoEl.appendChild(nameEl);
      infoEl.appendChild(descEl);
      cardBtn.appendChild(iconEl);
      cardBtn.appendChild(infoEl);

      cardBtn.addEventListener('click', (e) => {
        e.stopPropagation();
        if (this.onPickBlueprint) this.onPickBlueprint(bp.id);
      });

      bpGrid.appendChild(cardBtn);
    });

    card.appendChild(bpGrid);
    this.inventoryModal.appendChild(card);
    this.container.appendChild(this.inventoryModal);
    this.setInventoryTab('blocks');
  }

  _buildCoopModal() {
    this.coopModal = document.createElement('div');
    this.coopModal.id = 'coop-modal';
    this.coopModal.setAttribute('aria-hidden', 'true');
    stopEvents(this.coopModal);
    this.coopModal.addEventListener('click', (e) => {
      if (e.target === this.coopModal) {
        if (this.onToggleCoop) this.onToggleCoop(false);
        else this.closeCoop();
      }
    });

    const card = document.createElement('div');
    card.id = 'coop-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.id = 'coop-header';
    const title = document.createElement('div');
    title.id = 'coop-title';
    title.textContent = 'Co-op Lokal (Multi-Tab)';
    const closeBtn = document.createElement('button');
    closeBtn.id = 'coop-close-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onToggleCoop) this.onToggleCoop(false);
      else this.closeCoop();
    });
    header.appendChild(title);
    header.appendChild(closeBtn);
    card.appendChild(header);

    const status = document.createElement('div');
    status.id = 'coop-status';
    status.textContent = 'Offline';
    this.coopStatusEl = status;
    card.appendChild(status);

    const form = document.createElement('div');
    form.className = 'coop-form';

    const nameLabel = document.createElement('label');
    nameLabel.textContent = 'Nama Pemain';
    this.coopNameInput = document.createElement('input');
    this.coopNameInput.id = 'coop-name-input';
    this.coopNameInput.type = 'text';
    this.coopNameInput.maxLength = 16;
    this.coopNameInput.value = 'Pemain 1';
    nameLabel.appendChild(this.coopNameInput);

    const roomLabel = document.createElement('label');
    roomLabel.textContent = 'Kode Ruang';
    this.coopRoomInput = document.createElement('input');
    this.coopRoomInput.id = 'coop-room-input';
    this.coopRoomInput.type = 'text';
    this.coopRoomInput.maxLength = 16;
    this.coopRoomInput.value = 'PULAU-1';
    roomLabel.appendChild(this.coopRoomInput);

    form.appendChild(nameLabel);
    form.appendChild(roomLabel);
    card.appendChild(form);

    const btnRow = document.createElement('div');
    btnRow.className = 'coop-actions';

    this.coopConnectBtn = document.createElement('button');
    this.coopConnectBtn.id = 'coop-connect-btn';
    this.coopConnectBtn.type = 'button';
    this.coopConnectBtn.className = 'hud-btn active';
    this.coopConnectBtn.textContent = 'Aktifkan Co-op';
    this.coopConnectBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.coopConnectBtn.dataset.connected === 'true') {
        if (this.onDisconnectCoop) this.onDisconnectCoop();
      } else if (this.onConnectCoop) {
        this.onConnectCoop(this.coopRoomInput.value, this.coopNameInput.value);
      }
    });

    this.coopTabBtn = document.createElement('button');
    this.coopTabBtn.id = 'coop-open-tab-btn';
    this.coopTabBtn.type = 'button';
    this.coopTabBtn.className = 'hud-btn';
    this.coopTabBtn.textContent = 'Buka Tab Pemain 2';
    this.coopTabBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onOpenSecondTab) this.onOpenSecondTab();
    });

    btnRow.appendChild(this.coopConnectBtn);
    btnRow.appendChild(this.coopTabBtn);
    card.appendChild(btnRow);

    this.coopModal.appendChild(card);
    this.container.appendChild(this.coopModal);
  }

  _buildCraftingModal() {
    this.craftingModal = document.createElement('div');
    this.craftingModal.id = 'crafting-modal';
    this.craftingModal.setAttribute('aria-hidden', 'true');
    stopEvents(this.craftingModal);
    this.craftingModal.addEventListener('click', (e) => {
      if (e.target === this.craftingModal) {
        if (this.onToggleCrafting) this.onToggleCrafting(false);
        else this.closeCrafting();
      }
    });

    const card = document.createElement('div');
    card.id = 'crafting-card';
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');

    const header = document.createElement('div');
    header.id = 'crafting-header';
    const titleWrap = document.createElement('div');
    titleWrap.className = 'craft-title-wrap';
    const title = document.createElement('div');
    title.id = 'crafting-title';
    title.textContent = 'Meja Crafting (3×3)';
    this.craftModeBadge = document.createElement('span');
    this.craftModeBadge.id = 'craft-mode-badge';
    this.craftModeBadge.textContent = 'Kreatif: Bebas';
    titleWrap.appendChild(title);
    titleWrap.appendChild(this.craftModeBadge);

    const closeBtn = document.createElement('button');
    closeBtn.id = 'crafting-close-btn';
    closeBtn.type = 'button';
    closeBtn.textContent = '✕';
    closeBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.onToggleCrafting) this.onToggleCrafting(false);
      else this.closeCrafting();
    });
    header.appendChild(titleWrap);
    header.appendChild(closeBtn);
    card.appendChild(header);

    const body = document.createElement('div');
    body.id = 'craft-body';

    // Area Grid 3x3 + Hasil
    const station = document.createElement('div');
    station.id = 'craft-station';

    const gridRow = document.createElement('div');
    gridRow.id = 'craft-row';

    this.craftGridEl = document.createElement('div');
    this.craftGridEl.id = 'craft-grid';
    this.craftCellEls = [];
    for (let i = 0; i < 9; i++) {
      const cell = document.createElement('button');
      cell.type = 'button';
      cell.className = 'craft-cell';
      cell.title = 'Klik untuk ganti bahan (Shift+klik hapus)';
      cell.addEventListener('click', (e) => {
        e.stopPropagation();
        if (e.shiftKey) {
          this.craftGrid[i] = 0;
        } else {
          const cur = this.craftGrid[i];
          const cycle = [0, ...ALL_CREATIVE_BLOCKS];
          const nextIdx = (cycle.indexOf(cur) + 1) % cycle.length;
          this.craftGrid[i] = cycle[nextIdx];
        }
        this._refreshCraftingUI();
      });
      this.craftCellEls.push(cell);
      this.craftGridEl.appendChild(cell);
    }

    const arrow = document.createElement('div');
    arrow.className = 'craft-arrow';
    arrow.textContent = '→';

    this.craftResultEl = document.createElement('div');
    this.craftResultEl.id = 'craft-result';
    this.craftResultEl.innerHTML = '<span class="craft-empty">?</span>';

    gridRow.appendChild(this.craftGridEl);
    gridRow.appendChild(arrow);
    gridRow.appendChild(this.craftResultEl);

    const btnRow = document.createElement('div');
    btnRow.className = 'craft-actions';

    this.craftConfirmBtn = document.createElement('button');
    this.craftConfirmBtn.id = 'craft-confirm-btn';
    this.craftConfirmBtn.type = 'button';
    this.craftConfirmBtn.className = 'hud-btn active';
    this.craftConfirmBtn.textContent = 'Buat!';
    this.craftConfirmBtn.disabled = true;
    this.craftConfirmBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      if (this.activeRecipe && this.onCraftRecipe) {
        this.onCraftRecipe(this.activeRecipe);
      }
    });

    const clearBtn = document.createElement('button');
    clearBtn.id = 'craft-clear-btn';
    clearBtn.type = 'button';
    clearBtn.className = 'hud-btn';
    clearBtn.textContent = 'Bersihkan';
    clearBtn.addEventListener('click', (e) => {
      e.stopPropagation();
      this.craftGrid.fill(0);
      this._refreshCraftingUI();
    });

    btnRow.appendChild(this.craftConfirmBtn);
    btnRow.appendChild(clearBtn);

    station.appendChild(gridRow);
    station.appendChild(btnRow);

    // Buku Resep (12 resep)
    const recipesWrap = document.createElement('div');
    recipesWrap.id = 'craft-recipes-wrap';
    const recLabel = document.createElement('div');
    recLabel.className = 'craft-subhead';
    recLabel.textContent = `Buku Resep (${CRAFTING_RECIPES.length}) — klik untuk isi grid`;
    recipesWrap.appendChild(recLabel);

    const recGrid = document.createElement('div');
    recGrid.id = 'craft-recipes';
    CRAFTING_RECIPES.forEach((rec) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'recipe-card';
      btn.dataset.recipe = rec.id;

      const img = document.createElement('img');
      img.src = createBlockIconDataURL(rec.resultId);
      img.alt = rec.name;
      img.className = 'recipe-icon';
      img.draggable = false;

      const txt = document.createElement('div');
      txt.className = 'recipe-txt';
      txt.innerHTML = `<div class="recipe-name">${rec.name} ×${rec.resultCount}</div>`;

      btn.appendChild(img);
      btn.appendChild(txt);
      btn.addEventListener('click', (e) => {
        e.stopPropagation();
        this.craftGrid = [...rec.pattern];
        this._refreshCraftingUI();
      });
      recGrid.appendChild(btn);
    });
    recipesWrap.appendChild(recGrid);

    body.appendChild(station);
    body.appendChild(recipesWrap);
    card.appendChild(body);
    this.craftingModal.appendChild(card);
    this.container.appendChild(this.craftingModal);
    this._refreshCraftingUI();
  }

  _canAffordRecipe(rec) {
    if (this.gameMode !== 'survival') return true;
    for (const [idStr, need] of Object.entries(rec.ingredients)) {
      const have = this.survivalBag[idStr] || 0;
      if (have < need) return false;
    }
    return true;
  }

  _refreshCraftingUI() {
    if (!this.craftCellEls) return;
    for (let i = 0; i < 9; i++) {
      const id = this.craftGrid[i];
      const cell = this.craftCellEls[i];
      if (id) {
        const def = getBlockDef(id);
        cell.innerHTML = `<img class="craft-cell-icon" src="${createBlockIconDataURL(id)}" alt="${def.name}" draggable="false" />`;
      } else {
        cell.innerHTML = '';
      }
    }

    const matched = matchCraftingGrid(this.craftGrid);
    this.activeRecipe = matched;

    if (matched) {
      const canAfford = this._canAffordRecipe(matched);
      this.craftResultEl.innerHTML = `<img class="craft-res-icon" src="${createBlockIconDataURL(matched.resultId)}" alt="${matched.name}" draggable="false" /><span class="craft-res-qty">${matched.name} ×${matched.resultCount}</span>`;
      this.craftConfirmBtn.disabled = !canAfford;
      this.craftConfirmBtn.classList.toggle('disabled', !canAfford);
      this.craftConfirmBtn.textContent = canAfford ? 'Buat!' : 'Bahan Kurang';
    } else {
      this.craftResultEl.innerHTML = '<span class="craft-empty">?</span>';
      this.craftConfirmBtn.disabled = true;
      this.craftConfirmBtn.classList.add('disabled');
      this.craftConfirmBtn.textContent = 'Buat!';
    }
  }

  _makeActionBtn(id, label, onClick) {
    const btn = document.createElement('button');
    btn.id = id;
    btn.type = 'button';
    btn.className = 'hud-btn';
    btn.textContent = label;
    stopEvents(btn);
    btn.addEventListener('click', (e) => {
      e.stopPropagation();
      onClick();
    });
    return btn;
  }

  _handleResetClick() {
    if (!this.resetConfirming) {
      this.resetConfirming = true;
      this.resetBtn.textContent = 'Yakin Reset?';
      this.resetBtn.classList.add('confirming');
      clearTimeout(this.resetTimer);
      this.resetTimer = setTimeout(() => {
        this._clearResetConfirm();
      }, 3500);
      return;
    }
    this._clearResetConfirm();
    if (this.onReset) this.onReset();
  }

  _clearResetConfirm() {
    this.resetConfirming = false;
    clearTimeout(this.resetTimer);
    this.resetTimer = null;
    this.resetBtn.textContent = 'Reset';
    this.resetBtn.classList.remove('confirming');
  }

  setHotbarBlocks(blocks) {
    if (!Array.isArray(blocks) || blocks.length !== 10) return;
    this.hotbarBlocks = [...blocks];

    this.hotbarBlocks.forEach((blockId, idx) => {
      const def = getBlockDef(blockId);
      const keyLabel = getSlotKeyLabel(idx);
      const btn = this.slotButtons[idx];
      const img = this.slotIcons[idx];
      btn.dataset.block = def.key;
      btn.title = `${keyLabel} - ${def.name}`;
      img.src = createBlockIconDataURL(blockId);
      img.alt = def.name;
    });

    this.setSelectedIndex(this.selectedIndex);
  }

  setSelectedIndex(index) {
    const count = this.hotbarBlocks.length;
    this.selectedIndex = ((index % count) + count) % count;
    const activeBlock = getBlockDef(this.hotbarBlocks[this.selectedIndex]);
    const keyLabel = getSlotKeyLabel(this.selectedIndex);

    this.slotButtons.forEach((btn, i) => {
      btn.classList.toggle('active', i === this.selectedIndex);
      btn.setAttribute('aria-pressed', String(i === this.selectedIndex));
    });

    this.blockLabel.textContent = `${keyLabel} • ${activeBlock.name}`;
    if (this.inventoryTitle) {
      this.inventoryTitle.textContent = `Inventaris Kreatif — Isi Slot ${keyLabel}`;
    }
  }

  setBreakProgress(progress) {
    const clamped = Math.max(0, Math.min(1, progress || 0));
    if (clamped <= 0) {
      this.breakProgressBar.classList.remove('active');
      this.breakProgressFill.style.width = '0%';
      return;
    }
    this.breakProgressBar.classList.add('active');
    this.breakProgressFill.style.width = `${Math.round(clamped * 100)}%`;
  }

  setTimePhase(phase) {
    if (!phase) return;
    this.timeBtn.textContent = `${phase.icon} ${phase.label}`;
    this.timeBtn.title = `Ubah Waktu (Sekarang: ${phase.label})`;
  }

  setWeatherInfo(info) {
    if (!info) return;
    this.weatherBtn.textContent = info.icon;
    this.weatherBtn.title = `Cuaca: ${info.label} (R)`;
  }

  setCanUndo(canUndo) {
    const active = Boolean(canUndo);
    this.undoBtn.disabled = !active;
    this.undoBtn.classList.toggle('disabled', !active);
  }

  setActiveBlueprint(bp) {
    if (!bp) {
      this.blueprintBanner.classList.remove('active');
      this.blueprintBanner.textContent = '';
      return;
    }
    this.blueprintBanner.textContent = `${bp.icon} Cetak Biru: ${bp.name} — Klik Kanan pasang · ESC batal`;
    this.blueprintBanner.classList.add('active');
  }

  setInventoryTab(tab) {
    this.inventoryTab = tab === 'blueprints' ? 'blueprints' : 'blocks';
    const isBp = this.inventoryTab === 'blueprints';
    this.tabBlocksBtn.classList.toggle('active', !isBp);
    this.tabBlueprintsBtn.classList.toggle('active', isBp);
    this.inventoryGrid.classList.toggle('hidden', isBp);
    this.blueprintGrid.classList.toggle('visible', isBp);
    const keyLabel = getSlotKeyLabel(this.selectedIndex);
    this.inventoryTitle.textContent = isBp
      ? 'Cetak Biru Bangunan Instan'
      : `Inventaris Kreatif — Isi Slot ${keyLabel}`;
  }

  setStatusText(text) {
    this.statusPill.textContent = text;
  }

  setFlying(flying) {
    const active = Boolean(flying);
    this.flyBtn.classList.toggle('active', active);
    this.flyBtn.setAttribute('aria-pressed', String(active));
    this.flyBtn.textContent = active ? 'Terbang: ON' : 'Terbang';
  }

  setMuted(muted) {
    const isMuted = Boolean(muted);
    this.muteBtn.classList.toggle('muted', isMuted);
    this.muteBtn.setAttribute('aria-pressed', String(isMuted));
    this.muteBtn.textContent = isMuted ? '🔇 Bisu' : '🔊 Suara';
  }

  setTouchEnabled(enabled) {
    const active = Boolean(enabled);
    this.touchBtn.classList.toggle('active', active);
    this.touchBtn.setAttribute('aria-pressed', String(active));
    this.infoBar.classList.toggle('touch-mode', active);
  }

  isInventoryOpen() {
    return this.inventoryOpen;
  }

  openInventory() {
    this.inventoryOpen = true;
    const keyLabel = getSlotKeyLabel(this.selectedIndex);
    this.inventoryTitle.textContent = `Inventaris Kreatif — Isi Slot ${keyLabel}`;
    this.inventoryModal.classList.add('open');
    this.inventoryModal.setAttribute('aria-hidden', 'false');
    this.inventoryBtn.classList.add('active');
  }

  closeInventory() {
    this.inventoryOpen = false;
    this.inventoryModal.classList.remove('open');
    this.inventoryModal.setAttribute('aria-hidden', 'true');
    this.inventoryBtn.classList.remove('active');
  }

  toggleInventory(force) {
    const next = typeof force === 'boolean' ? force : !this.inventoryOpen;
    if (next) this.openInventory();
    else this.closeInventory();
    return this.inventoryOpen;
  }

  setUnderwater(isUnderwater) {
    this.underwaterOverlay.classList.toggle('active', Boolean(isUnderwater));
  }

  flashPortal() {
    this.portalOverlay.classList.add('active');
    clearTimeout(this.portalFlashTimer);
    this.portalFlashTimer = setTimeout(() => {
      this.portalOverlay.classList.remove('active');
    }, 380);
  }

  flashHurt() {
    this.hurtOverlay.classList.add('active');
    clearTimeout(this.hurtFlashTimer);
    this.hurtFlashTimer = setTimeout(() => {
      this.hurtOverlay.classList.remove('active');
    }, 260);
  }

  setGameMode(mode, bag = {}) {
    this.gameMode = mode === 'survival' ? 'survival' : 'creative';
    this.survivalBag = bag || {};
    const isSurv = this.gameMode === 'survival';
    this.modeBtn.textContent = isSurv ? '⚔️ Survival' : '✨ Kreatif';
    this.modeBtn.classList.toggle('survival', isSurv);
    this.healthBar.classList.toggle('visible', isSurv);
    if (this.craftModeBadge) {
      this.craftModeBadge.textContent = isSurv ? 'Survival: Pakai Bahan' : 'Kreatif: Bebas';
    }
    this.updateSlotCounts(this.survivalBag);
    this._refreshCraftingUI();
  }

  setHealth(hp) {
    this.health = Math.max(0, Math.min(10, hp));
    let html = '';
    for (let i = 0; i < 5; i++) {
      const rem = this.health - i * 2;
      if (rem >= 2) html += '<span class="heart full">❤️</span>';
      else if (rem === 1) html += '<span class="heart half">💔</span>';
      else html += '<span class="heart empty">🖤</span>';
    }
    this.healthBar.innerHTML = html;
  }

  updateSlotCounts(bag = {}) {
    this.survivalBag = bag || {};
    const isSurv = this.gameMode === 'survival';
    this.slotCounts.forEach((badge, idx) => {
      if (!isSurv) {
        badge.classList.remove('visible');
        badge.textContent = '';
        return;
      }
      const id = this.hotbarBlocks[idx];
      const count = this.survivalBag[id] || 0;
      badge.textContent = String(count);
      badge.classList.add('visible');
      badge.classList.toggle('zero', count === 0);
    });
  }

  isCraftingOpen() {
    return this.craftingOpen;
  }

  openCrafting() {
    this.closeInventory();
    this.closeCoop();
    this.craftingOpen = true;
    this.craftingModal.classList.add('open');
    this.craftingModal.setAttribute('aria-hidden', 'false');
    this._refreshCraftingUI();
  }

  closeCrafting() {
    this.craftingOpen = false;
    this.craftingModal.classList.remove('open');
    this.craftingModal.setAttribute('aria-hidden', 'true');
  }

  toggleCrafting(force) {
    const next = typeof force === 'boolean' ? force : !this.craftingOpen;
    if (next) this.openCrafting();
    else this.closeCrafting();
    return this.craftingOpen;
  }

  setCoopStatus({ connected, roomCode, playerCount }) {
    const isConn = Boolean(connected);
    this.coopBtn.classList.toggle('active', isConn);
    this.coopBtn.textContent = isConn ? `👥 ${playerCount}` : '👥 Co-op';
    if (this.coopStatusEl) {
      this.coopStatusEl.textContent = isConn
        ? `Terhubung • ${playerCount} Pemain (Ruang: ${roomCode})`
        : 'Offline';
      this.coopStatusEl.classList.toggle('connected', isConn);
    }
    if (this.coopConnectBtn) {
      this.coopConnectBtn.dataset.connected = String(isConn);
      this.coopConnectBtn.textContent = isConn ? 'Putuskan' : 'Aktifkan Co-op';
      this.coopConnectBtn.classList.toggle('confirming', isConn);
      this.coopConnectBtn.classList.toggle('active', !isConn);
    }
  }

  isCoopOpen() {
    return this.coopOpen;
  }

  openCoop() {
    this.closeInventory();
    this.coopOpen = true;
    this.coopModal.classList.add('open');
    this.coopModal.setAttribute('aria-hidden', 'false');
  }

  closeCoop() {
    this.coopOpen = false;
    this.coopModal.classList.remove('open');
    this.coopModal.setAttribute('aria-hidden', 'true');
  }

  toggleCoop(force) {
    const next = typeof force === 'boolean' ? force : !this.coopOpen;
    if (next) this.openCoop();
    else this.closeCoop();
    return this.coopOpen;
  }

  getTopRightColumn() {
    return this.topRightCol;
  }

  showToast(message, durationMs = 2000) {
    if (!message) return;
    this.toast.textContent = message;
    this.toast.classList.add('visible');
    clearTimeout(this.toastTimer);
    this.toastTimer = setTimeout(() => {
      this.toast.classList.remove('visible');
    }, durationMs);
  }

  setPointerLocked(locked) {
    this.lockBtn.textContent = locked
      ? 'Pointer Lock Aktif (ESC keluar)'
      : 'Lock Mouse';
    this.lockBtn.classList.toggle('locked', locked);
  }
}
