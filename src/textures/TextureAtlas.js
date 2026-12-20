import * as THREE from 'three';
import { getBlockDef } from '../world/BlockRegistry.js';

const TILE_SIZE = 16;
const ATLAS_COLS = 32; // 32 x 16 = 512px (power of two)
const ATLAS_WIDTH = TILE_SIZE * ATLAS_COLS;
const ATLAS_HEIGHT = TILE_SIZE;

// PRNG deterministik agar tekstur pixel-art konsisten tiap load
function createRng(seed) {
  let a = seed >>> 0;
  return function next() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makeTileCanvas() {
  const c = document.createElement('canvas');
  c.width = TILE_SIZE;
  c.height = TILE_SIZE;
  return c;
}

function fillPixel(ctx, x, y, color) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, 1, 1);
}

function drawDirt(ctx, seed) {
  const rng = createRng(seed);
  const palette = ['#8b5e3c', '#825636', '#966844', '#744b2d', '#a0704b'];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      let color = palette[0];
      if (r < 0.22) color = palette[1];
      else if (r < 0.36) color = palette[2];
      else if (r < 0.48) color = palette[3];
      else if (r < 0.56) color = palette[4];
      else if (r > 0.96) color = '#6b6560'; // kerikil kecil
      fillPixel(ctx, x, y, color);
    }
  }
}

function drawGrassTop(ctx) {
  const rng = createRng(101);
  const palette = ['#5ea83a', '#539931', '#69b542', '#478629', '#74c24c'];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      let color = palette[0];
      if (r < 0.25) color = palette[1];
      else if (r < 0.45) color = palette[2];
      else if (r < 0.57) color = palette[3];
      else if (r < 0.66) color = palette[4];
      fillPixel(ctx, x, y, color);
    }
  }
}

function drawGrassSide(ctx) {
  drawDirt(ctx, 202);
  const rng = createRng(203);
  const grassPalette = ['#5ea83a', '#539931', '#6cbe43', '#468329'];
  // Pola overhang rumput bergerigi di sisi atas (3-5 px)
  const depths = [3, 4, 3, 5, 4, 3, 3, 4, 5, 4, 3, 4, 5, 3, 4, 3];
  for (let x = 0; x < TILE_SIZE; x++) {
    const d = depths[x];
    for (let y = 0; y < d; y++) {
      const r = rng();
      let color = grassPalette[0];
      if (y === d - 1) color = '#468329';
      else if (r < 0.3) color = grassPalette[1];
      else if (r < 0.55) color = grassPalette[2];
      else if (r < 0.7) color = grassPalette[3];
      fillPixel(ctx, x, y, color);
    }
    // Bayangan halus tepat di bawah bibir rumput
    if (d < TILE_SIZE) {
      fillPixel(ctx, x, d, '#5e3c23');
    }
  }
}

function drawStone(ctx) {
  const rng = createRng(303);
  const base = ['#83878c', '#7a7e83', '#8f9398', '#6e7277', '#9aa0a6'];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      let color = base[0];
      if (r < 0.25) color = base[1];
      else if (r < 0.48) color = base[2];
      else if (r < 0.62) color = base[3];
      else if (r < 0.74) color = base[4];
      fillPixel(ctx, x, y, color);
    }
  }
  // Urat / retakan horizontal tipis khas batu pixel-art
  const veins = [
    [2, 3, 5, '#64686d'],
    [9, 4, 4, '#a2a7ad'],
    [1, 8, 6, '#a2a7ad'],
    [8, 9, 5, '#5f6368'],
    [3, 12, 7, '#64686d'],
    [10, 14, 4, '#9ea3a8'],
  ];
  for (const [sx, sy, len, col] of veins) {
    for (let i = 0; i < len; i++) {
      fillPixel(ctx, (sx + i) % TILE_SIZE, sy, col);
    }
  }
}

