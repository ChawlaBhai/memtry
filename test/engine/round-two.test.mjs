// The second round as an agent and a person meet it: real processes, real git, a brain of its own each time.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { base, bin, findIn, fresh, src } from './util.mjs';

const store = await import(src('store.mjs')), R = await import(src('remember.mjs')), N = await import(src('now.mjs')), { undo, log } = await import(src('history.mjs'));
const { receipts, markWrong } = await import(src('receipts.mjs')), { count, keepCount, repeated, answerRepeated } = await import(src('repeated.mjs')), { follow } = await import(src('follow.mjs'));
const hook = (event, agent, p, env = {}) => { const r = spawnSync(process.execPath, [bin, 'hook', event, `--${agent}`], { input: JSON.stringify(p), encoding: 'utf8', env: { ...process.env, ...env } }); assert.equal(r.status, 0); assert.equal(r.stderr, ''); const j = r.stdout ? JSON.parse(r.stdout) : {}; return j.hookSpecificOutput?.additionalContext ?? j.additional_context ?? j.context ?? ''; };
const git = (d, ...a) => execFileSync('git', ['-C', d, '-c', 'user.name=t', '-c', 'user.email=t@example.com', ...a], { encoding: 'utf8' });
let k = 0;
function project({ known = true } = {}) {
  fresh(); const dir = path.join(base, `p${++k}`, 'raftar'); fs.mkdirSync(dir, { recursive: true }); git(dir, 'init', '-q'); fs.writeFileSync(path.join(dir, 'a.txt'), 'a'); git(dir, 'add', '.'); git(dir, 'commit', '-qm', 'a');
  store.open(); if (known) store.createRepo({ name: 'Raftar', about: 'A biker app', paths: [dir] });
  return dir;
}
const inbox = () => R.settleList().inbox;

test('a killed session leaves its baton to another agent', async () => {
  const dir = project();
  R.remember({ text: 'Next: finish the garage screen', repo: 'raftar', kind: 'task', by: 'claude' });
  hook('prompt', 'claude', { session_id: 'c1', cwd: dir, prompt: 'make the convoy map redraw when a rider drops out' });
  fs.writeFileSync(path.join(dir, 'map.js'), '1'); fs.writeFileSync(path.join(dir, 'b.txt'), 'b'); git(dir, 'add', 'b.txt'); git(dir, 'commit', '-qm', 'b');
  // the next prompt is cut off in the middle, and nothing ever says goodbye
  const c = spawn(process.execPath, [bin, 'hook', 'prompt', '--claude'], { env: process.env, stdio: ['pipe', 'ignore', 'ignore'] }); c.stdin.write('{"session_id":"c1","cwd'); await new Promise((r) => setTimeout(r, 60)); c.kill('SIGKILL');
  const start = hook('session-start', 'codex', { session_id: 'x1', cwd: dir, source: 'startup' });
  assert.match(start, /Last asked in Claude Code .*convoy map redraw/); assert.match(start, /garage screen/); assert.match(start, /Not committed yet: "map\.js"/); assert.match(start, /Committed since that session began: "b\.txt"/);
  assert.equal(start.match(/garage screen/g).length, 1, 'said once'); assert.doesNotMatch(start, /\bdone\b/i);
  for (const ask of ['where was I?', 'aage badhao', 'continue where Claude left off']) assert.match(hook('prompt', 'codex', { session_id: `x${ask}`, cwd: dir, prompt: ask }), /convoy map redraw/, ask);
  hook('prompt', 'codex', { session_id: 'x9', cwd: dir, prompt: 'rename the relay file' }); assert.equal(hook('prompt', 'codex', { session_id: 'x9', cwd: dir, prompt: 'ok continue' }), '', 'in the middle, "continue" means the answer');
  assert.match(fs.readFileSync(path.join(process.env.MEMTRY_HOME, 'repos/raftar/now.md'), 'utf8'), /convoy map redraw/); assert.ok(!log({ limit: 50 }).some((x) => JSON.stringify(x).includes('convoy map')), 'not in the history');
});

