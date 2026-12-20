import {
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  WORLD_HEIGHT,
  WORLD_STORAGE_KEY,
} from '../core/constants.js';
import { BLOCK_IDS, BLOCKS } from './BlockRegistry.js';

const STORAGE_VERSION = 4;
const EXPECTED_LENGTH = WORLD_SIZE_X * WORLD_SIZE_Z * WORLD_HEIGHT;

function uint8ToBase64(bytes) {
  const chunkSize = 4096;
  let binary = '';
  for (let i = 0; i < bytes.length; i += chunkSize) {
    const slice = bytes.subarray(i, Math.min(i + chunkSize, bytes.length));
    binary += String.fromCharCode.apply(null, slice);
  }
  return btoa(binary);
}

function base64ToUint8(str) {
  const binary = atob(str);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

export function serializeWorldState(world, player, selectedSlotIndex = 0, extra = {}) {
  const payload = {
    version: STORAGE_VERSION,
    savedAt: Date.now(),
    size: [WORLD_SIZE_X, WORLD_HEIGHT, WORLD_SIZE_Z],
    blocks: uint8ToBase64(world.data),
    player: {
      x: Number(player.position.x.toFixed(4)),
      y: Number(player.position.y.toFixed(4)),
      z: Number(player.position.z.toFixed(4)),
      yaw: Number(player.yaw.toFixed(5)),
      pitch: Number(player.pitch.toFixed(5)),
      isFlying: Boolean(player.isFlying),
    },
    selectedSlotIndex,
  };

  if (Array.isArray(extra.hotbarBlocks) && extra.hotbarBlocks.length === 10) {
    payload.hotbarBlocks = extra.hotbarBlocks.map((id) =>
      BLOCKS[id] && id !== BLOCK_IDS.AIR ? id : BLOCK_IDS.GRASS
    );
  }
  if (typeof extra.timeOfDay === 'number' && !Number.isNaN(extra.timeOfDay)) {
    payload.timeOfDay = Number((((extra.timeOfDay % 1) + 1) % 1).toFixed(5));
  }
  if (extra.gameMode === 'survival' || extra.gameMode === 'creative') {
    payload.gameMode = extra.gameMode;
  }
  if (extra.survivalBag && typeof extra.survivalBag === 'object') {
    payload.survivalBag = extra.survivalBag;
  }

  return JSON.stringify(payload);
}

export function parseWorldState(jsonString) {
  try {
    if (!jsonString || typeof jsonString !== 'string') return null;
    const parsed = JSON.parse(jsonString);
    if (
      !parsed ||
      parsed.version !== STORAGE_VERSION ||
      !Array.isArray(parsed.size) ||
      parsed.size[0] !== WORLD_SIZE_X ||
      parsed.size[1] !== WORLD_HEIGHT ||
      parsed.size[2] !== WORLD_SIZE_Z ||
      typeof parsed.blocks !== 'string'
    ) {
      return null;
    }

    const data = base64ToUint8(parsed.blocks);
    if (data.length !== EXPECTED_LENGTH) return null;

    let hotbarBlocks = null;
    if (Array.isArray(parsed.hotbarBlocks) && parsed.hotbarBlocks.length === 10) {
      const valid = parsed.hotbarBlocks.every(
        (id) => typeof id === 'number' && BLOCKS[id] && id !== BLOCK_IDS.AIR
      );
      if (valid) hotbarBlocks = [...parsed.hotbarBlocks];
    }

    const timeOfDay =
      typeof parsed.timeOfDay === 'number' && !Number.isNaN(parsed.timeOfDay)
        ? ((parsed.timeOfDay % 1) + 1) % 1
        : null;

    return {
      data,
      player: parsed.player && typeof parsed.player === 'object' ? parsed.player : null,
      selectedSlotIndex:
        typeof parsed.selectedSlotIndex === 'number' ? parsed.selectedSlotIndex : 0,
      hotbarBlocks,
      timeOfDay,
      gameMode: parsed.gameMode === 'survival' ? 'survival' : 'creative',
      survivalBag:
        parsed.survivalBag && typeof parsed.survivalBag === 'object'
          ? parsed.survivalBag
          : null,
      savedAt: typeof parsed.savedAt === 'number' ? parsed.savedAt : null,
    };
  } catch {
    return null;
  }
}

export function saveWorldState(world, player, selectedSlotIndex = 0, extra = {}) {
  try {
    const raw = serializeWorldState(world, player, selectedSlotIndex, extra);
    localStorage.setItem(WORLD_STORAGE_KEY, raw);
    return true;
  } catch {
    return false;
  }
}

export function loadWorldState() {
  try {
    const raw = localStorage.getItem(WORLD_STORAGE_KEY);
    return parseWorldState(raw);
  } catch {
    return null;
  }
}

export function clearSavedWorld() {
  try {
    localStorage.removeItem(WORLD_STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}

export function downloadWorldJSON(jsonString, filename = 'mini-voxel-world.json') {
  try {
    const blob = new Blob([jsonString], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  } catch {
    return false;
  }
}
