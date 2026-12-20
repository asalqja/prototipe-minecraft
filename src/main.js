import './style.css';
import * as THREE from 'three';
import { MAX_REACH } from './core/constants.js';
import {
  BLOCK_IDS,
  DEFAULT_HOTBAR_BLOCKS,
  getBlockDef,
  getDropId,
  isLiquid,
} from './world/BlockRegistry.js';
import { World } from './world/World.js';
import { SkyManager } from './world/SkyManager.js';
import { WeatherManager } from './world/WeatherManager.js';
import { HistoryManager } from './world/HistoryManager.js';
import { PortalManager } from './world/PortalManager.js';
import { TNTManager } from './world/TNTManager.js';
import {
  getBlueprintById,
  stampBlueprint,
  createBlueprintPreview,
  updateBlueprintPreview,
} from './world/Blueprints.js';
import { MobManager } from './entities/MobManager.js';
import { LocalCoopManager } from './net/LocalCoopManager.js';
import {
  serializeWorldState,
  parseWorldState,
  saveWorldState,
  loadWorldState,
  clearSavedWorld,
  downloadWorldJSON,
} from './world/WorldStorage.js';
import { SoundManager } from './audio/SoundManager.js';
import {
  raycastVoxel,
  createBlockHighlight,
  updateHighlight,
} from './player/Raycaster.js';
import { BlockBreaker } from './player/BlockBreaker.js';
import { HeldBlockView } from './player/HeldBlockView.js';
import { PlayerController } from './player/PlayerController.js';
import { TouchControls } from './player/TouchControls.js';
import { HUD } from './ui/HUD.js';
import { Minimap } from './ui/Minimap.js';

const STARTER_SURVIVAL_BAG = {
  [BLOCK_IDS.DIRT]: 16,
  [BLOCK_IDS.WOOD]: 12,
  [BLOCK_IDS.STONE]: 8,
  [BLOCK_IDS.SAND]: 8,
  [BLOCK_IDS.GLASS]: 4,
  [BLOCK_IDS.PLANKS]: 8,
  [BLOCK_IDS.CRAFTING_TABLE]: 1,
  [BLOCK_IDS.BRICK]: 5,
  [BLOCK_IDS.TORCH]: 4,
};

const canvas = document.getElementById('game-canvas');
const hudContainer = document.getElementById('hud');

// Renderer WebGL
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
renderer.setSize(window.innerWidth, window.innerHeight);

// Scene, langit dinamis, dan kabut lembut untuk dunia 64x64x24
const scene = new THREE.Scene();
scene.background = new THREE.Color(0x87ceeb);
scene.fog = new THREE.Fog(0x87ceeb, 38, 92);

// Kamera FPS (ditambahkan ke scene agar blok 3D yang dipegang di tangan ikut dirender)
const camera = new THREE.PerspectiveCamera(
  72,
  window.innerWidth / window.innerHeight,
  0.08,
  180
);
scene.add(camera);

const heldBlock = new HeldBlockView(camera);

// Pencahayaan utama (dikelola SkyManager)
const hemiLight = new THREE.HemisphereLight(0xdff4ff, 0x6b7c59, 0.78);
scene.add(hemiLight);

const sunLight = new THREE.DirectionalLight(0xfff7e6, 0.90);
sunLight.position.set(48, 60, 42);
scene.add(sunLight);

const sky = new SkyManager(scene, hemiLight, sunLight);
const weather = new WeatherManager(scene);

// Audio prosedural Web Audio API
const sound = new SoundManager();
const unlockAudio = () => sound.unlock();
window.addEventListener('pointerdown', unlockAudio, { once: false, passive: true });
window.addEventListener('keydown', unlockAudio, { once: false, passive: true });

// Dunia voxel 64 x 64 x 24 (Greedy Meshing + Gua Bawah Tanah + Portal + Meja Crafting)
const world = new World();
const savedState = loadWorldState();
if (savedState) {
  world.loadData(savedState.data);
  if (typeof savedState.timeOfDay === 'number') {
    sky.setTimeOfDay(savedState.timeOfDay);
  }
} else {
  world.generate(1337);
}
scene.add(world.group);

// Hewan kubus damai (Domba, Ayam, Babi)
const mobs = new MobManager(scene, world);

