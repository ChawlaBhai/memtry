// Puts a scan into the brain: a repo per project, plain facts, where things are, and the onboarding queue.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { isSecretFile, SECRET_NOTE } from './draft.mjs';
import { maskAll } from '../text.mjs';

const NAMES = { copilot: 'GitHub Copilot', cline: 'Cline', devin: 'Devin', zed: 'Zed', 'claude-desktop': 'Claude Desktop', you: 'You', claude: 'Claude Code', codex: 'Codex', gemini: 'Gemini CLI', antigravity: 'Antigravity', opencode: 'OpenCode', cursor: 'Cursor', kiro: 'Kiro', hermes: 'Hermes', chatgpt: 'ChatGPT', 'claude-app': 'Claude' };
export const agentName = (id) => NAMES[id] || id;
export const day = (iso) => { const d = new Date(iso); return Number.isNaN(+d) ? '' : `${d.getUTCDate()} ${['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'][d.getUTCMonth()]} ${d.getUTCFullYear()}`; };
export const short = (p) => { const h = os.homedir(); return p === h || p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p; };
const idFor = (slug, key) => 's' + BigInt('0x' + createHash('sha256').update(`${slug}\n${key}`).digest('hex').slice(0, 14)).toString(36).slice(0, 8);
const and = (l) => (l.length < 2 ? l.join('') : `${l.slice(0, -1).join(', ')} and ${l.at(-1)}`);
const n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`;

/** Facts a scan can state without understanding anything. Key stays the same from one scan to the next. */
export function factsOf(p) {
  const f = [];
  const alive = p.paths.filter((x) => !(p.gone || []).includes(x));
  const say = (key, text) => f.push({ key, text: maskAll(text) });
  if (p.about) say('about', `${p.name}'s ${p.aboutFrom || 'own files'} says: ${p.about}`);
  if (alive.length) say('path', `${p.name} lives in ${and(alive.slice(0, 5).map(short))}.`);
  if (p.gone?.length) say('gone', `${p.name} used to be in ${and(p.gone.slice(0, 3).map(short))}. That folder is gone.`);
  if (p.remote) say('remote', `${p.name}'s code is on git at ${p.remote}.`);
  if (p.url) say('url', `${p.name}'s web address, as written in its files, is ${p.url}.`);
  if (p.stack?.length) say('stack', `${p.name} is built with ${and(p.stack)}.`);
  if (p.last) {
    const who = [...new Set(p.chats.map((c) => agentName(c.agent)))];
    say('last', `${p.name} was last active on ${day(p.last)}: ${n(p.days, 'active day')}${p.commits ? `, ${n(p.commits, 'commit')}` : ''}${p.messages ? `, ${n(p.messages, 'message')} to ${and(who)}` : ''}.`);
  }
  return f;
}

const real = (p) => { try { return fs.realpathSync.native(p); } catch { return ''; } };
/** Every folder once, under its real name; those that are gone only when none is left. */
export function foldersOf(paths) {
  const live = [...new Set(paths.map(real).filter(Boolean))];
  return live.length ? live : [...new Set(paths)];
}
/** What the person wrote about a project stays. What came from its files follows the files. */
const aboutOf = (old, p) => (old?.about && !old.aboutFrom && old.about !== p.about ? { about: old.about } : p.about ? { about: p.about, aboutFrom: p.aboutFrom || 'own files' } : { about: p.paths.every((x) => (p.gone || []).includes(x)) ? old?.about || '' : '', ...(old?.aboutFrom ? { aboutFrom: old.aboutFrom } : {}) });
const GUESSED = ' (guessed from its name)', OLD_SECRET = /^Settings and keys\. The values were not read/;

/**
 * @param {object} result from scan()
 * @param {{only?:string[], keep?:boolean}} [opts] only: slugs the person kept. keep: also store the person's own messages (ask first).
 * @returns {Promise<{repos:string[], memories:number, files:number, queued:number, kept:number, commit:string|null}>}
 */
