// Saving: one small memory at a time, after asking three questions. Is a secret in it? Do we know it? Does it clash?
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from './store.mjs';
import { clean, HEADING_FOR, KINDS, SRCS, today } from './md.mjs';
import { named, repoAt, waitingItems } from './recall.mjs';
import { follow } from './follow.mjs';
import { isOpen, keyOf, progress, projectRoot, said } from './now.mjs';
import { bothTrue, wonder, wondering } from './pairs.mjs';
import { sayOutdated } from './outdated.mjs';
import { add as addLine, find as findLine, fix, moved } from './playbook.mjs';
import { clash, closest, covered, findSecrets, hold, isUpdate, mask, oneSlot, search, similar, SOFT, stem, tokens, words } from './text.mjs';

const { fail, withLock } = store;
const RANK = { guess: 0, seen: 1, said: 2 };

const GAVE_UP = /\b(?:dropped|scrapped|abandoned|ditched|gave up on|given up on|stopped using|no longer us(?:e|ing))\b/i;
export function kindOf(text) {
  if (/^(?:please\s+)?(?:always|never|do not|don['’]t|must|only|no\s+\w+ing\b|hamesha|kabhi)\b|\bfrom now on\b/i.test(text)) return 'rule';
  if (/\b(?:prefers?|likes?|loves?|hates?|dislikes?|enjoys?|pasand)\b|पसंद/i.test(text)) return 'preference';
  if (GAVE_UP.test(text) && !/\b(?:uses?|using|now|instead|moved to|switched to|went with|replaced)\b/i.test(text)) return 'dropped';
  if (/\b(?:decided|chose|chosen|went with|dropped|moved from|switched|we will not|won['’]t)\b/i.test(text)) return 'decision';
  if (/^(?:to ?do|need to|remember to|must still|pending)\b|^next(?: step)?\s*:/i.test(text)) return 'task';
  return 'fact';
}
const ABOUT_ME = /^(?:i|my|mine|me|he|she|the person|user|likes?|loves?|hates?|prefers?|wants?|lives?|speaks?|works?)\b|\b(?:every agent|all projects|every project)\b/i;

/** Which repo a memory belongs to. Never invents one from a typo. */
export function placeFor({ repo, cwd, text = '', kind }) {
  const segs = store.brainIndex();
  if (repo) {
    const q = String(repo).trim(), low = q.toLowerCase(), slug = store.slugify(q);
    const exact = segs.find((s) => s.slug === slug || s.repo.name.toLowerCase() === low || s.repo.aliases.some((a) => a.toLowerCase() === low));
    const hit = exact ?? segs.find((s) => s.slug === named(q, segs).slugs[0]);
    if (hit) return hit.slug;
    if (/^(me|user|personal|general|global)$/i.test(q)) return 'you';
    return { create: { name: q } };
  }
  const who = named(text, segs).slugs.filter((s) => segs.find((x) => x.slug === s).repo.kind === 'project');
  if (who.length === 1) return who[0];
  const here = repoAt(cwd, segs);
  if (here && !(ABOUT_ME.test(text) && kind === 'preference')) return here;
  return here && !ABOUT_ME.test(text) ? here : 'you';
}
/** The folder an agent is in, when it is a real project the brain has not met. */
const newProject = (cwd) => { const d = projectRoot(cwd); return d && { name: path.basename(d), paths: [d] }; };

const plainName = (s) => store.slugify(s).replaceAll('-', '');
/**
 * The folder that belongs to a project an agent named, or null. Only a folder with the project's own name counts, never the
 * home folder, one that holds several projects, or one the brain already knows as something else.
 */
function folderFor(names, cwd) {
  if (!cwd) return null;
  const home = os.homedir(), root = projectRoot(cwd), dir = root ?? path.resolve(cwd), is = (f) => { try { return fs.statSync(f).isDirectory(); } catch { return false; } };
  if ([home, path.dirname(dir)].includes(dir) || !is(dir) || !names.some((n) => plainName(n) === plainName(path.basename(dir)))) return null;
  try { if (fs.realpathSync(dir) === fs.realpathSync(home)) return null; } catch { return null; }
  let inside = 0;
  try { for (const e of fs.readdirSync(dir, { withFileTypes: true })) if (e.isDirectory() && is(path.join(dir, e.name, '.git')) && ++inside > 1) return null; } catch { return null; }
  const owner = repoAt(dir);
  if (owner && (!is(path.join(dir, '.git')) || store.repo(owner).paths.some((p) => { try { return fs.realpathSync(store.expand(p)) === fs.realpathSync(dir); } catch { return false; } }))) return null; // a project of its own may lie inside another's folder
  return dir;
}
/** A project was named: if the agent works in its folder, the two belong together from now on, and so does what was noted there. */
function tie(slug, o, by) {
  if (!o.repo || !o.cwd || slug === 'you') return slug;
  const old = typeof slug === 'string' ? store.repo(slug) : null;
  if (old && (old.paths.length || old.borrowed || old.kind === 'you')) return slug;
  const dir = folderFor(old ? [old.name, old.slug, ...old.aliases] : [slug.create.name], o.cwd);
  if (!dir) return slug;
  if (!old) return { create: { ...slug.create, paths: [dir] } };
  store.updateRepo(slug, { paths: [dir] }, { by, why: 'its folder' });
  keyOf(o.cwd);
  return slug;
}

// Words whose coming or going does not change what a sentence says
const EMPTY = new Set('a an the is are was be of it its it\'s we i my our your this that these those please now should will do does did has have had and also really just very too so there here in on at to for with as always currently he she they his her their'.split(' ').map(stem));
const extra = (a, b) => { const B = new Set(words(b).map(stem)); return words(a).map(stem).filter((w) => !EMPTY.has(w) && !B.has(w)); };
// "in the office" or "at 5" must not vanish as filler when they are the only difference
const order = (s) => words(s).filter((w) => /^(?:in|on|at|to|for|with|before|after|from|by)$/.test(w)).join(' ');

// Words that say the old text is over
const OVER = /\b(?:dropped|scrapped|abandoned|ditched|gave up|stopped|no longer|not any ?more|instead of|rather than|replaced|moved (?:from|away|to)|switched|changed (?:to|from)|is gone|used to|until now|ab nahi)\b/i;
const DOES = new Set('use uses used run runs keep keeps work works need needs through via'.split(' ').map(stem));
const BUT = /\b(?:only|except|unless|but|not|never|without|if|when|sirf|agar|lekin|magar|instead|until|till|staging|test|local|beta)\b/i;
/** 'same' adds nothing, 'over' takes the old one's words and says they no longer hold, 'more' says the same and adds to it, null is something else. */
export function repeat(old, now) {
  const fresh = extra(now, old), lost = extra(old, now);
  if (OVER.test(now) && !OVER.test(old) && fresh.length && fresh.length <= 8 && words(old).map(stem).filter((w) => !EMPTY.has(w)).length >= 2 && !lost.filter((w) => !DOES.has(w)).length) return 'over';
  const O = words(old).filter((w) => !EMPTY.has(stem(w))), N = words(now).filter((w) => !EMPTY.has(stem(w)));
  if (O.length >= 2 && words(old).length >= 3 && N.length > O.length && N.length <= O.length + 7 && O.every((w, i) => N[i] === w) && !BUT.test(now)) return 'more'; // word for word, and then it goes on
  if (similar(old, now) < 0.72 || clash(old, now)) return null;
  if (!fresh.length && (!lost.length || order(old).includes(order(now)))) return lost.length && lost.length > 3 ? null : 'same';
  if (!lost.length && fresh.length <= 5 && words(old).length >= 4 && order(now).includes(order(old))) return 'more';
  return null;
}

/** What a memory said before, to keep beside what it says now. */
const past = (m) => ({ text: m.text, at: m.at });
const ask = (old, now) => `Earlier: "${old}" Now: "${now}"`;
const RANKED = ['more', 'over', 'same'];
function look(text, slug, not = []) { // what the repo already says about this
  const seg = store.brainIndex().find((s) => s.slug === slug);
  if (!seg) return { same: null, against: [] };
  const against = [];
  let same = null;
  hold(text);
  // Everything is compared, not only what search would find: "use npm" and "use pnpm" share no telling word
  const list = seg.items.length <= 4000 ? seg.items : search(seg, text, { limit: 400 }).map((h) => seg.items[h.i]);
  for (const x of list) {
    if (x.y !== 'm' || not.includes(x.id)) continue;
    const kind = repeat(x.t, text);
    if (kind && (!same || RANKED.indexOf(kind) > RANKED.indexOf(same.kind))) same = { kind, m: store.toMemory(seg, x) };
    if (kind) continue;
    const c = clash(x.t, text);
    if (c) against.push({ m: store.toMemory(seg, x), ...c });
  }
  return { same, against: against.slice(-3).reverse() }; // the newest few
}

// A decision about Kite may be filed under the person, or under another project, and still end a rule that stands in Kite.
const DENY = /^(?:no|not|never|without|cannot|zero|none|nothing|nahi|mat|bina|don['’]?t|doesn['’]?t|won['’]?t|can['’]?t|mustn['’]?t|isn['’]?t|aren['’]?t)$/;
/** One of the two says no to a thing that the other speaks of as there: "no internet permission", "internet permission, only for updates". */
export function turned(a, b) {
  const pairsOf = (s) => {
    const out = new Map();
    for (const part of s.toLowerCase().split(/[.;:!?]\s|[,()"“”]/)) {
      const w = part.split(/[^\p{L}\p{N}'’]+/u).map((x) => x.replace(/^['’]+|['’]+$/g, '')).filter(Boolean), solid = w.map((x, i) => [x, i]).filter(([x]) => x.length > 2 && !EMPTY.has(stem(x)) && !DENY.test(x) && !SOFT.has(stem(x)));
      for (let i = 0; i + 1 < solid.length; i++) if (solid[i + 1][1] - solid[i][1] === 1) { const k = `${stem(solid[i][0])} ${stem(solid[i + 1][0])}`, no = w.slice(Math.max(0, solid[i][1] - 5), solid[i][1]).some((x) => DENY.test(x)); (out.get(k) ?? out.set(k, []).get(k)).push(no); }
    }
    return out;
  };
  const A = pairsOf(a), B = pairsOf(b);
  for (const [k, x] of A) { const y = B.get(k); if (y && (x.every(Boolean) && y.some((n) => !n) || y.every(Boolean) && x.some((n) => !n))) return k; }
  return '';
}
const LAID = ['rule', 'decision'];
function elsewhere(text, slug, kind, src) {
  if (!LAID.includes(kind) || src === 'guess') return [];
  const segs = store.brainIndex(), names = (s) => [s.repo.name, s.slug, ...s.repo.aliases].filter((n) => n.length > 2).map((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?:['’]s)?(?![\\p{L}\\p{N}])`, 'giu'));
  const speaks = (s, t) => names(s).some((re) => t.search(re) >= 0), bare = (s, t) => names(s).reduce((x, re) => x.replace(re, ' '), t).replace(/\s+/g, ' ').trim();
  const mine = segs.find((s) => s.slug === slug), out = [];
  const against = (s, about, x) => { if (x.y !== 'm' || !LAID.includes(x.k) || x.s === 'guess') return; const a = bare(about, x.t), b = bare(about, text), c = clash(a, b) || (turned(a, b) && { type: 'turned', why: 'one says no to what the other counts on' }); if (c) out.push({ m: store.toMemory(s, x), ...c }); };
  for (const s of segs) {
    if (s.slug === slug || s.repo.borrowed) continue;
    if (s.repo.kind === 'project' && speaks(s, text)) for (const x of s.items) against(s, s, x); // it names that project
    else if (mine && mine.repo.kind === 'project') for (const x of s.items) if (x.y === 'm' && speaks(mine, x.t)) against(s, mine, x); // that one names this project
  }
  return out.slice(-2);
}

const DONE = /\b(?:done|finished|completed?|ready)\b|\bho (?:gaya|gayi|chuka)\b|\b(?:kar|bana) diya\b/i;
const NOT_DONE = /^(?:not|never|almost|nearly|half|partly|will|would|should|must|needs?|when|if|until|once|before|after|soon|be|yet|nahi|start|started|begin|began|percent|by)$/;
const MAKE = new Set('finish complete build make do create write design implement add work set get connect'.split(' ').map(stem)); // finishing the thing is all they ask
const ROOTS = { written: 'write', wrote: 'write', sent: 'send', built: 'build', made: 'make', did: 'do', bought: 'buy', paid: 'pay', shot: 'shoot', drawn: 'draw', drew: 'draw', found: 'find', chosen: 'choose', chose: 'choose', taken: 'take', took: 'take' };
const VALUE = /^(?:\d.*|january|february|march|april|may|june|july|august|september|october|november|december|\w+day)$/;
const plainWords = (t) => words(t).filter((w, i) => !i || tokens(w).length);
/** Does a note say that an open item is finished? 'yes', 'maybe' or ''. */
export function finishes(open, note) {
  const mine = words(open), W = plainWords(open.replace(/^(?:(?:next(?: step)?|to ?do|pending|still open)\s*[:\-]?\s*|(?:need|remember) to\s+)+/i, '')), N = words(note);
  if (/\?/.test(note) || W.length < 2 || N.some((w) => NOT_DONE.test(w) && !mine.includes(w))) return '';
  const root = (w) => stem(ROOTS[w] ?? w), verb = root(W[0]), said = new Set(N.map(root));
  const did = N.some((w) => w !== W[0] && (root(w) === verb || w === `${W[0]}ed`)); // "fix" was asked, "fixed" is said
  if (!did && !DONE.test(note)) return '';
  const things = W.slice(1), miss = things.filter((w) => !said.has(root(w)));
  const all = !/\b(?:except|apart from|besides|but|though|only|mostly|sirf|bas)\b/i.test(note);
  if (!miss.length) return all && (did || MAKE.has(verb)) ? 'yes' : 'maybe';
  if (miss.some((w) => VALUE.test(w)) && N.some((w) => VALUE.test(w) && !mine.includes(w))) return ''; // another month's invoice
  return miss.length <= things.length / 2 ? 'maybe' : '';
}

/** The line a scan wrote about a project ("X's README.md says: ...") is also its headline: when that goes, the headline goes with it. */
const headline = (old, text = '') => { const r = old.by === 'scan' && store.repo(old.repo); return r?.about && old.text.endsWith(r.about.slice(-60)) ? [{ op: 'repo', slug: r.slug, patch: { about: text.slice(0, 300) } }] : []; };
/** Up to four notes on the same subject. The agent judges; the person decides. */
function near4(text, slug, kind, not) {
  const segs = store.brainIndex().filter((s) => s.slug === slug || (s.slug === 'you' && ['rule', 'preference'].includes(kind)));
  const list = segs.flatMap((s) => (s.items.length <= 4000 ? s.items : search(s, text, { limit: 400 }).map((h) => s.items[h.i])).filter((x) => x.y === 'm' && !(x.b === 'scan' && x.k === 'fact') && !not.includes(x.id)).map((x) => ({ id: x.id, text: x.t, repo: s.slug })));
  const alike = list.filter((x) => oneSlot(x.text, text)).slice(-3).reverse(), ids = new Set(alike.map((x) => x.id));
  return [...alike.map((x) => ({ ...store.memory(x.id), alike: true })), ...closest(text, list).filter((x) => !ids.has(x.id)).slice(0, 3).map((x) => store.memory(x.id))].slice(0, 4);
}
const openItems = (slug) => (store.brainIndex().find((s) => s.slug === slug)?.items ?? []).filter((x) => x.y === 'm' && isOpen(x));

/**
 * Save one memory.
 * status: 'saved' · 'known' (already there, strengthened) · 'clash' (kept, but it disagrees with `others`) ·
 *         'changed' (it took the place of an older one, now in memory.was) · 'state' (how far the work is: the baton) ·
 *         'secret' (saved without the secret) · 'waiting' (a guess: in the inbox until the person says yes)
 * `close`: up to four memories on the same subject, for the calling agent to judge: change({ids:[new, old], action:'clash'}).
 *   A row with `alike: true` is the same sentence with one spot different: they may not both be true.
 * `closed`: open items this one finished.
 * `note` is one plain sentence for the calling agent.
 */
export function remember(o) {
  store.open();
  const line = o.replaces && findLine(o.replaces);
  if (o.section || line) { // a line of the playbook
    const place = o.repo || !line ? placeFor({ repo: o.repo, cwd: o.cwd, text: o.text ?? '', kind: 'fact' }) : line.repo;
    if (typeof place === 'object') throw fail(`There is no repo called "${place.create.name}". Save one memory in it first.`, 404);
    const r = addLine({ repo: place, section: o.section ?? line.line.sec, text: o.text ?? '', by: o.by || 'you', replaces: o.replaces }), hid = findSecrets(o.text ?? '').length > 0;
    return { status: 'playbook', memory: { ...r.line, repo: place }, others: r.gone, section: r.title, secret: hid, note: `${r.gone.length ? `It took the place of "${r.gone[0].text}".` : ''}${hid ? ' The secret in it was not kept.' : ''}`.trim() };
  }
  const rawText = clean(o.text ?? '');
  // What is a secret in the sentence is a secret in the name, the path and the heading too, even where nothing says so
  const hush = findSecrets(rawText).map((x) => rawText.slice(x.start, x.end)).filter((x) => x.length > 4);
  if (hush.length) { o = { ...o }; for (const k of ['repo', 'heading', 'link', 'when', 'by', 'file']) if (typeof o[k] === 'string') o[k] = hush.reduce((t, x) => (t.length > 5 && x.toLowerCase().includes(t.toLowerCase()) ? '[hidden: secret]' : t.replaceAll(x, '[hidden: secret]')), o[k]); if (o.tags) o.tags = o.tags.filter((t) => !hush.some((x) => String(t).includes(x))); }
  const by = o.by || 'you', src = SRCS.includes(o.src) ? o.src : 'said';
  if (!rawText && !o.file) throw fail('There is nothing to remember in that.');
  const secret = findSecrets(`${rawText} ${o.when ?? ''}`).length > 0, text = clean(mask(rawText));
  if (o.kind === 'state' && text) {
    const slug = tie(placeFor({ repo: o.repo, cwd: o.cwd, text, kind: 'fact' }), o, by);
    const before = typeof slug === 'string' && slug !== 'you' ? progress(slug)?.text : undefined;
    const repo = said({ repo: typeof slug === 'string' ? slug : null, cwd: o.cwd, text, by });
    if (!repo) return { status: 'state', memory: null, others: [], repo: null, note: 'The person turned this off, so it was not kept.' };
    return { status: 'state', memory: null, others: [], repo: repo[0] === '+' ? null : repo, before: before === text ? undefined : before, note: 'The next agent in this project sees it first.' };
  }
  const kind = KINDS.includes(o.kind) ? o.kind : kindOf(text);
  if (o.heading) clean(o.heading, 120); // says so when it is too long
  const told = /^\d{4}-\d\d-\d\d(?!\d)/.exec(o.file ? '' : o.when ?? '')?.[0], at = told && !Number.isNaN(Date.parse(told)) && told <= today() ? told : today(); // from an old chat: as old as its words
  const more = o.waited ? { inbox: o.waited } : undefined; // so that undo can put it back in the inbox
  return withLock(() => {
    let slug = placeFor({ repo: o.repo, cwd: o.cwd, text, kind });
    if (o.repo === undefined && slug === 'you' && !ABOUT_ME.test(text) && kind !== 'preference') { const p = newProject(o.cwd); if (p) slug = { create: p }; }
    slug = tie(slug, o, by);
    if (src === 'guess' && !o.file && !o.confirmed) {
      const [item] = inboxAdd([{ text, repo: typeof slug === 'string' ? slug : slug.create.name, kind, src, by, link: o.link }]);
      return { status: 'waiting', memory: item ?? null, others: [], note: item ? 'A guess waits for the person. Ask them when it fits, then confirm it.' : 'Known already, or turned down before. Nothing to do.' };
    }
    if (typeof slug === 'object') slug = store.createRepo(slug.create, { by, why: `new repo ${slug.create.name}` }).slug, keyOf(o.cwd);
    if (store.repo(slug)?.borrowed) throw fail(`${slug} is somebody else's pack and can't be changed. Save it to one of the person's own repos.`);

    if (o.file) {
      const type = /^https?:/i.test(o.file) ? 'link' : /\.(png|jpe?g|gif|svg|webp|heic|mp4|mov|webm|mp3|wav|m4a|psd|fig|ai|blend)$/i.test(o.file) ? 'media' : 'file';
      let file = String(o.file).trim();
      if (type !== 'link' && !path.isAbsolute(store.expand(file)) && o.cwd) file = path.resolve(o.cwd, file);
      const c = { op: 'file', repo: slug, file: { path: file, what: text, when: o.when ?? '', type } };
      const commit = store.write(c, { by, why: 'where something is' });
      follow(slug, { ms: 300 }); // so that it is known again when it moves
      const f = store.repo(slug).files.find((x) => x.id === c.id);
      return { status: secret ? 'secret' : commit ? 'saved' : 'known', memory: { ...f, repo: slug, text: `${f.path} ${f.what}`.trim() }, others: [], note: f.exists ? 'Noted where it is.' : 'Noted, though nothing is at that path right now.' };
    }

    const memory = { text, kind, src, by, at, tags: o.tags ?? [], heading: o.heading, link: o.link };
    const done = (status, id, others = [], note = '') => ({ status: secret && status !== 'clash' ? 'secret' : status, memory: store.memory(id), others, note: secret ? `${note} The secret itself was not kept, only what it is. If the person wants it stored safely, they can type it into: memtry vault add NAME`.trim() : note });

    if (o.replaces) {
      const old = store.memory(o.replaces);
      if (!old) throw fail(`replaces: there is no memory with the id ${o.replaces}.`, 404);
      if (store.repo(old.repo)?.borrowed) throw fail('That memory is from a borrowed pack and stays as it is.');
      const c = { op: 'add', repo: o.repo ? slug : old.repo, memory: { ...memory, kind: o.kind ? kind : old.kind, heading: o.heading ?? old.heading, supersedes: old.id, was: past(old) } };
      const ops = [{ op: 'remove', repo: old.repo, id: old.id }, ...partners(old).map((m) => ({ op: 'edit', repo: m.repo, id: m.id, patch: { disputed: undefined } })), c, ...headline(old, text)];
      const away = aside(c.repo, text, [old.text], o.waited?.id);
      store.write(ops, { by, more: { ...more, ...away.more }, why: `replaces "${old.text.slice(0, 80)}"` });
      away.go();
      return done('changed', c.id, [old], `Before: "${old.text}" Carry over anything still true.`);
    }

    // "Fixed the login" is not "Fix the login" said twice: it ends it
    const ends = isOpen(memory) ? [] : openItems(slug).map((x) => ({ m: store.memory(x.id), how: finishes(x.t, text) })).filter((x) => x.how && x.m.at <= at);
    const { same, against } = look(text, slug, ends.map((x) => x.m.id));
    // What a scan copied out of the very paper this was read in is the same thing in other words, not a second voice
    if (memory.link?.startsWith('file:')) { const from = path.basename(memory.link); for (let i = against.length; i--;) if (against[i].m.by === 'scan' && against[i].m.text.includes(` ${from} says: `)) against.splice(i, 1); }
    if (!same) against.push(...elsewhere(text, slug, kind, src).filter((a) => !against.some((b) => b.m.id === a.m.id)));
    if (same?.kind === 'over' && same.m.at <= at) { // it says itself that the old one no longer holds
      const old = same.m, add = { op: 'add', repo: slug, memory: { ...memory, id: store.newId(), kind: o.kind ? kind : old.kind, heading: o.heading ?? old.heading, supersedes: old.id, was: past(old) } }, away = aside(slug, text, [old.text], o.waited?.id);
      store.write([{ op: 'remove', repo: slug, id: old.id }, ...partners(old).map((m) => ({ op: 'edit', repo: m.repo, id: m.id, patch: { disputed: undefined } })), add], { by, more: { ...more, ...away.more }, why: `replaces "${old.text.slice(0, 80)}"` });
      away.go();
      return done('changed', add.memory.id, [old], `It took the place of "${old.text}" (${old.at}), which is kept as what was true before.`);
    }
    if (same && same.kind !== 'over') {
      const m = same.m, better = RANK[src] >= RANK[m.src];
      const patch = { n: Math.min(99, (m.n ?? 1) + 1), at: m.at > at ? m.at : at }, away = aside(slug, text, [], o.waited?.id, src);
      if (RANK[src] > RANK[m.src]) patch.src = src;
      if (same.kind === 'more' && better) patch.text = text;
      store.write({ op: 'edit', repo: slug, id: m.id, patch }, { by, more: { ...more, ...away.more }, why: patch.text ? 'said again, with more detail' : 'said again' });
      away.go();
      return done('known', m.id, [], patch.text ? 'Known already; the new detail was added.' : 'Known already.');
    }
    // What the person says beats what an agent only supposed
    const weak = src === 'said' ? against.filter((a) => a.m.src === 'guess') : [], strong = against.filter((a) => !weak.includes(a));
    const add = { op: 'add', repo: slug, memory: { ...memory, id: store.newId(), ...(weak[0] ? { supersedes: weak[0].m.id } : {}), ...(strong[0] ? { disputed: strong[0].m.id } : {}) } };
    const ops = [...weak.map((a) => ({ op: 'remove', repo: a.m.repo, id: a.m.id })), add, ...strong.map((a) => ({ op: 'edit', repo: a.m.repo, id: a.m.id, patch: { disputed: add.memory.id } }))];
    const closed = ends.filter((x) => x.how === 'yes').map((x) => x.m), maybe = ends.filter((x) => x.how === 'maybe').map((x) => ({ ...x.m, open: true })).slice(0, 2);
    ops.push(...closed.map((m) => ({ op: 'remove', repo: slug, id: m.id })));
    const away = aside(slug, text, weak.map((a) => a.m.text), o.waited?.id, src);
    store.write(ops, { by, more: { ...more, ...away.more }, why: strong.length ? 'saved, but it disagrees with something' : closed.length ? `saved, and it finished "${closed[0].text.slice(0, 80)}"` : 'saved' });
    away.go();
    const close = [...maybe, ...near4(text, slug, kind, [add.memory.id, ...[...against.map((a) => a.m), ...maybe, ...closed].map((m) => m.id)])].slice(0, 4);
    for (const x of close) if (x.alike) wonder({ id: add.memory.id, text }, x);
    const ended = closed.length ? { closed } : {};
    if (!strong.length) return { ...done('saved', add.id, weak.map((a) => a.m), [weak.length && 'It replaced an unconfirmed guess.', closed.length && `That closes the open item "${closed.map((m) => m.text).join('" and "')}".`].filter(Boolean).join(' ')), close, ...ended };
    const old = strong[0].m, r = { ...done('clash', add.id, strong.map((a) => a.m)), close, ...ended };
    r.ask = old.repo === slug ? `Earlier you said: "${old.text}" Now: "${text}" Which is right?` : `In ${store.repo(old.repo).kind === 'you' ? 'your own notes' : store.repo(old.repo).name} it says: "${old.text}" Now: "${text}" Which holds${old.repo === 'you' ? '' : ` for ${store.repo(old.repo).name}`}?`;
    r.note = (isUpdate(text) && src === 'said'
      ? `Looks like a change of plan. If so: change {id:"${add.id}", action:"settle"} keeps the new one.`
      : `Both are kept for now. If they can't both be true, ask the person: ${r.ask}`)
      + ` Settle with the id that is right${isUpdate(text) ? '' : ', add text for a third version'}. If both are fine: change {id:"${add.id}", action:"confirm"}.` + (secret ? ' The secret in it was not kept.' : '');
    return r;
  });
}

/** Many at once, one commit. Skips what is known; doesn't look for clashes. → {commit, added, known} */
export function rememberMany(list, { by = 'scan', why = '' } = {}) {
  store.open();
  return withLock(() => {
    const ops = [], fresh = new Map(), have = new Map();
    let known = 0;
    for (const o of list) {
      const text = clean(mask(clean(o.text ?? '')));
      if (!text) continue;
      const slug = placeFor({ repo: o.repo ?? 'you', text });
      if (typeof slug === 'object') throw fail(`There is no repo called "${o.repo}". Create it first.`, 404);
      const key = words(text).join(' ');
      if (!have.has(slug)) have.set(slug, new Set((store.repo(slug)?.context ?? []).flatMap((g) => g.items.map((m) => words(m.text).join(' ')))));
      if (have.get(slug).has(key) || fresh.has(slug + key)) { known++; continue; }
      fresh.set(slug + key, 1);
      ops.push({ op: 'add', repo: slug, memory: { ...o, repo: undefined, text, kind: KINDS.includes(o.kind) ? o.kind : kindOf(text), src: SRCS.includes(o.src) ? o.src : 'seen', by: o.by || by } });
    }
    return { commit: ops.length ? store.write(ops, { by, why }) : null, added: ops.length, known };
  });
}

// ------------------------------------------------------------------ settling

function partners(m) {
  const out = [];
  for (const s of store.brainIndex()) for (const x of s.items) if (x.y === 'm' && x.id !== m.id && (x.d === m.id || m.disputed === x.id)) out.push(store.toMemory(s, x));
  for (const [a, b] of wondering(store.memory)) { const o = a.id === m.id ? b : b.id === m.id ? a : null; if (o && !out.some((x) => x.id === o.id)) out.push(o); }
  return out;
}
/** A memory, or a line of a playbook that looks like one. */
const eitherOf = (id) => { const l = findLine(id); return l ? { id, repo: l.repo, text: l.line.text, kind: 'fact', src: l.line.by === 'scan' ? 'seen' : 'said', by: l.line.by, at: l.line.at || today(), heading: 'Playbook' } : store.memory(id); };
/** The person says which is right: an older note, or what was read from the project (or that both are fine). null: not such a pair */
function settleState(id, action, text, by) {
  if (!['settle', 'confirm'].includes(action)) return null;
  const two = id.split('~'), pairs = wondering(eitherOf).filter(([a, b]) => (findLine(a.id) || findLine(b.id)) && (two.length === 2 ? two.includes(a.id) && two.includes(b.id) : [a.id, b.id].includes(id)));
  if (!pairs.length) return null;
  if (action === 'settle' && two.length === 2 && text === undefined) throw fail('Give the id of the one that is right, or a new text.');
  if (action === 'settle' && pairs.length > 1 && pairs.every(([, b]) => b.id === id)) throw fail(`More than one note speaks against that line. Forget or edit them one by one: ${pairs.map(([a]) => a.id).join(', ')}.`);
  for (const [a, b] of pairs) {
    if (action === 'settle' && text !== undefined) change({ id: a.id, action: 'edit', text, by });
    else if (action === 'settle' && b.id === id) change({ id: a.id, action: 'forget', by });
    else { bothTrue(a, b); if (!findLine(a.id)) change({ id: a.id, action: 'confirm', by }); }
  }
  const [a] = pairs[0], m = store.memory(id);
  if (m && partners(m).length) return null; // it also disagrees with another memory: that is settled the usual way
  return { status: 'ok', memory: eitherOf(a.id), others: [] };
}
/** {disputes:[{id, a, b, question, maybe?}], inbox:[...]}: a is the older one. `maybe`: nobody has said yet whether both can be true. */
export function settleList() {
  const all = new Map(), disputes = [], seen = new Set();
  for (const s of store.brainIndex()) for (const x of s.items) if (x.y === 'm') all.set(x.id, store.toMemory(s, x));
  for (const m of all.values()) {
    const o = m.disputed && all.get(m.disputed);
    if (!o) continue;
    const key = [m.id, o.id].sort().join('~');
    if (seen.has(key)) continue;
    seen.add(key);
    const [a, b] = (o.disputed === m.id && m.at === o.at ? m.id === lastSaved(m.id, o.id) : m.at > o.at) ? [o, m] : [m, o];
    disputes.push({ id: `${a.id}~${b.id}`, a, b, question: `${ask(a.text, b.text)} Which is right?` });
  }
  // An older note beside what the project itself says now. Both can be settled like any other two.
  for (const [a, b] of wondering(eitherOf)) if (!all.has(b.id) || !all.has(a.id)) disputes.push({ id: `${a.id}~${b.id}`, a, b, repo: a.repo, maybe: true, ...(b.by === 'scan' ? { state: true } : {}), question: `${ask(a.text, b.text)} ${b.by === 'scan' ? sayOutdated(b.text) : 'Is the first one done?'}` });
  for (const [a, b] of wondering((id) => all.get(id))) if (!seen.has([a.id, b.id].sort().join('~'))) disputes.push({ id: `${b.id}~${a.id}`, a: b, b: a, maybe: true, question: `${ask(b.text, a.text)} Can both be true?` });
  return { disputes, inbox: waitingItems() };
}
function lastSaved(x, y) { // same day: the history knows which came second
  const l = store.commits();
  for (let i = l.length - 1; i >= 0; i--) for (const it of l[i].items ?? []) if (it.op === 'add' && (it.id === x || it.id === y)) return it.id;
  return y;
}

const inbox = () => store.jsonl('inbox.jsonl');
const mark = (t) => createHash('sha256').update(words(t).join(' ')).digest('hex').slice(0, 16);
const NO = 'state/turned-down.json';
const refused = () => { try { return JSON.parse(fs.readFileSync(path.join(store.home(), NO), 'utf8')); } catch { return []; } };
/** Never learn this again by yourself. */
export const turnDown = (text) => store.withLock(() => store.writeAtomic(path.join(store.home(), NO), JSON.stringify([...refused(), mark(text)].slice(-2000))));
/** Undo of the above. False when it wasn't turned down. */
export const allowAgain = (text) => store.withLock(() => { const l = refused(), m = mark(text); if (!l.includes(m)) return false; store.writeAtomic(path.join(store.home(), NO), JSON.stringify(l.filter((x) => x !== m))); return true; });
/** → a test: was this turned down before? */
export const turnedDown = () => { const l = new Set(refused()); return (text) => l.has(mark(text)); };
/** Does the brain say this already, in this repo or about the person? */
export const known = (text, repo) => [...new Set([repo, 'you'])].some((r) => look(text, r).same);

/**
 * Overheard sentences that this save makes pointless: they say the same, or speak of what was just replaced. A yes to one of
 * those would bring the old rule back. They stay in the history, so that undo returns them.
 */
function aside(repo, text, old = [], not, src = 'said') {
  const again = (w) => repeat(w.text, text) || repeat(text, w.text) || old.some((t) => repeat(t, w.text) || repeat(w.text, t));
  const gone = inbox().read().filter((w) => w.id !== not && w.by === 'scan' && !w.weak && (again(w) || w.repo === repo && (covered(w.text, text) >= 0.8 && !clash(w.text, text) || src === 'said' && clash(w.text, text)))
    || w.id !== not && w.weak && w.repo === repo && (repeat(w.text, text) || repeat(text, w.text) || covered(w.text, text) >= 0.7 && !clash(w.text, text)
    || old.some((t) => repeat(t, w.text) || repeat(w.text, t) || similar(t, w.text) >= 0.5 || covered(w.text, t) >= 0.6 || covered(t, w.text) >= 0.6)));
  const ids = new Set(gone.map((x) => x.id));
  return { more: gone.length ? { aside: gone } : {}, go: () => { if (gone.length) inbox().update((l) => l.filter((x) => !ids.has(x.id))); } };
}
/** What was saved in this chat, or by this agent in the last two hours. */
const savedIn = (session, by) => store.commits().slice(-60).filter((c) => (session && c.session === session) || (c.by === by && Date.now() - Date.parse(c.at) < 72e5)).flatMap((c) => (c.items ?? []).filter((i) => i.op !== 'remove').map((i) => i.text));

/** Things heard but not confirmed. Skips what is known, waiting, or was turned down before. Returns what was added. */
export function inboxAdd(items) {
  store.open();
  return withLock(() => {
    const waiting = inbox().read(), no = turnedDown(), added = [];
    const heard = items.find((o) => o.weak), told = heard ? savedIn(heard.session, heard.by) : [];
    for (const o of items) {
      let text;
      try { text = clean(mask(clean(o.text ?? '', 600)), 700); } catch { continue; }
      if (!text || no(text) || [...waiting, ...added].some((w) => mark(w.text) === mark(text) || repeat(w.text, text) === 'same')) continue;
      const place = o.repo && store.repo(store.slugify(o.repo)) ? store.slugify(o.repo) : placeFor({ repo: o.repo, cwd: o.cwd, text, kind: o.kind });
      const slug = typeof place === 'string' ? place : null;
      if (slug && look(text, slug).same) continue;
      if (o.weak && told.some((t) => covered(text, t) >= 0.5 || covered(t, text) >= 0.6)) continue; // the agent saved it already, in its own words
      added.push({ id: 'i' + store.newId(), text, repo: slug ?? place.create.name, heading: o.heading ?? '', kind: KINDS.includes(o.kind) ? o.kind : kindOf(text), src: SRCS.includes(o.src) ? o.src : 'guess', by: o.by || 'you', at: o.at || store.nowIso(), ...(o.link ? { link: String(o.link).slice(0, 400) } : {}), ...(o.weak ? { weak: true } : {}), ...(o.about ? { about: mask(String(o.about)).slice(0, 120) } : {}) });
    }
    if (added.length) inbox().update(() => [...waitingItems(), ...added].slice(-200));
    return added;
  });
}

/** Mark memories as disagreeing with the first one, just as an automatic clash would. */
function dispute(ids, by) {
  ids = [...new Set(ids)].slice(0, 5);
  if (ids.length < 2) throw fail('Give the ids of the two memories that can\'t both be true, in ids.');
  return withLock(() => {
    const l = ids.map((id) => { const m = store.memory(id); if (!m) throw fail(`There is no memory with the id ${id}.`, 404); if (store.repo(m.repo)?.borrowed) throw fail('A memory from a borrowed pack can\'t be part of a dispute.'); return m; });
    const [a, ...rest] = l;
    // Each memory points at one other. A pair counts when either side points, so only free sides are used first.
    const fresh = rest.filter((m) => m.disputed !== a.id && a.disputed !== m.id);
    const ops = fresh.map((m) => (m.disputed && store.memory(m.disputed) && !(a.disputed && store.memory(a.disputed)) ? { op: 'edit', repo: a.repo, id: a.id, patch: { disputed: m.id } } : { op: 'edit', repo: m.repo, id: m.id, patch: { disputed: a.id } }));
    if (ops.length && !a.disputed && !ops.some((o) => o.id === a.id)) ops.push({ op: 'edit', repo: a.repo, id: a.id, patch: { disputed: fresh[0].id } });
    if (ops.length) store.write(ops, { by, why: 'these can\'t both be true' });
    const [old, now] = l.length === 2 && lastSaved(a.id, rest[0].id) === a.id ? [rest[0], a] : [a, rest[0]];
    return { status: 'clash', memory: store.memory(a.id), others: rest.map((m) => store.memory(m.id)), ask: `Earlier you said: "${old.text}" Now: "${now.text}" Which is right?` };
  });
}

/** Undo for the inbox: the item waits again, as if nobody had answered. */
export function backToInbox(item) {
  return withLock(() => {
    store.writeAtomic(path.join(store.home(), NO), JSON.stringify(refused().filter((m) => m !== mark(item.text))));
    if (inbox().read().some((x) => x.id === item.id)) return false;
    inbox().append([item]);
    return true;
  });
}

/**
 * settle {ids:[right, wrong]} works without a clash before it.
 * edit {text} · forget · done: an open item is finished · clash {ids:[a, b]}: these two can't both be true · settle (this id is right; with text, a third version) · confirm (inbox: save it; dispute: both are fine)
 * → {status, memory, others[]}
 */
export function change({ id, ids, action, text, by = 'you' }) {
  store.open();
  if (action === 'clash') return dispute([...(Array.isArray(ids) ? ids : String(ids ?? '').split(/[\s,]+/)), id].map((x) => String(x ?? '').trim()).filter(Boolean), by);
  let wrong = [];
  if (action === 'settle' && ids?.length) { // [the right one, the wrong ones], with or without a clash before
    const l = [...new Set((Array.isArray(ids) ? ids : String(ids).split(/[\s,]+/)).map((x) => String(x ?? '').trim()).filter(Boolean))].slice(0, 6);
    id = String(id ?? '').trim() || l[0];
    wrong = l.filter((x) => x !== id);
  }
  id = String(id ?? '').trim();
  const state = settleState(id, action, text, by); if (state) return state;
  if (findLine(id)) { const r = fix(id, action, { text, by }); return { status: 'ok', memory: r.line && { ...r.line, repo: r.repo }, others: r.line ? [] : [{ ...r.was, repo: r.repo }] }; }
  if (text !== undefined && text !== null) { text = clean(text); if (!text) throw fail('A memory needs words. To remove it, use forget.'); } else text = undefined;
  const secret = text !== undefined && findSecrets(text).length > 0;
  const result = (status, mid, others = []) => ({ status: secret ? 'secret' : status, memory: mid ? store.memory(mid) : null, others, ...(secret ? { note: 'Saved without the secret in it.' } : {}) });
  return withLock(() => {
    const waiting = inbox().read().find((x) => x.id === id);
    if (waiting) {
      if (action === 'edit') { inbox().update((l) => l.map((x) => (x.id === id ? { ...x, text: clean(mask(text ?? x.text)) } : x))); return { status: 'ok', memory: { ...waiting, text: mask(text ?? waiting.text) }, others: [] }; }
      if (action === 'confirm' || action === 'settle') {
        const r = remember({ ...waiting, at: undefined, heading: waiting.heading || undefined, text: text ?? waiting.text, src: 'said', by: waiting.by, confirmed: true, waited: waiting });
        inbox().update((l) => l.filter((x) => x.id !== id));
        return r;
      }
      if (action === 'forget') {
        inbox().update((l) => l.filter((x) => x.id !== id));
        turnDown(waiting.text);
        store.record({ by, why: 'turned down', repos: store.repo(waiting.repo) ? [waiting.repo] : [], items: [{ op: 'remove', id: waiting.id, repo: waiting.repo, text: waiting.text }], inbox: waiting });
        return { status: 'ok', memory: null, others: [] };
      }
    }
    const pair = id.split('~');
    let m = store.memory(id);
    if (!m && pair.length === 2) m = store.memory(pair[1]) ?? store.memory(pair[0]);
    if (!m) throw fail(id ? `There is no memory with the id ${id}. It may have been changed or removed already.` : 'Say which memory, in id.', 404);
    if (store.repo(m.repo)?.borrowed) throw fail('That memory is from a borrowed pack and stays as it is.');
    const lost = wrong.map((x) => { const w = store.memory(x); if (!w) throw fail(`There is no memory with the id ${x}. Nothing was changed.`, 404); if (store.repo(w.repo)?.borrowed) throw fail(`${x} is from a borrowed pack and stays as it is.`); return w; });
    const others = partners(m), clear = others.map((x) => ({ op: 'edit', repo: x.repo, id: x.id, patch: { disputed: undefined } }));
    if (action === 'edit') {
      if (text === undefined) throw fail('Say what the memory should say, in text.');
      store.write({ op: 'edit', repo: m.repo, id: m.id, patch: { text, at: today(), ...(repeat(m.text, text) === null || repeat(m.text, text) === 'over' ? { was: past(m) } : {}) } }, { by, why: 'edited' });
      return result('ok', m.id);
    }
    if (action === 'done') {
      if (!isOpen(m)) throw fail('That is not an open item. To remove a memory, use forget.');
      store.write([{ op: 'remove', repo: m.repo, id: m.id }, ...clear], { by, why: 'finished' });
      return { status: 'ok', memory: null, others: [m] };
    }
    if (action === 'forget') { store.write([{ op: 'remove', repo: m.repo, id: m.id }, ...clear, ...headline(m)], { by, why: 'forgotten' }); return { status: 'ok', memory: null, others: [m] }; }
    if (action === 'confirm') {
      store.write([{ op: 'edit', repo: m.repo, id: m.id, patch: { src: 'said', at: today(), disputed: undefined } }, ...clear], { by, why: others.length ? 'both are right' : 'confirmed' });
      for (const o of others) bothTrue(m, o);
      return result('ok', m.id, others);
    }
    if (action === 'settle') {
      if (lost.length) {
        const old = lost[0], keep = !others.some((x) => x.id === old.id) && lastSaved(m.id, old.id) === m.id; // the person changed their mind: what was true before stays beside it
        const rest = [...lost, ...others.filter((x) => !lost.some((y) => y.id === x.id))], away = aside(m.repo, text ?? m.text, lost.map((x) => x.text));
        const free = lost.flatMap(partners).filter((x) => x.id !== m.id && !rest.some((y) => y.id === x.id));
        store.write([...rest.map((x) => ({ op: 'remove', repo: x.repo, id: x.id })), ...free.map((x) => ({ op: 'edit', repo: x.repo, id: x.id, patch: { disputed: undefined } })), { op: 'edit', repo: m.repo, id: m.id, patch: { disputed: undefined, supersedes: old.id, src: 'said', at: today(), ...(keep ? { was: past(old) } : {}), ...(text ? { text } : {}) } }], { by, why: 'settled', more: away.more });
        away.go();
        return result('ok', m.id, rest);
      }
      if (!others.length) throw fail(`Nothing disagrees with ${m.id} yet. Give both: ids:[the right one, the wrong one].`);
      if (pair.length === 2 && text === undefined) throw fail('Give the id of the memory that is right, or a new text.');
      store.write([...others.map((x) => ({ op: 'remove', repo: x.repo, id: x.id })), { op: 'edit', repo: m.repo, id: m.id, patch: { disputed: undefined, supersedes: others[0].id, src: 'said', at: today(), ...(text ? { text } : {}) } }], { by, why: 'settled' });
      return result('ok', m.id, others);
    }
    throw fail('Use one of: edit, forget, done, clash, settle, confirm.');
  });
}
/** Everything of one project goes into another, in one change: two folders of the same thing, or two names for it. */
export function mergeRepos(from, to, { by = 'you' } = {}) {
  return withLock(() => {
    const a = store.repo(from), b = store.repo(to), uniq = (l) => [...new Set(l)], have = new Set(b.files.map((f) => f.path));
    // What a scan counted about the one is not true of both
    const mine = a.context.flatMap((g) => g.items), keep = mine.filter((m) => !(m.by === 'scan' && m.kind === 'fact'));
    return store.write([...keep.map((m) => ({ op: 'edit', repo: from, id: m.id, patch: { repo: to } })),
      ...a.files.filter((f) => !have.has(f.path)).map(({ exists, repo, ...f }) => ({ op: 'file', repo: to, file: f })),
      ...[moved(from, to)].filter(Boolean),
      { op: 'repo', slug: to, patch: { paths: uniq([...b.paths, ...a.paths]), aliases: uniq([...b.aliases, a.name, ...a.aliases]).filter((x) => x.toLowerCase() !== b.name.toLowerCase()) } },
      { op: 'droprepo', slug: from }], { by, why: `${a.name} went into ${b.name}` });
  });
}
export { HEADING_FOR };
