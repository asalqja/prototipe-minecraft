import * as THREE from 'three';
import { CHUNK_SIZE, WORLD_HEIGHT } from '../core/constants.js';
import { BLOCK_IDS, getBlockDef, isTransparent } from './BlockRegistry.js';
import { getTileBounds } from '../textures/TextureAtlas.js';

const AO_CURVE = [0.56, 0.72, 0.86, 1.0];
const UV_EPS = 0.0005;

/**
 * Definisi 6 arah sisi untuk Greedy Meshing 2D slice-by-slice.
 * Semua corner vectors dalam urutan [BL, BR, TR, TL] CCW outward winding.
 * uAxis selalu dipetakan ke UV horizontal (w), vAxis selalu ke UV vertikal (h).
 */
const FACES = [
  {
    dir: [0, 0, 1], // +Z Front
    nAxis: 2,
    uAxis: 0,
    vAxis: 1,
    faceKey: 'side',
    shade: 0.88,
    corners: [
      [0, 0, 1],
      [1, 0, 1],
      [1, 1, 1],
      [0, 1, 1],
    ],
  },
  {
    dir: [0, 0, -1], // -Z Back
    nAxis: 2,
    uAxis: 0,
    vAxis: 1,
    faceKey: 'side',
    shade: 0.84,
    corners: [
      [1, 0, 0],
      [0, 0, 0],
      [0, 1, 0],
      [1, 1, 0],
    ],
  },
  {
    dir: [1, 0, 0], // +X Right
    nAxis: 0,
    uAxis: 2,
    vAxis: 1,
    faceKey: 'side',
    shade: 0.80,
    corners: [
      [1, 0, 1],
      [1, 0, 0],
      [1, 1, 0],
      [1, 1, 1],
    ],
  },
  {
    dir: [-1, 0, 0], // -X Left
    nAxis: 0,
    uAxis: 2,
    vAxis: 1,
    faceKey: 'side',
    shade: 0.76,
    corners: [
      [0, 0, 0],
      [0, 0, 1],
      [0, 1, 1],
      [0, 1, 0],
    ],
  },
  {
    dir: [0, 1, 0], // +Y Top
    nAxis: 1,
    uAxis: 0,
    vAxis: 2,
    faceKey: 'top',
    shade: 1.0,
    corners: [
      [0, 1, 1],
      [1, 1, 1],
      [1, 1, 0],
      [0, 1, 0],
    ],
  },
  {
    dir: [0, -1, 0], // -Y Bottom
    nAxis: 1,
    uAxis: 0,
    vAxis: 2,
    faceKey: 'bottom',
    shade: 0.62,
    corners: [
      [0, 0, 0],
      [1, 0, 0],
      [1, 0, 1],
      [0, 0, 1],
    ],
  },
];

function createBucket() {
  return {
    positions: [],
    normals: [],
    uvs: [],
    tileBounds: [],
    colors: [],
    indices: [],
    faceCount: 0,
  };
}

function finalizeBucket(bucket) {
  if (bucket.indices.length === 0) return null;
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(bucket.positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(bucket.normals, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(bucket.uvs, 2));
  geo.setAttribute('aTileBounds', new THREE.Float32BufferAttribute(bucket.tileBounds, 4));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(bucket.colors, 3));
  geo.setIndex(bucket.indices);
  geo.computeBoundingSphere();
  return geo;
}

function isOccluding(world, x, y, z) {
  const id = world.getBlock(x, y, z);
  return id !== BLOCK_IDS.AIR && !isTransparent(id);
}

function computeCornerAO(world, basePos, uAxis, vAxis, corner) {
  const su = corner[uAxis] === 1 ? 1 : -1;
  const sv = corner[vAxis] === 1 ? 1 : -1;

  const p1 = [basePos[0], basePos[1], basePos[2]];
  p1[uAxis] += su;
  const p2 = [basePos[0], basePos[1], basePos[2]];
  p2[vAxis] += sv;
  const pc = [basePos[0], basePos[1], basePos[2]];
  pc[uAxis] += su;
  pc[vAxis] += sv;

  const s1 = isOccluding(world, p1[0], p1[1], p1[2]) ? 1 : 0;
  const s2 = isOccluding(world, p2[0], p2[1], p2[2]) ? 1 : 0;
  const cn = isOccluding(world, pc[0], pc[1], pc[2]) ? 1 : 0;

  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + cn);
}

