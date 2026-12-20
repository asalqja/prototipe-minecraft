import {
  WORLD_SIZE_X,
  WORLD_SIZE_Z,
  WORLD_HEIGHT,
  PLAYER_HALF_WIDTH,
  PLAYER_HEIGHT,
  PLAYER_EYE_HEIGHT,
  MOVE_SPEED,
  FLY_SPEED,
  FLY_VERTICAL_SPEED,
  SWIM_SPEED,
  SWIM_UP_SPEED,
  WATER_GRAVITY,
  WATER_MAX_FALL,
  JUMP_VELOCITY,
  GRAVITY,
  MAX_DT,
  DOUBLE_TAP_SPACE_MS,
  MOUSE_SENSITIVITY,
  DRAG_SENSITIVITY,
  TOUCH_LOOK_SENSITIVITY,
  DRAG_THRESHOLD_PX,
} from '../core/constants.js';
import { isSolid, isLiquid } from '../world/BlockRegistry.js';
import { findDrySpawn } from '../world/TerrainGenerator.js';

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

export class PlayerController {
  constructor(camera, domElement, world, callbacks = {}) {
    this.camera = camera;
    this.domElement = domElement;
    this.world = world;
    this.callbacks = callbacks;

    this.camera.rotation.order = 'YXZ';

    this.spawnPos = findDrySpawn(world, Math.floor(WORLD_SIZE_X / 2), Math.floor(WORLD_SIZE_Z / 2));

    this.position = { ...this.spawnPos };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = 0.65;
    this.pitch = -0.35;
    this.onGround = false;
    this.fallPeakY = this.position.y;
    this.isFlying = false;
    this.inWater = false;
    this.eyesUnderwater = false;
    this.lastSpaceTapMs = 0;

    // Input virtual untuk kontrol sentuh HP
    this.virtualMove = { x: 0, z: 0 };
    this.virtualJump = false;
    this.virtualDescend = false;
    this.virtualBreak = false;

    this.keys = new Set();
    this.inputPaused = false;
    this.isPointerLocked = false;
    this.isLeftMouseDown = false;
    this.isDragging = false;
    this.isMiningHeld = false;
    this.pointerMovedDistance = 0;
    this.lastX = 0;
    this.lastY = 0;

    this._bindEvents();
    this._syncCamera();
  }

  _bindEvents() {
    this._onKeyDown = (e) => {
      if (e.code === 'KeyE' && !e.repeat) {
        e.preventDefault();
        if (this.callbacks.onToggleInventory) this.callbacks.onToggleInventory();
        return;
      }
      if (e.code === 'Escape' && this.inputPaused) {
        e.preventDefault();
        if (this.callbacks.onCloseInventory) this.callbacks.onCloseInventory();
        return;
      }
      if (e.code === 'Escape' && !this.inputPaused) {
        if (this.callbacks.onCancelBlueprint) this.callbacks.onCancelBlueprint();
        return;
      }
      if (this.inputPaused) return;

      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyZ' && !e.repeat) {
        e.preventDefault();
        if (e.shiftKey) {
          if (this.callbacks.onRedo) this.callbacks.onRedo();
        } else if (this.callbacks.onUndo) {
          this.callbacks.onUndo();
        }
        return;
      }
      if ((e.ctrlKey || e.metaKey) && e.code === 'KeyY' && !e.repeat) {
        e.preventDefault();
        if (this.callbacks.onRedo) this.callbacks.onRedo();
        return;
      }

      if (
        e.code === 'Space' ||
        e.code === 'ArrowUp' ||
        e.code === 'ArrowDown' ||
        e.code === 'ArrowLeft' ||
        e.code === 'ArrowRight'
      ) {
        e.preventDefault();
      }
      this.keys.add(e.code);

      if (e.code === 'Space' && !e.repeat) {
        const now = performance.now();
        if (now - this.lastSpaceTapMs <= DOUBLE_TAP_SPACE_MS) {
          this.toggleFlying();
          this.lastSpaceTapMs = 0;
        } else {
          this.lastSpaceTapMs = now;
        }
      }

      if (e.code.startsWith('Digit')) {
        const digit = parseInt(e.code.slice(5), 10);
        const idx = digit === 0 ? 9 : digit - 1;
        if (idx >= 0 && idx <= 9 && this.callbacks.onSelectSlot) {
          this.callbacks.onSelectSlot(idx);
        }
      } else if (e.code === 'KeyF' && !e.repeat) {
        this.toggleFlying();
      } else if (e.code === 'KeyC' && !e.repeat) {
        if (this.callbacks.onOpenCrafting) this.callbacks.onOpenCrafting();
      } else if (e.code === 'KeyM' && !e.repeat) {
        if (this.callbacks.onToggleMinimap) this.callbacks.onToggleMinimap();
      } else if (e.code === 'KeyR' && !e.repeat) {
        if (this.callbacks.onCycleWeather) this.callbacks.onCycleWeather();
      } else if (e.code === 'KeyL') {
        this.requestPointerLock();
      }
    };

