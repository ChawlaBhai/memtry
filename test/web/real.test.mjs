// The same server on the real engine, in a folder of its own.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fake } from './fake.mjs';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-web-')); process.env.MEMTRY_HOME = path.join(tmp, 'brain'); process.env.HOME = process.env.USERPROFILE = tmp;
const { serve } = await import('../../src/server.mjs'), { seed } = await import('./seed.mjs'), store = await import('../../src/store.mjs'), { recall } = await import('../../src/recall.mjs'), { remember } = await import('../../src/remember.mjs');
await seed(fake()); const s = await serve({ port: 0 }), O = new URL(s.url).origin;
test.after(async () => { await s.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const key = (await (await fetch(O + '/api/enter', { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ ticket: new URL(s.url).hash.slice(3) }) })).json()).key;
const get = async (p) => { const r = await fetch(`${O}/api/${p}`, { headers: { 'x-memtry': key } }), j = await r.json(); assert.equal(r.status, 200, `${p}: ${j.error}`); return j; };
const post = async (p, b) => { const r = await fetch(`${O}/api/${p}`, { method: 'POST', headers: { 'x-memtry': key, origin: O, 'content-type': 'application/json' }, body: JSON.stringify(b) }), j = await r.json(); assert.equal(r.status, 200, `${p}: ${j.error}`); return j; };

