import * as THREE from 'three';
import { MAX_DT } from '../core/constants.js';
import { BLOCK_IDS, getBlockDef } from '../world/BlockRegistry.js';

const CRACK_SIZE = 16;
const CRACK_STAGES = 8;
const BREAK_COOLDOWN = 0.12;
const PARTICLE_COUNT = 10;
const PARTICLE_LIFE = 0.42;
const PARTICLE_GRAVITY = 18.0;

// Koordinat piksel garis retakan yang berkembang bertahap (stage 0..7)
// Setiap entri adalah array piksel [x, y] yang ditambahkan secara kumulatif.
const CRACK_PATHS = [
  // Stage 0: retakan kecil di tengah
  [
    [7, 7], [8, 7], [7, 8], [8, 8],
  ],
  // Stage 1: mulai menjalar ke atas & bawah
  [
    [7, 6], [6, 6], [8, 9], [9, 9],
  ],
  // Stage 2: cabang ke kiri & kanan
  [
    [6, 7], [5, 8], [9, 7], [10, 6], [6, 5],
  ],
  // Stage 3: retakan menengah ke 4 arah
  [
    [5, 5], [4, 4], [10, 5], [11, 5], [9, 10], [10, 11], [5, 9], [4, 10],
  ],
  // Stage 4: semakin lebar dan dalam
  [
    [7, 4], [7, 3], [8, 11], [8, 12], [4, 8], [3, 8], [11, 7], [12, 8],
    [6, 8], [8, 6], [9, 8],
  ],
  // Stage 5: cabang sekunder menyebar mendekati tepi
  [
    [4, 3], [3, 2], [11, 4], [12, 3], [10, 12], [11, 13], [4, 11], [3, 12],
    [7, 2], [8, 13], [2, 8], [13, 8],
  ],
  // Stage 6: hampir pecah seluruhnya
  [
    [2, 3], [1, 2], [13, 2], [14, 1], [12, 13], [13, 14], [2, 12], [1, 13],
    [5, 2], [6, 1], [10, 3], [9, 2], [13, 6], [14, 6], [12, 10], [13, 11],
    [2, 6], [1, 5], [6, 12], [5, 13],
  ],
  // Stage 7: jaring laba-laba retak penuh
  [
    [0, 1], [15, 1], [14, 14], [0, 14],
    [6, 0], [9, 1], [15, 6], [14, 10],
    [9, 14], [5, 15], [0, 9], [1, 4],
    [5, 6], [10, 8], [6, 10], [9, 5],
    [3, 5], [12, 4], [11, 10], [4, 12],
    [7, 1], [8, 14], [1, 7], [14, 7],
  ],
];

function buildCrackTextures() {
  const textures = [];

  for (let stage = 0; stage < CRACK_STAGES; stage++) {
    const canvas = document.createElement('canvas');
    canvas.width = CRACK_SIZE;
    canvas.height = CRACK_SIZE;
    const ctx = canvas.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    ctx.clearRect(0, 0, CRACK_SIZE, CRACK_SIZE);

    const highlightAlpha = 0.18 + (stage / CRACK_STAGES) * 0.12;
    const darkAlpha = 0.72 + (stage / CRACK_STAGES) * 0.24;

    // Gambar sedikit highlight terang di sebelah retakan agar kontras di blok gelap maupun terang
    ctx.fillStyle = `rgba(255, 255, 255, ${highlightAlpha.toFixed(2)})`;
    for (let s = 0; s <= stage; s++) {
      for (const [px, py] of CRACK_PATHS[s]) {
        if (px + 1 < CRACK_SIZE) ctx.fillRect(px + 1, py, 1, 1);
        if (py + 1 < CRACK_SIZE) ctx.fillRect(px, py + 1, 1, 1);
      }
    }

    // Gambar piksel retakan gelap utama
    ctx.fillStyle = `rgba(10, 10, 10, ${darkAlpha.toFixed(2)})`;
    for (let s = 0; s <= stage; s++) {
      for (const [px, py] of CRACK_PATHS[s]) {
        ctx.fillRect(px, py, 1, 1);
      }
    }

    const texture = new THREE.CanvasTexture(canvas);
    texture.magFilter = THREE.NearestFilter;
    texture.minFilter = THREE.NearestFilter;
    texture.generateMipmaps = false;
    texture.colorSpace = THREE.SRGBColorSpace;
    texture.needsUpdate = true;
    textures.push(texture);
  }

  return textures;
}

export class BlockBreaker {
  constructor(world, callbacks = {}) {
    this.world = world;
    this.callbacks = callbacks;
    this.group = new THREE.Group();
    this.group.name = 'block_breaker';

    this.stageTextures = buildCrackTextures();

    const crackGeo = new THREE.BoxGeometry(1.002, 1.002, 1.002);
    this.crackMaterial = new THREE.MeshBasicMaterial({
      map: this.stageTextures[0],
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
    });
    this.crackMesh = new THREE.Mesh(crackGeo, this.crackMaterial);
    this.crackMesh.name = 'crack_overlay';
    this.crackMesh.visible = false;
    this.crackMesh.renderOrder = 2;
    this.group.add(this.crackMesh);

    this.particleGeo = new THREE.BoxGeometry(0.14, 0.14, 0.14);
    this.particlesGroup = new THREE.Group();
    this.particlesGroup.name = 'break_particles';
    this.group.add(this.particlesGroup);
    this.particles = [];

    this.target = null;
    this.elapsed = 0;
    this.duration = 0;
    this.stage = -1;
    this.progress = 0;
    this.cooldown = 0;
  }

