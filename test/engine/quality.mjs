// How often the right memory is in the block, and how often Memtry stays quiet when it should.
//   node test/engine/quality.mjs [-v] [--held]
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { brain } from './brain.mjs';
import * as Q from './questions.mjs';
import { everyday } from './more-quiet.mjs';

const tmp = fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-quality-'));
process.env.MEMTRY_HOME = tmp;
const store = await import('../../src/store.mjs');
const { recall } = await import('../../src/recall.mjs');

store.open();
for (const r of brain()) {
  if (r.slug !== 'you') store.createRepo({ slug: r.slug, name: r.name, kind: r.kind, about: r.about, paths: r.paths });
  store.write(r.memories.map((m) => ({ op: 'add', repo: r.slug, memory: m })), { by: 'test', why: 'fill' });
}
const size = [];
const run = (list) => list.map(([prompt, cwd, want]) => {
  const r = recall({ prompt, cwd: cwd ? store.expand(cwd) : os.homedir(), event: 'prompt', quiet: true });
  if (r.text) size.push(r.tokens);
  const lines = r.text.split('\n').slice(2);
  const pos = want ? lines.findIndex((l) => l.includes(want)) : -1;
  return { prompt, cwd, want, ok: want ? pos >= 0 : !r.text, pos, n: r.items.length, first: lines[0], why: r.items[0]?.why };
});
export const result = { tune: run(Q.tune), second: run(Q.second), held: run(Q.held), quiet: run(Q.quiet), quietHeld: run(Q.quietHeld), everyday: run(everyday) };
result.avgTokens = Math.round(size.reduce((a, b) => a + b, 0) / size.length);
fs.rmSync(tmp, { recursive: true, force: true });

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const line = (name, l) => `${name}: ${l.filter((x) => x.ok).length}/${l.length}` + (l[0].want ? `, right on the first line ${l.filter((x) => x.pos === 0).length}` : '');
  console.log([line('Questions used for tuning', result.tune), line('Second tuning batch', result.second), line('Held-out questions', result.held), line('Quiet prompts', result.quiet), line('Held-out quiet prompts', result.quietHeld), line('Everyday prompts with no answer in the brain', result.everyday), `Average block: ${result.avgTokens} tokens`].join('\n'));
  if (process.argv.includes('-v')) for (const k of ['tune', 'second', 'quiet', 'everyday', ...(process.argv.includes('--held') ? ['held', 'quietHeld'] : [])]) for (const x of result[k]) if (!x.ok) console.log(k, 'MISS', JSON.stringify([x.prompt, x.want, x.n, x.first, x.why]));
}
