// "Use tabs" and "Use spaces": two memories that may not both be true. Until somebody answers, the question stays open
// here (state/pairs.json), and agents see it beside both. Once answered it is never asked again.
import { createHash } from 'node:crypto';
import path from 'node:path';
import fs from 'node:fs';
import * as store from './store.mjs';

const file = () => path.join(store.home(), 'state', 'pairs.json');
const mark = (t) => createHash('sha256').update(String(t).trim().toLowerCase()).digest('hex').slice(0, 16);
const both = (a, b) => [mark(a), mark(b)].sort().join('~');
let kept = null;
function read() {
  const f = file(), s = fs.statSync(f, { throwIfNoEntry: false }), sig = s ? `${f}|${s.mtimeMs}|${s.size}|${s.ino}` : f;
  if (kept?.sig === sig) return kept.v;
  let v = {};
  try { v = JSON.parse(fs.readFileSync(f, 'utf8')); } catch {}
  v = { open: Array.isArray(v.open) ? v.open : [], fine: Array.isArray(v.fine) ? v.fine : [] };
  kept = { sig, v };
  return v;
}
const save = (fn) => store.withLock(() => { const v = read(); store.writeAtomic(file(), JSON.stringify(fn({ open: [...v.open], fine: [...v.fine] }))); });

/** Keep asking about these two, unless somebody said already that both are true. a, b: {id, text} */
export function wonder(a, b) {
  const k = both(a.text, b.text), v = read();
  if (v.fine.includes(k) || v.open.some((p) => p.k === k)) return;
  save((x) => ({ ...x, open: [...x.open, { a: a.id, b: b.id, k }].slice(-200) }));
}
/** Was this pair answered already? */
export const answered = (a, b) => read().fine.includes(both(a.text, b.text));
/** Both are true: don't ask again. */
export const bothTrue = (a, b) => save((x) => { const k = both(a.text, b.text); return { open: x.open.filter((p) => p.k !== k), fine: [...x.fine.filter((f) => f !== k), k].slice(-2000) }; });
/** The open questions, as pairs of memories. One that changed or went is no question any more. get: id → {text} */
export const wondering = (get) => read().open.flatMap((p) => { const a = get(p.a), b = get(p.b); return a && b && both(a.text, b.text) === p.k ? [[a, b]] : []; });
/** For the lines agents get: the id this memory may not fit with, or ''. */
export function unsure(seg, x) {
  for (const p of read().open) if (p.a === x.id || p.b === x.id) {
    const other = p.a === x.id ? p.b : p.a, o = seg.items.find((i) => i.id === other) ?? store.memory(other);
    if (o && both(x.t, o.t ?? o.text) === p.k) return other;
  }
  return '';
}
