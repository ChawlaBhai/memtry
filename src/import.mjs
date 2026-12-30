// Brings in what other places already know: a ChatGPT or Claude export, CLAUDE.md, AGENTS.md, any Markdown.
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { mask, maskAll } from './text.mjs';
import { Chat } from './scan/chat.mjs';
import { entries, stream, eachItem } from './scan/zip.mjs';
import { excerpts, pickQuotes } from './scan/index.mjs';
import { keepChats } from './scan/keep.mjs';
import { flat, isCommon, isOrdinary, words } from './scan/names.mjs';
import { fill } from './onboard.mjs';
import { rememberMany } from './remember.mjs';
import { removeBlock } from './connect/block.mjs';

// An export is somebody's file: a small zip can open into gigabytes. Real exports shrink to a tenth, not to a fortieth.
const LIMIT = { ratio: 40, free: 64 << 20, item: 32 << 20, message: 20_000, text: 120e6, chats: 50_000 };
/** The unpacked bytes, for as long as they are in proportion to the file. */
async function* fair(e) {
  let out = 0;
  for await (const b of await stream(e)) {
    out += b.length;
    if (out > LIMIT.free && out > e.packed * LIMIT.ratio) throw new Error('This zip opens into far more than an export would hold, so Memtry stopped reading. Nothing was imported. If it really is your export, unzip it and import conversations.json.');
    yield b;
  }
}
const n = (x, w) => `${x} ${w}${x === 1 ? '' : 's'}`;

/** One exported conversation as a Chat with the person's words only, or null. */
export function chatFrom(c, file) {
  if (c && typeof c.mapping === 'object' && c.mapping) {
    const chat = new Chat({ agent: 'chatgpt', id: c.conversation_id || c.id || '', file, title: c.title || '' });
    const said = Object.values(c.mapping).map((x) => x?.message)
      .filter((m) => m?.author?.role === 'user' && !m.metadata?.is_visually_hidden_from_conversation && Array.isArray(m.content?.parts))
      .sort((a, b) => (a.create_time ?? 0) - (b.create_time ?? 0));
    for (const m of said) chat.say(m.content.parts.map((p) => (typeof p === 'string' ? p : p?.text ?? '')).filter(Boolean).join('\n').slice(0, LIMIT.message), m.create_time ?? c.create_time, { ref: m.id });
    return chat;
  }
  if (Array.isArray(c?.chat_messages)) {
    const chat = new Chat({ agent: 'claude-app', id: c.uuid || '', file, title: c.name || '' });
    for (const m of c.chat_messages) if (m.sender === 'human') {
      const parts = Array.isArray(m.content) ? m.content.filter((p) => p?.type === 'text').map((p) => p.text).join('\n') : '';
      chat.say(String(parts || m.text || '').slice(0, LIMIT.message), m.created_at ?? c.created_at, { ref: m.uuid });
    }
    return chat;
  }
  return null;
}

/**
 * @param {string} file
 * @param {{repo?:string, by?:string, keep?:boolean}} [opts] keep: store the person's own messages for deep recall (default yes: they chose the file)
 * @returns {Promise<{kind:string, chats:number, messages:number, memories:number, notes:number, queued:number, repos:string[], text:string}>}
 */
export async function importFile(file, { repo, by = 'you', keep = true } = {}) {
  file = path.resolve(store.expand(file));
  let st; try { st = fs.statSync(file); } catch { throw new Error(`There is no file at ${file}.`); }
  store.open();
  if (repo && !store.repo(repo)) throw new Error(`There is no repo called "${repo}". Run \`memtry repos\` to see their names.`);
  if (st.isDirectory()) {
    const inner = fs.readdirSync(file).filter((x) => /^conversations(-\d+)?\.json$/.test(x)).map((x) => path.join(file, x));
    if (inner.length) return importChats(file, inner.map((f) => () => fs.createReadStream(f)), { repo, keep });
    throw new Error('That is a folder. Give me the zip from ChatGPT or Claude, its conversations.json, or a Markdown file.');
  }
  const head = Buffer.alloc(4); const fd = fs.openSync(file, 'r'); fs.readSync(fd, head, 0, 4, 0); fs.closeSync(fd);
  if (head.readUInt32LE(0) === 0x04034b50) {
    const list = (await entries(file)).filter((e) => /(^|\/)conversations(-\d+)?\.json$/.test(e.name));
    if (!list.length) throw new Error('There is no conversations.json in this zip. Memtry reads the exports of ChatGPT and Claude.');
    return importChats(file, list.map((e) => () => fair(e)), { repo, keep });
  }
  if (/\.json$/i.test(file)) return importChats(file, [() => fs.createReadStream(file)], { repo, keep });
  if (/\.(md|mdx|markdown|txt|mdc)$/i.test(file) || /^\.(cursorrules|windsurfrules|clinerules)$/.test(path.basename(file))) return importNotes(file, { repo, by });
  throw new Error('Memtry can import a ChatGPT or Claude export (zip or conversations.json) and Markdown files such as CLAUDE.md.');
}

