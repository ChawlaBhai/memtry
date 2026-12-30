// Plugs Memtry into agents and takes it out again.
// Order of work: read, plan every change in memory, back up, write whole files at once, read back, or put all of it back.
import { RUN } from '../origin.mjs';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash, randomBytes } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { home, withLock, writeAtomic, traces } from '../store.mjs';
import { AGENTS, PARTS, appFile, isOurs, nodePath, unguard } from './agents.mjs';
import * as J from './jsonc.mjs';
import * as T from './toml.mjs';
import * as Y from './yaml.mjs';
import * as B from './block.mjs';

const OLD = ['memtry', 'memtry-cli', 'memtry-proxy']; // names version 1 used
const sha = (b) => createHash('sha256').update(b).digest('hex');
const dir = () => path.join(home(), 'connect');
const tilde = (p) => { const h = os.homedir(); return p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p; };
const loadState = () => { try { return { files: {}, edits: {}, agents: {}, dirs: [], ...JSON.parse(fs.readFileSync(path.join(dir(), 'state.json'), 'utf8')) }; } catch { return { files: {}, edits: {}, agents: {}, dirs: [] }; } };
const saveState = (s) => writeAtomic(path.join(dir(), 'state.json'), JSON.stringify({ v: 1, ...s }, null, 1) + '\n', { sync: true });
const agent = (id) => { const a = AGENTS.find((x) => x.id === id); if (!a) throw new Error(`Memtry does not know "${id}". It knows: ${AGENTS.map((x) => x.id).join(', ')}.`); return a; };
const WHAT = { mcp: 'the memory tools', instructions: 'instructions', hooks: 'hooks', command: 'the /memtry-onboarding command' };

/* ---------- files ---------- */

/** Where a path really is. A link is followed; a link to nowhere is refused. */
function realFile(p) {
  try { return fs.realpathSync(p); } catch { /* not there */ }
  try { if (fs.lstatSync(p).isSymbolicLink()) throw Object.assign(new Error(`${tilde(p)} is a link to a file that does not exist.`), { known: true }); } catch (e) { if (e.known) throw e; }
  let up = path.dirname(p), rest = [path.basename(p)];
  while (!fs.existsSync(up)) { rest.unshift(path.basename(up)); const next = path.dirname(up); if (next === up) break; up = next; }
  try { up = fs.realpathSync(up); } catch { /* root */ }
  return path.join(up, ...rest);
}
function readFile(real) {
  let bytes; try { bytes = fs.readFileSync(real); } catch (e) { if (e.code === 'ENOENT') return { existed: false, text: '', bytes: null, mode: 0o600 }; throw new Error(`Memtry can't read ${tilde(real)} (${e.code}). Nothing was changed.`); }
  const text = bytes.toString('utf8');
  if (!Buffer.from(text, 'utf8').equals(bytes)) throw new Error(`${tilde(real)} is not plain UTF-8 text, so Memtry left it alone.`);
  try { fs.accessSync(real, fs.constants.W_OK); } catch { throw new Error(`${tilde(real)} is read-only, so Memtry left it alone.`); }
  return { existed: true, text, bytes, mode: fs.statSync(real).mode & 0o777 };
}
/** Whole file or nothing, same permissions. Refuses when someone changed the file since we read it. */
function replaceFile(real, data, { mode, expect }) {
  fs.mkdirSync(path.dirname(real), { recursive: true });
  const tmp = path.join(path.dirname(real), `.${path.basename(real)}.memtry-${randomBytes(4).toString('hex')}`);
  try {
    const fd = fs.openSync(tmp, 'wx', mode);
    try { fs.writeFileSync(fd, data); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    if (process.platform !== 'win32') fs.chmodSync(tmp, mode);
    let now = null; try { now = sha(fs.readFileSync(real)); } catch { /* new */ }
    if (now !== expect) throw Object.assign(new Error(`${tilde(real)} was changed by another program at the same moment. Try again.`), { code: 'BUSY' });
    for (let i = 0; ; i++) { try { fs.renameSync(tmp, real); break; } catch (e) { if (i > 20 || !['EPERM', 'EACCES', 'EBUSY'].includes(e.code)) throw e; Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 25); } }
  } catch (e) { try { fs.unlinkSync(tmp); } catch { /* gone */ } throw e; }
}

/* ---------- edits: each kind can look, put in and take out ---------- */

