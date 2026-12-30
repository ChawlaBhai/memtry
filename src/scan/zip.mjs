// A small zip reader: lists what is inside and streams one entry. It never writes files.
import fs from 'node:fs/promises';
import { createReadStream } from 'node:fs';
import { createInflateRaw } from 'node:zlib';

export async function entries(file) {
  const fh = await fs.open(file, 'r');
  try {
    const { size } = await fh.stat();
    const read = async (pos, len) => { const b = Buffer.alloc(len); const { bytesRead } = await fh.read(b, 0, len, pos); if (bytesRead < len) throw new Error('The zip file is cut off.'); return b; };
    const tailLen = Math.min(size, 65557), tail = await read(size - tailLen, tailLen);
    const end = tail.lastIndexOf(Buffer.from([0x50, 0x4b, 5, 6]));
    if (end < 0) throw new Error('This is not a zip file, or it is cut off. Download the export again.');
    let count = tail.readUInt16LE(end + 10), len = tail.readUInt32LE(end + 12), start = tail.readUInt32LE(end + 16);
    if (count === 0xffff || start === 0xffffffff || len === 0xffffffff) { // files over 4 GB
      const loc = end - 20;
      if (loc < 0 || tail.readUInt32LE(loc) !== 0x07064b50) throw new Error('The zip file is damaged.');
      const z = await read(Number(tail.readBigUInt64LE(loc + 8)), 56);
      count = Number(z.readBigUInt64LE(32)); len = Number(z.readBigUInt64LE(40)); start = Number(z.readBigUInt64LE(48));
    }
    if (len > 256 << 20 || start + len > size) throw new Error('The zip file is damaged.');
    const dir = await read(start, len), out = [];
    for (let i = 0, p = 0; i < count && p + 46 <= dir.length; i++) {
      if (dir.readUInt32LE(p) !== 0x02014b50) throw new Error('The zip file is damaged.');
      const flags = dir.readUInt16LE(p + 8), nameLen = dir.readUInt16LE(p + 28), extraLen = dir.readUInt16LE(p + 30);
      const e = { name: dir.toString('utf8', p + 46, p + 46 + nameLen), method: dir.readUInt16LE(p + 10), packed: dir.readUInt32LE(p + 20), size: dir.readUInt32LE(p + 24), at: dir.readUInt32LE(p + 42), locked: !!(flags & 1), file };
      for (let x = p + 46 + nameLen, stop = x + extraLen; x + 4 <= stop;) {
        const id = dir.readUInt16LE(x), l = dir.readUInt16LE(x + 2);
        if (id === 1) { let q = x + 4; for (const k of ['size', 'packed', 'at']) if (e[k] === 0xffffffff && q + 8 <= x + 4 + l) { e[k] = Number(dir.readBigUInt64LE(q)); q += 8; } }
        x += 4 + l;
      }
      out.push(e);
      p += 46 + nameLen + extraLen + dir.readUInt16LE(p + 32);
    }
    return out;
  } finally { await fh.close(); }
}

/** The unpacked bytes of one entry, as a stream. */
export async function stream(e) {
  if (e.locked) throw new Error(`"${e.name}" in the zip is locked with a password.`);
  if (e.method !== 0 && e.method !== 8) throw new Error(`"${e.name}" is packed in a way Memtry can't read. Unzip it first and import conversations.json.`);
  const fh = await fs.open(e.file, 'r'), h = Buffer.alloc(30);
  await fh.read(h, 0, 30, e.at); await fh.close();
  if (h.readUInt32LE(0) !== 0x04034b50) throw new Error('The zip file is damaged.');
  const from = e.at + 30 + h.readUInt16LE(26) + h.readUInt16LE(28);
  if (!e.packed) return (async function* () {})();
  const raw = createReadStream(e.file, { start: from, end: from + e.packed - 1 });
  if (e.method === 0) return raw;
  const inflate = createInflateRaw();
  raw.on('error', (err) => inflate.destroy(err));
  return raw.pipe(inflate);
}

/** Goes through a huge JSON list one item at a time. Also takes {"conversations":[...]}. */
export async function eachItem(chunks, onItem, { longest = 128 << 20 } = {}) {
  let depth = 0, inText = false, esc = false, base = -1, parts = [], held = 0, skipping = false, n = 0, skipped = 0;
  for await (const chunk of chunks) {
    const b = Buffer.from(chunk);
    let from = base >= 0 && depth > base ? 0 : -1;
    for (let i = 0; i < b.length; i++) {
      const c = b[i];
      if (inText) {
        if (esc) esc = false; else if (c === 92) esc = true; else if (c === 34) inText = false;
        continue;
      }
      if (c === 34) inText = true;
      else if (c === 91 || c === 123) {
        if (base < 0) { depth++; if (c === 91) base = depth; continue; }
        if (depth === base) from = i;
        depth++;
      } else if (c === 93 || c === 125) {
        depth--;
        if (depth === base && from >= 0) {
          if (!skipping) {
            const text = Buffer.concat([...parts, b.subarray(from, i + 1)]).toString('utf8');
            let v; try { v = JSON.parse(text); } catch { skipped++; }
            if (v !== undefined) { n++; onItem(v); }
          } else skipped++;
          parts = []; held = 0; skipping = false; from = -1;
        } else if (depth < base) return { n, skipped };
      }
    }
    if (from >= 0 && !skipping) { parts.push(Buffer.from(b.subarray(from))); held += b.length - from; if (held > longest) { skipping = true; parts = []; } }
  }
  if (base < 0) throw new Error('There is no list of conversations in this file.');
  return { n, skipped };
}
