import * as THREE from 'three';
import { BLOCK_IDS, isSolid } from './BlockRegistry.js';

function buildCabin() {
  const blocks = [];
  // Lantai papan 5x5
  for (let dz = 0; dz < 5; dz++) {
    for (let dx = 0; dx < 5; dx++) {
      blocks.push({ dx, dy: 0, dz, blockId: BLOCK_IDS.PLANKS });
    }
  }
  // Dinding setinggi 2 blok (dy=1..2)
  for (let dy = 1; dy <= 2; dy++) {
    for (let dz = 0; dz < 5; dz++) {
      for (let dx = 0; dx < 5; dx++) {
        const edgeX = dx === 0 || dx === 4;
        const edgeZ = dz === 0 || dz === 4;
        if (!edgeX && !edgeZ) continue;
        // Pintu terbuka di depan tengah
        if (dz === 4 && dx === 2) {
          blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.AIR });
          continue;
        }
        // Pilar kayu di sudut
        if (edgeX && edgeZ) {
          blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.WOOD });
          continue;
        }
        // Jendela kaca di 3 sisi
        if (
          dy === 2 &&
          ((dz === 0 && dx === 2) ||
            (dx === 0 && dz === 2) ||
            (dx === 4 && dz === 2))
        ) {
          blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.GLASS });
          continue;
        }
        blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.PLANKS });
      }
    }
  }
  // Atap papan 5x5 (dy=3)
  for (let dz = 0; dz < 5; dz++) {
    for (let dx = 0; dx < 5; dx++) {
      blocks.push({ dx, dy: 3, dz, blockId: BLOCK_IDS.PLANKS });
    }
  }
  // Dekorasi rak buku & lampu gantung di dalam
  blocks.push({ dx: 1, dy: 1, dz: 1, blockId: BLOCK_IDS.BOOKSHELF });
  blocks.push({ dx: 3, dy: 1, dz: 1, blockId: BLOCK_IDS.BOOKSHELF });
  blocks.push({ dx: 2, dy: 2, dz: 2, blockId: BLOCK_IDS.LAMP });

  return {
    id: 'cabin',
    name: 'Pondok Kayu',
    icon: '🏠',
    desc: 'Pilar kayu, jendela kaca, rak buku & lampu',
    size: [5, 4, 5],
    blocks,
  };
}

function buildTower() {
  const blocks = [];
  for (let dy = 0; dy <= 5; dy++) {
    for (let dz = 0; dz < 4; dz++) {
      for (let dx = 0; dx < 4; dx++) {
        const edge = dx === 0 || dx === 3 || dz === 0 || dz === 3;
        if (!edge) continue;
        // Pintu masuk di bawah
        if (dy <= 1 && dz === 3 && dx === 1) {
          blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.AIR });
          continue;
        }
        // Jendela kaca tinggi
        if (dy === 3 && ((dx === 1 && dz === 0) || (dx === 2 && dz === 3) || (dx === 0 && dz === 1) || (dx === 3 && dz === 2))) {
          blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.GLASS });
          continue;
        }
        const id = dy === 2 || dy === 5 ? BLOCK_IDS.BRICK : BLOCK_IDS.COBBLESTONE;
        blocks.push({ dx, dy, dz, blockId: id });
      }
    }
  }
  // Lantai atas + mercusuar lampu di tengah
  for (let dz = 1; dz <= 2; dz++) {
    for (let dx = 1; dx <= 2; dx++) {
      blocks.push({ dx, dy: 4, dz, blockId: BLOCK_IDS.STONE });
    }
  }
  blocks.push({ dx: 1, dy: 5, dz: 1, blockId: BLOCK_IDS.LAMP });
  blocks.push({ dx: 2, dy: 5, dz: 2, blockId: BLOCK_IDS.LAMP });
  // Benteng bergerigi (dy=6)
  const crenels = [
    [0, 0], [3, 0], [0, 3], [3, 3],
    [2, 0], [1, 3],
  ];
  for (const [dx, dz] of crenels) {
    blocks.push({ dx, dy: 6, dz, blockId: BLOCK_IDS.COBBLESTONE });
  }

  return {
    id: 'tower',
    name: 'Menara Batu',
    icon: '🏰',
    desc: 'Menara batu bulat & bata dengan lentera atas',
    size: [4, 7, 4],
    blocks,
  };
}

function buildOakTree() {
  const blocks = [];
  // Batang kayu setinggi 4 blok
  for (let dy = 0; dy <= 3; dy++) {
    blocks.push({ dx: 2, dy, dz: 2, blockId: BLOCK_IDS.WOOD });
  }
  // Kanopi lebar 5x5 (dy=3..4)
  for (let dy = 3; dy <= 4; dy++) {
    for (let dz = 0; dz < 5; dz++) {
      for (let dx = 0; dx < 5; dx++) {
        const corner = (dx === 0 || dx === 4) && (dz === 0 || dz === 4);
        if (dy === 4 && corner) continue;
        if (dx === 2 && dz === 2 && dy === 3) continue;
        blocks.push({ dx, dy, dz, blockId: BLOCK_IDS.LEAVES });
      }
    }
  }
  // Puncak daun 3x3 + titik atas
  for (let dz = 1; dz <= 3; dz++) {
    for (let dx = 1; dx <= 3; dx++) {
      blocks.push({ dx, dy: 5, dz, blockId: BLOCK_IDS.LEAVES });
    }
  }

  return {
    id: 'oak_tree',
    name: 'Pohon Besar',
    icon: '🌳',
    desc: 'Batang kayu kokoh dengan kanopi daun rindang',
    size: [5, 6, 5],
    blocks,
  };
}

