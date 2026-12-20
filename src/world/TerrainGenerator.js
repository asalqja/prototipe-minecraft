import {
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  WORLD_HEIGHT,
  SEA_LEVEL,
} from '../core/constants.js';
import { BLOCK_IDS, isLiquid } from './BlockRegistry.js';

function hash2D(ix, iz, seed = 1337) {
  let n =
    Math.imul(ix, 374761393) +
    Math.imul(iz, 668265263) +
    Math.imul(seed, 1442695041);
  n = (n ^ (n >>> 13)) | 0;
  n = Math.imul(n, 1274126177);
  return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function smoothValueNoise(x, z, seed = 1337) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smoothstep(x - x0);
  const fz = smoothstep(z - z0);

  const v00 = hash2D(x0, z0, seed);
  const v10 = hash2D(x0 + 1, z0, seed);
  const v01 = hash2D(x0, z0 + 1, seed);
  const v11 = hash2D(x0 + 1, z0 + 1, seed);

  const i0 = v00 + (v10 - v00) * fx;
  const i1 = v01 + (v11 - v01) * fx;
  return (i0 + (i1 - i0) * fz) * 2 - 1;
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function placePortalFrame(world, baseX, baseY, baseZ) {
  // Bingkai Obsidian 4x5 dengan isi Portal 2x3 di sumbu X (menghadap ±Z)
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const x = baseX + dx;
      const y = baseY + dy;
      const z = baseZ;
      if (!world.inBounds(x, y, z)) continue;
      const edge = dx === 0 || dx === 3 || dy === 0 || dy === 4;
      world.setBlockRaw(x, y, z, edge ? BLOCK_IDS.OBSIDIAN : BLOCK_IDS.PORTAL);
    }
  }
  // Bersihkan ruang pijakan tepat di depan & belakang portal
  for (let dy = 1; dy <= 3; dy++) {
    for (let dx = 1; dx <= 2; dx++) {
      world.setBlockRaw(baseX + dx, baseY + dy, baseZ + 1, BLOCK_IDS.AIR);
      world.setBlockRaw(baseX + dx, baseY + dy, baseZ - 1, BLOCK_IDS.AIR);
    }
  }
}

function placeTree(world, tx, tz) {
  const baseY = getSurfaceHeight(world, tx, tz);
  if (
    baseY <= SEA_LEVEL + 1 ||
    baseY > 16 ||
    world.getBlock(tx, baseY, tz) !== BLOCK_IDS.GRASS
  ) {
    return false;
  }

  for (let dy = 1; dy <= 3; dy++) {
    const y = baseY + dy;
    if (y < WORLD_HEIGHT) world.setBlockRaw(tx, y, tz, BLOCK_IDS.WOOD);
  }

  for (let dy = 3; dy <= 4; dy++) {
    const y = baseY + dy;
    if (y >= WORLD_HEIGHT) continue;
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const lx = tx + dx;
        const lz = tz + dz;
        if (!world.inBounds(lx, y, lz)) continue;
        if (world.getBlock(lx, y, lz) === BLOCK_IDS.AIR) {
          world.setBlockRaw(lx, y, lz, BLOCK_IDS.LEAVES);
        }
      }
    }
  }

  const topY = baseY + 5;
  if (topY < WORLD_HEIGHT && world.getBlock(tx, topY, tz) === BLOCK_IDS.AIR) {
    world.setBlockRaw(tx, topY, tz, BLOCK_IDS.LEAVES);
  }
  return true;
}

function placeLantern(world, lx, lz) {
  const baseY = getSurfaceHeight(world, lx, lz);
  if (
    baseY <= SEA_LEVEL ||
    baseY > 19 ||
    world.getBlock(lx, baseY, lz) !== BLOCK_IDS.GRASS ||
    world.getBlock(lx, baseY + 1, lz) !== BLOCK_IDS.AIR
  ) {
    return false;
  }
  world.setBlockRaw(lx, baseY + 1, lz, BLOCK_IDS.WOOD);
  if (baseY + 2 < WORLD_HEIGHT) {
    world.setBlockRaw(lx, baseY + 2, lz, BLOCK_IDS.LAMP);
  }
  return true;
}

