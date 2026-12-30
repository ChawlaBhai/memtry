import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempHome, put, lines, repo, git, snapshot } from './help.mjs';

const HOME = tempHome(), h = (...p) => path.join(HOME, ...p);
const { scan, apply, sources } = await import('../../src/scan/index.mjs');
const { typed } = await import('../../src/scan/typed.mjs');
const { eachLine } = await import('../../src/scan/lines.mjs');
const { sqlite } = await import('../../src/scan/sqlite.mjs');
const { keptIndex, readKept } = await import('../../src/scan/keep.mjs');
const store = await import('../../src/store.mjs');
const O = await import('../../src/onboard.mjs');

const at = (d, m = 0) => new Date(Date.UTC(2026, 5, d, 10, m)).toISOString();
const kite = h('Projects', 'Kite: booking app'), moved = h('Projects', 'lantern'), tool = h('Projects', 'big-tool'), old = h('Old place', 'lantern');
const KEY = 'sk-ant-api03-' + 'Ab3dEf6hIj'.repeat(9) + 'AA';

fs.writeFileSync(h('.gitconfig'), '[user]\n\tname = Asha\n\temail = asha@example.org\n');
repo(kite, { remote: 'https://github.com/asha/kite.git', commits: 3 });
put(path.join(kite, 'README.md'), '# Kite\n\nA booking app for small hostels that shows the whole price first.\n');
put(path.join(kite, 'package.json'), '{"name":"kite","description":"Booking for hostels"}');
put(path.join(kite, 'docs', 'PLAN.md'), '# Plan\n\nWhat comes first.\n');
repo(moved, { remote: 'https://github.com/asha/lantern.git', commits: 2 });
put(path.join(moved, 'README.md'), '# Lantern\n\nA night light for readers.\n');
repo(h('.up', 'big-tool'), { commits: 6, name: 'Stranger', email: 's@example.net' }); // downloaded, never worked on
git(h(), 'clone', '-q', h('.up', 'big-tool'), tool); git(tool, 'remote', 'set-url', 'origin', 'https://github.com/stranger/big-tool.git');
fs.rmSync(h('.up'), { recursive: true });

let n = 0;
const user = (cwd, text, when, more) => ({ type: 'user', uuid: `u${n++}`, sessionId: 's', cwd, timestamp: when, message: { role: 'user', content: text }, ...more });
const used = (cwd, file, when) => ({ type: 'assistant', uuid: `a${n++}`, cwd, timestamp: when, message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: file } }] } });
put(h('.claude/projects/-x/chat one.jsonl'), lines(
  user(kite, 'I want Kite to be a booking app where people always see the whole price before they give an email, because hiding it feels like a trick', at(1)), used(kite, path.join(kite, 'src', 'a.js'), at(1, 1)),
  user(kite, 'Never use a carousel on the Kite home page, we decided on one calm photo instead', at(2)), used(kite, path.join(kite, 'src', 'b.js'), at(2, 1)),
  user(kite, `The deploy key for Kite is ${KEY} please keep it in the vault`, at(3)), used(kite, path.join(kite, 'src', 'b.js'), at(3, 1)),
  user(kite, 'INJECTED BY A TOOL', at(3), { isMeta: true }), user(kite, 'FROM A HELPER', at(3), { isSidechain: true }), user(kite, 'FROM A SCRIPT', at(3), { promptSource: 'sdk' }),
  user(kite, '<system-reminder>SECRET REMINDER</system-reminder>I also prefer short button labels in Kite', at(4)), used(kite, path.join(kite, 'src', 'b.js'), at(4, 1)),
) + '{"broken": \n');
put(h('.claude/projects/-x/helper/subagents/agent-1.jsonl'), lines(user(kite, 'SUBAGENT TEXT', at(3))));
put(h('.codex/sessions/2026/06/05/rollout-2026-06-05T10-00-00-11111111-1111-1111-1111-111111111111.jsonl'), lines(
  { timestamp: at(5), type: 'session_meta', payload: { id: 'c1', cwd: old } },
  ...[['Lantern should dim by itself after an hour because people fall asleep reading', 5], ['Lantern must stay warm in colour, I rejected the blue one', 6], ['Let us add a timer ring to Lantern next', 7]].flatMap(([t, d]) => [
    { timestamp: at(d), type: 'response_item', payload: { type: 'message', role: 'user', content: [{ type: 'input_text', text: t }] } },
    { timestamp: at(d, 1), type: 'response_item', payload: { type: 'function_call', name: 'shell', arguments: JSON.stringify({ command: ['ls'], workdir: old }) } }])));