const tomlText = (table, v) => {
  const name = (k) => (/^[A-Za-z0-9_-]+$/.test(k) ? k : JSON.stringify(k)), str = (s) => JSON.stringify(s);
  const out = [`[${table.map(name).join('.')}]`, `command = ${str(v.command)}`, `args = [${v.args.map(str).join(', ')}]`];
  if (v.env) out.push('', `[${[...table, 'env'].map(name).join('.')}]`, ...Object.entries(v.env).map(([k, x]) => `${name(k)} = ${str(x)}`));
  return out.join('\n');
};
const start = (text) => (text.replace(/^\ufeff/, '').trim() ? text : '{}\n');
const parentsMissing = (text, at) => { for (let i = 1; i < at.length; i++) if (J.at(J.parse(text), at.slice(0, i)) === undefined) return i; return at.length; };
/** Takes away containers we had to make, once they are empty. */
function sweep(text, at, made) {
  for (let i = at.length - 1; i >= made && i > 0; i--) {
    const n = J.at(J.parse(text), at.slice(0, i));
    if (!n || (n.props ?? n.items ?? [1]).length) break;
    text = J.remove(text, at.slice(0, i));
  }
  return text;
}
/* A person may add to what is ours: a hook of their own in our group, a setting in our entry. Only our part is ever replaced or taken. */
const isObj = (v) => !!v && typeof v === 'object' && !Array.isArray(v);
const same = (a, b) => isDeepStrictEqual(plain(a), plain(b));
/** Our new value over the one that is there, with everything the person added still in it. */
function merge(old, val) {
  if (isObj(old) && isObj(val)) {
    const out = { ...old };
    if (!('MEMTRY_HOME' in val)) delete out.MEMTRY_HOME;
    for (const [k, v] of Object.entries(val)) out[k] = k in old ? merge(old[k], v) : v;
    return out;
  }
  if (!Array.isArray(old) || !Array.isArray(val) || val.some((x) => typeof x === 'string' && isOurs(x))) return val;
  if (val.every((x) => old.some((o) => same(o, x))) && !old.some((o) => isOurs(o) && !val.some((x) => same(o, x)))) return old;
  return [...old.filter((o) => !isOurs(o) && !val.some((x) => same(o, x))), ...val];
}
/** What stays of a map of hook lists once ours are out, or null. */
function without(v) {
  if (!isObj(v) || !Object.values(v).every(Array.isArray)) return null;
  const rest = Object.entries(v).map(([k, l]) => [k, l.filter((x) => !isOurs(x))]).filter(([, l]) => l.length);
  return rest.length ? Object.fromEntries(rest) : null;
}
const outer = (v) => (isObj(v) ? { matcher: v.matcher ?? '' } : {});
/** Our items in a list: [{at, inner:[places in its own hooks list], mixed}] */
function spots(t, at) {
  const n = t.trim() ? J.at(J.parse(t), at) : null;
  return n?.type !== 'array' ? [] : n.items.flatMap((x, i) => {
    const v = J.toJS(x.value);
    if (!isOurs(v)) return [];
    const list = Array.isArray(v?.hooks) ? v.hooks : [], inner = list.flatMap((h, j) => (isOurs(h) ? [j] : []));
    return [{ i, inner, mixed: inner.length > 0 && (inner.length < list.length || Object.keys(v).some((k) => !['matcher', 'hooks'].includes(k))) }];
  });
}
function pullOurs(t, at) {
  for (;;) {
    const s = spots(t, at)[0];
    if (!s) return t;
    const list = [...at, s.i, 'hooks'];
    if (s.mixed) t = J.pull(t, list, isOurs);
    else { let k = -1; t = J.pull(t, at, () => ++k === s.i); }
    if (s.mixed && !J.at(J.parse(t), list).items.length) { let k = -1; t = J.pull(t, at, () => ++k === s.i); }
  }
}
/** Only the lines Memtry writes in its own TOML table. null when they can't be told apart. */
function tomlOver(old, v) {
  const nl = old.includes('\r\n') ? '\r\n' : '\n', str = (s) => JSON.stringify(s);
  let out = old.replace(new RegExp(`^MEMTRY_HOME[ \\t]*=.*${v.env ? '' : '(?:\\r?\\n|$)'}`, 'm'), () => (v.env ? `MEMTRY_HOME = ${str(v.env.MEMTRY_HOME)}` : ''));
  if (v.env && !out.includes(`MEMTRY_HOME = ${str(v.env.MEMTRY_HOME)}`)) return null;
  if (!v.env) out = out.replace(/^\[[^\]\n]*\benv\][ \t]*(?:\r?\n)+(?=\[|$(?![\s\S]))/m, '');
  for (const [k, line] of [['command', `command = ${str(v.command)}`], ['args', `args = [${v.args.map(str).join(', ')}]`]]) {
    const re = new RegExp(`^${k}[ \\t]*=[ \\t]*(?:"[^"\\r\\n]*"|\\[[^\\]\\r\\n]*\\])`, 'gm');
    if ((out.match(re) ?? []).length !== 1) return null;
    out = out.replace(re, () => line);
  }
  return out.replace(/\r?\n/g, nl);
}
/** A YAML entry as its first line and its "- " items. */
function yamlItems(lines) {
  const items = [];
  for (const l of lines.slice(1)) if (/^\s*- /.test(l) && (!items.length || /^\s*/.exec(l)[0].length <= /^\s*/.exec(items[0][0])[0].length)) items.push([l]); else items.at(-1)?.push(l);
  return items;
}
const yamlLines = (t, e) => { const c = Y.child(t, e.key, e.name); return c?.start >= 0 ? Y.outline(t).lines.slice(c.start, c.end).map((l) => l.replace(/\r?\n$/, '').slice(c.indent.length)) : null; };
const spotOf = (e, text) => (e.nested && J.at(J.parse(start(text)), e.nested)?.type === 'object' ? [...e.nested, e.at.at(-1)] : e.at);

