// The playbook of a repo: how to work on it. Read again from the project's own files whenever somebody asks for it;
// what people and agents wrote stays, and wins over what the scan says.
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { clean, today } from './md.mjs';
import { idOf, merge, NAME, parse, print, SECTIONS, sectionOf } from './playfile.mjs';
import { clash, estimate, mask, stem, words } from './text.mjs';
import { answered, wonder } from './pairs.mjs';
import { carriedOut, outdated } from './outdated.mjs';
import { ownPrograms, startsWith } from './scan/needs.mjs';
import { branchesOf, headAt } from './scan/playbook.mjs';

export { NAME, SECTIONS, sectionOf };
const DAY = 864e5, fail = store.fail;
/** Only a project of the person's own has one. */
export const has = (r) => !!r && r.kind !== 'you' && !r.borrowed;
const load = (slug) => parse(store.readDoc(slug, NAME) ?? '', slug);
const save = (slug, o, how) => store.write({ op: 'doc', repo: slug, name: NAME, text: mask(print(o, store.repo(slug).name)) }, how);

/* ---------- is it still so? ---------- */

/** ok, gone, or shut: it is there, and this program may not look inside */
const state = (p) => { try { fs.readdirSync(store.expand(p)); return 'ok'; } catch (e) { return e.code === 'EACCES' || e.code === 'EPERM' ? 'shut' : 'gone'; } };
/** A folder of the book that can't be looked at now: gone, shut, or its git no longer answers. */
const lostOne = (d, head) => { const s = state(d); return s !== 'ok' ? s : head && !headAt(store.expand(d)) ? 'shut' : ''; };
const inside = (p, d) => p === d || p.startsWith(`${d.replace(/\/$/, '')}/`);
const rootOf = (x, heads) => { const p = String(x.from ?? '').replace(/^git:/, ''); return Object.keys(heads ?? {}).filter((d) => inside(p, d)).sort((a, b) => b.length - a.length)[0]; };
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
/** Folders and files of this computer that a sentence names, and that are not there. */
export function missing(text) {
  const out = [];
  for (const m of String(text ?? '').matchAll(/`((?:~|\/(?:Users|home|Volumes))\/[^`]+)`|(?<![\w`/.:])((?:~|\/(?:Users|home|Volumes))\/[^\s`"'<>|,;)\]]+)/g)) {
    const p = (m[1] ?? m[2]).replace(/[.:!?]+$/, '');
    if (/[*{}<>$]|\.\.\.|…/.test(p) || m[1] && /\s-|\s&|;/.test(p)) continue; // a pattern, or a command
    if (store.fileExists(p) || store.fileExists(p.replace(/:\d+$/, ''))) continue;
    if (m[1] && / /.test(p) && store.fileExists(p.split(' ')[0])) continue; // a program and what it is told
    if (m[2]) try { const f = store.expand(p); if (fs.readdirSync(path.dirname(f)).some((n) => n.startsWith(`${path.basename(f)} `))) continue; } catch {} // a name with a space in it, cut short
    out.push(p);
  }
  return out;
}
const NAMED = /\bbranch(?:es)? `([\w./-]+)`|`([\w./-]+)` branch\b/g;
/**
 * What is wrong with a line right now: {gone} a folder, file or branch it names is not there; {moved} the file it was read from,
 * or the repository, changed since; {old} days since anybody checked it. null: nothing.
 * book: {read, heads}
 */
export function doubt(x, book = {}, paths = []) {
  const here = [...paths, ...Object.keys(book.heads ?? {})];
  const root = x.by === 'scan' && rootOf(x, book.heads);
  if (root && lostOne(root, book.heads[root])) return { away: true, at: x.at };
  const lost = Object.keys(book.heads ?? {}).filter((d) => lostOne(d, book.heads[d])), miss = (x.by === 'scan' && x.sec !== 'work' || x.by !== 'scan' && /^(?:none|nothing)\b/i.test(x.text) ? [] : missing(x.text)).filter((p) => !lost.some((d) => inside(p, d))), away = here.length && !here.some((d) => store.fileExists(d));
  if (away) return x.by === 'scan' || miss.length ? { away: true } : null; // another computer: nothing here can be looked at
  if (miss.length) return { gone: miss[0] };
  if (x.by === 'scan' && x.from) {
    const git = x.from.startsWith('git:'), p = git ? x.from.slice(4) : x.from;
    if (!store.fileExists(p)) return { gone: p };
    if (git) { const was = book.heads?.[p]; if (was && headAt(store.expand(p)) !== was) return { moved: true }; }
    else try { const s = fs.statSync(store.expand(p)); if (s.isFile() && book.read && s.mtimeMs > Date.parse(book.read)) return { moved: true }; } catch {}
  }
  const named = x.by === 'scan' ? [] : [...x.text.matchAll(NAMED)].map((m) => m[1] ?? m[2]);
  if (named.length) { const l = here.map(store.expand).map((d) => branchesOf(d)).filter((s) => s.size); if (l.length) for (const n of named) if (!l.some((s) => s.has(n))) return { gone: `branch ${n}` }; }
  const days = x.at ? Math.floor((Date.now() - Date.parse(x.at)) / DAY) : 0;
  return days > 30 ? { old: days } : null;
}
export const sayDoubt = (d) => (!d ? '' : d.gone ? `NOT TRUE ANY MORE: ${d.gone} is not there` : d.moved ? 'changed since this was read, look again before you use it' : d.away ? (d.at ? `read on ${d.at}, can't be checked here` : 'as it was on another computer') : `last checked ${d.old} days ago, make sure first`);
/** Where a line came from, short: the file inside the project, git, or who said it. */
export const source = (x) => (x.by !== 'scan' ? '' : x.from.startsWith('git:') ? 'git' : x.from.split('/').slice(-2).join('/'));

/* ---------- reading the project again ---------- */

const label = (t) => { const m = /^([^:`]{2,90}):\s/.exec(t); return m ? words(m[1]).join(' ') : ''; };
const asRead = (x) => x.by === 'scan' && /^(?:[\w .-]+: )?(?:Browser extension version|Version) in the code/i.test(x.text);
/** Does somebody's own line speak of the same thing and say something else? */
function loses(x, hands, notes, wrong) {
  if (asRead(x)) return hands.find((h) => h.sec === x.sec && h.text === x.text); // how the code stands is read, not remembered
  const l = label(x.text);
  return hands.find((h) => h.sec === x.sec && (l && label(h.text) === l || x.sec !== 'commands' && clash(h.text, x.text)))
    ?? (['work', 'live'].includes(x.sec) ? notes.find((m) => clash(m.text, x.text)) : undefined)
    ?? wrong.find((w) => w.values.some((v) => x.text.toLowerCase().includes(v)))?.m;
}
const VALUES = /https?:\/\/[^\s`"')]+|\b[\w-]+(?:\.[\w-]+)+\/[\w./-]+|~\/[^\s`"')]+/g;
/** What somebody corrected by hand must not come back from the scan: addresses and folders that stood in the old words only. */
function corrected(notes) {
  const out = [];
  for (const m of notes) if (m.was?.text) { const now = m.text.toLowerCase(), values = [...m.was.text.matchAll(VALUES)].map((v) => v[0].replace(/[.,;]+$/, '').toLowerCase()).filter((v) => v.length > 8 && !now.includes(v)); if (values.length) out.push({ m, values }); }
  return out;
}

/** Plans that a later line says are done: the person is asked once whether the plan can go. */
function askAboutDone(lines, r) {
  const l = byPeople(lines, r).filter((x) => x.src !== 'guess' && !['rule', 'preference', 'story', 'dropped'].includes(x.kind)).map((x) => ({ ...x, plan: x.kind === 'task' || x.sec === 'now' }));
  for (const { a, b } of carriedOut(l)) if (!answered(a, b)) wonder(a, b);
}
/** Lines that only everything together gives: the project's name at Vercel when one note holds it, and programs that only this computer has. */
function together(fresh, o, r, slug, hands, notes) {
  const words = [...hands, ...notes].map((x) => x.text), names = [...new Set(words.flatMap((t) => [...t.matchAll(/\bvercel link --project[= ]([\w-]+)|\bVercel project(?: is| called| named)? [`"']?([\w-]*[a-z\d])/g)].map((m) => m[1] ?? m[2])))];
  const nameless = fresh.filter((x) => / The project's name is not in the files$/.test(x.text));
  if (nameless.length === 1 && names.length === 1 && !fresh.some((x) => /Vercel project [\w-]+, from/.test(x.text))) nameless[0].text = nameless[0].text.replace(/The project's name is not in the files$/, `A note calls the project ${names[0]}. That link is not in git: in a fresh clone run \`vercel link --project ${names[0]}\` in the folder that is deployed first, or a deploy makes a new project`);
  const commands = [...words, ...fresh.filter((x) => x.sec === 'commands').map((x) => x.text)], own = ownPrograms(), from = Object.keys(o.heads ?? {})[0] ?? '', roots = r.paths.map(store.expand);
  const line = (n) => idOf(slug, `here\n${n}`), used = (n) => commands.some((t) => startsWith(t, n)) && !roots.some((d) => ['', 'bin', 'tools', 'scripts'].some((s) => fs.existsSync(path.join(d, s, n))));
  const got = own.filter((p) => used(p.name)).map((p) => ({ id: line(p.name), sec: 'commands', text: clean(mask(`\`${p.name}\` in front of a command is a program that is only on the computer this was read on (\`${p.path}\`)${p.says ? `: "${p.says.slice(0, 140)}"` : ''}. Leave the word out elsewhere`), Infinity), by: 'scan', at: today(), from }));
  // Read again where the program is missing: that is where the remark is needed
  const before = o.lines.filter((x) => x.by === 'scan' && ONLY.test(x.text) && !got.some((g) => g.id === x.id)).filter((x) => commands.some((t) => startsWith(t, ONLY.exec(x.text)[1])));
  return [...got, ...before];
}
const ONLY = /^`([\w.-]+)` in front of a command is a program that is only on the computer/;
/** What to know before a command in this text is used on another computer. items: the index lines of the same repo. */
export function remarks(t, items) {
  const scan = items.filter((x) => x.y === 'p' && x.b === 'scan'), out = [];
  if (/\bvercel (?:deploy|--prod)/.test(t) && !/\bvercel link\b|\b(?:never|don't|do not)\b[^.]{0,40}\bvercel\b/i.test(t)) {
    const l = scan.filter((x) => x.k === 'live').map((x) => /^(?:([\w .-]+): )?.*?`vercel link --project ([\w-]+)` in (?!the folder that)(.+?) first/.exec(x.t)).filter(Boolean).map(([, repo, name, dir]) => ({ repo, name, dir: dir === 'the main folder' ? repo ?? '' : dir, top: dir === 'the main folder' }));
    const named = l.filter((x) => [x.repo, x.dir, x.name].some((w) => w && t.includes(w))), pick = l.length === 1 ? l[0] : named.length === 1 ? named[0] : !named.length && l.filter((x) => x.top).length === 1 ? l.find((x) => x.top) : null;
    if (pick) out.push(`in a fresh clone first \`vercel link --project ${pick.name}\`${pick.dir ? ` in ${pick.dir}` : ''}, or a new project is made`); else if (l.length) out.push('in a fresh clone link the folder first, see Live, or a new project is made');
  }
  for (const x of scan) { const n = ONLY.exec(x.t)?.[1]; if (n && !ONLY.test(t) && startsWith(t, n)) out.push(`leave out \`${n}\` on another computer`); }
  return out.join('; ');
}
const byPeople = (lines, r) => [...lines, ...r.context.flatMap((g) => g.items)].filter((x) => x.by !== 'scan');
/**
 * Read the project's own files again and put what they say into the playbook. Nothing in the project is changed.
 * → {lines, read, heads, loose, away, beaten:[{text, by}], changed} or null for a repo that has none
 */
export async function refresh(slug, { force = false, by = 'scan', later } = {}) { // later: a list that takes the write, so that many go in one change
  const r = store.repo(slug);
  if (!has(r)) return null;
  const old = load(slug), roots = r.paths.length ? r.paths : Object.keys(old.heads), here = roots.filter((p) => state(p) === 'ok');
  const lost = Object.entries(old.heads).filter(([d, c]) => lostOne(d, c)).map(([d, head]) => {
    const git = old.lines.filter((x) => x.by === 'scan' && x.from === `git:${d}`), text = git.map((x) => x.text).join('\n');
    return { dir: d, head, shut: lostOne(d, head) === 'shut', remote: /Remote \S+: (\S+)/.exec(text)?.[1] ?? '', at: /last commit (\d{4}-\d\d-\d\d)/.exec(text)?.[1] ?? '', beside: [...text.matchAll(/(?:main folder|Another copy) `([^`]+)`/g)].map((m) => m[1]) };
  });
  const asItWas = (gone) => ({ ...old, away: roots.length > 0 && roots.every((p) => state(p) === 'gone'), shut: roots.some((p) => state(p) === 'shut'), lost: gone, stood: true, beaten: [], changed: false });
  if (!here.length) return asItWas(lost);
  if (!force && old.read && Date.now() - Date.parse(old.read) < 60_000 && Object.entries(old.heads).every(([d, c]) => headAt(store.expand(d)) === c)) {
    if (store.canWrite()) askAboutDone(old.lines, r);
    if (store.canWrite()) for (const { a, b } of outdated(old.lines.filter((x) => x.by === 'scan'), byPeople(old.lines, r))) wonder(a, b);
    return { ...old, lost: [], beaten: [], changed: false };
  }
  const { readProject } = await import('./scan/playbook.mjs'), got = await readProject({ paths: here, expand: store.expand, lost, known: Object.keys(old.heads), remote: roots.length > here.length ? r.remote : '' }), day = today();
  // The folder that the playbook was made from is not here, and nothing here takes its place: every line stays as it is, with its date
  if (!got.here) return asItWas(got.lost);
  const held = new Set(got.lost.map((l) => l.dir));
  const put = (o) => {
    const hands = o.lines.filter((x) => x.by !== 'scan'), notes = r.context.flatMap((g) => g.items).filter((m) => m.by !== 'scan' && m.kind !== 'dropped' && m.kind !== 'story' && m.src !== 'guess'), all = r.context.flatMap((g) => g.items);
    const kept = o.lines.filter((x) => x.by === 'scan' && held.has(rootOf(x, o.heads)));
    const wrong = corrected(all), have = new Set(o.lines.map((x) => x.id)), out = new Set(o.out), beaten = [], fresh = [];
    if (o.read) for (const id of o.seen) if (!have.has(id)) out.add(id); // somebody took it out: it stays out
    for (const l of got.lines) {
      const x = { id: idOf(slug, l.key), sec: l.sec, text: clean(mask(l.text), Infinity), by: 'scan', at: day, from: l.from };
      if (!x.text || out.has(x.id) || hands.some((h) => h.id === x.id)) continue;
      const w = loses(x, hands, notes, wrong);
      if (w) { beaten.push({ text: x.text, by: w.text }); continue; }
      fresh.push(x);
    }
    for (const x of together(fresh, { ...o, heads: got.heads }, r, slug, hands, notes)) if (!out.has(x.id)) fresh.push(x);
    const stay = kept.filter((x) => !fresh.some((f) => f.id === x.id)), scanned = [...fresh, ...stay];
    const stale = outdated(fresh, byPeople(hands, r)).filter(({ a, b }) => !answered(a, b));
    return { o: { ...o, lines: [...hands, ...scanned], read: new Date().toISOString(), heads: { ...Object.fromEntries(Object.entries(o.heads).filter(([d]) => held.has(d))), ...got.heads }, seen: scanned.map((x) => x.id), out: [...out] }, beaten, stale };
  };
  let { o, beaten, stale } = put(old);
  const said = (l, quiet) => l.filter((x) => !quiet || !['now', 'work'].includes(x.sec)).map((x) => `${x.id}${x.text}`).sort().join('\n');
  const age = old.read ? Date.now() - Date.parse(old.read) : Infinity;
  // A commit moves "Now" all day long. That alone is written down once an hour; the answer given here is always the new one.
  const write = store.canWrite() && (force || stale.some(({ b }) => !old.lines.some((x) => x.id === b.id && x.text === b.text)) || said(old.lines, true) !== said(o.lines, true) || age > 20 * 36e5 || said(old.lines) !== said(o.lines) && age > 36e5);
  if (write && later) later.push(() => ({ op: 'doc', repo: slug, name: NAME, text: mask(print(put(load(slug)).o, r.name)) }));
  else if (write) store.withLock(() => { ({ o, beaten, stale } = put(load(slug))); save(slug, o, { by, why: old.read ? 'playbook, read again from the project' : 'playbook, read from the project' }); });
  if (store.canWrite()) { for (const { a, b } of stale) wonder(a, b); askAboutDone(o.lines, r); }
  return { ...o, lost: got.lost, beaten, changed: write };
}
/** Write what `later` gathered, as one change. */
export const writeAll = (later) => later.length && store.withLock(() => store.write(later.map((f) => f()), { by: 'scan', why: `${later.length} ${later.length === 1 ? 'playbook' : 'playbooks'}, read from the projects` }));
/** What stands in the file, without looking at the project. */
export const read = (slug) => (has(store.repo(slug)) ? load(slug) : null);

/* ---------- lines by hand ---------- */

/** {repo, section, text, by, replaces?} → the line. The same words again: checked today. */
export function add({ repo, section, text, by = 'you', replaces }) {
  const sec = sectionOf(section), r = store.repo(repo);
  if (!sec) throw fail(`section is one of: ${SECTIONS.map((s) => s.key).join(', ')}.`);
  if (!r) throw fail(`There is no repo called "${repo}".`, 404);
  if (!has(r)) throw fail(r.borrowed ? `${repo} is somebody else's pack and can't be changed.` : 'Only a project has a playbook. Save this as a memory.');
  text = clean(mask(clean(text, 1200)), Infinity);
  if (!text) throw fail('A line needs words.');
  return store.withLock(() => {
    const o = load(repo), l = label(text), same = o.lines.find((x) => x.sec === sec && x.text === text);
    if (replaces && !o.lines.some((x) => x.id === replaces)) throw fail(`replaces: there is no line with the id ${replaces} in this playbook.`, 404);
    const gone = o.lines.filter((x) => x.id === replaces || x !== same && x.sec === sec && l && label(x.text) === l && !asRead(x)); // "Test: ..." takes the place of "Test: ..."
    const id = same?.id ?? idOf(repo, `${sec}\n${text}\n${Date.now()}`), x = { id, sec, text, by, at: today(), from: '' };
    o.lines = [...o.lines.filter((y) => !gone.includes(y) && y !== same), x];
    o.out = [...new Set([...o.out, ...gone.filter((y) => y.by === 'scan').map((y) => y.id)])]; o.seen = o.seen.filter((i) => !gone.some((y) => y.id === i) && i !== id);
    save(repo, o, { by, why: `playbook, ${SECTIONS.find((s) => s.key === sec).title}: "${text.slice(0, 120)}"` });
    return { line: x, gone, repo, title: SECTIONS.find((s) => s.key === sec).title };
  });
}
/** Which playbook holds the line with this id? */
export function find(id) {
  if (!/^p[a-z0-9]{4,}$/.test(String(id ?? ''))) return null;
  for (const s of store.brainIndex()) { const x = s.items.find((i) => i.y === 'p' && i.id === id); if (x) return { repo: s.slug, line: { id: x.id, sec: x.k, text: x.t, by: x.b, at: x.a, from: x.f ?? '' } }; }
  return null;
}
/** edit (new words), forget (stays out, also after the next scan), confirm (checked today) */
export function fix(id, action, { text, by = 'you' } = {}) {
  const at = find(id);
  if (!at) throw fail(`There is no line with the id ${id}.`, 404);
  if (!has(store.repo(at.repo))) throw fail('That playbook can\'t be changed.');
  if (!['edit', 'forget', 'done', 'confirm', 'settle'].includes(action)) throw fail('A playbook line can be changed with: edit, forget, confirm.');
  if (action === 'edit' && !clean(text ?? '')) throw fail('Say what the line should say, in text.');
  return store.withLock(() => {
    const o = load(at.repo), x = o.lines.find((l) => l.id === id);
    if (!x) throw fail(`There is no line with the id ${id}.`, 404);
    if (action === 'forget' || action === 'done') { o.lines = o.lines.filter((l) => l !== x); if (x.by === 'scan') o.out = [...new Set([...o.out, id])]; }
    else Object.assign(x, { at: today() }, x.by === 'scan' && action !== 'edit' ? {} : { by, from: '' }, action === 'edit' || text ? { text: clean(mask(clean(text, 1200)), Infinity), by, from: '' } : {});
    o.seen = o.seen.filter((i) => i !== id || x.by === 'scan' && action === 'confirm');
    save(at.repo, o, { by, why: `playbook, ${{ edit: 'changed', forget: 'taken out', done: 'finished', confirm: 'checked', settle: 'checked' }[action]}: "${x.text.slice(0, 120)}"` });
    return { repo: at.repo, line: action === 'forget' || action === 'done' ? null : x, was: at.line };
  });
}
/** Lines about what was really run (the hook saw it end well): one per kind, the newest. rows: [{sec, key, text, by}] */
export function ran(slug, rows, by) {
  if (!has(store.repo(slug)) || !rows.length) return;
  store.withLock(() => {
    const o = load(slug);
    for (const w of rows) { const id = idOf(slug, `ran\n${w.key}`); o.lines = [...o.lines.filter((x) => x.id !== id), { id, sec: w.sec, text: clean(mask(w.text), Infinity), by, at: today(), from: 'ran' }]; }
    save(slug, o, { by, why: `playbook, what was run: "${rows.at(-1).text.slice(0, 120)}"` });
  });
}
/** Two repos become one: what was written by hand comes along. → a change for store.write, or null */
export function moved(from, to) {
  const a = load(from), b = load(to), mine = a.lines.filter((x) => x.by !== 'scan' && !b.lines.some((y) => y.text === x.text));
  if (!mine.length && !a.loose.size) return null;
  return { op: 'doc', repo: to, name: NAME, text: mask(print({ ...b, lines: [...b.lines, ...mine], loose: new Map([...a.loose, ...b.loose]) }, store.repo(to).name)) };
}
export const mergeText = (base, mine, theirs, slug) => merge(base, mine, theirs, slug, store.repo(slug)?.name ?? slug);

/* ---------- questions about how ---------- */

const DO = {
  build: ['build', 'compile', 'bundle', 'assemble', 'apk'], test: ['test', 'tests', 'testing', 'check', 'checks', 'lint', 'typecheck', 'journey', 'verify', 'unittest'],
  deploy: ['deploy', 'deploying', 'deployment', 'release', 'publish', 'ship', 'online', 'production', 'rollout', 'upload'], run: ['run', 'start', 'serve', 'dev', 'locally', 'launch', 'preview', 'local'],
  migrate: ['migrate', 'migration', 'migrations', 'schema'], install: ['install', 'setup', 'sdk', 'jdk', 'java', 'ndk', 'toolchain', 'requirements', 'prerequisites'], rollback: ['rollback', 'restore', 'backup'],
};
const KIND = new Map(Object.entries(DO).flatMap(([k, l]) => l.map((w) => [stem(w), k])));
const HOW = /\bhow (?:do|does|can|should|to|would)\b|\bwhat(?:'s| is| are)? the (?:commands?|steps|way)\b|\b(?:commands?|steps) (?:to|for)\b|\bwhich command\b|\bkaise\b|कैसे/i;
/** "How do I deploy X": which kinds of command are meant. [] when it is no such question. */
export function wantsHow(text) {
  const t = String(text ?? ''), w = words(t.slice(0, 400));
  const kinds = [...new Set(w.map((x) => KIND.get(stem(x))).filter(Boolean))];
  if (!kinds.length) return [];
  const order = t.length < 140 && w.slice(0, 3).some((x) => KIND.get(stem(x)) && ['deploy', 'release', 'publish', 'ship', 'build', 'test', 'migrate', 'run'].includes(x));
  if (t.length < 100 && /\b(?:sdk|jdk|ndk|toolchain|prerequisites)\b|\b(?:which|needs?) java\b|\bjava version\b/i.test(t)) return ['install'];
  return HOW.test(t) || order ? kinds.filter((k, i, l) => k !== 'run' || l.length === 1) : [];
}
const WHO = /\bwho (?:owns?|decides?|approves?|handles|does|(?:is )?(?:allowed|responsible)|may|can|must|has to)\b|\bwhose (?:job|yes|call|work)\b|\bowners? of\b/i;
const OWNS = /\bowne[rd]s?\b|\bowns\b|\b(?:'s|his|her|their|\w+s) yes\b|\byes first\b|\basks? (?!before)[\w ]{2,30} (?:before|first)\b|\bdecides?\b|\bresponsible\b/i;
/** "Who owns the gateway work": the lines that say whose word counts, the ones about that very thing first. null when it is no such question. */
export function owners(items, text) {
  if (!WHO.test(String(text ?? '').slice(0, 300))) return null;
  const q = new Set(words(text).map(stem));
  return items.filter((x) => (x.y === 'p' ? x.k === 'owner' && x.b !== 'scan' || x.b !== 'scan' && OWNS.test(x.t) : x.y === 'm' && x.s !== 'guess' && ['rule', 'decision'].includes(x.k) && OWNS.test(x.t))).map((x) => ({ x, n: (OWNS.test(x.t) ? 2 : 0) + Math.min(3, words(x.t).filter((w, i, l) => l.indexOf(w) === i && q.has(stem(w))).length) + (x.y === 'p' && x.k === 'owner' ? 1 : 0) })).sort((a, b) => b.n - a.n).slice(0, 6).map((r) => r.x);
}
const ACTS = {
  ship: [/\b(?:push|deploy\w*|releas\w+|publish\w*|ship\w*|production|prod|live|online|upload)\b/i, /\bpush(?:es|ed|ing)?\b|\bdeploy|\breleas|\bpublish|\bproduction\b|--prod\b|\bupload|\bship(?:s|ped|ping)?\b|\bgo(?:es|ing)? (?:live|out|online)\b/i],
  pay: [/\b(?:pay\w*|refund\w*|charge\w*|price\w*|money)\b/i, /\bpay(?:s|ing|ments?)?\b|\bpric(?:e|es|ing)\b|\brefund|\bcharg|\bmoney\b|\blive keys?\b/i],
  wipe: [/\b(?:delet\w*|drop|wipe|reset|migrat\w*|database|schema)\b/i, /\bdelet|\bdrops?\b|\bwip(?:e|es|ing)\b|\bmigrat|\boverwrit|\bforce[- ]push/i],
};
const stands = (t, act) => new RegExp(`\\b(?:never|always|only|must|asks?|before|without|unless|don't|do not|not|no|yes|approval)\\b[^.;]{0,70}(?:${act.source})|(?:${act.source})[^.;]{0,50}\\b(?:only|without|before|unless|until|needs?|must|never)\\b`, 'i').test(t); // the action and the guard in one breath
/** Does the text ask to do something that rules may stand guard over? → [ship, pay, wipe] */
export const acts = (text) => { const t = String(text ?? '').slice(0, 400); return wantsHow(t).length || /^\W*(?:\w+\W+){0,2}(?:push|merge|delete|drop|wipe|refund|charge)\b/i.test(t) ? Object.keys(ACTS).filter((k) => ACTS[k][0].test(t)) : []; };
/** The rules among a repo's index items that stand guard over these actions (all three when none is named), the most telling first. */
export const guards = (items, kinds = Object.keys(ACTS)) => items.filter((x) => (x.y === 'm' ? x.k === 'rule' && x.s !== 'guess' : x.y === 'p' && ['rules', 'owner'].includes(x.k))).map((x) => ({ x, n: kinds.reduce((n, k) => n + (stands(x.t, ACTS[k][1]) ? 1 : 0), 0) + (x.b === 'scan' ? 0 : 0.5) })).filter((r) => r.n >= 1).sort((a, b) => b.n - a.n).map((r) => r.x);
/** Do these texts tell how to do it? kind: test, deploy */
export const tells = (texts, kind) => texts.some((t) => words(t.replace(/[:/_.-]/g, ' ')).some((w) => KIND.get(stem(w)) === kind));
/** Is the word one of those? A folder once called "test" is not meant by "how do I test Kite". */
export const isDoing = (w) => KIND.has(stem(w));
/** Lines of a playbook's index that answer it, the best first. */
export function answers(items, kinds) {
  const l = items.filter((x) => x.y === 'p' && (x.k === 'commands' || kinds.includes('install') && x.k === 'work' && /Set up once/.test(x.t))).map((x) => {
    const head = words(label(x.t) || x.t.slice(0, 60)).map((w) => KIND.get(stem(w))), body = words(x.t.replace(/[:/_-]/g, ' ')).map((w) => KIND.get(stem(w)));
    return { x, n: kinds.reduce((n, k) => n + (head.includes(k) ? 3 : 0) + (body.includes(k) ? 1 : 0), 0) + (x.b === 'scan' ? 0 : 1) - (/ stops when: | not in git, |(?:^|: )(?:Words for a new version|Android build tasks)/.test(x.t) ? 3 : 0) };
  }).filter((r) => r.n > 1 || r.n > 0 && kinds.length);
  // A note in somebody's own words that holds the command itself is worth more than what a file says
  const own = items.filter((x) => x.y === 'm' && x.b !== 'scan' && x.s !== 'guess' && ['fact', 'decision', 'task'].includes(x.k) && /`[^`]+\s[^`]+`|\b(?:npm|npx|vercel|wrangler|python3|git|bash|node) [a-z.]|\bgradlew\b|\.sh\b/.test(x.t)).map((x) => ({ x, n: kinds.filter((k) => words(x.t.slice(0, 160)).some((w) => KIND.get(stem(w)) === k)).length })).filter((r) => r.n).sort((a, b) => b.n - a.n || (b.x.a > a.x.a ? 1 : -1)).slice(0, 2);
  return [...own, ...l.sort((a, b) => b.n - a.n)].map((r) => r.x);
}
export const tokensOf = (l) => l.reduce((n, x) => n + estimate(x.text ?? x.t), 0);
