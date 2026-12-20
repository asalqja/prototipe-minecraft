import * as THREE from 'three';
import {
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  WORLD_HEIGHT,
  CHUNK_SIZE,
} from '../core/constants.js';
import { BLOCK_IDS } from './BlockRegistry.js';
import { getAtlasTexture } from '../textures/TextureAtlas.js';
import { generateTerrain } from './TerrainGenerator.js';
import { buildChunkGeometry } from './ChunkMesher.js';

const MAX_LAMP_LIGHTS = 8;

/**
 * Shader injeksi ringan agar quad hasil Greedy Meshing dapat mengulang (tile)
 * sub-tekstur pada atlas tanpa bleeding antar tile.
 */
function applyGreedyAtlasShader(material) {
  material.customProgramCacheKey = () => 'voxel-greedy-atlas-v1';
  material.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
attribute vec4 aTileBounds;
varying vec4 vTileBounds;`
      )
      .replace(
        '#include <uv_vertex>',
        `#include <uv_vertex>
vTileBounds = aTileBounds;`
      );

    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
varying vec4 vTileBounds;`
      )
      .replace(
        '#include <map_fragment>',
        `#ifdef USE_MAP
  vec2 tiledUv = vTileBounds.xy + fract( vMapUv ) * vTileBounds.zw;
  vec4 sampledDiffuseColor = texture2D( map, tiledUv );
  diffuseColor *= sampledDiffuseColor;
#endif`
      );
  };
  return material;
}