export async function apply(result, { only, keep = false } = {}) {
  const store = await import('../store.mjs');
  const { fill } = await import('../onboard.mjs');
  store.open();
  const have = store.repos();
  const norm = (s) => String(s).toLowerCase();
  const changes = [], done = [], packets = [], slugs = new Map();
  let memories = 0, files = 0;
  const taken = new Set(have.map((r) => r.slug)), taking = new Set();
  const elsewhere = (p) => new Set(result.projects.filter((x) => x !== p).flatMap((x) => x.paths));
  for (const p of result.projects) {
    if (only && !only.includes(p.slug)) continue;
    // The same project as last time is found by folder or remote, whatever it is called now.
    const free = have.filter((r) => !taking.has(r.slug)); // two projects of one scan never share a repo
    const old = free.find((r) => !r.borrowed && r.kind !== 'you' && r.paths.some((x) => p.paths.includes(x) || p.paths.includes(real(x))))
      || free.find((r) => !r.borrowed && p.remote && r.remote === p.remote)
      || free.find((r) => !r.borrowed && r.kind === 'project' && (norm(r.name) === norm(p.name) || r.slug === p.slug) && !r.paths.length);
    let slug = old?.slug;
    if (old) taking.add(slug);
    if (!slug) { const base = store.slugify(p.name); slug = base; for (let i = 2; taken.has(slug); i++) slug = `${base}-${i}`; taken.add(slug); }
    slugs.set(p, slug);
    const before = new Set(old?.scan?.ids || []);
    const facts = factsOf(p).map((f) => ({ ...f, id: idFor(slug, f.key) }));
    const uniq = (a) => [...new Set(a)], others = elsewhere(p);
    const was = old ? store.repo(slug) : null;
    const now = new Map((was?.context ?? []).flatMap((g) => g.items).map((m) => [m.id, m]));
    // What an earlier scan wrote and this one no longer finds (a wrong address, a folder that was never gone) goes again.
    const live = p.paths.some((x) => !(p.gone || []).includes(x)), stale = new Set(live ? ['gone', 'url', 'remote', 'about'].map((k) => idFor(slug, k)).filter((id) => now.get(id)?.by === 'scan' && !facts.some((f) => f.id === id)) : []);
    for (const id of stale) changes.push({ op: 'remove', id, repo: slug });
    changes.push({ op: 'repo', slug, patch: {
      name: old?.name || p.name, kind: old?.kind || 'project', ...aboutOf(old, p), paths: foldersOf([...(old?.paths || []).map(store.expand).filter((x) => !others.has(real(x))), ...p.paths]),
      aliases: uniq([...(old?.aliases || []), ...p.aliases]).slice(0, 20), remote: p.remote || old?.remote || '', url: p.url || (stale.has(idFor(slug, 'url')) ? '' : old?.url) || '', stack: p.stack, last: p.last,
      ...(old ? {} : { created: new Date().toISOString().slice(0, 10) }),
      scan: { ids: uniq([...before, ...facts.map((f) => f.id)]).filter((x) => !stale.has(x)), days: p.days, messages: p.messages, commits: p.commits, score: p.score },
    } });
    for (const f of facts) {
      const m = now.get(f.id);
      if (m) { if (m.by === 'scan' && m.text !== f.text) changes.push({ op: 'edit', id: f.id, repo: slug, patch: { text: f.text, at: new Date().toISOString().slice(0, 10) } }); }
      else if (!before.has(f.id)) { changes.push({ op: 'add', repo: slug, memory: { id: f.id, text: f.text, kind: 'fact', src: 'seen', by: 'scan' } }); memories++; } // once removed by the person, it stays removed
    }
    const known = new Set((was?.files ?? []).map((f) => f.path));
    const add = (f) => { if (known.has(f.path)) return; known.add(f.path); changes.push({ op: 'file', repo: slug, file: f }); files++; };
    const media = new Set(p.media.map((m) => m.path));
    for (const f of was?.files ?? []) {
      if (OLD_SECRET.test(f.what) && isSecretFile(path.basename(f.path))) changes.push({ op: 'file', repo: slug, file: { ...f, ...SECRET_NOTE } });
      else if (f.what?.endsWith(GUESSED) && !media.has(f.path) || f.type === 'link' && f.path !== p.url && stale.has(idFor(slug, 'url')) && f.path === old.url) changes.push({ op: 'unfile', repo: slug, id: f.id });
    }
    for (const f of p.files) add({ path: f.path, what: maskAll(f.what), when: maskAll(f.when), type: 'file' });
    for (const m of p.media) add({ path: m.path, what: `${maskAll(m.what)}${GUESSED}`, when: maskAll(m.when), type: 'media' });
    if (p.url) add({ path: p.url, what: `${p.name} on the web`, when: 'Checking the live version', type: 'link' });
    if (p.remote) add({ path: p.remote, what: 'Git remote', when: 'Cloning or looking at history online', type: 'link' });
    for (const c of p.chats.slice(0, 25)) add({ path: c.path, what: `${agentName(c.agent)} chat: ${maskAll(c.title)}`, when: `${c.at ? day(c.at) + ', ' : ''}${n(c.messages, 'message')}`, type: 'chat' });
    done.push(slug);
    const useful = p.files.filter((f) => !isSecretFile(path.basename(f.path)));
    if (p.excerpts?.length || useful.some((f) => /\.(md|txt|pdf|docx)$/i.test(f.path)))
      packets.push({ repo: slug, name: old?.name || p.name, score: p.score, facts: facts.map((f) => f.text), files: useful.slice(0, 14), chats: p.chats.slice(0, 8), paths: p.paths, gone: p.gone || [], quotes: p.quotes, excerpts: p.excerpts });
  }
  const commit = changes.length ? store.write(changes, { by: 'scan', why: `scan: ${n(done.length, 'project')} from ${n(result.chats, 'chat')}` }) : null;
  if (result.you?.excerpts?.length)
    packets.push({ repo: 'you', name: 'You', you: true, score: 1e6, facts: [], files: [], chats: [], paths: [], gone: [], quotes: result.you.quotes, excerpts: result.you.excerpts });
  const queued = await fill(packets);
  if (result.said) (await import('../repeated.mjs')).keepCount(result.said, (p) => slugs.get(p));
  { const { follow } = await import('../follow.mjs'); for (const slug of done) follow(slug, { ms: 500 }); }
  { // the playbooks: how to work on each, read from its own files
    const { refresh, writeAll } = await import('../playbook.mjs'), later = [];
    for (const slug of done) try { await refresh(slug, { later }); } catch { /* a folder that can't be read */ }
    writeAll(later);
  }
  let kept = 0;
  if (keep && result.said) kept = (await import('./keep.mjs')).keepChats(result.said, (p) => slugs.get(p), { store, mask: (await import('../text.mjs')).mask });
  return { repos: done, memories, files, queued, kept, commit };
}