const KINDS = {
  json: {
    here: (t, e) => { const n = t.trim() && J.at(J.parse(t), spotOf(e, t)); return !!n && (e.onlyIfMissing || isOurs(J.toJS(n))); },
    old: (t, e) => { if (e.onlyIfMissing || !t.trim() || !/mcp|servers/i.test(e.at[0])) return []; const at = spotOf(e, t), root = J.parse(t); return OLD.filter((k) => { const n = J.at(root, [...at.slice(0, -1), k]); return n && !(k === 'memtry' && isOurs(J.toJS(n))); }); },
    put(t, e, keep) {
      t = start(t); J.parse(t);
      const at = spotOf(e, t);
      if (e.onlyIfMissing && J.at(J.parse(t), at)) return t;
      keep.at ??= at; keep.made ??= parentsMissing(t, at);
      for (const k of KINDS.json.old(t, e)) {
        const p = [...at.slice(0, -1), k];
        (keep.was ??= []).push([k, J.rawAt(t, p)]);
        if (k !== 'memtry') t = J.remove(t, p);
      }
      const n = J.at(J.parse(t), at), now = n && J.toJS(n);
      return J.set(t, at, now && isOurs(now) ? merge(plain(now), e.value) : e.value);
    },
    take(t, e, keep) {
      if (!t.trim()) return t;
      const at = keep.at ?? spotOf(e, t), was = Object.fromEntries(keep.was ?? []);
      const n = J.at(J.parse(t), at);
      if (n && (e.onlyIfMissing ? !keep.had : isOurs(J.toJS(n)))) { const rest = without(plain(J.toJS(n))); t = was.memtry ? J.setRaw(t, at, was.memtry) : rest ? J.set(t, at, rest) : J.remove(t, at); }
      for (const [k, raw] of keep.was ?? []) if (k !== 'memtry' && !J.at(J.parse(t), [...at.slice(0, -1), k])) t = J.set(t, [...at.slice(0, -1), k], JSON.parse(JSON.stringify(J.toJS(J.parse(raw)))));
      return keep.was ? t : sweep(t, at, keep.made ?? at.length);
    },
    piece: (t, e) => (e.onlyIfMissing || !t.trim() ? null : J.rawAt(t, spotOf(e, t)) ?? null),
    check: J.parse,
  },
  list: {
    here: (t, e) => { const n = t.trim() && J.at(J.parse(t), e.at); return n?.type === 'array' && n.items.some((x) => isOurs(J.toJS(x.value))); },
    old: () => [],
    put(t, e, keep) {
      t = start(t);
      const n = J.at(J.parse(t), e.at);
      keep.made ??= n === undefined ? parentsMissing(t, e.at) : e.at.length + 1;
      const all = spots(t, e.at), one = all.length === 1 && all[0], now = one && plain(J.toJS(J.at(J.parse(t), [...e.at, one.i])));
      if (one && same(now, e.value)) return t;
      if (one && one.inner.length === 1 && (one.mixed || !same(outer(now), outer(e.value)))) return J.set(t, [...e.at, one.i, 'hooks', one.inner[0]], e.value.hooks[0]); // what the person added around ours stays
      return J.push(pullOurs(t, e.at), e.at, e.value);
    },
    take: (t, e, keep) => (t.trim() ? sweep(pullOurs(t, e.at), [...e.at, 0], keep.made ?? e.at.length + 1) : t),
    piece: (t, e) => spots(t, e.at).flatMap((s) => (same(outer(J.toJS(J.at(J.parse(t), [...e.at, s.i]))), outer(e.value)) ? [] : [[...e.at, s.i, 'matcher']]).concat( (s.inner.length ? s.inner.map((j) => [...e.at, s.i, 'hooks', j]) : [[...e.at, s.i]]))).map((p) => (J.at(J.parse(t), p) ? J.rawAt(t, p) : 'no matcher')).join('\n') || null,
    check: J.parse,
  },
  toml: {
    here: (t, e) => { const r = T.range(t, e.table); return !!r && isOurs(t.slice(...r)); },
    old: (t, e) => OLD.filter((k) => { const r = T.range(t, [e.table[0], k]); return r && !(k === 'memtry' && isOurs(t.slice(...r))); }),
    put(t, e, keep) {
      for (const k of KINDS.toml.old(t, e)) { const r = T.range(t, [e.table[0], k]); (keep.was ??= []).push([k, t.slice(...r)]); if (k !== 'memtry') t = T.removeTable(t, [e.table[0], k]); }
      const r = T.range(t, e.table), old = r && t.slice(...r), over = old && isOurs(old) ? tomlOver(old, e.value) : null;
      return over === null ? T.setTable(t, e.table, tomlText(e.table, e.value)) : t.slice(0, r[0]) + over + t.slice(r[1]);
    },
    take(t, e, keep) {
      const was = Object.fromEntries(keep.was ?? []), r = T.range(t, e.table);
      if (r && isOurs(t.slice(...r))) t = was.memtry ? t.slice(0, r[0]) + was.memtry + t.slice(r[1]) : T.removeTable(t, e.table);
      for (const [k, raw] of keep.was ?? []) if (k !== 'memtry' && !T.range(t, [e.table[0], k])) t = T.setTable(t, [e.table[0], k], raw);
      return t;
    },
    piece: (t, e) => { const r = T.range(t, e.table); return r && t.slice(...r).trimEnd().replace(/\r/g, ''); },
    check: T.outline,
  },
  yaml: {
    here: (t, e) => { const c = Y.child(t, e.key, e.name); return !!c && c.start >= 0 && isOurs(Y.outline(t).lines.slice(c.start, c.end).join('')); },
    old: (t, e) => { if (e.keep) return []; return OLD.filter((k) => { const c = Y.child(t, e.key, k); return c && c.start >= 0 && !(k === 'memtry' && isOurs(Y.outline(t).lines.slice(c.start, c.end).join(''))); }); },
    put(t, e, keep) {
      const c = Y.child(t, e.key, e.name);
      if (e.keep && c?.start >= 0 && !KINDS.yaml.here(t, e)) throw new SyntaxError(`it already has its own ${e.name}`);
      keep.made ??= !c || c.empty;
      for (const k of KINDS.yaml.old(t, e)) {
        const x = Y.child(t, e.key, k), { lines } = Y.outline(t);
        (keep.was ??= []).push([k, lines.slice(x.start, x.end).map((l) => l.replace(/\r?\n$/, '').slice(x.indent.length))]);
        if (k !== 'memtry') t = Y.removeChild(t, e.key, k, false);
      }
      const now = yamlLines(t, e), mine = (now && isOurs(now.join('\n'))) ? yamlItems(now) : [];
      if (mine.length > 1) { // the person's own entries share the list with ours
        const ours = mine.findIndex((x) => isOurs(x.join('\n'))), pad = /^\s*/.exec(mine[0][0])[0];
        mine[ours] = e.body.slice(1).map((l) => pad + l.slice(2));
        return Y.setChild(t, e.key, e.name, [now[0], ...mine.flat()]);
      }
      return Y.setChild(t, e.key, e.name, e.body);
    },
    take(t, e, keep) {
      const was = Object.fromEntries(keep.was ?? []);
      const now = yamlLines(t, e), items = now ? yamlItems(now) : [], theirs = items.filter((x) => !isOurs(x.join('\n')));
      if (items.length > 1 && theirs.length && theirs.length < items.length) return Y.setChild(t, e.key, e.name, [now[0], ...theirs.flat()]);
      if (KINDS.yaml.here(t, e)) t = was.memtry ? Y.setChild(t, e.key, e.name, was.memtry) : Y.removeChild(t, e.key, e.name, keep.made && !keep.was);
      for (const [k, b] of keep.was ?? []) if (k !== 'memtry') t = Y.setChild(t, e.key, k, b);
      return t;
    },
    piece: (t, e) => yamlLines(t, e)?.join('\n') ?? null,
    check: Y.outline,
  },
  block: { here: (t) => !!B.find(t), old: () => [], put: (t, e) => B.setBlock(t, e.body), take: (t) => B.removeBlock(t), piece: (t) => { const r = B.find(t); return r && t.slice(...r).replace(/\r/g, ''); }, check: B.find },
  own: {
    here: (t, e) => t === e.body || /memtry/i.test(t),
    old: () => [],
    put(t, e, keep, existed) {
      if (!existed || t === e.body || sha(t) === keep.sum) { keep.sum = sha(e.body); keep.edited = false; return e.body; }
      if (!keep.sum && !/memtry/i.test(t)) throw new SyntaxError('a file of yours is already there');
      keep.edited = true; // it is the person's now
      return t;
    },
    take: (t, e, keep) => (t === e.body || sha(t) === keep.sum ? null : t),
    piece: () => null,
    check: () => {},
  },
};
const plain = (v) => JSON.parse(JSON.stringify(v));
const keyOf = (real, e) => [real, e.kind, (e.at ?? e.table ?? [e.key, e.name]).filter(Boolean).join('.')].join('|');

