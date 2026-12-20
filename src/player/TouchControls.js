const MAX_RADIUS = 36;
const DEADZONE = 0.12;

export class TouchControls {
  constructor(hudContainer, canvas, player, callbacks = {}) {
    this.hudContainer = hudContainer;
    this.canvas = canvas;
    this.player = player;
    this.callbacks = callbacks;

    this.enabled = this._detectTouchDevice();
    this.isFlying = Boolean(player.isFlying);

    this.joystickPointerId = null;
    this.joystickCenter = { x: 0, y: 0 };
    this.lookTouchId = null;
    this.lastLook = { x: 0, y: 0 };

    this._build();
    this._bindEvents();
    this.setEnabled(this.enabled);
    this.setFlying(this.isFlying);
  }

  _detectTouchDevice() {
    try {
      const coarse =
        typeof window.matchMedia === 'function' &&
        window.matchMedia('(pointer: coarse)').matches;
      return Boolean(coarse || navigator.maxTouchPoints > 0);
    } catch {
      return false;
    }
  }

  _build() {
    this.root = document.createElement('div');
    this.root.id = 'touch-controls';
    this.root.setAttribute('aria-hidden', 'true');

    // Joystick virtual di kiri bawah
    this.joystick = document.createElement('div');
    this.joystick.id = 'touch-joystick';
    this.joystick.setAttribute('role', 'application');
    this.joystick.setAttribute('aria-label', 'Joystick Gerak');

    this.knob = document.createElement('div');
    this.knob.id = 'touch-joystick-knob';
    this.joystick.appendChild(this.knob);
    this.root.appendChild(this.joystick);

    // Tombol aksi di kanan bawah
    this.actions = document.createElement('div');
    this.actions.id = 'touch-actions';

    this.descendBtn = document.createElement('button');
    this.descendBtn.id = 'touch-descend-btn';
    this.descendBtn.type = 'button';
    this.descendBtn.className = 'touch-btn touch-btn-fly';
    this.descendBtn.textContent = 'Turun';

    this.jumpBtn = document.createElement('button');
    this.jumpBtn.id = 'touch-jump-btn';
    this.jumpBtn.type = 'button';
    this.jumpBtn.className = 'touch-btn touch-btn-jump';
    this.jumpBtn.textContent = 'Lompat';

    this.breakBtn = document.createElement('button');
    this.breakBtn.id = 'touch-break-btn';
    this.breakBtn.type = 'button';
    this.breakBtn.className = 'touch-btn touch-btn-break';
    this.breakBtn.textContent = 'Hancur';

    this.placeBtn = document.createElement('button');
    this.placeBtn.id = 'touch-place-btn';
    this.placeBtn.type = 'button';
    this.placeBtn.className = 'touch-btn touch-btn-place';
    this.placeBtn.textContent = 'Pasang';

    this.actions.appendChild(this.descendBtn);
    this.actions.appendChild(this.jumpBtn);
    this.actions.appendChild(this.breakBtn);
    this.actions.appendChild(this.placeBtn);
    this.root.appendChild(this.actions);

    this.hudContainer.appendChild(this.root);
  }

