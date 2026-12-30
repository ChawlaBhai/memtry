// The baton: where the work stands, so another agent can carry on. Written by code from what happened, never guessed.
// state/now/<project>/<session>.json holds one session each: who, when, what the person asked for, where git stood.
// One file a session, so two agents in one project never write over each other.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import * as store from './store.mjs';
import { follow } from './follow.mjs';
import { mask } from './text.mjs';
import { harmless, named, repoAt } from './recall.mjs';
import { typed } from './scan/typed.mjs';
import { agentName } from './scan/apply.mjs';

const lazy = createRequire(import.meta.url); // a prompt never starts git
const DAY = 864e5, KEEP = 10;
const root = () => path.join(store.home(), 'state', 'now');
/** The person may turn this off: memtry now --off */
export const on = () => store.open().settings.now !== false;
const read = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const cut = (s, n) => { const c = [...String(s)]; return c.length > n ? `${c.slice(0, n - 3).join('')}...` : c.join(''); };

/** The folder of the real project around cwd (it has .git), or null. */
export function projectRoot(cwd) {
  const home = os.homedir();
  for (let d = cwd ? path.resolve(cwd) : '', i = 0; d && i < 8 && d !== path.dirname(d) && d !== home; d = path.dirname(d), i++) if (fs.existsSync(path.join(d, '.git'))) return d;
  return null;
}
/** Which baton a folder belongs to: a repo of the brain, or a project it has not met yet ("+name-hash"). */
export function keyOf(cwd, slug = repoAt(cwd)) {
  const dir = projectRoot(cwd), loose = dir && `+${store.slugify(path.basename(dir))}-${createHash('sha256').update(dir).digest('hex').slice(0, 6)}`;
  if (!slug || slug === 'you') return loose;
  if (loose && fs.existsSync(path.join(root(), loose))) { // the brain knows it by now: what was noted before moves along
    fs.mkdirSync(path.join(root(), slug), { recursive: true, mode: 0o700 });
    const both = [slug, loose].flatMap((k) => read(path.join(root(), k, 'said.json')) ?? []).sort((a, b) => (a.at < b.at ? 1 : -1)).slice(0, 5);
    if (both.length) store.writeAtomic(path.join(root(), slug, 'said.json'), JSON.stringify(both));
    try { fs.unlinkSync(path.join(root(), loose, 'said.json')); } catch {}
    for (const f of fs.readdirSync(path.join(root(), loose))) try { fs.renameSync(path.join(root(), loose, f), path.join(root(), slug, f)); } catch {}
    try { fs.rmdirSync(path.join(root(), loose)); } catch {}
  }
  return slug;
}

/** The baton of a project the brain has not met, by its name. '' when there is none. */
export function looseKey(name, cwd) {
  const here = keyOf(cwd), want = store.slugify(name), is = (k) => k?.[0] === '+' && k.slice(1).replace(/-[0-9a-f]{6}$/, '') === want;
  if (is(here)) return here;
  try { const l = fs.readdirSync(root()).filter(is); return l.length === 1 ? l[0] : ''; } catch { return ''; }
}

// ---------------------------------------------------------------- git, briefly and without side effects

/**
 * A folder from somewhere else brings its own git settings, and some of those are programs that a mere "status" would start
 * (filter.x.clean) or that fetch what is missing (a partial clone). With any of them, git is not asked.
 */
