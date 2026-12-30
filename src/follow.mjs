// A noted file that moved inside its project is found again by its size and its content.
// state/marks.json remembers what each noted file looked like when it was last in place.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';

const SKIP = new Set(['node_modules', '.git', '.next', 'dist', 'build', 'out', 'target', 'Pods', '.venv', 'venv', '__pycache__', '.cache', 'DerivedData']);
const END = 65536;
/** Size and content, big files by their two ends. Null when it can't be read, or lives only in a cloud. */
function look(p, st) {
  if (!st.isFile() || !st.size || (st.blocks === 0 && st.size > 4096)) return null;
  try {
    const n = Math.min(END, st.size), a = Buffer.alloc(n), b = Buffer.alloc(n), fd = fs.openSync(p, 'r');
    try { fs.readSync(fd, a, 0, n, 0); fs.readSync(fd, b, 0, n, st.size - n); } finally { fs.closeSync(fd); }
    return createHash('sha256').update(String(st.size)).update(a).update(b).digest('hex').slice(0, 20);
  } catch { return null; }
}
const stat = (p) => { try { return fs.statSync(p); } catch { return null; } };

/** Looks after the noted files of one repo. → [{id, from, to}] what was found again. `every`: at most once in so many ms. */
export function follow(slug, { every = 0, ms = 1000, by = 'memtry' } = {}) {
  const seg = store.brainIndex().find((s) => s.slug === slug), file = path.join(store.home(), 'state', 'marks.json');
  const notes = seg?.items.filter((x) => x.y === 'f' && (x.k === 'file' || x.k === 'media')) ?? [];
  if (!notes.length || !seg.repo.paths.length) return [];
  let all = {};
  try { all = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
  const mine = all[slug] ?? { at: 0, files: {} }, files = {}, lost = [];
  if (Date.now() - mine.at < every) return [];
  for (const x of notes) {
    const p = store.expand(x.p), st = stat(p), old = mine.files[x.id];
    if (!st) { if (old) { files[x.id] = old; lost.push([x, old]); } continue; }
    if (old && old.size === st.size && old.m === st.mtimeMs) { files[x.id] = old; continue; }
    const sum = look(p, st);
    if (sum) files[x.id] = { size: st.size, m: st.mtimeMs, sum };
  }
  const found = [];
  if (lost.length) {
    const until = Date.now() + ms, sizes = new Map(), noted = new Set(notes.map((x) => path.resolve(store.expand(x.p))));
    const todo = seg.repo.paths.map((p) => [path.resolve(store.expand(p)), 0]);
    for (let n = 0; todo.length && n < 30_000 && Date.now() < until;) {
      const [dir, deep] = todo.shift();
      let list = [];
      try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
      for (const e of list) {
        n++;
        const p = path.join(dir, e.name);
        if (e.isDirectory()) { if (deep < 9 && !SKIP.has(e.name)) todo.push([p, deep + 1]); continue; }
        if (!e.isFile() || noted.has(p)) continue;
        const st = stat(p);
        if (st && lost.some(([, o]) => o.size === st.size)) (sizes.get(st.size) ?? sizes.set(st.size, []).get(st.size)).push([p, st]);
      }
    }
    for (const [x, o] of lost) {
      const same = (sizes.get(o.size) ?? []).filter(([p, st]) => look(p, st) === o.sum), named = same.filter(([p]) => path.basename(p) === path.basename(x.p));
      const hit = same.length === 1 ? same[0] : named.length === 1 ? named[0] : null; // two copies: the person has to say which
      if (hit) { found.push({ id: x.id, from: x.p, to: hit[0] }); files[x.id] = { ...o, m: hit[1].mtimeMs }; }
    }
    if (found.length) store.write(found.map((f) => ({ op: 'file', repo: slug, file: { id: f.id, path: f.to } })), { by, why: found.length === 1 ? `${path.basename(found[0].to)} has moved` : `${found.length} files have moved` });
  }
  all[slug] = { at: Date.now(), files };
  store.writeAtomic(file, JSON.stringify(all));
  return found;
}
