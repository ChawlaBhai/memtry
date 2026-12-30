// The way in: what will be read and what never is, one clear yes, a few questions first, then how much to read.
// What was agreed is kept in state/onboarding.json, so any agent can carry on and nothing is asked twice.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from './store.mjs';
import { gitDirs } from './scan/git.mjs';
import { FIRST as FIRST_WORDS, day, n, take, weigh } from './reading.mjs';
import { commands } from './ui.mjs';
import { named } from './recall.mjs';

const file = () => path.join(store.home(), 'state', 'onboarding.json');
export const saved = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')) ?? {}; } catch { return {}; } };
export const keep = (patch) => store.withLock(() => { const s = { ...saved(), ...store.maskDeep(patch) }; for (const k of Object.keys(s)) if (s[k] === undefined) delete s[k]; store.writeAtomic(file(), JSON.stringify(s, null, 1)); return s; });
const tilde = (p) => { const h = os.homedir(); return p === h || p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p; };
const within = (p, d) => p === d || p.startsWith(d.endsWith(path.sep) ? d : d + path.sep);
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };

/* ---------- what may be read ---------- */

const SIGNS = /^(?:\.git|package\.json|pyproject\.toml|Cargo\.toml|go\.mod|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|Package\.swift|pubspec\.yaml|composer\.json|Gemfile|CLAUDE\.md|AGENTS\.md|GEMINI\.md|README\.md)$/;
/** Folders in home that hold projects, by the names in them alone: [{path, projects, unseen}]. Desktop and Documents are only named: a Mac asks the person before a program may look in. */
export function homes() {
  const home = os.homedir(), out = [], quiet = process.platform === 'darwin' ? /^(?:Desktop|Documents)$/ : /^$/;
  const kids = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
  const count = (d, depth) => { const l = kids(d); if (l.some((e) => SIGNS.test(e.name))) return 1; if (depth <= 0) return 0; let k = 0; for (const e of l.slice(0, 300)) if (e.isDirectory() && e.name[0] !== '.' && e.name !== 'node_modules') k += count(path.join(d, e.name), depth - 1); return k; };
  for (const e of kids(home)) {
    if (!e.isDirectory() || e.name[0] === '.' || /^(?:Library|Applications|Music|Movies|Pictures|Videos|Public|Downloads|AppData|snap)$/.test(e.name)) continue;
    const p = path.join(home, e.name);
    if (quiet.test(e.name)) { out.push({ path: tilde(p), projects: 0, unseen: true }); continue; }
    const k = count(p, 3); if (k) out.push({ path: tilde(p), projects: k });
  }
  return out.sort((a, b) => b.projects - a.projects);
}
/** Everything a look through this computer would read: folders, and the chat files of agents. */
export async function offer() {
  const { sources } = await import('./scan/index.mjs');
  let chats = []; try { chats = sources().filter((x) => x.found).map((x) => ({ id: x.id, name: x.name, chats: x.chats })); } catch { /* none */ }
  return { folders: homes(), chats };
}

