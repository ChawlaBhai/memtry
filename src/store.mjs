// The brain on disk. Everything that changes a brain goes through write(): one lock, one commit, one journal.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { createRequire } from 'node:module';
import { findSecrets, buildIndex, mask, visible } from './text.mjs';
import * as md from './md.mjs';
import * as play from './playfile.mjs';

const lazy = createRequire(import.meta.url); // loaded only when needed: hooks start many times a day
const INDEX_VERSION = 10;

export const home = () => path.resolve(process.env.MEMTRY_HOME || path.join(os.homedir(), '.memtry'));
const at = (...p) => path.join(home(), ...p);
/** The agent session this process works for, when it is known, goes into the history and the traces. `wait`: how long to wait for another writer, in ms. */
export const origin = { session: '', wait: 30_000, device: '' }; // device: the other computer a change came from, when it did
/** The environment for git: without what points it at another repo. A shell inside a git hook has GIT_DIR set, and then every git command goes there. */
export const gitEnv = (more) => ({ ...Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GIT_/i.test(k) || /^GIT_(?:SSH|SSH_COMMAND|SSH_VARIANT|ASKPASS|CONFIG_GLOBAL|CONFIG_NOSYSTEM|SSL_\w+|PROXY_\w+|HTTP_\w+|EXEC_PATH)$/i.test(k))), GIT_TERMINAL_PROMPT: '0', ...more });
export const nowIso = () => new Date().toISOString();

/** An error whose message is meant for the person. */
export const fail = (message, status = 400) => Object.assign(new Error(message), { status, expected: true });

// ------------------------------------------------------------------ small file helpers

const { isUtf8 } = createRequire(import.meta.url)('node:buffer');
const readText = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch (e) { if (e.code === 'ENOENT' || e.code === 'ENOTDIR') return null; throw e; } };
/** The same for a file that another process may be replacing this very moment. */
const readNow = (p) => { let t = readText(p); for (let i = 0; t === null && i < 3 && !held; i++) { sleep(1); t = readText(p); } return t; };
const readJson = (p, fallback = null) => { try { return JSON.parse(fs.readFileSync(p, 'utf8').replace(/^\ufeff/, '')); } catch { return fallback; } };
const sleep = (ms) => Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };

