/**
 * Pure Node.js icon generator (SVG + PNG via built-in zlib).
 * Generates icons/icon.svg, icons/icon-192.png, icons/icon-512.png, icons/icon-maskable-512.png.
 */

import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = path.resolve(__dirname, '..', 'icons');

fs.mkdirSync(ICONS_DIR, { recursive: true });

// CRC32 table for PNG chunks
const CRC_TABLE = new Uint32Array(256);
for (let i = 0; i < 256; i++) {
  let c = i;
  for (let k = 0; k < 8; k++) {
    c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  }
  CRC_TABLE[i] = c >>> 0;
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
  const lenBuf = Buffer.alloc(4);
  lenBuf.writeUInt32BE(data.length, 0);
  const crcInput = Buffer.concat([typeBuf, data]);
  const crcBuf = Buffer.alloc(4);
  crcBuf.writeUInt32BE(crc32(crcInput), 0);
  return Buffer.concat([lenBuf, typeBuf, data, crcBuf]);
}

function encodePNG(width, height, rgba) {
  const signature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = width * 4;
  const raw = Buffer.alloc(height * (1 + stride));
  for (let y = 0; y < height; y++) {
    raw[y * (1 + stride)] = 0; // filter None
    rgba.copy(raw, y * (1 + stride) + 1, y * stride, y * stride + stride);
  }

  const compressed = zlib.deflateSync(raw, { level: 9 });
  return Buffer.concat([
    signature,
    makeChunk('IHDR', ihdr),
    makeChunk('IDAT', compressed),
    makeChunk('IEND', Buffer.alloc(0)),
  ]);
}

function createCanvas(size) {
  const data = Buffer.alloc(size * size * 4);
  const setPixel = (x, y, r, g, b, a = 255) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    const i = (y * size + x) * 4;
    if (a >= 255) {
      data[i] = r;
      data[i + 1] = g;
      data[i + 2] = b;
      data[i + 3] = 255;
    } else {
      const alpha = a / 255;
      const inv = 1 - alpha;
      data[i] = Math.round(r * alpha + data[i] * inv);
      data[i + 1] = Math.round(g * alpha + data[i + 1] * inv);
      data[i + 2] = Math.round(b * alpha + data[i + 2] * inv);
      data[i + 3] = 255;
    }
  };

  const fillRect = (x0, y0, w, h, color) => {
    const [r, g, b, a = 255] = color;
    const sx = Math.max(0, Math.round(x0));
    const sy = Math.max(0, Math.round(y0));
    const ex = Math.min(size, Math.round(x0 + w));
    const ey = Math.min(size, Math.round(y0 + h));
    for (let y = sy; y < ey; y++) {
      for (let x = sx; x < ex; x++) {
        setPixel(x, y, r, g, b, a);
      }
    }
  };

  const fillRoundedRect = (x0, y0, w, h, radius, color) => {
    const [r, g, b, a = 255] = color;
    const sx = Math.max(0, Math.floor(x0));
    const sy = Math.max(0, Math.floor(y0));
    const ex = Math.min(size, Math.ceil(x0 + w));
    const ey = Math.min(size, Math.ceil(y0 + h));
    for (let y = sy; y < ey; y++) {
      for (let x = sx; x < ex; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const cx = Math.max(x0 + radius, Math.min(x0 + w - radius, px));
        const cy = Math.max(y0 + radius, Math.min(y0 + h - radius, py));
        const dist = Math.hypot(px - cx, py - cy);
        if (dist <= radius) {
          setPixel(x, y, r, g, b, a);
        }
      }
    }
  };

  const fillTriangle = (p1, p2, p3, color) => {
    const [r, g, b, a = 255] = color;
    const minX = Math.max(0, Math.floor(Math.min(p1[0], p2[0], p3[0])));
    const maxX = Math.min(size - 1, Math.ceil(Math.max(p1[0], p2[0], p3[0])));
    const minY = Math.max(0, Math.floor(Math.min(p1[1], p2[1], p3[1])));
    const maxY = Math.min(size - 1, Math.ceil(Math.max(p1[1], p2[1], p3[1])));
    const sign = (ax, ay, bx, by, cx, cy) => (ax - cx) * (by - cy) - (bx - cx) * (ay - cy);
    for (let y = minY; y <= maxY; y++) {
      for (let x = minX; x <= maxX; x++) {
        const px = x + 0.5;
        const py = y + 0.5;
        const d1 = sign(px, py, p1[0], p1[1], p2[0], p2[1]);
        const d2 = sign(px, py, p2[0], p2[1], p3[0], p3[1]);
        const d3 = sign(px, py, p3[0], p3[1], p1[0], p1[1]);
        const hasNeg = d1 < 0 || d2 < 0 || d3 < 0;
        const hasPos = d1 > 0 || d2 > 0 || d3 > 0;
        if (!(hasNeg && hasPos)) {
          setPixel(x, y, r, g, b, a);
        }
      }
    }
  };

  return { data, fillRect, fillRoundedRect, fillTriangle };
}