function drawWoodTop(ctx) {
  const rng = createRng(404);
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const border = x === 0 || y === 0 || x === TILE_SIZE - 1 || y === TILE_SIZE - 1;
      const dist = Math.max(Math.abs(x - 7.5), Math.abs(y - 7.5));
      let color = '#c49a6c';
      if (border) {
        color = rng() > 0.35 ? '#5a3b20' : '#4a2f18';
      } else if (dist > 5.5) {
        color = rng() > 0.4 ? '#9e7245' : '#8d6237';
      } else if (dist > 4.0) {
        color = rng() > 0.4 ? '#c9a173' : '#bc9264';
      } else if (dist > 2.5) {
        color = rng() > 0.4 ? '#a87d50' : '#9c7145';
      } else if (dist > 1.0) {
        color = rng() > 0.4 ? '#d6b184' : '#caa476';
      } else {
        color = '#996f44';
      }
      fillPixel(ctx, x, y, color);
    }
  }
}

function drawWoodSide(ctx) {
  const rng = createRng(505);
  const colTones = [
    '#5c3c22', '#734d2c', '#492f19', '#855b36',
    '#664226', '#7b5330', '#52341c', '#6c4729',
    '#5e3d23', '#7f5633', '#4b301a', '#724c2b',
    '#5a3920', '#825834', '#50321b', '#694527',
  ];
  for (let x = 0; x < TILE_SIZE; x++) {
    for (let y = 0; y < TILE_SIZE; y++) {
      let color = colTones[x];
      const r = rng();
      if (r < 0.22) color = '#472d18';
      else if (r > 0.84) color = '#8d623a';
      fillPixel(ctx, x, y, color);
    }
  }
  // Detail alur kulit kayu
  const knots = [
    [3, 5], [3, 6], [7, 10], [7, 11], [12, 3], [12, 4], [14, 12],
  ];
  for (const [kx, ky] of knots) {
    fillPixel(ctx, kx, ky, '#3b2412');
  }
}

function drawGlass(ctx) {
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  // Isi kaca semi-transparan biru muda
  ctx.fillStyle = 'rgba(185, 232, 255, 0.24)';
  ctx.fillRect(1, 1, TILE_SIZE - 2, TILE_SIZE - 2);

  // Bingkai dalam tipis
  ctx.fillStyle = 'rgba(140, 200, 225, 0.55)';
  for (let i = 1; i < TILE_SIZE - 1; i++) {
    ctx.fillRect(i, 1, 1, 1);
    ctx.fillRect(i, TILE_SIZE - 2, 1, 1);
    ctx.fillRect(1, i, 1, 1);
    ctx.fillRect(TILE_SIZE - 2, i, 1, 1);
  }

  // Bingkai luar putih-cyan tegas
  ctx.fillStyle = 'rgba(225, 248, 255, 0.92)';
  for (let i = 0; i < TILE_SIZE; i++) {
    ctx.fillRect(i, 0, 1, 1);
    ctx.fillRect(i, TILE_SIZE - 1, 1, 1);
    ctx.fillRect(0, i, 1, 1);
    ctx.fillRect(TILE_SIZE - 1, i, 1, 1);
  }

  // Kilau diagonal putih
  ctx.fillStyle = 'rgba(255, 255, 255, 0.85)';
  const shine = [
    [3, 3], [4, 3], [3, 4],
    [10, 11], [11, 10], [11, 11], [12, 10],
  ];
  for (const [sx, sy] of shine) {
    ctx.fillRect(sx, sy, 1, 1);
  }
}

