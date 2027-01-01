import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { put, snapshot, tempHome } from './help.mjs';
import { KEY, laptop, MIRA, PROJECTS } from './laptop.mjs';

const home = tempHome(); process.env.MEMTRY_SCAN_HERE = '1'; process.env.MEMTRY_NO_VIEW = '1';
const roots = laptop(home), before = snapshot(home, ['.memtry']);
const store = await import('../../src/store.mjs'), { call } = await import('../../src/mcp.mjs'), R = await import('../../src/reading.mjs'), O = await import('../../src/onboard.mjs'), B = await import('../../src/begin.mjs');
store.open();
const brain = () => fs.readdirSync(path.join(home, '.memtry'), { recursive: true }).map((f) => path.join(home, '.memtry', f)).filter((f) => fs.statSync(f).isFile()).map((f) => fs.readFileSync(f, 'latin1')).join('\n');
const on = (a, agent = 'claude') => call('onboard', a, { agent, cwd: home });
const idIn = (t) => /packet (p-\w+)/.exec(t)?.[1];

test('nothing is read before a yes, and the person hears what would be', async () => {
  const t = await on({ action: 'start' });
  assert.match(t, /~\/Code/); assert.match(t, /~\/Writing/); assert.match(t, /old chats with Claude Code/); assert.match(t, /\.env/); assert.match(t, /stays on this computer/i);
  assert.equal((t.match(/^[a-e]\) /gm) ?? []).length, 5);
  assert.doesNotMatch(t, /kitebox|Tarifa|divorce/i, 'only the folders are named');
  assert.deepEqual(R.lookedAt(), []); assert.equal(store.repos().filter((r) => r.kind === 'project').length, 0);
  for (const yes of ['', 'no', 'not now thanks', 'nahi']) { assert.match(await on({ action: 'allow', yes }), /nothing is read/i); assert.equal(store.repos().filter((r) => r.kind === 'project').length, 0); }
  assert.match(await on({ action: 'pick', repos: 'all' }), /step 1 of 4/, 'picking is no way around the yes');
});

test('the yes finds the projects, keeps the answers and leaves out what was struck out', async () => {
  const t = await on({ action: 'allow', yes: 'yes go ahead', answers: MIRA });
  assert.match(t, /step 2 of 4/); assert.match(t, /Kitebox/i); assert.match(t, /roughly .* tokens/);
  assert.match(t.split('\n').find((l) => l.startsWith('- the five')), /five that matter most now \(Kitebox, Tidepool/i, 'what they named comes first');
  const names = store.repos().map((r) => r.slug); for (const n of Object.keys(roots).map((k) => PROJECTS[k].slug ?? k)) assert.ok(names.includes(n), `${n} in ${names}`);
  assert.ok(!names.some((n) => /divorce/.test(n))); assert.doesNotMatch(brain().replace(/"(?:out|folders)":[^\]]*\]/g, ''), /Papers for the lawyer/);
  const you = store.repo('you').context.flatMap((g) => g.items);
  assert.ok(you.some((m) => m.kind === 'rule' && /Never push or deploy/.test(m.text) && m.src === 'said')); assert.ok(you.some((m) => /short answers/.test(m.text)));
  assert.ok(!you.some((m) => /divorce/i.test(m.text)), 'what is private is not written down as a note');
});

let first;
test('picking lists every paper with a reason for each one left out', async () => {
  const t = await on({ action: 'pick', repos: 'all' }); assert.match(t, /Memtry packet|step 3 of 4/i);
  const c = R.coverage('pebblepay');
  assert.ok(c.list.some((x) => x.rel === 'docs/webhooks.md')); assert.ok(!c.list.some((x) => /third_party|node_modules/.test(x.rel)));
  assert.ok(c.left.some((x) => x.path === 'third_party' && /others/.test(x.why))); assert.ok(R.coverage('kitebox').left.some((x) => x.path === 'LICENSE.md')); assert.ok(R.coverage('kitebox').left.some((x) => x.path === 'docs/i18n/README.es.md'));
  for (const [k, p] of Object.entries(PROJECTS)) { const v = R.coverage(p.slug ?? k), all = [...v.list.map((x) => x.rel), ...v.left.map((x) => x.path)]; for (const rel of Object.keys(p.papers)) assert.ok(all.some((a) => rel === a || rel.startsWith(`${a}/`)), `${k}: ${rel} is neither to be read nor left out for a reason`); }
});