export class World {
  constructor() {
    this.data = new Uint8Array(WORLD_SIZE_X * WORLD_SIZE_Z * WORLD_HEIGHT);
    this.chunksX = Math.ceil(WORLD_SIZE_X / CHUNK_SIZE);
    this.chunksZ = Math.ceil(WORLD_SIZE_Z / CHUNK_SIZE);

    this.group = new THREE.Group();
    this.chunks = new Map();

    // Pool PointLight untuk blok Lampu & cahaya ungu portal agar tetap ringan di WebGL
    this.lightGroup = new THREE.Group();
    this.lightGroup.name = 'lamp_lights';
    this.lampLightPool = [];
    this.activeLampCount = 0;
    for (let i = 0; i < MAX_LAMP_LIGHTS; i++) {
      const light = new THREE.PointLight(0xffd280, 0, 12.0, 1.45);
      light.visible = false;
      this.lightGroup.add(light);
      this.lampLightPool.push(light);
    }
    this.group.add(this.lightGroup);

    const atlasTexture = getAtlasTexture();
    this.opaqueMaterial = applyGreedyAtlasShader(
      new THREE.MeshLambertMaterial({
        map: atlasTexture,
        vertexColors: true,
        side: THREE.FrontSide,
      })
    );
    this.transparentMaterial = applyGreedyAtlasShader(
      new THREE.MeshLambertMaterial({
        map: atlasTexture,
        vertexColors: true,
        transparent: true,
        depthWrite: false,
        side: THREE.FrontSide,
      })
    );
    this.emissiveMaterial = applyGreedyAtlasShader(
      new THREE.MeshBasicMaterial({
        map: atlasTexture,
        vertexColors: true,
        side: THREE.FrontSide,
      })
    );
    this.waterMaterial = applyGreedyAtlasShader(
      new THREE.MeshLambertMaterial({
        map: atlasTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.86,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
    this.portalMaterial = applyGreedyAtlasShader(
      new THREE.MeshBasicMaterial({
        map: atlasTexture,
        vertexColors: true,
        transparent: true,
        opacity: 0.82,
        depthWrite: false,
        side: THREE.DoubleSide,
      })
    );
  }

  _index(x, y, z) {
    return x + z * WORLD_SIZE_X + y * WORLD_SIZE_X * WORLD_SIZE_Z;
  }

  _chunkKey(cx, cz) {
    return `${cx},${cz}`;
  }

  inBounds(x, y, z) {
    return (
      x >= 0 &&
      x < WORLD_SIZE_X &&
      y >= 0 &&
      y < WORLD_HEIGHT &&
      z >= 0 &&
      z < WORLD_SIZE_Z
    );
  }

  getBlock(x, y, z) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return BLOCK_IDS.AIR;
    return this.data[this._index(ix, iy, iz)];
  }

  getSurfaceColumnInfo(x, z) {
    const ix = Math.floor(x);
    const iz = Math.floor(z);
    if (ix < 0 || ix >= WORLD_SIZE_X || iz < 0 || iz >= WORLD_SIZE_Z) {
      return { y: -1, blockId: BLOCK_IDS.AIR };
    }
    const strideY = WORLD_SIZE_X * WORLD_SIZE_Z;
    const baseXZ = ix + iz * WORLD_SIZE_X;
    for (let y = WORLD_HEIGHT - 1; y >= 0; y--) {
      const id = this.data[baseXZ + y * strideY];
      if (id !== BLOCK_IDS.AIR) {
        return { y, blockId: id };
      }
    }
    return { y: -1, blockId: BLOCK_IDS.AIR };
  }

  setBlockRaw(x, y, z, blockId) {
    if (!this.inBounds(x, y, z)) return;
    this.data[this._index(x, y, z)] = blockId;
  }

  setBlock(x, y, z, blockId) {
    const ix = Math.floor(x);
    const iy = Math.floor(y);
    const iz = Math.floor(z);
    if (!this.inBounds(ix, iy, iz)) return false;

    const idx = this._index(ix, iy, iz);
    const prevId = this.data[idx];
    if (prevId === blockId) return false;
    this.data[idx] = blockId;

    const cx = Math.floor(ix / CHUNK_SIZE);
    const cz = Math.floor(iz / CHUNK_SIZE);
    this.rebuildChunk(cx, cz);

    // Rebuild chunk tetangga (termasuk diagonal) agar Vertex AO & air mulus di perbatasan
    const lx = ix % CHUNK_SIZE;
    const lz = iz % CHUNK_SIZE;
    const onLeft = lx === 0 && cx > 0;
    const onRight = lx === CHUNK_SIZE - 1 && cx < this.chunksX - 1;
    const onBack = lz === 0 && cz > 0;
    const onFront = lz === CHUNK_SIZE - 1 && cz < this.chunksZ - 1;

    if (onLeft) this.rebuildChunk(cx - 1, cz);
    if (onRight) this.rebuildChunk(cx + 1, cz);
    if (onBack) this.rebuildChunk(cx, cz - 1);
    if (onFront) this.rebuildChunk(cx, cz + 1);
    if (onLeft && onBack) this.rebuildChunk(cx - 1, cz - 1);
    if (onLeft && onFront) this.rebuildChunk(cx - 1, cz + 1);
    if (onRight && onBack) this.rebuildChunk(cx + 1, cz - 1);
    if (onRight && onFront) this.rebuildChunk(cx + 1, cz + 1);

    if (
      prevId === BLOCK_IDS.LAMP ||
      blockId === BLOCK_IDS.LAMP ||
      prevId === BLOCK_IDS.TORCH ||
      blockId === BLOCK_IDS.TORCH ||
      prevId === BLOCK_IDS.PORTAL ||
      blockId === BLOCK_IDS.PORTAL
    ) {
      this.syncLampLights();
    }

    return true;
  }

  animateWater(elapsedSec) {
    this.waterMaterial.opacity = 0.84 + 0.04 * Math.sin(elapsedSec * 2.0);
    this.portalMaterial.opacity = 0.72 + 0.14 * Math.sin(elapsedSec * 3.5);
  }

  syncLampLights() {
    let count = 0;
    const strideY = WORLD_SIZE_X * WORLD_SIZE_Z;

    // Prioritaskan blok LAMP & TORCH terlebih dulu
    outerLamp: for (let y = 0; y < WORLD_HEIGHT; y++) {
      for (let z = 0; z < WORLD_SIZE_Z; z++) {
        for (let x = 0; x < WORLD_SIZE_X; x++) {
          const bid = this.data[x + z * WORLD_SIZE_X + y * strideY];
          if (bid === BLOCK_IDS.LAMP || bid === BLOCK_IDS.TORCH) {
            const light = this.lampLightPool[count];
            light.color.setHex(bid === BLOCK_IDS.TORCH ? 0xffb85c : 0xffd280);
            light.position.set(x + 0.5, y + 0.5, z + 0.5);
            light.intensity = bid === BLOCK_IDS.TORCH ? 2.2 : 2.8;
            light.visible = true;
            count++;
            if (count >= MAX_LAMP_LIGHTS) break outerLamp;
          }
        }
      }
    }

    // Jika masih ada slot lampu, beri pendar ungu lembut di sekitar Portal
    if (count < MAX_LAMP_LIGHTS) {
      let lastPortal = null;
      for (let y = 0; y < WORLD_HEIGHT && count < MAX_LAMP_LIGHTS; y++) {
        for (let z = 0; z < WORLD_SIZE_Z && count < MAX_LAMP_LIGHTS; z++) {
          for (let x = 0; x < WORLD_SIZE_X && count < MAX_LAMP_LIGHTS; x++) {
            if (this.data[x + z * WORLD_SIZE_X + y * strideY] === BLOCK_IDS.PORTAL) {
              if (!lastPortal || Math.hypot(x - lastPortal.x, z - lastPortal.z) > 6) {
                const light = this.lampLightPool[count];
                light.color.setHex(0xc084fc);
                light.position.set(x + 0.5, y + 0.5, z + 0.5);
                light.intensity = 2.0;
                light.visible = true;
                count++;
                lastPortal = { x, z };
              }
            }
          }
        }
      }
    }

    for (let i = count; i < MAX_LAMP_LIGHTS; i++) {
      this.lampLightPool[i].intensity = 0;
      this.lampLightPool[i].visible = false;
    }
    this.activeLampCount = count;
  }

  rebuildAllChunks() {
    for (let cz = 0; cz < this.chunksZ; cz++) {
      for (let cx = 0; cx < this.chunksX; cx++) {
        this.rebuildChunk(cx, cz);
      }
    }
  }

  generate(seed = 1337) {
    this.data.fill(BLOCK_IDS.AIR);
    generateTerrain(this, seed);
    this.rebuildAllChunks();
    this.syncLampLights();
  }

  loadData(uint8Array) {
    if (!uint8Array || uint8Array.length !== this.data.length) {
      return false;
    }
    this.data.set(uint8Array);
    this.rebuildAllChunks();
    this.syncLampLights();
    return true;
  }

  rebuildChunk(cx, cz) {
    const key = this._chunkKey(cx, cz);
    const prev = this.chunks.get(key);
    if (prev) {
      for (const prop of [
        'opaqueMesh',
        'emissiveMesh',
        'waterMesh',
        'portalMesh',
        'transparentMesh',
      ]) {
        if (prev[prop]) {
          this.group.remove(prev[prop]);
          prev[prop].geometry.dispose();
        }
      }
    }

    const {
      opaqueGeometry,
      transparentGeometry,
      emissiveGeometry,
      waterGeometry,
      portalGeometry,
      faceCount,
      unmergedFaceCount,
    } = buildChunkGeometry(this, cx, cz);

    let opaqueMesh = null;
    if (opaqueGeometry) {
      opaqueMesh = new THREE.Mesh(opaqueGeometry, this.opaqueMaterial);
      opaqueMesh.name = `chunk_${cx}_${cz}_opaque`;
      this.group.add(opaqueMesh);
    }

    let emissiveMesh = null;
    if (emissiveGeometry) {
      emissiveMesh = new THREE.Mesh(emissiveGeometry, this.emissiveMaterial);
      emissiveMesh.name = `chunk_${cx}_${cz}_emissive`;
      this.group.add(emissiveMesh);
    }

    let waterMesh = null;
    if (waterGeometry) {
      waterMesh = new THREE.Mesh(waterGeometry, this.waterMaterial);
      waterMesh.name = `chunk_${cx}_${cz}_water`;
      waterMesh.renderOrder = 1;
      this.group.add(waterMesh);
    }

    let portalMesh = null;
    if (portalGeometry) {
      portalMesh = new THREE.Mesh(portalGeometry, this.portalMaterial);
      portalMesh.name = `chunk_${cx}_${cz}_portal`;
      portalMesh.renderOrder = 2;
      this.group.add(portalMesh);
    }

    let transparentMesh = null;
    if (transparentGeometry) {
      transparentMesh = new THREE.Mesh(transparentGeometry, this.transparentMaterial);
      transparentMesh.name = `chunk_${cx}_${cz}_transparent`;
      transparentMesh.renderOrder = 2;
      this.group.add(transparentMesh);
    }

    this.chunks.set(key, {
      opaqueMesh,
      emissiveMesh,
      waterMesh,
      portalMesh,
      transparentMesh,
      faceCount,
      unmergedFaceCount,
    });
  }

  getStats() {
    let totalBlocks = 0;
    for (let i = 0; i < this.data.length; i++) {
      if (this.data[i] !== BLOCK_IDS.AIR) totalBlocks++;
    }
    let renderedQuads = 0;
    let unmergedFaces = 0;
    for (const chunk of this.chunks.values()) {
      renderedQuads += chunk.faceCount;
      unmergedFaces += chunk.unmergedFaceCount || chunk.faceCount;
    }
    const greedyReductionPct =
      unmergedFaces > 0
        ? Math.round((1 - renderedQuads / unmergedFaces) * 100)
        : 0;
    return {
      totalBlocks,
      renderedFaces: renderedQuads,
      renderedQuads,
      unmergedFaces,
      greedyReductionPct,
      chunkCount: this.chunks.size,
      lampLights: this.activeLampCount,
      worldSize: [WORLD_SIZE_X, WORLD_HEIGHT, WORLD_SIZE_Z],
    };
  }
}