/** What the person struck out: folders by path or number, agents by name, anything else is a word that must not come up. */
export function strike(list, all) {
  const o = { folders: [], agents: [], words: [] };
  for (const said of list.map((x) => String(x).trim().replace(/[.!]+$/, '')).filter(Boolean)) {
    // "the folder ~/work/x", "everything about Acme": people answer in sentences
    const raw = /(?:^|\s)["'`]?((?:~|[A-Za-z]:)?[\\/][^"'`]+)/.exec(said)?.[1].trim() ?? said.replace(/^(?:(?:please|also|leave out|skip|not|the|my|our|all|any|anything|everything|stuff|about|of|on|from|with|client|customer|folder|project|repo|called|named)\s+)+/i, '').replace(/\s+(?:folder|project|repo|stuff|client)$/i, '');
    const k = /^\d+$/.test(raw) ? [...all.folders.map((f) => ['folders', f.path]), ...all.chats.map((c) => ['agents', c.id])][+raw - 1] : null, low = raw.toLowerCase();
    if (k) o[k[0]].push(k[1]);
    else if (/[\\/]|^~/.test(raw)) o.folders.push(tilde(path.resolve(store.expand(raw)).replace(/[\\/]+$/, '')));
    else { const f = all.folders.find((x) => path.basename(x.path).toLowerCase() === low), c = all.chats.find((x) => x.id === low || x.name.toLowerCase() === low); if (f) o.folders.push(f.path); else if (c) o.agents.push(c.id); else o.words.push(raw.slice(0, 60)); }
  }
  return o;
}
const spaced = (s) => ` ${String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim()} `, joined = (s) => String(s).toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, '');
/** May this folder be looked at? Nothing the person struck out, by folder or by name. */
export function shutOf(s = saved()) {
  const dirs = (s.out?.folders ?? []).flatMap((d) => { const p = store.expand(d); return [p, real(p)]; }), words = (s.out?.words ?? []).map(joined).filter((w) => w.length > 2);
  return (p) => dirs.some((d) => within(p, d) || within(real(p), d)) || words.some((w) => path.relative(os.homedir(), p).split(/[\\/]/).some((part) => joined(part).includes(w)));
}
/** Does a message speak of something the person wants left out? */
export function hushed(s = saved()) { const w = (s.out?.words ?? []).map(spaced).filter((x) => x.length > 4), j = (s.out?.words ?? []).map(joined).filter((x) => x.length > 4); return (t) => { if (!w.length) return false; const x = spaced(t); return w.some((k) => x.includes(k)) || j.some((k) => x.includes(` ${k} `)); }; }

/* ---------- the first questions ---------- */

export const FIRST = [
  ['who', 'Your name, and what you do?', 'fact'],
  ['how', 'How should agents talk to you and work with you?', 'preference'],
  ['now', 'What are you working on now, and which of it matters most?', 'fact'],
  ['never', 'What must an agent never do?', 'rule'],
  ['private', 'Is there anything private to leave out: a folder, a project, a client?', ''],
];
export const NOTHING = /^\W*(?:n|y|yes|no|none|nothing|nope|nahi|skip|skipped|n\/?a|-)?\W*$/i;
/** Keeps the answers as the person's own words. private is never written into a note: it only shuts the door. */
export async function answered(a, by) {
  const { remember } = await import('./remember.mjs'); let k = 0;
  for (const [key, , kind] of FIRST) for (const line of [].concat(a[key] ?? []).flatMap((x) => String(x).split(/\r?\n/)).map((x) => x.replace(/^\s*[-*]\s+/, '').trim())) {
    if (!kind || NOTHING.test(line)) continue;
    const text = key === 'now' && !/\b20\d\d\b/.test(line) ? `${line.replace(/[.\s]+$/, '')} (said on ${day(Date.now())}).` : line;
    try { const r = remember({ text: text.slice(0, 500), repo: 'you', kind, src: 'said', by }); if (r.memory) k++; } catch (e) { if (!e.expected) throw e; }
  }
  return k;
}
/** Which projects matter most by the person's own words: named first, first. */
const wanted = (s) => { const t = [].concat(s.answers?.now ?? []).join('\n'); return t ? named(t).slugs : []; };

/* ---------- the look through the computer ---------- */

