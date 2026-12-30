// One file that holds the whole brain, and the way back from it. For people without git, and for the day a disk dies.
// The file is one JSON document, gzipped: {memtry:'backup', format, brain, made, files:[{path, size, sha256, data}], sum}.
// In it: notes, settings, the history that undo uses, the inbox, kept chats, the names in the vault.
// Not in it: the values of secrets (they stay in the keychain), which agents are connected, the copy of Memtry itself, the sync folder.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import * as store from './store.mjs';
import { today } from './md.mjs';

const { fail } = store;
export const BACKUP_FORMAT = 1;
const TOP = ['repos', 'history', 'chats', 'state'];
const KEEP = [/^brain\.json$/, /^repos\/[^/]+\/(?:repo\.json|[^/]+\.md)$/i, /^history\/(?:log\.jsonl|head\.json)$/, /^history\/objects\/[0-9a-f]{2}\/[0-9a-f]{38}$/, /^(?:inbox|queue|disputes)\.jsonl$/, /^chats\/index\.json$/, /^chats\/[\w.-]+\/[\w.-]+\.jsonl\.gz$/, /^vault\.json$/, /^state\/(?:repeated|pairs|reading|onboarding|worth)\.json$/, /^state\/recalls\.jsonl$/];
const LIMIT = 350_000_000; // one JSON document has to fit in memory, twice
const sha = (b) => createHash('sha256').update(b).digest('hex');
const stateFile = () => path.join(store.home(), 'state', 'backup.json');

/** A path inside a backup that may be written into a brain: one of the kinds above, and never a way out of the folder. */
export function okPath(p) {
  if (typeof p !== 'string' || !p || p.length > 400 || /[\\\0:]/.test(p) || p.startsWith('/')) return false;
  if (p.split('/').some((s) => !s || s.startsWith('.') || s.endsWith('.tmp'))) return false;
  if (p.startsWith('repos/') && (p.endsWith('/now.md') || store.slugify(p.split('/')[1]) !== p.split('/')[1])) return false;
  return KEEP.some((r) => r.test(p));
}
const sumOf = (files) => sha(files.map((f) => `${f.path}\0${f.sha256}\n`).join(''));

function gather({ chats = true } = {}) {
  const root = store.home(), out = [];
  const walk = (rel, depth) => {
    let names = [];
    try { names = fs.readdirSync(path.join(root, rel)).sort(); } catch { return; }
    for (const name of names) {
      const r = rel ? `${rel}/${name}` : name;
      let st; try { st = fs.statSync(path.join(root, r)); } catch { continue; }
      if (st.isDirectory()) { if (depth < 6 && TOP.includes(r.split('/')[0]) && !name.startsWith('.')) walk(r, depth + 1); }
      else if (st.isFile() && okPath(r) && (chats || !r.startsWith('chats/'))) out.push(r);
    }
  };
  walk('', 0);
  return out;
}

/** The default name, in the folder the person stands in. A second one on the same day gets a number. */
export function defaultName(dir = process.cwd()) {
  for (let i = 1; ; i++) { const f = path.join(dir, `memtry-backup-${today()}${i > 1 ? `-${i}` : ''}.json.gz`); if (!fs.existsSync(f)) return f; }
}

/** Writes the whole brain into one file. → {file, bytes, repos, memories, changes, chats, secrets} */
export function backup(file, { chats = true } = {}) {
  if (!store.exists()) throw fail('There is no brain on this computer yet, so there is nothing to back up.');
  const brain = store.open();
  try { store.noticeEdits(); } catch {} // what was typed in an editor belongs to the history first
  const doc = store.withLock(() => {
    const files = [];
    let total = 0;
    for (const p of gather({ chats })) {
      let b; try { b = fs.readFileSync(path.join(store.home(), p)); } catch { continue; }
      total += b.length;
      if (total > LIMIT) throw fail(`The brain is larger than one backup file can hold (over ${Math.round(LIMIT / 1e6)} MB)${chats ? ', mostly kept chats. Leave them out with: memtry backup --no-chats' : '.'} Nothing was written.`);
      files.push({ path: p, size: b.length, sha256: sha(b), data: b.toString('base64') });
    }
    return { memtry: 'backup', format: BACKUP_FORMAT, brain: brain.version, made: store.nowIso(), files, sum: sumOf(files) };
  });
  const names = (() => { try { return Object.values(JSON.parse(fs.readFileSync(path.join(store.home(), 'vault.json'), 'utf8'))).filter((r) => r?.kept).length; } catch { return 0; } })();
  const out = path.resolve(file || defaultName()), bytes = gzipSync(JSON.stringify(doc));
  if (fs.existsSync(out) && fs.statSync(out).isDirectory()) throw fail(`${out} is a folder. Give the name of a file.`);
  store.writeAtomic(out, bytes, { sync: true });
  try { read(out, { own: true }); } catch (e) { try { fs.unlinkSync(out); } catch {} throw fail(`The file did not come out whole, so it was removed again: ${e.message}`); }
  const r = { file: out, bytes: bytes.length, repos: store.repos().length, memories: store.repos().reduce((t, x) => t + x.count, 0), changes: store.commits().length, chats: doc.files.filter((f) => /^chats\/.+\.gz$/.test(f.path)).length, secrets: names };
  if (store.canWrite()) try { store.writeAtomic(stateFile(), JSON.stringify({ at: doc.made, file: out, bytes: r.bytes, memories: r.memories })); } catch {}
  return r;
}
/** When a backup was last made here, and where it went: {at, file} or null. */
export const last = () => { try { const j = JSON.parse(fs.readFileSync(stateFile(), 'utf8')); return typeof j?.at === 'string' ? j : null; } catch { return null; } };

