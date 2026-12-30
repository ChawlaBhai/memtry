// A small QR code maker, so a phone can be pointed at the screen. Bytes only, lowest correction level, up to 106 characters: enough for an address.
// Nothing is fetched and nothing leaves the page: it returns the squares, and the page (or the terminal) draws them.

const DATA = [0, 19, 34, 55, 80, 108], EC = [0, 7, 10, 15, 20, 26]; // per version 1 to 5, one block each

/** Reed-Solomon remainder over GF(256), the way QR wants it. */
function remainder(data, n) {
  const mul = (x, y) => { let z = 0; for (let i = 7; i >= 0; i--) { z = (z << 1) ^ ((z >>> 7) * 0x11d); z ^= ((y >>> i) & 1) * x; } return z; };
  const gen = new Array(n).fill(0); gen[n - 1] = 1;
  for (let i = 0, root = 1; i < n; i++, root = mul(root, 2)) for (let j = 0; j < n; j++) { gen[j] = mul(gen[j], root); if (j + 1 < n) gen[j] ^= gen[j + 1]; }
  const out = new Array(n).fill(0);
  for (const b of data) { const f = b ^ out.shift(); out.push(0); gen.forEach((g, i) => { out[i] ^= mul(g, f); }); }
  return out;
}

/** @returns {{size:number, dark:(x:number,y:number)=>boolean}|null} null when the text is too long */
export function qr(text) {
  const bytes = [...new TextEncoder().encode(String(text))];
  const v = DATA.findIndex((d, i) => i > 0 && bytes.length <= d - 2);
  if (v < 1) return null;
  const size = 17 + 4 * v, m = Array.from({ length: size }, () => new Array(size).fill(false)), fixed = Array.from({ length: size }, () => new Array(size).fill(false));
  const set = (x, y, on) => { if (x >= 0 && y >= 0 && x < size && y < size) { m[y][x] = !!on; fixed[y][x] = true; } };
  // the three corner eyes with their white edge, the timing lines, the small eye, and room for the format bits
  for (const [cx, cy] of [[3, 3], [size - 4, 3], [3, size - 4]]) for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) { const d = Math.max(Math.abs(dx), Math.abs(dy)); set(cx + dx, cy + dy, d !== 2 && d !== 4); }
  for (let i = 8; i < size - 8; i++) { set(i, 6, i % 2 === 0); set(6, i, i % 2 === 0); }
  if (v > 1) { const c = size - 7; for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) set(c + dx, c + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1); }
  const format = (mask) => {
    const data = (1 << 3) | mask; let rem = data;
    for (let i = 0; i < 10; i++) rem = (rem << 1) ^ ((rem >>> 9) * 0x537);
    const bits = ((data << 10) | rem) ^ 0x5412, bit = (i) => ((bits >>> i) & 1) !== 0;
    for (let i = 0; i <= 5; i++) set(8, i, bit(i));
    set(8, 7, bit(6)); set(8, 8, bit(7)); set(7, 8, bit(8));
    for (let i = 9; i < 15; i++) set(14 - i, 8, bit(i));
    for (let i = 0; i < 8; i++) set(size - 1 - i, 8, bit(i));
    for (let i = 8; i < 15; i++) set(8, size - 15 + i, bit(i));
    set(8, size - 8, true);
  };
  format(0);
  // the words: a 4-bit mark for "bytes", how many, the bytes, then padding
  const bits = [], push = (val, n) => { for (let i = n - 1; i >= 0; i--) bits.push((val >>> i) & 1); };
  push(4, 4); push(bytes.length, 8); for (const b of bytes) push(b, 8);
  push(0, Math.min(4, DATA[v] * 8 - bits.length)); while (bits.length % 8) bits.push(0);
  const words = []; for (let i = 0; i < bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((a, b) => (a << 1) | b, 0));
  for (let pad = 0xec; words.length < DATA[v]; pad ^= 0xec ^ 0x11) words.push(pad);
  const all = [...words, ...remainder(words, EC[v])];
  // laid in pairs of columns from the right, snaking up and down
  let i = 0;
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) for (let j = 0; j < 2; j++) {
      const x = right - j, up = ((right + 1) & 2) === 0, y = up ? size - 1 - vert : vert;
      if (!fixed[y][x] && i < all.length * 8) { m[y][x] = ((all[i >>> 3] >>> (7 - (i & 7))) & 1) !== 0; i++; }
    }
  }
  // the mask that leaves the fewest long runs and blocks
  const MASK = [(x, y) => (x + y) % 2 === 0, (x, y) => y % 2 === 0, (x) => x % 3 === 0, (x, y) => (x + y) % 3 === 0, (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0, (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0, (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0, (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0];
  const flip = (k) => { for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) if (!fixed[y][x] && MASK[k](x, y)) m[y][x] = !m[y][x]; };
  const cost = () => {
    let c = 0, dark = 0;
    for (let a = 0; a < size; a++) for (const line of [m[a], m.map((r) => r[a])]) {
      for (let k = 0, run = 0; k < size; k++) { run = k && line[k] === line[k - 1] ? run + 1 : 1; if (run === 5) c += 3; else if (run > 5) c++; }
      for (let k = 0; k + 10 < size; k++) { const s = line.slice(k, k + 11).map((b) => (b ? 1 : 0)).join(''); if (s === '10111010000' || s === '00001011101') c += 40; }
    }
    for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) { if (m[y][x]) dark++; if (x + 1 < size && y + 1 < size && m[y][x] === m[y][x + 1] && m[y][x] === m[y + 1][x] && m[y][x] === m[y + 1][x + 1]) c += 3; }
    return c + Math.floor(Math.abs(dark * 20 - size * size * 10) / (size * size)) * 10;
  };
  let best = 0, least = Infinity;
  for (let k = 0; k < 8; k++) { flip(k); format(k); const c = cost(); if (c < least) { least = c; best = k; } flip(k); }
  flip(best); format(best);
  return { size, dark: (x, y) => x >= 0 && y >= 0 && x < size && y < size && m[y][x] };
}