  _bindEvents() {
    // Pointer events agar joystick & tombol berfungsi baik di layar sentuh maupun klik mouse saat uji coba
    this._onJoystickDown = (e) => {
      e.preventDefault();
      e.stopPropagation();
      if (this.joystickPointerId !== null) return;
      this.joystickPointerId = e.pointerId;
      const rect = this.joystick.getBoundingClientRect();
      this.joystickCenter.x = rect.left + rect.width / 2;
      this.joystickCenter.y = rect.top + rect.height / 2;
      if (this.joystick.setPointerCapture) {
        try {
          this.joystick.setPointerCapture(e.pointerId);
        } catch {
          // Abaikan
        }
      }
      this._updateJoystick(e.clientX, e.clientY);
    };

    this._onJoystickMove = (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this._updateJoystick(e.clientX, e.clientY);
    };

    this._onJoystickEnd = (e) => {
      if (e.pointerId !== this.joystickPointerId) return;
      e.preventDefault();
      e.stopPropagation();
      this._resetJoystick();
    };

    this.joystick.addEventListener('pointerdown', this._onJoystickDown);
    this.joystick.addEventListener('pointermove', this._onJoystickMove);
    this.joystick.addEventListener('pointerup', this._onJoystickEnd);
    this.joystick.addEventListener('pointercancel', this._onJoystickEnd);
    this.joystick.addEventListener('mousedown', (e) => e.stopPropagation());

    // Helper hold button (Break / Jump / Descend)
    const bindHold = (btn, setter) => {
      const down = (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.add('pressed');
        if (btn.setPointerCapture) {
          try {
            btn.setPointerCapture(e.pointerId);
          } catch {
            // Abaikan
          }
        }
        setter(true);
      };
      const up = (e) => {
        e.preventDefault();
        e.stopPropagation();
        btn.classList.remove('pressed');
        setter(false);
      };
      btn.addEventListener('pointerdown', down);
      btn.addEventListener('pointerup', up);
      btn.addEventListener('pointercancel', up);
      btn.addEventListener('lostpointercapture', () => {
        btn.classList.remove('pressed');
        setter(false);
      });
      btn.addEventListener('mousedown', (e) => e.stopPropagation());
    };

    bindHold(this.breakBtn, (held) => this.player.setVirtualBreak(held));
    bindHold(this.jumpBtn, (held) => this.player.setVirtualJump(held));
    bindHold(this.descendBtn, (held) => this.player.setVirtualDescend(held));

    // Tombol Pasang (tap langsung)
    this.placeBtn.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      e.stopPropagation();
      this.placeBtn.classList.add('pressed');
      if (this.callbacks.onPlace) this.callbacks.onPlace();
    });
    const releasePlace = (e) => {
      e.stopPropagation();
      this.placeBtn.classList.remove('pressed');
    };
    this.placeBtn.addEventListener('pointerup', releasePlace);
    this.placeBtn.addEventListener('pointercancel', releasePlace);
    this.placeBtn.addEventListener('mousedown', (e) => e.stopPropagation());

    // Geser jari pada canvas 3D untuk memutar kamera
    this._onCanvasTouchStart = (e) => {
      if (this.lookTouchId !== null) return;
      const touch = e.changedTouches[0];
      if (!touch) return;
      this.lookTouchId = touch.identifier;
      this.lastLook.x = touch.clientX;
      this.lastLook.y = touch.clientY;
    };

    this._onCanvasTouchMove = (e) => {
      if (this.lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        const touch = e.changedTouches[i];
        if (touch.identifier === this.lookTouchId) {
          e.preventDefault();
          const dx = touch.clientX - this.lastLook.x;
          const dy = touch.clientY - this.lastLook.y;
          this.lastLook.x = touch.clientX;
          this.lastLook.y = touch.clientY;
          this.player.rotateBy(dx, dy);
          break;
        }
      }
    };

    this._onCanvasTouchEnd = (e) => {
      if (this.lookTouchId === null) return;
      for (let i = 0; i < e.changedTouches.length; i++) {
        if (e.changedTouches[i].identifier === this.lookTouchId) {
          this.lookTouchId = null;
          break;
        }
      }
    };

    this.canvas.addEventListener('touchstart', this._onCanvasTouchStart, { passive: true });
    this.canvas.addEventListener('touchmove', this._onCanvasTouchMove, { passive: false });
    this.canvas.addEventListener('touchend', this._onCanvasTouchEnd, { passive: true });
    this.canvas.addEventListener('touchcancel', this._onCanvasTouchEnd, { passive: true });
  }

  _updateJoystick(clientX, clientY) {
    let dx = clientX - this.joystickCenter.x;
    let dy = clientY - this.joystickCenter.y;
    const dist = Math.hypot(dx, dy);

    if (dist > MAX_RADIUS) {
      dx = (dx / dist) * MAX_RADIUS;
      dy = (dy / dist) * MAX_RADIUS;
    }

    this.knob.style.transform = `translate(${dx}px, ${dy}px)`;

    let nx = dx / MAX_RADIUS;
    let ny = dy / MAX_RADIUS;
    const mag = Math.hypot(nx, ny);
    if (mag < DEADZONE) {
      nx = 0;
      ny = 0;
    } else {
      const scaled = (mag - DEADZONE) / (1 - DEADZONE);
      nx = (nx / mag) * scaled;
      ny = (ny / mag) * scaled;
    }

    // Geser ke atas (-dy) berarti maju (+z)
    this.player.setMoveInput(nx, -ny);
  }

  _resetJoystick() {
    this.joystickPointerId = null;
    this.knob.style.transform = 'translate(0px, 0px)';
    this.player.setMoveInput(0, 0);
  }

  isEnabled() {
    return this.enabled;
  }

  setEnabled(enabled) {
    this.enabled = Boolean(enabled);
    this.root.classList.toggle('visible', this.enabled);
    this.root.setAttribute('aria-hidden', String(!this.enabled));
    if (!this.enabled) {
      this._resetJoystick();
      this.player.setVirtualBreak(false);
      this.player.setVirtualJump(false);
      this.player.setVirtualDescend(false);
    }
  }

  setFlying(flying) {
    this.isFlying = Boolean(flying);
    this.jumpBtn.textContent = this.isFlying ? 'Naik' : 'Lompat';
    this.descendBtn.classList.toggle('visible', this.isFlying);
  }

  dispose() {
    this.joystick.removeEventListener('pointerdown', this._onJoystickDown);
    this.joystick.removeEventListener('pointermove', this._onJoystickMove);
    this.joystick.removeEventListener('pointerup', this._onJoystickEnd);
    this.joystick.removeEventListener('pointercancel', this._onJoystickEnd);
    this.canvas.removeEventListener('touchstart', this._onCanvasTouchStart);
    this.canvas.removeEventListener('touchmove', this._onCanvasTouchMove);
    this.canvas.removeEventListener('touchend', this._onCanvasTouchEnd);
    this.canvas.removeEventListener('touchcancel', this._onCanvasTouchEnd);
    this.root.remove();
  }
}
