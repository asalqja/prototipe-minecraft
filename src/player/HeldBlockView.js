import * as THREE from 'three';
import { getBlockDef, BLOCK_IDS } from '../world/BlockRegistry.js';
import { getAtlasTexture, getTileUVs } from '../textures/TextureAtlas.js';

const BASE_POS = new THREE.Vector3(0.56, -0.45, -0.84);
const BASE_ROT = new THREE.Euler(0.18, -0.58, 0.08, 'YXZ');

export class HeldBlockView {
  constructor(camera) {
    this.camera = camera;
    this.group = new THREE.Group();
    this.group.name = 'held_block_view';
    this.group.position.copy(BASE_POS);
    this.group.rotation.copy(BASE_ROT);

    this.geo = new THREE.BoxGeometry(0.32, 0.32, 0.32);

    // Vertex shade agar 3 sisi yang terlihat memiliki kedalaman alami
    const colors = [];
    const faceShades = [0.84, 0.78, 1.0, 0.62, 0.92, 0.8]; // +X, -X, +Y, -Y, +Z, -Z
    for (let f = 0; f < 6; f++) {
      const s = faceShades[f];
      for (let v = 0; v < 4; v++) {
        colors.push(s, s, s);
      }
    }
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));

    this.mat = new THREE.MeshBasicMaterial({
      map: getAtlasTexture(),
      vertexColors: true,
      transparent: true,
      opacity: 1.0,
      depthTest: false,
      depthWrite: false,
    });

    this.mesh = new THREE.Mesh(this.geo, this.mat);
    this.mesh.renderOrder = 10;
    this.group.add(this.mesh);
    this.camera.add(this.group);

    this.currentBlockId = -1;
    this.swingTimer = 0;
    this.bobTime = 0;
    this.mineTime = 0;

    this.setBlock(BLOCK_IDS.GRASS);
  }

  setBlock(blockId) {
    if (this.currentBlockId === blockId) return;
    this.currentBlockId = blockId;

    const def = getBlockDef(blockId);
    if (!def.tiles) {
      this.mesh.visible = false;
      return;
    }
    this.mesh.visible = true;

    const sideUV = getTileUVs(def.tiles.side);
    const topUV = getTileUVs(def.tiles.top);
    const botUV = getTileUVs(def.tiles.bottom);

    const uvAttr = this.geo.attributes.uv;
    // BoxGeometry face order: +X, -X, +Y, -Y, +Z, -Z
    const faces = [sideUV, sideUV, topUV, botUV, sideUV, sideUV];
    for (let f = 0; f < 6; f++) {
      const u = faces[f];
      const base = f * 4;
      // TextureAtlas flipY=false: top = v0, bottom = v1
      uvAttr.setXY(base, u.u0, u.v0);
      uvAttr.setXY(base + 1, u.u1, u.v0);
      uvAttr.setXY(base + 2, u.u0, u.v1);
      uvAttr.setXY(base + 3, u.u1, u.v1);
    }
    uvAttr.needsUpdate = true;

    this.mat.opacity = def.liquid ? 0.85 : def.portal ? 0.88 : 1.0;
  }

  triggerSwing() {
    this.swingTimer = 0.22;
  }

  update(dt, isMoving, isMining) {
    let bx = 0;
    let by = 0;
    if (isMoving) {
      this.bobTime += dt * 9.0;
      bx = Math.sin(this.bobTime * 0.5) * 0.018;
      by = Math.abs(Math.cos(this.bobTime * 0.5)) * 0.022;
    } else {
      this.bobTime += dt * 2.0;
      by = Math.sin(this.bobTime) * 0.006;
    }

    let swingAmt = 0;
    if (this.swingTimer > 0) {
      this.swingTimer = Math.max(0, this.swingTimer - dt);
      swingAmt = Math.sin((this.swingTimer / 0.22) * Math.PI);
    } else if (isMining) {
      this.mineTime += dt * 16.0;
      swingAmt = (Math.sin(this.mineTime) * 0.5 + 0.5) * 0.85;
    }

    this.group.position.set(
      BASE_POS.x + bx - swingAmt * 0.14,
      BASE_POS.y + by - swingAmt * 0.08,
      BASE_POS.z - swingAmt * 0.12
    );
    this.group.rotation.set(
      BASE_ROT.x - swingAmt * 0.72,
      BASE_ROT.y + swingAmt * 0.28,
      BASE_ROT.z - swingAmt * 0.18,
      'YXZ'
    );
  }
}