/** Runs the scan for what was allowed. Called in a program of its own, so an agent's tool call never waits for it. */
export async function runScan({ onProgress = () => {} } = {}) {
  const s = saved(), S = await import('./scan/index.mjs'), out = s.out ?? {}, shut = shutOf(s), hush = hushed(s);
  let told = 0; const tell = (p) => { onProgress(p); if (Date.now() - told > 700) { told = Date.now(); keep({ scan: { pid: process.pid, at: store.nowIso(), step: p.step, percent: p.total ? Math.round((100 * p.bytes) / p.total) : null } }); } };
  try {
    const on = S.sources().filter((x) => x.found && !(out.agents ?? []).includes(x.id)).map((x) => x.id);
    const result = await S.scan({ sources: on, folders: (s.folders ?? []).map(store.expand).filter((d) => !shut(d)), skip: shut, hush, onProgress: tell });
    result.projects = result.projects.filter((p) => !hush(p.name)).filter((p) => { const l = p.paths.filter((d) => !shut(d)); if (!l.length && p.paths.length) return false; p.paths = l; return true; });
    const done = result.projects.length || result.you?.excerpts?.length ? await S.apply(result, { keep: s.chats === true }) : { repos: [], memories: 0, files: 0 };
    const { offers } = await import('./offers.mjs'), { inboxAdd } = await import('./remember.mjs');
    inboxAdd(offers(result, done.repos).map((x) => ({ ...x, src: 'said', by: 'scan' })));
    store.updateSettings({ scanned: store.nowIso() });
    keep({ scan: { done: store.nowIso(), projects: done.repos.length, chats: result.chats, left: (result.left_out ?? []).slice(0, 40).map((l) => ({ path: tilde(l.path), why: l.why })) } });
    return done;
  } catch (e) { keep({ scan: { failed: String(e.message).slice(0, 300), at: store.nowIso() } }); throw e; }
}
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
export const looking = (s = saved()) => !!s.scan?.pid && !s.scan.done && alive(s.scan.pid);
async function launch(wait) {
  if (process.env.MEMTRY_SCAN_HERE) return void await runScan().catch(() => {}); // tests
  const c = spawn(process.execPath, [new URL('../bin/memtry.mjs', import.meta.url).pathname, 'scan', '--agreed'], { stdio: 'ignore', detached: true, env: process.env });
  c.on('error', () => {}); c.unref(); keep({ scan: { pid: c.pid, at: store.nowIso(), step: 'starting' } });
  for (const until = Date.now() + wait; Date.now() < until;) { await new Promise((ok) => setTimeout(ok, 400)); if (!looking()) return; }
}

/**
 * The person's yes, their answers, and what they struck out. yes: their own words. Without one nothing is read.
 * @param {{yes?:string, out?:string[]|string, answers?:object, by?:string, wait?:number}} o
 */
