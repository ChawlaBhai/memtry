// Rates for the third round. Run: node test/engine/round-three.mjs [-v]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as S from './round-three-set.mjs';
import { heldHarmless, heldSecrets } from './secret-heldout.mjs';

const old = process.env.MEMTRY_HOME, tmp = fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-r3-')); process.env.MEMTRY_HOME = tmp;
const store = await import('../../src/store.mjs'), R = await import('../../src/remember.mjs'), { recall } = await import('../../src/recall.mjs'), T = await import('../../src/text.mjs'), { count } = await import('../../src/repeated.mjs');
store.open();
let n = 0; const place = () => store.createRepo({ name: `Spot ${(++n).toString(36)}x` }).slug;
const second = ([a, b]) => { const repo = place(); R.remember({ text: a, repo }); return R.remember({ text: b, repo }); };
const shown = (p) => { const r = second(p); return r.status === 'clash' || r.status === 'changed' || !!r.close?.some((m) => m.alike); };
const one = (p) => ['known', 'changed'].includes(second(p).status);
const Y = '/w/studio', studio = store.createRepo({ name: 'Bloom', paths: [Y] }).slug; store.write(S.studio.map((text) => ({ op: 'add', repo: studio, memory: { text, kind: R.kindOf(text) } })));
const other = store.createRepo({ name: 'Elsewhere' }).slug; store.write(Array.from({ length: 120 }, (_, i) => ({ op: 'add', repo: other, memory: { text: `Part ${i} of the ${['shelf', 'ledger', 'garden', 'route', 'panel', 'engine'][i % 6]} list was checked in week ${i % 50}` } })));
const ask = (prompt) => recall({ prompt, cwd: Y, event: 'prompt', quiet: true }).text;
const chats = (l) => l.map((text, i) => ({ agent: 'claude', id: `c${i}`, lines: [{ at: `2026-0${i + 1}-10T10:00:00.000Z`, text, project: 'p', repo: 'p' }] }));
const hidden = ([t, v]) => { const o = T.mask(t.replace('§', () => v)); for (let i = 0; i + 5 <= v.length; i++) if (o.includes(v.slice(i, i + 5))) return false; return true; };
const rate = (l, f) => l.map((x) => [!!f(x), x]);
export const score = {
  'secrets hidden (held)': rate(heldSecrets, hidden), 'look-alikes left alone (held)': rate(heldHarmless, (t) => !T.findSecrets(t).length),
  'contradiction shown': rate(S.against, shown), 'contradiction shown (held)': rate(S.heldAgainst, shown), 'side by side, quiet': rate(S.beside, (p) => !shown(p)),
  'an addition is one note': rate(S.longer, one), 'an addition is one note (held)': rate(S.heldLonger, one), 'an exception is no repeat': rate(S.notLonger, (p) => !one(p)),
  'one telling word': rate(S.telling, ([p, w]) => ask(p).includes(w)), 'one telling word (held)': rate(S.heldTelling, ([p, w]) => ask(p).includes(w)), 'small talk, silent (held)': rate(S.heldSmallTalk, (p) => !ask(p)),
  'repeated rule found': rate(S.said, ([l, w]) => count(chats(l))[0]?.text.toLowerCase().includes(w.toLowerCase())), 'repeated rule found (held)': rate(S.heldSaid, ([l, w]) => count(chats(l))[0]?.text.toLowerCase().includes(w.toLowerCase())), 'different rules stay apart (held)': rate(S.heldNotSaid, (l) => !count(chats(l)).length),
};
fs.rmSync(tmp, { recursive: true, force: true }); if (old === undefined) delete process.env.MEMTRY_HOME; else process.env.MEMTRY_HOME = old;
export const right = (k) => score[k].filter((x) => x[0]).length;
if (process.argv[1] === fileURLToPath(import.meta.url)) for (const k of Object.keys(score)) { console.log(`${k}: ${right(k)}/${score[k].length}`); if (process.argv.includes('-v') && !k.includes('held')) for (const x of score[k]) if (!x[0]) console.log('   ', JSON.stringify(x[1])); }
