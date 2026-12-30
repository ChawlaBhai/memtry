// Private projects, merging, honest progress notes, and quiet where nobody asked.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path';
process.env.MEMTRY_HOME = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-upkeep-'));
const store = await import('../../src/store.mjs'), { remember, change, mergeRepos } = await import('../../src/remember.mjs'), { recall, coreBlock } = await import('../../src/recall.mjs'), { call } = await import('../../src/mcp.mjs'), { hook } = await import('../../src/hooks.mjs'), { undo } = await import('../../src/history.mjs');
store.open();
const kite = path.join(os.tmpdir(), 'kite-x'), hunt = path.join(os.tmpdir(), 'hunt-x');
store.createRepo({ name: 'Kite', paths: [kite] }); store.createRepo({ name: 'Orchid', paths: [hunt] });
remember({ text: 'Kite sends its invoices on the first Monday through Zoho', repo: 'kite', kind: 'decision' });
remember({ text: 'Orchid sends invoices to the new employer through Zoho', repo: 'orchid', kind: 'decision' });
test('a private project only comes up in its own folder or by name', async () => {
  const q = 'how do we send the invoices through Zoho';
  assert.match(recall({ prompt: q }).text, /employer/);
  store.updateRepo('orchid', { private: true });
  assert.doesNotMatch(recall({ prompt: q }).text, /employer/); assert.match(recall({ prompt: q }).text, /first Monday/);
  assert.match(recall({ prompt: q, cwd: hunt }).text, /employer/); assert.match(recall({ prompt: `${q} in Orchid` }).text, /employer/);
  assert.doesNotMatch(coreBlock({ cwd: '/' }).text, /Orchid/); const map = await call('brain', {}); assert.doesNotMatch(map, /Orchid/); assert.match(map, /1 private project/);
});
test('a second progress note says what it takes the place of', async () => {
  await call('remember', { text: 'Half of the export is written', repo: 'kite', kind: 'state' });
  assert.match(await call('remember', { text: 'The export is written, tests next', repo: 'kite', kind: 'state' }), /takes the place.*Half of the export/);
  assert.match(await call('brain', { show: 'repo', name: 'kite' }), /Where the work stands.*tests next/);
});
test('two projects that are one become one, and undo brings both back', () => {
  store.createRepo({ name: 'Kite old', paths: ['/tmp/kite-old'] }); remember({ text: 'Kite ships on Fridays only', repo: 'kite-old', kind: 'rule' });
  const n = store.repo('kite').count, id = mergeRepos('kite-old', 'kite');
  assert.equal(store.repo('kite-old'), null); assert.equal(store.repo('kite').count, n + 1); assert.ok(store.repo('kite').paths.includes('/tmp/kite-old')); assert.ok(store.repo('kite').aliases.includes('Kite old'));
  undo(id); assert.equal(store.repo('kite-old').count, 1); assert.equal(store.repo('kite').count, n);
});
test('the headline goes when the scan fact behind it goes', () => {
  store.createRepo({ name: 'Moth', about: 'Vanilla JS, no build', aboutFrom: 'README.md' }); const m = remember({ text: "Moth's README.md says: Vanilla JS, no build", repo: 'moth', src: 'seen', by: 'scan', kind: 'fact' }).memory;
  change({ id: m.id, action: 'forget' }); assert.equal(store.repo('moth').about, '');
});
test('counted facts give way to what somebody wrote', () => {
  remember({ text: 'Kite is built with Node.js and invoices', repo: 'kite', src: 'seen', by: 'scan', kind: 'fact' });
  assert.match(recall({ prompt: 'the invoices' }).items[0]?.why ? recall({ prompt: 'the invoices' }).text.split('\n')[2] : '', /first Monday/);
});
test('a message from a program gets no notes', async () => {
  const p = (prompt) => hook('prompt', 'claude', { session_id: 's' + prompt.length, cwd: kite, prompt });
  assert.match(await p('how do we send the invoices through Zoho'), /first Monday/);
  assert.equal(await p('[SYSTEM NOTIFICATION - NOT USER INPUT]\nhow do we send the invoices through Zoho'), '');
  assert.equal(await p('<task-notification>invoices through Zoho</task-notification>'), '');
});
