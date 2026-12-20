import * as THREE from 'three';
import { MAX_REACH } from '../core/constants.js';
import { BLOCK_IDS, isLiquid } from '../world/BlockRegistry.js';

/**
 * 3D DDA (Amanatides & Woo) raycasting untuk voxel grid.
 * Mengembalikan koordinat blok yang terkena, normal sisi, dan jarak.
 */
export function raycastVoxel(world, origin, direction, maxDistance = MAX_REACH) {
  const dirX = direction.x;
  const dirY = direction.y;
  const dirZ = direction.z;

  const len = Math.hypot(dirX, dirY, dirZ);
  if (len === 0) return null;

  const dx = dirX / len;
  const dy = dirY / len;
  const dz = dirZ / len;

  let x = Math.floor(origin.x);
  let y = Math.floor(origin.y);
  let z = Math.floor(origin.z);

  const stepX = dx > 0 ? 1 : dx < 0 ? -1 : 0;
  const stepY = dy > 0 ? 1 : dy < 0 ? -1 : 0;
  const stepZ = dz > 0 ? 1 : dz < 0 ? -1 : 0;

  const tDeltaX = dx !== 0 ? Math.abs(1 / dx) : Infinity;
  const tDeltaY = dy !== 0 ? Math.abs(1 / dy) : Infinity;
  const tDeltaZ = dz !== 0 ? Math.abs(1 / dz) : Infinity;

  let tMaxX =
    dx > 0
      ? (x + 1 - origin.x) * tDeltaX
      : dx < 0
      ? (origin.x - x) * tDeltaX
      : Infinity;
  let tMaxY =
    dy > 0
      ? (y + 1 - origin.y) * tDeltaY
      : dy < 0
      ? (origin.y - y) * tDeltaY
      : Infinity;
  let tMaxZ =
    dz > 0
      ? (z + 1 - origin.z) * tDeltaZ
      : dz < 0
      ? (origin.z - z) * tDeltaZ
      : Infinity;

  let normal = [0, 0, 0];
  let dist = 0;

  // Periksa voxel tempat origin berada (lewati udara & air agar bisa bidik dasar danau)
  const startId = world.getBlock(x, y, z);
  if (startId !== BLOCK_IDS.AIR && !isLiquid(startId)) {
    return { x, y, z, normal, distance: 0 };
  }

  while (dist <= maxDistance) {
    if (tMaxX < tMaxY) {
      if (tMaxX < tMaxZ) {
        dist = tMaxX;
        x += stepX;
        tMaxX += tDeltaX;
        normal = [-stepX, 0, 0];
      } else {
        dist = tMaxZ;
        z += stepZ;
        tMaxZ += tDeltaZ;
        normal = [0, 0, -stepZ];
      }
    } else {
      if (tMaxY < tMaxZ) {
        dist = tMaxY;
        y += stepY;
        tMaxY += tDeltaY;
        normal = [0, -stepY, 0];
      } else {
        dist = tMaxZ;
        z += stepZ;
        tMaxZ += tDeltaZ;
        normal = [0, 0, -stepZ];
      }
    }

    if (dist > maxDistance) break;

    const hitId = world.getBlock(x, y, z);
    if (hitId !== BLOCK_IDS.AIR && !isLiquid(hitId)) {
      return { x, y, z, normal, distance: dist };
    }
  }

  return null;
}

export function createBlockHighlight() {
  const boxGeo = new THREE.BoxGeometry(1.004, 1.004, 1.004);
  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  boxGeo.dispose();

  const material = new THREE.LineBasicMaterial({
    color: 0x111111,
    transparent: true,
    opacity: 0.85,
  });

  const line = new THREE.LineSegments(edgesGeo, material);
  line.name = 'block_highlight';
  line.visible = false;
  line.renderOrder = 3;
  return line;
}

export function updateHighlight(highlightMesh, hit) {
  if (!hit) {
    highlightMesh.visible = false;
    return;
  }
  highlightMesh.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  highlightMesh.visible = true;
}