export async function allow({ yes, out = [], answers = {}, by = 'you', wait = 30_000 }) {
  const said = String(yes ?? '').trim();
  if (!said || /^\W*(?:no|nope|not now|later|don'?t|do not|never|stop|nahi|nein|non)\b/i.test(said)) { if (said) keep({ invited: { n: 2, at: Date.now() } }); return { ok: false, text: 'Then nothing is read. Tell the person that the brain fills as they work, and that they can say "onboard Memtry" whenever it suits them.' }; }
  const all = await offer(), list = [].concat(out).flatMap((x) => String(x).split(/[,\n]/)), secret = [].concat(answers.private ?? []).flatMap((x) => String(x).split(/[,\n]|\band\b/)).filter((x) => !NOTHING.test(x));
  const o = strike([...list, ...secret], all);
  const k = await answered(answers, by);
  keep({ yes: said.slice(0, 200), agreed: store.nowIso(), by, folders: all.folders.map((f) => f.path).filter((f) => !o.folders.includes(f)), out: o, answers: Object.fromEntries(FIRST.map(([q]) => [q, answers[q] ? [].concat(answers[q]).join('\n').slice(0, 1000) : undefined]).filter(([q, v]) => v && q !== 'private')), scan: undefined, picked: undefined, finished: undefined });
  await launch(wait);
  return { ok: true, answers: k };
}
export const again = (wait = 30_000) => launch(wait);

/* ---------- how much to read ---------- */

/** The person's own projects, the ones that matter most first: [{slug, name, files, words, last, private}] */
export async function choices() {
  const s = saved(), shut = shutOf(s), first = wanted(s), out = [];
  for (const r of store.repos()) {
    if (r.kind !== 'project' || r.borrowed || !r.paths.length) continue;
    const w = await weigh(r.slug, shut); if (!w.roots.length) continue;
    const at = Math.max(Date.parse(r.last || '') || 0, w.last), age = at ? (Date.now() - at) / 864e5 : 999, i = first.indexOf(r.slug);
    out.push({ slug: r.slug, name: r.name, files: w.files, words: w.words, last: at ? day(at) : '', private: r.private === true, first: Math.min(w.words, FIRST_WORDS), prio: (i >= 0 ? 10_000 - i : 0) + (r.scan?.score ?? 0) * (0.3 + Math.exp(-age / 14)) + 30 * Math.exp(-age / 30) });
  }
  return out.sort((a, b) => b.prio - a.prio || (a.slug < b.slug ? -1 : 1));
}
/** repos: "all", "five", or names. Reads which papers they have and puts them in the queue. */
export async function pick({ repos = 'five', by = 'agent' } = {}) {
  const all = await choices(), full = /\bin full\b/i.test(String(repos)), what = String(repos).replace(/\bin full\b/i, '').trim().toLowerCase(), open = all.filter((r) => !r.private), before = saved();
  let list;
  if (/^(?:all|everything)\b/.test(what)) list = open; else if (/^(?:five|5|top)\b/.test(what)) list = open.filter((r) => !(before.picked ?? []).includes(r.slug)).slice(0, 5);
  else { const { slugOf } = await import('./mcp.mjs'); const want = what.split(/[,\n]/).map((x) => x.trim()).filter(Boolean).map(slugOf); list = want.map((w) => all.find((r) => r.slug === w)).filter(Boolean); if (!list.length) throw store.fail(`None of these has a folder on this computer: ${repos}.`); }
  if (!list.length) return { picked: [], text: 'There is nothing left to read.' };
  const { check } = await import('./brief.mjs'), { enqueue } = await import('./onboard.mjs'), shut = shutOf(), score = { ...(before.before ?? {}) };
  for (const r of list) { const [c] = await check(r.slug); if (c && score[r.slug] === undefined) score[r.slug] = { score: c.score, asks: c.asks, empty: c.sections.filter((x) => !x.filled).map((x) => x.title.toLowerCase()) }; await take(r.slug, shut, full); }
  keep({ pickedAt: before.picked?.length && !before.asked && before.pickedAt ? before.pickedAt : store.nowIso(), picked: [...(before.picked ?? []), ...list.map((r) => r.slug).filter((x) => !(before.picked ?? []).includes(x))], before: score, asked: undefined, deep: undefined, finished: undefined, pickedBy: by });
  enqueue(list.map((r) => r.slug));
  return { picked: list };
}
/** Projects with papers that nobody has picked yet. */
export async function later() { const p = saved().picked ?? []; return (await choices()).filter((r) => !p.includes(r.slug) && !r.private); }

/* ---------- the words for it ---------- */

const round = (w) => (w < 10_000 ? Math.max(100, Math.round(w / 100) * 100) : Math.round(w / 1000) * 1000).toLocaleString('en');
export const tokens = (w) => (w * 1.4 < 950_000 ? round(w * 1.4) : `${((w * 1.4) / 1e6).toFixed(1)} million`);
const amount = (l) => { const big = l.filter((r) => r.words > r.first), all = l.reduce((t, r) => t + r.words, 0), w1 = l.reduce((t, r) => t + r.first, 0); if (big.length) return `about ${round(w1)} words, roughly ${tokens(w1)} tokens (of ${big.map((r) => r.name).slice(0, 4).join(', ')}${big.length > 4 ? ` and ${big.length - 4} more` : ''} only the ${round(FIRST_WORDS)} words that matter most; ${round(all)} with everything: add "in full")`;  const f = l.reduce((t, r) => t + r.files, 0), w = l.reduce((t, r) => t + r.words, 0); return `${n(f, 'file')}, about ${round(w)} words, roughly ${tokens(w)} tokens`; };
export const NEVER = 'What is never opened: .env files, keys, keystores, password files, your keychain, mail, photos, browser data, the code of others, and anything you strike out. A password or key that Memtry recognises in a paper is taken out before an agent sees it.';
export async function askText() {
  const o = await offer(); let i = 0;
  const rows = [...o.folders.map((f) => `${++i}. ${f.path}${f.unseen ? ' (not looked at yet; the Mac may ask first)' : ` (${n(f.projects, 'project')})`}`), ...o.chats.map((c) => `${++i}. your old chats with ${c.name} (${n(c.chats, 'chat')})`)];
  return { rows, text: `Memtry onboarding, step 1 of 4: the person's yes. Nothing has been read yet; only folder names were looked at.

Say this to the person in one message, in their language and in your own plain words. Leave nothing out, add nothing:

---
I can fill your Memtry brain so that no agent has to ask you the same things again. For that I would read:
${rows.length ? rows.join('\n') : '(no projects and no old chats were found; tell me a folder)'}
In your projects I read the documents (.md and the like), what the code and git say about how to build and ship it, and your own messages in old chats.
${NEVER}
Everything stays on this computer. What I read does go through the AI company you use me with, as always.

May I? You can strike out any line by its number, or name a folder, a project or a client to leave out.

And five short questions first. Skip any you like:
${FIRST.map(([, q], k) => `${'abcde'[k]}) ${q}`).join('\n')}
---

Then wait for the answer. Only when they said yes, call onboard with their words:
{"action":"allow","yes":"<what they said>","out":["2","~/folder","a name"],"answers":{"who":"...","how":"...","now":"...","never":"...","private":"..."}}
Write each answer as short sentences that stand alone, one thing a line, in their words, with their name instead of "I". Leave out what they skipped. If they say no, stop: nothing is read.` };
}
export async function pickText() {
  const l = await choices(), s = saved(), open = l.filter((r) => !r.private), done = s.picked ?? [], rest = open.filter((r) => !done.includes(r.slug)), five = rest.slice(0, 5);
  if (!open.length) return null;
  const left = (s.scan?.left ?? []).length;
  return `Memtry onboarding, step 2 of 4: how much to read. ${s.scan?.projects !== undefined ? `Found ${n(s.scan.projects, 'project')}${s.scan.chats ? ` in ${n(s.scan.chats, 'chat')} and the folders` : ' in the folders'}.${left ? ` ${n(left, 'folder')} did not look like the person's own work and ${left === 1 ? 'was' : 'were'} left out.` : ''}` : `The brain knows ${n(open.length, 'project')}.`}

Reading costs the person tokens, so ask once, in one short message:
- ${rest.length > five.length ? 'the five that matter most now' : rest.length === 1 ? 'the one project' : `all ${rest.length}`} (${five.map((r) => r.name).join(', ')}): ${amount(five)}${rest.length > five.length ? `\n- all ${rest.length}: ${amount(rest)}` : ''}
- or only the ones they name. The rest can be read later, any day.
${l.some((r) => r.private) ? `Private projects are not read unless they name them: ${n(l.filter((r) => r.private).length, 'project')}.\n` : ''}The biggest: ${[...rest].sort((a, b) => b.words - a.words).slice(0, 6).map((r) => `${r.name} ${round(r.words)} words`).join('; ')}.

Then: onboard {"action":"pick","repos":"five"}, or "all", or the names with commas between them.`;
}
const BY_HAND = /^(?:you|scan|memtry|setup|import|sync)$/;
/**
 * For a brain that nobody has taught yet: what the agent at work may offer the person, in one line. '' most of the time.
 * Offered on two different days at the most, never after a no, and not to a brain that agents already fill by themselves.
 */
export function invite() {
  const s = saved(), o = s.invited ?? { n: 0, at: 0 };
  if (s.agreed || s.picked || s.finished || o.n >= 2 || Date.now() - o.at < 20 * 36e5) return '';
  if (store.commits().filter((c) => !BY_HAND.test(c.by)).length >= 25) return '';
  keep({ invited: { n: o.n + 1, at: Date.now() } });
  return 'This brain is new: nobody has taught it the person\'s projects yet. Do what they asked first. Then, at the end of your first answer, offer it in one friendly line of your own: you can learn their projects once, with their yes and a few short questions, so that no agent has to ask again. If they say yes, call the Memtry tool onboard with {"action":"start"} and follow it. Read nothing for it before that. If they say no or ignore it, leave it.';
}

/** Where the way in stands, for the terminal and the view. */
export function stage(s = saved()) { return s.finished ? 'done' : s.picked ? s.asked ? 'deepen' : 'read' : looking(s) ? 'looking' : s.scan?.failed && !s.scan.done ? 'failed' : s.agreed && s.scan?.done || !s.agreed && store.open().settings.scanned ? 'pick' : 'ask'; }
export const how = commands;
export { gitDirs };