function bucketKeyForDef(blockDef) {
  if (blockDef.portal) return 'portal';
  if (blockDef.liquid) return 'water';
  if (blockDef.emissive && blockDef.transparent) return 'portal'; // Obor menyala & transparan
  if (blockDef.emissive) return 'emissive';
  if (blockDef.transparent) return 'transparent';
  return 'opaque';
}

/**
 * Bangun BufferGeometry per chunk menggunakan Greedy Meshing 2D + Vertex AO.
 */
export function buildChunkGeometry(world, chunkX, chunkZ) {
  const startX = chunkX * CHUNK_SIZE;
  const startZ = chunkZ * CHUNK_SIZE;

  const buckets = {
    opaque: createBucket(),
    transparent: createBucket(),
    emissive: createBucket(),
    water: createBucket(),
    portal: createBucket(),
  };

  let unmergedFaceCount = 0;

  const axisSize = [CHUNK_SIZE, WORLD_HEIGHT, CHUNK_SIZE];
  const worldOffset = [startX, 0, startZ];

  for (let f = 0; f < FACES.length; f++) {
    const face = FACES[f];
    const { nAxis, uAxis, vAxis, dir } = face;
    const [dx, dy, dz] = dir;
    const dimN = axisSize[nAxis];
    const dimU = axisSize[uAxis];
    const dimV = axisSize[vAxis];

    const mask = new Array(dimU * dimV);

    for (let s = 0; s < dimN; s++) {
      mask.fill(null);
      let anyFace = false;

      // 1) Bangun mask 2D untuk irisan s
      for (let v = 0; v < dimV; v++) {
        for (let u = 0; u < dimU; u++) {
          const coord = [0, 0, 0];
          coord[nAxis] = s;
          coord[uAxis] = u;
          coord[vAxis] = v;

          const wx = worldOffset[0] + coord[0];
          const wy = worldOffset[1] + coord[1];
          const wz = worldOffset[2] + coord[2];

          const blockId = world.getBlock(wx, wy, wz);
          if (blockId === BLOCK_IDS.AIR) continue;

          const blockDef = getBlockDef(blockId);
          const nx = wx + dx;
          const ny = wy + dy;
          const nz = wz + dz;
          const neighborId = world.getBlock(nx, ny, nz);

          let shouldRender = false;
          if (blockDef.liquid) {
            shouldRender = neighborId === BLOCK_IDS.AIR;
          } else if (blockDef.portal) {
            shouldRender = neighborId !== blockId && (neighborId === BLOCK_IDS.AIR || isTransparent(neighborId));
          } else if (!blockDef.transparent) {
            shouldRender = neighborId === BLOCK_IDS.AIR || isTransparent(neighborId);
          } else {
            shouldRender =
              neighborId === BLOCK_IDS.AIR ||
              (isTransparent(neighborId) && neighborId !== blockId);
          }

          if (!shouldRender) continue;

          unmergedFaceCount++;
          anyFace = true;

          const bucketKey = bucketKeyForDef(blockDef);
          const useAO = bucketKey === 'opaque';
          const waterRecessed =
            blockDef.liquid && world.getBlock(wx, wy + 1, wz) !== BLOCK_IDS.WATER;

          const ao = [3, 3, 3, 3];
          if (useAO) {
            const airPos = [nx, ny, nz];
            for (let c = 0; c < 4; c++) {
              ao[c] = computeCornerAO(world, airPos, uAxis, vAxis, face.corners[c]);
            }
          }

          const tileIndex = blockDef.tiles[face.faceKey];
          const sig = `${bucketKey}|${tileIndex}|${waterRecessed ? 1 : 0}|${ao[0]}${ao[1]}${ao[2]}${ao[3]}|${blockDef.emissive ? 1 : 0}`;

          mask[u + v * dimU] = {
            bucketKey,
            tileIndex,
            waterRecessed,
            emissive: Boolean(blockDef.emissive),
            ao,
            useAO,
            sig,
          };
        }
      }

      if (!anyFace) continue;

      // 2) Greedy merge segiempat pada mask 2D
      for (let v = 0; v < dimV; v++) {
        for (let u = 0; u < dimU; ) {
          const cell = mask[u + v * dimU];
          if (!cell) {
            u++;
            continue;
          }

          // Perluas lebar (w) sepanjang uAxis
          let w = 1;
          while (u + w < dimU) {
            const next = mask[u + w + v * dimU];
            if (!next || next.sig !== cell.sig) break;
            w++;
          }

          // Perluas tinggi (h) sepanjang vAxis selama seluruh baris [u..u+w-1] cocok
          let h = 1;
          let done = false;
          while (v + h < dimV && !done) {
            for (let k = 0; k < w; k++) {
              const next = mask[u + k + (v + h) * dimU];
              if (!next || next.sig !== cell.sig) {
                done = true;
                break;
              }
            }
            if (!done) h++;
          }

          // Kosongkan sel mask yang sudah digabung
          for (let dyM = 0; dyM < h; dyM++) {
            for (let dxM = 0; dxM < w; dxM++) {
              mask[u + dxM + (v + dyM) * dimU] = null;
            }
          }

          // Emit 1 quad hasil gabungan
          const bucket = buckets[cell.bucketKey];
          const bounds = getTileBounds(cell.tileIndex);
          const baseVertex = bucket.positions.length / 3;

          const baseCoord = [0, 0, 0];
          baseCoord[nAxis] = s;
          baseCoord[uAxis] = u;
          baseCoord[vAxis] = v;

          const wx0 = worldOffset[0] + baseCoord[0];
          const wy0 = worldOffset[1] + baseCoord[1];
          const wz0 = worldOffset[2] + baseCoord[2];

          const span = [1, 1, 1];
          span[uAxis] = w;
          span[vAxis] = h;

          for (let c = 0; c < 4; c++) {
            const corner = face.corners[c];
            const ox = corner[0] * span[0];
            const oz = corner[2] * span[2];
            let oy = corner[1] * span[1];
            if (cell.waterRecessed && corner[1] === 1) {
              oy = span[1] - 0.12;
            }
            bucket.positions.push(wx0 + ox, wy0 + oy, wz0 + oz);
            bucket.normals.push(dx, dy, dz);
            bucket.tileBounds.push(bounds[0], bounds[1], bounds[2], bounds[3]);

            let brightness = cell.emissive ? 1.0 : face.shade;
            if (cell.useAO) {
              brightness *= AO_CURVE[cell.ao[c]];
            }
            bucket.colors.push(brightness, brightness, brightness);
          }

          // UV tiling lokal [BL, BR, TR, TL] untuk flipY = false
          bucket.uvs.push(
            UV_EPS,
            h - UV_EPS,
            w - UV_EPS,
            h - UV_EPS,
            w - UV_EPS,
            UV_EPS,
            UV_EPS,
            UV_EPS
          );

          // Flip diagonal segitiga agar gradasi AO bebas artefak
          if (
            !cell.useAO ||
            cell.ao[0] + cell.ao[2] >= cell.ao[1] + cell.ao[3]
          ) {
            bucket.indices.push(
              baseVertex,
              baseVertex + 1,
              baseVertex + 2,
              baseVertex,
              baseVertex + 2,
              baseVertex + 3
            );
          } else {
            bucket.indices.push(
              baseVertex + 1,
              baseVertex + 2,
              baseVertex + 3,
              baseVertex + 1,
              baseVertex + 3,
              baseVertex
            );
          }
          bucket.faceCount++;
          u += w;
        }
      }
    }
  }

  const faceCount =
    buckets.opaque.faceCount +
    buckets.transparent.faceCount +
    buckets.emissive.faceCount +
    buckets.water.faceCount +
    buckets.portal.faceCount;

  return {
    opaqueGeometry: finalizeBucket(buckets.opaque),
    transparentGeometry: finalizeBucket(buckets.transparent),
    emissiveGeometry: finalizeBucket(buckets.emissive),
    waterGeometry: finalizeBucket(buckets.water),
    portalGeometry: finalizeBucket(buckets.portal),
    faceCount,
    unmergedFaceCount,
  };
}
