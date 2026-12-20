import * as THREE from 'three';
import { WORLD_HEIGHT, MAX_DT } from '../core/constants.js';
import { BLOCK_IDS } from './BlockRegistry.js';
import { getAtlasTexture, getTileUVs } from '../textures/TextureAtlas.js';

const BLAST_RADIUS = 2.6;
const DEFAULT_FUSE = 1.8;
const CHAIN_FUSE = 0.35;
const PARTICLE_LIFE = 0.65;
const PARTICLE_GRAVITY = 16.0;

function createTNTEntityMesh(atlasTexture) {
  const geo = new THREE.BoxGeometry(1, 1, 1);
  // Set UV per sisi menggunakan tile TNT (side=21, top/bottom=22)
  const sideUV = getTileUVs(21);
  const topUV = getTileUVs(22);
  const uvAttr = geo.attributes.uv;

  // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z (masing-masing 4 vertex)
  for (let f = 0; f < 6; f++) {
    const u = f === 2 || f === 3 ? topUV : sideUV;
    const base = f * 4;
    uvAttr.setXY(base, u.u0, u.v0);
    uvAttr.setXY(base + 1, u.u1, u.v0);
    uvAttr.setXY(base + 2, u.u0, u.v1);
    uvAttr.setXY(base + 3, u.u1, u.v1);
  }
  uvAttr.needsUpdate = true;

  const mat = new THREE.MeshBasicMaterial({
    map: atlasTexture,
    color: 0xffffff,
  });
  return { mesh: new THREE.Mesh(geo, mat), mat, geo };
}

export class TNTManager {
  constructor(scene, world, callbacks = {}) {
    this.scene = scene;
    this.world = world;
    this.callbacks = callbacks;

    this.atlasTexture = getAtlasTexture();
    this.group = new THREE.Group();
    this.group.name = 'tnt_entities';
    this.scene.add(this.group);

    this.active = [];
    this.particles = [];
    this.particleGeo = new THREE.BoxGeometry(0.24, 0.24, 0.24);
  }

  getActiveCount() {
    return this.active.length;
  }

  ignite(x, y, z, fuseSec = DEFAULT_FUSE, silent = false) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.world.inBounds(ix, iy, iz)) return false;

    const prevId = this.world.getBlock(ix, iy, iz);
    if (prevId !== BLOCK_IDS.TNT) return false;

    this.world.setBlock(ix, iy, iz, BLOCK_IDS.AIR);

    const { mesh, mat, geo } = createTNTEntityMesh(this.atlasTexture);
    mesh.position.set(ix + 0.5, iy + 0.5, iz + 0.5);
    this.group.add(mesh);

    this.active.push({
      x: ix,
      y: iy,
      z: iz,
      timer: fuseSec,
      elapsed: 0,
      mesh,
      mat,
      geo,
    });

    if (!silent && this.callbacks.onIgnite) {
      this.callbacks.onIgnite({ x: ix, y: iy, z: iz });
    }
    return true;
  }

  _spawnExplosionParticles(cx, cy, cz) {
    const colors = [0xffedd5, 0xf97316, 0xef4444, 0x334155, 0x1e293b];
    for (let i = 0; i < 24; i++) {
      const col = colors[i % colors.length];
      const mat = new THREE.MeshBasicMaterial({ color: col });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(
        cx + (Math.random() - 0.5) * 0.9,
        cy + (Math.random() - 0.5) * 0.9,
        cz + (Math.random() - 0.5) * 0.9
      );
      this.group.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 9.5,
        vy: 3.0 + Math.random() * 6.5,
        vz: (Math.random() - 0.5) * 9.5,
        age: 0,
      });
    }
  }

  _detonate(entry) {
    const { x: cx, y: cy, z: cz } = entry;
    this.group.remove(entry.mesh);
    entry.geo.dispose();
    entry.mat.dispose();

    const r = Math.ceil(BLAST_RADIUS);
    const changes = [{ x: cx, y: cy, z: cz, prevId: BLOCK_IDS.TNT, nextId: BLOCK_IDS.AIR }];

    for (let dy = -r; dy <= r; dy++) {
      for (let dz = -r; dz <= r; dz++) {
        for (let dx = -r; dx <= r; dx++) {
          if (dx === 0 && dy === 0 && dz === 0) continue;
          const dist = Math.hypot(dx, dy, dz);
          if (dist > BLAST_RADIUS) continue;

          const tx = cx + dx;
          const ty = cy + dy;
          const tz = cz + dz;
          if (!this.world.inBounds(tx, ty, tz) || ty <= 0 || ty >= WORLD_HEIGHT) continue;

          const id = this.world.getBlock(tx, ty, tz);
          if (id === BLOCK_IDS.AIR || id === BLOCK_IDS.OBSIDIAN) continue;

          // Reaksi berantai jika ada TNT lain di sekitar ledakan
          if (id === BLOCK_IDS.TNT) {
            this.ignite(tx, ty, tz, CHAIN_FUSE, true);
            continue;
          }

          this.world.setBlock(tx, ty, tz, BLOCK_IDS.AIR);
          changes.push({ x: tx, y: ty, z: tz, prevId: id, nextId: BLOCK_IDS.AIR });
        }
      }
    }

    this._spawnExplosionParticles(cx + 0.5, cy + 0.5, cz + 0.5);

    if (this.callbacks.onExplode) {
      this.callbacks.onExplode({ x: cx, y: cy, z: cz, changes });
    }
  }

  update(rawDt) {
    const dt = Math.min(rawDt, MAX_DT);

    for (let i = this.active.length - 1; i >= 0; i--) {
      const e = this.active[i];
      e.timer -= dt;
      e.elapsed += dt;

      // Efek kedip merah-putih & membesar menjelang ledakan
      const flash = Math.sin(e.elapsed * (12 + (DEFAULT_FUSE - Math.max(0, e.timer)) * 18)) > 0;
      e.mat.color.setHex(flash ? 0xffffff : 0xff7b7b);
      const pulse = 1.0 + 0.08 * Math.abs(Math.sin(e.elapsed * 14));
      e.mesh.scale.setScalar(pulse);

      if (e.timer <= 0) {
        this.active.splice(i, 1);
        this._detonate(e);
      }
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= PARTICLE_LIFE) {
        this.group.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }
      p.vy -= PARTICLE_GRAVITY * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      const scale = Math.max(0.01, 1 - p.age / PARTICLE_LIFE);
      p.mesh.scale.setScalar(scale);
    }
  }

  clear() {
    for (const e of this.active) {
      this.group.remove(e.mesh);
      e.geo.dispose();
      e.mat.dispose();
    }
    this.active = [];
    for (const p of this.particles) {
      this.group.remove(p.mesh);
      p.mat.dispose();
    }
    this.particles = [];
  }
}
