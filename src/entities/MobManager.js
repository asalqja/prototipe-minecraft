import * as THREE from 'three';
import {
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  SEA_LEVEL,
  MAX_DT,
} from '../core/constants.js';
import { BLOCK_IDS, isSolid, isLiquid } from '../world/BlockRegistry.js';

const MOB_GRAVITY = 18.0;

function makeBox(w, h, d, mat, x = 0, y = 0, z = 0) {
  const geo = new THREE.BoxGeometry(w, h, d);
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(x, y, z);
  return mesh;
}

function makeLegPivot(w, h, d, mat, x, y, z) {
  const pivot = new THREE.Group();
  pivot.position.set(x, y, z);
  const mesh = makeBox(w, h, d, mat, 0, -h / 2, 0);
  pivot.add(mesh);
  return pivot;
}

function createSheepMesh(mats) {
  const group = new THREE.Group();
  // Badan wol putih
  group.add(makeBox(0.68, 0.56, 0.92, mats.wool, 0, 0.62, 0));
  // Kepala krem + mata
  const head = new THREE.Group();
  head.position.set(0, 0.78, 0.52);
  head.add(makeBox(0.42, 0.40, 0.42, mats.sheepSkin, 0, 0, 0.14));
  head.add(makeBox(0.44, 0.16, 0.44, mats.wool, 0, 0.18, 0.12));
  head.add(makeBox(0.07, 0.07, 0.04, mats.eye, -0.11, 0.02, 0.35));
  head.add(makeBox(0.07, 0.07, 0.04, mats.eye, 0.11, 0.02, 0.35));
  group.add(head);

  const legs = [
    makeLegPivot(0.18, 0.36, 0.18, mats.hoof, -0.2, 0.36, 0.28),
    makeLegPivot(0.18, 0.36, 0.18, mats.hoof, 0.2, 0.36, 0.28),
    makeLegPivot(0.18, 0.36, 0.18, mats.hoof, -0.2, 0.36, -0.28),
    makeLegPivot(0.18, 0.36, 0.18, mats.hoof, 0.2, 0.36, -0.28),
  ];
  legs.forEach((l) => group.add(l));
  return { group, head, legs, wings: [] };
}

function createChickenMesh(mats) {
  const group = new THREE.Group();
  // Badan kecil putih
  group.add(makeBox(0.38, 0.36, 0.46, mats.wool, 0, 0.42, 0));
  // Kepala + paruh oranye + jengger merah
  const head = new THREE.Group();
  head.position.set(0, 0.62, 0.22);
  head.add(makeBox(0.26, 0.30, 0.26, mats.wool, 0, 0.04, 0.04));
  head.add(makeBox(0.14, 0.08, 0.14, mats.beak, 0, 0.0, 0.20));
  head.add(makeBox(0.08, 0.10, 0.08, mats.wattle, 0, -0.07, 0.18));
  head.add(makeBox(0.04, 0.04, 0.03, mats.eye, -0.08, 0.08, 0.17));
  head.add(makeBox(0.04, 0.04, 0.03, mats.eye, 0.08, 0.08, 0.17));
  group.add(head);

  const wings = [
    makeBox(0.08, 0.22, 0.32, mats.woolDark, -0.23, 0.44, 0),
    makeBox(0.08, 0.22, 0.32, mats.woolDark, 0.23, 0.44, 0),
  ];
  wings.forEach((w) => group.add(w));

  const legs = [
    makeLegPivot(0.07, 0.24, 0.07, mats.beak, -0.1, 0.24, 0),
    makeLegPivot(0.07, 0.24, 0.07, mats.beak, 0.1, 0.24, 0),
  ];
  legs.forEach((l) => group.add(l));
  return { group, head, legs, wings };
}

