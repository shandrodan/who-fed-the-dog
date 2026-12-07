// Draws the dog breed icons in src/images/dogs/ (8x8 RGBA PNGs).
// Run: node tools/gen-dog-icons.mjs
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const APP_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT_DIR = path.join(APP_DIR, "src", "images", "dogs");

/** 8 rows of 8 characters; each palette maps a character to #RRGGBBAA (missing = transparent). */
const BREEDS = {
  // The original dog.png, unchanged, so the default look stays exactly what it was.
  labrador: {
    palette: { b: "#9A5A2AFF", t: "#D9A066FF", d: "#5A3215FF", k: "#1A1A1AFF" },
    rows: ["..bbbt..", "ddbbttdd", "ddkbbkdd", "ddbbbbdd", "d.bttb.d", "..tkkt..", "..tttt..", "...tt..."],
  },
  german_shepherd: {
    palette: { n: "#2E2318FF", b: "#7A4E24FF", a: "#C98A3CFF", k: "#120E0BFF" },
    rows: ["n......n", "nb.aa.bn", "nb.aa.bn", "nbakkabn", "naaaaaan", ".aakkaa.", "..aaba..", "...bb..."],
  },
  golden_retriever: {
    palette: { g: "#E8B155FF", d: "#B87A26FF", l: "#F6E0A8FF", k: "#241C10FF" },
    rows: ["..gggl..", "ddggllgd", "ddkggkdd", "ddggggdd", "d.gggg.d", "..lggl..", "..llll..", "...ll..."],
  },
  french_bulldog: {
    palette: { f: "#C9AE8CFF", F: "#A88E6DFF", n: "#2B2420FF", w: "#F2EDE4FF", k: "#1B1714FF" },
    rows: ["ff....ff", "ffffffff", "fFffffFf", "fkffffkf", "ffnnnnff", ".fwwwwf.", "..fwwf..", "...ff..."],
  },
  bulldog: {
    palette: { b: "#A9702FFF", d: "#7C4A18FF", w: "#F2EEE3FF", n: "#2A1D14FF", k: "#161210FF" },
    rows: ["..bbbb..", "bbwwwwbb", "bbkwwkbb", "bbwwwwbb", "bbwwwwbb", "bwnnnnwb", ".bwnnwb.", "..w..w.."],
  },
  poodle: {
    palette: { p: "#F5F2ECFF", s: "#D5CDBDFF", n: "#2A2420FF", k: "#1A1512FF" },
    rows: ["...pp...", "..pppp..", ".pppppp.", "ppkppkpp", "p.pppp.p", "..pnnp..", "..pppp..", "...pp..."],
  },
  beagle: {
    palette: { h: "#B5702FFF", n: "#2A2119FF", w: "#F6F3ECFF", k: "#120E0BFF" },
    rows: ["hhhhhhhh", "nnhwwhnn", "nhhwwhhn", "nhkwwkhn", "nhhwwhhn", ".nnwwnn.", "..wnnw..", "...nn..."],
  },
  rottweiler: {
    palette: { n: "#1E1915FF", t: "#C08A45FF", k: "#0E0A08FF" },
    rows: [".nnnnnn.", "nnnnnnnn", "ntnnnntn", "ntknnktn", "ntnnnntn", "nnttttnn", ".nttttn.", "..nnnn.."],
  },
  dachshund: {
    palette: { r: "#8A3613FF", d: "#451A06FF", t: "#C08040FF", k: "#100A06FF" },
    rows: ["..rrrr..", "drrrrrrd", "drrrrrrd", "drkrrkrd", "drttttrd", ".dttttd.", "..tttt..", "...tkkt."],
  },
  corgi: {
    palette: { o: "#E0952FFF", d: "#B36F1CFF", w: "#FBF6EAFF", k: "#201A12FF" },
    rows: ["o......o", "oo.ww.oo", "oowwwwoo", "okwwwwko", "oowwwwoo", ".owkkwo.", "..wwww..", "...ww..."],
  },
  husky: {
    palette: { g: "#7A8288FF", G: "#565D63FF", w: "#F7F9FAFF", b: "#5FB6E8FF", k: "#22282CFF" },
    rows: ["g......g", "gg.ww.gg", "gGwwwwGg", "gwbwwbwg", "gwwwwwwg", ".gwwwwg.", "..wkkw..", "...ww..."],
  },
  chihuahua: {
    palette: { t: "#D9A05BFF", d: "#B87C38FF", w: "#F3E4C8FF", k: "#1E1812FF" },
    rows: ["t......t", "tt....tt", "tt.tt.tt", "tttttttt", "ttkttktt", ".ttwwtt.", "..wwww..", "...tt..."],
  },
};
function hexToRgba(hex) {
  const h = hex.slice(1);
  return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16), parseInt(h.slice(6, 8), 16)];
}

function pixels(breed) {
  const out = Buffer.alloc(8 * 8 * 4);
  for (let y = 0; y < 8; y++) {
    const row = breed.rows[y];
    if (row.length !== 8) throw new Error(`${breed}: row ${y} is ${row.length} characters, expected 8`);
    for (let x = 0; x < 8; x++) {
      const color = breed.palette[row[x]];
      if (!color) continue; // transparent
      const [r, g, b, a] = hexToRgba(color);
      out.set([r, g, b, a], (y * 8 + x) * 4);
    }
  }
  return out;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, "ascii"), data]);
  const crcTable = chunk.table;
  let crc = 0xffffffff;
  for (const byte of body) crc = crcTable[(crc ^ byte) & 0xff] ^ (crc >>> 8);
  crc = (crc ^ 0xffffffff) >>> 0;
  const sum = Buffer.alloc(4);
  sum.writeUInt32BE(crc);
  return Buffer.concat([len, body, sum]);
}
chunk.table = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function png(pixels8) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(8, 0); // width
  ihdr.writeUInt32BE(8, 4); // height
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // colour type RGBA
  const raw = Buffer.alloc(8 * (8 * 4 + 1));
  for (let y = 0; y < 8; y++) {
    raw[y * 33] = 0; // filter: none
    pixels8.copy(raw, y * 33 + 1, y * 32, (y + 1) * 32);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk("IHDR", ihdr),
    chunk("IDAT", zlib.deflateSync(raw, { level: 9 })),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

fs.mkdirSync(OUT_DIR, { recursive: true });
for (const [name, breed] of Object.entries(BREEDS)) {
  fs.writeFileSync(path.join(OUT_DIR, `${name}.png`), png(pixels(breed)));
  console.log(`wrote src/images/dogs/${name}.png`);
}