function drawPlanks(ctx) {
  const rng = createRng(606);
  const tones = ['#c89c62', '#b98c52', '#d5aa70', '#b1844c'];
  for (let y = 0; y < TILE_SIZE; y++) {
    const rowBand = Math.floor(y / 4);
    const isSeamY = y % 4 === 0;
    for (let x = 0; x < TILE_SIZE; x++) {
      const jointOffset = (rowBand % 2 === 0 ? 7 : 3);
      const isJointX = (x === jointOffset || (rowBand % 2 === 1 && x === 12)) && !isSeamY;
      if (isSeamY) {
        fillPixel(ctx, x, y, rng() > 0.3 ? '#6d4b26' : '#5e3f1f');
      } else if (isJointX) {
        fillPixel(ctx, x, y, '#7a552b');
      } else {
        const r = rng();
        let color = tones[rowBand % tones.length];
        if (r < 0.2) color = '#a87d47';
        else if (r > 0.82) color = '#dab37d';
        else if (y % 4 === 3 && r < 0.5) color = '#9e7340';
        fillPixel(ctx, x, y, color);
      }
    }
  }
}

function drawCobblestone(ctx) {
  const rng = createRng(707);
  // Latar celah mortar gelap
  ctx.fillStyle = '#484b50';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Batu bulat tak beraturan (x, y, w, h, color)
  const stones = [
    [1, 1, 6, 4, '#8c9096'],
    [8, 1, 7, 5, '#73777d'],
    [0, 6, 4, 4, '#9fa3a8'],
    [5, 6, 6, 4, '#7d8187'],
    [12, 7, 4, 4, '#8c9096'],
    [1, 11, 7, 4, '#73777d'],
    [9, 12, 6, 3, '#9fa3a8'],
  ];

  for (const [sx, sy, sw, sh, baseCol] of stones) {
    for (let dy = 0; dy < sh; dy++) {
      for (let dx = 0; dx < sw; dx++) {
        // Bulatkan sudut batu besar
        const isCorner =
          sw >= 5 &&
          sh >= 4 &&
          ((dx === 0 && dy === 0) ||
            (dx === sw - 1 && dy === 0) ||
            (dx === 0 && dy === sh - 1) ||
            (dx === sw - 1 && dy === sh - 1));
        if (isCorner) continue;

        let col = baseCol;
        const r = rng();
        if (dy === 0 && r > 0.25) col = '#a9adb2'; // highlight tepi atas
        else if (dy === sh - 1 && r > 0.2) col = '#5a5d63'; // bayangan bawah
        else if (r < 0.2) col = '#666a70';
        fillPixel(ctx, (sx + dx) % TILE_SIZE, (sy + dy) % TILE_SIZE, col);
      }
    }
  }
}

function drawBrick(ctx) {
  const rng = createRng(808);
  const brickTones = ['#a94b39', '#963f2f', '#bc5845', '#8f3b2c'];
  for (let y = 0; y < TILE_SIZE; y++) {
    const row = Math.floor(y / 4);
    const isMortarY = y % 4 === 3;
    for (let x = 0; x < TILE_SIZE; x++) {
      const offset = row % 2 === 0 ? 0 : 4;
      const isMortarX = ((x + offset) % 8) === 7;
      if (isMortarY || isMortarX) {
        fillPixel(ctx, x, y, rng() > 0.35 ? '#c5c2bc' : '#b2aea7');
      } else {
        const brickIdx = row * 3 + Math.floor((x + offset) / 8);
        let col = brickTones[brickIdx % brickTones.length];
        const r = rng();
        if (r < 0.18) col = '#7f3326';
        else if (r > 0.85) col = '#c86552';
        fillPixel(ctx, x, y, col);
      }
    }
  }
}

function drawSand(ctx) {
  const rng = createRng(909);
  const palette = ['#e4d49e', '#d9c78d', '#efe2b2', '#cbb77b'];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      let col = palette[0];
      if (r < 0.28) col = palette[1];
      else if (r < 0.50) col = palette[2];
      else if (r < 0.64) col = palette[3];
      else if (r > 0.96) col = '#c2ad70';
      fillPixel(ctx, x, y, col);
    }
  }
}