/** Works out what connecting would do, without writing. */
function prepare(a, state) {
  if (!fs.existsSync(appFile())) throw new Error(`Memtry's own copy is missing on this computer. Run ${RUN} once, then connect again.`);
  const files = new Map(), edits = [], notes = [], old = [], stay = [];
  const parts = {};
  for (const part of PARTS) {
    if (!a[part]) continue;
    const saved = new Map([...files].map(([k, f]) => [k, f.text]));
    const count = edits.length;
    try {
      if (part === 'hooks' && a.unlessToml && fs.existsSync(a.unlessToml()) && T.outline(fs.readFileSync(a.unlessToml(), 'utf8')).heads.some((h) => h.key[0] === 'hooks'))
        throw new SyntaxError('your hooks are in config.toml, and Codex wants them all in one file');
      for (const e of a[part]()) {
        const real = realFile(e.file);
        if (!files.has(real)) { const f = readFile(real); files.set(real, { ...f, path: e.file, orig: f.text, wantMode: e.mode }); }
        const f = files.get(real), k = keyOf(real, e);
        const keep = { ...plain(state.edits[k]?.keep ?? {}) };
        const kind = KINDS[e.kind];
        for (const o of kind.old(f.text, e)) old.push({ file: e.file, name: o });
        if (e.onlyIfMissing && !state.edits[k]) keep.had = KINDS.json.here(f.text, e);
        const was = kind.piece(f.text, e), next = kind.put(f.text, e, keep, f.existed);
        kind.check(next, e);
        const now = kind.piece(next, e);
        if (was && keep.piece && sha(was) !== keep.piece) keep.touched = true; // the person changed our part
        if (keep.touched && next !== f.text) f.copy = true;
        if (now) keep.piece = sha(now);
        if (keep.edited) {
          stay.push(`You changed ${tilde(e.file)}, so it stays as you left it. Delete it and connect again to get Memtry's own version.`);
          if (e.body.includes(appFile()) && !(f.text.includes(appFile()) && f.text.includes(nodePath()))) notes.push(`${tilde(e.file)} was changed by hand and no longer starts Memtry. Delete it and connect again.`);
        }
        f.text = next;
        edits.push({ key: k, real, part, e, keep });
      }
      parts[part] = true;
    } catch (err) {
      const where = (() => { try { return tilde(a[part]()[0].file); } catch { return ''; } })();
      const why = err instanceof SyntaxError ? `${where} was left alone: ${err.message}.` : err.message;
      if (part === 'mcp') throw Object.assign(new Error(err instanceof SyntaxError ? `Memtry can't safely change ${where}: ${err.message}. Nothing was changed. Fix that file, then try again.` : err.message), { cause: err });
      for (const [k, f] of files) if (saved.has(k)) f.text = saved.get(k); else files.delete(k);
      edits.length = count;
      notes.push(`No ${WHAT[part]} for ${a.name}: ${why}`);
      parts[part] = false;
    }
  }
  return { files, edits, notes, stay, old, parts };
}

