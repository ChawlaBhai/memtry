// Reads line files of any size in a small, fixed amount of memory.
import fs from 'node:fs/promises';

const CHUNK = 1 << 20;
const LONGEST = 8 << 20; // a longer line is a picture or tool output, never something typed

/**
 * Calls onLine(buffer) for each line. The buffer is only valid during the call.
 * Lines over 8 MB are skipped and counted.
 * @returns {Promise<{lines:number, skipped:number, bytes:number}>}
 */
export async function eachLine(file, onLine, { onBytes } = {}) {
  const out = { lines: 0, skipped: 0, bytes: 0 };
  const fh = await fs.open(file, 'r');
  try {
    const chunk = Buffer.allocUnsafe(CHUNK);
    let held = [], heldSize = 0, tooLong = false;
    const flush = (tail) => {
      if (tooLong) { out.skipped++; }
      else {
        const line = heldSize ? Buffer.concat([...held, tail]) : tail;
        if (line.length) { out.lines++; onLine(line); }
      }
      held = []; heldSize = 0; tooLong = false;
    };
    for (;;) {
      const { bytesRead } = await fh.read(chunk, 0, CHUNK, null);
      if (!bytesRead) break;
      out.bytes += bytesRead;
      onBytes?.(bytesRead);
      const buf = chunk.subarray(0, bytesRead);
      let from = 0;
      for (;;) {
        const nl = buf.indexOf(10, from);
        if (nl === -1) break;
        flush(buf.subarray(from, nl));
        from = nl + 1;
      }
      if (from < bytesRead && !tooLong) {
        if (heldSize + bytesRead - from > LONGEST) { tooLong = true; held = []; heldSize = 0; }
        else { held.push(Buffer.from(buf.subarray(from))); heldSize += bytesRead - from; }
      }
    }
    if (heldSize || tooLong) flush(Buffer.alloc(0));
  } finally { await fh.close(); }
  return out;
}

export function parse(line) {
  try { return JSON.parse(line.toString('utf8')); } catch { return null; }
}