// Sorotan wireframe & pratinjau cetak biru bangunan
const highlightMesh = createBlockHighlight();
scene.add(highlightMesh);

const blueprintPreview = createBlueprintPreview();
scene.add(blueprintPreview);

// Riwayat Undo/Redo & state mode game
const history = new HistoryManager();
let autoSaveTimer = null;
let activeBlueprint = null;
let gameMode = savedState?.gameMode === 'survival' ? 'survival' : 'creative';
let health = 10;
let survivalBag = savedState?.survivalBag
  ? { ...savedState.survivalBag }
  : { ...STARTER_SURVIVAL_BAG };
let hotbarBlocks =
  savedState && savedState.hotbarBlocks
    ? [...savedState.hotbarBlocks]
    : [...DEFAULT_HOTBAR_BLOCKS];
let selectedSlotIndex = savedState ? savedState.selectedSlotIndex : 0;
let player;
let hud;
let minimap;
let touchControls;
let coop;

function isAnyModalOpen() {
  return hud && (hud.isInventoryOpen() || hud.isCoopOpen() || hud.isCraftingOpen());
}

function cancelAutoSave() {
  if (autoSaveTimer) {
    clearTimeout(autoSaveTimer);
    autoSaveTimer = null;
  }
}

function getSaveExtra() {
  return {
    hotbarBlocks,
    timeOfDay: sky.getTimeOfDay(),
    gameMode,
    survivalBag,
  };
}

function saveNow() {
  return saveWorldState(world, player, selectedSlotIndex, getSaveExtra());
}

function scheduleAutoSave() {
  cancelAutoSave();
  autoSaveTimer = setTimeout(() => {
    autoSaveTimer = null;
    saveNow();
  }, 1500);
}

function syncUndoUI() {
  if (hud) hud.setCanUndo(history.canUndo());
}

function syncSurvivalUI() {
  if (!hud) return;
  hud.setGameMode(gameMode, survivalBag);
  hud.setHealth(health);
}

function setActiveBlueprint(bp) {
  activeBlueprint = bp || null;
  if (hud) hud.setActiveBlueprint(activeBlueprint);
  if (!activeBlueprint) {
    updateBlueprintPreview(blueprintPreview, null, null);
  }
}

function applyWeather(mode, showNotice = true, broadcast = true) {
  const info = weather.setWeather(mode);
  sky.setWeather(info.key);
  sound.setRainAmbient(info.key === 'rain');
  if (hud) {
    hud.setWeatherInfo(info);
    if (showNotice) hud.showToast(`Cuaca: ${info.icon} ${info.label}`, 1400);
  }
  if (broadcast && coop) {
    coop.broadcastEnv({ weather: info.key });
  }
}

// TNT Manager (nyala, hitung mundur, ledakan berantai, Undo)
const tntManager = new TNTManager(scene, world, {
  onIgnite: () => {
    sound.unlock();
    sound.playFuse();
    if (hud) hud.showToast('💣 TNT menyala! Menjauh!', 1400);
  },
  onExplode: ({ changes }) => {
    sound.unlock();
    sound.playExplosion();
    if (changes.length > 0) {
      history.record(changes, 'ledakan TNT');
      syncUndoUI();
      if (minimap) {
        for (const c of changes) minimap.updateColumn(c.x, c.z);
      }
      if (coop) {
        coop.broadcastBlocks(
          changes.map((c) => ({ x: c.x, y: c.y, z: c.z, blockId: c.nextId }))
        );
      }
    }
    scheduleAutoSave();
  },
});

// Manager Portal Dimensi (Permukaan <-> Gua Bawah Tanah)
const portalManager = new PortalManager(world, {
  onTeleport: ({ toUnderground }) => {
    sound.unlock();
    sound.playPortalWarp();
    if (hud) {
      hud.flashPortal();
      hud.showToast(
        toUnderground
          ? '✨ Berpindah lewat Portal ke Gua Bawah Tanah!'
          : '✨ Berpindah lewat Portal ke Permukaan!',
        2200
      );
    }
  },
});

