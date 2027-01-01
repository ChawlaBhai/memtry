import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { after } from 'node:test';
export const base = fs.mkdtempSync(path.join(fs.realpathSync(process.env.MEMTRY_TEST_TMP || os.tmpdir()), 'memtry-test-'));
after(() => fs.rmSync(base, { recursive: true, force: true }));
process.env.MEMTRY_NO_AUTOSYNC = '1'; // a test that syncs says when; nothing goes off by itself in the background
process.env.MEMTRY_NO_VIEW = '1'; // and no view starts in the background unless a test starts one itself
// The tests find the same two programs on every computer, also on one where neither is installed.
const programs = path.join(base, 'programs'); fs.mkdirSync(programs);
for (const name of ['claude', 'memtry']) fs.writeFileSync(path.join(programs, name), '#!/bin/sh\nexit 0\n', { mode: 0o755 });
process.env.PATH = programs + path.delimiter + process.env.PATH;
let n = 0;
/** A new empty brain folder, set as MEMTRY_HOME. */
export function fresh() { const d = path.join(base, `b${++n}`); process.env.MEMTRY_HOME = d; return d; }
export const src = (f) => new URL(`../../src/${f}`, import.meta.url).href;
export const bin = new URL('../../bin/memtry.mjs', import.meta.url).pathname;
/** Every file under a folder that contains the text (gzip opened). */
export async function findIn(dir, needle) {
  const { gunzipSync } = await import('node:zlib');
  const hits = [];
  for (const e of fs.readdirSync(dir, { recursive: true, withFileTypes: true })) {
    if (!e.isFile()) continue;
    const p = path.join(e.parentPath ?? e.path, e.name);
    let b = fs.readFileSync(p);
    if (b[0] === 0x1f && b[1] === 0x8b) try { b = gunzipSync(b); } catch {}
    if (b.includes(needle) || p.includes(needle)) hits.push(p);
  }
  return hits;
}