function rename(a, b) {
  for (let i = 0; ; i++) {
    try { return fs.renameSync(a, b); } catch (e) {
      if (i > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code) || process.platform !== 'win32') throw e;
      sleep(15); // Windows: someone is reading it
    }
  }
}
function put(p, data, sync = true) {
  const fd = fs.openSync(p, 'w', 0o600);
  try { fs.writeFileSync(fd, data); if (sync) fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
}
/** Whole file or nothing. For Memtry's own small state files; brain content goes through write(). */
export function writeAtomic(p, data, { sync = false } = {}) {
  const rel = path.relative(home(), p);
  if (!rel.startsWith('..') && !path.isAbsolute(rel) && !OWN.test(rel)) mustWrite();
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  const tmp = `${p}.${process.pid}-${randomBytes(3).toString('hex')}.tmp`;
  try { put(tmp, data, sync); rename(tmp, p); } catch (e) { try { fs.unlinkSync(tmp); } catch {} throw e; }
}
/** Every string inside, with secrets hidden. */
export function maskDeep(v) {
  if (typeof v === 'string') return mask(v);
  if (Array.isArray(v)) return v.map(maskDeep);
  if (v && typeof v === 'object') return Object.fromEntries(Object.entries(v).map(([k, x]) => [k, maskDeep(x)]));
  return v;
}

// ------------------------------------------------------------------ the lock

let held = 0, token = null;
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
function abandoned(file) {
  let st;
  try { st = fs.statSync(file); } catch { return false; }
  const age = Date.now() - st.mtimeMs;
  const o = readJson(file);
  if (!o) return age > 5000;
  if (o.host !== os.hostname()) return age > (alive(o.pid) ? 120_000 : 8000); // the same computer under a new name, or another one on a shared disk
  if (!alive(o.pid)) return true;
  if (age < 60_000) return false;
  // Old, yet the number is in use: another program may have been given it since
  if (process.platform === 'win32') return age > 600_000;
  try { return !/node|memtry|bun|deno/i.test(lazy('node:child_process').execFileSync('ps', ['-o', 'command=', '-p', String(o.pid)], { encoding: 'utf8' })); } catch { return true; }
}
function claim(file, body) {
  const tmp = `${file}.${process.pid}-${randomBytes(3).toString('hex')}`;
  fs.writeFileSync(tmp, body, { mode: 0o600 });
  try { fs.linkSync(tmp, file); return true; } catch (e) {
    if (e.code === 'EEXIST') return false;
    try { fs.writeFileSync(file, body, { flag: 'wx', mode: 0o600 }); return true; } catch (x) { if (x.code === 'EEXIST') return false; throw x; } // disks without hard links
  } finally { try { fs.unlinkSync(tmp); } catch {} }
}
/** Run fn while no other process can write. Safe to nest. */
export function withLock(fn, { wait = origin.wait } = {}) {
  if (held) { held++; try { return fn(); } finally { held--; } }
  const file = at('.lock');
  fs.mkdirSync(home(), { recursive: true, mode: 0o700 });
  token = randomBytes(8).toString('hex');
  const body = JSON.stringify({ pid: process.pid, host: os.hostname(), token });
  const until = Date.now() + wait;
  while (!claim(file, body)) {
    if (abandoned(file)) {
      // Only one process may clear it, and it looks again before it does
      const guard = file + '.clear';
      if (claim(guard, body)) { try { if (abandoned(file)) fs.unlinkSync(file); } catch {} finally { try { fs.unlinkSync(guard); } catch {} } continue; }
      try { if (Date.now() - fs.statSync(guard).mtimeMs > 10_000) fs.unlinkSync(guard); } catch {}
    }
    if (Date.now() > until) throw new Error('Another agent is still writing to the brain. Try again in a moment. If this keeps happening, run: memtry doctor');
    sleep(4 + Math.random() * 20);
  }
  held = 1;
  try { return fn(); } finally {
    held = 0;
    if (readJson(file)?.token === token) try { fs.unlinkSync(file); } catch {}
  }
}
const stillMine = () => { if (readJson(at('.lock'))?.token !== token) throw new Error('Lost the write lock. Nothing was changed; try again.'); };

// ------------------------------------------------------------------ open, repos

/** The brain format this Memtry reads and writes. A brain marked newer is only read. */
export const FORMAT = 2;
const DEFAULTS = { version: FORMAT, created: '', settings: { budget: 600, opening: 600, now: true } };
/** The format the brain on disk says it has. Asked before every write, so the answer is kept until the file changes. */
let format = null;
export const formatOf = () => {
  const sig = `${home()}|${statSig(at('brain.json'))}`;
  if (format?.sig !== sig) { const v = Number(readJson(at('brain.json'))?.version); format = { sig, v: Number.isFinite(v) && v > 0 ? v : FORMAT }; }
  return format.v;
};
export const canWrite = () => formatOf() <= FORMAT;
/** What belongs to this computer's Memtry and not to the brain: its own copy, what connecting changed, the sync folder, the search index, traces. */
const OWN = /^(?:app|connect|sync|state)(?:[\\/]|$)|^index\.json$|^\.lock/;
/** Before anything is written into the brain: a brain marked newer than this Memtry knows is only read. */
export const mustWrite = () => { if (!canWrite()) throw fail(TOO_NEW); };
export const TOO_NEW = 'This brain was written by a newer Memtry than this one, so it is only read here. Nothing was changed. Run memtry update';
export const exists = () => fs.existsSync(at('brain.json')) || fs.existsSync(at('repos'));

/** Make sure the brain is there and whole; returns {home, version, created, settings}. */
export function open() {
  const b = readJson(at('brain.json'));
  if (!b || !fs.existsSync(at('repos', 'you'))) {
    withLock(() => {
      if (!readJson(at('brain.json'))) {
        const was = readText(at('brain.json')), kept = at(`brain.broken-${Date.now()}.json`);
        if (was?.trim()) { fs.renameSync(at('brain.json'), kept); damage({ kind: 'settings', path: kept }); }
        else if (fs.existsSync(at('repos', 'you'))) damage({ kind: 'settings', path: null }); // gone, with a brain around it
        const lived = fs.existsSync(at('repos', 'you')); // a brain that was in use is not asked to set up again
        writeAtomic(at('brain.json'), JSON.stringify({ ...DEFAULTS, created: nowIso(), ...(lived ? { settings: { ...DEFAULTS.settings, ready: true } } : {}) }, null, 2) + '\n', { sync: true });
      }
      if (!fs.existsSync(at('repos', 'you'))) createRepo({ slug: 'you', name: 'You', kind: 'you', about: 'Who you are, how you like to work, and rules for every agent.' }, { by: 'memtry', why: 'start' });
    });
  } else if (!held && fs.existsSync(at('history', 'pending.json')) && canWrite()) withLock(recover);
  const now = readJson(at('brain.json')) ?? DEFAULTS;
  return { home: home(), version: now.version ?? 2, created: now.created ?? '', settings: { ...DEFAULTS.settings, ...now.settings } };
}
export function updateSettings(patch) {
  open(); mustWrite();
  withLock(() => { const b = readJson(at('brain.json')) ?? DEFAULTS; writeAtomic(at('brain.json'), JSON.stringify({ ...b, settings: { ...b.settings, ...maskDeep(patch) } }, null, 2) + '\n', { sync: true }); });
  return open().settings;
}

export function slugify(name) {
  const s = String(name ?? '').normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '-').replace(/^-+|-+$/g, '').slice(0, 60).replace(/-+$/, '');
  return !s ? 'untitled' : /^(con|prn|aux|nul|com\d|lpt\d)$/.test(s) ? `${s}-repo` : s;
}
const okSlug = (s) => typeof s === 'string' && s === slugify(s);
const needSlug = (s) => { if (!okSlug(s)) throw new Error(`"${s}" is not a repo name Memtry can use.`); return s; };
const okDoc = (n) => typeof n === 'string' && /^[^/\\:*?"<>|\0]{1,120}\.md$/i.test(n) && !n.startsWith('.');

function slugs() {
  let list = [];
  try { list = fs.readdirSync(at('repos'), { withFileTypes: true }); } catch { return []; }
  return list.filter((d) => !d.name.startsWith('.') && (d.isDirectory() || d.isSymbolicLink())).map((d) => d.name).sort();
}
function meta(slug) {
  const j = readJson(at('repos', slug, 'repo.json')) ?? {};
  const list = (v) => (Array.isArray(v) ? v.filter((x) => typeof x === 'string') : []);
  const r = { ...j, slug, name: String(j.name || slug), kind: ['you', 'project', 'topic'].includes(j.kind) ? j.kind : slug === 'you' ? 'you' : 'project', about: String(j.about ?? ''), paths: list(j.paths), aliases: list(j.aliases), created: j.created ?? '', updated: j.updated ?? '' };
  if (!r.borrowed) delete r.borrowed;
  return r;
}
/** Every repo with how much it holds. */
export function repos() {
  return brainIndex().map((s) => ({ ...s.repo, count: s.items.filter((x) => x.y === 'm').length }));
}
export const SPECIAL = ['context.md', 'highlights.md', 'changelog.md', 'now.md'];
/** Written by code for people to read: not in the index, the history or sync. */
const LOOSE = ['changelog.md', 'now.md'];
export function repo(slug) {
  if (!okSlug(slug) || !(fs.existsSync(at('repos', slug, 'repo.json')) || fs.existsSync(at('repos', slug, 'context.md')))) return null;
  const doc = md.parse(readNow(at('repos', slug, 'context.md')) ?? '', slug);
  const context = [];
  for (const m of md.items(doc)) {
    let g = context.find((x) => x.heading === m.heading);
    if (!g) context.push((g = { heading: m.heading, items: [] }));
    g.items.push({ ...m, text: mask(m.text), ...(m.was ? { was: { ...m.was, text: mask(m.was.text) } } : {}) });
  }
  const files = md.items(md.parse(readText(at('repos', slug, 'highlights.md')) ?? '', slug, 'f')).map((f) => ({ ...maskDeep(f), exists: fileExists(f.path) }));
  const docs = fs.readdirSync(at('repos', slug)).filter((n) => okDoc(n) && !SPECIAL.includes(n)).sort();
  return { ...meta(slug), context, files, docs, count: context.reduce((n, g) => n + g.items.length, 0) };
}
export const expand = (p) => (String(p).startsWith('~/') ? path.join(os.homedir(), String(p).slice(2)) : String(p));
/** true/false for a path on this computer; links count as there. */
export function fileExists(p) {
  if (!p) return false;
  if (/^[a-z][a-z0-9+.-]+:/i.test(p) && !/^[a-z]:\\/i.test(p)) return true;
  try { fs.statSync(expand(p)); return true; } catch (e) { return e.code === 'EACCES' || e.code === 'EPERM'; } // what may not be opened is not missing
}
export function readDoc(slug, name) {
  needSlug(slug);
  if (!okDoc(name)) throw new Error(`"${name}" is not a note in this repo. Notes end in .md.`);
  const t = readText(at('repos', slug, name));
  return t === null ? null : mask(t);
}
export function createRepo({ slug, name, kind = 'project', about = '', paths = [], aliases = [], ...more }, { by = 'you', why = '' } = {}) {
  name = mask(md.clean(name || slug, 120));
  if (slug && mask(slug) !== slug) slug = slugify(name);
  if (!name) throw fail('A repo needs a name.');
  return withLock(() => {
    let s = slug ? needSlug(slug) : slugify(name);
    for (let n = 2; fs.existsSync(at('repos', s)); n++) {
      if (slug || meta(s).name.toLowerCase() === name.toLowerCase()) {
        const old = meta(s);
        updateRepo(s, { about: old.about || about, paths: [...new Set([...old.paths, ...paths])], aliases: [...new Set([...old.aliases, ...aliases])] }, { by, why });
        return repo(s);
      }
      s = `${slugify(name)}-${n}`;
    }
    write([{ op: 'repo', slug: s, patch: { ...more, name, kind, about: md.clean(about), paths, aliases, created: md.today() } }], { by, why: why || `new repo ${name}` });
    return repo(s);
  });
}
export function updateRepo(slug, patch, { by = 'you', why = '' } = {}) {
  needSlug(slug);
  if (!fs.existsSync(at('repos', slug))) throw fail(`There is no repo called "${slug}".`, 404);
  const p = { ...patch };
  delete p.slug; delete p.count;
  if (p.name !== undefined && !(p.name = mask(md.clean(p.name, 120)))) throw fail('A repo needs a name.');
  if (p.about !== undefined) p.about = md.clean(p.about);
  const now = meta(slug);
  if (!Object.keys(p).some((k) => JSON.stringify(p[k]) !== JSON.stringify(now[k]))) return repo(slug);
  write([{ op: 'repo', slug, patch: p }], { by, why: why || `details of ${now.name}` });
  return repo(slug);
}

// ------------------------------------------------------------------ index (a cache; always checked against the files)

let cache = null; // {home, sig, segs}
const statSig = (p) => { try { const s = fs.statSync(p); return `${s.mtimeMs}:${s.size}:${s.ino}`; } catch { return ''; } };
const ASIDE = /^\.(.+)\.[0-9a-f]{10}\.prev\.tmp$/;
function repoSig(slug) {
  let names = [];
  for (let i = 0; i < 40; i++) { // for an instant a file may be on its way to its place
    try { names = fs.readdirSync(at('repos', slug)); } catch { break; }
    if (held || !names.some((n) => ASIDE.test(n) && !names.includes(ASIDE.exec(n)[1]))) break;
    sleep(2);
  }
  return names.filter((n) => !LOOSE.includes(n) && (n === 'repo.json' || okDoc(n))).sort().map((n) => `${n}=${statSig(at('repos', slug, n))}`).join('|');
}
function buildSegment(slug, sig) {
  const items = [];
  const ctx = md.parse(readNow(at('repos', slug, 'context.md')) ?? '', slug);
  for (const m of md.items(ctx)) {
    const x = { y: 'm', id: m.id, t: mask(m.text), k: m.kind, s: m.src, b: m.by, a: m.at, h: m.heading };
    if (m.tags.length) x.g = m.tags;
    if (m.disputed) x.d = m.disputed;
    if (m.supersedes) x.w = m.supersedes;
    if (m.was) x.o = { text: mask(m.was.text), at: m.was.at };
    if (m.n) x.n = m.n;
    if (m.link) x.l = m.link;
    items.push(x);
  }
  for (const f of md.items(md.parse(readText(at('repos', slug, 'highlights.md')) ?? '', slug, 'f'))) items.push({ y: 'f', id: f.id, p: mask(f.path), t: mask(f.what), u: mask(f.when), k: f.type, a: f.at });
  const note = (name, doc) => md.prose(doc).forEach((p, i) => items.push({ y: 'n', id: `${name}:${i}`, p: name, t: mask(p.text), h: p.heading, k: 'note', a: '' }));
  note('context.md', ctx);
  let names = [], book;
  try { names = fs.readdirSync(at('repos', slug)); } catch {}
  if (names.includes(play.NAME)) { // line by line, so that one command can be found and judged by itself
    const o = play.parse(readText(at('repos', slug, play.NAME)), slug);
    book = { read: o.read, heads: o.heads };
    for (const x of o.lines) items.push({ y: 'p', id: x.id, t: mask(x.text), k: x.sec, b: x.by, a: x.at, h: play.SECTIONS.find((s) => s.key === x.sec).title, ...(x.from ? { f: x.from } : {}) });
    for (const [k, t] of o.loose) if (t.trim()) items.push({ y: 'n', id: `${play.NAME}:${k}`, p: play.NAME, t: mask(t.replace(/\s+/g, ' ').trim()), h: '', k: 'note', a: '' });
  }
  for (const n of names) if (okDoc(n) && !SPECIAL.includes(n) && n !== play.NAME) {
    const doc = md.parse((readText(at('repos', slug, n)) ?? '').slice(0, 400_000), slug);
    note(n, { nodes: doc.nodes.map((x) => (x.t === 'i' ? { t: 'raw', s: `\n\n${x.item.text}\n\n` } : x)) });
  }
  const idx = buildIndex(items.map((x) => ({ id: x.id, text: x.y === 'f' ? `${x.t} ${x.u} ${path.basename(x.p)}` : x.t, extra: [x.h, ...(x.g ?? []), x.y === 'f' ? x.p.split(/[\\/]/).slice(-4).join(' ') : ''].filter(Boolean).join(' ') })));
  return { slug, sig, repo: meta(slug), items, ...(book ? { book } : {}), ...idx };
}
/** What was asked in a project goes with the project. */
const forgetNow = (slug) => { try { fs.rmSync(at('state', 'now', slug), { recursive: true, force: true }); } catch {} };
/** One part per repo, fresh: {slug, repo, items, ids, lens, terms, total}. */
export function brainIndex() {
  const file = at('index.json'), fsig = statSig(file);
  if (!cache || cache.home !== home() || cache.sig !== fsig) {
    const j = fsig ? readJson(file) : null;
    cache = { home: home(), sig: fsig, segs: new Map(j?.v === INDEX_VERSION && Array.isArray(j.segs) ? j.segs.map((s) => [s.slug, s]) : []) };
  }
  let changed = false;
  const list = slugs(), out = [];
  for (const slug of cache.segs.keys()) if (!list.includes(slug)) { cache.segs.delete(slug); changed = true; if (okSlug(slug) && !fs.existsSync(at('repos', slug))) forgetNow(slug); }
  for (const slug of list) {
    if (!okSlug(slug)) continue;
    const sig = repoSig(slug);
    if (!/(^|\|)(repo\.json|context\.md)=/.test(sig)) { if (cache.segs.delete(slug)) changed = true; continue; }
    let seg = cache.segs.get(slug);
    if (!seg || seg.sig !== sig) { cache.segs.set(slug, (seg = buildSegment(slug, sig))); changed = true; }
    out.push(seg);
  }
  if (changed) {
    try { writeAtomic(file, JSON.stringify({ v: INDEX_VERSION, segs: [...cache.segs.values()] })); cache.sig = statSig(file); } catch {}
  }
  return out;
}
export const toMemory = (seg, x) => {
  const m = { id: x.id, text: x.t, repo: seg.slug, heading: x.h ?? '', kind: x.k, src: x.s, by: x.b, at: x.a, tags: x.g ?? [] };
  if (x.d) m.disputed = x.d;
  if (x.w) m.supersedes = x.w;
  if (x.o) m.was = x.o;
  if (x.n) m.n = x.n;
  if (x.l) m.link = x.l;
  return m;
};
export function memory(id) {
  for (const seg of brainIndex()) { const x = seg.items.find((i) => i.y === 'm' && i.id === id); if (x) return toMemory(seg, x); }
  return null;
}

// ------------------------------------------------------------------ versions

const sha = (s) => createHash('sha256').update(s).digest('hex').slice(0, 40);
const objPath = (h) => at('history', 'objects', h.slice(0, 2), h.slice(2));
function putObject(text, prev) {
  const h = sha(text);
  if (fs.existsSync(objPath(h))) return { h, depth: prev?.h === h ? prev.depth : 0 };
  let body = { f: text }, depth = 0;
  if (prev?.h && prev.depth < 24) {
    const before = getObject(prev.h);
    if (before !== null) {
      const a = before.split('\n'), b = text.split('\n');
      let s = 0, e = 0;
      while (s < a.length && s < b.length && a[s] === b[s]) s++;
      while (e < a.length - s && e < b.length - s && a[a.length - 1 - e] === b[b.length - 1 - e]) e++;
      const mid = b.slice(s, b.length - e).join('\n');
      if (mid.length < text.length * 0.5) { depth = prev.depth + 1; body = { b: prev.h, s, r: a.length - s - e, n: b.length - s - e, t: mid }; }
    }
  }
  writeAtomic(objPath(h), lazy('node:zlib').gzipSync(JSON.stringify(body)));
  return { h, depth };
}
/** The text of an old version, or null when it is missing or damaged. */
export function getObject(h) {
  if (!/^[0-9a-f]{40}$/.test(h ?? '')) return null;
  const chain = [];
  let text = null;
  for (let x = h, i = 0; i < 200; i++) {
    let o;
    try { o = JSON.parse(lazy('node:zlib').gunzipSync(fs.readFileSync(objPath(x))).toString('utf8')); } catch { return null; }
    if (o.f !== undefined) { text = o.f; break; }
    chain.push(o); x = o.b;
  }
  if (text === null) return null;
  for (const o of chain.reverse()) { const l = text.split('\n'); l.splice(o.s, o.r, ...(o.n ? o.t.split('\n') : [])); text = l.join('\n'); }
  return sha(text) === h ? text : null;
}
const headFile = () => at('history', 'head.json');
function loadHead() {
  const h = readJson(headFile());
  if (h && typeof h === 'object') return h;
  const out = {}; // lost: work it out again from the log
  for (const c of commits()) for (const f of c.files ?? []) out[f.path] = f.after ? { h: f.after, depth: 99, sig: '' } : undefined;
  return out;
}
/** All commits, oldest first. Broken lines are skipped. */
let logCache = null;
export function commits() {
  const p = at('history', 'log.jsonl'), sig = `${p}|${statSig(p)}`;
  if (logCache?.sig !== sig) logCache = { sig, list: (readText(p) ?? '').split('\n').flatMap((l) => { try { const c = l && JSON.parse(l); return c?.id ? [c] : []; } catch { return []; } }) };
  return logCache.list;
}
export function appendLine(file, obj) {
  const p = at(file);
  fs.mkdirSync(path.dirname(p), { recursive: true, mode: 0o700 });
  let lead = '';
  try { const fd = fs.openSync(p, 'r'); try { const n = fs.fstatSync(fd).size; if (n) { const b = Buffer.alloc(1); fs.readSync(fd, b, 0, 1, n - 1); if (b[0] !== 10) lead = '\n'; } } finally { fs.closeSync(fd); } } catch {}
  fs.appendFileSync(p, `${lead}${JSON.stringify(obj)}\n`, { mode: 0o600 });
}

/** What changed between two versions of a file, memory by memory. */
export function diffItems(rel, before, after) {
  const [, slug, name] = rel.split('/');
  const what = name === 'context.md' ? 'm' : name === 'highlights.md' ? 'f' : null;
  if (!what) return [];
  const a = new Map(md.items(md.parse(before ?? '', slug, what)).map((x) => [x.id, x]));
  const b = new Map(md.items(md.parse(after ?? '', slug, what)).map((x) => [x.id, x]));
  const say = (x) => (what === 'm' ? x.text : `${x.path} ${x.what}`.trim());
  const out = [];
  for (const [id, x] of b) {
    const old = a.get(id);
    if (!old) out.push({ op: 'add', what, id, repo: slug, text: say(x), item: x });
    else if (JSON.stringify({ ...old, at: old.at || x.at }) !== JSON.stringify(x)) out.push({ op: 'edit', what, id, repo: slug, text: say(x), was: say(old), item: x, old });
  }
  for (const [id, x] of a) if (!b.has(id)) out.push({ op: 'remove', what, id, repo: slug, text: say(x), old: x });
  return out;
}

function recover() {
  const file = at('history', 'pending.json');
  const p = readJson(file);
  if (!p) return;
  for (const f of p.files) {
    const target = at(f.path);
    const aside = f.raw && path.join(path.dirname(real(target)), `.${path.basename(real(target))}.${p.entry.id}.prev.tmp`);
    if (aside && fs.existsSync(aside)) { // stopped between putting the old one aside and the new one in its place
      if (!fs.existsSync(real(target)) && f.tmp) rename(aside, real(target));
      else { if (rawSha(aside) !== f.raw) stray(f.path, aside, null); fs.unlinkSync(aside); }
    }
    if (f.tmp === null) { if (f.raw === rawSha(target)) try { fs.unlinkSync(target); } catch {} continue; }
    const tmp = path.join(path.dirname(real(target)), f.tmp);
    if (!fs.existsSync(tmp)) continue; // that one made it
    if (rawSha(target) === f.raw) rename(tmp, real(target));
    else fs.unlinkSync(tmp); // edited by hand since; the person's version stays
  }
  finish(p);
}
const notUtf8 = (p) => { try { return !isUtf8(fs.readFileSync(p)); } catch { return false; } };
/** Some editors empty a file before they fill it. An empty file that held something a moment ago gets a second look. */
function settled(rel) {
  let t = readText(at(rel));
  for (let i = 0; t === '' && i < 4 && loadHead()[rel]?.h; i++) { sleep(15); t = readText(at(rel)); }
  return t;
}
const rawSha = (p) => { const t = readText(p); return t === null ? null : sha(t); };
function finish(p) {
  const last = commits().slice(-5);
  if (!last.some((c) => c.id === p.entry.id)) appendLine('history/log.jsonl', p.entry);
  const head = loadHead();
  for (const f of p.files) { if (f.h) head[f.path] = { h: f.h, depth: f.depth, sig: f.sig ?? statSig(at(f.path)) }; else delete head[f.path]; }
  writeAtomic(headFile(), JSON.stringify(head));
  try { fs.unlinkSync(at('history', 'pending.json')); } catch {}
}
/** A version somebody saved that is in no file any more: into the history, where it can be found. */
function stray(rel, file, was) {
  if (notUtf8(file)) return;
  const text = mask(readText(file)), items = diffItems(rel, was ? getObject(was) : null, text).slice(0, 100);
  appendLine('history/log.jsonl', { id: createHash('sha256').update(randomBytes(16)).digest('hex').slice(0, 10), at: nowIso(), by: 'you', why: 'edited by hand, and saved over a moment later', repos: [rel.split('/')[1]], files: [{ path: rel, before: was, after: putObject(text).h }], items: items.map(({ op, id, repo: r, text: t }) => ({ op, id, repo: r, text: t.slice(0, 200) })), count: items.length });
}
function commitFiles(list, { by, why, more = {} }) {
  // list: [{path, before, after, onDisk?}]  onDisk: the change is already in the file, only record it
  const head = loadHead();
  const id = createHash('sha256').update(randomBytes(16)).digest('hex').slice(0, 10);
  const files = [], changed = [];
  for (const f of list) {
    const prev = head[f.path];
    const b = f.before === null ? null : mask(f.before), a = f.after === null ? null : mask(f.after);
    const bo = b === null ? null : putObject(b, prev);
    const ao = a === null ? null : putObject(a, bo ?? prev);
    files.push({ path: f.path, raw: f.before === null ? null : sha(f.before), h: ao?.h ?? null, depth: ao?.depth ?? 0, was: bo?.h ?? null, f });
    changed.push(...diffItems(f.path, b, a));
  }
  const entry = {
    id, at: nowIso(), by: String(by || 'you'), why: mask(String(why ?? '')).slice(0, 300), ...(origin.session ? { session: origin.session } : {}), ...(origin.device ? { device: origin.device } : {}), ...more,
    repos: [...new Set(list.map((f) => f.path.split('/')[1]))],
    files: files.map((f) => ({ path: f.path, before: f.was, after: f.h })),
    items: changed.slice(0, 100).map(({ op, what, id: i, repo: r, text, was }) => ({ op, id: i, repo: r, text: text.slice(0, 200), ...(was && was !== text ? { was: was.slice(0, 200) } : {}), ...(what === 'f' ? { file: true } : {}) })),
    count: changed.length,
  };
  const journal = { entry, files: files.map(({ path: p, raw, h, depth, f }) => ({ path: p, raw, h, depth, tmp: null, ...(f.sig ? { sig: f.sig } : {}) })) };
  if (!list[0]?.onDisk) {
    try {
      files.forEach((f, i) => {
        if (f.f.after === null) return;
        const target = real(at(f.path)), dir = path.dirname(target);
        fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
        tidy(dir, id);
        journal.files[i].tmp = `.${path.basename(target)}.${id}.tmp`;
        put(path.join(dir, journal.files[i].tmp), f.f.after);
        journal.files[i].sig = statSig(path.join(dir, journal.files[i].tmp)); // stays the same when it takes its place
      });
      stillMine();
    } catch (e) {
      journal.files.forEach((f) => { if (f.tmp) try { fs.unlinkSync(path.join(path.dirname(real(at(f.path))), f.tmp)); } catch {} });
      throw e;
    }
    writeAtomic(at('history', 'pending.json'), JSON.stringify(journal), { sync: true });
    if (process.env.MEMTRY_TEST_CRASH === 'journal') process.kill(process.pid, 'SIGKILL');
    // An editor may save at any moment. The file is kept by a second name while ours takes its place, and compared after:
    // when it isn't what we read, everything goes back and starts over from the person's version.
    const kept = [];
    let raced = false;
    for (const [i, f] of journal.files.entries()) {
      const target = real(at(f.path)), dir = path.dirname(target), prev = f.raw === null ? null : path.join(dir, `.${path.basename(target)}.${id}.prev.tmp`);
      const tmp = f.tmp && path.join(dir, f.tmp);
      if (rawSha(target) !== f.raw) raced = true;
      else {
        // Put aside whatever stands there this instant, then take the place without writing over anybody
        const k = { target, prev: null, before: files[i].f.before, ours: f.tmp ? sha(files[i].f.after) : null };
        kept.push(k);
        if (prev) try { rename(target, prev); k.prev = prev; } catch { raced = true; }
        if (process.env.MEMTRY_TEST_CRASH === 'gap') process.kill(process.pid, 'SIGKILL');
        if (!raced && tmp) try { fs.linkSync(tmp, target); fs.unlinkSync(tmp); } catch (e) { if (e.code === 'EEXIST') raced = true; else rename(tmp, target); } // a disk without hard links
        if (k.prev && rawSha(k.prev) !== f.raw) raced = true;
      }
      if (raced) break;
      if (process.env.MEMTRY_TEST_CRASH === 'half') process.kill(process.pid, 'SIGKILL');
    }
    if (raced) {
      // Two saves at once: what lies aside is in no file any more when somebody wrote again after it. The history takes it.
      kept.forEach((k, i) => { if (k.prev && ![k.ours, null].includes(rawSha(k.target)) && rawSha(k.prev) !== files[i].raw) stray(files[i].path, k.prev, files[i].was); });
      for (const k of kept) if ([k.ours, null].includes(rawSha(k.target))) { if (k.prev) rename(k.prev, k.target); else if (k.before !== null) put(k.target, k.before); else try { fs.unlinkSync(k.target); } catch {} }
      for (const f of journal.files) if (f.tmp) try { fs.unlinkSync(path.join(path.dirname(real(at(f.path))), f.tmp)); } catch {}
      try { fs.unlinkSync(at('history', 'pending.json')); } catch {}
    }
    for (const k of kept) if (k.prev) try { fs.unlinkSync(k.prev); } catch {}
    if (raced) throw RACED;
  }
  finish(journal);
  return { id, changed };
}
/** Files a killed process left in a folder. We hold the lock and recover() ran, so what a commit made is nobody's any more. → how many went */
function tidy(dir, now = '') {
  let count = 0, names = [];
  try { names = fs.readdirSync(dir); } catch {}
  for (const n of names) {
    const mine = /^\.(.+)\.([0-9a-f]{10})(\.prev)?\.tmp$/.exec(n), other = /\.(\d+)-[0-9a-f]{6}\.tmp$/.exec(n), f = path.join(dir, n);
    if (mine ? mine[2] === now : !other || alive(+other[1]) && Date.now() - (fs.statSync(f, { throwIfNoEntry: false })?.mtimeMs ?? 0) < 600_000) continue;
    try {
      const rel = `repos/${path.basename(dir)}/${mine?.[1]}`;
      if (mine?.[3] && path.dirname(dir) === at('repos') && okDoc(mine[1]) && !fs.existsSync(objPath(sha(mask(readText(f) ?? ''))))) stray(rel, f, null); // the only copy of what somebody typed
      fs.unlinkSync(f); count++;
    } catch {}
  }
  return count;
}
/** Clear what killed processes left anywhere in the brain. → how many files */
export function sweep() {
  open();
  if (!canWrite()) return 0;
  return withLock(() => {
    let count = 0;
    const walk = (d) => { count += tidy(d); for (const e of fs.readdirSync(d, { withFileTypes: true })) if (e.isDirectory() && !['app', 'sync', '.lock'].includes(e.name)) try { walk(path.join(d, e.name)); } catch {} };
    walk(home());
    try { for (const k of fs.readdirSync(at('state', 'now'))) if (k[0] !== '+' && okSlug(k) && !fs.existsSync(at('repos', k))) forgetNow(k); } catch {}
    return count;
  });
}
/** Something went wrong with the brain's own files that the person did not ask for. Kept in state/damage.jsonl, so that memtry and memtry doctor can say it. */
function damage(what) { try { appendLine('state/damage.jsonl', { at: nowIso(), ...what }); } catch {} }
export const damages = () => traces('damage');
/** Put changes the person made in their own editor into the history. */
export function noticeEdits(rels) {
  const every = (head) => slugs().filter(okSlug).flatMap((s) => fs.readdirSync(at('repos', s)).filter((n) => !LOOSE.includes(n) && (n === 'repo.json' || okDoc(n))).map((n) => `repos/${s}/${n}`)).concat(Object.keys(head));
  if (!canWrite()) return null; // a newer brain is only read; its own Memtry will notice
  if (!held) { // a look first, so that reading never waits for a writer
    const head = loadHead();
    if (!(rels ?? every(head)).some((rel) => (head[rel]?.sig ?? '') !== statSig(at(rel)))) return null;
  }
  return withLock(() => {
    recover();
    const head = loadHead(), list = [];
    rels ??= every(head);
    let touched = false;
    for (const rel of new Set(rels)) {
      const h = head[rel], sig = statSig(at(rel));
      if (h && h.sig === sig || !h && !sig) continue;
      if (notUtf8(at(rel))) continue; // its words would be damaged on the way; doctor names it
      const now = settled(rel);
      const before = h ? getObject(h.h) : null;
      if (now !== null && h && sha(mask(now)) === h.h) { h.sig = sig; touched = true; continue; }
      list.push({ path: rel, before, after: now, sig, onDisk: true }); // sig from before reading: what is saved a moment later counts as another edit
    }
    if (touched) writeAtomic(headFile(), JSON.stringify(head));
    if (!list.length) return null;
    const earlier = commits(), { id, changed } = commitFiles(list, { by: 'you', why: 'edited by hand' });
    for (const f of list) { // most of a file's notes gone at once is rarely meant: an editor that saved half a file, a disk that was full
      const [, slug, name] = f.path.split('/'), what = { 'context.md': 'm', 'highlights.md': 'f' }[name];
      if (!what || !f.before) continue;
      const had = md.items(md.parse(f.before, slug, what)).length, gone = changed.filter((c) => c.repo === slug && c.what === what && c.op === 'remove').map((c) => c.id), left = had - gone.length;
      if (gone.length >= 3 && gone.length * 2 >= had || gone.length >= 2 && left === 0) damage({ kind: 'notes', repo: slug, file: name, n: gone.length, ids: gone.slice(0, 300), commit: id, before: earlier.findLast((c) => c.repos?.includes(slug))?.id ?? null });
    }
    return id;
  });
}

// ------------------------------------------------------------------ write

export const newId = () => { let s = ''; while (s.length < 6) s += (randomBytes(1)[0] % 36).toString(36); return s; };

/**
 * The only way brain content changes. Everything in `changes` lands together or not at all.
 *   {op:'add', repo, memory:{text,heading?,kind?,src?,tags?,by?,at?,link?,disputed?,supersedes?,id?}}
 *   {op:'edit', id, repo?, patch}          patch.repo moves it
 *   {op:'remove', id, repo?}
 *   {op:'file', repo, file:{path,what,when?,type?,id?}}   same path: updated    {op:'unfile', repo, id}
 *   {op:'doc', repo, name, text}           text null deletes
 *   {op:'repo', slug, patch}               creates or changes repo.json         {op:'droprepo', slug}
 *   {op:'raw', path, text}                 whole file (history only)
 * Returns the commit id, or null when nothing was different. New ids are put on each change as `id`.
 */
export function write(changes, how) {
  const id = writeLocked(changes, how);
  if (id && how?.by !== 'sync') syncLater();
  return id;
}
/**
 * When the person gave a sync address, a change goes there by itself a little later. The write never waits for it:
 * a note is left, and one small process in the background does the rest. Many changes in a row make one sync.
 */
let started = 0; // one start per process is enough for a burst of changes
function syncLater() {
  if (process.env.MEMTRY_NO_AUTOSYNC) return;
  try {
    const s = readJson(at('state', 'sync.json'));
    if (!s?.address || s.manual) return;
    const due = at('state', 'sync-due'), runner = at('state', 'sync-runner');
    fs.writeFileSync(due, '', { mode: 0o600 });
    const pid = Number(readText(runner));
    if (pid > 0 && alive(pid) || Date.now() - started < 5000) return; // it will see the note
    started = Date.now();
    const bin = lazy('node:url').fileURLToPath(new URL('../bin/memtry.mjs', import.meta.url));
    lazy('node:child_process').spawn(process.execPath, [bin, 'sync-soon'], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, MEMTRY_HOME: home() } }).unref();
  } catch {}
}
function writeLocked(changes, how) {
  mustWrite();
  return withLock(() => {
    for (let i = 0; ; i++) {
      try { return writeOnce(changes, how); } catch (e) {
        if (e !== RACED || i > 60) throw e === RACED ? new Error('Another program keeps changing the same file. Nothing was changed; try again in a moment.') : e;
        sleep(3 + Math.random() * 15); // somebody saved the same file just now: take their version in and start over
      }
    }
  });
}
const RACED = new Error('raced');
function writeOnce(changes, { by = 'you', why = '', more, asIs = false } = {}) { // asIs: it stood in a file already (sync, undo), so its length is nobody's business now
  if (!Array.isArray(changes)) changes = [changes];
  by = mask(String(by)).replace(/\s+/g, ' ').slice(0, 60); why = mask(String(why));
  return withLock(() => {
    recover();
    const files = new Map(), docs = new Map();
    const load = (rel) => {
      if (!files.has(rel)) {
        if (notUtf8(at(rel))) throw fail(`${rel} is not saved as UTF-8 text, so Memtry leaves it alone. Open it in an editor and save it as UTF-8, then try again.`);
        noticeEdits([rel]); const t = settled(rel); files.set(rel, { before: t, after: t });
      }
      return files.get(rel);
    };
    const doc = (slug, what) => {
      const rel = `repos/${needSlug(slug)}/${what === 'm' ? 'context.md' : 'highlights.md'}`;
      if (!docs.has(rel)) {
        const f = load(rel);
        const title = what === 'm' ? `# ${metaNow(slug).name}\n\n` : `# Where things are\n\n`;
        docs.set(rel, { d: md.parse(f.after ?? title, slug, what), dirty: false });
      }
      return docs.get(rel);
    };
    const metaNow = (slug) => { const f = files.get(`repos/${slug}/repo.json`); if (f?.after) try { return { ...meta(slug), ...JSON.parse(f.after) }; } catch {} return meta(slug); };
    const need = (slug) => { needSlug(slug); if (!files.get(`repos/${slug}/repo.json`)?.after && !fs.existsSync(at('repos', slug))) throw fail(`There is no repo called "${slug}".`, 404); return slug; };
    const where = (c) => {
      if (c.repo && md.items(doc(c.repo, 'm').d).some((x) => x.id === c.id)) return c.repo;
      for (const [rel, x] of docs) if (rel.endsWith('context.md') && md.items(x.d).some((i) => i.id === c.id)) return rel.split('/')[1];
      const m = memory(c.id);
      if (!m || !md.items(doc(m.repo, 'm').d).some((x) => x.id === c.id)) throw fail(`There is no memory with the id ${c.id}. It may have been changed or removed already.`, 404);
      return m.repo;
    };
    const tidyMem = (m) => ({ ...m, text: md.clean(mask(md.clean(m.text, Infinity)), Infinity), kind: md.KINDS.includes(m.kind) ? m.kind : 'fact', src: md.SRCS.includes(m.src) ? m.src : 'said', by: mask(String(m.by || by)).slice(0, 60), at: m.at || md.today(), tags: (m.tags ?? []).map((t) => mask(md.clean(t, Infinity)).replace(/,/g, ' ')), ...(m.link ? { link: mask(String(m.link)).slice(0, 400) } : {}), lines: m.lines ? visible(mask(m.lines)).replace(/<!--|-->/g, '') : undefined });

    const fits = (text, max) => { if (!asIs && text) md.clean(text, max); };
    for (const c of changes) {
      if (c.op === 'add') {
        fits(c.memory.text); fits(c.memory.heading, 120);
        const o = doc(need(c.repo), 'm');
        const m = tidyMem(c.memory);
        if (!m.text) throw fail('There is nothing to remember in that.');
        const ids = o.ids ??= new Set(md.items(o.d).map((x) => x.id));
        m.id = c.memory.id && !ids.has(c.memory.id) && /^[a-zA-Z0-9]{3,20}$/.test(c.memory.id) ? c.memory.id : newId();
        while (ids.has(m.id)) m.id = newId();
        ids.add(m.id);
        m.repo = c.repo;
        m.heading = md.clean(mask(String(c.memory.heading || md.HEADING_FOR[m.kind])), Infinity).replace(/^#+\s*/, '') || 'Facts';
        md.addItem(o.d, m, m.heading);
        o.dirty = true; c.id = m.id;
      } else if (c.op === 'edit') {
        const slug = where(c), o = doc(slug, 'm');
        const old = md.items(o.d).find((x) => x.id === c.id);
        if (c.patch.text !== old.text) fits(c.patch.text);
        fits(c.patch.heading, 120);
        const next = { ...tidyMem({ ...old, ...c.patch, by: c.patch.by ?? old.by, at: c.patch.at ?? old.at }), id: old.id };
        if (!next.text) throw fail('A memory needs words. To remove it, use forget.');
        for (const k of ['disputed', 'supersedes', 'link', 'was']) if (!next[k]) delete next[k];
        const heading = c.patch.heading ? md.clean(mask(c.patch.heading), Infinity) : old.heading;
        if (c.patch.repo && c.patch.repo !== slug || heading !== old.heading) {
          md.dropItem(o.d, c.id); o.dirty = true;
          const to = doc(need(c.patch.repo ?? slug), 'm');
          md.addItem(to.d, next, heading || md.HEADING_FOR[next.kind]); to.dirty = true;
        } else { next.heading = old.heading; next.repo = slug; md.setItem(o.d, c.id, next); o.dirty = true; }
      } else if (c.op === 'remove') {
        const o = doc(where(c), 'm');
        md.dropItem(o.d, c.id); o.dirty = true;
      } else if (c.op === 'file') {
        const o = doc(need(c.repo), 'f');
        const given = c.file, known = [given.what, given.when, given.path].flatMap((t) => findSecrets(String(t ?? '')).map((x) => String(t).slice(x.start, x.end))).filter((x) => x.length > 4);
        // A password named in one field ("the password is ...") may stand bare in another, such as the file name
        const hide = (t) => mask(known.reduce((a, x) => a.replaceAll(x, '[hidden: secret]'), mask(String(t ?? ''))));
        const f = { type: 'file', ...given, what: hide(given.what), when: hide(given.when), path: hide(String(given.path ?? '').replace(/[\r\n]/g, '')).trim() };
        if (!f.path) throw fail('A file note needs a path.');
        f.what = md.clean(mask(md.clean(f.what, Infinity)), Infinity); f.when = md.clean(mask(md.clean(f.when, Infinity)), Infinity);
        const same = md.items(o.d).find((x) => x.id === f.id) ?? md.items(o.d).find((x) => x.path === f.path);
        f.id = same?.id ?? (/^[a-zA-Z0-9]{3,20}$/.test(f.id ?? '') ? f.id : newId());
        if (!f.at) f.at = md.today();
        if (same) md.setItem(o.d, same.id, { ...same, ...f, what: f.what || same.what, when: f.when || same.when });
        else md.addItem(o.d, f, { file: 'Files', media: 'Media', chat: 'Chats', link: 'Links' }[f.type] ?? 'Files');
        o.dirty = true; c.id = f.id;
      } else if (c.op === 'loose') { // paragraphs and headings between the memories (sync)
        const o = doc(need(c.repo), c.what);
        md.setLoose(o.d, { ...c, hide: mask }); o.dirty = true;
      } else if (c.op === 'unfile') {
        const o = doc(need(c.repo), 'f');
        if (md.dropItem(o.d, c.id)) o.dirty = true;
      } else if (c.op === 'doc') {
        need(c.repo);
        if (!okDoc(c.name) || LOOSE.includes(c.name)) throw new Error(`"${c.name}" can't be used as a note name.`);
        if (c.name === 'context.md' || c.name === 'highlights.md') docs.delete(`repos/${c.repo}/${c.name}`);
        load(`repos/${c.repo}/${c.name}`).after = c.text === null ? null : mask(String(c.text));
      } else if (c.op === 'repo') {
        const f = load(`repos/${needSlug(c.slug)}/repo.json`);
        const j = metaNow(c.slug);
        delete j.count;
        if (c.patch.about !== undefined && c.patch.about !== j.about && !c.patch.aboutFrom) delete j.aboutFrom; // the person's own words now
        f.after = JSON.stringify({ ...j, ...maskDeep(c.patch), slug: c.slug, updated: md.today() }, null, 2) + '\n';
      } else if (c.op === 'droprepo') {
        if (c.slug === 'you') throw fail('The "you" repo always stays.');
        need(c.slug);
        for (const n of fs.readdirSync(at('repos', c.slug))) if (n === 'repo.json' || okDoc(n) && !LOOSE.includes(n)) { docs.delete(`repos/${c.slug}/${n}`); load(`repos/${c.slug}/${n}`).after = null; }
      } else if (c.op === 'raw') {
        if (!/^repos\/[^/]+\/[^/]+$/.test(c.path) || !okSlug(c.path.split('/')[1])) throw new Error('That file is outside the brain.');
        load(c.path).after = c.text;
      } else throw new Error(`Unknown change "${c.op}".`);
    }
    for (const [rel, o] of docs) if (o.dirty) { md.markAll(o.d); files.get(rel).after = md.print(o.d); }
    const list = [...files].filter(([, f]) => f.before !== f.after).map(([p, f]) => ({ path: p, ...f }));
    if (!list.length) return null;
    for (const s of slugs()) tidy(at('repos', s));
    const { id, changed } = commitFiles(list, { by, why, more });
    note(list, changed, by, why);
    for (const c of changes) if (c.op === 'droprepo') { for (const n of LOOSE) try { fs.unlinkSync(at('repos', c.slug, n)); } catch {} try { fs.rmdirSync(at('repos', c.slug)); } catch {} forgetNow(c.slug); }
    brainIndex();
    return id;
  });
}
/** A line in the history for something that isn't in a file (an inbox item turned down). Returns its id. */
export function record({ by = 'you', why = '', repos: r = [], items = [], ...more }) {
  const id = randomBytes(5).toString('hex');
  mustWrite();
  withLock(() => appendLine('history/log.jsonl', maskDeep({ id, at: nowIso(), by, why, ...(origin.device ? { device: origin.device } : {}), ...more, repos: r, files: [], items, count: items.length })));
  return id;
}
function note(list, changed, by, why) {
  const stamp = `${md.today()} ${new Date().toTimeString().slice(0, 5)}`;
  for (const slug of new Set(list.map((f) => f.path.split('/')[1]))) {
    if (!fs.existsSync(at('repos', slug, 'repo.json')) && !fs.existsSync(at('repos', slug, 'context.md'))) continue;
    const mine = changed.filter((c) => c.repo === slug);
    const cut = (s) => (s.length > 160 ? s.slice(0, 157) + '...' : s);
    const verb = { add: 'saved', edit: 'changed', remove: 'removed' };
    const lines = !mine.length ? [why || 'updated'] : mine.length > 6 ? [`${mine.length} changes${why ? `: ${why}` : ''}`] : mine.map((c) => `${verb[c.op]} "${cut(c.text)}"`);
    const p = at('repos', slug, 'changelog.md');
    try { fs.appendFileSync(p, (fs.existsSync(p) ? '' : '# Changes\n\n') + lines.map((l) => `- ${stamp} ${by}: ${mask(l)}\n`).join(''), { mode: 0o600 }); } catch {}
  }
}

// ------------------------------------------------------------------ simple lists (inbox, queue)

/** inbox.jsonl, queue.jsonl, disputes.jsonl: read(), append(items), update(fn(items) → items). Secrets are hidden on the way in. */
export function jsonl(name) {
  if (!/^[a-z]+\.jsonl$/.test(name)) throw new Error(`Unknown list ${name}`);
  const read = () => (readText(at(name)) ?? '').split('\n').flatMap((l) => { try { const o = l.trim() && JSON.parse(l); return o ? [o] : []; } catch { return []; } });
  return {
    read,
    append: (items) => { mustWrite(); return withLock(() => { for (const i of items) appendLine(name, maskDeep(i)); }); },
    update: (fn) => withLock(() => { mustWrite(); const next = fn(read()); if (!Array.isArray(next)) return read(); writeAtomic(at(name), next.map((x) => JSON.stringify(maskDeep(x)) + '\n').join(''), { sync: true }); return next; }),
  };
}

// ------------------------------------------------------------------ what happened (local numbers, no texts)

/** One line in state/<name>.jsonl, trimmed when it grows past 2 MB. */
export function trace(name, obj) {
  try {
    const rel = `state/${name}.jsonl`, p = at(rel);
    let size = 0;
    try { size = fs.statSync(p).size; } catch {}
    if (size > 2_000_000) writeAtomic(p, readText(p).split('\n').slice(-4000).join('\n'));
    fs.mkdirSync(at('state'), { recursive: true, mode: 0o700 });
    fs.appendFileSync(p, JSON.stringify(maskDeep(obj)) + '\n', { mode: 0o600 });
  } catch {}
}
export const traces = (name) => (readText(at('state', `${name}.jsonl`)) ?? '').split('\n').flatMap((l) => { try { return l ? [JSON.parse(l)] : []; } catch { return []; } });
/** Brain files that aren't UTF-8 text. Memtry reads what it can and never writes to them. */
export const notText = () => slugs().filter(okSlug).flatMap((s) => fs.readdirSync(at('repos', s)).filter((n) => n === 'repo.json' || okDoc(n)).map((n) => `repos/${s}/${n}`)).filter((rel) => notUtf8(at(rel)));
/** The exact text of a brain file right now, or null. */
export const rawFile = (rel) => { if (!/^repos\/[^/]+\/[^/]+$/.test(rel) || rel.includes('..')) return null; return readNow(at(rel)); };
