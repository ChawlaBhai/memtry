// The loop: what was not written back is asked for once, changed papers wait again, notes of use rise, new agents are named once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import { base as root, fresh, src } from './util.mjs';

fresh(); process.env.MEMTRY_NO_VIEW = '1';
const home = process.env.HOME = process.env.USERPROFILE = path.join(root, 'person'); process.env.MEMTRY_AGENTS_BY_FILES = '1';
const kite = path.join(home, 'code/kite'); fs.mkdirSync(path.join(kite, 'docs'), { recursive: true });
const store = await import(src('store.mjs')), H = await import(src('hooks.mjs')), A = await import(src('after.mjs')), { remember } = await import(src('remember.mjs')), { sessionState } = await import(src('recall.mjs'));
store.open(); store.createRepo({ name: 'Kite', paths: [kite] });
const put = (p, t) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, t); return p; };
let k = 0;
/** One chat of Claude Code, turn by turn. */
async function chat({ agent = 'claude', start = true } = {}) {
  const id = `s${++k}`, f = put(path.join(root, `chats/${id}.jsonl`), ''), p = { session_id: id, transcript_path: f, cwd: kite };
  if (start) await H.hook('session-start', agent, { ...p, source: 'startup' });
  const add = (...rows) => fs.appendFileSync(f, rows.map((r) => JSON.stringify(r)).join('\n') + '\n');
  return { id, add, say: (text) => add({ type: 'user', cwd: kite, timestamp: store.nowIso(), message: { role: 'user', content: text } }), does: (name, input) => add({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name, input }] } }), tells: (text) => add({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'text', text }] } }),
    edits: (...l) => { for (const x of l) add({ type: 'assistant', message: { role: 'assistant', content: [{ type: 'tool_use', id: 't', name: 'Edit', input: { file_path: path.join(kite, x), old_string: 'a', new_string: 'b' } }] } }); }, stop: (more = {}) => H.hook('stop', agent, { ...p, ...more }) };
}
const later = (id) => { const f = path.join(store.home(), 'state/sessions'); for (const n of fs.readdirSync(f)) { const j = JSON.parse(fs.readFileSync(path.join(f, n), 'utf8')); if (j.nudged) { j.nudged.at -= 16 * 6e4; fs.writeFileSync(path.join(f, n), JSON.stringify(j)); } } void id; };

test('small talk and small edits are never answered', async () => {
  const c = await chat(); c.say('what does this file do?'); c.tells('It draws the kite.'); assert.equal(await c.stop(), '');
  c.say('fix the typo'); c.edits('a.js'); assert.equal(await c.stop(), '');
});

test('real work with nothing saved: one quiet reminder, in the form the agent documents, and never for the same work again', async () => {
  const c = await chat(); c.say('build the booking page'); c.edits('a.js', 'b.js', 'c.js');
  const j = JSON.parse(await c.stop()); assert.equal(j.hookSpecificOutput.hookEventName, 'Stop'); assert.match(j.hookSpecificOutput.additionalContext, /^From Memtry, not from the person: .*3 files changed.*remember/s);
  const { estimate } = await import(src('text.mjs')); assert.ok(estimate(j.hookSpecificOutput.additionalContext) < 130);
  assert.equal(await c.stop({ stop_hook_active: true }), '', 'its own turn ends in peace'); assert.equal(await c.stop(), '', 'nothing new happened');
  c.edits('d.js', 'e.js', 'f.js'); assert.equal(await c.stop(), '', 'not twice in a quarter of an hour');
  later(); c.tells('More to come.'); assert.notEqual(await c.stop(), '', 'later the work that is still open counts');
});

test('a commit, a release or a correction is enough; something saved is enough to stay quiet', async () => {
  let c = await chat(); c.does('Bash', { command: 'git commit -m "Booking page"' }); assert.match(await c.stop(), /a commit/);
  c = await chat(); c.say('No, use 200 MB not 500'); c.tells('Changed.'); assert.match(await c.stop(), /corrected/);
  c = await chat(); c.edits('a.js', 'b.js', 'c.js'); c.does('mcp__memtry__remember', { text: 'Kite books by the hour' }); assert.equal(await c.stop(), '');
  c = await chat(); await c.stop(); c.tells('Working.'); await c.stop(); c.edits('a.js', 'b.js', 'c.js'); remember({ text: 'Kite shows prices with tax', repo: 'kite', src: 'said', by: 'claude' }); assert.equal(await c.stop(), '', 'saved another way');
  c = await chat(); c.does('Bash', { command: 'git commit --dry-run' }); c.does('Read', { file_path: 'x' }); assert.equal(await c.stop(), '');
});