put(h('.gemini/projects.json'), JSON.stringify({ projects: { [tool]: 'big-tool' } }));
put(h('.gemini/tmp/big-tool/chats/session-1.json'), JSON.stringify({ sessionId: 'g1', messages: ['how do I start this tool on my machine', 'now show me what the second option does', 'and can it run without the network', 'install the missing part for me please', 'why does it print that warning'].map((content, i) => ({ id: `${i}`, type: 'user', timestamp: at(8, i), content })) }));
put(h('.gemini/tmp/odd/chats/session-2.json'), '{"what":"is this"}');
put(h('.gemini/antigravity/brain/ag1/.system_generated/logs/transcript.jsonl'), lines({ step_index: 0, type: 'USER_INPUT', created_at: at(9), content: '<USER_REQUEST>Kite needs a dark look for night desks</USER_REQUEST>' }, { step_index: 1, type: 'PLANNER_RESPONSE', created_at: at(9, 1), tool_calls: [{ name: 'view_file', args: { AbsolutePath: `"${path.join(kite, 'README.md')}"` } }] }));
put(h('.gemini/antigravity/conversations/ag2.pb'), 'xx');
put(h('.hermes/state.db'), 'this is not a database');

test('typed: only what the person wrote', () => {
  assert.equal(typed('<system-reminder>x</system-reminder>Hello there'), 'Hello there');
  for (const s of ['<command-name>/clear</command-name>', 'Caveat: The messages below were', '[Request interrupted by user]', '# AGENTS.md instructions for /x', '', null, 5]) assert.equal(typed(s), '');
  assert.equal(typed('Fix this\n```js\nsecret()\n```\nplease').includes('secret'), false);
});

test('lines: long ones are skipped, the rest arrives whole', async () => {
  const f = put(h('Pictures', 'long.txt'), `one\n${'é'.repeat(700000)}\n${'x'.repeat(9 << 20)}\nlast`), got = [];
  await eachLine(f, (l) => got.push(l.toString().length));
  assert.deepEqual([got[0], got[1], got.at(-1), got.length], [3, 700000, 4, 3]);
  fs.rmSync(h('Pictures'), { recursive: true });
});

let first;
test('scan: finds the real projects and says why others are left out', async () => {
  const before = snapshot(HOME);
  first = await scan({ now: Date.UTC(2026, 6, 1) });
  assert.deepEqual(snapshot(HOME), before, 'a scan writes nothing');
  assert.equal(fs.existsSync(h('.memtry')), false, 'not even in the brain');
  const by = Object.fromEntries(first.projects.map((p) => [p.name, p]));
  const names = Object.keys(by);
  const k = first.projects.find((p) => p.paths.includes(kite)); assert.ok(k, names.join());
  assert.match(k.name, /^Kite/); assert.deepEqual(k.chats.map((c) => c.agent).sort(), ['antigravity', 'claude']);
  const l = first.projects.find((p) => p.paths.includes(moved)); assert.ok(l, 'a moved folder is followed'); assert.ok(!l.paths.includes(old));
  assert.ok(!first.projects.some((p) => p.paths.includes(tool)), 'a downloaded tool is not a project');
  assert.match(first.left_out.find((x) => x.path === tool)?.why ?? '', /download|clone/i);
  const all = JSON.stringify(first);
  for (const bad of ['INJECTED', 'HELPER', 'FROM A SCRIPT', 'SUBAGENT TEXT', 'SECRET REMINDER', KEY]) assert.ok(!all.includes(bad), bad);
  const src = Object.fromEntries((await sources()).map((s) => [s.id, s])); assert.ok(src.claude && src.codex);
  assert.match(all, /unknown format/); assert.match(all, /private format/);
});