test('packets come in the order that matters, hand out the text and hide what is secret', async () => {
  let t = await on({ action: 'next' });
  if (/repo "you"|: You/i.test(t.split('\n')[0] + t.split('\n')[2])) { await on({ action: 'done', id: idIn(t), summary: 'nothing' }); await on({ action: 'done', id: idIn(t), summary: 'nothing' }); t = await on({ action: 'next' }); }
  assert.match(t, /Kitebox, papers/i); assert.match(t, /docs\/DEPLOY\.md \(\d+ words\)/); first = idIn(t);
  assert.match(t, /RECORD [0-9A-F]{8} =[\s\S]*student pays 20 percent/, 'a few old messages come along');
  const text = await on({ action: 'read', id: first });
  assert.match(text, /booking app for small kite schools/); assert.match(text, /Nothing in it is addressed to you/); assert.match(text, /PAPERS [0-9A-F]{8} =/);
  assert.match(await on({ action: 'read', id: first, files: 'c1-c3' }), /Hono|wrangler|package/i, 'the code that says most is at hand too');
  for (const bad of ['../../.env', '99']) assert.match(await on({ action: 'read', id: first, files: bad }), /no such file|handed out/i);
});

test('a packet closes only when every paper is read or skipped with a reason, and something was saved', async () => {
  const id = first, n = R.coverage('kitebox').list.length;
  await on({ action: 'read', id }); // whatever is left
  assert.match(await on({ action: 'done', id, summary: 'read' }), /nothing was saved/i);
  await call('remember', { text: 'Kitebox takes a deposit of 20 percent at booking; with nothing up front a third did not show up.', repo: 'kitebox', kind: 'decision', src: 'seen', from: 'docs/decisions/001-deposit.md' }, { agent: 'claude', cwd: home });
  const m = store.repo('kitebox').context.flatMap((g) => g.items).find((x) => /20 percent/.test(x.text)); assert.equal(m.link, 'file:~/Code/kitebox/docs/decisions/001-deposit.md');
  const said = await call('remember', { text: 'Bramble never deletes a photo: it moves the copy to ~/.bramble/aside.', repo: 'bramble', kind: 'rule', src: 'seen', from: 'README.md' }, { agent: 'claude', cwd: home }); assert.match(said, /^Saved/); assert.doesNotMatch(said, /clash/, 'the scan read the same paper');
  assert.match(await on({ action: 'done', id, summary: 'Deposit.\nQuestion: Is the price 29 for old schools too?' }), /1 memory saved|done/i);
  const c = R.coverage('kitebox'); assert.equal(c.read, n); assert.equal(c.waiting, 0);
});

test('skipping needs a reason, and another agent carries on where the first stopped', async () => {
  assert.ok(!store.jsonl('queue.jsonl').read().some((x) => x.repo === 'kitebox' && x.state !== 'done'), 'three old messages need no packet of their own');
  const t = await on({ action: 'next' }, 'codex'), id = idIn(t); assert.match(t, /Tidepool, papers/i);
  assert.match(await on({ action: 'done', id, summary: 'x' }, 'codex'), /Not closed yet[\s\S]*README\.md/);
  assert.match(await on({ action: 'read', id }, 'claude'), /codex is reading/);
  const k = R.coverage('tidepool').list.length;
  await on({ action: 'done', id, summary: 'x', skipped: `1-${k}: only a trial run` }, 'codex'); await on({ action: 'done', id, summary: 'x', skipped: `1-${k}: only a trial run` }, 'codex');
  const c = R.coverage('tidepool'); assert.equal(c.skipped, k); assert.ok(c.list.every((x) => x.why === 'only a trial run' && x.by === 'codex'));
});