const told = new Set(); // agents whose old entries were shown to the person in this run
const oldLine = (o) => `Replace the old "${o.name}" entry in ${tilde(o.file)}. The old one is kept and comes back when you disconnect.`;

/** What connecting would change, in plain words. {id, name, changes[], replaces[], notes[], recall, note, text} */
export function plan(id) {
  const a = agent(id), p = prepare(a, loadState());
  const changes = [];
  for (const [real, f] of p.files) {
    if (f.text === f.orig && f.existed) continue;
    const what = [...new Set(p.edits.filter((e) => e.real === real).map((e) => WHAT[e.part]))].join(' and ');
    changes.push(`${f.existed ? `Add ${what} to` : `Create`} ${tilde(f.path)}${f.existed ? '' : ` with ${what}`}`);
  }
  const replaces = p.old.map(oldLine);
  if (p.old.length) told.add(id);
  return { id, name: a.name, changes, replaces, notes: [...p.notes, ...p.stay], recall: a.recall, note: a.note, text: changes.length ? [`${a.name}:`, ...changes.map((c) => `- ${c}`), ...replaces.map((c) => `- ${c}`), ...[...p.notes, ...p.stay].map((c) => `- ${c}`), 'Each file is backed up first. `memtry disconnect ' + id + '` puts everything back.'].join('\n') : `${a.name} is connected already. Nothing to change.` };
}