test('map, stats, agents', async () => {
  const m = await get('map'); assert.equal(m.repos.length, 14); assert.ok(m.totals.memories > 490); assert.ok(m.links.length > 2); assert.equal(m.totals.inbox, 6); assert.ok(m.totals.disputes >= 1);
  assert.equal((await get('stats')).memories, m.totals.memories); assert.ok(Array.isArray((await get('agents')).agents));
});
test('search shows what recall gives, and leaves no trace', async () => {
  const q = 'what time do the drops open in the evening on friday', r = await get('search?ask=1&q=' + encodeURIComponent(q));
  assert.equal(r.text, recall({ prompt: q, event: 'recall', quiet: true }).text); assert.ok(r.items.some((i) => /Drops open/.test(i.memory?.text))); assert.ok(r.items[0].why); assert.equal(store.traces('recalls').length, 0);
});
test('save, edit, forget, undo', async () => {
  const a = await post('remember', { text: 'The old kiln has a cracked shelf on the left.', repo: 'mitti' }); assert.equal(a.status, 'saved');
  await post('memory/' + a.memory.id, { action: 'edit', text: 'The old kiln has a new shelf on the left.' });
  const f = await post('memory/' + a.memory.id, { action: 'forget' }); assert.ok(!store.memory(a.memory.id)); await post('undo/' + f.commit, {}); assert.match(store.memory(a.memory.id).text, /new shelf/);
  const d = await get('diff/' + f.commit); assert.ok(d.files[0].lines.some((l) => l[0] === '-' && /new shelf/.test(l[1]))); assert.ok((await get('log')).commits.length > 3);
});
test('settle, both true, inbox', async () => {
  let q = await get('settle'); const n = q.disputes.length; await post('memory/' + q.disputes[0].b.id, { action: 'settle' }); q = await get('settle'); assert.equal(q.disputes.length, n - 1);
  if (q.disputes[0]) { await post('memory/' + q.disputes[0].b.id, { action: 'confirm' }); assert.equal((await get('settle')).disputes.length, n - 2); }
  await post('memory/' + q.inbox[0].id, { action: 'confirm' }); await post('memory/' + q.inbox[1].id, { action: 'forget' }); assert.equal((await get('settle')).inbox.length, 4);
});
test('the baton, dropped things and old words', async () => {
  const { heard, said } = await import('../../src/now.mjs'), { spawnSync } = await import('node:child_process'), work = path.join(tmp, 'Work', 'lamp'); fs.mkdirSync(work, { recursive: true });
  const git = (...a) => assert.equal(spawnSync('git', ['-C', work, '-c', 'user.name=a', '-c', 'user.email=a@example.com', ...a]).status, 0, a.join(' ')); git('init', '-q'); fs.writeFileSync(path.join(work, 'a.txt'), '1'); git('add', '.'); git('commit', '-qm', 'one');
  store.write({ op: 'repo', slug: 'lamp', patch: { name: 'Lamp', kind: 'project', about: 'A lamp.', paths: [work] } }, { by: 'scan', why: 'first look' });
  heard({ session: 'n1', agent: 'codex', cwd: work, prompt: 'Make the shade a little warmer please' }); fs.writeFileSync(path.join(work, 'b.txt'), '2'); said({ repo: 'lamp', text: 'The shade is warm, the base is left.', by: 'codex' });
  const open = remember({ text: 'Sand the base', kind: 'task', repo: 'lamp', by: 'codex' }).memory, d = (await get('desk')).desk.find((x) => x.repo === 'lamp');
  assert.deepEqual([d.agent, d.asked[0], d.state.by, d.files.uncommitted, d.open.map((o) => o.text)], ['codex', 'Make the shade a little warmer please', 'codex', ['b.txt'], ['Sand the base']]); assert.match(d.copyText, /warmer/);
  const done = await post('memory/' + open.id, { action: 'done' }); assert.equal((await get('now/lamp')).now.open.length, 0); await post('undo/' + done.commit, {}); assert.equal((await get('now/lamp')).now.open.length, 1); assert.equal((await get('desk')).desk.length, 5);
  remember({ text: 'Paper shades: they burned twice.', kind: 'dropped', repo: 'lamp', by: 'codex' }); const g = (await get('repo/lamp')).context.find((x) => x.heading === 'Dropped'); assert.equal(g.items[0].kind, 'dropped');
});
test('receipts and wrong, repeated and yes', async () => {
  const a = remember({ text: 'The lamp runs on five volts.', repo: 'lamp', by: 'codex' }).memory, b = remember({ text: 'The lamp switch sits under the foot.', repo: 'lamp', by: 'codex' }).memory;
  store.trace('recalls', { at: store.nowIso(), agent: 'claude', session: 'z9', event: 'prompt', repo: 'lamp', ids: [a.id, b.id], tokens: 40, ms: 3 });
  const s1 = (await get('receipts?repo=lamp')).sessions.find((x) => x.session === 'z9'); assert.deepEqual(new Set(s1.given.map((x) => x.id)), new Set([a.id, b.id]));
  await post('wrong/' + a.id, { text: 'The lamp runs on twelve volts.' }); const gone = await post('wrong/' + b.id, {}); const m = (await get('repo/lamp')).context.flatMap((x) => x.items); assert.match(m.find((x) => /twelve/.test(x.text)).was.text, /five/); assert.ok(!m.some((x) => x.id === b.id));
  await post('undo/' + gone.commit, {}); assert.ok(store.memory(b.id));
  const row = (id, text) => ({ id, text, count: 4, chats: 3, repo: 'you', times: [{ at: store.nowIso(), agent: 'codex', quote: text }] }); store.writeAtomic(path.join(store.home(), 'state/repeated.json'), JSON.stringify([row('r1', 'Never touch the lamp wiring without asking'), row('r2', 'Always send a photo of the finished lamp')]));
  assert.equal((await get('settle')).repeated.length, 2); const no = await post('repeated/r2', { yes: false }); assert.equal((await get('settle')).repeated.length, 1); await post('undo/' + no.commit, {}); assert.equal((await get('settle')).repeated.length, 2);
  const oops = await post('repeated/r1', { yes: true }); await post('undo/' + oops.commit, {}); assert.equal((await get('settle')).repeated.length, 2); await post('repeated/r2', { yes: false }); const yes = await post('repeated/r1', { yes: true }); assert.ok(yes.commit); assert.equal((await get('settle')).repeated.length, 0); assert.match(JSON.stringify(await get('repo/you')), /lamp wiring/);
});
test('a secret never reaches the page', async () => {
  const k = 'sk_' + 'live_' + 'a8Kd02mXq77LpZr5Tn1Wc3Ye'; const r = await post('remember', { text: `Stripe key is ${k}`, repo: 'mitti' }); assert.equal(r.status, 'secret'); assert.ok(!JSON.stringify(await get('repo/mitti')).includes(k));
});
test('what an agent does in another program shows up live', async () => {
  const c = new AbortController(), r = await fetch(O + '/api/events', { headers: { 'x-memtry': key }, signal: c.signal }); let t = '';
  setTimeout(() => { recall({ prompt: 'when do the drops open on friday evening', agent: 'codex', session: 'x1' }); remember({ text: 'Bus 11 stops at the river gate.', repo: 'night-bus', by: 'cursor' }); }, 400);
  for await (const x of r.body) { t += Buffer.from(x); if (/"recall"/.test(t) && /"write"/.test(t)) break; }
  c.abort(); assert.match(t, /"type":"recall","at":"[^"]+","agent":"codex","repo":"mitti"/); assert.match(t, /"agent":"cursor","repo":"night-bus"/);
});
test('connect and disconnect an agent, in a home of its own', async () => {
  fs.mkdirSync(path.join(tmp, 'brain/app/bin'), { recursive: true }); fs.writeFileSync(path.join(tmp, 'brain/app/bin/memtry.mjs'), ''); fs.mkdirSync(path.join(tmp, '.cursor')); const f = path.join(tmp, '.cursor/mcp.json'); fs.writeFileSync(f, '{"mcpServers":{}}\n');
  assert.equal(os.homedir(), tmp); const { plan } = await get('plan/cursor'); assert.match(plan, /mcp\.json/);
  const on = (l) => l.agents.find((a) => a.id === 'cursor').connected; assert.equal(on(await post('agent/cursor', { action: 'connect' })), true); assert.match(fs.readFileSync(f, 'utf8'), /memtry/);
  assert.equal(on(await post('agent/cursor', { action: 'disconnect' })), false); assert.equal(fs.readFileSync(f, 'utf8'), '{"mcpServers":{}}\n');
});
test('a line from a file says so, and two that may not both be true', async () => {
  store.write({ op: 'repo', slug: 'porch', patch: { name: 'Porch', kind: 'project', about: 'A small porch.', aboutFrom: 'README.md' } }, { by: 'scan', why: 'first look' });
  assert.equal((await get('map')).repos.find((r) => r.slug === 'porch').aboutFrom, 'README.md'); assert.equal((await get('repo/porch')).aboutFrom, 'README.md');
  await post('repo/porch', { name: 'Porch', about: 'A small porch.' }); assert.equal((await get('repo/porch')).aboutFrom, 'README.md', 'saving the same words changes nothing');
  await post('repo/porch', { about: 'My porch.' }); assert.equal((await get('repo/porch')).aboutFrom, undefined);
  const a = await post('remember', { text: 'Asha approves deploys', repo: 'porch' }), b = await post('remember', { text: 'Ravi approves deploys', repo: 'porch' }); assert.ok(b.close.some((m) => m.alike && m.id === a.memory.id));
  const s = await post('memory/' + b.memory.id, { action: 'settle', over: a.memory.id }); assert.ok(!store.memory(a.memory.id) && store.memory(b.memory.id)); await post('undo/' + s.commit, {}); assert.ok(store.memory(a.memory.id));
});
