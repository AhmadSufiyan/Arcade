import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';

// Precompute CRC32 table for valid PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) {
    c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  }
  return (c ^ 0xffffffff) >>> 0;
}

function makeChunk(type, data) {
  const typeBuf = Buffer.from(type, 'ascii');
  const lenBuf = Buffer.allocUnsafe(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcBuf = Buffer.allocUnsafe(4);
  const body = Buffer.concat([typeBuf, data]);
  crcBuf.writeUInt32BE(crc32(body), 0);
  return Buffer.concat([lenBuf, body, crcBuf]);
}

function encodePng(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.allocUnsafe(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const raw = Buffer.allocUnsafe(height * (1 + width * 4));
  for (let y = 0; y < height; y++) {
    const rowStart = y * (1 + width * 4);
    raw[rowStart] = 0; // filter None
    const srcStart = y * width * 4;
    rgba.copy(raw, rowStart + 1, srcStart, srcStart + width * 4);
  }
  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function clamp01(v) {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(e0, e1, x) {
  const t = clamp01((x - e0) / (e1 - e0));
  return t * t * (3 - 2 * t);
}

function pointInPoly(px, py, pts) {
  let inside = false;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const xi = pts[i][0], yi = pts[i][1];
    const xj = pts[j][0], yj = pts[j][1];
    const intersect = ((yi > py) !== (yj > py)) && (px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi);
    if (intersect) inside = !inside;
  }
  return inside;
}

function distToSegment(px, py, ax, ay, bx, by) {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = clamp01(((px - ax) * abx + (py - ay) * aby) / lenSq);
  return Math.hypot(px - (ax + t * abx), py - (ay + t * aby));
}

function distToPolygonEdge(px, py, pts) {
  let minD = Infinity;
  for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
    const d = distToSegment(px, py, pts[j][0], pts[j][1], pts[i][0], pts[i][1]);
    if (d < minD) minD = d;
  }
  return minD;
}

function over(dst, r, g, b, a) {
  if (a <= 0) return;
  const inv = 1 - a;
  dst[0] = r * a + dst[0] * inv;
  dst[1] = g * a + dst[1] * inv;
  dst[2] = b * a + dst[2] * inv;
  dst[3] = a + dst[3] * inv;
}

function roundedRectMask(u, v, rx = 0.19) {
  const ax = Math.abs(u - 0.5) - (0.5 - rx);
  const ay = Math.abs(v - 0.5) - (0.5 - rx);
  const d = Math.hypot(Math.max(ax, 0), Math.max(ay, 0)) + Math.min(Math.max(ax, ay), 0) - rx;
  return 1 - smoothstep(-0.006, 0.006, d);
}

/**
 * Sample normalized icon artwork at (u, v) in [0, 1]x[0, 1].
 * @param {number} u
 * @param {number} v
 * @param {{ background: boolean, clip: 'none'|'round'|'squircle', emblemScale: number }} opts
 */
function sampleIconPixel(u, v, opts) {
  const col = [0, 0, 0, 0];

  if (opts.background) {
    const rad = Math.hypot(u - 0.5, v - 0.44);
    const bgT = clamp01(rad / 0.72);
    const bgR = lerp(18, 5, bgT);
    const bgG = lerp(34, 7, bgT);
    const bgB = lerp(74, 16, bgT);
    // Subtle deep cyan atmospheric nebula haze
    const neb = Math.exp(-rad * rad * 7.5) * 0.28;
    over(col, bgR + neb * 40, bgG + neb * 190, bgB + neb * 240, 1);

    // Subtle crisp background star pinpoints
    const stars = [
      [0.16, 0.20, 0.006], [0.84, 0.18, 0.007], [0.22, 0.78, 0.005],
      [0.82, 0.74, 0.006], [0.12, 0.48, 0.005], [0.88, 0.46, 0.005],
    ];
    for (const [sx, sy, sr] of stars) {
      const sd = Math.hypot(u - sx, v - sy);
      if (sd < sr * 2.2) {
        over(col, 210, 244, 255, smoothstep(sr * 2.2, 0, sd) * 0.85);
      }
    }
  }

  // Transform into centered emblem space scaled for full icon vs adaptive safe-zone
  const s = opts.emblemScale;
  const ex = (u - 0.5) / s + 0.5;
  const ey = (v - 0.5) / s + 0.5;

  // Dashed tactical targeting ring
  const ringR = Math.hypot(ex - 0.5, ey - 0.5);
  const ringDist = Math.abs(ringR - 0.375);
  if (ringDist < 0.02) {
    const ang = (Math.atan2(ey - 0.5, ex - 0.5) + Math.PI) * (180 / Math.PI);
    const seg = ang % 30;
    const dashAlpha = seg < 18 ? 1 : 0;
    const ringAlpha = smoothstep(0.014, 0.003, ringDist) * 0.38 * dashAlpha;
    over(col, 56, 242, 255, ringAlpha);
  }

  // Outer glowing delta wing ship
  const outerHull = [
    [0.50, 0.16],
    [0.74, 0.71],
    [0.50, 0.59],
    [0.26, 0.71],
  ];
  const innerCockpit = [
    [0.50, 0.32],
    [0.575, 0.50],
    [0.50, 0.465],
    [0.425, 0.50],
  ];
  const plume = [
    [0.50, 0.615],
    [0.562, 0.825],
    [0.50, 0.765],
    [0.438, 0.825],
  ];

  // Soft cyan hull outer halo
  const edgeD = distToPolygonEdge(ex, ey, outerHull);
  if (edgeD < 0.06) {
    over(col, 56, 242, 255, smoothstep(0.055, 0.008, edgeD) * 0.35);
  }

  // Hull dark metallic translucent fill
  if (pointInPoly(ex, ey, outerHull)) {
    over(col, 32, 130, 185, 0.52);
  }

  // Neon cyan-to-violet gradient stroke on hull perimeter
  if (edgeD < 0.028) {
    const gradT = clamp01((ex - 0.25) / 0.50 * 0.65 + (ey - 0.16) / 0.55 * 0.35);
    const sr = lerp(64, 178, gradT);
    const sg = lerp(248, 128, gradT);
    const sb = lerp(255, 255, gradT);
    const strokeA = smoothstep(0.026, 0.010, edgeD);
    over(col, sr, sg, sb, strokeA);
  }

  // Magenta afterburner thrust flare
  const plumeD = distToPolygonEdge(ex, ey, plume);
  if (plumeD < 0.04) {
    over(col, 255, 61, 242, smoothstep(0.04, 0.006, plumeD) * 0.42);
  }
  if (pointInPoly(ex, ey, plume)) {
    const pt = clamp01((ey - 0.615) / 0.21);
    over(col, lerp(255, 236, pt), lerp(140, 48, pt), lerp(255, 224, pt), 0.94);
  }

  // Crisp bright white-cyan inner cockpit delta
  if (pointInPoly(ex, ey, innerCockpit)) {
    over(col, 244, 252, 255, 0.98);
  }

  // Apply edge clipping (none, circular round, or rounded squircle)
  if (opts.clip === 'round') {
    const cd = Math.hypot(u - 0.5, v - 0.5);
    const mask = 1 - smoothstep(0.478, 0.492, cd);
    col[3] *= mask;
    col[0] *= mask;
    col[1] *= mask;
    col[2] *= mask;
  } else if (opts.clip === 'squircle') {
    const mask = roundedRectMask(u, v, 0.21);
    col[3] *= mask;
    col[0] *= mask;
    col[1] *= mask;
    col[2] *= mask;
  }

  return col;
}

function renderIconPng(size, opts) {
  const rgba = Buffer.allocUnsafe(size * size * 4);
  const ss = 3; // 3x3 supersampling for razor-sharp anti-aliasing
  const invSs = 1 / (ss * ss);

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const u = (x + (sx + 0.5) / ss) / size;
          const v = (y + (sy + 0.5) / ss) / size;
          const p = sampleIconPixel(u, v, opts);
          r += p[0];
          g += p[1];
          b += p[2];
          a += p[3];
        }
      }
      const idx = (y * size + x) * 4;
      const alpha = clamp01(a * invSs);
      // Un-premultiply cleanly when alpha < 1 for transparent foreground PNGs
      if (!opts.background && alpha > 0.002) {
        rgba[idx] = Math.min(255, Math.round((r * invSs) / alpha));
        rgba[idx + 1] = Math.min(255, Math.round((g * invSs) / alpha));
        rgba[idx + 2] = Math.min(255, Math.round((b * invSs) / alpha));
      } else {
        rgba[idx] = Math.min(255, Math.round(r * invSs));
        rgba[idx + 1] = Math.min(255, Math.round(g * invSs));
        rgba[idx + 2] = Math.min(255, Math.round(b * invSs));
      }
      rgba[idx + 3] = Math.min(255, Math.round(alpha * 255));
    }
  }
  return encodePng(size, size, rgba);
}