// Sistem animasi retak & partikel saat menghancurkan blok
const blockBreaker = new BlockBreaker(world, {
  onCrackStage: (blockId, stage) => {
    sound.unlock();
    sound.playCrack(blockId, stage);
  },
  onBreak: (blockId, pos) => {
    sound.unlock();
    sound.playBreak(blockId);
    heldBlock.triggerSwing();
    if (pos) {
      history.record(
        [{ x: pos.x, y: pos.y, z: pos.z, prevId: blockId, nextId: BLOCK_IDS.AIR }],
        'hancur'
      );
      syncUndoUI();
      if (minimap) minimap.updateColumn(pos.x, pos.z);
      if (coop) {
        coop.broadcastBlocks([{ x: pos.x, y: pos.y, z: pos.z, blockId: BLOCK_IDS.AIR }]);
      }
    }
    // Tambah drop blok ke tas saat mode Survival
    if (gameMode === 'survival') {
      const drop = getDropId(blockId);
      if (drop !== BLOCK_IDS.AIR) {
        survivalBag[drop] = (survivalBag[drop] || 0) + 1;
        syncSurvivalUI();
      }
    }
    scheduleAutoSave();
  },
});
scene.add(blockBreaker.group);

// State pemilihan blok & raycast saat ini
let currentTarget = null;
const rayOrigin = new THREE.Vector3();
const rayDir = new THREE.Vector3();

function getSelectedBlockId() {
  return hotbarBlocks[selectedSlotIndex];
}

function selectSlot(index) {
  const count = hotbarBlocks.length;
  selectedSlotIndex = ((index % count) + count) % count;
  if (activeBlueprint) setActiveBlueprint(null);
  hud.setSelectedIndex(selectedSlotIndex);
  heldBlock.setBlock(getSelectedBlockId());
}

function syncModalPause() {
  player.setInputPaused(isAnyModalOpen());
  if (isAnyModalOpen()) {
    blockBreaker.reset();
    hud.setBreakProgress(0);
  }
}

function setInventoryOpen(open) {
  if (open !== false) {
    hud.closeCoop();
    hud.closeCrafting();
  }
  hud.toggleInventory(open);
  syncModalPause();
}

function setCoopOpen(open) {
  if (open !== false) {
    hud.closeInventory();
    hud.closeCrafting();
  }
  hud.toggleCoop(open);
  syncModalPause();
}

function setCraftingOpen(open) {
  if (open !== false) {
    hud.closeInventory();
    hud.closeCoop();
  }
  hud.toggleCrafting(open);
  syncModalPause();
}

function updateTarget() {
  camera.getWorldPosition(rayOrigin);
  camera.getWorldDirection(rayDir);
  currentTarget = raycastVoxel(world, rayOrigin, rayDir, MAX_REACH);
  updateHighlight(highlightMesh, activeBlueprint ? null : currentTarget);
}

function handleUndo() {
  const res = history.undo(world, (x, z) => {
    if (minimap) minimap.updateColumn(x, z);
  });
  syncUndoUI();
  if (!res) {
    hud.showToast('Tidak ada aksi untuk Undo', 1100);
    return;
  }
  sound.unlock();
  sound.playUndo();
  scheduleAutoSave();
  updateTarget();
  hud.showToast(`Undo: ${res.label} (${res.count} blok)`, 1400);
}

function handleRedo() {
  const res = history.redo(world, (x, z) => {
    if (minimap) minimap.updateColumn(x, z);
  });
  syncUndoUI();
  if (!res) return;
  sound.unlock();
  sound.playBuildChord();
  scheduleAutoSave();
  updateTarget();
  hud.showToast(`Redo: ${res.label} (${res.count} blok)`, 1400);
}

function handleCraftRecipe(recipe) {
  if (!recipe) return;
  if (gameMode === 'survival') {
    for (const [idStr, need] of Object.entries(recipe.ingredients)) {
      if ((survivalBag[idStr] || 0) < need) {
        hud.showToast('Bahan belum cukup!', 1400);
        return;
      }
    }
    for (const [idStr, need] of Object.entries(recipe.ingredients)) {
      survivalBag[idStr] = Math.max(0, (survivalBag[idStr] || 0) - need);
    }
    survivalBag[recipe.resultId] =
      (survivalBag[recipe.resultId] || 0) + recipe.resultCount;
  }

  // Masukkan hasil crafting ke slot hotbar (gunakan slot existing jika sudah ada)
  const existingIdx = hotbarBlocks.indexOf(recipe.resultId);
  if (existingIdx !== -1) {
    selectSlot(existingIdx);
  } else {
    hotbarBlocks[selectedSlotIndex] = recipe.resultId;
    hud.setHotbarBlocks(hotbarBlocks);
    heldBlock.setBlock(recipe.resultId);
  }

  syncSurvivalUI();
  sound.unlock();
  sound.playCraft();
  scheduleAutoSave();
  hud.showToast(`🔨 Membuat ${recipe.name} ×${recipe.resultCount}!`, 1600);
}