function createPigMesh(mats) {
  const group = new THREE.Group();
  // Badan pink
  group.add(makeBox(0.64, 0.50, 0.88, mats.pig, 0, 0.52, 0));
  // Kepala + moncong
  const head = new THREE.Group();
  head.position.set(0, 0.60, 0.46);
  head.add(makeBox(0.46, 0.44, 0.44, mats.pig, 0, 0, 0.14));
  head.add(makeBox(0.24, 0.16, 0.10, mats.pigSnout, 0, -0.06, 0.38));
  head.add(makeBox(0.06, 0.06, 0.04, mats.eye, -0.14, 0.06, 0.36));
  head.add(makeBox(0.06, 0.06, 0.04, mats.eye, 0.14, 0.06, 0.36));
  group.add(head);

  const legs = [
    makeLegPivot(0.18, 0.28, 0.18, mats.pigDark, -0.2, 0.28, 0.28),
    makeLegPivot(0.18, 0.28, 0.18, mats.pigDark, 0.2, 0.28, 0.28),
    makeLegPivot(0.18, 0.28, 0.18, mats.pigDark, -0.2, 0.28, -0.28),
    makeLegPivot(0.18, 0.28, 0.18, mats.pigDark, 0.2, 0.28, -0.28),
  ];
  legs.forEach((l) => group.add(l));
  return { group, head, legs, wings: [] };
}

export class MobManager {
  constructor(scene, world) {
    this.scene = scene;
    this.world = world;
    this.group = new THREE.Group();
    this.group.name = 'voxel_mobs';
    this.scene.add(this.group);

    this.mats = {
      wool: new THREE.MeshLambertMaterial({ color: 0xf4f4f0 }),
      woolDark: new THREE.MeshLambertMaterial({ color: 0xe2e2dc }),
      sheepSkin: new THREE.MeshLambertMaterial({ color: 0xd9b89c }),
      hoof: new THREE.MeshLambertMaterial({ color: 0x5c4636 }),
      eye: new THREE.MeshBasicMaterial({ color: 0x18181b }),
      beak: new THREE.MeshLambertMaterial({ color: 0xf59e0b }),
      wattle: new THREE.MeshLambertMaterial({ color: 0xdc2626 }),
      pig: new THREE.MeshLambertMaterial({ color: 0xf29cb0 }),
      pigDark: new THREE.MeshLambertMaterial({ color: 0xd97d93 }),
      pigSnout: new THREE.MeshLambertMaterial({ color: 0xf7b2c2 }),
    };

    this.mobs = [];
    this.respawnAll();
  }

  _findDrySpot(preferX, preferZ) {
    for (let r = 0; r <= 18; r++) {
      for (let dz = -r; dz <= r; dz += Math.max(1, r)) {
        for (let dx = -r; dx <= r; dx += Math.max(1, r)) {
          const x = Math.floor(preferX + dx);
          const z = Math.floor(preferZ + dz);
          if (x < 4 || x >= WORLD_SIZE_X - 4 || z < 4 || z >= WORLD_SIZE_Z - 4) continue;
          const { y, blockId } = this.world.getSurfaceColumnInfo(x, z);
          if (y > SEA_LEVEL && !isLiquid(blockId) && blockId === BLOCK_IDS.GRASS) {
            return { x: x + 0.5, y: y + 1, z: z + 0.5 };
          }
        }
      }
    }
    return null;
  }

  respawnAll() {
    for (const m of this.mobs) {
      this.group.remove(m.mesh.group);
    }
    this.mobs = [];

    const specs = [
      { type: 'sheep', x: 26, z: 24 },
      { type: 'sheep', x: 40, z: 36 },
      { type: 'sheep', x: 22, z: 42 },
      { type: 'chicken', x: 38, z: 26 },
      { type: 'chicken', x: 28, z: 38 },
      { type: 'chicken', x: 46, z: 20 },
      { type: 'pig', x: 20, z: 18 },
      { type: 'pig', x: 44, z: 44 },
    ];

    for (const spec of specs) {
      const spot = this._findDrySpot(spec.x, spec.z);
      if (!spot) continue;

      const mesh =
        spec.type === 'sheep'
          ? createSheepMesh(this.mats)
          : spec.type === 'chicken'
          ? createChickenMesh(this.mats)
          : createPigMesh(this.mats);

      mesh.group.position.set(spot.x, spot.y, spot.z);
      const yaw = Math.random() * Math.PI * 2;
      mesh.group.rotation.y = yaw;
      this.group.add(mesh.group);

      this.mobs.push({
        type: spec.type,
        mesh,
        x: spot.x,
        y: spot.y,
        z: spot.z,
        vy: 0,
        yaw,
        onGround: true,
        state: Math.random() > 0.4 ? 'walk' : 'idle',
        timer: 1 + Math.random() * 2.5,
        speed: spec.type === 'chicken' ? 1.55 : spec.type === 'sheep' ? 1.1 : 1.25,
        animTime: Math.random() * 10,
      });
    }
  }