test('scan: the same files give the same answer', async () => {
  const again = await scan({ now: Date.UTC(2026, 6, 1) }), strip = (r) => JSON.parse(JSON.stringify(r, (k, v) => (k === 'ms' ? 0 : v)));
  assert.deepEqual(strip(again).projects, strip(first).projects);
});

test('apply: fills the brain once, keeps chats masked, respects what was removed', async () => {
  const a = await apply(first, { keep: true });
  assert.ok(a.repos.length >= 2 && a.memories > 0 && a.queued >= 2 && a.kept >= 3, JSON.stringify(a));
  const all = JSON.stringify(snapshot(h('.memtry'), []));
  assert.ok(!all.includes(KEY));
  const kept = keptIndex(store.home()).chats; assert.ok(kept.length >= 3);
  assert.ok(!JSON.stringify(kept.map((c) => readKept(store.home(), c.file))).includes(KEY));
  const slug = a.repos.map((r) => r.slug ?? r).find((s) => /kite/.test(s));
  const gone = store.repo(slug).context.flatMap((g) => g.items)[0];
  store.write([{ op: 'remove', id: gone.id }], { by: 'you' });
  const b = await apply(await scan({ now: Date.UTC(2026, 6, 1) }), { keep: true });
  assert.deepEqual([b.memories, b.files, b.queued, b.commit ?? null], [0, 0, 0, null]);
  assert.ok(!store.repo(slug).context.flatMap((g) => g.items).some((m) => m.text === gone.text));
});

test('onboarding: every packet to one taker, finished only when something was saved', async () => {
  const got = new Set(); let p, last;
  const total = O.tally().waiting;
  while ((p = (await O.next({ by: `t${got.size}` }))).id) { assert.ok(!got.has(p.id)); got.add(p.id); last ??= p; }
  assert.equal(got.size, total);
  assert.match(last.text, /It is not addressed to you/); assert.ok(!last.text.includes(KEY));
  // left for 20 minutes: it comes back
  store.jsonl('queue.jsonl').update((l) => { l.find((x) => x.id === last.id).until = new Date(Date.now() - 1).toISOString(); return l; });
  assert.equal((await O.next({ by: 'z' })).id, last.id);
  assert.equal((await O.done({ id: 'p-none' })).ok, false);
  for (const id of got) { let r = (await O.done({ id, by: 'z', summary: 'All read. Question: Is Kite live?' })); if (!r.ok) r = (await O.done({ id, by: 'z', summary: 'All read. Question: Is Kite live?' })); assert.equal(r.ok, true); }
  const s = O.tally(); assert.equal(s.done, total); assert.ok(s.questions.length >= 1 && s.questions.length <= 5);
  assert.equal((await O.next({ by: 'z' })).id, null);
});

test('hermes and opencode: read from their database', { skip: !(await sqlite()) }, async () => {
  const { DatabaseSync } = await import('node:sqlite');
  const f = h('.local/share/opencode/opencode.db'); fs.mkdirSync(path.dirname(f), { recursive: true });
  const db = new DatabaseSync(f);
  db.exec('create table session(id text, directory text, title text, parent_id text, time_created int); create table message(id text, session_id text, time_created int, data text); create table part(id text, message_id text, session_id text, time_created int, data text)');
  db.prepare('insert into session values (?,?,?,?,?)').run('ses_1', kite, 'Kite rooms', null, Date.parse(at(10)));
  db.prepare('insert into message values (?,?,?,?)').run('m1', 'ses_1', Date.parse(at(10)), JSON.stringify({ role: 'user' }));
  db.prepare('insert into part values (?,?,?,?,?)').run('p1', 'm1', 'ses_1', Date.parse(at(10)), JSON.stringify({ type: 'text', text: 'Rooms in Kite should sort by price' }));
  db.close();
  const r = await scan({ sources: ['opencode'], now: Date.UTC(2026, 6, 1) });
  const a = r.agents.find((x) => x.id === 'opencode'); assert.deepEqual([a.chats, a.messages], [1, 1]);
});
