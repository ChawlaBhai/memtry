// The same brain on the person's other computers, through their own private git repo. Merged memory by memory.
// What travels: repos and their notes, as they are now.
// What stays: the history of changes (log, undo, restore), the vault, the inbox, kept chats, which folder a project lives in, how often notes were
// used, and which agents are connected. The history stays because its old versions are whole files as they stood on this computer, with this
// computer's folders and chat notes in them, and they are named by their content, so they can't be cleaned on the way out. memtry backup carries it.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { merge as mergePlaybook, NAME } from './playfile.mjs';
import * as store from './store.mjs';
import { gist, items, loose, markAll, parse, print } from './md.mjs';
import { mask, words } from './text.mjs';

const { fail } = store;
const dir = () => path.join(store.home(), 'sync');
const stateFile = () => path.join(store.home(), 'state', 'sync.json');
const state = () => { try { return JSON.parse(fs.readFileSync(stateFile(), 'utf8')) ?? {}; } catch { return {}; } };
const errorFile = () => path.join(store.home(), 'state', 'sync-error.json');
/** Where the brain syncs to and when it last did: {address, at, manual, error:{at, message, times}|null}, or null when no address was ever given. */
export function last() {
  const s = state();
  if (typeof s.address !== 'string' || !s.address) return null;
  let error = null; try { error = JSON.parse(fs.readFileSync(errorFile(), 'utf8')); } catch {}
  return { address: s.address, at: typeof s.at === 'string' ? s.at : null, manual: !!s.manual, error: error && typeof error.at === 'string' ? error : null };
}
/** By itself after changes (the usual way), or only when the person runs it. */
export function setAuto(on) {
  const s = state();
  if (!s.address) throw fail('Say where to sync first: memtry sync git@github.com:you/brain.git  (your own, private repo)');
  store.writeAtomic(stateFile(), JSON.stringify({ ...s, manual: !on }));
}

function git(args, { cwd = dir(), ok = false } = {}) {
  const r = spawnSync('git', ['-c', 'core.hooksPath=/dev/null', '-c', 'protocol.ext.allow=never', '-c', 'user.name=Memtry', '-c', 'user.email=memtry@localhost', '-c', 'commit.gpgsign=false', '-c', 'core.autocrlf=false', '-c', 'core.symlinks=false', ...args],
    { cwd, encoding: 'utf8', timeout: 120_000, maxBuffer: 200_000_000, env: store.gitEnv() });
  if (r.error?.code === 'ENOENT') throw fail('Sync needs git, and it is not on this computer.');
  if (r.status !== 0 && !ok) throw fail(`git could not ${args[0]}: ${mask((r.stderr || r.error?.message || '').trim().split('\n').pop())}`);
  return { ok: r.status === 0, out: r.stdout ?? '' };
}
async function checkAddress(a) {
  if (!a || /^-|[\s\0]|::/.test(a) || !/^(https:\/\/|ssh:\/\/|git@|file:\/\/|\/|\.{1,2}\/|[A-Z]:\\)/i.test(a)) throw fail('Give the address of your own private git repo, such as git@github.com:you/brain.git');
  if (/:\/\/[^/@]*:[^/@]*@/.test(a)) throw fail('That address has a password in it. Use one without, and let git ask your keychain.');
  const m = /(?:https:\/\/|git@|ssh:\/\/git@)(github\.com|gitlab\.com|codeberg\.org)[:/]([^/]+\/[^/]+?)(?:\.git)?\/?$/.exec(a);
  if (m) { // a repo that opens without signing in is not private
    let open = false;
    try { open = (await fetch(`https://${m[1]}/${m[2]}`, { method: 'HEAD', redirect: 'manual', signal: AbortSignal.timeout(8000) })).status === 200; } catch {}
    if (open) throw fail(`${m[1]}/${m[2]} is public. Everybody could read your brain there. Make it private first.`);
  }
}

const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const tilde = (p) => (p.startsWith(os.homedir() + path.sep) ? '~/' + p.slice(os.homedir().length + 1).split(path.sep).join('/') : p);
const norm = (x) => { if (!x) return x; const { repo, ...o } = x; return o.path !== undefined ? { ...o, path: tilde(o.path) } : { ...o, tags: o.tags ?? [] }; };
const mapOf = (text, slug, what) => new Map(items(parse(text ?? '', slug, what)).filter((x) => what === 'm' || x.type !== 'chat').map((x) => [x.id, norm(x)]));
const say = (x) => (x.text !== undefined ? words(x.text).join(' ') : x.path);