  reset() {
    this.target = null;
    this.elapsed = 0;
    this.duration = 0;
    this.stage = -1;
    this.progress = 0;
    this.crackMesh.visible = false;
  }

  _spawnParticles(x, y, z, hexColor) {
    const color = new THREE.Color(hexColor);
    const cx = x + 0.5;
    const cy = y + 0.5;
    const cz = z + 0.5;

    for (let i = 0; i < PARTICLE_COUNT; i++) {
      const mat = new THREE.MeshLambertMaterial({ color });
      const mesh = new THREE.Mesh(this.particleGeo, mat);
      mesh.position.set(
        cx + (Math.random() - 0.5) * 0.72,
        cy + (Math.random() - 0.5) * 0.72,
        cz + (Math.random() - 0.5) * 0.72
      );
      mesh.rotation.set(
        Math.random() * Math.PI,
        Math.random() * Math.PI,
        Math.random() * Math.PI
      );

      this.particlesGroup.add(mesh);
      this.particles.push({
        mesh,
        mat,
        vx: (Math.random() - 0.5) * 3.8,
        vy: 1.6 + Math.random() * 2.8,
        vz: (Math.random() - 0.5) * 3.8,
        rx: (Math.random() - 0.5) * 8,
        ry: (Math.random() - 0.5) * 8,
        age: 0,
      });
    }
  }

  _updateParticles(dt) {
    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.age += dt;
      if (p.age >= PARTICLE_LIFE) {
        this.particlesGroup.remove(p.mesh);
        p.mat.dispose();
        this.particles.splice(i, 1);
        continue;
      }

      p.vy -= PARTICLE_GRAVITY * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      p.mesh.rotation.x += p.rx * dt;
      p.mesh.rotation.y += p.ry * dt;

      const scale = Math.max(0.01, 1 - p.age / PARTICLE_LIFE);
      p.mesh.scale.setScalar(scale);
    }
  }

  update(rawDt, isHoldingBreak, target) {
    const dt = Math.min(rawDt, MAX_DT);
    this._updateParticles(dt);

    if (this.cooldown > 0) {
      this.cooldown = Math.max(0, this.cooldown - dt);
      if (this.target) this.reset();
      return { active: false, progress: 0, stage: -1, broken: false };
    }

    if (!isHoldingBreak || !target) {
      if (this.target || this.crackMesh.visible) this.reset();
      return { active: false, progress: 0, stage: -1, broken: false };
    }

    const blockId = this.world.getBlock(target.x, target.y, target.z);
    if (blockId === BLOCK_IDS.AIR) {
      this.reset();
      return { active: false, progress: 0, stage: -1, broken: false };
    }

    const blockDef = getBlockDef(blockId);
    const sameTarget =
      this.target &&
      this.target.x === target.x &&
      this.target.y === target.y &&
      this.target.z === target.z;

    if (!sameTarget) {
      this.target = { x: target.x, y: target.y, z: target.z };
      this.elapsed = 0;
      this.duration = Math.max(0.05, blockDef.breakTime || 0.5);
      this.stage = -1;
    }

    this.elapsed += dt;
    this.progress = Math.min(this.elapsed / this.duration, 1);

    const newStage = Math.min(CRACK_STAGES - 1, Math.floor(this.progress * CRACK_STAGES));
    if (newStage !== this.stage) {
      this.stage = newStage;
      this.crackMaterial.map = this.stageTextures[this.stage];
      this.crackMaterial.needsUpdate = true;
      if (this.callbacks.onCrackStage) {
        this.callbacks.onCrackStage(blockId, newStage);
      }
    }

    this.crackMesh.position.set(target.x + 0.5, target.y + 0.5, target.z + 0.5);
    this.crackMesh.visible = true;

    if (this.elapsed >= this.duration) {
      const bx = target.x;
      const by = target.y;
      const bz = target.z;
      this.world.setBlock(bx, by, bz, BLOCK_IDS.AIR);
      this._spawnParticles(bx, by, bz, blockDef.particleColor || '#ffffff');
      if (this.callbacks.onBreak) {
        this.callbacks.onBreak(blockId, { x: bx, y: by, z: bz });
      }
      this.reset();
      this.cooldown = BREAK_COOLDOWN;
      return { active: false, progress: 0, stage: -1, broken: true };
    }

    return {
      active: true,
      progress: this.progress,
      stage: this.stage,
      broken: false,
    };
  }

  getDebugState() {
    return {
      active: this.target !== null,
      progress: Number(this.progress.toFixed(3)),
      stage: this.stage,
      duration: this.duration,
      target: this.target ? { ...this.target } : null,
      activeParticles: this.particles.length,
    };
  }

  dispose() {
    this.crackMesh.geometry.dispose();
    this.crackMaterial.dispose();
    for (const tex of this.stageTextures) {
      tex.dispose();
    }
    this.particleGeo.dispose();
    for (const p of this.particles) {
      this.particlesGroup.remove(p.mesh);
      p.mat.dispose();
    }
    this.particles = [];
  }
}
