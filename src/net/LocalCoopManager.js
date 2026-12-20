import * as THREE from 'three';

const PEER_COLORS = [0x38bdf8, 0xf472b6, 0x34d399, 0xfbbf24, 0xa78bfa];
const PEER_TIMEOUT_MS = 8000;
const POSE_INTERVAL_MS = 65;

function createNameTag(name, hexColor) {
  const canvas = document.createElement('canvas');
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  ctx.font = 'bold 28px system-ui, sans-serif';
  const tw = Math.min(230, ctx.measureText(name).width + 24);
  const bx = (canvas.width - tw) / 2;

  ctx.fillStyle = 'rgba(15, 23, 32, 0.78)';
  ctx.beginPath();
  ctx.roundRect(bx, 12, tw, 40, 10);
  ctx.fill();

  ctx.strokeStyle = '#' + hexColor.toString(16).padStart(6, '0');
  ctx.lineWidth = 3;
  ctx.stroke();

  ctx.fillStyle = '#ffffff';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(name, canvas.width / 2, 32);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.6, 0.4, 1);
  sprite.position.set(0, 2.05, 0);
  return sprite;
}

function createAvatar(name, color) {
  const group = new THREE.Group();
  const shirtMat = new THREE.MeshLambertMaterial({ color });
  const pantsMat = new THREE.MeshLambertMaterial({ color: 0x334155 });
  const skinMat = new THREE.MeshLambertMaterial({ color: 0xf1c27d });
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0x111827 });

  // Tubuh
  const body = new THREE.Mesh(new THREE.BoxGeometry(0.52, 0.68, 0.28), shirtMat);
  body.position.set(0, 1.04, 0);
  group.add(body);

  // Kepala
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.46, 0.46, 0.46), skinMat);
  head.position.set(0, 1.61, 0);
  const eyeL = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04), eyeMat);
  eyeL.position.set(-0.11, 0.02, -0.24);
  const eyeR = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, 0.04), eyeMat);
  eyeR.position.set(0.11, 0.02, -0.24);
  head.add(eyeL, eyeR);
  group.add(head);

  // Lengan & Kaki
  const armL = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.22), shirtMat);
  armL.position.set(-0.36, 1.04, 0);
  const armR = new THREE.Mesh(new THREE.BoxGeometry(0.2, 0.62, 0.22), shirtMat);
  armR.position.set(0.36, 1.04, 0);
  const legL = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.24), pantsMat);
  legL.position.set(-0.14, 0.34, 0);
  const legR = new THREE.Mesh(new THREE.BoxGeometry(0.22, 0.68, 0.24), pantsMat);
  legR.position.set(0.14, 0.34, 0);
  group.add(armL, armR, legL, legR);

  const label = createNameTag(name, color);
  group.add(label);

  return { group, head, armL, armR, legL, legR, label };
}

export class LocalCoopManager {
  constructor(scene, callbacks = {}) {
    this.scene = scene;
    this.callbacks = callbacks;

    this.peerId = 'p-' + Math.random().toString(36).slice(2, 8);
    this.playerName = 'Pemain ' + (Math.floor(Math.random() * 9) + 1);
    this.roomCode = 'PULAU-1';
    this.color = PEER_COLORS[Math.floor(Math.random() * PEER_COLORS.length)];

    this.channel = null;
    this.connected = false;
    this.peers = new Map();
    this.lastPoseSent = 0;

    this.group = new THREE.Group();
    this.group.name = 'coop_avatars';
    this.scene.add(this.group);

    this._onBeforeUnload = () => this.disconnect();
    window.addEventListener('beforeunload', this._onBeforeUnload);
  }

  isConnected() {
    return this.connected;
  }

  getPlayerCount() {
    return this.connected ? 1 + this.peers.size : 0;
  }

  getRemotePeers() {
    const list = [];
    for (const peer of this.peers.values()) {
      list.push({
        id: peer.id,
        name: peer.name,
        color: '#' + peer.color.toString(16).padStart(6, '0'),
        x: peer.targetX,
        z: peer.targetZ,
      });
    }
    return list;
  }

  connect(roomCode, playerName) {
    this.disconnect();
    if (typeof BroadcastChannel === 'undefined') {
      return false;
    }
    this.roomCode = (roomCode || 'PULAU-1').trim().toUpperCase().slice(0, 16) || 'PULAU-1';
    this.playerName = (playerName || this.playerName).trim().slice(0, 16) || 'Pemain';

    try {
      this.channel = new BroadcastChannel(`mini-voxel-coop:${this.roomCode}`);
      this.channel.onmessage = (e) => this._handleMessage(e.data);
      this.connected = true;

      this._post({
        type: 'world_sync_req',
        peerId: this.peerId,
        name: this.playerName,
        color: this.color,
      });
      this._notifyStatus();
      return true;
    } catch {
      this.channel = null;
      this.connected = false;
      this._notifyStatus();
      return false;
    }
  }

  disconnect() {
    if (this.channel) {
      try {
        this._post({ type: 'leave', peerId: this.peerId });
        this.channel.close();
      } catch {
        // Abaikan
      }
      this.channel = null;
    }
    for (const peer of this.peers.values()) {
      this.group.remove(peer.avatar.group);
    }
    this.peers.clear();
    this.connected = false;
    this._notifyStatus();
  }

