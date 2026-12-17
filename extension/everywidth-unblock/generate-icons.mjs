// Writes icons/icon{16,32,48,128}.png for load-unpacked from a repo
// clone:  node generate-icons.mjs
// The downloadable everywidth-unblock.zip already contains the icons
// (generated in the browser by lib/png-icon.ts — same nested-frames
// mark). No dependencies; uses node:zlib for PNG compression.
import { mkdirSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const CRC = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; t[n] = c >>> 0; }
  return t;
})();
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0); out.write(type, 4, "ascii");
  data.copy(out, 8); out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}
function pixel(u, v, size) {
  const inset = 0.04, radius = 0.2;
  if (u < inset || u > 1 - inset || v < inset || v > 1 - inset) return [0,0,0,0];
  const cx = u < inset + radius || u > 1 - inset - radius;
  const cy = v < inset + radius || v > 1 - inset - radius;
  if (cx && cy) {
    const dx = Math.max(inset + radius - u, u - (1 - inset - radius), 0);
    const dy = Math.max(inset + radius - v, v - (1 - inset - radius), 0);
    if (dx*dx + dy*dy > radius*radius) return [0,0,0,0];
  }
  const s = Math.max(2 / size, 0.055);
  const frame = (x0,y0,x1,y1) => u>=x0 && u<=x1 && v>=y0 && v<=y1 && (u<x0+s||u>x1-s||v<y0+s||v>y1-s);
  if (frame(0.42,0.34,0.86,0.72)) return [255,255,255,255];
  if (frame(0.24,0.2,0.56,0.82)) return [167,139,250,255];
  return u < 0.5 ? [23,18,37,255] : [109,40,217,255];
}
function png(size) {
  const raw = Buffer.alloc(size * (1 + size * 4));
  let p = 0;
  for (let y = 0; y < size; y++) { raw[p++] = 0; for (let x = 0; x < size; x++) { raw.set(pixel(x/size, y/size, size), p); p += 4; } }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([137,80,78,71,13,10,26,10]),
    chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0)),
  ]);
}
mkdirSync(join(here, "icons"), { recursive: true });
for (const size of [16, 32, 48, 128]) {
  writeFileSync(join(here, "icons", `icon${size}.png`), png(size));
  console.log(`icons/icon${size}.png`);
}