function drawLeaves(ctx) {
  const rng = createRng(1010);
  const palette = ['#3d7d2a', '#2f6620', '#4f9637', '#224d17', '#61ab44'];
  // Dasar gelap agar daun tampak berlapis-lapis
  ctx.fillStyle = palette[3];
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      // Kluster daun berbasis pola koordinat sederhana
      const cluster = ((x + y * 2) % 5 === 0) || ((x * 3 - y) % 7 === 0);
      if (r < 0.16 && !cluster) continue; // biarkan bayangan gelap terlihat
      let col = palette[0];
      if (r < 0.36) col = palette[1];
      else if (r < 0.68) col = palette[2];
      else if (r > 0.84) col = palette[4];
      fillPixel(ctx, x, y, col);
    }
  }
}

function drawLamp(ctx) {
  const rng = createRng(1111);
  // Latar kristal emas hangat
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const border = x === 0 || y === 0 || x === TILE_SIZE - 1 || y === TILE_SIZE - 1;
      const innerRim =
        x === 1 || y === 1 || x === TILE_SIZE - 2 || y === TILE_SIZE - 2;
      if (border) {
        fillPixel(ctx, x, y, '#8f5e20');
      } else if (innerRim) {
        fillPixel(ctx, x, y, rng() > 0.35 ? '#c98422' : '#e6a637');
      } else {
        const dist = Math.hypot(x - 7.5, y - 7.5);
        const r = rng();
        let col = '#ffdc73';
        if (dist < 3.4) {
          col = r > 0.25 ? '#fff6c4' : '#ffea94';
        } else if (dist < 5.4) {
          col = r > 0.4 ? '#ffdc73' : '#f2bd49';
        } else {
          col = r > 0.45 ? '#e6a637' : '#d18d28';
        }
        fillPixel(ctx, x, y, col);
      }
    }
  }
  // Rangka silang tipis khas lentera
  for (let i = 1; i < TILE_SIZE - 1; i++) {
    fillPixel(ctx, 7, i, i % 4 === 0 ? '#a3722b' : '#f7ca59');
    fillPixel(ctx, i, 7, i % 4 === 0 ? '#a3722b' : '#f7ca59');
  }
}

function drawSnow(ctx) {
  const rng = createRng(1212);
  const palette = ['#f4f9ff', '#eaf3fb', '#ffffff', '#dfecf7', '#d4e6f5'];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      let col = palette[0];
      if (r < 0.26) col = palette[1];
      else if (r < 0.44) col = palette[2];
      else if (r < 0.62) col = palette[3];
      else if (r > 0.90) col = palette[4];
      fillPixel(ctx, x, y, col);
    }
  }
}

function drawBookshelfSide(ctx) {
  const rng = createRng(1313);
  const bookColors = [
    '#b84035', '#3b6ca8', '#468a42', '#cfa03e', '#7b4785', '#dfd5be', '#c96f32',
  ];

  // Latar papan atas/bawah & tengah
  drawPlanks(ctx);

  // Dua rak gelap tempat buku berada (y=2..6 dan y=9..13)
  const shelves = [
    [2, 5],
    [9, 5],
  ];
  for (const [sy, sh] of shelves) {
    ctx.fillStyle = '#3a2718';
    ctx.fillRect(1, sy, TILE_SIZE - 2, sh);

    let x = 1;
    while (x < TILE_SIZE - 1) {
      const width = rng() > 0.55 ? 2 : 1;
      const topGap = rng() > 0.72 ? 1 : 0;
      const baseCol = bookColors[Math.floor(rng() * bookColors.length)];
      for (let bx = 0; bx < width && x + bx < TILE_SIZE - 1; bx++) {
        for (let by = topGap; by < sh; by++) {
          let col = baseCol;
          if (by === sh - 2 && rng() > 0.45) {
            col = '#efe4c6'; // aksen label/garis punggung buku
          } else if (bx === width - 1 && width > 1) {
            col = 'rgba(0,0,0,0.18)';
            fillPixel(ctx, x + bx, sy + by, baseCol);
            fillPixel(ctx, x + bx, sy + by, col);
            continue;
          }
          fillPixel(ctx, x + bx, sy + by, col);
        }
      }
      x += width;
      // Kadang selipkan jarak tipis antar buku
      if (rng() > 0.8) x += 1;
    }
  }
}

