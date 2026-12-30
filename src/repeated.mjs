// "You've said this 11 times": instructions the person kept repeating, counted by the scan and offered once.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { hold, maskAll, maskPiece, similar, SOFT, tokens, words } from './text.mjs';
import { known, remember, turnDown, turnedDown } from './remember.mjs';
import { quotesIn } from './scan/quotes.mjs';

const file = () => path.join(store.home(), 'state', 'repeated.json');
const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return []; } };
// Said for the work at hand, not for good
const ONCE = /\b(?:this (?:time|one|file|page|bug|error|line)|for now|right now|today|tomorrow|just now|above|below|attached|again)\b|\?\s*$|https?:/i;

const KIN = ['rule', 'correction'];
const BAN = /\b(?:never|not|no|dont|stop|avoid|nahi|mat|you (?:ran|used|did|added|made|keep|still))\b/;
/** Is the thing told to do (true) or told not to do (false)? Looks at the words before it, up to the last comma. */
const wanted = (text, t) => text.toLowerCase().replace(/n['’]t\b/g, ' not').split(/[,;.!?]|\bbut\b/).filter((p) => tokens(p).includes(t)).map((p) => !BAN.test(p));
/** "Always use pnpm here, never npm", "I told you to use pnpm": short, one telling word shared, and it is meant the same way. */
function sameRule(a, b, often) {
  const B = new Set(tokens(b)), rare = Math.max(3, often.lines * 0.02);
  const both = [...new Set(tokens(a))].filter((t) => B.has(t) && !SOFT.has(t) && t.length > 2);
  if (!both.some((t) => often.get(t) <= Math.max(rare, 4))) return false;
  if (both.some((t) => { const x = wanted(a, t), y = wanted(b, t); return !x.some((v) => y.includes(v)); })) return false;
  return both.length >= 2 || Math.min(tokens(a).filter((t) => !SOFT.has(t)).length, B.size) <= 2;
}
/** The wording to offer: a whole rule in few words, not "you ran npm again". */
const best = (l) => l.map((t) => t.quote).sort((a, b) => plain(b) - plain(a) || a.length - b.length)[0];
const plain = (t) => (/^(?:please\s+)?(?:always|never|do not|don'?t|use|keep|only|from now on|hamesha|kabhi)\b/i.test(t) ? 2 : 0) + (/\b(?:told|said|again|you (?:ran|did|used|keep))\b/i.test(t) ? 0 : 1);

const LASTING = /\b(?:always|never|told you|i said|hamesha|kabhi)\b/i;

/** said: [{agent, id, lines:[{at, text, repo}]}] → groups of the same instruction from at least 3 chats, most repeated first. */
export function count(said, limit = 12) {
  const groups = [], byWord = new Map(), seen = new Set(), often = new Map();
  let lines = 0;
  for (const c of said) for (const l of c.lines) if (!l.left) { lines++; for (const t of new Set(tokens(l.text.slice(0, 2000)))) often.set(t, (often.get(t) ?? 0) + 1); }
  often.lines = lines;
  for (const c of said) for (const l of c.lines) {
    if (l.left || l.short === false) continue; // about something the person left out, or long enough to hold somebody else's words
    for (const q of quotesIn(l.text)) {
      const text = maskAll(q.text.replace(/\s+/g, ' ').trim()), key = words(text).join(' '), n = tokens(text).length;
      if (!['rule', 'correction', 'preference'].includes(q.kind) || ONCE.test(LASTING.test(text) ? text.replace(/\bagain\b/gi, '') : text) || n < 2 || text.length > 200 || seen.has(`${l.at}|${key}`)) continue;
      seen.add(`${l.at}|${key}`); // a forked chat repeats its past
      const marks = [...new Set(tokens(text))].filter((t) => !SOFT.has(t));
      if (!marks.length) continue;
      hold(text);
      let best = null, top = 0.74; // close matches only
      for (const g of new Set(marks.flatMap((t) => byWord.get(t) ?? []))) { const s = similar(g.text, text); if (s > top) { best = g; top = s; } }
      if (!best && n <= 9) best = [...new Set(marks.flatMap((t) => byWord.get(t) ?? []))].find((g) => g.repo === (l.repo ?? null) && g.short && KIN.includes(q.kind) && sameRule(g.text, text, often)) ?? null;
      if (!best) { groups.push(best = { text, repo: l.repo ?? null, short: n <= 9 && KIN.includes(q.kind), said: [] }); for (const t of marks) (byWord.get(t) ?? byWord.set(t, []).get(t)).push(best); }
      best.said.push({ at: l.at, agent: c.agent, quote: text, whole: l.text, chat: `${c.agent}/${c.id}`, repo: l.repo ?? null });
    }
  }
  return groups.filter((g) => new Set(g.said.map((x) => x.chat)).size >= 3).map((g) => {
    for (const x of g.said) x.quote = maskPiece(x.whole, x.quote);
    const times = g.said.sort((a, b) => (a.at < b.at ? 1 : -1)), repos = new Set(times.map((t) => t.repo));
    return { id: 'r' + createHash('sha256').update(words(g.text).join(' ')).digest('hex').slice(0, 8), text: best(times), count: times.length, chats: new Set(times.map((t) => t.chat)).size, repo: repos.size === 1 && times[0].repo ? times[0].repo : 'you', times: times.slice(0, 20).map(({ at, agent, quote }) => ({ at, agent, quote })) };
  }).sort((a, b) => b.count - a.count).slice(0, limit);
}
/** Called by the scan. repoOf(project) → slug, or undefined for a project the person left out. */
export function keepCount(said, repoOf) {
  const rows = count(said.map((c) => ({ ...c, lines: c.lines.filter((l) => !l.project || repoOf(l.project)).map((l) => ({ ...l, repo: l.project ? repoOf(l.project) : null })) })));
  const before = read().filter((r) => r.commit); // answered ones keep their answer, so that undo still finds them
  store.writeAtomic(file(), JSON.stringify([...rows, ...before.filter((r) => !rows.some((x) => x.id === r.id))].map((r) => ({ ...r, commit: before.find((x) => x.id === r.id)?.commit }))));
  return rows.length;
}
/** Up to five that are neither saved nor turned down. */
export function repeated() {
  const no = turnedDown(), undone = new Set(store.commits().map((c) => c.undoes).filter(Boolean));
  return read().filter((r) => (!r.commit || undone.has(r.commit)) && !no(r.text) && !r.times.some((t) => known(t.quote, r.repo))).slice(0, 5).map(({ commit, ...r }) => ({ ...r, repo: store.repo(r.repo) ? r.repo : 'you' }));
}
export function answerRepeated(id, { yes, text, by = 'you' } = {}) {
  const r = read().find((x) => x.id === id);
  if (!r) throw store.fail('That one is not on the list any more.', 404);
  const answered = (commit) => { store.withLock(() => store.writeAtomic(file(), JSON.stringify(read().map((x) => (x.id === id ? { ...x, commit } : x))))); return commit; };
  const where = store.repo(r.repo) ? r.repo : 'you';
  if (!yes) {
    turnDown(r.text);
    return { status: 'ok', memory: null, commit: answered(store.record({ by, why: 'not a rule', repos: [where], items: [{ op: 'remove', id, repo: where, text: r.text }], refused: r.text })) };
  }
  const out = remember({ text: text?.trim() || r.text, kind: 'rule', src: 'said', by, repo: store.repo(r.repo) ? r.repo : 'you' });
  return { status: out.status, memory: out.memory, commit: answered(store.commits().at(-1)?.id ?? null) };
}