/** Three versions of a list of memories (last sync, here, there) → what to change here. */
export function merge(base, here, there) {
  const add = [], edit = [], remove = [];
  for (const [id, o] of here) { const b = base.get(id); if (!there.has(id) && b && same(o, b)) remove.push(id); }
  const theirs = new Set([...there].map(([, x]) => say(x))), after = new Map(here), maybe = [];
  for (const id of remove) after.delete(id);
  for (const [id, t] of there) {
    const o = here.get(id), b = base.get(id);
    if (!o) { if (!b || !same(b, t)) maybe.push(t); continue; }
    if (same(o, t) || (b && same(t, b))) continue;
    const words = say(o) === say(t), newer = t.at > o.at || (t.at === o.at && JSON.stringify(t) > JSON.stringify(o));
    if ((b && same(o, b)) || (words ? newer : theirs.has(say(o)))) { edit.push([id, t]); after.set(id, t); }
    else if (!words) maybe.push({ ...t, id: undefined, disputed: t.text !== undefined ? id : undefined, clash: true }); // changed on both sides: keep both, ask
  }
  const texts = new Set([...after].map(([, x]) => say(x))); // only now: an edit above may have replaced the words
  for (const t of maybe) if (!texts.has(say(t))) { add.push(t); texts.add(say(t)); }
  return { add, edit, remove };
}