function drawGold(ctx) {
  const rng = createRng(1414);
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const border = x === 0 || y === 0 || x === TILE_SIZE - 1 || y === TILE_SIZE - 1;
      const bevel = x === 1 || y === 1 || x === TILE_SIZE - 2 || y === TILE_SIZE - 2;
      if (border) {
        fillPixel(ctx, x, y, x === 0 || y === 0 ? '#f7d863' : '#a87410');
      } else if (bevel) {
        fillPixel(ctx, x, y, x === 1 || y === 1 ? '#ffe88c' : '#c48a14');
      } else {
        const shine = Math.abs(x + y - 13) <= 1 || Math.abs(x + y - 17) === 0;
        const r = rng();
        let col = '#f5c542';
        if (shine && r > 0.25) col = '#fff1a6';
        else if (r < 0.25) col = '#e3a826';
        else if (r > 0.78) col = '#ffe37a';
        fillPixel(ctx, x, y, col);
      }
    }
  }
}

function drawWater(ctx) {
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  // Dasar air biru-toska semi-transparan
  ctx.fillStyle = 'rgba(42, 148, 226, 0.74)';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);

  // Riak gelap & kilau gelombang horizontal
  const waves = [
    [1, 3, 5, 'rgba(138, 218, 255, 0.88)'],
    [9, 2, 4, 'rgba(138, 218, 255, 0.75)'],
    [4, 7, 6, 'rgba(26, 114, 194, 0.78)'],
    [11, 8, 4, 'rgba(138, 218, 255, 0.82)'],
    [2, 11, 5, 'rgba(138, 218, 255, 0.86)'],
    [8, 13, 6, 'rgba(26, 114, 194, 0.78)'],
  ];
  for (const [wx, wy, len, col] of waves) {
    ctx.fillStyle = col;
    ctx.fillRect(wx, wy, len, 1);
  }
}

function drawObsidian(ctx) {
  const rng = createRng(1515);
  const palette = ['#1d1428', '#120c1a', '#2d1e3e', '#4a2d6b', '#6b4299'];
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const r = rng();
      let col = palette[0];
      if (r < 0.34) col = palette[1];
      else if (r < 0.68) col = palette[2];
      else if (r < 0.88) col = palette[3];
      else col = palette[4];
      fillPixel(ctx, x, y, col);
    }
  }
  // Urat kristal ungu mengilap
  const flecks = [
    [3, 4], [4, 4], [4, 5],
    [10, 9], [11, 8], [11, 9],
    [2, 12], [12, 3],
  ];
  for (const [fx, fy] of flecks) {
    fillPixel(ctx, fx, fy, '#8b5cf6');
  }
}

function drawPortal(ctx) {
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  const rng = createRng(1616);
  for (let y = 0; y < TILE_SIZE; y++) {
    for (let x = 0; x < TILE_SIZE; x++) {
      const dx = x - 7.5;
      const dy = y - 7.5;
      const dist = Math.hypot(dx, dy);
      const swirl = Math.sin(dist * 1.15 + Math.atan2(dy, dx) * 2.0);
      const r = rng();
      if (swirl > 0.45 || r > 0.90) {
        fillPixel(ctx, x, y, 'rgba(245, 208, 254, 0.92)');
      } else if (swirl > 0.0) {
        fillPixel(ctx, x, y, 'rgba(216, 100, 249, 0.82)');
      } else if (swirl > -0.45) {
        fillPixel(ctx, x, y, 'rgba(147, 51, 234, 0.74)');
      } else {
        fillPixel(ctx, x, y, 'rgba(88, 28, 135, 0.68)');
      }
    }
  }
}

