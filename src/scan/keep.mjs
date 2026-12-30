// Keeps the person's own messages, because some agents delete chats after a month.
// chats/<agent>/<chat id>.jsonl.gz holds {at,text} per line, secrets hidden. chats/index.json lists them.
import fs from 'node:fs';
import path from 'node:path';
import { gzipSync, gunzipSync } from 'node:zlib';
import { titleOf } from './typed.mjs';

const safe = (id) => String(id).replace(/[^\w.-]+/g, '_').replace(/^\.+/, '_').slice(0, 120) || 'chat';

/** Lines of one kept chat: [{at,text}] */
export function readKept(home, file) {
  if (!/^chats\/[\w.-]+\/[\w.-]+\.jsonl\.gz$/.test(file)) return [];
  try { return gunzipSync(fs.readFileSync(path.join(home, file))).toString('utf8').split('\n').filter(Boolean).map((l) => JSON.parse(l)); } catch { return []; }
}
export function keptIndex(home) {
  try { const j = JSON.parse(fs.readFileSync(path.join(home, 'chats', 'index.json'), 'utf8')); return Array.isArray(j.chats) ? j : { v: 1, chats: [] }; } catch { return { v: 1, chats: [] }; }
}

/**
 * @param {object[]} said result.said of a scan
 * @param {(project:object)=>string|undefined} slugOf  undefined: the person left that project out
 */
export function keepChats(said, slugOf, { store, mask }) {
  const home = store.home(), hide = (t) => mask(mask(t)); // twice: hiding one part can bring out another
  return store.withLock(() => {
    const index = keptIndex(home), at = new Map(index.chats.map((c) => [c.file, c]));
    let kept = 0, changed = false;
    for (const c of said) {
      const repos = {}, lines = [];
      for (const l of c.lines) {
        if (l.left) continue; // about something that was left out
        const slug = l.project ? slugOf(l.project) : 'you';
        if (!slug) continue;
        repos[slug] = (repos[slug] || 0) + 1;
        lines.push({ at: l.at, text: hide(l.text) });
      }
      if (!lines.length) continue;
      const file = `chats/${safe(c.agent)}/${safe(c.id)}.jsonl.gz`;
      // The agent may have dropped the start of a chat since last time. What was kept stays, hidden by today's rules.
      const old = at.has(file) ? readKept(home, file).map((l) => ({ at: l.at, text: hide(l.text) })) : [];
      const now = new Set(lines.map((l) => l.at).filter(Boolean)); // read again: today's reading of a message wins
      const all = new Map([...old.filter((l) => !now.has(l.at)), ...lines].map((l) => [`${l.at}\n${l.text}`, l]));
      kept++;
      const row = { id: String(c.id), agent: c.agent, title: titleOf(c.title), at: c.at, last: c.last, repos, messages: all.size, file };
      if (all.size === old.length && JSON.stringify(at.get(file)) === JSON.stringify(row)) continue;
      const text = [...all.values()].sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0)).map((l) => JSON.stringify(l)).join('\n') + '\n';
      store.writeAtomic(path.join(home, file), gzipSync(text));
      at.set(file, row); changed = true;
    }
    if (changed) store.writeAtomic(path.join(home, 'chats', 'index.json'), JSON.stringify({ v: 1, chats: [...at.values()].sort((a, b) => (a.last < b.last ? 1 : -1)) }));
    return kept;
  });
}