// 5x7 crisp bitmap glyphs scaled smoothly for Play Store Feature Graphic
const GLYPHS = {
  A: ['01110', '10001', '10001', '11111', '10001', '10001', '10001'],
  E: ['11111', '10000', '10000', '11110', '10000', '10000', '11111'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  H: ['10001', '10001', '10001', '11111', '10001', '10001', '10001'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  I: ['11111', '00100', '00100', '00100', '00100', '00100', '11111'],
  F: ['11111', '10000', '10000', '11110', '10000', '10000', '10000'],
  N: ['10001', '11001', '10101', '10011', '10001', '10001', '10001'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  S: ['01111', '10000', '10000', '01110', '00001', '00001', '11110'],
  P: ['11110', '10001', '10001', '11110', '10000', '10000', '10000'],
  C: ['01111', '10000', '10000', '10000', '10000', '10000', '01111'],
  G: ['01111', '10000', '10000', '10111', '10001', '10001', '01110'],
  L: ['10000', '10000', '10000', '10000', '10000', '10000', '11111'],
  V: ['10001', '10001', '10001', '10001', '10001', '01010', '00100'],
  X: ['10001', '10001', '01010', '00100', '01010', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  '5': ['11111', '10000', '11110', '00001', '00001', '10001', '01110'],
  '0': ['01110', '10011', '10101', '10101', '11001', '10001', '01110'],
  ' ': ['00000', '00000', '00000', '00000', '00000', '00000', '00000'],
  '•': ['00000', '00000', '00100', '01110', '00100', '00000', '00000'],
};

function drawBitmapText(rgba, w, h, text, startX, startY, scale, color, spacing = 1.4) {
  const stepX = Math.round((5 + spacing) * scale);
  for (let ci = 0; ci < text.length; ci++) {
    const ch = text[ci];
    const glyph = GLYPHS[ch];
    if (!glyph) continue;
    const gx0 = Math.round(startX + ci * stepX);
    for (let row = 0; row < 7; row++) {
      for (let col = 0; col < 5; col++) {
        if (glyph[row][col] !== '1') continue;
        const px0 = Math.round(gx0 + col * scale);
        const py0 = Math.round(startY + row * scale);
        const px1 = Math.round(gx0 + (col + 1) * scale);
        const py1 = Math.round(startY + (row + 1) * scale);
        for (let py = Math.max(0, py0); py < Math.min(h, py1); py++) {
          for (let px = Math.max(0, px0); px < Math.min(w, px1); px++) {
            const idx = (py * w + px) * 4;
            const a = (color[3] ?? 255) / 255;
            rgba[idx] = Math.round(color[0] * a + rgba[idx] * (1 - a));
            rgba[idx + 1] = Math.round(color[1] * a + rgba[idx + 1] * (1 - a));
            rgba[idx + 2] = Math.round(color[2] * a + rgba[idx + 2] * (1 - a));
          }
        }
      }
    }
  }
}

function renderFeatureGraphic() {
  const w = 1024;
  const h = 500;
  const rgba = Buffer.allocUnsafe(w * h * 4);

  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const u = x / w;
      const v = y / h;
      const col = [5, 8, 22, 1];

      // Deep space nebula gradients
      const d1 = Math.hypot((u - 0.24) * 1.4, v - 0.50);
      const d2 = Math.hypot((u - 0.78) * 1.2, v - 0.34);
      const g1 = Math.exp(-d1 * d1 * 4.2) * 0.42;
      const g2 = Math.exp(-d2 * d2 * 4.5) * 0.32;
      col[0] += g1 * 18 + g2 * 130;
      col[1] += g1 * 145 + g2 * 40;
      col[2] += g1 * 215 + g2 * 225;

      // Subtle futuristic perspective grid in bottom quarter
      if (v > 0.72) {
        const gridF = (v - 0.72) / 0.28;
        const gx = Math.abs(((u - 0.5) / (0.35 + gridF * 0.65) * 16) % 1);
        const gy = Math.abs((gridF * 6) % 1);
        if (gx < 0.05 || gy < 0.08) {
          over(col, 56, 242, 255, 0.14 * gridF);
        }
      }

      // Emblem showcase centered-left (x ~ 225, y ~ 250)
      const eu = (x - (230 - 170)) / 340;
      const ev = (y - (250 - 170)) / 340;
      if (eu >= 0 && eu <= 1 && ev >= 0 && ev <= 1) {
        const iconSample = sampleIconPixel(eu, ev, { background: false, clip: 'none', emblemScale: 0.94 });
        over(col, iconSample[0], iconSample[1], iconSample[2], iconSample[3]);
      }

      // Glowing ringed exoplanet top-right accent (cx=885, cy=115, r=66)
      const px = x - 885;
      const py = y - 115;
      const pd = Math.hypot(px, py);
      if (pd < 88) {
        if (pd <= 56) {
          const shade = clamp01(1 - (px + 20) / 110);
          over(col, lerp(28, 224, shade), lerp(44, 178, shade), lerp(96, 118, shade), smoothstep(56, 54, pd) * 0.92);
        } else {
          over(col, 246, 214, 148, smoothstep(88, 56, pd) * 0.18);
        }
      }
      // Tilted ring across top-right planet
      const rx = px * Math.cos(-0.42) - py * Math.sin(-0.42);
      const ry = px * Math.sin(-0.42) + py * Math.cos(-0.42);
      const ringEl = Math.abs(Math.hypot(rx / 128, ry / 28) - 1);
      if (ringEl < 0.08 && (ry > 0 || pd > 56)) {
        over(col, 246, 224, 168, smoothstep(0.08, 0.01, ringEl) * 0.55);
      }

      // Crisp starfield dots
      const hash = ((x * 73856093) ^ (y * 19349663)) >>> 0;
      if (hash % 1800 === 0) {
        over(col, 232, 248, 255, 0.8);
      }

      const idx = (y * w + x) * 4;
      rgba[idx] = Math.min(255, Math.round(col[0]));
      rgba[idx + 1] = Math.min(255, Math.round(col[1]));
      rgba[idx + 2] = Math.min(255, Math.round(col[2]));
      rgba[idx + 3] = 255;
    }
  }

  // Crisp Neon Title & Tagline on right side
  drawBitmapText(rgba, w, h, 'SHIPOFTHE', 420, 152, 8.6, [238, 252, 255, 255], 1.4);
  drawBitmapText(rgba, w, h, 'GALAXY', 420, 248, 11.4, [56, 242, 255, 255], 1.6);
  drawBitmapText(rgba, w, h, 'NEON SPACE SHOOTER • 50 LEVELS', 422, 365, 3.0, [255, 190, 77, 235], 1.4);

  return encodePng(w, h, rgba);
}

const root = process.cwd();
const writeOut = (relPath, buf) => {
  const full = path.join(root, relPath);
  fs.mkdirSync(path.dirname(full), { recursive: true });
  fs.writeFileSync(full, buf);
  console.log(`Generated ${relPath} (${buf.length} bytes)`);
};

// 1. Clean PWA & Google Play 512x512 icon assets
writeOut('assets/icon-512.png', renderIconPng(512, { background: true, clip: 'none', emblemScale: 0.96 }));
writeOut('assets/icon-192.png', renderIconPng(192, { background: true, clip: 'none', emblemScale: 0.96 }));

// 2. All Android launcher mipmap densities
const MIPMAPS = [
  { dir: 'mipmap-mdpi', legacy: 48, fg: 108 },
  { dir: 'mipmap-hdpi', legacy: 72, fg: 162 },
  { dir: 'mipmap-xhdpi', legacy: 96, fg: 216 },
  { dir: 'mipmap-xxhdpi', legacy: 144, fg: 324 },
  { dir: 'mipmap-xxxhdpi', legacy: 192, fg: 432 },
];

for (const m of MIPMAPS) {
  const base = `android/app/src/main/res/${m.dir}`;
  writeOut(`${base}/ic_launcher.png`, renderIconPng(m.legacy, { background: true, clip: 'squircle', emblemScale: 0.92 }));
  writeOut(`${base}/ic_launcher_round.png`, renderIconPng(m.legacy, { background: true, clip: 'round', emblemScale: 0.92 }));
  // Adaptive foreground stays inside 66/108 (~0.61) safe zone so OS circular/squircle masks never clip wings
  writeOut(`${base}/ic_launcher_foreground.png`, renderIconPng(m.fg, { background: false, clip: 'none', emblemScale: 0.64 }));
}

// 3. Google Play Store Feature Graphic (1024x500)
writeOut('store-assets/feature-graphic-1024x500.png', renderFeatureGraphic());