function drawCraftingTop(ctx) {
  // Bingkai meja kayu hangat
  ctx.fillStyle = '#6f4b27';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.fillStyle = '#b98850';
  ctx.fillRect(1, 1, TILE_SIZE - 2, TILE_SIZE - 2);

  // Grid 3x3 cekung khas Crafting Table
  const cellCoords = [2, 6, 10];
  for (const cy of cellCoords) {
    for (const cx of cellCoords) {
      ctx.fillStyle = '#5c3c1e';
      ctx.fillRect(cx, cy, 4, 4);
      ctx.fillStyle = '#c89b62';
      ctx.fillRect(cx + 1, cy + 1, 2, 2);
    }
  }
  // Garis tepi grid gelap di sisi kanan & bawah
  ctx.fillStyle = '#4a2f16';
  ctx.fillRect(14, 2, 1, 13);
  ctx.fillRect(2, 14, 13, 1);
}

function drawCraftingSide(ctx) {
  drawPlanks(ctx);
  // Lis gelap atas
  ctx.fillStyle = '#5e3f1f';
  ctx.fillRect(0, 0, TILE_SIZE, 2);
  ctx.fillStyle = '#9e6f3d';
  ctx.fillRect(0, 2, TILE_SIZE, 1);

  // Perkakas gergaji (kiri)
  ctx.fillStyle = '#9aa0a6';
  ctx.fillRect(3, 6, 2, 6);
  ctx.fillStyle = '#6d4b26';
  ctx.fillRect(2, 5, 4, 2);
  ctx.fillStyle = '#cbd5e1';
  ctx.fillRect(3, 7, 1, 4);

  // Palu (kanan)
  ctx.fillStyle = '#6d4b26';
  ctx.fillRect(10, 7, 2, 6);
  ctx.fillStyle = '#64748b';
  ctx.fillRect(8, 5, 6, 2);
  ctx.fillStyle = '#94a3b8';
  ctx.fillRect(9, 5, 4, 1);
}

function drawTNTSide(ctx) {
  // Batang dinamit merah vertikal
  for (let x = 0; x < TILE_SIZE; x++) {
    const col = x % 4 === 0 ? '#991b1b' : x % 2 === 0 ? '#dc2626' : '#ef4444';
    ctx.fillStyle = col;
    ctx.fillRect(x, 0, 1, TILE_SIZE);
  }
  // Pita putih di tengah
  ctx.fillStyle = '#f8fafc';
  ctx.fillRect(0, 5, TILE_SIZE, 6);
  ctx.fillStyle = '#e2e8f0';
  ctx.fillRect(0, 5, TILE_SIZE, 1);
  ctx.fillRect(0, 10, TILE_SIZE, 1);

  // Huruf piksel "TNT" hitam tegas
  ctx.fillStyle = '#0f172a';
  // T
  ctx.fillRect(2, 6, 3, 1);
  ctx.fillRect(3, 7, 1, 3);
  // N
  ctx.fillRect(6, 6, 1, 4);
  ctx.fillRect(7, 7, 1, 1);
  ctx.fillRect(8, 8, 1, 1);
  ctx.fillRect(9, 6, 1, 4);
  // T
  ctx.fillRect(11, 6, 3, 1);
  ctx.fillRect(12, 7, 1, 3);
}

function drawTNTTop(ctx) {
  ctx.fillStyle = '#991b1b';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  const centers = [
    [2, 2], [6, 2], [10, 2],
    [2, 6], [6, 6], [10, 6],
    [2, 10], [6, 10], [10, 10],
  ];
  for (const [cx, cy] of centers) {
    ctx.fillStyle = '#dc2626';
    ctx.fillRect(cx, cy, 3, 3);
    ctx.fillStyle = '#1e293b';
    ctx.fillRect(cx + 1, cy + 1, 1, 1);
  }
}