test('it can be switched off, stops after six, and says nothing in a chat that began without Memtry', async () => {
  const { updateSettings } = store; updateSettings({ nudge: false }); let c = await chat(); c.edits('a.js', 'b.js', 'c.js'); assert.equal(await c.stop(), ''); updateSettings({ nudge: true });
  c = await chat(); let n = 0; for (let i = 0; i < 10; i++) { c.edits(`a${i}.js`, `b${i}.js`, `c${i}.js`); if (await c.stop()) n++; await c.stop({ stop_hook_active: true }); later(); } assert.equal(n, 6);
  c = await chat({ start: false }); c.edits('a.js', 'b.js', 'c.js'); assert.equal(await c.stop(), '');
});

test('every agent that lets a hook speak is spoken to in its own way; the others get silence', async () => {
  const want = { codex: { decision: 'block' }, gemini: { decision: 'deny' }, copilot: { decision: 'block' }, antigravity: { decision: 'continue' } };
  for (const [agent, w] of Object.entries(want)) { const c = await chat({ agent }); c.edits('a.js', 'b.js', 'c.js'); const j = JSON.parse(await c.stop()); assert.equal(j.decision, w.decision); assert.match(j.reason, /From Memtry/); }
  let c = await chat({ agent: 'cursor' }); c.edits('a.js', 'b.js', 'c.js'); assert.match(JSON.parse(await c.stop({ status: 'completed', loop_count: 0 })).followup_message, /From Memtry/);
  c = await chat({ agent: 'cursor' }); c.edits('a.js', 'b.js', 'c.js'); assert.equal(await c.stop({ status: 'aborted', loop_count: 0 }), '{}'); assert.equal(await c.stop({ status: 'completed', loop_count: 1 }), '{}');
  c = await chat({ agent: 'devin' }); c.edits('a.js', 'b.js', 'c.js'); assert.equal(await c.stop(), '');
  // Codex writes its calls differently
  c = await chat({ agent: 'codex' }); c.add({ type: 'response_item', payload: { type: 'custom_tool_call', name: 'apply_patch', input: '*** Begin Patch\n*** Update File: a.js\n*** Add File: b.js\n*** Update File: c.js\n' } }); assert.match(await c.stop(), /3 files changed/);
});

test('the reminder never counts as the person speaking', async () => {
  const c = await chat({ agent: 'cursor' }), before = store.jsonl('inbox.jsonl').read().length; c.say(A.reminder({ files: new Set(['a', 'b', 'c']), did: new Set(), fixed: 1 })); await c.stop(); assert.equal(store.jsonl('inbox.jsonl').read().length, before);
  assert.equal(await H.hook('prompt', 'codex', { session_id: 'zz', cwd: kite, prompt: A.reminder({ files: new Set(['a', 'b', 'c']), did: new Set() }) }), '');
});

test('a paper that was read and then changed in a chat waits to be read again', async () => {
  put(path.join(kite, 'README.md'), '# Kite\n\nBooks kites.\n'); put(path.join(kite, 'docs/plan.md'), '# Plan\n\nOne.\n');
  const R = await import(src('reading.mjs')), O = await import(src('onboard.mjs')), B = await import(src('begin.mjs')); await R.take('kite'); B.keep({ agreed: 'x', picked: ['kite'], finished: 'x', asked: 'x', deep: 'x' }); O.enqueue(['kite']);
  const p = await O.next({ by: 'claude' }); O.read({ id: p.id, by: 'claude' }); await O.done({ id: p.id, by: 'claude' }); assert.equal(R.coverage('kite').read, 2);
  const c = await chat(); put(path.join(kite, 'docs/plan.md'), '# Plan\n\nOne and two.\n'); c.edits('docs/plan.md'); await c.stop();
  const v = R.coverage('kite'); assert.deepEqual([v.read, v.waiting, v.changed], [1, 1, 1]); assert.equal(O.tally().waiting, 1); assert.match(O.progressLine(), /Papers changed .* Kite/);
  const { briefing } = await import(src('brief.mjs')); assert.match((await briefing('kite')).text, /An agent read 1 of its 2 documents\. Changed since, so look there yourself: docs\/plan\.md/);
});