  _post(msg) {
    if (!this.channel) return;
    try {
      this.channel.postMessage(msg);
    } catch {
      // Abaikan
    }
  }

  _notifyStatus() {
    if (this.callbacks.onStatusChange) {
      this.callbacks.onStatusChange({
        connected: this.connected,
        roomCode: this.roomCode,
        playerCount: this.getPlayerCount(),
      });
    }
  }

  _handleMessage(msg) {
    if (!msg || msg.peerId === this.peerId) return;
    const now = performance.now();

    if (msg.type === 'leave') {
      const existing = this.peers.get(msg.peerId);
      if (existing) {
        this.group.remove(existing.avatar.group);
        this.peers.delete(msg.peerId);
        this._notifyStatus();
      }
      return;
    }

    if (msg.type === 'world_sync_req') {
      if (this.callbacks.getWorldJSON) {
        const json = this.callbacks.getWorldJSON();
        if (json) {
          this._post({
            type: 'world_sync',
            peerId: this.peerId,
            targetPeerId: msg.peerId,
            json,
          });
        }
      }
      this._notifyStatus();
      return;
    }

    if (msg.type === 'world_sync') {
      if (msg.targetPeerId === this.peerId && this.callbacks.onWorldSync && msg.json) {
        this.callbacks.onWorldSync(msg.json);
      }
      return;
    }

    if (msg.type === 'block') {
      if (this.callbacks.onRemoteBlocks && Array.isArray(msg.changes)) {
        this.callbacks.onRemoteBlocks(msg.changes);
      }
      return;
    }

    if (msg.type === 'env') {
      if (this.callbacks.onRemoteEnv) {
        this.callbacks.onRemoteEnv(msg);
      }
      return;
    }

    if (msg.type === 'pose') {
      let peer = this.peers.get(msg.peerId);
      if (!peer) {
        const col = typeof msg.color === 'number' ? msg.color : PEER_COLORS[0];
        const avatar = createAvatar(msg.name || 'Teman', col);
        avatar.group.position.set(msg.x, msg.y, msg.z);
        this.group.add(avatar.group);
        peer = {
          id: msg.peerId,
          name: msg.name || 'Teman',
          color: col,
          avatar,
          targetX: msg.x,
          targetY: msg.y,
          targetZ: msg.z,
          targetYaw: msg.yaw,
          walkSpeed: 0,
          animTime: 0,
          lastSeen: now,
        };
        this.peers.set(msg.peerId, peer);
        this._notifyStatus();
      }
      peer.targetX = msg.x;
      peer.targetY = msg.y;
      peer.targetZ = msg.z;
      peer.targetYaw = msg.yaw;
      peer.walkSpeed = msg.walkSpeed || 0;
      peer.lastSeen = now;
    }
  }

  broadcastPose(player) {
    if (!this.connected) return;
    const now = performance.now();
    if (now - this.lastPoseSent < POSE_INTERVAL_MS) return;
    this.lastPoseSent = now;

    this._post({
      type: 'pose',
      peerId: this.peerId,
      name: this.playerName,
      color: this.color,
      x: player.position.x,
      y: player.position.y,
      z: player.position.z,
      yaw: player.yaw,
      pitch: player.pitch,
      isFlying: player.isFlying,
      walkSpeed: player.isMoving ? 1 : 0,
    });
  }

  broadcastBlocks(changes) {
    if (!this.connected || !Array.isArray(changes) || changes.length === 0) return;
    this._post({
      type: 'block',
      peerId: this.peerId,
      changes,
    });
  }

  broadcastEnv(env) {
    if (!this.connected) return;
    this._post({
      type: 'env',
      peerId: this.peerId,
      ...env,
    });
  }

  update(dt) {
    const now = performance.now();
    const lerpAlpha = Math.min(1, dt * 12);

    for (const [id, peer] of this.peers.entries()) {
      if (now - peer.lastSeen > PEER_TIMEOUT_MS) {
        this.group.remove(peer.avatar.group);
        this.peers.delete(id);
        this._notifyStatus();
        continue;
      }

      const g = peer.avatar.group;
      const dx = peer.targetX - g.position.x;
      const dz = peer.targetZ - g.position.z;
      const moving = Math.hypot(dx, dz) > 0.03;

      g.position.x += dx * lerpAlpha;
      g.position.y += (peer.targetY - g.position.y) * lerpAlpha;
      g.position.z += dz * lerpAlpha;
      g.rotation.y = peer.targetYaw;

      if (moving) {
        peer.animTime += dt * 8.0;
        const swing = Math.sin(peer.animTime) * 0.55;
        peer.avatar.legL.rotation.x = swing;
        peer.avatar.legR.rotation.x = -swing;
        peer.avatar.armL.rotation.x = -swing;
        peer.avatar.armR.rotation.x = swing;
      } else {
        peer.avatar.legL.rotation.x *= 0.85;
        peer.avatar.legR.rotation.x *= 0.85;
        peer.avatar.armL.rotation.x *= 0.85;
        peer.avatar.armR.rotation.x *= 0.85;
      }
    }
  }

  openSecondTab() {
    const url = new URL(window.location.href);
    url.searchParams.set('coop', this.roomCode);
    window.open(url.toString(), '_blank');
  }

  dispose() {
    window.removeEventListener('beforeunload', this._onBeforeUnload);
    this.disconnect();
    this.scene.remove(this.group);
  }
}
