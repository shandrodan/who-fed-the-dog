// Quick contact sheet of the breed icons, 8x nearest-neighbour, for eyeballing only.
// node tools/contact-sheet.mjs /private/tmp/dog-note3/sheet.png
import fs from "node:fs";
import zlib from "node:zlib";
import path from "node:path";
import { fileURLToPath } from "node:url";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DIR = path.join(APP_DIR, "src", "images", "dogs");
const out = process.argv[2] || "/private/tmp/dog-note3/sheet.png";

function decode(file) {
  const b = fs.readFileSync(file);
  let i = 8;
  const idat = [];
  let w = 0;
  let h = 0;
  while (i < b.length) {
    const len = b.readUInt32BE(i);
    const type = b.toString("ascii", i + 4, i + 8);
    const data = b.subarray(i + 8, i + 8 + len);
    if (type === "IHDR") {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
    }
    if (type === "IDAT") idat.push(data);
    i += 12 + len;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = w * 4;
  const px = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    const line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1));
    const prev = y ? px.subarray((y - 1) * stride, y * stride) : Buffer.alloc(stride);
    const cur = px.subarray(y * stride, (y + 1) * stride);
    for (let x = 0; x < stride; x++) {
      const a = x >= 4 ? cur[x - 4] : 0;
      const bb = prev[x];
      const c = x >= 4 ? prev[x - 4] : 0;
      let v = line[x];
      if (f === 1) v += a;
      else if (f === 2) v += bb;
      else if (f === 3) v += (a + bb) >> 1;
      else if (f === 4) {
        const p = a + bb - c;
        const pa = Math.abs(p - a);
        const pb = Math.abs(p - bb);
        const pc = Math.abs(p - c);
        v += pa <= pb && pa <= pc ? a : pb <= pc ? bb : c;
      }
      cur[x] = v & 255;
    }
  }
  return { w, h, px };
}

const names = fs.readdirSync(DIR).filter((n) => n.endsWith(".png")).sort();
const SCALE = 8;
const GAP = 4;
const tile = 8 * SCALE;
const cols = 6;
const rows = Math.ceil(names.length / cols);
const W = cols * tile + (cols + 1) * GAP;
const H = rows * tile + (rows + 1) * GAP;

const canvas = Buffer.alloc(W * H * 4);
// dark grey background so transparent areas are visible
for (let i = 0; i < W * H; i++) canvas.set([28, 28, 32, 255], i * 4);

names.forEach((name, n) => {
  const { w, h, px } = decode(path.join(DIR, name));
  const ox = GAP + (n % cols) * (tile + GAP);
  const oy = GAP + Math.floor(n / cols) * (tile + GAP);
  for (let y = 0; y < h * SCALE; y++) {
    for (let x = 0; x < w * SCALE; x++) {
      const si = (Math.floor(y / SCALE) * w + Math.floor(x / SCALE)) * 4;
      const a = px[si + 3];
      if (!a) continue;
      const di = ((oy + y) * W + ox + x) * 4;
      const k = a / 255;
      canvas[di] = Math.round(px[si] * k + canvas[di] * (1 - k));
      canvas[di + 1] = Math.round(px[si + 1] * k + canvas[di + 1] * (1 - k));
      canvas[di + 2] = Math.round(px[si + 2] * k + canvas[di + 2] * (1 - k));
      canvas[di + 3] = 255;
    }
  }
});

const raw = Buffer.alloc(H * (W * 4 + 1));
for (let y = 0; y < H; y++) {
  raw[y * (W * 4 + 1)] = 0;
  canvas.copy(raw, y * (W * 4 + 1) + 1, y * W * 4, (y + 1) * W * 4);
}

const table = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  table[n] = c >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  let crc = 0xffffffff;
  for (const byte of body) crc = table[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc);
  return Buffer.concat([len, body, sum]);
}
const ihdr = Buffer.alloc(13);
ihdr.writeUInt32BE(W, 0);
ihdr.writeUInt32BE(H, 4);
ihdr[8] = 8;
ihdr[9] = 6;
fs.writeFileSync(
  out,
  Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]),
);
console.log(`${out}: ${names.map((n) => path.basename(n, ".png")).join(", ")}`);