test('two agents at once in one project: both are there, newest first', async () => {
  const dir = project(), many = [];
  for (let i = 0; i < 4; i++) for (const [a, s] of [['claude', 'c'], ['codex', 'x']]) many.push(new Promise((ok) => { const c = spawn(process.execPath, [bin, 'hook', 'prompt', `--${a}`], { env: process.env, stdio: ['pipe', 'ignore', 'ignore'] }); c.on('exit', ok); c.stdin.end(JSON.stringify({ session_id: s, cwd: dir, prompt: `${a} work item number ${i} on the relay` })); }));
  await Promise.all(many);
  hook('prompt', 'codex', { session_id: 'x', cwd: dir, prompt: 'last thing from codex, tune the relay' });
  const d = N.now('raftar'); assert.equal(d.agent, 'codex'); assert.equal(d.asked[0], 'last thing from codex, tune the relay'); assert.equal(d.others[0].agent, 'claude'); assert.ok(d.others[0].asked.length);
  const t = hook('session-start', 'gemini', { session_id: 'g', cwd: dir }); assert.ok(t.indexOf('Last asked in Codex') < t.indexOf('Last asked in Claude Code') && t.includes('Last asked in Codex'));
  assert.doesNotMatch(hook('session-start', 'codex', { session_id: 'x', cwd: dir, source: 'startup' }), /last thing from codex/, 'its own words are no news'); assert.match(hook('session-start', 'codex', { session_id: 'x', cwd: dir, source: 'compact' }), /last thing from codex/, 'after compacting they are');
});

test('the baton: what an agent said comes first, secrets stay out, ten sessions are kept, two weeks shown', async () => {
  const dir = project({ known: false }), key = 'sk-ant-api03-' + 'Zk3vQ9xLw2Rt8YbN5cMd7FhJ1pGs6TuA'.repeat(2);
  hook('prompt', 'claude', { session_id: 'c1', cwd: dir, prompt: `use the key ${key} for the relay` });
  assert.match(hook('session-start', 'codex', { session_id: 'x', cwd: dir }), /Last asked in Claude Code/, 'also in a folder the brain has not met'); assert.deepEqual(await findIn(process.env.MEMTRY_HOME, key), []);
  store.createRepo({ name: 'Raftar', paths: [dir] });
  const s = R.remember({ text: 'The relay works, tests are left', kind: 'state', cwd: dir, by: 'codex' }); assert.equal(s.status, 'state'); assert.equal(s.repo, 'raftar'); assert.equal(s.memory, null);
  const b = hook('session-start', 'claude', { session_id: 'c2', cwd: dir }); assert.ok(b.indexOf('Codex said how far') > 0 && b.indexOf('Codex said how far') < b.indexOf('Last asked in Claude Code'), b);
  for (let i = 0; i < 14; i++) N.heard({ session: `m${i}`, agent: 'claude', cwd: dir, prompt: `piece of work number ${i}` });
  const d = path.join(process.env.MEMTRY_HOME, 'state/now/raftar'), l = fs.readdirSync(d).filter((f) => f !== 'said.json'); assert.ok(l.length <= 11, String(l.length));
  for (const f of l) { const p = path.join(d, f), o = JSON.parse(fs.readFileSync(p)); fs.writeFileSync(p, JSON.stringify({ ...o, at: new Date(Date.now() - 20 * 864e5).toISOString() })); } fs.rmSync(path.join(d, 'said.json'));
  assert.doesNotMatch(hook('session-start', 'claude', { session_id: 'c3', cwd: dir }), /Last asked/); assert.match(hook('prompt', 'claude', { session_id: 'c3', cwd: dir, prompt: 'where was I' }), /Last asked/);
});

test('an agent without a prompt hook leaves its asks through the chat file', () => {
  const dir = project(), t = path.join(dir, '..', 'chat.jsonl');
  fs.writeFileSync(t, JSON.stringify({ role: 'user', message: { content: [{ type: 'text', text: 'make the fuel chart readable in sunlight' }] } }) + '\n');
  hook('stop', 'cursor', { conversation_id: 'q1', workspace_roots: [dir], transcript_path: t }); assert.match(hook('session-start', 'claude', { session_id: 'c', cwd: dir }), /Last asked in Cursor .*sunlight/);
});