function placeBlockAtTarget() {
  if (isAnyModalOpen()) return;
  updateTarget();
  if (!currentTarget) return;

  // Cek interaksi langsung dengan blok (kecuali menahan Shift atau sedang mode Blueprint)
  if (!activeBlueprint && !player.isShiftHeld()) {
    const targetId = world.getBlock(
      currentTarget.x,
      currentTarget.y,
      currentTarget.z
    );
    if (targetId === BLOCK_IDS.CRAFTING_TABLE) {
      heldBlock.triggerSwing();
      setCraftingOpen(true);
      return;
    }
    if (targetId === BLOCK_IDS.TNT) {
      heldBlock.triggerSwing();
      tntManager.ignite(currentTarget.x, currentTarget.y, currentTarget.z);
      return;
    }
    if (targetId === BLOCK_IDS.DOOR_CLOSED || targetId === BLOCK_IDS.DOOR_OPEN) {
      const opening = targetId === BLOCK_IDS.DOOR_CLOSED;
      const nextId = opening ? BLOCK_IDS.DOOR_OPEN : BLOCK_IDS.DOOR_CLOSED;
      world.setBlock(currentTarget.x, currentTarget.y, currentTarget.z, nextId);
      if (minimap) minimap.updateColumn(currentTarget.x, currentTarget.z);
      if (coop) {
        coop.broadcastBlocks([
          { x: currentTarget.x, y: currentTarget.y, z: currentTarget.z, blockId: nextId },
        ]);
      }
      heldBlock.triggerSwing();
      sound.unlock();
      sound.playDoor(opening);
      scheduleAutoSave();
      updateTarget();
      return;
    }
  }

  // Mode cetak biru bangunan instan
  if (activeBlueprint) {
    const bp = activeBlueprint;
    const { changes, placedCount } = stampBlueprint(world, bp, currentTarget, player);
    if (changes.length > 0) {
      history.record(changes, bp.name);
      syncUndoUI();
      if (minimap) {
        for (const c of changes) minimap.updateColumn(c.x, c.z);
      }
      if (coop) {
        coop.broadcastBlocks(
          changes.map((c) => ({ x: c.x, y: c.y, z: c.z, blockId: c.nextId }))
        );
      }
      heldBlock.triggerSwing();
      sound.unlock();
      sound.playBuildChord();
      scheduleAutoSave();
      hud.showToast(`${bp.icon} ${bp.name} dibangun (${placedCount} blok)!`, 1800);
    }
    setActiveBlueprint(null);
    updateTarget();
    return;
  }

  const [nx, ny, nz] = currentTarget.normal;
  const tx = currentTarget.x + nx;
  const ty = currentTarget.y + ny;
  const tz = currentTarget.z + nz;

  if (!world.inBounds(tx, ty, tz)) return;

  const existingId = world.getBlock(tx, ty, tz);
  const blockId = getSelectedBlockId();
  const placingLiquid = isLiquid(blockId);

  if (gameMode === 'survival' && (survivalBag[blockId] || 0) <= 0) {
    hud.showToast('Stok blok habis! Tambang atau Craft dulu', 1500);
    return;
  }

  if (placingLiquid) {
    if (existingId !== BLOCK_IDS.AIR) return;
  } else {
    if (existingId !== BLOCK_IDS.AIR && !isLiquid(existingId)) return;
    if (
      blockId !== BLOCK_IDS.TORCH &&
      blockId !== BLOCK_IDS.DOOR_OPEN &&
      player.intersectsBlock(tx, ty, tz)
    ) {
      return;
    }
  }

  world.setBlock(tx, ty, tz, blockId);
  if (gameMode === 'survival') {
    survivalBag[blockId] = Math.max(0, (survivalBag[blockId] || 0) - 1);
    syncSurvivalUI();
  }
  history.record(
    [{ x: tx, y: ty, z: tz, prevId: existingId, nextId: blockId }],
    getBlockDef(blockId).name
  );
  syncUndoUI();
  if (minimap) minimap.updateColumn(tx, tz);
  if (coop) coop.broadcastBlocks([{ x: tx, y: ty, z: tz, blockId }]);
  heldBlock.triggerSwing();
  sound.unlock();
  sound.playPlace(blockId);
  scheduleAutoSave();
  updateTarget();
}

