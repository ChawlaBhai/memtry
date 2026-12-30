// What each session was given and what it saved, joined from the traces and the history. "Given" is all we know, never "used".
import * as store from './store.mjs';
import { change, turnDown } from './remember.mjs';

/** Newest session first. What no single session can claim is grouped by agent and day, with session ''. */
export function receipts({ repo, limit = 20 } = {}) {
  const items = new Map(), old = new Map(), names = new Map(), rows = new Map();
  for (const s of store.brainIndex()) { names.set(s.slug, s.repo.name); for (const x of s.items) items.set(x.id, { repo: s.slug, text: x.y === 'f' ? `${x.p} ${x.t}`.trim() : x.t }); }
  const log = store.commits();
  for (const c of log) for (const i of c.items ?? []) old.set(i.id, i); // the last words of what is gone
  const row = (agent, session, at) => {
    const key = `${agent}|${session || at.slice(0, 10)}`;
    let r = rows.get(key);
    if (!r) rows.set(key, r = { session: session || '', agent, repo: null, name: '', at, last: at, tokens: 0, given: new Map(), saved: [] });
    if (at < r.at) r.at = at;
    if (at > r.last) r.last = at;
    return r;
  };
  for (const t of store.traces('recalls')) {
    if (!t.ids?.length || !t.agent || t.agent === 'dashboard') continue;
    const r = row(t.agent, t.session, t.at);
    r.tokens += t.tokens || 0;
    if (t.repo && t.repo !== 'you') r.repo = t.repo;
    for (const id of t.ids) {
      const g = r.given.get(id), now = items.get(id), was = old.get(id);
      if (g) { g.times++; g.at = t.at; } else if (now || was) r.given.set(id, { id, repo: (now ?? was).repo, text: (now ?? was).text, at: t.at, times: 1, gone: !now });
    }
  }
  for (const c of log) {
    if (['you', 'memtry', 'scan', 'sync', 'pack'].includes(c.by) || !c.items?.length || c.undoes) continue;
    const r = row(c.by, c.session, c.at);
    for (const i of c.items) r.saved.push({ id: i.id, repo: i.repo, text: i.text, at: c.at, op: i.op, commit: c.id });
    r.repo ??= c.repos?.find((x) => x !== 'you') ?? null;
  }
  return [...rows.values()].filter((r) => !repo || r.repo === repo || r.saved.some((x) => x.repo === repo)).sort((a, b) => (a.last < b.last ? 1 : -1)).slice(0, limit)
    .map((r) => ({ ...r, name: names.get(r.repo) ?? '', given: [...r.given.values()].reverse(), saved: r.saved.reverse() }));
}

/** The person says a given note is wrong. With text: this is right. Without: it goes, and is not learned again. */
export function markWrong(id, { text, by = 'you' } = {}) {
  const r = store.withLock(() => {
    const before = store.memory(id), out = text?.trim() ? change({ id, action: 'edit', text, by }) : change({ id, action: 'forget', by });
    if (!text?.trim() && before) turnDown(before.text);
    return out;
  });
  return { ...r, commit: store.commits().at(-1)?.id ?? null };
}