function drawDoorClosed(ctx) {
  // Pintu papan ek
  ctx.fillStyle = '#5c3c1e';
  ctx.fillRect(0, 0, TILE_SIZE, TILE_SIZE);
  ctx.fillStyle = '#9c6c3b';
  ctx.fillRect(1, 1, TILE_SIZE - 2, TILE_SIZE - 2);

  // Garis panel vertikal
  ctx.fillStyle = '#7a5128';
  ctx.fillRect(5, 1, 1, 14);
  ctx.fillRect(10, 1, 1, 14);

  // Jendela kaca 2x2 di bagian atas
  ctx.fillStyle = '#bae6fd';
  ctx.fillRect(3, 2, 4, 4);
  ctx.fillRect(9, 2, 4, 4);
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(3, 2, 1, 1);
  ctx.fillRect(9, 2, 1, 1);

  // Panel bawah cekung
  ctx.fillStyle = '#7a5128';
  ctx.fillRect(3, 9, 10, 4);
  ctx.fillStyle = '#a87846';
  ctx.fillRect(4, 10, 8, 2);

  // Gagang pintu kuningan
  ctx.fillStyle = '#facc15';
  ctx.fillRect(12, 7, 2, 2);
}

function drawDoorOpen(ctx) {
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  // Kusen pintu kayu tipis (tengah transparan agar bisa melihat & lewat)
  ctx.fillStyle = '#5c3c1e';
  ctx.fillRect(0, 0, 2, TILE_SIZE);
  ctx.fillRect(TILE_SIZE - 2, 0, 2, TILE_SIZE);
  ctx.fillRect(0, 0, TILE_SIZE, 2);

  // Daun pintu terbuka sedikit di sisi kiri
  ctx.fillStyle = 'rgba(156, 108, 59, 0.85)';
  ctx.fillRect(2, 2, 3, TILE_SIZE - 2);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.9)';
  ctx.fillRect(4, 7, 1, 2);
}

function drawTorch(ctx) {
  ctx.clearRect(0, 0, TILE_SIZE, TILE_SIZE);
  // Batang kayu obor di tengah bawah
  ctx.fillStyle = '#6f4b27';
  ctx.fillRect(7, 7, 2, 9);
  ctx.fillStyle = '#9c6c3b';
  ctx.fillRect(7, 7, 1, 8);

  // Api obor berpendar kuning-oranye
  ctx.fillStyle = 'rgba(249, 115, 22, 0.9)';
  ctx.fillRect(6, 4, 4, 4);
  ctx.fillStyle = 'rgba(250, 204, 21, 0.98)';
  ctx.fillRect(7, 3, 2, 4);
  ctx.fillStyle = '#fef9c3';
  ctx.fillRect(7, 5, 2, 2);
  ctx.fillRect(7, 2, 1, 1);
}

// Cache tile canvas untuk atlas & icon hotbar
let tileCanvases = null;
let cachedAtlasTexture = null;

function ensureTiles() {
  if (tileCanvases) return tileCanvases;

  const builders = [
    drawGrassTop,    // 0
    drawGrassSide,   // 1
    (ctx) => drawDirt(ctx, 200), // 2
    drawStone,       // 3
    drawWoodTop,     // 4
    drawWoodSide,    // 5
    drawGlass,       // 6
    drawPlanks,      // 7
    drawCobblestone, // 8
    drawBrick,       // 9
    drawSand,          // 10
    drawLeaves,        // 11
    drawLamp,          // 12
    drawSnow,          // 13
    drawBookshelfSide, // 14
    drawGold,          // 15
    drawWater,         // 16
    drawObsidian,      // 17
    drawPortal,        // 18
    drawCraftingTop,   // 19
    drawCraftingSide,  // 20
    drawTNTSide,       // 21
    drawTNTTop,        // 22
    drawDoorClosed,    // 23
    drawDoorOpen,      // 24
    drawTorch,         // 25
  ];

  tileCanvases = builders.map((draw) => {
    const c = makeTileCanvas();
    const ctx = c.getContext('2d');
    ctx.imageSmoothingEnabled = false;
    draw(ctx);
    return c;
  });

  return tileCanvases;
}