test('a note that is handed out and never of use sinks a little, one that is used rises, a rule never sinks', async () => {
  const id = (t, kind = 'fact') => remember({ text: t, repo: 'kite', kind, src: 'seen', by: 'claude' }).memory.id;
  const used = id('Kite keeps its prices in src/prices.ts under BASE_PRICE.'), idle = id('Kite was drawn first in old-sketch/v0.fig by Lene.'), rule = id('Never edit gen/schema_v2.sql in Kite by hand.', 'rule');
  for (let i = 0; i < 6; i++) A.judge([used, idle, rule], ['{"type":"assistant"} I changed BASE_PRICE in src/prices.ts']);
  assert.deepEqual([A.worth()[used].u, A.worth()[idle].u, A.worth()[idle].g], [6, 0, 6]);
  const w = (x) => A.push({ id: x, k: 'fact' }); assert.ok(w(used) > 1); assert.ok(w(idle) < 1); assert.equal(A.push({ id: rule, k: 'rule' }), 1);
  assert.ok(A.push({ id: 'n', k: 'fact', o: { text: 'x' }, a: store.nowIso() }) > 1, 'corrected'); assert.ok(A.push({ id: 'n', k: 'fact', d: 'y' }) < 1, 'disputed');
  void sessionState;
});

test('an agent that is new on this computer is named once, and never connected without a yes', async () => {
  const N = await import(src('newcomers.mjs')), C = await import(src('connect/index.mjs'));
  put(path.join(store.home(), 'app/bin/memtry.mjs'), ''); put(path.join(home, '.claude/settings.json'), '{}\n'); C.connect('claude'); put(path.join(home, '.cursor/mcp.json'), '{}\n');
  const first = await H.hook('session-start', 'claude', { session_id: 'n1', cwd: kite, source: 'startup' }); assert.match(first, /New on this computer.*Cursor/s); assert.match(first, /connect cursor/);
  assert.doesNotMatch(await H.hook('session-start', 'claude', { session_id: 'n2', cwd: kite, source: 'startup' }), /New on this computer/);
  assert.deepEqual((await N.newcomers('view')).map((a) => a.id), ['cursor'], 'the view says it too'); N.told(['cursor'], 'view'); assert.deepEqual(await N.newcomers('view'), []);
  assert.equal(fs.readFileSync(path.join(home, '.cursor/mcp.json'), 'utf8'), '{}\n'); assert.deepEqual(await N.welcome(), []);
  store.updateSettings({ future: true }); assert.deepEqual(await N.welcome(), ['Cursor']); assert.match(fs.readFileSync(path.join(home, '.cursor/mcp.json'), 'utf8'), /memtry/);
  void os;
});

test('a new brain is offered to be taught: by the first agent, on two days at the most, never after a no', async () => {
  const B = await import(src('begin.mjs')), f = path.join(store.home(), 'state/onboarding.json'), begin = (id, source = 'startup') => H.hook('session-start', 'claude', { session_id: id, cwd: kite, source });
  const day = () => B.keep({ invited: { ...B.saved().invited, at: Date.now() - 21 * 36e5 } }), kept = fs.readFileSync(f, 'utf8'), all = store.commits; void all;
  const quiet = store.commits().filter((c) => !/^(?:you|scan|memtry|setup|import|sync)$/.test(c.by)).length < 25; assert.ok(quiet, 'this brain is still nearly empty');
  fs.unlinkSync(f); assert.equal(await begin('i0', 'compact').then((t) => /This brain is new/.test(t)), false, 'not in the middle of a chat');
  assert.match(await begin('i1'), /This brain is new.*onboard/s); assert.doesNotMatch(await begin('i2'), /This brain is new/, 'once a day');
  day(); assert.match(await begin('i3'), /This brain is new/); day(); assert.doesNotMatch(await begin('i4'), /This brain is new/, 'twice is enough');
  fs.unlinkSync(f); await B.allow({ yes: 'no, later' }); assert.doesNotMatch(await begin('i5'), /This brain is new/, 'a no is a no'); assert.equal(B.saved().agreed, undefined);
  fs.writeFileSync(f, kept); assert.doesNotMatch(await begin('i6'), /This brain is new/, 'already taught');
});