/**
 * Connects one agent. Running it twice changes nothing the second time.
 * An old Memtry entry is replaced only when plan(id) showed it before, or with {replace:true}.
 */
export function connect(id, { replace = false } = {}) {
  const a = agent(id);
  return withLock(() => {
    const state = loadState(), p = prepare(a, state);
    if (p.old.length && !replace && !told.has(id)) throw Object.assign(new Error(`${a.name} has an entry from an older Memtry. ${p.old.map(oldLine).join(' ')} Nothing was changed yet. Say yes to go on.`), { code: 'OLD_MEMTRY', replaces: p.old.map(oldLine) });
    const changed = [], undoList = [];
    try {
      for (const [real, f] of p.files) {
        const rec = state.files[real];
        const now = f.bytes ? sha(f.bytes) : null;
        if (rec && rec.after !== now) rec.drift = true; // changed by others since: from here on undo works entry by entry
        if (f.text === f.orig && f.existed) { if (rec && !rec.drift) rec.after = now; if (!rec) state.files[real] = { path: f.path, existed: true, after: now, backup: null, drift: true }; continue; }
        if (!rec) {
          let backup = null;
          if (f.existed) { backup = `${sha(real).slice(0, 10)}-${Date.now()}.bak`; fs.mkdirSync(path.join(dir(), 'backups'), { recursive: true, mode: 0o700 }); writeAtomic(path.join(dir(), 'backups', backup), f.bytes, { sync: true }); }
          for (let d = path.dirname(real); !fs.existsSync(d); d = path.dirname(d)) if (!state.dirs.includes(d)) state.dirs.push(d);
          state.files[real] = { path: f.path, existed: f.existed, backup, mode: f.mode };
        }
        if (f.copy) p.stay.push(keepCopy(real, f.bytes));
        saveState(state); // the way back is on disk before the first byte changes
        replaceFile(real, f.text, { mode: f.wantMode ?? f.mode, expect: now });
        undoList.push([real, f]);
        const back = fs.readFileSync(real, 'utf8');
        if (back !== f.text) throw new Error(`${tilde(real)} did not read back as written.`);
        state.files[real].after = sha(back);
        changed.push(tilde(f.path));
      }
      for (const x of p.edits) {
        const was = state.edits[x.key];
        const { body, value, ...e } = x.e;
        state.edits[x.key] = { real: x.real, part: x.part, e: { ...e, ...(x.e.kind === 'own' ? { body } : {}) }, keep: x.keep, owners: [...new Set([...(was?.owners ?? []), id])] };
      }
      state.agents[id] = { at: state.agents[id]?.at ?? new Date().toISOString(), parts: p.parts };
      saveState(state);
    } catch (err) {
      const stuck = [];
      for (const [real, f] of undoList.reverse()) {
        try { if (f.existed) replaceFile(real, f.bytes, { mode: f.mode, expect: sha(f.text) }); else fs.unlinkSync(real); } catch { stuck.push(tilde(real)); }
      }
      const before = loadState();
      for (const [real] of p.files) if (!Object.values(before.edits).some((x) => x.real === real)) { dropBackup(before.files[real]); delete before.files[real]; }
      clearDirs(before);
      saveState(before);
      throw new Error(`${a.name} could not be connected: ${err.message}${stuck.length ? ` These files need a look: ${stuck.join(', ')}. Backups are in ${tilde(path.join(dir(), 'backups'))}.` : ' Everything was put back.'}`, { cause: err });
    }
    const text = [changed.length ? `${a.name} is connected.` : `${a.name} was connected already. Nothing changed.`, a.note, ...p.notes, ...p.stay].join(' ');
    return { id, name: a.name, changed, notes: [...p.notes, ...p.stay], recall: p.parts.hooks === false ? 'instructions' : a.recall, note: a.note, text };
  });
}
/** A copy of a file whose Memtry part the person had changed, from just before that part goes. */
function keepCopy(real, bytes) {
  const to = path.join(dir(), 'kept', `${new Date().toISOString().replace(/[:.]/g, '-')}-${randomBytes(3).toString('hex')}-${path.basename(real).replace(/^\./, '')}`);
  fs.mkdirSync(path.dirname(to), { recursive: true, mode: 0o700 }); writeAtomic(to, bytes, { sync: true });
  return `You had changed Memtry's part of ${tilde(real)}. The file as it was is kept at ${tilde(to)}.`;
}
const dropBackup = (rec) => { if (rec?.backup) try { fs.unlinkSync(path.join(dir(), 'backups', rec.backup)); } catch { /* gone */ } };
/** Folders we had to make go away again, once they are empty. */
const clearDirs = (state) => { state.dirs = state.dirs.sort((a, b) => b.length - a.length).filter((d) => { try { fs.rmdirSync(d); return false; } catch (e) { return e.code !== 'ENOENT'; } }); };

