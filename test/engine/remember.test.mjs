import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fresh } from './util.mjs';
import * as store from '../../src/store.mjs';
import { remember, rememberMany, change, settleList, inboxAdd } from '../../src/remember.mjs';
import { log, undo } from '../../src/history.mjs';

const texts = (s = 'you') => store.repo(s).context.flatMap((g) => g.items.map((m) => m.text)).sort();
const inbox = () => store.jsonl('inbox.jsonl').read();

test('said twice is kept once and grows with detail', () => {
  fresh();
  const a = remember({ text: 'Meetings happen on Tuesday mornings' });
  assert.equal(remember({ text: 'meetings happen on Tuesday mornings.' }).status, 'known');
  const c = remember({ text: 'Meetings happen on Tuesday mornings with the design team' });
  assert.equal(c.status, 'known'); assert.equal(c.memory.id, a.memory.id); assert.deepEqual(texts(), ['Meetings happen on Tuesday mornings with the design team']);
  assert.equal(remember({ text: 'Run the linter before every commit' }).status, 'saved'); assert.equal(remember({ text: 'Run the linter after every commit' }).status, 'saved');
  assert.equal(remember({ text: 'Send the draft to Asha' }).status, 'saved'); assert.equal(remember({ text: 'Send the draft from Asha' }).status, 'saved');
  assert.equal(texts().length, 5);
});
test('a clash keeps both until settled; a third version works; undo brings the dispute back', () => {
  fresh();
  const a = remember({ text: 'I like bananas' }), b = remember({ text: 'I hate bananas' });
  assert.equal(b.status, 'clash'); assert.equal(b.others[0].id, a.memory.id); assert.match(b.note, /ask the person/);
  assert.equal(settleList().disputes.length, 1);
  assert.throws(() => change({ id: settleList().disputes[0].id, action: 'settle' }));
  const s = change({ id: b.memory.id, action: 'settle', text: 'I like bananas only in a shake' });
  assert.deepEqual(texts(), ['I like bananas only in a shake']); assert.equal(s.memory.supersedes, a.memory.id); assert.equal(settleList().disputes.length, 0);
  undo(log({ limit: 1 })[0].id); assert.equal(settleList().disputes.length, 1); assert.equal(texts().length, 2);
  change({ id: a.memory.id, action: 'confirm' }); assert.equal(settleList().disputes.length, 0); assert.equal(texts().length, 2);
});
test('forgetting one side ends the dispute; replaces removes the old one', () => {
  fresh();
  const a = remember({ text: 'Office is in Pune' }), b = remember({ text: 'Office is in Goa' });
  change({ id: b.memory.id, action: 'forget' }); assert.equal(settleList().disputes.length, 0); assert.equal(store.memory(a.memory.id).disputed, undefined);
  const c = remember({ text: 'Office is in Surat', replaces: a.memory.id }); assert.equal(c.status, 'changed'); assert.equal(c.memory.was.text, a.memory.text); assert.deepEqual(texts(), ['Office is in Surat']); assert.equal(c.memory.supersedes, a.memory.id);
});
test('a guess waits in the inbox and never beats what was said', () => {
  fresh();
  const g = remember({ text: 'They probably like short names', src: 'guess', by: 'codex' });
  assert.equal(g.status, 'waiting'); assert.deepEqual(texts(), []); assert.equal(inbox().length, 1);
  assert.equal(remember({ text: 'They probably like short names', src: 'guess' }).memory, null);
  change({ id: g.memory.id, action: 'confirm' }); assert.deepEqual(texts(), ['They probably like short names']); assert.equal(inbox().length, 0);
  assert.equal(store.repo('you').context[0].items[0].src, 'said');
  undo(log({ limit: 1 })[0].id); assert.deepEqual(texts(), []); assert.equal(inbox().length, 1, 'undoing the yes puts the question back');
});
test('turning down an inbox item can be undone, and it is not asked twice', () => {
  fresh();
  const [i] = inboxAdd([{ text: 'Never schedule calls before ten', by: 'claude' }]);
  change({ id: i.id, action: 'forget' }); assert.equal(inbox().length, 0); assert.equal(inboxAdd([{ text: 'Never schedule calls before ten' }]).length, 0);
  const top = log({ limit: 1 })[0]; assert.equal(top.why, 'turned down'); undo(top.id); assert.equal(inbox()[0].id, i.id); assert.throws(() => undo(top.id), /already undone/);
});
test('finds the right repo', () => {
  const h = fresh(); store.open();
  const dir = path.join(h, '..', 'work', 'kite'); fs.mkdirSync(path.join(dir, 'src'), { recursive: true }); fs.mkdirSync(path.join(dir, '..', 'newthing', '.git'), { recursive: true });
  store.createRepo({ name: 'Kite', paths: [dir] }); store.createRepo({ name: 'Lantern' });
  const at = (o) => remember(o).memory.repo;
  assert.equal(at({ text: 'Build with make', cwd: path.join(dir, 'src') }), 'kite');
  assert.equal(at({ text: 'Lantern ships on Friday', cwd: dir }), 'lantern');
  assert.equal(at({ text: 'I prefer tea to coffee', cwd: dir }), 'you');
  assert.equal(at({ text: 'Colours are warm', repo: 'lantrn' }), 'lantern');
  assert.equal(at({ text: 'Tests live next to the code', cwd: path.join(dir, '..', 'newthing') }), 'newthing');
  assert.equal(at({ text: 'Anything else', cwd: '/' }), 'you');
});
test('many at once: one commit, repeats skipped', () => {
  fresh(); store.open(); store.createRepo({ name: 'Bulk' });
  const r = rememberMany([{ text: 'one', repo: 'bulk' }, { text: 'two', repo: 'bulk' }, { text: 'One', repo: 'bulk' }], { by: 'scan', why: 'scan' });
  assert.equal(r.added, 2); assert.equal(r.known, 1); assert.equal(log({ repo: 'bulk' }).filter((c) => c.by === 'scan').length, 1);
});
test('files: where things are', () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'Doc' }); const f = path.join(h, 'logo.png'); fs.writeFileSync(f, '');
  const r = remember({ file: f, text: 'The logo', when: 'making anything public', repo: 'doc' }); assert.equal(r.status, 'saved'); assert.equal(r.memory.type, 'media');
  remember({ file: f, text: 'The new logo', repo: 'doc' }); const l = store.repo('doc').files; assert.equal(l.length, 1); assert.equal(l[0].what, 'The new logo'); assert.equal(l[0].when, 'making anything public');
});
test('the agent judges: close notes come back, and clash marks a pair until the person decides', () => {
  fresh(); store.open(); store.createRepo({ name: 'Bakery' }); const at = { repo: 'bakery' };
  const a = remember({ text: 'The bakery opens at six in the morning', ...at }); remember({ text: 'Rye bread sells out first', ...at });
  const b = remember({ text: 'Doors open late, around noon', ...at });
  assert.equal(b.status, 'saved'); assert.ok(b.close.some((m) => m.id === a.memory.id)); assert.ok(b.close.length <= 4); assert.ok(!b.close.some((m) => m.id === b.memory.id));
  const c = change({ ids: [b.memory.id, a.memory.id], action: 'clash', by: 'codex' });
  assert.equal(c.status, 'clash'); assert.match(c.ask, /Earlier you said: "The bakery opens at six/);
  const d = settleList().disputes; assert.equal(d.length, 1); assert.equal(d[0].a.id, a.memory.id);
  undo(log({ limit: 1 })[0].id); assert.equal(settleList().disputes.length, 0);
  const e = remember({ text: 'It opens whenever the baker wakes up', ...at }); change({ ids: [b.memory.id, a.memory.id], action: 'clash' }); change({ ids: [e.memory.id, a.memory.id], action: 'clash' });
  assert.equal(settleList().disputes.length, 2); change({ id: e.memory.id, action: 'settle' }); assert.ok(!texts('bakery').includes(a.memory.text));
  assert.throws(() => change({ ids: [b.memory.id], action: 'clash' })); assert.throws(() => change({ ids: [b.memory.id, 'nope'], action: 'clash' }));
});