/** Opens a backup and checks every part of it. Touches nothing. → {made, brain, files:[{path, bytes}], repos, memories}. own: the file was written a moment ago by this Memtry, perhaps from a newer brain it could only read. */
export function read(file, { own = false } = {}) {
  let raw;
  try { raw = fs.readFileSync(file); } catch (e) { throw fail(e.code === 'EISDIR' ? `${file} is a folder, not a backup file.` : `There is no file at ${file}.`, 404); }
  const bad = (why) => fail(`That file is not a whole Memtry backup (${why}). Nothing was changed.`);
  let doc;
  try { doc = JSON.parse(gunzipSync(raw, { maxOutputLength: 1_500_000_000 }).toString('utf8')); } catch { throw bad('it is damaged, cut short, or something else'); }
  if (!doc || doc.memtry !== 'backup' || !Number.isInteger(doc.format) || !Array.isArray(doc.files)) throw bad('it does not say it is one');
  if (doc.format > BACKUP_FORMAT || !own && Number(doc.brain) > store.FORMAT) throw fail('That backup was made by a newer Memtry than this one. Nothing was changed. Run memtry update, then try again.');
  const seen = new Set(), files = [];
  for (const f of doc.files) {
    if (!f || !okPath(f.path)) throw bad(`it holds a file that does not belong in a brain: ${String(f?.path).slice(0, 80)}`);
    if (seen.has(f.path.toLowerCase())) throw bad(`${f.path} is in it twice`);
    seen.add(f.path.toLowerCase());
    const bytes = typeof f.data === 'string' ? Buffer.from(f.data, 'base64') : null;
    if (!bytes || bytes.length !== f.size || sha(bytes) !== f.sha256) throw bad(`${f.path} is not what was saved`);
    files.push({ path: f.path, bytes });
  }
  if (doc.sum !== sumOf(doc.files)) throw bad('its list of files was changed');
  const get = (p) => files.find((f) => f.path === p)?.bytes.toString('utf8');
  let b; try { b = JSON.parse(get('brain.json')); } catch { throw bad('its settings are missing'); }
  if (!b || typeof b !== 'object' || !own && Number(b.version) > store.FORMAT) throw Number(b?.version) > store.FORMAT ? fail('That backup was made by a newer Memtry than this one. Nothing was changed. Run memtry update, then try again.') : bad('its settings are missing');
  if (!files.some((f) => f.path.startsWith('repos/you/'))) throw bad('it has no notes about you');
  const repos = new Set(files.filter((f) => f.path.startsWith('repos/')).map((f) => f.path.split('/')[1]));
  const memories = files.filter((f) => /^repos\/[^/]+\/context\.md$/.test(f.path)).reduce((t, f) => t + (f.bytes.toString('utf8').match(/<!--\s*m:/g) ?? []).length, 0);
  return { made: String(doc.made ?? ''), brain: Number(b.version) || store.FORMAT, files, repos: repos.size, memories };
}

const CARRY = ['app', 'connect']; // this computer's own: the copy agents start, and what connecting changed
const EMPTY = new Set([...CARRY, '.lock', 'index.json', 'state']);
/**
 * Puts a backup in the place of the brain. Everything is checked and written beside the brain first; only then do the two change places.
 * A brain that was there is kept next to it. → {repos, memories, made, aside}
 */
export function restore(file, { replace = false } = {}) {
  const doc = read(file), home = store.home();
  const had = store.exists();
  if (had && !replace) throw fail('There is a brain here already. Nothing was changed.', 409);
  const fresh = `${home}.restoring-${process.pid}`;
  const go = () => {
    fs.rmSync(fresh, { recursive: true, force: true });
    try {
      for (const f of doc.files) {
        const to = path.join(fresh, ...f.path.split('/'));
        if (!path.resolve(to).startsWith(path.resolve(fresh) + path.sep)) throw fail('That file is not a whole Memtry backup. Nothing was changed.');
        fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 });
        fs.writeFileSync(to, f.bytes, { mode: 0o600 });
      }
      const there = fs.existsSync(home);
      if (there) {
        for (const d of CARRY) if (fs.existsSync(path.join(home, d))) fs.cpSync(path.join(home, d), path.join(fresh, d), { recursive: true });
        try { // a secret that is in this computer's keychain keeps its name
          const mine = JSON.parse(fs.readFileSync(path.join(home, 'vault.json'), 'utf8')), theirs = (() => { try { return JSON.parse(fs.readFileSync(path.join(fresh, 'vault.json'), 'utf8')); } catch { return {}; } })();
          fs.writeFileSync(path.join(fresh, 'vault.json'), JSON.stringify({ ...theirs, ...mine }, null, 2) + '\n', { mode: 0o600 });
        } catch {}
      }
      let aside = null;
      if (there) {
        for (let i = 1; ; i++) { aside = `${home}.replaced-${today()}${i > 1 ? `-${i}` : ''}`; if (!fs.existsSync(aside)) break; }
        fs.renameSync(home, aside);
      } else fs.mkdirSync(path.dirname(home), { recursive: true });
      try { fs.renameSync(fresh, home); } catch (e) { if (aside) fs.renameSync(aside, home); throw e; }
      if (aside) {
        try { fs.unlinkSync(path.join(aside, '.lock')); } catch {}
        if (!had && fs.readdirSync(aside).every((n) => EMPTY.has(n))) { fs.rmSync(aside, { recursive: true, force: true }); aside = null; } // there was no brain in it, only Memtry's own copy
      }
      return aside;
    } finally { fs.rmSync(fresh, { recursive: true, force: true }); }
  };
  const aside = had ? store.withLock(go) : go();
  return { repos: doc.repos, memories: doc.memories, made: doc.made, aside };
}