function applyLoadedState(parsed, toastText, restorePlayer = true) {
  cancelAutoSave();
  history.clear();
  tntManager.clear();
  syncUndoUI();
  setActiveBlueprint(null);

  world.loadData(parsed.data);
  if (typeof parsed.timeOfDay === 'number') {
    sky.setTimeOfDay(parsed.timeOfDay);
  }
  hud.setTimePhase(sky.getPhaseInfo());

  gameMode = parsed.gameMode === 'survival' ? 'survival' : 'creative';
  survivalBag = parsed.survivalBag ? { ...parsed.survivalBag } : { ...STARTER_SURVIVAL_BAG };
  health = 10;

  hotbarBlocks = parsed.hotbarBlocks
    ? [...parsed.hotbarBlocks]
    : [...DEFAULT_HOTBAR_BLOCKS];
  hud.setHotbarBlocks(hotbarBlocks);
  selectSlot(parsed.selectedSlotIndex || 0);
  syncSurvivalUI();

  if (restorePlayer && parsed.player) {
    player.applyState(parsed.player);
  } else if (restorePlayer) {
    player.respawn();
  }
  mobs.respawnAll();
  blockBreaker.reset();
  if (minimap) minimap.refreshAll();
  updateTarget();
  saveNow();
  if (toastText) hud.showToast(toastText, 2400);
}

// Co-op Lokal (BroadcastChannel multi-tab)
coop = new LocalCoopManager(scene, {
  onStatusChange: (status) => {
    if (hud) hud.setCoopStatus(status);
  },
  getWorldJSON: () =>
    serializeWorldState(world, player, selectedSlotIndex, getSaveExtra()),
  onWorldSync: (json) => {
    const parsed = parseWorldState(json);
    if (parsed) applyLoadedState(parsed, 'Dunia disinkronkan dari teman!', false);
  },
  onRemoteBlocks: (changes) => {
    for (const c of changes) {
      if (world.inBounds(c.x, c.y, c.z)) {
        world.setBlock(c.x, c.y, c.z, c.blockId);
        if (minimap) minimap.updateColumn(c.x, c.z);
      }
    }
    scheduleAutoSave();
  },
  onRemoteEnv: (msg) => {
    if (typeof msg.timeOfDay === 'number') {
      sky.setTimeOfDay(msg.timeOfDay);
      hud.setTimePhase(sky.getPhaseInfo());
    }
    if (msg.weather) {
      applyWeather(msg.weather, false, false);
    }
  },
});

// Controller pemain
player = new PlayerController(camera, canvas, world, {
  onSelectSlot: (idx) => selectSlot(idx),
  onScrollSlot: (dir) => selectSlot(selectedSlotIndex + dir),
  onPlace: placeBlockAtTarget,
  onToggleInventory: () => setInventoryOpen(),
  onOpenCrafting: () => setCraftingOpen(),
  onCloseInventory: () => {
    setInventoryOpen(false);
    setCoopOpen(false);
    setCraftingOpen(false);
  },
  onCancelBlueprint: () => {
    if (activeBlueprint) {
      setActiveBlueprint(null);
      hud.showToast('Cetak biru dibatalkan', 1100);
    }
  },
  onUndo: handleUndo,
  onRedo: handleRedo,
  onCycleWeather: () => {
    const next = weather.cycleWeather();
    applyWeather(next.key, true, true);
  },
  onToggleMinimap: () => {
    if (!minimap) return;
    const shown = minimap.toggle();
    hud.showToast(shown ? 'Peta: ON' : 'Peta: OFF', 1100);
  },
  onJump: () => {
    sound.unlock();
    sound.playJump();
  },
  onSplash: () => {
    sound.unlock();
    sound.playSplash(1.0);
  },
  onFallLand: (drop) => {
    if (gameMode !== 'survival') return;
    const dmg = Math.max(1, Math.round(drop - 3.5));
    health = Math.max(0, health - dmg);
    hud.setHealth(health);
    hud.flashHurt();
    sound.unlock();
    sound.playHurt();
    if (health <= 0) {
      health = 10;
      hud.setHealth(health);
      player.respawn();
      hud.showToast('Kamu tumbang! Respawn ke titik awal', 2200);
    } else {
      hud.showToast(`Terjatuh! -${dmg} HP`, 1300);
    }
  },
  onFlyChange: (flying) => {
    if (hud) hud.setFlying(flying);
    if (touchControls) touchControls.setFlying(flying);
    if (hud) {
      hud.showToast(flying ? 'Mode Terbang: AKTIF' : 'Mode Terbang: NONAKTIF', 1400);
    }
  },
  onPointerLockChange: (locked) => hud.setPointerLocked(locked),
});