test('changed facts keep what was, dropped things are history, finished work closes', () => {
  const dir = project(), say = (text, o = {}) => R.remember({ text, repo: 'raftar', by: 'claude', ...o });
  const a = say('Uses Mapbox for maps', { kind: 'decision' }), b = say('Dropped Mapbox and uses MapLibre for maps');
  assert.equal(b.status, 'changed'); assert.equal(b.memory.kind, 'decision'); assert.equal(b.memory.was.text, a.memory.text); assert.match(b.note, /Uses Mapbox for maps/);
  store.write({ op: 'repo', slug: 'raftar', patch: { about: 'x' } }); assert.equal(store.memory(b.memory.id).was.text, a.memory.text); undo(log({ limit: 5 }).find((c) => /replaces/.test(c.why)).id); assert.equal(store.memory(a.memory.id).text, 'Uses Mapbox for maps');
  say('Tried voice chat in the convoy and gave up on it, helmets drown it out');
  const r = hook('prompt', 'codex', { session_id: 'd', cwd: dir, prompt: 'add voice chat to the convoy' }); assert.match(r, /helmets drown it out.*tried and dropped: history/); assert.doesNotMatch(hook('session-start', 'codex', { session_id: 'd2', cwd: dir }), /helmets/);
  const t = say('Next: finish the garage screen').memory, f = say('The garage screen is finished'); assert.deepEqual(f.closed.map((m) => m.id), [t.id]); assert.equal(store.memory(t.id), null); assert.doesNotMatch(hook('session-start', 'codex', { session_id: 'd3', cwd: dir }), /Still open/);
  undo(log({ limit: 1 })[0].id); assert.ok(store.memory(t.id)); R.change({ id: t.id, action: 'done', by: 'claude' }); assert.equal(store.memory(t.id), null); assert.throws(() => R.change({ id: f.memory?.id ?? a.memory.id, action: 'done' }));
  store.write({ op: 'add', repo: 'raftar', memory: { text: 'Write the store text for the launch', kind: 'task', at: '2020-01-01' } }); assert.doesNotMatch(hook('session-start', 'codex', { session_id: 'd4', cwd: dir }), /store text/);
});

test('corrections are heard with what came before, wait two weeks, and are mentioned once a day', () => {
  const dir = project(), t = path.join(dir, '..', 'chat.jsonl'), row = (text) => JSON.stringify({ type: 'user', cwd: dir, timestamp: new Date().toISOString(), message: { role: 'user', content: text } });
  fs.writeFileSync(t, [row('set the upload limit'), row('No, use 200 MB not 500'), row('I always forget which phone is charging'), row('never mind, leave it')].join('\n') + '\n');
  hook('session-end', 'claude', { session_id: 'c', cwd: dir, transcript_path: t }); assert.deepEqual(inbox().map((x) => x.text), ['No, use 200 MB not 500']); assert.match(inbox()[0].about, /upload limit/);
  assert.match(hook('session-start', 'claude', { session_id: 'c2', cwd: dir }), /waits for the person/); assert.doesNotMatch(hook('session-start', 'codex', { session_id: 'c3', cwd: dir }), /waits for the person/);
  const f = path.join(process.env.MEMTRY_HOME, 'inbox.jsonl'); fs.writeFileSync(f, JSON.stringify({ ...JSON.parse(fs.readFileSync(f, 'utf8')), at: new Date(Date.now() - 15 * 864e5).toISOString() }) + '\n'); assert.equal(inbox().length, 0);
});

test('a noted file that moved is found, two copies are not guessed at', () => {
  const dir = project(), f = path.join(dir, 'logo.svg'); fs.writeFileSync(f, '<svg>one</svg>'); const m = R.remember({ text: 'The logo', repo: 'raftar', file: f, by: 'claude' }).memory;
  const at = () => store.repo('raftar').files.find((x) => x.id === m.id); fs.mkdirSync(path.join(dir, 'art/final'), { recursive: true }); fs.renameSync(f, path.join(dir, 'art/final/mark.svg'));
  assert.equal(follow('raftar').length, 1); assert.ok(at().exists); assert.match(at().path, /art\/final\/mark\.svg$/); assert.equal(at().what, 'The logo'); undo(log({ limit: 1 })[0].id); assert.match(at().path, /raftar\/logo\.svg$/);
  follow('raftar'); fs.copyFileSync(path.join(dir, 'art/final/mark.svg'), path.join(dir, 'x.svg')); fs.renameSync(path.join(dir, 'art/final/mark.svg'), path.join(dir, 'y.svg')); assert.deepEqual(follow('raftar'), []);
});

