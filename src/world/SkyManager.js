import * as THREE from 'three';

const CYCLE_DURATION_SEC = 120;
const ORBIT_CENTER = new THREE.Vector3(32, 8, 32);
const ORBIT_RADIUS = 72;
const UNDERWATER_FOG_COLOR = new THREE.Color(0x1d5e8a);
const RAIN_SKY_TINT = new THREE.Color(0x5d6e82);
const SNOW_SKY_TINT = new THREE.Color(0xc8d9e8);

const PHASE_PRESETS = [
  { key: 'day', label: 'Siang', icon: '☀️', time: 0.26 },
  { key: 'sunset', label: 'Sore', icon: '🌅', time: 0.50 },
  { key: 'night', label: 'Malam', icon: '🌙', time: 0.76 },
  { key: 'dawn', label: 'Pagi', icon: '🌤️', time: 0.02 },
];

// Keyframes untuk interpolasi langit, kabut, pencahayaan, awan, dan bintang
const SKY_KEYS = [
  {
    t: 0.0, // Pagi (Dawn)
    sky: new THREE.Color(0xf6b17a),
    hemiSky: new THREE.Color(0xffe1c2),
    hemiGround: new THREE.Color(0x6c6154),
    hemiInt: 0.55,
    sunCol: new THREE.Color(0xffc994),
    sunInt: 0.70,
    cloudCol: new THREE.Color(0xffe8d6),
    starOpacity: 0.15,
  },
  {
    t: 0.25, // Siang (Day)
    sky: new THREE.Color(0x87ceeb),
    hemiSky: new THREE.Color(0xdff4ff),
    hemiGround: new THREE.Color(0x6b7c59),
    hemiInt: 0.78,
    sunCol: new THREE.Color(0xfff7e6),
    sunInt: 0.90,
    cloudCol: new THREE.Color(0xffffff),
    starOpacity: 0.0,
  },
  {
    t: 0.5, // Sore (Sunset)
    sky: new THREE.Color(0xe67e51),
    hemiSky: new THREE.Color(0xffb585),
    hemiGround: new THREE.Color(0x523b34),
    hemiInt: 0.48,
    sunCol: new THREE.Color(0xff9b54),
    sunInt: 0.72,
    cloudCol: new THREE.Color(0xffcbb3),
    starOpacity: 0.22,
  },
  {
    t: 0.75, // Malam (Night)
    sky: new THREE.Color(0x0f192d),
    hemiSky: new THREE.Color(0x3a527a),
    hemiGround: new THREE.Color(0x1b2430),
    hemiInt: 0.28,
    sunCol: new THREE.Color(0x8fb3e8),
    sunInt: 0.24,
    cloudCol: new THREE.Color(0x3b4d6b),
    starOpacity: 0.92,
  },
];

function lerpKey(a, b, alpha, out) {
  out.sky.copy(a.sky).lerp(b.sky, alpha);
  out.hemiSky.copy(a.hemiSky).lerp(b.hemiSky, alpha);
  out.hemiGround.copy(a.hemiGround).lerp(b.hemiGround, alpha);
  out.hemiInt = a.hemiInt + (b.hemiInt - a.hemiInt) * alpha;
  out.sunCol.copy(a.sunCol).lerp(b.sunCol, alpha);
  out.sunInt = a.sunInt + (b.sunInt - a.sunInt) * alpha;
  out.cloudCol.copy(a.cloudCol).lerp(b.cloudCol, alpha);
  out.starOpacity = a.starOpacity + (b.starOpacity - a.starOpacity) * alpha;
}

