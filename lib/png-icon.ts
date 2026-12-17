/**
 * Tiny PNG encoder for the Everywidth Unblock icons, generated in the
 * browser into the downloadable zip (and unit-tested). Draws the
 * nested-frames mark: violet rounded square, white/violet frame
 * outlines. Stored (uncompressed) zlib blocks — icons are small and
 * correctness beats size here. The repo copy of the extension carries
 * `generate-icons.mjs`, which writes the same PNGs to disk.
 */

import { crc32 } from "./zip";

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const byte of bytes) {
    a = (a + byte) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length);
  const view = new DataView(out.buffer);
  view.setUint32(0, data.length);
  out.set(new TextEncoder().encode(type), 4);
  out.set(data, 8);
  view.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)));
  return out;
}

type Rgba = [number, number, number, number];
const TRANSPARENT: Rgba = [0, 0, 0, 0];
const VIOLET: Rgba = [109, 40, 217, 255];
const PLUM: Rgba = [23, 18, 37, 255];
const WHITE: Rgba = [255, 255, 255, 255];
const LILAC: Rgba = [167, 139, 250, 255];

function pixelAt(x: number, y: number, size: number): Rgba {
  const u = x / size;
  const v = y / size;
  // Rounded-square tile.
  const inset = 0.04;
  const radius = 0.2;
  const dx = Math.max(inset + radius - u, u - (1 - inset - radius), 0);
  const dy = Math.max(inset + radius - v, v - (1 - inset - radius), 0);
  if (u < inset || u > 1 - inset || v < inset || v > 1 - inset) return TRANSPARENT;
  if (dx * dx + dy * dy > radius * radius && (dx > 0 || dy > 0)) {
    // Corner cut-out only where both axes are in the corner zone.
    const inCornerX = u < inset + radius || u > 1 - inset - radius;
    const inCornerY = v < inset + radius || v > 1 - inset - radius;
    if (inCornerX && inCornerY) return TRANSPARENT;
  }
  const stroke = Math.max(2 / size, 0.055);
  const frame = (
    x0: number,
    y0: number,
    x1: number,
    y1: number,
  ): boolean =>
    u >= x0 && u <= x1 && v >= y0 && v <= y1 &&
    (u < x0 + stroke || u > x1 - stroke || v < y0 + stroke || v > y1 - stroke);
  if (frame(0.42, 0.34, 0.86, 0.72)) return WHITE; // desktop frame
  if (frame(0.24, 0.2, 0.56, 0.82)) return LILAC; // phone frame
  return u < 0.5 ? PLUM : VIOLET;
}

/** Encode a square RGBA PNG of the Unblock icon at `size` px. */
export function extensionIconPng(size: number): Uint8Array {
  const raw = new Uint8Array(size * (1 + size * 4));
  let pos = 0;
  for (let y = 0; y < size; y += 1) {
    raw[pos] = 0; // filter: none
    pos += 1;
    for (let x = 0; x < size; x += 1) {
      raw.set(pixelAt(x, y, size), pos);
      pos += 4;
    }
  }
  // zlib stream of stored blocks.
  const blocks: Uint8Array[] = [new Uint8Array([0x78, 0x01])];
  for (let i = 0; i < raw.length; i += 65535) {
    const slice = raw.subarray(i, Math.min(i + 65535, raw.length));
    const head = new Uint8Array(5);
    head[0] = i + slice.length >= raw.length ? 1 : 0;
    head[1] = slice.length & 0xff;
    head[2] = (slice.length >> 8) & 0xff;
    head[3] = ~slice.length & 0xff;
    head[4] = (~slice.length >> 8) & 0xff;
    blocks.push(head, slice);
  }
  const adler = new Uint8Array(4);
  new DataView(adler.buffer).setUint32(0, adler32(raw));
  blocks.push(adler);
  const idat = new Uint8Array(blocks.reduce((sum, b) => sum + b.length, 0));
  let offset = 0;
  for (const block of blocks) {
    idat.set(block, offset);
    offset += block.length;
  }

  const ihdr = new Uint8Array(13);
  const ihdrView = new DataView(ihdr.buffer);
  ihdrView.setUint32(0, size);
  ihdrView.setUint32(4, size);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA

  const parts = [
    new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", new Uint8Array(0)),
  ];
  const out = new Uint8Array(parts.reduce((sum, p) => sum + p.length, 0));
  offset = 0;
  for (const part of parts) {
    out.set(part, offset);
    offset += part.length;
  }
  return out;
}

export const EXTENSION_ICON_SIZES = [16, 32, 48, 128] as const;