// UI HUD minimal + utilitas Tahap 2–7
hud = new HUD(hudContainer, {
  onSelectSlot: (idx) => selectSlot(idx),
  onRequestPointerLock: () => player.requestPointerLock(),
  onToggleMode: () => {
    gameMode = gameMode === 'creative' ? 'survival' : 'creative';
    if (gameMode === 'survival') {
      player.setFlying(false);
      health = 10;
    }
    syncSurvivalUI();
    scheduleAutoSave();
    hud.showToast(
      gameMode === 'survival' ? 'Mode Survival Aktif!' : 'Mode Kreatif Aktif!',
      1600
    );
  },
  onToggleFly: () => {
    if (gameMode === 'survival' && !player.isFlying) {
      hud.showToast('Mode Terbang hanya di Kreatif', 1400);
      return;
    }
    player.toggleFlying();
  },
  onCycleTime: () => {
    const phase = sky.cyclePhase();
    hud.setTimePhase(phase);
    hud.showToast(`Waktu: ${phase.icon} ${phase.label}`, 1400);
    coop.broadcastEnv({ timeOfDay: sky.getTimeOfDay() });
    scheduleAutoSave();
  },
  onCycleWeather: () => {
    const next = weather.cycleWeather();
    applyWeather(next.key, true, true);
  },
  onUndo: handleUndo,
  onSave: () => {
    cancelAutoSave();
    const ok = saveNow();
    hud.showToast(ok ? 'Dunia tersimpan!' : 'Gagal menyimpan dunia');
  },
  onExport: () => {
    const json = serializeWorldState(world, player, selectedSlotIndex, getSaveExtra());
    const ok = downloadWorldJSON(json, 'mini-voxel-world.json');
    hud.showToast(ok ? 'Dunia diekspor (.json)!' : 'Gagal mengekspor dunia');
  },
  onImportFile: async (file) => {
    try {
      const text = await file.text();
      const parsed = parseWorldState(text);
      if (!parsed) {
        hud.showToast('File save tidak valid!', 2400);
        return;
      }
      applyLoadedState(parsed, 'Dunia berhasil diimpor!');
    } catch {
      hud.showToast('Gagal membaca file save!', 2400);
    }
  },
  onReset: () => {
    cancelAutoSave();
    clearSavedWorld();
    history.clear();
    tntManager.clear();
    syncUndoUI();
    setActiveBlueprint(null);

    const seed = Math.floor(Math.random() * 100000) + 1;
    world.generate(seed);
    mobs.respawnAll();
    blockBreaker.reset();
    player.respawn();
    gameMode = 'creative';
    health = 10;
    survivalBag = { ...STARTER_SURVIVAL_BAG };
    hotbarBlocks = [...DEFAULT_HOTBAR_BLOCKS];
    hud.setHotbarBlocks(hotbarBlocks);
    selectSlot(0);
    syncSurvivalUI();
    sky.setTimeOfDay(0.26);
    hud.setTimePhase(sky.getPhaseInfo());
    applyWeather('clear', false, true);
    setInventoryOpen(false);
    setCoopOpen(false);
    setCraftingOpen(false);
    if (minimap) minimap.refreshAll();
    updateTarget();
    hud.showToast('Dunia baru dibuat!');
  },
  onToggleMute: () => {
    sound.unlock();
    const muted = sound.toggleMute();
    hud.setMuted(muted);
    hud.showToast(muted ? 'Suara dibisukan' : 'Suara diaktifkan', 1200);
  },
  onToggleTouch: () => {
    const next = !touchControls.isEnabled();
    touchControls.setEnabled(next);
    hud.setTouchEnabled(next);
    hud.showToast(next ? 'Kontrol sentuh: ON' : 'Kontrol sentuh: OFF', 1200);
  },
  onToggleCoop: (force) => setCoopOpen(force),
  onConnectCoop: (roomCode, name) => {
    const ok = coop.connect(roomCode, name);
    hud.showToast(
      ok ? `Co-op aktif (Ruang: ${coop.roomCode})` : 'Browser tidak mendukung BroadcastChannel',
      1800
    );
  },
  onDisconnectCoop: () => {
    coop.disconnect();
    hud.showToast('Co-op diputuskan', 1200);
  },
  onOpenSecondTab: () => {
    if (!coop.isConnected()) {
      coop.connect(hud.coopRoomInput.value, hud.coopNameInput.value);
    }
    coop.openSecondTab();
  },
  onToggleFullscreen: () => {
    try {
      if (!document.fullscreenElement) {
        const p = document.documentElement.requestFullscreen?.();
        if (p && typeof p.then === 'function') {
          p.then(() => {
            screen.orientation?.lock?.('landscape')?.catch?.(() => {});
          }).catch(() => {});
        }
      } else {
        document.exitFullscreen?.()?.catch?.(() => {});
      }
    } catch {
      // Abaikan jika browser tidak mendukung fullscreen/orientation lock
    }
  },
  onToggleInventory: (force) => setInventoryOpen(force),
  onToggleCrafting: (force) => setCraftingOpen(force),
  onCraftRecipe: handleCraftRecipe,
  onPickInventoryBlock: (blockId) => {
    setActiveBlueprint(null);
    hotbarBlocks[selectedSlotIndex] = blockId;
    hud.setHotbarBlocks(hotbarBlocks);
    heldBlock.setBlock(blockId);
    if (gameMode === 'survival') hud.updateSlotCounts(survivalBag);
    const def = getBlockDef(blockId);
    const keyLabel = selectedSlotIndex === 9 ? '0' : String(selectedSlotIndex + 1);
    setInventoryOpen(false);
    scheduleAutoSave();
    hud.showToast(`Slot ${keyLabel} → ${def.name}`, 1400);
  },
  onPickBlueprint: (bpId) => {
    const bp = getBlueprintById(bpId);
    if (!bp) return;
    setActiveBlueprint(bp);
    setInventoryOpen(false);
    hud.showToast(`${bp.icon} Bidik tanah & Klik Kanan`, 2000);
  },
});