    this._onKeyUp = (e) => {
      this.keys.delete(e.code);
    };

    this._onBlur = () => {
      this.keys.clear();
      this.isLeftMouseDown = false;
      this.isDragging = false;
      this.isMiningHeld = false;
      this.virtualMove.x = 0;
      this.virtualMove.z = 0;
      this.virtualJump = false;
      this.virtualDescend = false;
      this.virtualBreak = false;
    };

    this._onContextMenu = (e) => {
      e.preventDefault();
    };

    this._onPointerLockChange = () => {
      this.isPointerLocked = document.pointerLockElement === this.domElement;
      this.isLeftMouseDown = false;
      this.isDragging = false;
      this.isMiningHeld = false;
      if (this.callbacks.onPointerLockChange) {
        this.callbacks.onPointerLockChange(this.isPointerLocked);
      }
    };

    this._onPointerLockError = () => {
      this.isPointerLocked = false;
      if (this.callbacks.onPointerLockChange) {
        this.callbacks.onPointerLockChange(false);
      }
    };

    this._onMouseDown = (e) => {
      if (this.inputPaused) return;
      if (this.isPointerLocked) {
        if (e.button === 0) {
          this.isMiningHeld = true;
        } else if (e.button === 2 && this.callbacks.onPlace) {
          this.callbacks.onPlace();
        }
        return;
      }

      if (e.button === 0) {
        this.isLeftMouseDown = true;
        this.isDragging = false;
        this.isMiningHeld = true;
        this.pointerMovedDistance = 0;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
      } else if (e.button === 2) {
        if (this.callbacks.onPlace) {
          this.callbacks.onPlace();
        }
      }
    };

    this._onMouseMove = (e) => {
      if (this.isPointerLocked) {
        this.yaw -= e.movementX * MOUSE_SENSITIVITY;
        this.pitch = clamp(this.pitch - e.movementY * MOUSE_SENSITIVITY, -1.55, 1.55);
        return;
      }

      if (this.isLeftMouseDown) {
        const dx = e.clientX - this.lastX;
        const dy = e.clientY - this.lastY;
        this.lastX = e.clientX;
        this.lastY = e.clientY;
        this.pointerMovedDistance += Math.hypot(dx, dy);

        if (!this.isDragging && this.pointerMovedDistance >= DRAG_THRESHOLD_PX) {
          this.isDragging = true;
          this.isMiningHeld = false;
        }

        if (this.isDragging) {
          this.yaw -= dx * DRAG_SENSITIVITY;
          this.pitch = clamp(this.pitch - dy * DRAG_SENSITIVITY, -1.55, 1.55);
        }
      }
    };

    this._onMouseUp = (e) => {
      if (e.button === 0) {
        this.isLeftMouseDown = false;
        this.isDragging = false;
        this.isMiningHeld = false;
      }
    };

    this._onWheel = (e) => {
      if (this.inputPaused || !this.callbacks.onScrollSlot) return;
      const dir = Math.sign(e.deltaY);
      if (dir !== 0) this.callbacks.onScrollSlot(dir);
    };

    window.addEventListener('keydown', this._onKeyDown);
    window.addEventListener('keyup', this._onKeyUp);
    window.addEventListener('blur', this._onBlur);
    window.addEventListener('mousemove', this._onMouseMove);
    window.addEventListener('mouseup', this._onMouseUp);

    document.addEventListener('pointerlockchange', this._onPointerLockChange);
    document.addEventListener('pointerlockerror', this._onPointerLockError);

