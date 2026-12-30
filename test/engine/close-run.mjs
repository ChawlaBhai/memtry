import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { brain } from './brain.mjs';
import { close as one, second } from './close-set.mjs';
const tmp = fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-close-'));
process.env.MEMTRY_HOME = tmp;
const store = await import('../../src/store.mjs'), { remember } = await import('../../src/remember.mjs'), { call } = await import('../../src/mcp.mjs'), { estimate } = await import('../../src/text.mjs');
store.open();
const pool = brain().filter((r) => r.kind === 'project');
const close = [...one, ...second];
export const missed = [];
let tokens = 0, replies = 0, quiet = 0;
for (let i = 0; i < close.length; i++) {
  const [a, b] = close[i], { slug } = store.createRepo({ name: `Place ${String.fromCharCode(97 + Math.floor(i / 26))}${String.fromCharCode(97 + i % 26)}` });
  store.write(pool[i % pool.length].memories.map((m) => ({ op: 'add', repo: slug, memory: m })));
  const old = remember({ text: a, repo: slug });
  const reply = await call('remember', { text: b, repo: slug, src: 'said' }, { agent: 'test' });
  tokens += estimate(reply); replies++;
  if (!reply.includes(old.memory.id)) missed.push([i, a, b, reply.slice(0, 400)]);
}
export const share = 1 - missed.length / close.length, average = Math.round(tokens / replies);
const out = (from, to) => `${to - from - missed.filter((m) => m[0] >= from && m[0] < to).length}/${to - from}`;
console.log(`Contradicted note among the close ones: first set ${out(0, one.length)}, second set ${out(one.length, close.length)}. The reply costs about ${average} tokens.`);
if (process.argv.includes('-v')) console.log(missed);
fs.rmSync(tmp, { recursive: true, force: true });