async function importChats(file, sources, { repo, keep }) {
  const chats = [], ids = new Set();
  let items = 0, skipped = 0, held = 0, over = 0;
  for (const open of sources) {
    const r = await eachItem(await open(), (c) => {
      if (held > LIMIT.text || chats.length >= LIMIT.chats) { over++; return; }
      const chat = chatFrom(c, file); if (!chat) return; items++; if (!chat.msgs.length || ids.has(chat.id)) return; ids.add(chat.id); chats.push(chat); for (const m of chat.msgs) held += m.text.length + 200;
    }, { longest: LIMIT.item });
    skipped += r.skipped;
  }
  if (!items) throw new Error('No conversations were found in this file. Memtry reads the exports of ChatGPT and Claude.');
  // These chats have no folder, so a project is known only by its name.
  const names = new Map();
  for (const r of store.repos()) if (r.kind !== 'you' && !r.borrowed) for (const x of [r.name, r.slug, ...r.aliases]) { const k = flat(x); if (!isCommon(x) && !isOrdinary(x)) names.set(k, names.has(k) && names.get(k) !== r.slug ? null : r.slug); }
  const by = new Map();
  for (const c of chats) {
    let last = repo || '';
    for (const m of c.msgs) {
      const w = words(`${m === c.msgs[0] ? c.title : ''} ${m.text}`).slice(0, 800), hits = {};
      if (!repo) for (let i = 0; i < w.length; i++) for (const k of [w[i], w[i] + (w[i + 1] ?? '')]) { const s = names.get(k); if (s) hits[s] = (hits[s] || 0) + 1; }
      last = Object.entries(hits).sort((a, b) => b[1] - a[1])[0]?.[0] || last;
      m.slug = last || 'you';
      (by.get(m.slug) ?? by.set(m.slug, []).get(m.slug)).push({ m, c });
    }
  }
  const from = chats[0]?.agent === 'claude-app' ? 'Claude' : 'ChatGPT', packets = [];
  for (const [slug, list] of by) {
    const r = store.repo(slug), e = excerpts(list, maskAll, 6000);
    if (!e.length) continue;
    packets.push({ key: `import:${from}:${slug}`, repo: slug, name: slug === 'you' ? `You, from ${from}` : `${r.name}, from ${from}`, you: slug === 'you' || undefined, score: slug === 'you' ? 9e5 : list.length, facts: [], files: [], chats: [], paths: r.paths, gone: r.paths.filter((p) => !store.fileExists(p)), quotes: pickQuotes(list, maskAll, 40, slug === 'you'), excerpts: e });
  }
  const queued = packets.length ? await fill(packets) : 0;
  if (keep) keepChats(chats.map((c) => ({ agent: c.agent, id: c.id, title: c.title, at: c.at, last: c.last, lines: c.msgs.map((m) => ({ at: m.at, text: m.text, project: { slug: m.slug } })) })), (p) => p.slug, { store, mask });
  const messages = chats.reduce((a, c) => a + c.msgs.length, 0);
  return { kind: 'chats', chats: chats.length, messages, memories: 0, notes: 0, queued, repos: [...by.keys()], skipped,
    text: `Read ${n(chats.length, 'chat')} with ${n(messages, 'message')} of yours from ${from}.${skipped ? ` ${n(skipped, 'chat')} could not be read.` : ''}${over ? ` This is more than Memtry reads in one go, so ${n(over, 'chat')} at the end of the file ${over === 1 ? 'was' : 'were'} left out.` : ''} ${queued ? `${n(queued, 'packet')} added for onboarding. Say /memtry-onboarding in any agent to turn them into memories.` : 'Nothing new to onboard.'}` };
}