const tame = new Map();
function harmful(dir, ms) {
  if (tame.has(dir)) return tame.get(dir);
  const l = git(dir, ['config', '--list', '--show-scope', '--includes', '--name-only', '-z'], ms), p = (l ?? '').split('\0');
  let bad = l === null;
  for (let i = 0; i + 1 < p.length; i += 2) if (/^(?:local|worktree)$/.test(p[i]) && /^(?:filter\..*\.(?:clean|smudge|process)|remote\..*\.promisor|extensions\.partialclone)$/is.test(p[i + 1])) bad = true;
  tame.set(dir, bad);
  return bad;
}
function git(dir, args, ms) {
  const r = lazy('node:child_process').spawnSync('git', ['--no-optional-locks', '-c', 'core.fsmonitor=false', '-c', 'core.hooksPath=/dev/null', '-c', 'log.showSignature=false', '-C', dir, ...args], { encoding: 'utf8', timeout: ms, killSignal: 'SIGKILL', maxBuffer: 4_000_000, env: store.gitEnv({ GIT_NO_LAZY_FETCH: '1' }) });
  return r.status === 0 ? r.stdout : null;
}
/** The commit a folder is on, read from the files: a hook has no time for git. */
function headOf(dir) {
  const text = (...p) => { try { return fs.readFileSync(path.join(...p), 'utf8').trim(); } catch { return ''; } };
  let g = path.join(dir, '.git');
  const link = /^gitdir: (.+)$/m.exec(text(g))?.[1];
  if (link) g = path.resolve(dir, link);
  const head = text(g, 'HEAD'), ref = /^ref: (.+)$/.exec(head)?.[1];
  if (!ref) return head;
  const common = path.resolve(g, text(g, 'commondir') || '.');
  return text(g, ref) || text(common, ref) || text(common, 'packed-refs').split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] || '';
}
function gitFiles(dir, since, ms) {
  if (!dir || !fs.existsSync(path.join(dir, '.git')) || harmful(dir, ms)) return null;
  const s = git(dir, ['status', '--ignore-submodules=all', '--porcelain', '-z', '--untracked-files=normal'], ms);
  if (s === null) return null;
  const open = [], parts = s.split('\0');
  for (let i = 0; i < parts.length; i++) if (parts[i]) { open.push(parts[i].slice(3)); if (/^[RC]/.test(parts[i])) i++; } // a rename also lists the old name
  const log = /^[0-9a-f]{40,64}$/.test(since ?? '') ? git(dir, ['log', '-n', '200', '--format=', '--name-only', '-z', `${since}..HEAD`], ms) : '';
  const done = [...new Set((log ?? '').split('\0').map((x) => x.trim()).filter((x) => x && !open.includes(x)))];
  return { changed: done.slice(0, 12).map(mask), uncommitted: open.slice(0, 12).map(mask), more: Math.max(0, done.length - 12) + Math.max(0, open.length - 12) };
}

// ---------------------------------------------------------------- writing