    this.domElement.addEventListener('mousedown', this._onMouseDown);
    this.domElement.addEventListener('contextmenu', this._onContextMenu);
    this.domElement.addEventListener('wheel', this._onWheel, { passive: true });
  }

  isHoldingBreak() {
    return !this.inputPaused && (this.isMiningHeld || this.virtualBreak);
  }

  isShiftHeld() {
    return this.keys.has('ShiftLeft') || this.keys.has('ShiftRight');
  }

  setInputPaused(paused) {
    this.inputPaused = Boolean(paused);
    if (this.inputPaused) {
      this.keys.clear();
      this.isLeftMouseDown = false;
      this.isDragging = false;
      this.isMiningHeld = false;
      this.virtualMove.x = 0;
      this.virtualMove.z = 0;
      this.virtualJump = false;
      this.virtualDescend = false;
      this.virtualBreak = false;
      if (document.pointerLockElement === this.domElement && document.exitPointerLock) {
        try {
          document.exitPointerLock();
        } catch {
          // Abaikan
        }
      }
    }
  }

  setMoveInput(x, z) {
    this.virtualMove.x = clamp(x, -1, 1);
    this.virtualMove.z = clamp(z, -1, 1);
  }

  setVirtualJump(held) {
    this.virtualJump = Boolean(held);
  }

  setVirtualDescend(held) {
    this.virtualDescend = Boolean(held);
  }

  setVirtualBreak(held) {
    this.virtualBreak = Boolean(held);
  }

  rotateBy(dx, dy) {
    this.yaw -= dx * TOUCH_LOOK_SENSITIVITY;
    this.pitch = clamp(this.pitch - dy * TOUCH_LOOK_SENSITIVITY, -1.55, 1.55);
  }

  setFlying(val, silent = false) {
    const next = Boolean(val);
    if (this.isFlying === next) return this.isFlying;
    this.isFlying = next;
    if (this.isFlying) {
      this.velocity.y = 0;
      this.onGround = false;
    } else {
      this.virtualDescend = false;
    }
    if (!silent && this.callbacks.onFlyChange) {
      this.callbacks.onFlyChange(this.isFlying);
    }
    return this.isFlying;
  }

  toggleFlying() {
    return this.setFlying(!this.isFlying);
  }

  applyState(state) {
    if (!state) return;
    if (typeof state.x === 'number') {
      this.position.x = clamp(state.x, PLAYER_HALF_WIDTH, WORLD_SIZE_X - PLAYER_HALF_WIDTH);
    }
    if (typeof state.y === 'number') {
      this.position.y = clamp(state.y, 0, WORLD_HEIGHT + 8);
    }
    if (typeof state.z === 'number') {
      this.position.z = clamp(state.z, PLAYER_HALF_WIDTH, WORLD_SIZE_Z - PLAYER_HALF_WIDTH);
    }
    if (typeof state.yaw === 'number') this.yaw = state.yaw;
    if (typeof state.pitch === 'number') this.pitch = clamp(state.pitch, -1.55, 1.55);
    this.velocity.x = 0;
    this.velocity.y = 0;
    this.velocity.z = 0;
    this.setFlying(Boolean(state.isFlying), true);
    if (this.callbacks.onFlyChange) {
      this.callbacks.onFlyChange(this.isFlying);
    }
    this._syncCamera();
  }

  respawn() {
    this.spawnPos = findDrySpawn(
      this.world,
      Math.floor(WORLD_SIZE_X / 2),
      Math.floor(WORLD_SIZE_Z / 2)
    );
    this.position = { ...this.spawnPos };
    this.velocity = { x: 0, y: 0, z: 0 };
    this.yaw = 0.65;
    this.pitch = -0.35;
    this.onGround = false;
    this.inWater = false;
    this.eyesUnderwater = false;
    this.setFlying(false);
    this._syncCamera();
  }

  _overlapsLiquid(x, y, z) {
    const minX = Math.floor(x - PLAYER_HALF_WIDTH);
    const maxX = Math.floor(x + PLAYER_HALF_WIDTH - 1e-4);
    const minY = Math.floor(y + 0.15);
    const maxY = Math.floor(y + PLAYER_HEIGHT - 0.15);
    const minZ = Math.floor(z - PLAYER_HALF_WIDTH);
    const maxZ = Math.floor(z + PLAYER_HALF_WIDTH - 1e-4);

    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          if (isLiquid(this.world.getBlock(bx, by, bz))) {
            return true;
          }
        }
      }
    }
    return false;
  }

  requestPointerLock() {
    if (!this.domElement.requestPointerLock) return;
    if (document.pointerLockElement === this.domElement) return;
    try {
      const result = this.domElement.requestPointerLock();
      if (result && typeof result.catch === 'function') {
        result.catch(() => {});
      }
    } catch {
      // Abaikan bila pointer lock tidak diizinkan browser/iframe
    }
  }

  _overlapsSolid(x, y, z) {
    const minX = Math.floor(x - PLAYER_HALF_WIDTH);
    const maxX = Math.floor(x + PLAYER_HALF_WIDTH - 1e-4);
    const minY = Math.floor(y + 1e-3);
    const maxY = Math.floor(y + PLAYER_HEIGHT - 1e-3);
    const minZ = Math.floor(z - PLAYER_HALF_WIDTH);
    const maxZ = Math.floor(z + PLAYER_HALF_WIDTH - 1e-4);

    for (let by = minY; by <= maxY; by++) {
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          if (isSolid(this.world.getBlock(bx, by, bz))) {
            return { bx, by, bz };
          }
        }
      }
    }
    return null;
  }

  intersectsBlock(bx, by, bz) {
    const pMinX = this.position.x - PLAYER_HALF_WIDTH;
    const pMaxX = this.position.x + PLAYER_HALF_WIDTH;
    const pMinY = this.position.y;
    const pMaxY = this.position.y + PLAYER_HEIGHT;
    const pMinZ = this.position.z - PLAYER_HALF_WIDTH;
    const pMaxZ = this.position.z + PLAYER_HALF_WIDTH;

    return (
      pMinX < bx + 1 &&
      pMaxX > bx &&
      pMinY < by + 1 &&
      pMaxY > by &&
      pMinZ < bz + 1 &&
      pMaxZ > bz
    );
  }

  update(rawDt) {
    const dt = Math.min(rawDt, MAX_DT);

    // Deteksi status tubuh di dalam air & suara cipratan saat masuk air
    const wasInWater = this.inWater;
    this.inWater = this._overlapsLiquid(this.position.x, this.position.y, this.position.z);
    if (!wasInWater && this.inWater && this.callbacks.onSplash) {
      this.callbacks.onSplash();
    }

    // Input gerak horizontal relatif arah pandang (yaw) + joystick virtual
    let moveForward = this.virtualMove.z;
    let moveRight = this.virtualMove.x;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) moveForward += 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) moveForward -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) moveRight += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) moveRight -= 1;

    const fwdX = -Math.sin(this.yaw);
    const fwdZ = -Math.cos(this.yaw);
    const rightX = Math.cos(this.yaw);
    const rightZ = -Math.sin(this.yaw);

    const speed = this.isFlying ? FLY_SPEED : this.inWater ? SWIM_SPEED : MOVE_SPEED;
    let wishX = fwdX * moveForward + rightX * moveRight;
    let wishZ = fwdZ * moveForward + rightZ * moveRight;
    const wishLen = Math.hypot(wishX, wishZ);
    this.isMoving = wishLen > 0.05;
    if (wishLen > 1) {
      wishX /= wishLen;
      wishZ /= wishLen;
    }
    wishX *= speed;
    wishZ *= speed;

    // Resolusi tabrakan sumbu X
    const nextX = clamp(
      this.position.x + wishX * dt,
      PLAYER_HALF_WIDTH,
      WORLD_SIZE_X - PLAYER_HALF_WIDTH
    );
    if (!this._overlapsSolid(nextX, this.position.y, this.position.z)) {
      this.position.x = nextX;
    } else {
      const step = Math.sign(wishX);
      const hit = this._overlapsSolid(nextX, this.position.y, this.position.z);
      if (hit && step > 0) {
        this.position.x = hit.bx - PLAYER_HALF_WIDTH - 1e-4;
      } else if (hit && step < 0) {
        this.position.x = hit.bx + 1 + PLAYER_HALF_WIDTH + 1e-4;
      }
    }

    // Resolusi tabrakan sumbu Z
    const nextZ = clamp(
      this.position.z + wishZ * dt,
      PLAYER_HALF_WIDTH,
      WORLD_SIZE_Z - PLAYER_HALF_WIDTH
    );
    if (!this._overlapsSolid(this.position.x, this.position.y, nextZ)) {
      this.position.z = nextZ;
    } else {
      const step = Math.sign(wishZ);
      const hit = this._overlapsSolid(this.position.x, this.position.y, nextZ);
      if (hit && step > 0) {
        this.position.z = hit.bz - PLAYER_HALF_WIDTH - 1e-4;
      } else if (hit && step < 0) {
        this.position.z = hit.bz + 1 + PLAYER_HALF_WIDTH + 1e-4;
      }
    }

    // Lompat / terbang / renang & gravitasi pada sumbu Y
    const jumpHeld = this.keys.has('Space') || this.virtualJump;
    const descendHeld =
      this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.virtualDescend;

    if (this.isFlying) {
      if (jumpHeld && !descendHeld) {
        this.velocity.y = FLY_VERTICAL_SPEED;
      } else if (descendHeld && !jumpHeld) {
        this.velocity.y = -FLY_VERTICAL_SPEED;
      } else {
        this.velocity.y = 0;
      }
    } else if (this.inWater) {
      if (jumpHeld) {
        this.velocity.y = SWIM_UP_SPEED;
      } else {
        this.velocity.y = Math.max(WATER_MAX_FALL, this.velocity.y - WATER_GRAVITY * dt);
      }
      this.onGround = false;
    } else {
      if (jumpHeld && this.onGround) {
        this.velocity.y = JUMP_VELOCITY;
        this.onGround = false;
        if (this.callbacks.onJump) {
          this.callbacks.onJump();
        }
      }
      this.velocity.y -= GRAVITY * dt;
    }

    const nextY = clamp(this.position.y + this.velocity.y * dt, -10, WORLD_HEIGHT + 8);

    const minX = Math.floor(this.position.x - PLAYER_HALF_WIDTH);
    const maxX = Math.floor(this.position.x + PLAYER_HALF_WIDTH - 1e-4);
    const minZ = Math.floor(this.position.z - PLAYER_HALF_WIDTH);
    const maxZ = Math.floor(this.position.z + PLAYER_HALF_WIDTH - 1e-4);

    const wasOnGround = this.onGround;
    if (this.velocity.y <= 0) {
      const footMinY = Math.floor(nextY);
      const footMaxY = Math.floor(this.position.y);
      let landedY = -Infinity;
      for (let by = footMinY; by <= footMaxY; by++) {
        for (let bz = minZ; bz <= maxZ; bz++) {
          for (let bx = minX; bx <= maxX; bx++) {
            if (isSolid(this.world.getBlock(bx, by, bz))) {
              if (by + 1 <= this.position.y + 0.05 && by + 1 > landedY) {
                landedY = by + 1;
              }
            }
          }
        }
      }
      if (landedY !== -Infinity && nextY <= landedY) {
        this.position.y = landedY;
        this.velocity.y = 0;
        this.onGround = true;
        if (!wasOnGround && !this.isFlying && !this.inWater) {
          const drop = this.fallPeakY - this.position.y;
          if (drop > 4.2 && this.callbacks.onFallLand) {
            this.callbacks.onFallLand(drop);
          }
        }
        this.fallPeakY = this.position.y;
      } else {
        this.position.y = nextY;
        this.onGround = false;
        if (this.isFlying || this.inWater) {
          this.fallPeakY = this.position.y;
        } else if (this.position.y > this.fallPeakY) {
          this.fallPeakY = this.position.y;
        }
      }
    } else {
      const headY = Math.floor(nextY + PLAYER_HEIGHT - 1e-3);
      let hitCeil = Infinity;
      for (let bz = minZ; bz <= maxZ; bz++) {
        for (let bx = minX; bx <= maxX; bx++) {
          if (isSolid(this.world.getBlock(bx, headY, bz))) {
            if (headY < hitCeil) hitCeil = headY;
          }
        }
      }
      if (hitCeil !== Infinity) {
        this.position.y = hitCeil - PLAYER_HEIGHT;
        this.velocity.y = 0;
      } else {
        this.position.y = nextY;
      }
      this.onGround = false;
      if (this.position.y > this.fallPeakY) this.fallPeakY = this.position.y;
    }

    // Respawn aman jika jatuh keluar batas bawah
    if (this.position.y < -5) {
      this.position = { ...this.spawnPos };
      this.velocity.y = 0;
      this.onGround = false;
    }

    // Periksa apakah kamera (mata pemain) berada di bawah permukaan air
    this.eyesUnderwater = isLiquid(
      this.world.getBlock(
        this.position.x,
        this.position.y + PLAYER_EYE_HEIGHT - 0.05,
        this.position.z
      )
    );

    this._syncCamera();
  }

  _syncCamera() {
    this.camera.position.set(
      this.position.x,
      this.position.y + PLAYER_EYE_HEIGHT,
      this.position.z
    );
    this.camera.rotation.set(this.pitch, this.yaw, 0, 'YXZ');
  }

  dispose() {
    window.removeEventListener('keydown', this._onKeyDown);
    window.removeEventListener('keyup', this._onKeyUp);
    window.removeEventListener('blur', this._onBlur);
    window.removeEventListener('mousemove', this._onMouseMove);
    window.removeEventListener('mouseup', this._onMouseUp);
    document.removeEventListener('pointerlockchange', this._onPointerLockChange);
    document.removeEventListener('pointerlockerror', this._onPointerLockError);
    this.domElement.removeEventListener('mousedown', this._onMouseDown);
    this.domElement.removeEventListener('contextmenu', this._onContextMenu);
    this.domElement.removeEventListener('wheel', this._onWheel);
  }
}
