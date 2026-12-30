// One repo as one readable Markdown file, for somebody else. And somebody else's file as a borrowed repo.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHash } from 'node:crypto';
import * as store from './store.mjs';
import { clean, items, KINDS, parse, today } from './md.mjs';
import { mask } from './text.mjs';

const { fail } = store;
const MAX = 1_000_000;
const PRIVATE = [
  [/\[hidden: /, 'mentions a secret'],
  [/[\w.+-]+@[\w-]+\.[\w.]+/, 'has an email address'],
  [/(?<![\d.])\+?\d[\d ()-]{8,}\d(?![\d.])/, 'has a long number, maybe a phone'],
  [/(?:\/Users\/|\/home\/|[A-Z]:\\Users\\|~\/)/i, 'has a folder on this computer'],
  [/\b(?:10|127|192\.168|172\.(?:1[6-9]|2\d|3[01]))(?:\.\d{1,3}){2,3}\b/, 'has a private network address'],
];

/** What would be shared: {name, text, kept, removed:[{text, why}]}. Writes nothing. */
export function pack(slug) {
  const r = store.repo(slug);
  if (!r) throw fail(`There is no repo called "${slug}".`, 404);
  if (r.kind === 'you') throw fail('The "you" repo is about you, so it can\'t be shared.');
  if (r.borrowed) throw fail(`${r.name} is somebody else's pack. Share the original instead.`);
  const removed = [], out = [];
  let kept = 0;
  const here = [os.homedir(), ...r.paths].filter((p) => p.length > 3);
  const bad = (t) => PRIVATE.find(([re]) => re.test(t))?.[1] ?? (here.some((p) => t.includes(p)) ? 'has a folder on this computer' : undefined);
  for (const g of r.context) {
    const lines = [];
    for (const m of g.items) {
      const why = bad(m.text) ?? (m.disputed ? 'is not settled' : m.src === 'guess' ? 'is only a guess' : m.kind === 'task' ? 'is a to-do of yours' : null);
      if (why) removed.push({ text: m.text, why }); else { lines.push(`- ${m.text}${m.kind === 'fact' ? '' : ` <!-- kind:${m.kind} -->`}`); kept++; }
    }
    if (lines.length) out.push(`## ${bad(g.heading) ? 'Notes' : g.heading || 'Notes'}`, '', ...lines, '');
  }
  const links = r.files.filter((f) => f.type === 'link' && !bad(`${f.path} ${f.what}`));
  if (links.length) out.push('## Links', '', ...links.map((f) => `- ${f.what || 'Link'}: ${f.path}`), '');
  for (const f of r.files) if (f.type !== 'link') removed.push({ text: f.path, why: f.type === 'chat' ? 'is a chat of yours' : 'is a file on this computer' });
  for (const d of r.docs) removed.push({ text: d, why: 'is a separate note; share it by hand if you want' });
  const about = bad(r.about) ? '' : r.about;
  const text = mask(`---\nmemtry: 1\nname: ${r.name}\n${about ? `about: ${about}\n` : ''}made: ${today()}\n---\n\n# ${r.name}\n\n${about ? `${about}\n\n` : ''}${out.join('\n')}`);
  return { name: r.name, slug, text, kept, removed };
}

/** Read a pack's text: {name, about, memories:[{text, kind, heading}]}. */
export function readPack(text, fallback = 'Borrowed') {
  if (text.length > MAX) throw fail('That file is over 1 MB, too big for a pack.');
  if (/\0/.test(text)) throw fail('That is not a text file.');
  const head = /^\ufeff?---\r?\n([\s\S]*?)\r?\n---/.exec(text)?.[1] ?? '';
  const of = (k) => new RegExp(`^${k}:\\s*(.+)$`, 'm').exec(head)?.[1].trim() ?? '';
  const memories = [];
  for (const m of items(parse(text, 'pack'))) {
    const kind = /<!--\s*kind:(\w+)\s*-->/.exec(m.text)?.[1];
    let t;
    try { t = clean(m.text.replace(/<!--[\s\S]*?-->/g, ''), 1500); } catch { continue; }
    if (t && memories.length < 1500) memories.push({ text: t, kind: KINDS.includes(kind) ? kind : m.kind, heading: clean(m.heading, 80) || 'Notes' });
  }
  if (!memories.length) throw fail('There are no notes in that file. A pack is a Markdown file with lines that start with "- ".');
  return { name: clean(of('name') || fallback, 80), about: clean(of('about'), 300), memories };
}

/** Get a pack's text from a file, an https address or owner/repo (its memtry.md on GitHub). */
export async function fetchPack(source) {
  if (fs.existsSync(source)) {
    if (fs.statSync(source).size > MAX) throw fail('That file is over 1 MB, too big for a pack.');
    return { text: fs.readFileSync(source, 'utf8'), from: fs.realpathSync(source), name: source.split(/[\\/]/).pop().replace(/(\.memtry)?\.md$/i, '') };
  }
  let url;
  if (/^[\w.-]+\/[\w.-]+$/.test(source)) url = `https://raw.githubusercontent.com/${source}/HEAD/memtry.md`;
  else if (/^https:\/\//i.test(source)) url = source.replace(/^https:\/\/github\.com\/([^/]+\/[^/]+)\/blob\//, 'https://raw.githubusercontent.com/$1/');
  else throw fail('Give a file, an address that starts with https://, or a GitHub owner/repo.');
  let r;
  try { r = await fetch(url, { signal: AbortSignal.timeout(15_000), headers: { Accept: 'text/plain, text/markdown' } }); } catch { throw fail(`${url} did not answer. Check the address and your connection.`); }
  if (!r.ok) throw fail(r.status === 404 ? `There is no pack at ${url}.` : `${url} answered with ${r.status}.`);
  const parts = [];
  let size = 0;
  for await (const c of r.body) { size += c.length; if (size > MAX) throw fail('That file is over 1 MB, too big for a pack.'); parts.push(c); }
  return { text: Buffer.concat(parts).toString('utf8'), from: source, name: source.split('/').pop().replace(/(\.memtry)?\.md$/i, '') };
}
const mark = (p) => createHash('sha256').update(JSON.stringify([p.name, p.about, p.memories.map((m) => [m.text, m.kind, m.heading])])).digest('hex').slice(0, 24);
/** Two files with the same name are two packs. Only the same full source, or the very same content, is the same pack. */
const sameSource = (a, b) => (/^https:\/\//i.test(a) || path.isAbsolute(a) ? a === b : a.toLowerCase() === b.toLowerCase());
/**
 * Install as a borrowed repo: read-only, never recalled by itself until the person allows it.
 * Adding again updates it. A yes was for what the person saw, so new content needs a new yes: then `asksAgain` is true.
 */
export function install({ name, about, memories }, from, { by = 'you' } = {}) {
  store.open();
  const now = mark({ name, about, memories });
  return store.withLock(() => {
    const old = store.repos().find((r) => r.borrowed && sameSource(r.borrowed.from, from)) ?? store.repos().find((r) => r.borrowed?.mark === now);
    const kept = !!old && old.borrowed.mark === now;
    let slug = old?.slug;
    if (!slug) { const base = store.slugify(name); slug = base; for (let i = 2; store.repo(slug); i++) slug = `${base}-${i}`; }
    const ops = [{ op: 'repo', slug, patch: { name: old?.name ?? name, kind: 'project', about, paths: [], aliases: [], recall: kept ? old.recall === true : false, borrowed: { from, at: today(), mark: now }, created: old?.created ?? today() } }];
    if (old) for (const g of store.repo(slug).context) for (const m of g.items) ops.push({ op: 'remove', repo: slug, id: m.id });
    for (const m of memories) ops.push({ op: 'add', repo: slug, memory: { ...m, src: 'seen', by: 'pack' } });
    store.write(ops, { by, why: `${old ? 'updated' : 'borrowed'} ${name}` });
    return { ...store.repo(slug), asksAgain: !kept && old?.recall === true };
  });
}
/** Let agents see a borrowed pack by themselves, or not. */
export const allow = (slug, on = true) => { const r = store.repo(slug); if (!r?.borrowed) throw fail(`"${slug}" is not a borrowed pack.`); return store.updateRepo(slug, { recall: on }, { why: on ? 'agents may use this pack' : 'agents no longer use this pack' }); };
