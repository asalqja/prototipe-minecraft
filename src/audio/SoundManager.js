import { AUDIO_MUTED_KEY } from '../core/constants.js';
import { BLOCK_IDS } from '../world/BlockRegistry.js';

export class SoundManager {
  constructor() {
    this.ctx = null;
    this.noiseBuffer = null;
    this.rainSource = null;
    this.rainGain = null;
    this.rainWanted = false;
    this.muted = this._readMuted();
  }

  _readMuted() {
    try {
      return localStorage.getItem(AUDIO_MUTED_KEY) === 'true';
    } catch {
      return false;
    }
  }

  _saveMuted(val) {
    try {
      localStorage.setItem(AUDIO_MUTED_KEY, String(Boolean(val)));
    } catch {
      // Abaikan error storage
    }
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AudioCtx = window.AudioContext || window.webkitAudioContext;
        if (!AudioCtx) return false;
        this.ctx = new AudioCtx();
        this.noiseBuffer = this._createNoiseBuffer(this.ctx, 0.35);
      }
      if (this.ctx.state === 'suspended') {
        const res = this.ctx.resume();
        if (res && typeof res.catch === 'function') res.catch(() => {});
      }
      this._syncRainAmbient();
      return true;
    } catch {
      return false;
    }
  }

  _createNoiseBuffer(ctx, durationSec) {
    const length = Math.floor(ctx.sampleRate * durationSec);
    const buffer = ctx.createBuffer(1, length, ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    return buffer;
  }

  _ready() {
    if (this.muted || !this.ctx || this.ctx.state !== 'running') return false;
    return true;
  }

  _category(blockId) {
    if (blockId === BLOCK_IDS.WATER) return 'water';
    if (blockId === BLOCK_IDS.GLASS) return 'glass';
    if (blockId === BLOCK_IDS.WOOD || blockId === BLOCK_IDS.PLANKS) return 'wood';
    if (
      blockId === BLOCK_IDS.STONE ||
      blockId === BLOCK_IDS.COBBLESTONE ||
      blockId === BLOCK_IDS.BRICK
    ) {
      return 'stone';
    }
    return 'soft';
  }

  isMuted() {
    return this.muted;
  }

  setMuted(val) {
    this.muted = Boolean(val);
    this._saveMuted(this.muted);
    this._syncRainAmbient();
    return this.muted;
  }

  setRainAmbient(active) {
    this.rainWanted = Boolean(active);
    this._syncRainAmbient();
  }

  _syncRainAmbient() {
    try {
      const shouldPlay = this.rainWanted && !this.muted && this.ctx && this.ctx.state === 'running';
      if (shouldPlay) {
        if (!this.rainSource) {
          const src = this.ctx.createBufferSource();
          src.buffer = this._createNoiseBuffer(this.ctx, 1.5);
          src.loop = true;

          const filter = this.ctx.createBiquadFilter();
          filter.type = 'lowpass';
          filter.frequency.setValueAtTime(950, this.ctx.currentTime);

          const gain = this.ctx.createGain();
          gain.gain.setValueAtTime(0.0001, this.ctx.currentTime);

          src.connect(filter);
          filter.connect(gain);
          gain.connect(this.ctx.destination);
          src.start();

          this.rainSource = src;
          this.rainGain = gain;
        }
        this.rainGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.rainGain.gain.linearRampToValueAtTime(0.032, this.ctx.currentTime + 0.35);
      } else if (this.rainGain && this.ctx) {
        this.rainGain.gain.cancelScheduledValues(this.ctx.currentTime);
        this.rainGain.gain.linearRampToValueAtTime(0.0001, this.ctx.currentTime + 0.2);
      }
    } catch {
      // Abaikan error Web Audio
    }
  }

  toggleMute() {
    return this.setMuted(!this.muted);
  }

  _playNoiseBurst({ freq, q = 1.6, filterType = 'bandpass', duration = 0.08, gain = 0.08 }) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(freq, now);
    filter.Q.setValueAtTime(q, now);

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    src.connect(filter);
    filter.connect(amp);
    amp.connect(ctx.destination);

    src.start(now);
    src.stop(now + duration + 0.02);
  }

  _playTone({ type = 'triangle', startFreq, endFreq, duration = 0.09, gain = 0.08 }) {
    const ctx = this.ctx;
    const now = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, now);
    if (endFreq !== undefined) {
      osc.frequency.exponentialRampToValueAtTime(Math.max(30, endFreq), now + duration);
    }

    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0.0001, now);
    amp.gain.linearRampToValueAtTime(gain, now + 0.006);
    amp.gain.exponentialRampToValueAtTime(0.0001, now + duration);

    osc.connect(amp);
    amp.connect(ctx.destination);

    osc.start(now);
    osc.stop(now + duration + 0.02);
  }

  playCrack(blockId, stage = 0) {
    if (!this._ready()) return;
    try {
      const cat = this._category(blockId);
      const lift = 1 + stage * 0.08;
      if (cat === 'glass') {
        this._playTone({
          type: 'sine',
          startFreq: 1650 * lift,
          endFreq: 1320 * lift,
          duration: 0.04,
          gain: 0.045,
        });
      } else if (cat === 'wood') {
        this._playTone({
          type: 'triangle',
          startFreq: 210 * lift,
          endFreq: 130,
          duration: 0.05,
          gain: 0.06,
        });
      } else if (cat === 'stone') {
        this._playNoiseBurst({
          freq: 1100 * lift,
          q: 2.2,
          duration: 0.05,
          gain: 0.065,
        });
      } else {
        this._playNoiseBurst({
          freq: 520 * lift,
          q: 1.4,
          duration: 0.055,
          gain: 0.055,
        });
      }
    } catch {
      // Abaikan error Web Audio
    }
  }

  playBreak(blockId) {
    if (!this._ready()) return;
    try {
      const cat = this._category(blockId);
      if (cat === 'glass') {
        this._playNoiseBurst({ freq: 3400, filterType: 'highpass', q: 0.9, duration: 0.14, gain: 0.11 });
        this._playTone({ type: 'sine', startFreq: 2200, endFreq: 1180, duration: 0.12, gain: 0.06 });
        this._playTone({ type: 'sine', startFreq: 2850, endFreq: 1700, duration: 0.09, gain: 0.045 });
      } else if (cat === 'wood') {
        this._playTone({ type: 'triangle', startFreq: 195, endFreq: 90, duration: 0.11, gain: 0.12 });
        this._playNoiseBurst({ freq: 620, q: 1.6, duration: 0.08, gain: 0.07 });
      } else if (cat === 'stone') {
        this._playNoiseBurst({ freq: 1350, q: 1.8, duration: 0.11, gain: 0.13 });
        this._playTone({ type: 'square', startFreq: 165, endFreq: 72, duration: 0.08, gain: 0.045 });
      } else {
        this._playNoiseBurst({ freq: 600, q: 1.0, duration: 0.1, gain: 0.1 });
        this._playTone({ type: 'sine', startFreq: 140, endFreq: 75, duration: 0.07, gain: 0.05 });
      }
    } catch {
      // Abaikan error Web Audio
    }
  }

  playPlace(blockId) {
    if (!this._ready()) return;
    try {
      const cat = this._category(blockId);
      if (cat === 'water') {
        this.playSplash(0.75);
      } else if (cat === 'glass') {
        this._playTone({ type: 'sine', startFreq: 1300, endFreq: 1720, duration: 0.065, gain: 0.065 });
      } else if (cat === 'wood') {
        this._playTone({ type: 'triangle', startFreq: 240, endFreq: 160, duration: 0.075, gain: 0.1 });
      } else if (cat === 'stone') {
        this._playTone({ type: 'triangle', startFreq: 310, endFreq: 185, duration: 0.07, gain: 0.09 });
        this._playNoiseBurst({ freq: 950, q: 2.0, duration: 0.045, gain: 0.05 });
      } else {
        this._playTone({ type: 'sine', startFreq: 190, endFreq: 115, duration: 0.065, gain: 0.085 });
        this._playNoiseBurst({ freq: 480, q: 1.2, duration: 0.05, gain: 0.045 });
      }
    } catch {
      // Abaikan error Web Audio
    }
  }

  playSplash(scale = 1.0) {
    if (!this._ready()) return;
    try {
      this._playNoiseBurst({
        freq: 780,
        q: 1.1,
        filterType: 'bandpass',
        duration: 0.14,
        gain: 0.095 * scale,
      });
      this._playTone({
        type: 'sine',
        startFreq: 260,
        endFreq: 480,
        duration: 0.09,
        gain: 0.045 * scale,
      });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playJump() {
    if (!this._ready()) return;
    try {
      this._playTone({
        type: 'sine',
        startFreq: 165,
        endFreq: 290,
        duration: 0.095,
        gain: 0.045,
      });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playBuildChord() {
    if (!this._ready()) return;
    try {
      this._playTone({ type: 'triangle', startFreq: 280, endFreq: 340, duration: 0.14, gain: 0.075 });
      this._playTone({ type: 'triangle', startFreq: 420, endFreq: 520, duration: 0.16, gain: 0.055 });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playUndo() {
    if (!this._ready()) return;
    try {
      this._playTone({ type: 'sine', startFreq: 310, endFreq: 200, duration: 0.08, gain: 0.055 });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playPortalWarp() {
    if (!this._ready()) return;
    try {
      this._playTone({ type: 'sine', startFreq: 220, endFreq: 660, duration: 0.34, gain: 0.09 });
      this._playTone({ type: 'triangle', startFreq: 330, endFreq: 880, duration: 0.3, gain: 0.06 });
      this._playNoiseBurst({ freq: 1400, q: 2.0, filterType: 'bandpass', duration: 0.25, gain: 0.05 });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playCraft() {
    if (!this._ready()) return;
    try {
      this._playTone({ type: 'triangle', startFreq: 480, endFreq: 640, duration: 0.09, gain: 0.085 });
      setTimeout(() => {
        if (!this._ready()) return;
        this._playTone({ type: 'triangle', startFreq: 660, endFreq: 880, duration: 0.12, gain: 0.08 });
      }, 75);
    } catch {
      // Abaikan error Web Audio
    }
  }

  playFuse() {
    if (!this._ready()) return;
    try {
      this._playNoiseBurst({ freq: 2600, q: 1.5, filterType: 'highpass', duration: 0.45, gain: 0.06 });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playExplosion() {
    if (!this._ready()) return;
    try {
      this._playTone({ type: 'sawtooth', startFreq: 120, endFreq: 32, duration: 0.45, gain: 0.16 });
      this._playNoiseBurst({ freq: 280, q: 0.7, filterType: 'lowpass', duration: 0.5, gain: 0.18 });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playDoor(opening = true) {
    if (!this._ready()) return;
    try {
      this._playTone({
        type: 'triangle',
        startFreq: opening ? 190 : 270,
        endFreq: opening ? 280 : 155,
        duration: 0.095,
        gain: 0.09,
      });
    } catch {
      // Abaikan error Web Audio
    }
  }

  playHurt() {
    if (!this._ready()) return;
    try {
      this._playTone({ type: 'square', startFreq: 160, endFreq: 75, duration: 0.14, gain: 0.085 });
    } catch {
      // Abaikan error Web Audio
    }
  }
}