function drawCrosswordIcon(size, maskable = false) {
  const c = createCanvas(size);
  const bg = [24, 58, 74, 255];       // deep editorial teal
  const paper = [250, 248, 242, 255]; // warm magazine paper
  const clueGray = [226, 224, 217, 255];
  const ink = [26, 29, 36, 255];
  const accent = [217, 119, 6, 255];  // warm amber arrow/highlight
  const white = [255, 255, 255, 255];
  const line = [180, 177, 168, 255];

  if (maskable) {
    c.fillRect(0, 0, size, size, bg);
  } else {
    c.fillRect(0, 0, size, size, [0, 0, 0, 0]);
    c.fillRoundedRect(0, 0, size, size, size * 0.2, bg);
  }

  const gridRatio = maskable ? 0.58 : 0.7;
  const gridSize = size * gridRatio;
  const origin = (size - gridSize) / 2;
  const cell = gridSize / 3;
  const gap = Math.max(2, Math.round(size * 0.015));

  // Subtle shadow card behind 3x3 crossword
  c.fillRoundedRect(origin - gap, origin - gap, gridSize + gap * 2, gridSize + gap * 2, size * 0.03, ink);

  // 3x3 grid layout:
  // [clue-split] [letter: A] [clue]
  // [clue]       [letter: Z] [letter: E]
  // [letter: P]  [letter: A] [letter: Z]
  const drawCell = (row, col, color) => {
    c.fillRect(origin + col * cell + gap / 2, origin + row * cell + gap / 2, cell - gap, cell - gap, color);
  };

  drawCell(0, 0, clueGray);
  drawCell(0, 1, paper);
  drawCell(0, 2, clueGray);
  drawCell(1, 0, clueGray);
  drawCell(1, 1, [254, 243, 199, 255]); // active word highlight
  drawCell(1, 2, white);
  drawCell(2, 0, white);
  drawCell(2, 1, white);
  drawCell(2, 2, clueGray);

  // Split line inside (0,0)
  c.fillRect(origin + gap / 2, origin + cell / 2 - gap * 0.35, cell - gap, Math.max(2, gap * 0.7), line);

  // Clue text placeholder bars
  const bar = (row, col, xFrac, yFrac, wFrac, hFrac, colVal = [110, 112, 120, 255]) => {
    c.fillRect(
      origin + col * cell + cell * xFrac,
      origin + row * cell + cell * yFrac,
      cell * wFrac,
      cell * hFrac,
      colVal
    );
  };
  bar(0, 0, 0.18, 0.22, 0.62, 0.08);
  bar(0, 0, 0.18, 0.66, 0.52, 0.08);
  bar(0, 2, 0.2, 0.34, 0.6, 0.09);
  bar(0, 2, 0.28, 0.52, 0.44, 0.09);
  bar(1, 0, 0.18, 0.34, 0.64, 0.09);
  bar(1, 0, 0.26, 0.52, 0.48, 0.09);
  bar(2, 2, 0.2, 0.42, 0.6, 0.09);

  // Crisp arrows from clue cells
  const aw = cell * 0.14;
  // Right arrow from (0,0) into (0,1)
  c.fillTriangle(
    [origin + cell * 1.02, origin + cell * 0.18],
    [origin + cell * 1.02, origin + cell * 0.42],
    [origin + cell * 1.02 + aw, origin + cell * 0.3],
    accent
  );
  // Down arrow from (0,0) into (1,0) — wait: (1,0) is clue, so down from (0,2) into (1,2)
  c.fillTriangle(
    [origin + cell * 2.38, origin + cell * 1.02],
    [origin + cell * 2.62, origin + cell * 1.02],
    [origin + cell * 2.5, origin + cell * 1.02 + aw],
    accent
  );
  // Right arrow from (1,0) into (1,1)
  c.fillTriangle(
    [origin + cell * 1.02, origin + cell * 1.38],
    [origin + cell * 1.02, origin + cell * 1.62],
    [origin + cell * 1.02 + aw, origin + cell * 1.5],
    accent
  );

  // Bold block letters drawn geometrically (C, R, U, Z, A)
  const drawLetterA = (row, col, color) => {
    const x = origin + col * cell;
    const y = origin + row * cell;
    const t = cell * 0.12;
    c.fillRect(x + cell * 0.28, y + cell * 0.22, t, cell * 0.56, color);
    c.fillRect(x + cell * 0.6, y + cell * 0.22, t, cell * 0.56, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.22, cell * 0.44, t, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.48, cell * 0.44, t * 0.9, color);
  };
  const drawLetterC = (row, col, color) => {
    const x = origin + col * cell;
    const y = origin + row * cell;
    const t = cell * 0.12;
    c.fillRect(x + cell * 0.28, y + cell * 0.22, cell * 0.44, t, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.66, cell * 0.44, t, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.22, t, cell * 0.56, color);
  };
  const drawLetterE = (row, col, color) => {
    const x = origin + col * cell;
    const y = origin + row * cell;
    const t = cell * 0.12;
    c.fillRect(x + cell * 0.28, y + cell * 0.22, t, cell * 0.56, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.22, cell * 0.44, t, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.44, cell * 0.36, t * 0.9, color);
    c.fillRect(x + cell * 0.28, y + cell * 0.66, cell * 0.44, t, color);
  };
  const drawLetterL = (row, col, color) => {
    const x = origin + col * cell;
    const y = origin + row * cell;
    const t = cell * 0.12;
    c.fillRect(x + cell * 0.3, y + cell * 0.22, t, cell * 0.56, color);
    c.fillRect(x + cell * 0.3, y + cell * 0.66, cell * 0.42, t, color);
  };
  const drawLetterZ = (row, col, color) => {
    const x = origin + col * cell;
    const y = origin + row * cell;
    const t = cell * 0.12;
    c.fillRect(x + cell * 0.26, y + cell * 0.22, cell * 0.48, t, color);
    c.fillRect(x + cell * 0.26, y + cell * 0.66, cell * 0.48, t, color);
    // Diagonal bar
    for (let i = 0; i <= 20; i++) {
      const f = i / 20;
      c.fillRect(
        x + cell * (0.6 - f * 0.34),
        y + cell * (0.28 + f * 0.36),
        t * 1.05,
        t * 0.9,
        color
      );
    }
  };

  drawLetterA(0, 1, ink);
  drawLetterZ(1, 1, accent);
  drawLetterE(1, 2, ink);
  drawLetterC(2, 0, ink);
  drawLetterL(2, 1, ink);

  return encodePNG(size, size, c.data);
}

