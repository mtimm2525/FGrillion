// Minimal dependency-free PNG writer for pixel art grids.
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

const CRC_TABLE = Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

/**
 * Write a grid of palette keys to a PNG, scaled by an integer factor
 * (nearest-neighbor, so pixels stay crisp).
 * @param {string[][]} grid rows of palette keys
 * @param {Record<string, string>} palette key -> 'rrggbb'
 */
export function writePng(path, grid, palette, scale = 1) {
  const h = grid.length,
    w = grid[0].length;
  const W = w * scale,
    H = h * scale;
  const raw = Buffer.alloc(H * (1 + W * 3));
  let o = 0;
  for (let y = 0; y < H; y++) {
    raw[o++] = 0; // filter: none
    const row = grid[Math.floor(y / scale)];
    for (let x = 0; x < W; x++) {
      const hex = palette[row[Math.floor(x / scale)]];
      if (!hex) throw new Error(`No palette color for "${row[Math.floor(x / scale)]}"`);
      raw[o++] = parseInt(hex.slice(0, 2), 16);
      raw[o++] = parseInt(hex.slice(2, 4), 16);
      raw[o++] = parseInt(hex.slice(4, 6), 16);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(W, 0);
  ihdr.writeUInt32BE(H, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 2; // color type: RGB
  const png = Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0)),
  ]);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, png);
}

/** Blank grid plus small drawing helpers shared by the layer scripts. */
export function canvas(w, h, fill) {
  const g = Array.from({ length: h }, (_, y) =>
    Array.from({ length: w }, () => (typeof fill === 'function' ? fill(y) : fill)),
  );
  const set = (x, y, c) => {
    if (x >= 0 && x < w && y >= 0 && y < h) g[y][x] = c;
  };
  const rect = (x0, y0, x1, y1, c) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) set(x, y, c);
  };
  return { g, set, rect, w, h };
}