export function getAtlasTexture() {
  if (cachedAtlasTexture) return cachedAtlasTexture;

  const tiles = ensureTiles();
  const atlasCanvas = document.createElement('canvas');
  atlasCanvas.width = ATLAS_WIDTH;
  atlasCanvas.height = ATLAS_HEIGHT;
  const ctx = atlasCanvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.clearRect(0, 0, ATLAS_WIDTH, ATLAS_HEIGHT);

  tiles.forEach((tileCanvas, idx) => {
    ctx.drawImage(tileCanvas, idx * TILE_SIZE, 0);
  });

  const texture = new THREE.CanvasTexture(atlasCanvas);
  texture.magFilter = THREE.NearestFilter;
  texture.minFilter = THREE.NearestFilter;
  texture.generateMipmaps = false;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.flipY = false;
  texture.needsUpdate = true;

  cachedAtlasTexture = texture;
  return texture;
}

export function getTileUVs(tileIndex) {
  const padU = 0.00035;
  const padV = 0.004;
  const u0 = tileIndex / ATLAS_COLS + padU;
  const u1 = (tileIndex + 1) / ATLAS_COLS - padU;
  const v0 = padV;
  const v1 = 1 - padV;
  return { u0, u1, v0, v1 };
}

/**
 * Mengembalikan batas sub-tile [u0, v0, uSize, vSize] untuk shader Greedy Meshing.
 */
export function getTileBounds(tileIndex) {
  const { u0, u1, v0, v1 } = getTileUVs(tileIndex);
  return [u0, v0, u1 - u0, v1 - v0];
}

/**
 * Render ikon isometrik 3-sisi 48x48 dari tile prosedural untuk slot hotbar.
 */
export function createBlockIconDataURL(blockId) {
  const tiles = ensureTiles();
  const def = getBlockDef(blockId);
  if (!def.tiles) return '';

  const size = 48;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  ctx.imageSmoothingEnabled = false;

  const topTile = tiles[def.tiles.top];
  const sideTile = tiles[def.tiles.side];

  // Geometri proyeksi isometrik sederhana di tengah canvas 48x48
  const cx = 24;
  const cy = 24;
  const w = 17; // setengah lebar horizontal
  const h = 9;  // tinggi miring sisi atas
  const d = 19; // tinggi vertikal sisi samping

  // Sisi atas
  ctx.save();
  ctx.transform(w / 16, h / 16, -w / 16, h / 16, cx, cy - h - 7);
  ctx.drawImage(topTile, 0, 0);
  ctx.restore();

  // Sisi kiri (sedikit lebih gelap untuk kedalaman)
  ctx.save();
  ctx.transform(w / 16, h / 16, 0, d / 16, cx - w, cy - 7);
  ctx.drawImage(sideTile, 0, 0);
  if (!def.transparent) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.14)';
    ctx.fillRect(0, 0, 16, 16);
  }
  ctx.restore();

  // Sisi kanan (lebih gelap)
  ctx.save();
  ctx.transform(w / 16, -h / 16, 0, d / 16, cx, cy + h - 7);
  ctx.drawImage(sideTile, 0, 0);
  if (!def.transparent) {
    ctx.fillStyle = 'rgba(0, 0, 0, 0.28)';
    ctx.fillRect(0, 0, 16, 16);
  }
  ctx.restore();

  // Garis tepi halus khusus kaca agar jelas terlihat di hotbar
  if (def.transparent) {
    ctx.strokeStyle = 'rgba(220, 246, 255, 0.75)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(cx, cy - h - 7);
    ctx.lineTo(cx + w, cy - 7);
    ctx.lineTo(cx + w, cy - 7 + d);
    ctx.lineTo(cx, cy + h - 7 + d);
    ctx.lineTo(cx - w, cy - 7 + d);
    ctx.lineTo(cx - w, cy - 7);
    ctx.closePath();
    ctx.stroke();
  }

  return c.toDataURL('image/png');
}
