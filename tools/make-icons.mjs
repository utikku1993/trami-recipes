// Draws the app icons (lake-blue square with a copper trami platter in three portions) as PNGs. No dependencies.
import { deflateSync } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const crcTable = Array.from({ length: 256 }, (_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c >>> 0; });
const crc = (buf) => { let c = 0xffffffff; for (const b of buf) c = crcTable[(c ^ b) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
function png(size, px) {
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) { raw[y * (size * 4 + 1)] = 0; px.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4); }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0))]);
}

const hex = (h) => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
const LAKE = hex('#123F4D'), COPPER = hex('#C9794A'), PARTS = [hex('#F0A81C'), hex('#2F7A47'), hex('#A3164A')];

function draw(size, scale) { // scale: platter radius as a share of the icon size
  const px = Buffer.alloc(size * size * 4), R = size * scale, food = R * 0.84, gap = R * 0.055, SS = 4;
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const sum = [0, 0, 0];
    for (let sy = 0; sy < SS; sy++) for (let sx = 0; sx < SS; sx++) {
      const dx = x + (sx + 0.5) / SS - size / 2, dy = y + (sy + 0.5) / SS - size / 2, d = Math.hypot(dx, dy);
      let c = LAKE;
      if (d <= R) {
        c = COPPER;
        // spokes at 4, 8 and 12 o'clock from the bottom: down, upper left, upper right
        const a = (Math.atan2(dx, dy) * 180 / Math.PI + 360) % 360, k = Math.floor(a / 120), off = a % 120;
        const far = Math.min(off, 120 - off), clear = far >= 90 || d * Math.sin(far * Math.PI / 180) > gap;
        if (d <= food && clear) c = [PARTS[1], PARTS[0], PARTS[2]][k];
      }
      for (let i = 0; i < 3; i++) sum[i] += c[i];
    }
    const i = (y * size + x) * 4;
    for (let k = 0; k < 3; k++) px[i + k] = Math.round(sum[k] / (SS * SS));
    px[i + 3] = 255;
  }
  return png(size, px);
}
const out = new URL('../app/icons/', import.meta.url);
writeFileSync(new URL('icon-192.png', out), draw(192, 0.4));
writeFileSync(new URL('icon-512.png', out), draw(512, 0.4));
writeFileSync(new URL('icon-maskable-512.png', out), draw(512, 0.32)); // inside the 80% safe zone
console.log('icons written');
