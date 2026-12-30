// A small PNG writer, so the tests need no picture files.
import zlib from 'node:zlib';
const crc = (b) => { let c = ~0; for (const x of b) { c ^= x; for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (c & 1 ? 0xedb88320 : 0); } return ~c >>> 0; };
const chunk = (type, data) => { const b = Buffer.concat([Buffer.from(type, 'latin1'), data]), o = Buffer.alloc(b.length + 8); o.writeUInt32BE(data.length, 0); b.copy(o, 4); o.writeUInt32BE(crc(b), b.length + 4); return o; };
/** paint(x, y) gives [r, g, b] for x and y from 0 to 1. */
export function png(w, h, paint = () => [200, 120, 60]) {
  const raw = Buffer.alloc((w * 3 + 1) * h), head = Buffer.alloc(13); head.writeUInt32BE(w, 0); head.writeUInt32BE(h, 4); head[8] = 8; head[9] = 2;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) raw.set(paint(x / w, y / h), y * (w * 3 + 1) + 1 + x * 3);
  return Buffer.concat([Buffer.from('\x89PNG\r\n\x1a\n', 'latin1'), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}
/** Three invented glazed pots. */
export const pots = [[70, 120, 130], [176, 88, 40], [214, 196, 160]].map((c, n) => png(480, 360, (x, y) => {
  const w = 0.17 + 0.1 * Math.sin((y - 0.2) * (4 + n)), inside = y > 0.2 && y < 0.82 && Math.abs(x - 0.5) < w, shade = 1 - (x - 0.5 + w) * 0.9, drip = y < 0.42 + 0.05 * Math.sin(x * 40 + n);
  return inside ? (drip ? c : [122, 82, 58]).map((v) => Math.max(0, Math.min(255, v * shade * 1.15))) : y > 0.8 ? [196, 184, 168] : [232 - y * 20, 226 - y * 20, 216 - y * 20];
}));
