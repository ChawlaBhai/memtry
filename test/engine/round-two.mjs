// Scores the second round's sets: node test/engine/round-two.mjs [-v]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brain } from './brain.mjs';
import * as Q from './round-two-set.mjs';
const tmp = fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-two-'));
process.env.MEMTRY_HOME = tmp;
const store = await import('../../src/store.mjs'), R = await import('../../src/remember.mjs'), { recall } = await import('../../src/recall.mjs'), { signals } = await import('../../src/hooks.mjs'), { sentences } = await import('../../src/scan/quotes.mjs'), T = await import('../../src/text.mjs');
const now = await import('../../src/now.mjs').catch(() => null);
store.open();
for (const r of brain()) { if (r.slug !== 'you') store.createRepo({ slug: r.slug, name: r.name, kind: r.kind, about: r.about, paths: r.paths }); store.write(r.memories.map((m) => ({ op: 'add', repo: r.slug, memory: m }))); }
const Y = '/w/young';
function youngBrain() { // a brain of its own, so that nothing else is in it
  const old = process.env.MEMTRY_HOME; process.env.MEMTRY_HOME = `${tmp}-young`; store.open(); store.createRepo({ name: 'Raftar', paths: [Y] }); store.write(Q.young.map((text) => ({ op: 'add', repo: 'raftar', memory: { text, kind: R.kindOf(text) } })));
  const out = [Q.youngHits.map(([p, w]) => { const r = ask(p, Y); return [r.text.includes(w), p, r.text.slice(120, 400)]; }), Q.youngQuiet.map((p) => { const r = ask(p, Y); return [!r.text, p, r.text.slice(120, 400)]; })];
  fs.rmSync(process.env.MEMTRY_HOME, { recursive: true, force: true }); process.env.MEMTRY_HOME = old; return out;
}
const ask = (prompt, cwd) => recall({ prompt, cwd: store.expand(cwd), event: 'prompt', quiet: true });
let n = 0; const place = () => store.createRepo({ name: `Spot ${(++n).toString(36)}x` }).slug, texts = (s) => store.repo(s).context.flatMap((g) => g.items);
const hit = (l) => l.map(([p, c, w]) => { const r = ask(p, c); return [r.text.includes(w), p, r.text.slice(0, 500)]; }), hush = (l) => l.map(([p, c]) => { const r = ask(p, c); return [!r.text, p, r.text.slice(130, 400)]; });
const [youngHits, youngQuiet] = youngBrain();
export const score = {
  'young brain, found': youngHits, 'young brain, silent': youngQuiet,
  'in the project, found': hit(Q.here), 'in the project, found (held)': hit(Q.heldHere), 'in the project, silent': hush(Q.hereQuiet), 'in the project, silent (held)': hush(Q.heldHereQuiet),
  'where was I, understood': Q.standing.map((p) => [!!now?.asksNow(p), p]), 'where was I, not confused': Q.notStanding.map((p) => [!now?.asksNow(p), p]),
  'finished work': Q.finished.map(([open, note, want]) => { const s = place(), o = R.remember({ text: open, kind: 'task', repo: s }), r = R.remember({ text: note, repo: s }); const got = !texts(s).some((m) => m.id === o.memory.id) ? true : r.close?.some((m) => m.id === o.memory.id && m.open) ? 'ask' : false; return [got === want, open, note, got]; }),
  'changed facts keep the past': Q.changed.map(([a, b, kind]) => { const s = place(); R.remember({ text: a, kind, repo: s }); const r = R.remember({ text: b, repo: s }); const all = texts(s); return [r.status !== 'known' && (all.some((m) => m.was?.text === a && m.kind === kind) || all.some((m) => m.text === a)), a, b, r.status]; }),
  'the same thing said twice': Q.sameThing.map(([a, b]) => { const s = place(); R.remember({ text: a, repo: s }); return [R.remember({ text: b, repo: s }).status === 'known', a, b]; }),
  'two events, no clash': Q.events.map(([a, b]) => [!T.clash(a, b), a, b]), 'one fact, clash': Q.facts.map(([a, b]) => [!!T.clash(a, b), a, b]),
  'corrections heard': Q.heard.map((t) => [signals(t, sentences).length > 0, t]), 'chatter not heard': Q.unheard.map((t) => [!signals(t, sentences).length, t]),
  'kind of a dropped thing': Q.dropped.map(([t, k]) => [R.kindOf(t) === k, t, R.kindOf(t)]),
};
fs.rmSync(tmp, { recursive: true, force: true });
export const right = (k) => score[k].filter((x) => x[0]).length;
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const k of Object.keys(score)) { console.log(`${k}: ${right(k)}/${score[k].length}`); if (process.argv.includes('-v') && !k.includes('held')) for (const x of score[k]) if (!x[0]) console.log('   ', JSON.stringify(x.slice(1))); }