// Minimap 2D di kanan atas tepat di bawah pill status
minimap = new Minimap(hud.getTopRightColumn(), world);

// Kontrol sentuh virtual (muncul otomatis di perangkat sentuh atau lewat tombol Sentuh)
touchControls = new TouchControls(hudContainer, canvas, player, {
  onPlace: placeBlockAtTarget,
});

// Sinkronisasi awal state HUD & pemain
hud.setHotbarBlocks(hotbarBlocks);
hud.setMuted(sound.isMuted());
hud.setTouchEnabled(touchControls.isEnabled());
hud.setTimePhase(sky.getPhaseInfo());
hud.setWeatherInfo(weather.getWeatherInfo());
syncUndoUI();
selectSlot(selectedSlotIndex);
syncSurvivalUI();

// Otomatis gabung Co-op bila URL memiliki ?coop=KODE
const urlParams = new URLSearchParams(window.location.search);
const coopRoomParam = urlParams.get('coop');
if (coopRoomParam) {
  hud.coopRoomInput.value = coopRoomParam;
  hud.coopNameInput.value = 'Pemain 2';
  coop.connect(coopRoomParam, 'Pemain 2');
  hud.showToast(`Bergabung ke Co-op: ${coop.roomCode}`, 2000);
}

if (savedState) {
  if (savedState.player) {
    player.applyState(savedState.player);
  }
  hud.showToast('Dunia dimuat dari penyimpanan', 2400);
}

// Penyesuaian ukuran viewport & orientasi HP (portrait <-> landscape)
const handleResize = () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
};
window.addEventListener('resize', handleResize);
window.addEventListener('orientationchange', () => {
  setTimeout(handleResize, 120);
});