function carveCaveSanctuary(world) {
  const cx = 44;
  const cz = 44;
  const minY = 2;
  const maxY = 6;

  // Lantai batu bulat & ruang gua luas 9x5x9
  for (let z = cz - 4; z <= cz + 4; z++) {
    for (let x = cx - 4; x <= cx + 4; x++) {
      world.setBlockRaw(x, minY - 1, z, BLOCK_IDS.COBBLESTONE);
      for (let y = minY; y <= maxY; y++) {
        world.setBlockRaw(x, y, z, BLOCK_IDS.AIR);
      }
      // Pastikan atap batu tebal tetap menutup ruang gua
      if (world.getBlock(x, maxY + 1, z) === BLOCK_IDS.AIR) {
        world.setBlockRaw(x, maxY + 1, z, BLOCK_IDS.STONE);
      }
    }
  }

  // Dekorasi bijih emas di dinding gua
  const goldVeins = [
    [cx - 5, 3, cz - 2], [cx - 5, 4, cz + 1],
    [cx + 5, 3, cz + 2], [cx + 5, 4, cz - 1],
    [cx - 2, 3, cz - 5], [cx + 2, 4, cz - 5],
  ];
  for (const [gx, gy, gz] of goldVeins) {
    world.setBlockRaw(gx, gy, gz, BLOCK_IDS.GOLD);
  }

  // 2 lentera di dalam gua agar gua bawah tanah terang dan dramatis
  world.setBlockRaw(cx - 3, minY, cz - 3, BLOCK_IDS.WOOD);
  world.setBlockRaw(cx - 3, minY + 1, cz - 3, BLOCK_IDS.LAMP);
  world.setBlockRaw(cx + 3, minY, cz + 3, BLOCK_IDS.WOOD);
  world.setBlockRaw(cx + 3, minY + 1, cz + 3, BLOCK_IDS.LAMP);

  // Portal bawah tanah yang terhubung ke Portal permukaan
  placePortalFrame(world, cx - 2, minY - 1, cz - 2);

  // Lorong bawah tanah memanjang menuju pusat pulau
  for (let i = 0; i <= 20; i++) {
    const tx = Math.round(cx - i * 0.8);
    const tz = Math.round(cz - i * 0.5 + Math.sin(i * 0.35) * 2.5);
    for (let dz = -1; dz <= 1; dz++) {
      for (let dx = -1; dx <= 1; dx++) {
        const px = tx + dx;
        const pz = tz + dz;
        if (!world.inBounds(px, 2, pz)) continue;
        world.setBlockRaw(px, 1, pz, BLOCK_IDS.STONE);
        world.setBlockRaw(px, 2, pz, BLOCK_IDS.AIR);
        world.setBlockRaw(px, 3, pz, BLOCK_IDS.AIR);
        world.setBlockRaw(px, 4, pz, BLOCK_IDS.AIR);
      }
    }
  }
}

