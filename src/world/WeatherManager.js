import * as THREE from 'three';

const VOLUME_XZ = 28;
const VOLUME_Y = 22;
const RAIN_COUNT = 420;
const SNOW_COUNT = 360;

const WEATHER_PRESETS = [
  { key: 'clear', label: 'Cerah', icon: '🌤️' },
  { key: 'rain', label: 'Hujan', icon: '🌧️' },
  { key: 'snow', label: 'Salju', icon: '❄️' },
];

export class WeatherManager {
  constructor(scene) {
    this.scene = scene;
    this.mode = 'clear';
    this.elapsed = 0;

    this.group = new THREE.Group();
    this.group.name = 'weather_effects';
    this.scene.add(this.group);

    this._buildRain();
    this._buildSnow();
    this.setWeather('clear');
  }

  _buildRain() {
    const positions = new Float32Array(RAIN_COUNT * 2 * 3);
    this.rainOffsets = new Float32Array(RAIN_COUNT * 3);
    for (let i = 0; i < RAIN_COUNT; i++) {
      const rx = (Math.random() - 0.5) * VOLUME_XZ;
      const ry = Math.random() * VOLUME_Y;
      const rz = (Math.random() - 0.5) * VOLUME_XZ;
      this.rainOffsets[i * 3] = rx;
      this.rainOffsets[i * 3 + 1] = ry;
      this.rainOffsets[i * 3 + 2] = rz;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.LineBasicMaterial({
      color: 0xaad8ff,
      transparent: true,
      opacity: 0.62,
      depthWrite: false,
    });
    this.rainLines = new THREE.LineSegments(geo, mat);
    this.rainLines.frustumCulled = false;
    this.rainLines.visible = false;
    this.group.add(this.rainLines);
  }

  _buildSnow() {
    const positions = new Float32Array(SNOW_COUNT * 3);
    this.snowOffsets = new Float32Array(SNOW_COUNT * 3);
    this.snowPhases = new Float32Array(SNOW_COUNT);
    for (let i = 0; i < SNOW_COUNT; i++) {
      this.snowOffsets[i * 3] = (Math.random() - 0.5) * VOLUME_XZ;
      this.snowOffsets[i * 3 + 1] = Math.random() * VOLUME_Y;
      this.snowOffsets[i * 3 + 2] = (Math.random() - 0.5) * VOLUME_XZ;
      this.snowPhases[i] = Math.random() * Math.PI * 2;
    }

    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
    const mat = new THREE.PointsMaterial({
      color: 0xffffff,
      size: 0.22,
      transparent: true,
      opacity: 0.88,
      depthWrite: false,
    });
    this.snowPoints = new THREE.Points(geo, mat);
    this.snowPoints.frustumCulled = false;
    this.snowPoints.visible = false;
    this.group.add(this.snowPoints);
  }

  getWeather() {
    return this.mode;
  }

  getWeatherInfo() {
    return WEATHER_PRESETS.find((w) => w.key === this.mode) || WEATHER_PRESETS[0];
  }

  setWeather(mode) {
    this.mode = WEATHER_PRESETS.some((w) => w.key === mode) ? mode : 'clear';
    this.rainLines.visible = this.mode === 'rain';
    this.snowPoints.visible = this.mode === 'snow';
    return this.getWeatherInfo();
  }

  cycleWeather() {
    const idx = WEATHER_PRESETS.findIndex((w) => w.key === this.mode);
    const next = WEATHER_PRESETS[(idx + 1) % WEATHER_PRESETS.length];
    return this.setWeather(next.key);
  }

  update(dt, playerPos) {
    if (this.mode === 'clear' || !playerPos) return;
    this.elapsed += dt;
    const baseY = playerPos.y - 4;

    if (this.mode === 'rain') {
      const posArr = this.rainLines.geometry.attributes.position.array;
      for (let i = 0; i < RAIN_COUNT; i++) {
        let ry = this.rainOffsets[i * 3 + 1] - 20 * dt;
        if (ry < 0) ry += VOLUME_Y;
        this.rainOffsets[i * 3 + 1] = ry;

        const wx = playerPos.x + this.rainOffsets[i * 3];
        const wy = baseY + ry;
        const wz = playerPos.z + this.rainOffsets[i * 3 + 2];

        const idx = i * 6;
        posArr[idx] = wx;
        posArr[idx + 1] = wy;
        posArr[idx + 2] = wz;
        posArr[idx + 3] = wx;
        posArr[idx + 4] = wy + 0.72;
        posArr[idx + 5] = wz;
      }
      this.rainLines.geometry.attributes.position.needsUpdate = true;
    } else if (this.mode === 'snow') {
      const posArr = this.snowPoints.geometry.attributes.position.array;
      for (let i = 0; i < SNOW_COUNT; i++) {
        let ry = this.snowOffsets[i * 3 + 1] - 2.4 * dt;
        if (ry < 0) ry += VOLUME_Y;
        this.snowOffsets[i * 3 + 1] = ry;

        const sway = Math.sin(this.elapsed * 1.4 + this.snowPhases[i]) * 0.6;
        posArr[i * 3] = playerPos.x + this.snowOffsets[i * 3] + sway;
        posArr[i * 3 + 1] = baseY + ry;
        posArr[i * 3 + 2] = playerPos.z + this.snowOffsets[i * 3 + 2] + sway * 0.5;
      }
      this.snowPoints.geometry.attributes.position.needsUpdate = true;
    }
  }
}