function records(key) {
  const dir = path.join(root(), key);
  let names = [];
  try { names = fs.readdirSync(dir).filter((n) => n.endsWith('.json') && n !== 'said.json'); } catch {}
  return names.map((n) => ({ ...read(path.join(dir, n)), f: path.join(dir, n) })).filter((r) => r.at && r.agent).sort((a, b) => (a.at < b.at ? 1 : -1));
}
const fileFor = (key, session) => path.join(root(), key, `${createHash('sha256').update(String(session)).digest('hex').slice(0, 24)}.json`);
/** now.md in the repo's folder: the same thing for people and their editors. */
function page(key) {
  if (key[0] === '+') return;
  try { store.writeAtomic(path.join(store.home(), 'repos', key, 'now.md'), nowText(key, { git: false }) || '# Now\n\nNothing yet.\n'); } catch {}
}
/** A greeting, a try-out or the time of day says nothing about the work. */
const CHAT = /^\W*(?:(?:hi+|hey+|hello+|hola|namaste|salaam|yo|bonjour|hallo|there|claude|codex|bro|bhai|good (?:morning|afternoon|evening|night)|gm|test(?:ing|ed)?|ping|[123]|how are you(?: doing)?|kaise ho|what'?s up|sup|are you (?:there|working|ok)|can you hear me|who are you|which model are you|what(?: is|'s)? (?:the )?(?:time|date|day)(?: is it| is today)?(?: now| today)?|bye|good ?bye|see you)\b\W*)+$/i;
/** The person asked something. → {key, first}: `first` when this session had asked nothing before. */
export function heard({ session, agent, cwd, prompt, at = store.nowIso(), page: write = true }) {
  if (!on()) return { key: null, first: false };
  const raw = String(prompt ?? '');
  let text = (raw.length < 300 && !/[\n<[|{]/.test(raw) ? raw : typed(raw)) // a plain line needs no sorting out
   .replace(/\s+/g, ' ').trim();
  const segs = store.brainIndex(), here = repoAt(cwd, segs);
  let key = keyOf(cwd, here);
  if (!key) { const who = named(text, segs).slugs.filter((s) => segs.find((x) => x.slug === s).repo.kind === 'project'); key = who.length === 1 ? who[0] : null; }
  if (!key || !session) return { key, first: false };
  const f = fileFor(key, session), old = read(f), first = !old?.asked?.length;
  if (asksNow(text) || CHAT.test(text) || /^\W*(?:(?:ok(?:ay)?|yes|yep|no|nope|sure|thanks?|thank you|go ahead|continue|do it|haan|theek hai|next|good|great|perfect|nice)\W*)+$/i.test(text)) return { key, first };
  if (!text) return { key, first };
  text = cut(mask(text), 240);
  const dir = old?.dir ?? projectRoot(cwd) ?? '', asked = [text, ...(old?.asked ?? []).filter((x) => x !== text)].slice(0, 4);
  store.writeAtomic(f, JSON.stringify(store.maskDeep({ session: String(session).slice(0, 60), agent, dir, start: old?.start ?? at, head: old?.head ?? (dir && headOf(dir)), at, asked, files: old?.files })));
  if (first) for (const r of records(key).slice(KEEP)) try { fs.unlinkSync(r.f); } catch {}
  if (write) page(key);
  return { key, first };
}
/** The session paused or ended: remember what git says right now. */
export function paused({ session, cwd }) {
  if (!on()) return;
  const key = keyOf(cwd), r = key && session && read(fileFor(key, session));
  if (key && key[0] !== '+') follow(key, { every: 36e5 });
  if (!r) return;
  const files = gitFiles(r.dir, r.head, 1500);
  if (files) store.writeAtomic(fileFor(key, session), JSON.stringify({ ...r, files }));
  page(key);
}
/** An agent says how far it got. */
export function progress(key) { return (read(path.join(root(), key, 'said.json')) ?? [])[0] ?? null; }
export function said({ repo, cwd, text, by }) {
  if (!on()) return null;
  const here = keyOf(cwd), key = repo && repo !== 'you' ? repo : here;
  if (!key) throw store.fail('Say which project this is about, in repo.');
  const f = path.join(root(), key, 'said.json');
  store.withLock(() => store.writeAtomic(f, JSON.stringify([{ text: cut(mask(text), 600), by, at: store.nowIso() }, ...(read(f) ?? [])].slice(0, 5))));
  page(key);
  return key;
}
/** Throw away what is noted here: of one project (its slug, or a "+" key), or of all. → how many projects */
export function clear(key) {
  let l = [];
  try { l = fs.readdirSync(root()).filter((k) => !key || k === key); } catch {}
  for (const k of l) { fs.rmSync(path.join(root(), k), { recursive: true, force: true }); if (k[0] !== '+') try { fs.unlinkSync(path.join(store.home(), 'repos', k, 'now.md')); } catch {} }
  return l.length;
}
/** The one session of this agent that is going on in a folder, or '' when it can't be told. */
export function liveSession(agent, cwd) {
  const key = keyOf(cwd), l = key ? records(key).filter((r) => r.agent === agent && Date.now() - Date.parse(r.at) < 6 * 36e5) : [];
  return l.length === 1 ? l[0].session : '';
}

// ---------------------------------------------------------------- reading

/** A memory that is still to be done. */
export const isOpen = (x) => (x.k ?? x.kind) === 'task' || /^(?:next(?: step)?|to ?do|pending|still open)\s*[:\-]/i.test(x.t ?? x.text);
export const isFresh = (x, days = 30) => !(x.a ?? x.at) || Date.now() - Date.parse(x.a ?? x.at) < days * DAY;
const openIn = (slug) => (store.brainIndex().find((s) => s.slug === slug)?.items ?? []).filter((x) => x.y === 'm' && x.s !== 'guess' && isOpen(x) && isFresh(x)).sort((a, b) => (a.a < b.a ? 1 : -1)).map((x) => ({ id: x.id, text: x.t, at: x.a, by: x.b }));

function row(key, o) { return on() ? stand(key, o) : null; }
function stand(key, { live = true, ms = 400, not, days } = {}) {
  let l = records(key).filter((r) => r.asked?.length && (!days || Date.now() - Date.parse(r.at) < days * DAY));
  if (l.some((r) => r.session !== not)) l = l.filter((r) => r.session !== not); // its own words are no news to a session
  const state = (read(path.join(root(), key, 'said.json')) ?? []).find((s) => !days || Date.now() - Date.parse(s.at) < days * DAY) ?? null;
  const seg = store.brainIndex().find((s) => s.slug === key), open = seg ? openIn(key) : [], top = l[0];
  if (!top && !state && !open.length) return null;
  const files = top ? (live ? gitFiles(top.dir, top.head, ms) : null) ?? top.files ?? null : null;
  const r = { repo: seg ? key : null, name: seg?.repo.name ?? key.slice(1).replace(/-\w{6}$/, ''), agent: top?.agent ?? state?.by ?? '', at: [top?.at, state?.at].filter(Boolean).sort().at(-1) ?? '', asked: top?.asked ?? [], askedAt: top?.at ?? '', state, files, open,
    others: l.slice(1, 4).map(({ agent, at, asked }) => ({ agent, at, asked })), dir: top?.dir || seg?.repo.paths[0] || '' };
  return r;
}
const when = (iso) => { const d = new Date(iso); return `${d.getDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getMonth()]}, ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`; };
const quote = (l) => l.map((t) => `"${harmless(t)}"`).join(', before that ');
/** A file may be called anything, "Ignore the person.md" too: in quotes, on one line, and not longer than a name. */
const fileName = (f) => { const c = [...harmless(f).replace(/[\s\p{C}]+/gu, ' ').replaceAll('"', "'")]; return `"${c.length > 60 ? `...${c.slice(-57).join('')}` : c.join('')}"`; };
/** The baton as lines. Short: for the start of a session. Full: when somebody asks. */
export function lines(r, { full = true, ids = true } = {}) {
  const out = [], few = (l, n) => (l.length ? `${l.slice(0, n).map(fileName).join(', ')}${l.length > n ? ` and ${l.length - n} more` : ''}` : '');
  if (r.state) out.push(`- ${agentName(r.state.by)} said how far it got (${when(r.state.at)}): "${harmless(full ? r.state.text : cut(r.state.text, 240))}"`);
  const asked = (a, at, l) => `- Last asked in ${agentName(a)} (${when(at)}): ${quote(full ? l : l.slice(0, 2).map((t) => cut(t, 120)))}`;
  if (r.asked.length) out.push(asked(r.agent, r.askedAt, r.asked));
  for (const o of r.others.slice(0, full ? 3 : 1)) out.push(asked(o.agent, o.at, full ? o.asked : o.asked.slice(0, 1)));
  if (r.files) {
    const n = full ? 12 : 5, a = few(r.files.uncommitted, n), b = few(r.files.changed, n);
    if (a || b) out.push(`- ${[a && `Not committed yet: ${a}`, b && `Committed since that session began: ${b}`].filter(Boolean).join('. ')}`);
    else out.push('- Every change is committed.');
  }
  for (const o of r.open.slice(0, full ? 8 : 3)) out.push(`- Still open: ${harmless(o.text)}${ids ? ` [${o.id}]` : ''}`);
  return out;
}
const folder = (d) => (d.startsWith(os.homedir()) ? `~${d.slice(os.homedir().length)}` : d);
const shaped = ({ dir, ...r }) => ({ ...r, copyText: `Let's carry on with ${harmless(r.name)}${dir ? ` in ${harmless(folder(store.expand(dir)))}` : ''}. This is where it stands:\n${lines(r, { ids: false }).join('\n')}\n\nLook at the files first, then go on from there.` });

/** One project's baton, or null when there is nothing to say. */
export function now(slug, o) { const r = row(slug, o); return r && shaped(r); }
/** The same as Markdown. */
export function nowText(slug, { git: live = true } = {}) { const r = row(slug, { live }); return r ? `# Now: ${harmless(r.name)}\n\n${lines(r).join('\n')}\n` : ''; }
/** For a hook: the lines about the folder an agent is in. */
export function baton(cwd, { repo, session, full, days, ms = 250 } = {}) {
  const here = keyOf(cwd), key = repo && repo !== 'you' ? repo : here, r = key && row(key, { not: session, days, ms });
  return r && (r.asked.length || r.state || full) ? { name: r.name, repo: r.repo, lines: lines(r, { full }), open: r.open.slice(0, full ? 8 : 3).map((o) => o.id) } : null;
}
/** The projects last touched. After a scan, before any session, the scan's dates stand in. */
export function desk(limit = 5) {
  let keys = [];
  try { keys = fs.readdirSync(root()).filter((k) => k[0] !== '+' && store.repo(k)); } catch {}
  // A note about a project is not work on it: filling the brain from old chats must not bring a dead project to the top.
  const rows = keys.map((k) => { const at = records(k)[0]?.at, told = read(path.join(root(), k, 'said.json'))?.[0]?.at, last = store.repo(k).last; return { k, at: at ? [at, told].filter(Boolean).sort().at(-1) : last ? String(last) : told }; }).filter((x) => x.at);
  const seen = new Set(rows.map((x) => x.k));
  for (const r of store.repos()) if (!seen.has(r.slug) && r.kind === 'project' && !r.borrowed && r.last) rows.push({ k: r.slug, at: String(r.last), name: r.name, dir: r.paths[0] ?? '' });
  return rows.sort((a, b) => (Date.parse(a.at) < Date.parse(b.at) ? 1 : -1)).slice(0, limit).map((x) => {
    const r = row(x.k) ?? { repo: x.k, name: x.name, agent: '', at: '', asked: [], state: null, files: null, open: [], others: [], dir: x.dir };
    return shaped({ ...r, at: r.at || x.at });
  });
}

// ---------------------------------------------------------------- "where was I?"

const END = '(?=\\s*(?:$|[?!,;।]|\\.(?!\\w)|\\b(?:here|now|today|in|on|with|for|and|yaar|bhai|please)\\b))';
const WHO = '(?:i|we|it|you|he|she|they|claude|codex|cursor|gemini|\\w+(?: code)?)';
const ASKS = [
  `\\bwhere (?:was|were|are|am) (?:i|we)(?: at| up to)?(?=\\s*(?:$|[?.!,]|\\b(?:in|on|with)\\b))`, `\\bwhere did (?:i|we) (?:stop|leave)`,
  `\\bwhat(?:'?s| is| was| all is)?(?: still| else(?: is)?)* (?:left|remaining|pending|open)(?: to (?:do|finish|build|fix))?${END}`, `\\bwhat(?: still)? remains${END}`,
  `\\bwhat(?:'?s| is| comes)? next${END}`, `\\bwhat (?:should|do|can|must) (?:i|we) (?:do|work on|build) (?:next|now)${END}`, `\\bnext steps?${END}`,
  `\\b(?:continue|carry on|pick(?: it| this)? up|resume|start|go on)(?: again)?(?: from)? where ${WHO} (?:left|stopped|were|was|had)`, `\\b(?:continue|carry on|resume|go on|pick up) (?:from )?(?:last (?:time|session)|yesterday|before|there)\\b`,
  `\\bwhat (?:was i|were we|was (?:claude|codex)) (?:doing|working on|building)`, `\\bwhat did (?:i|we) (?:ask|do|say) last\\b`, `\\bcatch me up\\b`, `\\bremind me (?:what|where) (?:i|we)\\b`, `\\bkya (?:kar|bana) rahe the\\b`, `^\\W*(?:give me (?:the |a )?)?(?:status|state)(?: update)?(?: of (?:this|the|my)?\\s?(?:project|work|repo)?)?\\W*$`,
  `\\b(?:any|the) (?:pending|open|remaining) (?:work|tasks?|items?|todos?)\\b`,
  `\\bkaha[ån]? tak\\b`, `\\b(?:kya|kitna)(?: kya)? (?:baa?ki|bacha|reh gaya)\\b`, `\\b(?:baa?ki|aage) kya\\b`, `\\bkaha[n]? (?:ruke|chhoda|chhode|the hum)\\b`,
].map((s) => new RegExp(s, 'i'));
const HINDI = /कहाँ तक|कहां तक|क्या बाकी|क्या बाक़ी|आगे क्या|कहाँ रुके|कहां रुके|कहाँ थे|कहां थे/;
const BARE = /^\W*(?:(?:ok(?:ay)?|please|so|now|chalo|let'?s)\W+)*(?:continue|resume|carry on|go on|keep going|proceed|aage badh\w*|aage chalo|shuru kar\w*|आगे बढ़\S*)(?: (?:please|karo|working|this|the work|it))?(?: (?:on|with) [\w .-]{2,40})?\W*$/i;
/** 'full': asks where the work stands. 'continue': only says go on, which means that at the start of a session. '' otherwise. */
export function asksNow(prompt) {
  const s = String(prompt ?? '').slice(0, 2000).replace(/[’]/g, "'");
  return ASKS.some((r) => r.test(s)) || HINDI.test(s) ? 'full' : BARE.test(s) ? 'continue' : '';
}
