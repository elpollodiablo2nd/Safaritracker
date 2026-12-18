/* Genererer launcher-ikoner (kompas på orange baggrund) som PNG uden eksterne libs. */
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");

function crc32(buf) {
  let c, table = crc32.table;
  if (!table) {
    table = crc32.table = new Int32Array(256);
    for (let n = 0; n < 256; n++) {
      c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      table[n] = c;
    }
  }
  c = -1;
  for (let i = 0; i < buf.length; i++) c = table[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const t = Buffer.from(type, "ascii");
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([t, data])));
  return Buffer.concat([len, t, data, crc]);
}
function png(size, rgba) {
  const sig = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([sig, chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(raw, { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
function drawIcon(size) {
  const rgba = Buffer.alloc(size * size * 4);
  const cx = size / 2, cy = size / 2;
  const R = size / 2;
  const ORANGE = [237, 155, 64], DARK = [26, 18, 6], WHITE = [255, 250, 235];
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const dx = x + 0.5 - cx, dy = y + 0.5 - cy;
      const d = Math.hypot(dx, dy);
      let col;
      if (d > R) col = [11, 11, 12]; // udenfor: transparent-ish sort (kantes)
      else if (d > R * 0.86) col = DARK; // kant
      else {
        // kompas: hvid ring + nål
        const ring = d > R * 0.62 && d < R * 0.72;
        let needle = false;
        const ang = Math.atan2(dy, dx);
        // nål peger op (nord): trekant omkring -90 grader
        const distFromUp = Math.min(Math.abs(ang + Math.PI / 2), 2 * Math.PI - Math.abs(ang + Math.PI / 2));
        const halfWidth = 0.16 + (d / (R * 0.6)) * 0.22;
        if (d < R * 0.6 && distFromUp < halfWidth) needle = true;
        if (ring) col = WHITE;
        else if (needle) col = d < R * 0.3 ? [200, 40, 40] : WHITE;
        else col = ORANGE;
      }
      const i = (y * size + x) * 4;
      rgba[i] = col[0]; rgba[i + 1] = col[1]; rgba[i + 2] = col[2];
      rgba[i + 3] = d > R ? 0 : 255;
    }
  }
  return png(size, rgba);
}

const outDir = process.argv[2];
const sizes = { "mipmap-mdpi": 48, "mipmap-hdpi": 72, "mipmap-xhdpi": 96, "mipmap-xxhdpi": 144, "mipmap-xxxhdpi": 192 };
for (const [dir, size] of Object.entries(sizes)) {
  const p = path.join(outDir, dir);
  fs.mkdirSync(p, { recursive: true });
  fs.writeFileSync(path.join(p, "ic_launcher.png"), drawIcon(size));
  fs.writeFileSync(path.join(p, "ic_launcher_round.png"), drawIcon(size));
  console.log("wrote", p, size);
}