function createStarfield() {
  const count = 160;
  const positions = new Float32Array(count * 3);
  let seed = 4242;
  const rng = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  for (let i = 0; i < count; i++) {
    const theta = rng() * Math.PI * 2;
    const phi = Math.acos(0.18 + rng() * 0.82); // belahan langit atas
    const r = 82;
    positions[i * 3] = ORBIT_CENTER.x + r * Math.sin(phi) * Math.cos(theta);
    positions[i * 3 + 1] = ORBIT_CENTER.y + r * Math.cos(phi);
    positions[i * 3 + 2] = ORBIT_CENTER.z + r * Math.sin(phi) * Math.sin(theta);
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(positions, 3));
  const mat = new THREE.PointsMaterial({
    color: 0xffffff,
    size: 0.9,
    sizeAttenuation: true,
    transparent: true,
    opacity: 0,
    fog: false,
    depthWrite: false,
  });
  const stars = new THREE.Points(geo, mat);
  stars.name = 'sky_stars';
  return stars;
}

function createVoxelClouds() {
  const boxes = [
    [-16, 26, -12, 10, 1.3, 5],
    [-12, 27, -11, 5, 0.9, 3],
    [4, 26.2, -16, 12, 1.3, 5],
    [26, 26.8, -10, 11, 1.3, 6],
    [46, 26.0, -4, 10, 1.3, 5],
    [-14, 26.4, 8, 9, 1.3, 6],
    [8, 27.2, 10, 13, 1.3, 6],
    [12, 28.0, 11, 6, 0.9, 3],
    [32, 26.3, 14, 10, 1.3, 5],
    [52, 26.5, 20, 12, 1.3, 5],
    [-8, 26.1, 28, 10, 1.3, 5],
    [16, 27.0, 32, 14, 1.3, 6],
    [40, 26.4, 38, 11, 1.3, 5],
    [4, 26.6, 48, 10, 1.3, 5],
    [28, 26.8, 52, 12, 1.3, 6],
    [50, 26.2, 50, 9, 1.3, 5],
    [-10, 26.5, 44, 8, 1.3, 4],
    [20, 26.3, 4, 8, 1.3, 4],
  ];

  const positions = [];
  const normals = [];
  const indices = [];
  let vBase = 0;

  const cubeFaces = [
    { n: [0, 0, 1], c: [[0,0,1],[1,0,1],[1,1,1],[0,1,1]] },
    { n: [0, 0, -1], c: [[1,0,0],[0,0,0],[0,1,0],[1,1,0]] },
    { n: [1, 0, 0], c: [[1,0,1],[1,0,0],[1,1,0],[1,1,1]] },
    { n: [-1, 0, 0], c: [[0,0,0],[0,0,1],[0,1,1],[0,1,0]] },
    { n: [0, 1, 0], c: [[0,1,1],[1,1,1],[1,1,0],[0,1,0]] },
    { n: [0, -1, 0], c: [[0,0,0],[1,0,0],[1,0,1],[0,0,1]] },
  ];

  for (const [bx, by, bz, sx, sy, sz] of boxes) {
    for (const face of cubeFaces) {
      for (const [cx, cy, cz] of face.c) {
        positions.push(bx + cx * sx, by + cy * sy, bz + cz * sz);
        normals.push(face.n[0], face.n[1], face.n[2]);
      }
      indices.push(vBase, vBase + 1, vBase + 2, vBase, vBase + 2, vBase + 3);
      vBase += 4;
    }
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
  geo.setIndex(indices);

  const mat = new THREE.MeshBasicMaterial({
    color: 0xffffff,
    transparent: true,
    opacity: 0.82,
    fog: true,
  });

  const mesh = new THREE.Mesh(geo, mat);
  mesh.name = 'voxel_clouds';
  return mesh;
}

export class SkyManager {
  constructor(scene, hemiLight, sunLight) {
    this.scene = scene;
    this.hemiLight = hemiLight;
    this.sunLight = sunLight;
    this.timeOfDay = 0.26; // Mulai di siang cerah
    this.isUnderwater = false;
    this.weather = 'clear';

    this.group = new THREE.Group();
    this.group.name = 'sky_manager';

    // Matahari
    const sunGeo = new THREE.PlaneGeometry(6.0, 6.0);
    const sunMat = new THREE.MeshBasicMaterial({
      color: 0xfff6cc,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.sunMesh = new THREE.Mesh(sunGeo, sunMat);
    this.sunMesh.name = 'sky_sun';

    const haloGeo = new THREE.PlaneGeometry(9.2, 9.2);
    const haloMat = new THREE.MeshBasicMaterial({
      color: 0xffe8a3,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      fog: false,
      depthWrite: false,
    });
    this.sunHalo = new THREE.Mesh(haloGeo, haloMat);
    this.sunHalo.position.z = -0.1;
    this.sunMesh.add(this.sunHalo);
    this.group.add(this.sunMesh);

    // Bulan
    const moonGeo = new THREE.PlaneGeometry(4.6, 4.6);
    const moonMat = new THREE.MeshBasicMaterial({
      color: 0xdbeafe,
      side: THREE.DoubleSide,
      fog: false,
    });
    this.moonMesh = new THREE.Mesh(moonGeo, moonMat);
    this.moonMesh.name = 'sky_moon';
    this.group.add(this.moonMesh);

    // Bintang & Awan voxel
    this.stars = createStarfield();
    this.group.add(this.stars);

    this.clouds = createVoxelClouds();
    this.cloudsOffset = 0;
    this.group.add(this.clouds);

    this.scene.add(this.group);

    this._interp = {
      sky: new THREE.Color(),
      hemiSky: new THREE.Color(),
      hemiGround: new THREE.Color(),
      hemiInt: 0.78,
      sunCol: new THREE.Color(),
      sunInt: 0.9,
      cloudCol: new THREE.Color(),
      starOpacity: 0,
    };

    this._apply();
  }

  _wrapTime(t) {
    return ((t % 1) + 1) % 1;
  }

  getTimeOfDay() {
    return this.timeOfDay;
  }

  setTimeOfDay(t) {
    if (typeof t !== 'number' || Number.isNaN(t)) return;
    this.timeOfDay = this._wrapTime(t);
    this._apply();
  }

  getPhaseInfo() {
    const t = this.timeOfDay;
    if (t >= 0.12 && t < 0.40) return PHASE_PRESETS[0]; // Siang
    if (t >= 0.40 && t < 0.62) return PHASE_PRESETS[1]; // Sore
    if (t >= 0.62 && t < 0.88) return PHASE_PRESETS[2]; // Malam
    return PHASE_PRESETS[3]; // Pagi
  }

  cyclePhase() {
    const current = this.getPhaseInfo();
    const idx = PHASE_PRESETS.findIndex((p) => p.key === current.key);
    const next = PHASE_PRESETS[(idx + 1) % PHASE_PRESETS.length];
    this.setTimeOfDay(next.time);
    return next;
  }

  setUnderwater(val) {
    const next = Boolean(val);
    if (this.isUnderwater === next) return;
    this.isUnderwater = next;
    this._apply();
  }

  setWeather(mode) {
    const next = mode === 'rain' || mode === 'snow' ? mode : 'clear';
    if (this.weather === next) return;
    this.weather = next;
    this._apply();
  }

  update(dt) {
    this.timeOfDay = this._wrapTime(this.timeOfDay + dt / CYCLE_DURATION_SEC);
    this.cloudsOffset += dt * 1.15;
    if (this.cloudsOffset > 48) this.cloudsOffset -= 96;
    this.clouds.position.x = this.cloudsOffset;
    this._apply();
  }

  _apply() {
    const t = this.timeOfDay;

    // Cari pasangan keyframe di sekitar t
    let a = SKY_KEYS[SKY_KEYS.length - 1];
    let b = SKY_KEYS[0];
    let span = 0.25;
    let local = 0;

    for (let i = 0; i < SKY_KEYS.length; i++) {
      const k1 = SKY_KEYS[i];
      const k2 = SKY_KEYS[(i + 1) % SKY_KEYS.length];
      const t2 = k2.t > k1.t ? k2.t : k2.t + 1;
      const tc = t >= k1.t ? t : t + 1;
      if (tc >= k1.t && tc <= t2) {
        a = k1;
        b = k2;
        span = t2 - k1.t;
        local = (tc - k1.t) / span;
        break;
      }
    }

    lerpKey(a, b, local, this._interp);

    // Modifikasi warna langit & intensitas matahari saat Hujan / Salju
    if (this.weather === 'rain') {
      this._interp.sky.lerp(RAIN_SKY_TINT, 0.58);
      this._interp.cloudCol.lerp(RAIN_SKY_TINT, 0.52);
      this._interp.sunInt *= 0.58;
      this._interp.starOpacity *= 0.15;
    } else if (this.weather === 'snow') {
      this._interp.sky.lerp(SNOW_SKY_TINT, 0.52);
      this._interp.cloudCol.lerp(SNOW_SKY_TINT, 0.45);
      this._interp.sunInt *= 0.78;
      this._interp.starOpacity *= 0.35;
    }

    // Langit & kabut (berubah biru rapat saat menyelam di bawah air)
    if (this.isUnderwater) {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(UNDERWATER_FOG_COLOR);
      } else {
        this.scene.background = UNDERWATER_FOG_COLOR.clone();
      }
      if (this.scene.fog) {
        this.scene.fog.color.copy(UNDERWATER_FOG_COLOR);
        this.scene.fog.near = 2;
        this.scene.fog.far = 18;
      }
    } else {
      if (this.scene.background instanceof THREE.Color) {
        this.scene.background.copy(this._interp.sky);
      } else {
        this.scene.background = this._interp.sky.clone();
      }
      if (this.scene.fog) {
        this.scene.fog.color.copy(this._interp.sky);
        this.scene.fog.near = 38;
        this.scene.fog.far = 92;
      }
    }

    // Pencahayaan utama
    this.hemiLight.color.copy(this._interp.hemiSky);
    this.hemiLight.groundColor.copy(this._interp.hemiGround);
    this.hemiLight.intensity = this._interp.hemiInt;
    this.sunLight.color.copy(this._interp.sunCol);
    this.sunLight.intensity = this._interp.sunInt;

    // Orbit matahari (t=0 terbit, t=0.25 puncak, t=0.50 terbenam, t=0.75 malam)
    const sunAngle = t * Math.PI * 2;
    const sx = ORBIT_CENTER.x + Math.cos(sunAngle) * ORBIT_RADIUS;
    const sy = ORBIT_CENTER.y + Math.sin(sunAngle) * ORBIT_RADIUS;
    const sz = ORBIT_CENTER.z + Math.sin(sunAngle) * -10;

    this.sunMesh.position.set(sx, sy, sz);
    this.sunMesh.lookAt(ORBIT_CENTER);
    this.sunMesh.visible = sy > ORBIT_CENTER.y - 10;

    // Bulan berlawanan posisi dengan matahari
    const mx = ORBIT_CENTER.x - Math.cos(sunAngle) * ORBIT_RADIUS;
    const my = ORBIT_CENTER.y - Math.sin(sunAngle) * ORBIT_RADIUS;
    const mz = ORBIT_CENTER.z + Math.sin(sunAngle) * 10;

    this.moonMesh.position.set(mx, my, mz);
    this.moonMesh.lookAt(ORBIT_CENTER);
    this.moonMesh.visible = my > ORBIT_CENTER.y - 10;

    // Arah sumber cahaya mengikuti matahari saat siang/sore, bulan saat malam
    if (sy >= ORBIT_CENTER.y - 2) {
      this.sunLight.position.set(sx, Math.max(8, sy), sz);
    } else {
      this.sunLight.position.set(mx, Math.max(10, my), mz);
    }

    // Bintang & warna awan
    this.stars.material.opacity = this._interp.starOpacity;
    this.stars.visible = this._interp.starOpacity > 0.02;
    this.clouds.material.color.copy(this._interp.cloudCol);
  }
}