function buildFountain() {
  const blocks = [];
  for (let dz = 0; dz < 5; dz++) {
    for (let dx = 0; dx < 5; dx++) {
      const edge = dx === 0 || dx === 4 || dz === 0 || dz === 4;
      if (edge) {
        blocks.push({ dx, dy: 0, dz, blockId: BLOCK_IDS.COBBLESTONE });
      } else {
        blocks.push({ dx, dy: 0, dz, blockId: BLOCK_IDS.WATER });
      }
    }
  }
  // Pilar batu + lampu di tengah kolam
  blocks.push({ dx: 2, dy: 0, dz: 2, blockId: BLOCK_IDS.STONE });
  blocks.push({ dx: 2, dy: 1, dz: 2, blockId: BLOCK_IDS.STONE });
  blocks.push({ dx: 2, dy: 2, dz: 2, blockId: BLOCK_IDS.LAMP });

  return {
    id: 'fountain',
    name: 'Kolam Lentera',
    icon: '⛲',
    desc: 'Kolam air batu bulat dengan pilar cahaya tengah',
    size: [5, 3, 5],
    blocks,
  };
}

function buildPortalBlueprint() {
  const blocks = [];
  for (let dy = 0; dy < 5; dy++) {
    for (let dx = 0; dx < 4; dx++) {
      const edge = dx === 0 || dx === 3 || dy === 0 || dy === 4;
      blocks.push({
        dx,
        dy,
        dz: 0,
        blockId: edge ? BLOCK_IDS.OBSIDIAN : BLOCK_IDS.PORTAL,
      });
    }
  }
  return {
    id: 'portal_gate',
    name: 'Portal Dimensi',
    icon: '🌀',
    desc: 'Gerbang Obsidian bercahaya untuk teleportasi',
    size: [4, 5, 1],
    blocks,
  };
}

export const BLUEPRINTS = [
  buildCabin(),
  buildTower(),
  buildOakTree(),
  buildFountain(),
  buildPortalBlueprint(),
];

export function getBlueprintById(id) {
  return BLUEPRINTS.find((bp) => bp.id === id) || null;
}

export function computeBlueprintOrigin(blueprint, target) {
  if (!blueprint || !target) return null;
  const [w, , d] = blueprint.size;
  const tx = target.x + target.normal[0];
  const ty = target.y + target.normal[1];
  const tz = target.z + target.normal[2];
  return {
    x: tx - Math.floor(w / 2),
    y: ty,
    z: tz - Math.floor(d / 2),
  };
}

export function stampBlueprint(world, blueprint, target, player) {
  const origin = computeBlueprintOrigin(blueprint, target);
  if (!origin) return { changes: [], placedCount: 0 };

  const changes = [];
  let placedCount = 0;

  for (const b of blueprint.blocks) {
    const x = origin.x + b.dx;
    const y = origin.y + b.dy;
    const z = origin.z + b.dz;
    if (!world.inBounds(x, y, z)) continue;
    if (isSolid(b.blockId) && player.intersectsBlock(x, y, z)) continue;

    const prevId = world.getBlock(x, y, z);
    if (prevId === b.blockId) continue;

    world.setBlock(x, y, z, b.blockId);
    changes.push({ x, y, z, prevId, nextId: b.blockId });
    if (b.blockId !== BLOCK_IDS.AIR) placedCount++;
  }

  return { changes, placedCount };
}

export function createBlueprintPreview() {
  const group = new THREE.Group();
  group.name = 'blueprint_preview';
  group.visible = false;

  const boxGeo = new THREE.BoxGeometry(1, 1, 1);
  const fillMat = new THREE.MeshBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.16,
    depthWrite: false,
    side: THREE.DoubleSide,
  });
  const fillMesh = new THREE.Mesh(boxGeo, fillMat);
  fillMesh.renderOrder = 3;

  const edgesGeo = new THREE.EdgesGeometry(boxGeo);
  const lineMat = new THREE.LineBasicMaterial({
    color: 0x4ade80,
    transparent: true,
    opacity: 0.9,
  });
  const wireMesh = new THREE.LineSegments(edgesGeo, lineMat);
  wireMesh.renderOrder = 4;

  group.add(fillMesh);
  group.add(wireMesh);
  return group;
}

export function updateBlueprintPreview(preview, blueprint, target) {
  if (!preview || !blueprint || !target) {
    if (preview) preview.visible = false;
    return;
  }
  const origin = computeBlueprintOrigin(blueprint, target);
  const [w, h, d] = blueprint.size;
  preview.position.set(origin.x + w / 2, origin.y + h / 2, origin.z + d / 2);
  preview.scale.set(w + 0.04, h + 0.04, d + 0.04);
  preview.visible = true;
}