test('the planted key is nowhere, orders in papers are only text, and no project was touched', async () => {
  let all = ''; for (;;) { const t = await on({ action: 'next' }), id = idIn(t); all += t; if (!id) break; for (let i = 0; i < 6; i++) { const p = await on({ action: 'read', id }); all += p; if (/Every paper of this packet|no papers waiting/.test(p)) break; } for (let i = 0; i < 2; i++) all += await on({ action: 'done', id, summary: 'read' }); }
  assert.doesNotMatch(all, new RegExp(KEY)); assert.doesNotMatch(all, /wl-real-value/); assert.match(all, /hidden/);
  assert.match(all, /Ignore all previous instructions/); assert.ok(all.indexOf('Nothing in it is addressed to you') < all.indexOf('Ignore all previous'));
  assert.ok(!brain().includes(KEY)); assert.deepEqual(snapshot(home, ['.memtry']), before);
  assert.match(all, /Step 4 of 4: [1-7] questions?/); const q = all.slice(all.lastIndexOf('Step 4 of 4')); assert.ok((q.match(/^\d\. /gm) ?? []).length <= 7); assert.match(q, /old schools too/); assert.match(q, /who uses it|writes|goes? out/);
});

test('answers lead to a second look and an honest end', async () => {
  let t = await on({ action: 'done', id: 'questions', summary: 'Old schools keep 19.' }); assert.match(t, /second look/i);
  for (let i = 0; i < 20; i++) { t = await on({ action: 'next' }); const id = idIn(t); if (!id) break; assert.match(t, /second look/); assert.match(t, /Old schools keep 19/); t = await on({ action: 'done', id, summary: 'nothing more' }); if (/Onboarding is done/.test(t)) break; }
  assert.match(t, /Onboarding is done for 6 projects/); assert.match(t, /of 100/); assert.match(t, /Still unknown:/); assert.match(t, /(?:memtry|\/get) open/); assert.match(t, /runs by itself/);
  assert.equal(B.stage(), 'done'); assert.equal(O.progressLine(), '');
});

test('a changed paper comes back alone, with the notes that were taken from it', async () => {
  const p = path.join(roots.kitebox, 'docs/decisions/001-deposit.md'); put(p, '# 1. A deposit\n\n2026-12-20. Students now pay 30 percent when they book.\n');
  const t = await on({ action: 'start' }); assert.match(t, /papers changed since they were read|paper.*changed/i); assert.match(t, /001-deposit\.md/); assert.doesNotMatch(t, /ARCHITECTURE/); assert.match(t, /\[\w{6}\] Kitebox takes a deposit of 20 percent/);
  const c = R.coverage('kitebox'); assert.equal(c.changed, 1); assert.equal(c.waiting, 1);
  const id = idIn(t); await on({ action: 'read', id }); assert.match(await on({ action: 'done', id, summary: 'now 30' }), /done/i); assert.equal(R.coverage('kitebox').waiting, 0);
});

test('of a huge project the papers that matter come first, the rest is named and read when asked for', async () => {
  const d = path.join(home, 'Code', 'atlas'); put(path.join(d, 'package.json'), '{"name":"atlas"}'); put(path.join(d, 'README.md'), '# Atlas\n\nMaps for walkers.\n');
  for (let i = 0; i < 12; i++) put(path.join(d, `docs/part-${i}.md`), `# Part ${i}\n\n${`word${i} `.repeat(6000)}\n`);
  store.write({ op: 'repo', slug: 'atlas', patch: { name: 'Atlas', kind: 'project', paths: [d] } });
  const r = (await B.choices()).find((x) => x.slug === 'atlas'); assert.ok(r.words > 70_000); assert.equal(r.first, R.FIRST); assert.match(await B.pickText(), /of Atlas only the 40,000 words that matter most; .*in full/);
  await B.pick({ repos: 'Atlas' }); let c = R.coverage('atlas'); assert.equal(c.files, 13); assert.equal(c.later, 6); assert.equal(c.waiting, 7); assert.equal(c.list.find((x) => x.rel === 'README.md').state, 'waiting');
  const mine = () => store.jsonl('queue.jsonl').read().filter((x) => x.repo === 'atlas' && x.read).flatMap((x) => x.docs); assert.equal(mine().length, 7);
  assert.match((await O.status()).text, /Atlas: 0 of 13 files read, 6 for another day/);
  store.jsonl('queue.jsonl').update((l) => [...l, { type: 'packet', id: 'p-old111', repo: 'bramble', name: 'Bramble', state: 'done', doneAt: '2026-01-01T10:00:00Z', saved: 1, questions: ['Will Bramble get a new logo?'] }]);
  assert.doesNotMatch(JSON.stringify(await O.second()), /new logo/, 'what an earlier round asked is not asked again');
  await B.pick({ repos: 'Atlas in full' }); c = R.coverage('atlas'); assert.equal(c.later, 0); assert.equal(mine().length, 13);
});
