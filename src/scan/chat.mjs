// One chat, built up while reading. Keeps the person's words and a tally of folders per message.
import path from 'node:path';
import { clean, titleFrom, isEmptyTalk } from './typed.mjs';

export class Chat {
  constructor({ agent, id, file, cwd = '', title = '' }) {
    Object.assign(this, { agent, id, file, cwd, title, at: '', last: '', msgs: [] });
    this.early = new Map(); // folders touched before the first message we kept
  }
  say(raw, at, { cwd, ref } = {}) {
    const { text, left } = clean(raw);
    const when = iso(at);
    if (cwd && !this.cwd) this.cwd = cwd;
    if (!text) return null;
    const m = { text, at: when, cwd: cwd || this.cwd, ref: ref ?? String(this.msgs.length + 1), touch: new Map() };
    m.short = !left.length && isShort(text) && !String(raw).includes('<pasted_content'); // surely typed by hand, not pasted from somebody else
    this.msgs.push(m);
    if (when) { if (!this.at || when < this.at) this.at = when; if (when > this.last) this.last = when; }
    if (!this.title && !isEmptyTalk(text) && text.length > 8) this.title = titleFrom(text);
    return m;
  }
  touch(list) {
    const into = this.msgs.at(-1)?.touch ?? this.early;
    for (const { path: p, w } of list) {
      // Folder of the file. One level is enough to find the project and keeps the tally small.
      const dir = path.extname(p) ? path.dirname(p) : p;
      into.set(dir, (into.get(dir) || 0) + w);
    }
  }
}

const isShort = (t) => t.length <= 600 && t.split('\n').filter((l) => l.trim()).length <= 6;

export function iso(at) {
  if (at == null || at === '') return '';
  if (typeof at === 'bigint') at = Number(at);
  if (typeof at === 'number') at = at < 1e11 ? at * 1000 : at;
  const d = new Date(at);
  return Number.isNaN(+d) ? '' : d.toISOString();
}