const RULES = /^(claude|agents|gemini|memory|soul|\.cursorrules|\.windsurfrules|\.clinerules|copilot-instructions)(\.local|\.override)?(\.md)?$/i;

/** Bullets and short paragraphs of an instruction file, each with its heading. */
export function rulesIn(text) {
  const out = [];
  let heading = '', fence = false, item = null, front = /^---\r?\n/.test(text);
  const flush = () => { if (item) { const t = item.replace(/\s+/g, ' ').trim(); if (t.length >= 12 && t.length <= 1200 && !/:$/.test(t)) out.push({ text: t, heading }); } item = null; };
  text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/).forEach((l, i) => {
    if (front) { if (i && l.trim() === '---') front = false; return; }
    if (/^\s*(```|~~~)/.test(l)) { flush(); fence = !fence; return; }
    if (fence) return;
    const h = l.match(/^#{1,6}\s+(.*)/), b = l.match(/^\s*(?:[-*+]|\d+[.)])\s+(.*)/);
    if (h) { flush(); heading = h[1].replace(/[*_`#]/g, '').trim(); }
    else if (b) { flush(); item = b[1]; }
    else if (!l.trim() || /^\s*(\||[-=*_]{3,}\s*$|@\S+\s*$)/.test(l)) flush();
    else item = item === null ? l : `${item} ${l.trim()}`;
  });
  flush();
  return out;
}

/** A heading as a tag: tags are short, headings need not be. */
const tag = (h) => { const c = [...h]; return c.length > 60 ? `${c.slice(0, 57).join('').trim()}...` : h; };

function importNotes(file, { repo, by }) {
  if (fs.statSync(file).size > 2 << 20) throw new Error('This file is over 2 MB. Split it up or import the parts that matter.');
  const text = removeBlock(fs.readFileSync(file, 'utf8').replace(/^\ufeff/, ''));
  if (!text.trim()) throw new Error('That file is empty.');
  const name = path.basename(file), real = (() => { try { return fs.realpathSync(file); } catch { return file; } })();
  // A file inside a project's folder belongs to that project. One that isn't is about the person.
  const home = store.repos().filter((r) => !r.borrowed).flatMap((r) => r.paths.map((p) => [r.slug, p])).filter(([, p]) => real.startsWith(p + path.sep) || file.startsWith(p + path.sep)).sort((a, b) => b[1].length - a[1].length)[0];
  const slug = repo || home?.[0] || 'you';
  if (RULES.test(name)) {
    const rules = rulesIn(text);
    if (rules.length) {
      const r = rememberMany(rules.map((x) => ({ text: x.text, repo: slug, src: 'seen', by, ...(x.heading ? { tags: [tag(x.heading)] } : {}) })), { by, why: `import ${name}` });
      return { kind: 'rules', chats: 0, messages: 0, memories: r.added, notes: 0, queued: 0, repos: [slug], text: `Saved ${r.added === 1 ? '1 memory' : `${r.added} memories`} from ${name} in "${slug}".${r.known ? ` ${r.known} were there already.` : ''}` };
    }
  }
  let doc = name.replace(/\.[^.]*$/, '').replace(/[/\\:*?"<>|]/g, '-').replace(/^\.+/, '') || 'note';
  if (/^(context|highlights|changelog)$/i.test(doc)) doc = `imported ${doc}`;
  const same = store.readDoc(slug, `${doc}.md`);
  if (same !== null && same !== mask(text)) { let i = 2; while (![null, mask(text)].includes(store.readDoc(slug, `${doc} ${i}.md`))) i++; doc = `${doc} ${i}`; }
  const commit = store.write([{ op: 'doc', repo: slug, name: `${doc}.md`, text }], { by, why: `import ${name}` });
  return { kind: 'note', chats: 0, messages: 0, memories: 0, notes: commit ? 1 : 0, queued: 0, repos: [slug], text: commit ? `Added ${name} as a note in "${slug}". Agents can find it with recall.` : `${name} is in "${slug}" already.` };
}