/** Takes Memtry out. A file nobody else touched since goes back byte for byte. */
export function disconnect(id) {
  const a = agent(id);
  return withLock(() => {
    const state = loadState(), changed = [], notes = [];
    let mineEdits = Object.entries(state.edits).filter(([, x]) => x.owners.includes(id));
    if (!mineEdits.length) { // the record is lost: find our entries by looking
      for (const part of PARTS) for (const e of a[part]?.() ?? []) {
        try { const real = realFile(e.file), k = keyOf(real, e); if (e.onlyIfMissing || !fs.existsSync(real) || state.edits[k] || !KINDS[e.kind].here(readFile(real).text, e)) continue; state.edits[k] = { real, part, e, keep: {}, owners: [id] }; } catch { /* unreadable: nothing of ours to find */ }
      }
      mineEdits = Object.entries(state.edits).filter(([, x]) => x.owners.includes(id));
    }
    const files = new Map();
    for (const [k, x] of mineEdits) {
      if (x.owners.length > 1) { x.owners = x.owners.filter((o) => o !== id); continue; } // another agent still needs it
      (files.get(x.real) ?? files.set(x.real, []).get(x.real)).push([k, x]);
    }
    for (const [real, list] of files) {
      const rec = state.files[real];
      const rest = Object.entries(state.edits).some(([k, x]) => x.real === real && !list.some(([m]) => m === k));
      let lost = false;
      const forget = () => { for (const [k] of list) delete state.edits[k]; if (!rest) { if (!lost) dropBackup(rec); delete state.files[real]; } };
      if (!fs.existsSync(real)) { forget(); continue; }
      try {
        const f = readFile(real), now = sha(f.bytes);
        if (!rest && rec && !rec.drift && rec.after === now) {
          if (rec.existed) replaceFile(real, fs.readFileSync(path.join(dir(), 'backups', rec.backup)), { mode: rec.mode ?? f.mode, expect: now });
          else fs.unlinkSync(real);
        } else {
          let t = f.text;
          lost = list.some(([, x]) => { try { const p = KINDS[x.e.kind].piece(f.text, x.e); return p && x.keep.piece && (x.keep.touched || sha(p) !== x.keep.piece); } catch { return false; } });
          if (lost) notes.push(keepCopy(real, f.bytes));
          for (const [, x] of [...list].reverse()) if (t !== null) t = KINDS[x.e.kind].take(t, x.e, x.keep);
          if (t !== null && list[0][1].e.kind === 'own') notes.push(`${tilde(real)} was edited since, so it stays. Delete it if you don't want it.`);
          if (t === null || (!rest && rec && !rec.existed && /^\s*(\{\s*\})?\s*$/.test(t))) fs.unlinkSync(real);
          else if (t !== f.text) { replaceFile(real, t, { mode: f.mode, expect: now }); if (rest && rec) rec.after = sha(t); }
        }
        changed.push(tilde(rec?.path ?? real));
        forget();
      } catch (e) { notes.push(`${tilde(real)} could not be cleaned: ${e.message.replace(/\.$/, '')}. Remove the Memtry entry by hand${rec?.backup ? `, or compare with ${tilde(path.join(dir(), 'backups', rec.backup))}` : ''}.`); }
      saveState(state);
    }
    delete state.agents[id];
    clearDirs(state);
    saveState(state);
    return { id, name: a.name, changed, notes, text: [changed.length ? `${a.name} is disconnected.` : `${a.name} was not connected.`, ...notes].join(' ') };
  });
}