// Objek inspeksi read-only untuk verifikasi
Object.defineProperty(window, '__VOXEL_DEBUG__', {
  configurable: true,
  get() {
    const def = getBlockDef(getSelectedBlockId());
    const phase = sky.getPhaseInfo();
    const wInfo = weather.getWeatherInfo();
    const counts = history.getCounts();
    return {
      position: { ...player.position },
      rotation: { yaw: player.yaw, pitch: player.pitch },
      onGround: player.onGround,
      isFlying: player.isFlying,
      inWater: player.inWater,
      eyesUnderwater: player.eyesUnderwater,
      gameMode,
      health,
      activeTNT: tntManager.getActiveCount(),
      craftingOpen: hud.isCraftingOpen(),
      muted: sound.isMuted(),
      touchEnabled: touchControls.isEnabled(),
      minimapVisible: minimap.isVisible(),
      inventoryOpen: hud.isInventoryOpen(),
      coopOpen: hud.isCoopOpen(),
      coopConnected: coop.isConnected(),
      coopPlayers: coop.getPlayerCount(),
      timeOfDay: Number(sky.getTimeOfDay().toFixed(3)),
      phase: phase.label,
      weather: wInfo.key,
      mobCount: mobs.getCount(),
      portalCount: portalManager.findPortals().length,
      activeBlueprint: activeBlueprint ? activeBlueprint.id : null,
      undoCount: counts.undo,
      redoCount: counts.redo,
      hotbarBlocks: [...hotbarBlocks],
      selectedSlot: selectedSlotIndex === 9 ? 0 : selectedSlotIndex + 1,
      selectedBlock: { id: def.id, key: def.key, name: def.name, breakTime: def.breakTime },
      orientation:
        window.innerWidth >= window.innerHeight ? 'landscape' : 'portrait',
      target: currentTarget
        ? {
            x: currentTarget.x,
            y: currentTarget.y,
            z: currentTarget.z,
            normal: [...currentTarget.normal],
            distance: Number(currentTarget.distance.toFixed(3)),
          }
        : null,
      breaking: blockBreaker.getDebugState(),
      stats: world.getStats(),
    };
  },
});

// Pelacakan FPS & pembaruan pill status koordinat tiap ~250ms
let lastTime = performance.now();
let fpsFrames = 0;
let fpsAccum = 0;
let lastFps = 60;
let statusTimer = 0;
let lastPhaseKey = sky.getPhaseInfo().key;

function animate(now) {
  requestAnimationFrame(animate);
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  sky.update(dt);
  world.animateWater(now / 1000);
  mobs.update(dt, player.position);
  weather.update(dt, player.position);
  tntManager.update(dt);
  coop.update(dt);

  const phase = sky.getPhaseInfo();
  if (phase.key !== lastPhaseKey) {
    lastPhaseKey = phase.key;
    hud.setTimePhase(phase);
  }

  if (!isAnyModalOpen()) {
    player.update(dt);
    coop.broadcastPose(player);
    portalManager.update(dt, player);
    sky.setUnderwater(player.eyesUnderwater);
    hud.setUnderwater(player.eyesUnderwater);
    updateTarget();
    updateBlueprintPreview(blueprintPreview, activeBlueprint, currentTarget);
    const holding = !activeBlueprint && player.isHoldingBreak();
    const breakState = blockBreaker.update(dt, holding, currentTarget);
    heldBlock.update(dt, player.isMoving, holding);
    hud.setBreakProgress(breakState.progress);
    if (breakState.broken) {
      updateTarget();
    }
  } else {
    updateBlueprintPreview(blueprintPreview, null, null);
    blockBreaker.update(dt, false, null);
    heldBlock.update(dt, false, false);
  }

  minimap.renderPlayer(
    player.position.x,
    player.position.z,
    player.yaw,
    coop.getRemotePeers()
  );

  fpsFrames++;
  fpsAccum += dt;
  statusTimer += dt;
  if (statusTimer >= 0.25) {
    lastFps = Math.max(1, Math.round(fpsFrames / Math.max(0.001, fpsAccum)));
    fpsFrames = 0;
    fpsAccum = 0;
    statusTimer = 0;
    const px = Math.floor(player.position.x);
    const py = Math.floor(player.position.y);
    const pz = Math.floor(player.position.z);
    hud.setStatusText(`XYZ ${px}, ${py}, ${pz} · ${lastFps} FPS`);
  }

  renderer.render(scene, camera);
}

requestAnimationFrame(animate);