export function generateTerrain(world, seed = 1337) {
  const phaseX = ((seed * 0.37) % (Math.PI * 2)) - ((0.37 * 1337) % (Math.PI * 2)) + 0.4;
  const phaseZ = ((seed * 0.23) % (Math.PI * 2)) - ((0.23 * 1337) % (Math.PI * 2)) - 0.2;
  const offsetDiag = seed === 1337 ? 0 : (seed * 0.19) % (Math.PI * 2);

  const heights = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Z);

  for (let z = 0; z < WORLD_SIZE_Z; z++) {
    for (let x = 0; x < WORLD_SIZE_X; x++) {
      const n1 = smoothValueNoise(x * 0.11, z * 0.11, seed);
      const n2 = smoothValueNoise(x * 0.24, z * 0.24, seed + 77);
      const h =
        10.2 +
        2.5 * Math.sin(x * 0.14 + phaseX) * Math.cos(z * 0.13 + phaseZ) +
        1.6 * Math.cos((x - z) * 0.1 + offsetDiag) +
        1.9 * n1 +
        0.85 * n2;
      const surfaceY = clamp(Math.round(h), 6, 16);
      heights[x + z * WORLD_SIZE_X] = surfaceY;

      for (let y = 0; y <= surfaceY; y++) {
        let blockId = BLOCK_IDS.STONE;
        if (surfaceY < SEA_LEVEL) {
          blockId = y >= surfaceY - 1 ? BLOCK_IDS.SAND : BLOCK_IDS.STONE;
        } else if (surfaceY === SEA_LEVEL) {
          if (y === surfaceY) blockId = BLOCK_IDS.SAND;
          else if (y >= surfaceY - 2) blockId = BLOCK_IDS.DIRT;
        } else {
          if (y === surfaceY) blockId = BLOCK_IDS.GRASS;
          else if (y >= surfaceY - 2) blockId = BLOCK_IDS.DIRT;
        }
        world.setBlockRaw(x, y, z, blockId);
      }

      if (surfaceY < SEA_LEVEL) {
        for (let y = surfaceY + 1; y <= SEA_LEVEL; y++) {
          world.setBlockRaw(x, y, z, BLOCK_IDS.WATER);
        }
      }
    }
  }

  // Pantai pasir alami di tepi danau
  for (let z = 1; z < WORLD_SIZE_Z - 1; z++) {
    for (let x = 1; x < WORLD_SIZE_X - 1; x++) {
      const sy = heights[x + z * WORLD_SIZE_X];
      if (sy !== SEA_LEVEL + 1) continue;
      const nearWater =
        world.getBlock(x - 1, SEA_LEVEL, z) === BLOCK_IDS.WATER ||
        world.getBlock(x + 1, SEA_LEVEL, z) === BLOCK_IDS.WATER ||
        world.getBlock(x, SEA_LEVEL, z - 1) === BLOCK_IDS.WATER ||
        world.getBlock(x, SEA_LEVEL, z + 1) === BLOCK_IDS.WATER;
      if (nearWater) {
        world.setBlockRaw(x, sy, z, BLOCK_IDS.SAND);
      }
    }
  }

  // Ukir gua bawah tanah (y = 2..4) hanya di bawah daratan kering agar danau tidak bocor
  for (let z = 4; z < WORLD_SIZE_Z - 4; z++) {
    for (let x = 4; x < WORLD_SIZE_X - 4; x++) {
      const sy = heights[x + z * WORLD_SIZE_X];
      if (sy < SEA_LEVEL + 2) continue;

      const tunnelWave =
        Math.sin(x * 0.22 + phaseX) * Math.cos(z * 0.2 + phaseZ) +
        0.55 * smoothValueNoise(x * 0.16, z * 0.16, seed + 303);
      if (tunnelWave > 0.72) {
        for (let y = 2; y <= 4; y++) {
          world.setBlockRaw(x, y, z, BLOCK_IDS.AIR);
        }
      }
    }
  }

  // Ruang gua bawah tanah + bijih emas + 2 lentera + Portal bawah tanah
  carveCaveSanctuary(world);

  // Portal permukaan di dekat area tengah yang kering (terhubung dengan Portal bawah tanah)
  const portalSpot = findDrySpawn(world, 28, 28);
  const px = Math.floor(portalSpot.x) - 1;
  const pz = Math.floor(portalSpot.z) - 3;
  const pBaseY = Math.max(SEA_LEVEL + 1, getSurfaceHeight(world, px + 1, pz));
  // Ratakan pijakan 4x3 di sekitar portal permukaan
  for (let dz = -1; dz <= 1; dz++) {
    for (let dx = 0; dx < 4; dx++) {
      if (world.inBounds(px + dx, pBaseY, pz + dz)) {
        world.setBlockRaw(px + dx, pBaseY, pz + dz, BLOCK_IDS.STONE);
        for (let y = pBaseY + 1; y <= pBaseY + 5; y++) {
          world.setBlockRaw(px + dx, y, pz + dz, BLOCK_IDS.AIR);
        }
      }
    }
  }
  placePortalFrame(world, px, pBaseY, pz);

  // Sebar hingga 8 pohon di daratan rumput
  const treeCandidates = [
    [12, 14], [24, 10], [42, 12], [52, 18],
    [14, 42], [22, 50], [44, 46], [54, 38],
    [18, 28], [46, 26], [30, 52], [36, 16],
  ];
  let treesPlaced = 0;
  for (const [tx, tz] of treeCandidates) {
    if (treesPlaced >= 8) break;
    if (Math.hypot(tx - 32, tz - 32) < 6 || Math.hypot(tx - px, tz - pz) < 5) continue;
    if (placeTree(world, tx, tz)) treesPlaced++;
  }

  // Tambahkan 2 tiang lentera kecil dekat area tengah
  const lampCandidates = [
    [35, 30], [28, 35], [38, 34], [26, 28],
  ];
  let lampsPlaced = 0;
  for (const [lx, lz] of lampCandidates) {
    if (lampsPlaced >= 2) break;
    if (Math.hypot(lx - px, lz - pz) < 4) continue;
    if (placeLantern(world, lx, lz)) lampsPlaced++;
  }

  // Tambahkan 1 Meja Crafting awal dekat area spawn agar langsung mudah ditemukan
  const tableSpot = findDrySpawn(world, 34, 33);
  const tx = Math.floor(tableSpot.x);
  const tz = Math.floor(tableSpot.z);
  const ty = getSurfaceHeight(world, tx, tz) + 1;
  if (world.inBounds(tx, ty, tz) && world.getBlock(tx, ty, tz) === BLOCK_IDS.AIR) {
    world.setBlockRaw(tx, ty, tz, BLOCK_IDS.CRAFTING_TABLE);
  }
}

export function getSurfaceHeight(world, x, z) {
  const ix = clamp(Math.floor(x), 0, WORLD_SIZE_X - 1);
  const iz = clamp(Math.floor(z), 0, WORLD_SIZE_Z - 1);
  for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
    if (world.getBlock(ix, y, iz) !== BLOCK_IDS.AIR) {
      return y;
    }
  }
  return 0;
}

export function findDrySpawn(world, startX = 32, startZ = 32) {
  for (let r = 0; r <= 24; r++) {
    for (let dz = -r; dz <= r; dz++) {
      for (let dx = -r; dx <= r; dx++) {
        if (Math.abs(dx) !== r && Math.abs(dz) !== r) continue;
        const x = startX + dx;
        const z = startZ + dz;
        if (x < 2 || x >= WORLD_SIZE_X - 2 || z < 2 || z >= WORLD_SIZE_Z - 2) continue;
        const { y, blockId } = world.getSurfaceColumnInfo(x, z);
        if (
          y > SEA_LEVEL &&
          blockId !== BLOCK_IDS.AIR &&
          !isLiquid(blockId) &&
          blockId !== BLOCK_IDS.PORTAL &&
          blockId !== BLOCK_IDS.OBSIDIAN
        ) {
          return { x: x + 0.5, y: y + 1.05, z: z + 0.5 };
        }
      }
    }
  }
  const fallbackY = getSurfaceHeight(world, startX, startZ);
  return { x: startX + 0.5, y: Math.max(SEA_LEVEL + 1.05, fallbackY + 1.05), z: startZ + 0.5 };
}