test('receipts say what was given and saved, and "wrong" takes it out for good', () => {
  const dir = project(), m = R.remember({ text: 'The relay listens on port 8443', repo: 'raftar', by: 'codex' }).memory;
  assert.match(hook('prompt', 'claude', { session_id: 'c7', cwd: dir, prompt: 'which port does the relay listen on' }), /8443/);
  const l = receipts({ repo: 'raftar' }), c = l.find((r) => r.session === 'c7'); assert.equal(c.agent, 'claude'); assert.equal(c.name, 'Raftar'); assert.ok(c.tokens > 0); assert.equal(c.given[0].id, m.id); assert.ok(l.find((r) => r.agent === 'codex').saved.some((s) => s.id === m.id));
  // the MCP server knows the session it works in
  const rpc = (id, name, a) => JSON.stringify({ jsonrpc: '2.0', id, method: 'tools/call', params: { name, arguments: a } });
  const r = spawnSync(process.execPath, [bin, 'mcp', '--claude'], { cwd: dir, encoding: 'utf8', env: process.env, input: [JSON.stringify({ jsonrpc: '2.0', id: 0, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } } }), rpc(1, 'remember', { text: 'Relay logs are kept for 7 days' }), rpc(2, 'remember', { text: 'Relay done, client left', kind: 'state' })].join('\n') + '\n' });
  assert.match(r.stdout, /Noted how far raftar is/); assert.ok(receipts().find((x) => x.session === 'c7')?.saved.some((s) => /7 days/.test(s.text)), r.stdout.slice(0, 600));
  const w = markWrong(m.id); assert.equal(store.memory(m.id), null); assert.ok(receipts().find((x) => x.session === 'c7').given[0].gone); assert.deepEqual(R.inboxAdd([{ text: 'The relay listens on port 8443', repo: 'raftar', src: 'guess', by: 'claude' }]), []); undo(w.commit); assert.ok(store.memory(m.id));
  assert.equal(markWrong(m.id, { text: 'The relay listens on port 9443' }).memory.was.text, 'The relay listens on port 8443');
});

test('what the person kept repeating: close matches in three chats or more, one yes each', () => {
  project(); const chat = (id, ...t) => ({ agent: id % 2 ? 'claude' : 'codex', id: String(id), lines: t.map((text, i) => ({ at: `2026-0${id}-10T10:0${i}:00.000Z`, text, project: null })) });
  const said = [chat(1, 'Never use em dashes in the copy.'), chat(2, 'never use em dashes in copy'), chat(3, 'Please never use em dashes in the copy'), chat(4, 'Always run the linter before you commit.'), chat(5, 'Always run the linter before you commit.'), chat(6, 'Always deploy from the main branch', 'Never use em dashes in the copy.')];
  assert.equal(count(said).length, 1); keepCount(said, () => null); const [r, ...rest] = repeated(); assert.equal(rest.length, 0); assert.equal(r.count, 4); assert.equal(r.chats, 4); assert.equal(r.times[0].at.slice(0, 7), '2026-06');
  const y = answerRepeated(r.id, { yes: true }); assert.equal(y.memory.kind, 'rule'); assert.deepEqual(repeated(), []); keepCount(said, () => null); assert.deepEqual(repeated(), [], 'known now'); undo(y.commit); const [again] = repeated(); answerRepeated(again.id, { yes: false }); assert.deepEqual(repeated(), []);
});

test('memtry now and the two helps', () => {
  const dir = project(); N.heard({ session: 's', agent: 'claude', cwd: dir, prompt: 'polish the splash screen' });
  const m = (...a) => spawnSync(process.execPath, [bin, ...a], { cwd: dir, encoding: 'utf8', env: { ...process.env, NO_COLOR: '1' } }).stdout;
  assert.match(m('now'), /Now: Raftar[\s\S]*splash screen/); assert.match(m('now', 'raftar'), /splash screen/);
  const h = m('help'); assert.match(h, /memtry now/); assert.doesNotMatch(h, /memtry restore/); assert.ok(h.split('\n').length < 16); assert.match(m('help', 'more'), /memtry restore/);
});

test('the measured rates hold', async () => {
  const { score } = await import('./round-two.mjs'), n = (name) => score[name].filter((r) => r[0]).length;
  for (const [name, least] of Object.entries({ 'young brain, found': 12, 'young brain, silent': 14, 'in the project, found': 18, 'in the project, found (held)': 9, 'in the project, silent': 14, 'in the project, silent (held)': 6, 'where was I, understood': 20, 'where was I, not confused': 15, 'finished work': 16, 'changed facts keep the past': 8, 'the same thing said twice': 4, 'two events, no clash': 7, 'corrections heard': 12, 'chatter not heard': 15, 'kind of a dropped thing': 8 })) assert.ok(n(name) >= least, `${name}: ${n(name)}`);
});