  getCount() {
    return this.mobs.length;
  }

  update(rawDt) {
    const dt = Math.min(rawDt, MAX_DT);

    for (const m of this.mobs) {
      m.timer -= dt;
      if (m.timer <= 0) {
        if (m.state === 'idle') {
          m.state = 'walk';
          m.yaw += (Math.random() - 0.5) * Math.PI * 1.4;
          m.timer = 2.0 + Math.random() * 2.6;
        } else {
          m.state = 'idle';
          m.timer = 1.4 + Math.random() * 2.4;
        }
      }

      if (m.state === 'walk') {
        const dirX = Math.sin(m.yaw);
        const dirZ = Math.cos(m.yaw);
        const nx = m.x + dirX * m.speed * dt;
        const nz = m.z + dirZ * m.speed * dt;

        // Cek batas pulau & hindari masuk air
        const outOfSafeBounds =
          nx < 3.5 || nx > WORLD_SIZE_X - 3.5 || nz < 3.5 || nz > WORLD_SIZE_Z - 3.5;
        const aheadCol = this.world.getSurfaceColumnInfo(nx, nz);
        const waterAhead = isLiquid(aheadCol.blockId) || isLiquid(this.world.getBlock(nx, m.y, nz));

        if (outOfSafeBounds || waterAhead) {
          m.yaw += Math.PI * (0.65 + Math.random() * 0.6);
          m.state = 'idle';
          m.timer = 0.8 + Math.random() * 1.0;
        } else {
          const blockedFoot = isSolid(this.world.getBlock(nx, m.y + 0.1, nz));
          const blockedHead = isSolid(this.world.getBlock(nx, m.y + 1.1, nz));
          if (!blockedFoot) {
            m.x = nx;
            m.z = nz;
          } else if (!blockedHead && m.onGround) {
            // Lompat kecil naik 1 blok
            m.vy = 6.0;
            m.onGround = false;
            m.x = nx;
            m.z = nz;
          } else {
            m.yaw += Math.PI * (0.5 + Math.random() * 0.8);
          }
        }
      }

      // Gravitasi & pijakan tanah
      m.vy -= MOB_GRAVITY * dt;
      let nextY = m.y + m.vy * dt;
      const groundBelow = this.world.getSurfaceColumnInfo(m.x, m.z);
      const supportY =
        groundBelow.y >= 0 && isSolid(groundBelow.blockId) && groundBelow.y + 1 <= m.y + 0.25
          ? groundBelow.y + 1
          : -1;

      if (m.vy <= 0 && supportY !== -1 && nextY <= supportY) {
        nextY = supportY;
        m.vy = 0;
        m.onGround = true;
      } else {
        m.onGround = false;
      }

      if (nextY < -4) {
        const rescue = this._findDrySpot(32, 32);
        if (rescue) {
          m.x = rescue.x;
          nextY = rescue.y;
          m.z = rescue.z;
          m.vy = 0;
        }
      }
      m.y = nextY;

      // Animasi ayunan kaki, sayap ayam, dan kepala
      m.animTime += dt * (m.state === 'walk' ? 7.5 : 1.6);
      const swing = m.state === 'walk' ? Math.sin(m.animTime) * 0.45 : 0;
      if (m.mesh.legs.length >= 2) {
        m.mesh.legs[0].rotation.x = swing;
        m.mesh.legs[1].rotation.x = -swing;
        if (m.mesh.legs.length === 4) {
          m.mesh.legs[2].rotation.x = -swing;
          m.mesh.legs[3].rotation.x = swing;
        }
      }
      if (m.mesh.wings.length === 2) {
        const flap = !m.onGround ? Math.sin(m.animTime * 2.5) * 0.55 : m.state === 'walk' ? 0.08 : 0.02;
        m.mesh.wings[0].rotation.z = flap;
        m.mesh.wings[1].rotation.z = -flap;
      }
      m.mesh.head.rotation.y = m.state === 'idle' ? Math.sin(m.animTime * 0.7) * 0.25 : 0;

      m.mesh.group.position.set(m.x, m.y, m.z);
      m.mesh.group.rotation.y = m.yaw;
    }
  }

  dispose() {
    for (const m of this.mobs) {
      this.group.remove(m.mesh.group);
    }
    this.mobs = [];
    Object.values(this.mats).forEach((mat) => mat.dispose());
    this.scene.remove(this.group);
  }
}