const SKIP = new Set(['repo.json', 'context.md', 'highlights.md', 'changelog.md', 'now.md']);
const read = (p) => { try { return fs.readFileSync(p, 'utf8'); } catch { return null; } };
const listDirs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((d) => d.isDirectory()).map((d) => d.name).filter((s) => s === store.slugify(s)); } catch { return []; } };
const listDocs = (p) => { try { return fs.readdirSync(p, { withFileTypes: true }).filter((f) => f.isFile() && /^[^.][^\\:*?"<>|]*\.md$/i.test(f.name) && !SKIP.has(f.name)).map((f) => f.name); } catch { return []; } };

/** What this computer would send of one file. */
function outText(rel) {
  const [, slug, n] = rel.split('/'), t = store.rawFile(rel), what = { 'context.md': 'm', 'highlights.md': 'f' }[n];
  if (t === null || !what) return t === null ? null : mask(t);
  const d = parse(t, slug, what);
  markAll(d);
  if (what === 'f') d.nodes = d.nodes.filter((x) => x.t !== 'i' || x.item.type !== 'chat').map((x) => (x.t === 'i' ? { ...x, s: x.s.replaceAll(os.homedir() + path.sep, '~/') } : x));
  return mask(print(d));
}
const gistOf = (t, slug, what) => (t === null || t === undefined ? null : gist(parse(t, slug, what)));
const textOf = (t, slug, what) => loose(parse(t ?? '', slug, what), mask);

/** Everything there is to lose, piece by piece: Map key → {kind, size, was}. files: Map 'slug/name.md' → text */
function census(files) {
  const out = new Map(), put = (kind, id, text) => { if (text) out.set(`${kind} ${id}`, { kind, size: text.length, was: text }); };
  for (const [rel, t] of files) {
    const [slug, n] = rel.split('/'), what = { 'context.md': 'm', 'highlights.md': 'f' }[n];
    if (!what) { if (n !== 'repo.json') put('d', rel, t?.trim()); continue; }
    for (const [id, x] of mapOf(t, slug, what)) put(what, `${slug} ${id}`, what === 'm' ? x.text : `${x.path} ${x.what}`);
    put('t', rel, [...textOf(t, slug, what).values()].filter((b) => b.kind === 'p').map((b) => b.s).join('\n'));
  }
  return out;
}
const NAMES = { m: ['memory', 'memories'], f: ['file note', 'file notes'], d: ['note', 'notes'] };
/** Losing most of a brain is almost never meant. → '' or, in words, how much would go. Text cut down to almost nothing counts as gone. */
function mass(before, after, all = before) {
  const says = [];
  let lost = 0, text = 0;
  for (const x of all.values()) text += x.size;
  for (const kind of ['m', 'f', 'd']) {
    const total = [...all.values()].filter((x) => x.kind === kind).length;
    const gone = [...before].filter(([k, x]) => x.kind === kind && (!after.has(k) || x.size >= 40 && after.get(k).size < x.size / 4)).length;
    if (gone >= 3 && gone * 3 > total) says.push(`${gone} of the ${total} ${NAMES[kind][total === 1 ? 0 : 1]}`);
  }
  for (const [k, x] of before) lost += Math.max(0, x.size - (after.get(k)?.size ?? 0));
  if (!says.length && lost >= 1500 && lost * 2 > text) says.push('more than half of the text');
  return says.join(' and ');
}
const stop = (message) => Object.assign(fail(`${message} To put them back everywhere: memtry sync --bring-back. If you removed them on purpose: memtry sync --remove.`, 409), { code: 'mass' });
/** The files of all repos: here, or in a folder. */
const mineAll = () => new Map(store.repos().filter((r) => !r.borrowed).flatMap((r) => ['context.md', 'highlights.md', ...store.repo(r.slug).docs].map((n) => [`${r.slug}/${n}`, outText(`repos/${r.slug}/${n}`)])).filter(([, t]) => t !== null));
const theirsAll = (root) => new Map(listDirs(root).flatMap((s) => ['context.md', 'highlights.md', ...listDocs(path.join(root, s))].map((n) => [`${s}/${n}`, read(path.join(root, s, n))])).filter(([, t]) => t !== null));

/** Three versions of the text between the memories → what to take out and put in here, and whether both sides changed the same place. */
export function mergeText(base, here, there) {
  const drop = [], add = [];
  for (const k of here.keys()) if (k !== 'title' && base.has(k) && !there.has(k)) drop.push(k);
  for (const [k, b] of there) if (k !== 'title' && !here.has(k) && !base.has(k)) add.push(b);
  const [b, h, t] = [base, here, there].map((m) => m.get('title')?.s), title = !t || t === h ? undefined : !h || h === b ? t : t === b ? undefined : t < h ? t : undefined;
  const mine = [...here.values()].filter((x) => x.kind === 'p' && !base.has(x.key) && !there.has(x.key)), low = (x) => x.heading.toLowerCase();
  const both = [...base.values()].some((x) => x.kind === 'p' && !here.has(x.key) && !there.has(x.key) && mine.some((y) => low(y) === low(x)) && add.some((y) => y.kind === 'p' && low(y) === low(x)));
  return { drop, add, title, both, n: drop.length + add.length + (title ? 1 : 0) };
}

function takeIn(baseSha, remove) { // the clone's working tree is "there"
  const count = { in: 0, out: 0, clashes: 0 }, ops = [];
  const both = [];
  let revived = false;
  const base = (rel) => (baseSha && !revived ? git(['show', `${baseSha}:${rel}`], { ok: true }) : { ok: false });
  const root = path.join(dir(), 'repos'), mine = new Map(store.repos().filter((r) => !r.borrowed).map((r) => [r.slug, r]));
  for (const slug of new Set([...listDirs(root), ...mine.keys()])) {
    const p = path.join(root, slug), r = mine.get(slug), rel = `repos/${slug}`;
    if (store.repo(slug)?.borrowed) continue;
    revived = false;
    if (!r && base(`${rel}/repo.json`).ok) { // removed here: it stays removed, unless the other computer went on with it
      if (git(['diff', '--quiet', baseSha, 'HEAD', '--', rel], { ok: true }).ok) continue;
      revived = true;
    }
    const theirMeta = (() => { try { return JSON.parse(read(path.join(p, 'repo.json'))); } catch { return null; } })();
    if (!theirMeta && !fs.existsSync(path.join(p, 'context.md'))) { // not there: removed on the other computer, or new here
      if (slug === 'you' || !base(`${rel}/repo.json`).ok) continue;
      const [notes, files] = ['context.md', 'highlights.md'].map((n, i) => [mapOf(base(`${rel}/${n}`).out, slug, 'mf'[i]), mapOf(store.rawFile(`${rel}/${n}`), slug, 'mf'[i])]);
      if ([notes, files].every(([x, y]) => [...y].every(([id, v]) => same(v, x.get(id))))) ops.push({ op: 'droprepo', slug });
      continue;
    }
    const wasMeta = (() => { try { return JSON.parse(base(`${rel}/repo.json`).out); } catch { return {}; } })();
    if (!r) ops.push({ op: 'repo', slug, patch: { name: String(theirMeta?.name ?? slug), kind: theirMeta?.kind, about: String(theirMeta?.about ?? ''), ...(theirMeta?.aboutFrom ? { aboutFrom: String(theirMeta.aboutFrom) } : {}), aliases: Array.isArray(theirMeta?.aliases) ? theirMeta.aliases : [], created: theirMeta?.created ?? '', paths: [] } });
    else if (theirMeta) {
      const patch = {};
      for (const k of ['name', 'about', 'kind']) if (theirMeta[k] !== undefined && theirMeta[k] !== r[k] && (r[k] === wasMeta[k] || !r[k])) { patch[k] = theirMeta[k]; if (k === 'about' && theirMeta.aboutFrom) patch.aboutFrom = String(theirMeta.aboutFrom); }
      const al = [...new Set([...r.aliases, ...(Array.isArray(theirMeta.aliases) ? theirMeta.aliases : [])])];
      if (al.length !== r.aliases.length) patch.aliases = al;
      if (theirMeta.created && String(theirMeta.created) < String(r.created || '9')) patch.created = String(theirMeta.created);
      if (Object.keys(patch).length) ops.push({ op: 'repo', slug, patch });
    }
    for (const [name, what] of [['context.md', 'm'], ['highlights.md', 'f']]) {
      const was = base(`${rel}/${name}`), t = read(path.join(p, name)), raw = store.rawFile(`${rel}/${name}`), o = outText(`${rel}/${name}`), [gb, go, gt] = [was.ok ? was.out : null, o, t].map((x) => gistOf(x, slug, what));
      if (t === null && !was.ok || go === gt) continue;
      const m = merge(mapOf(was.out, slug, what), mapOf(raw, slug, what), mapOf(t, slug, what)), x = mergeText(textOf(was.out, slug, what), textOf(raw, slug, what), textOf(t, slug, what));
      if (what === 'm' && t !== null && (go === null || go === gb && mask(raw) === raw)) { // nothing changed here since the last sync: their file, as it is
        ops.push({ op: 'doc', repo: slug, name, text: t });
        count.in += m.add.length + m.edit.length + m.remove.length + x.n;
        continue;
      }
      if (x.both) both.push(`${slug}/${name}`);
      for (const id of m.remove) ops.push(what === 'm' ? { op: 'remove', repo: slug, id } : { op: 'unfile', repo: slug, id });
      for (const [id, t] of m.edit) ops.push(what === 'm' ? { op: 'edit', repo: slug, id, patch: { disputed: undefined, supersedes: undefined, link: undefined, n: undefined, was: undefined, ...t } } : { op: 'file', repo: slug, file: t });
      for (const t of m.add) {
        if (what === 'f') { ops.push({ op: 'file', repo: slug, file: t }); continue; }
        const id = t.id ?? store.newId();
        ops.push({ op: 'add', repo: slug, memory: { ...t, id } });
        if (t.clash) { count.clashes++; ops.push({ op: 'edit', repo: slug, id: t.disputed, patch: { disputed: id } }); }
      }
      if (x.n) ops.push({ op: 'loose', repo: slug, what, ...x });
      count.in += m.add.length + m.edit.length + m.remove.length + x.n;
    }
    for (const n of new Set([...listDocs(p), ...(r ? store.repo(slug).docs : [])])) {
      const o = store.rawFile(`${rel}/${n}`), t = read(path.join(p, n)), was = base(`${rel}/${n}`), b = was.ok ? was.out : null, om = o === null ? null : mask(o);
      if (om === t || t === b) continue;
      if (om === b) ops.push({ op: 'doc', repo: slug, name: n, text: t });
      else if (n === NAME && t !== null && o !== null) { const one = mergePlaybook(b ?? '', om, t, slug, store.repo(slug)?.name ?? slug); if (one === om) continue; ops.push({ op: 'doc', repo: slug, name: n, text: one }); } // line by line
      else if (t !== null && o !== null) { const copy = n.replace(/\.md$/i, ' (other computer).md'); ops.push({ op: 'doc', repo: slug, name: copy, text: t }); both.push(`${slug}/${copy}`); } // changed on both: keep both
      else if (t !== null) ops.push({ op: 'doc', repo: slug, name: n, text: t }); // removed here, changed there
      count.in++;
    }
  }
  if (!remove && baseSha) {
    const mineNow = census(mineAll()), last = census(new Map(git(['ls-tree', '-r', '-z', '--name-only', baseSha, 'repos'], { ok: true }).out.split('\0').filter((f) => /^repos\/[^/]+\/[^/]+\.md$/.test(f)).map((f) => [f.slice(6), git(['show', `${baseSha}:${f}`], { ok: true }).out])));
    const still = new Map([...last].filter(([k, x]) => mineNow.get(k)?.was === x.was)), gone = mass(still, census(theirsAll(root)), mineNow); // what I changed since is not theirs to lose
    if (gone) throw stop(`Nothing was changed. On your other computer ${gone} you have here are gone.`);
  }
  const commit = ops.length ? store.write(ops, { by: 'sync', why: 'from your other computer', asIs: true }) : null;
  return { ...count, both, commit };
}
function putOut(remove) {
  const root = path.join(dir(), 'repos'), was = new Map();
  const mine = mineAll(), gone = remove ? '' : mass(census(theirsAll(root)), census(mine));
  if (gone) throw stop(`Nothing was sent. On this computer ${gone} of your synced brain are gone, and they would go everywhere.`);
  for (const slug of listDirs(root)) for (const n of fs.readdirSync(path.join(root, slug))) was.set(`${slug}/${n}`, read(path.join(root, slug, n)));
  // The same lines in another order are no news; without this two computers would answer each other forever
  const put = (rel, t, slug, what) => { const old = was.get(rel); fs.writeFileSync(path.join(root, rel), old !== undefined && what && gistOf(old, slug, what) === gistOf(t, slug, what) ? old : t); };
  fs.rmSync(root, { recursive: true, force: true });
  for (const r of store.repos()) {
    if (r.borrowed) continue;
    const p = path.join(root, r.slug);
    fs.mkdirSync(p, { recursive: true });
    const { name, kind, about, aboutFrom, aliases, created } = r;
    put(`${r.slug}/repo.json`, mask(JSON.stringify({ slug: r.slug, name, kind, about, aboutFrom, aliases: [...aliases].sort(), created }, null, 2)) + '\n');
    for (const [n, what] of [['context.md', 'm'], ['highlights.md', 'f']]) {
      const t = mine.get(`${r.slug}/${n}`);
      if (t !== undefined) put(`${r.slug}/${n}`, t, r.slug, what);
    }
    for (const n of store.repo(r.slug).docs) fs.writeFileSync(path.join(p, n), mask(store.rawFile(`repos/${r.slug}/${n}`)));
  }
  fs.writeFileSync(path.join(dir(), 'README.md'), 'This is a Memtry brain. Keep this repo private. Memtry reads and writes it with: memtry sync\n');
}

/** What the repo says about itself. A brain written by a newer Memtry is left alone. */
const MARK = 'memtry.json';
function checkFormat() {
  let f; try { f = Number(JSON.parse(read(path.join(dir(), MARK)))?.format); } catch { return; }
  if (f > store.FORMAT) throw fail('Your other computer uses a newer Memtry, and this one could damage what it wrote. Nothing was changed or sent. Run memtry update, then sync again.');
}

/**
 * → {in, clashes, both:[files where both computers changed the same text and both versions are kept], sent, address}. An error with code 'mass': most memories would go. Then the person says
 * remove (go on with it) or bringBack (put them back everywhere).
 */
export async function sync(address, { remove = false, bringBack = false } = {}) {
  store.open();
  if (!store.canWrite()) throw fail(store.TOO_NEW);
  const odd = store.notText();
  if (odd.length) throw fail(`${odd[0]} is not saved as UTF-8 text, and syncing would damage it. Open it in an editor, save it as UTF-8 and try again.`);
  const old = state();
  address ||= old.address;
  if (!address) throw fail('Say where to sync, once: memtry sync git@github.com:you/brain.git  (your own, private repo)');
  if (/^\.{1,2}[\\/]/.test(address)) address = path.resolve(address);
  await checkAddress(address);
  let base = old.address === address && !bringBack ? old.base : null; // without a last meeting point nothing counts as removed
  if (old.address !== address || !fs.existsSync(path.join(dir(), '.git'))) {
    fs.rmSync(dir(), { recursive: true, force: true });
    git(['clone', '--quiet', '--', address, dir()], { cwd: store.home() });
  }
  store.noticeEdits();
  let total = { in: 0, clashes: 0, both: [] }, sent = false;
  for (let i = 0; ; i++) {
    git(['fetch', '--quiet', 'origin']);
    const head = git(['ls-remote', '--symref', 'origin', 'HEAD'], { ok: true }).out, branch = /ref: refs\/heads\/(\S+)/.exec(head)?.[1] ?? 'main';
    const there = git(['rev-parse', '--verify', '--quiet', `refs/remotes/origin/${branch}`], { ok: true });
    git(['checkout', '--quiet', '--force', '-B', branch, ...(there.ok ? [`origin/${branch}`] : [])], { ok: !there.ok });
    if (there.ok) git(['reset', '--quiet', '--hard', `origin/${branch}`]);
    git(['clean', '-qfdx']);
    if (there.ok && fs.readdirSync(dir()).some((n) => !['.git', 'README.md', 'LICENSE', '.gitignore', 'repos', MARK].includes(n)) && !fs.existsSync(path.join(dir(), 'repos'))) throw fail('That git repo already holds something else. Make a new, empty, private one for your brain.');
    if (base && !git(['cat-file', '-e', `${base}^{commit}`], { ok: true }).ok) base = null;
    if (there.ok) checkFormat();
    store.withLock(() => {
      if (there.ok) { const r = takeIn(base, remove); total = { in: total.in + r.in, clashes: total.clashes + r.clashes, both: [...new Set([...total.both, ...r.both])] }; }
      putOut(remove);
      fs.writeFileSync(path.join(dir(), MARK), JSON.stringify({ format: store.FORMAT }) + '\n');
    });
    git(['add', '-A']);
    if (git(['diff', '--cached', '--quiet'], { ok: true }).ok && there.ok) break;
    git(['commit', '--quiet', '-m', 'brain']);
    if (git(['push', '--quiet', 'origin', `HEAD:refs/heads/${branch}`], { ok: true }).ok) { sent = true; break; }
    if (i >= 5) { git(['push', 'origin', `HEAD:refs/heads/${branch}`]); break; } // says why
    base = there.ok ? git(['rev-parse', `origin/${branch}`]).out.trim() : base; // the other computer was quicker: take its news in and try again
  }
  store.writeAtomic(stateFile(), JSON.stringify({ address, base: git(['rev-parse', 'HEAD']).out.trim(), at: store.nowIso(), ...(old.address === address && old.manual ? { manual: true } : {}) }));
  try { fs.unlinkSync(errorFile()); } catch {}
  return { ...total, sent, address };
}

// ---------------------------------------------------------------- by itself, a little after a change

const dueFile = () => path.join(store.home(), 'state', 'sync-due'), runnerFile = () => path.join(store.home(), 'state', 'sync-runner');
const mtime = (f) => { try { return fs.statSync(f).mtimeMs; } catch { return 0; } };
const nap = (ms) => new Promise((ok) => setTimeout(ok, ms));
/**
 * What the background process does: waits until the brain has been quiet for a moment, syncs once, and again if something changed meanwhile.
 * It says nothing. A failure is kept in state/sync-error.json, where memtry doctor finds it.
 */
export async function syncSoon({ delay = Number(process.env.MEMTRY_SYNC_DELAY) || 20_000 } = {}) {
  if (!store.exists() || !store.canWrite()) return;
  const s = last();
  if (!s || s.manual) return;
  process.env.MEMTRY_NO_AUTOSYNC = '1'; // what sync writes must not start another one
  const mine = String(process.pid);
  try { fs.writeFileSync(runnerFile(), mine, { flag: 'wx', mode: 0o600 }); } catch {
    const pid = Number(read(runnerFile()));
    let alive = false; try { process.kill(pid, 0); alive = pid > 0; } catch (e) { alive = e.code === 'EPERM'; }
    if (alive && Date.now() - mtime(runnerFile()) < 900_000) return; // somebody is at it already
    try { fs.writeFileSync(runnerFile(), mine, { mode: 0o600 }); } catch { return; }
  }
  try {
    for (let round = 0; round < 4; round++) {
      for (let waited = 0; Date.now() - mtime(dueFile()) < delay && waited < 300_000; waited += 250) await nap(Math.min(250, delay));
      if (read(runnerFile()) !== mine || !store.exists()) return;
      const due = mtime(dueFile());
      try { await sync(); } catch (e) {
        let times = 1; try { times = (JSON.parse(fs.readFileSync(errorFile(), 'utf8')).times || 0) + 1; } catch {}
        if (store.exists()) store.writeAtomic(errorFile(), JSON.stringify({ at: store.nowIso(), message: mask(String(e?.message ?? e)).replace(/\s+/g, ' ').slice(0, 300), times }));
        return;
      }
      if (mtime(dueFile()) === due) { try { fs.unlinkSync(dueFile()); } catch {} return; }
    }
  } finally { if (read(runnerFile()) === mine) try { fs.unlinkSync(runnerFile()); } catch {} }
}
