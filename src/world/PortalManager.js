import { WORLD_SIZE_X, WORLD_SIZE_Z, WORLD_HEIGHT, SEA_LEVEL } from '../core/constants.js';
import { BLOCK_IDS, isSolid } from './BlockRegistry.js';

const TELEPORT_COOLDOWN_SEC = 2.4;

export class PortalManager {
  constructor(world, callbacks = {}) {
    this.world = world;
    this.callbacks = callbacks;
    this.cooldown = 0;
  }

  /**
   * Temukan kluster blok PORTAL yang terhubung (BFS sederhana).
   */
  findPortals() {
    const visited = new Set();
    const portals = [];
    const strideY = WORLD_SIZE_X * WORLD_SIZE_Z;

    const key = (x, y, z) => `${x},${y},${z}`;

    for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let z = 0; z < WORLD_SIZE_Z; z++) {
        for (let x = 0; x < WORLD_SIZE_X; x++) {
          if (this.world.data[x + z * WORLD_SIZE_X + y * strideY] !== BLOCK_IDS.PORTAL) {
            continue;
          }
          const k0 = key(x, y, z);
          if (visited.has(k0)) continue;

          // BFS kluster portal
          const queue = [[x, y, z]];
          visited.add(k0);
          let sumX = 0;
          let sumY = 0;
          let sumZ = 0;
          let minY = y;
          let count = 0;

          while (queue.length > 0) {
            const [cx, cy, cz] = queue.pop();
            sumX += cx;
            sumY += cy;
            sumZ += cz;
            if (cy < minY) minY = cy;
            count++;

            const dirs = [
              [1, 0, 0], [-1, 0, 0],
              [0, 1, 0], [0, -1, 0],
              [0, 0, 1], [0, 0, -1],
            ];
            for (const [dx, dy, dz] of dirs) {
              const nx = cx + dx;
              const ny = cy + dy;
              const nz = cz + dz;
              if (!this.world.inBounds(nx, ny, nz)) continue;
              const nk = key(nx, ny, nz);
              if (visited.has(nk)) continue;
              if (this.world.getBlock(nx, ny, nz) === BLOCK_IDS.PORTAL) {
                visited.add(nk);
                queue.push([nx, ny, nz]);
              }
            }
          }

          portals.push({
            x: sumX / count + 0.5,
            y: minY,
            z: sumZ / count + 0.5,
            count,
          });
        }
      }
    }

    return portals;
  }

  _findSafeExit(portal) {
    const offsets = [
      [0, 2.0], [0, -2.0], [2.0, 0], [-2.0, 0],
      [1.5, 1.8], [-1.5, -1.8],
    ];
    for (const [ox, oz] of offsets) {
      const ex = Math.floor(portal.x + ox) + 0.5;
      const ez = Math.floor(portal.z + oz) + 0.5;
      const ey = portal.y;
      if (!this.world.inBounds(ex, ey, ez)) continue;
      if (
        !isSolid(this.world.getBlock(ex, ey, ez)) &&
        !isSolid(this.world.getBlock(ex, ey + 1, ez))
      ) {
        return { x: ex, y: ey + 0.05, z: ez };
      }
    }
    return { x: portal.x, y: portal.y + 0.05, z: portal.z + 1.6 };
  }

  update(dt, player) {
    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      return false;
    }

    const footBlock = this.world.getBlock(
      player.position.x,
      player.position.y + 0.5,
      player.position.z
    );
    const chestBlock = this.world.getBlock(
      player.position.x,
      player.position.y + 1.1,
      player.position.z
    );
    if (footBlock !== BLOCK_IDS.PORTAL && chestBlock !== BLOCK_IDS.PORTAL) {
      return false;
    }

    const portals = this.findPortals();
    if (portals.length < 2) return false;

    // Cari kluster portal tempat pemain berdiri, lalu teleport ke kluster berikutnya
    let currentIdx = 0;
    let bestDist = Infinity;
    for (let i = 0; i < portals.length; i++) {
      const d = Math.hypot(
        portals[i].x - player.position.x,
        portals[i].y - player.position.y,
        portals[i].z - player.position.z
      );
      if (d < bestDist) {
        bestDist = d;
        currentIdx = i;
      }
    }

    const destPortal = portals[(currentIdx + 1) % portals.length];
    const destPos = this._findSafeExit(destPortal);
    player.applyState({
      x: destPos.x,
      y: destPos.y,
      z: destPos.z,
      yaw: player.yaw,
      pitch: player.pitch,
      isFlying: player.isFlying,
    });
    this.cooldown = TELEPORT_COOLDOWN_SEC;

    if (this.callbacks.onTeleport) {
      this.callbacks.onTeleport({
        toUnderground: destPos.y < SEA_LEVEL,
        destPos,
      });
    }
    return true;
  }
}