function look(a) {
  const parts = {}, problems = [];
  for (const part of PARTS) {
    if (!a[part]) { parts[part] = null; continue; } // this agent has no such thing
    try { parts[part] = a[part]().filter((e) => !e.onlyIfMissing).every((e) => fs.existsSync(e.file) && KINDS[e.kind].here(fs.readFileSync(e.file, 'utf8'), e)); }
    catch (e) { parts[part] = false; problems.push(`${tilde(a[part]()[0].file)} can't be read: ${e.message}.`); }
  }
  return { parts, problems };
}

/** Every agent Memtry knows, and how it stands. */
export function agents() {
  const seen = {};
  try { for (const t of traces('recalls')) if (t.agent) seen[t.agent] = t.at; } catch { /* no activity yet */ }
  const known = loadState().agents;
  return AGENTS.map((a) => {
    const { parts } = look(a);
    return { id: a.id, known: !!known[a.id], name: a.name, installed: a.installed(), connected: !!parts.mcp, parts, seen: seen[a.id] ?? null, recall: a.recall, note: a.note };
  });
}

/** For `memtry doctor`: [{id, name, ok, problems:[text]}] for connected agents. */
export function check() {
  const state = loadState(), out = [];
  for (const a of AGENTS) {
    const { parts, problems } = look(a), rec = state.agents[a.id];
    if (!rec && !parts.mcp) continue;
    let older = null;
    for (const p of PARTS) if (rec?.parts?.[p] && !parts[p]) problems.push(p === 'hooks' ? `${a.name} does not have every hook of this Memtry. Run \`memtry connect ${a.id}\` to add what is missing.` : `${a.name} lost ${WHAT[p]}. Run \`memtry connect ${a.id}\` to put it back.`);
    try {
      const p = prepare(a, state);
      const changed = [...p.files.values()].filter((f) => f.text !== f.orig);
      if (!problems.length && changed.length) {
        if (changed.every((f) => typeof f.orig === 'string' && unguard(f.text) === f.orig)) older = `${a.name} still has the hooks of an older Memtry. They work. The newer ones also stay quiet if the brain folder is ever deleted: \`memtry connect ${a.id}\``;
        else problems.push(`${a.name}'s entries are from an older Memtry, or Node has moved (it now lives at ${tilde(nodePath())}). Run \`memtry connect ${a.id}\`.`);
      }
      problems.push(...p.notes);
    } catch (e) { problems.push(e.message); }
    out.push({ id: a.id, name: a.name, ok: !problems.length, problems, ...(older ? { older } : {}), ...(a.recall === 'trust' ? { reminder: a.note } : {}) });
  }
  return out;
}