const svgContent = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">
  <rect width="512" height="512" rx="96" fill="#183A4A"/>
  <rect x="70" y="70" width="372" height="372" rx="18" fill="#1A1D24"/>
  <!-- Row 0 -->
  <rect x="80" y="80" width="112" height="112" fill="#E2E0D9"/>
  <line x1="80" y1="136" x2="192" y2="136" stroke="#9B978E" stroke-width="4"/>
  <rect x="98" y="102" width="70" height="10" rx="3" fill="#5A5D66"/>
  <rect x="98" y="156" width="58" height="10" rx="3" fill="#5A5D66"/>
  <rect x="200" y="80" width="112" height="112" fill="#FAF8F2"/>
  <rect x="320" y="80" width="112" height="112" fill="#E2E0D9"/>
  <rect x="342" y="118" width="68" height="10" rx="3" fill="#5A5D66"/>
  <rect x="352" y="140" width="48" height="10" rx="3" fill="#5A5D66"/>
  <!-- Row 1 -->
  <rect x="80" y="200" width="112" height="112" fill="#E2E0D9"/>
  <rect x="98" y="238" width="76" height="10" rx="3" fill="#5A5D66"/>
  <rect x="110" y="260" width="52" height="10" rx="3" fill="#5A5D66"/>
  <rect x="200" y="200" width="112" height="112" fill="#FEF3C7"/>
  <rect x="320" y="200" width="112" height="112" fill="#FFFFFF"/>
  <!-- Row 2 -->
  <rect x="80" y="320" width="112" height="112" fill="#FFFFFF"/>
  <rect x="200" y="320" width="112" height="112" fill="#FFFFFF"/>
  <rect x="320" y="320" width="112" height="112" fill="#E2E0D9"/>
  <rect x="342" y="370" width="68" height="10" rx="3" fill="#5A5D66"/>
  <!-- Arrows -->
  <polygon points="196,98 196,126 212,112" fill="#D97706"/>
  <polygon points="362,196 390,196 376,212" fill="#D97706"/>
  <polygon points="196,242 196,270 212,256" fill="#D97706"/>
  <!-- Letters -->
  <text x="256" y="160" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="76" fill="#1A1D24">A</text>
  <text x="256" y="280" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="76" fill="#D97706">Z</text>
  <text x="376" y="280" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="76" fill="#1A1D24">E</text>
  <text x="136" y="400" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="76" fill="#1A1D24">C</text>
  <text x="256" y="400" text-anchor="middle" font-family="system-ui, sans-serif" font-weight="800" font-size="76" fill="#1A1D24">L</text>
</svg>
`;

fs.writeFileSync(path.join(ICONS_DIR, 'icon.svg'), svgContent, 'utf8');
fs.writeFileSync(path.join(ICONS_DIR, 'icon-192.png'), drawCrosswordIcon(192, false));
fs.writeFileSync(path.join(ICONS_DIR, 'icon-512.png'), drawCrosswordIcon(512, false));
fs.writeFileSync(path.join(ICONS_DIR, 'icon-maskable-512.png'), drawCrosswordIcon(512, true));

console.log('Icons generated successfully in', ICONS_DIR);
