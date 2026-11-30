/**
 * Generate the Le Tarot app icons.
 *
 * Writes real PNGs with no image library: raw RGBA scanlines, zlib from the
 * standard library, and hand-rolled CRC32 for chunk framing. Keeping this in
 * the repo makes every icon reproducible from source.
 *
 * The mark: a Tarot card contour framing an eight-point brass Oudler star on
 * deep card-table baize.
 *
 *   node tools/gen-icons.mjs
 */

import { deflateSync } from 'node:zlib';
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(HERE, '..', 'assets', 'icons');

/* ------------------------------------------------------------------- png */

const CRC_TABLE = (() => {
  const table = new Int32Array(256);
  for (let n = 0; n < 256; n += 1) {
    let c = n;
    for (let k = 0; k < 8; k += 1) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c;
  }
  return table;
})();

function crc32(buffer) {
  let c = 0xffffffff;
  for (let i = 0; i < buffer.length; i += 1) c = CRC_TABLE[(c ^ buffer[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const length = Buffer.alloc(4);
  length.writeUInt32BE(data.length, 0);
  const typeAndData = Buffer.concat([Buffer.from(type, 'latin1'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(typeAndData), 0);
  return Buffer.concat([length, typeAndData, crc]);
}

function encodePng(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  ihdr[10] = 0;
  ihdr[11] = 0;
  ihdr[12] = 0;

  const stride = size * 4;
  const raw = Buffer.alloc((stride + 1) * size);
  for (let y = 0; y < size; y += 1) {
    raw[y * (stride + 1)] = 0;
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }

  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

/* ------------------------------------------------------------------ art */

const BAIZE_TOP = [26, 58, 40];
const BAIZE_BOTTOM = [14, 32, 22];
const BRASS_TOP = [235, 195, 112];
const BRASS_BOTTOM = [160, 110, 26];
const BRASS_LIGHT = [255, 244, 214];

const lerp = (a, b, t) => a + (b - a) * t;
const mixColor = (a, b, t) => [lerp(a[0], b[0], t), lerp(a[1], b[1], t), lerp(a[2], b[2], t)];

/** Signed distance to a rounded rectangle centred at (0, 0). */
function sdRoundedBox(px, py, bx, by, r) {
  const qx = Math.abs(px) - bx + r;
  const qy = Math.abs(py) - by + r;
  return Math.hypot(Math.max(qx, 0), Math.max(qy, 0)) + Math.min(Math.max(qx, qy), 0) - r;
}

/** True when (px, py) lies inside a sharp 4-point compass/tarot star of radius R and waist W. */
function insideFourStar(px, py, R, W) {
  const ax = Math.abs(px);
  const ay = Math.abs(py);
  // Union of two elongated diamonds (vertical & horizontal)
  return ax / W + ay / R <= 1 || ax / R + ay / W <= 1;
}

function drawIcon(size, { inset = 0.16, rounded = true, transparentCorners = true } = {}) {
  const rgba = Buffer.alloc(size * size * 4);
  const radius = rounded ? size * 0.22 : 0;

  const insideRounded = (x, y) => {
    if (!rounded) return true;
    const cx = Math.min(Math.max(x, radius), size - radius);
    const cy = Math.min(Math.max(y, radius), size - radius);
    return (x - cx) ** 2 + (y - cy) ** 2 <= radius * radius;
  };

  const scale = 1 - inset * 2;
  const cardW = 0.34 * scale;
  const cardH = 0.46 * scale;
  const cardR = 0.075 * scale;
  const borderW = 0.042 * scale;
  const starR = 0.24 * scale;
  const starW = 0.068 * scale;
  const diagR = 0.145 * scale;
  const diagW = 0.045 * scale;
  const pipOffX = cardW - 0.09 * scale;
  const pipOffY = cardH - 0.095 * scale;
  const pipR = 0.032 * scale;

  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const i = (y * size + x) * 4;
      if (!insideRounded(x + 0.5, y + 0.5) && transparentCorners) {
        rgba[i] = 0;
        rgba[i + 1] = 0;
        rgba[i + 2] = 0;
        rgba[i + 3] = 0;
        continue;
      }

      let [r, g, b] = mixColor(BAIZE_TOP, BAIZE_BOTTOM, y / size);

      // Normalised coords centred at (0, 0) in [-0.5, 0.5]
      const px = (x + 0.5) / size - 0.5;
      const py = (y + 0.5) / size - 0.5;

      const dCard = sdRoundedBox(px, py, cardW, cardH, cardR);
      const onCardBorder = dCard <= 0 && dCard >= -borderW;

      // Rotated 45° coordinates for the secondary rays of the 8-point Tarot star
      const rx = (px + py) * Math.SQRT1_2;
      const ry = (px - py) * Math.SQRT1_2;
      const onMainStar = insideFourStar(px, py, starR, starW);
      const onDiagStar = insideFourStar(rx, ry, diagR, diagW);
      const onCornerPip =
        Math.abs(px + pipOffX) + Math.abs(py + pipOffY) <= pipR ||
        Math.abs(px - pipOffX) + Math.abs(py - pipOffY) <= pipR;

      if (onCardBorder || onMainStar || onDiagStar || onCornerPip) {
        const grad = Math.min(1, Math.max(0, (py + cardH) / (2 * cardH)));
        [r, g, b] = mixColor(BRASS_TOP, BRASS_BOTTOM, grad);
        if (onMainStar && Math.hypot(px, py) < starW * 0.85) {
          [r, g, b] = mixColor([r, g, b], BRASS_LIGHT, 0.45);
        } else if (onCardBorder && py < -cardH + borderW * 1.4) {
          [r, g, b] = mixColor([r, g, b], BRASS_LIGHT, 0.35);
        }
      }

      rgba[i] = Math.round(r);
      rgba[i + 1] = Math.round(g);
      rgba[i + 2] = Math.round(b);
      rgba[i + 3] = 255;
    }
  }
  return rgba;
}

function write(name, size, options) {
  const png = encodePng(size, drawIcon(size, options));
  writeFileSync(resolve(OUT, name), png);
  return png.length;
}

/* ------------------------------------------------------------------ svg */

const FAVICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64" role="img" aria-label="Le Tarot">
  <defs>
    <linearGradient id="baize" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#1a3a28"/>
      <stop offset="1" stop-color="#0e2016"/>
    </linearGradient>
    <linearGradient id="brass" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ebc370"/>
      <stop offset="1" stop-color="#a06e1a"/>
    </linearGradient>
  </defs>
  <rect width="64" height="64" rx="14" fill="url(#baize)"/>
  <rect x="16" y="10" width="32" height="44" rx="5" fill="none" stroke="url(#brass)" stroke-width="2.6"/>
  <path fill="url(#brass)" d="M32 19 35.1 28.9 45 32 35.1 35.1 32 45 28.9 35.1 19 32 28.9 28.9z"/>
  <path fill="url(#brass)" opacity="0.88" d="M25.5 25.5 32 29.2 38.5 25.5 34.8 32 38.5 38.5 32 34.8 25.5 38.5 29.2 32z"/>
  <circle cx="32" cy="32" r="2.2" fill="#fff4d6" opacity="0.65"/>
</svg>
`;

mkdirSync(OUT, { recursive: true });

const written = [
  ['favicon.svg', (writeFileSync(resolve(OUT, 'favicon.svg'), FAVICON_SVG), Buffer.byteLength(FAVICON_SVG))],
  ['icon-192.png', write('icon-192.png', 192, { inset: 0.14, rounded: true })],
  ['icon-512.png', write('icon-512.png', 512, { inset: 0.14, rounded: true })],
  ['maskable-512.png', write('maskable-512.png', 512, { inset: 0.24, rounded: false, transparentCorners: false })],
  ['apple-touch-icon.png', write('apple-touch-icon.png', 180, { inset: 0.14, rounded: false, transparentCorners: false })],
];

for (const [name, bytes] of written) {
  process.stdout.write(`${name.padEnd(24)} ${String(bytes).padStart(7)} bytes\n`);
}
