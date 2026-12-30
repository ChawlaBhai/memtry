// Somebody who ran `npx memtry` has no `memtry` to type, so every command the dashboard shows must be the npx one.
import { RUN } from '../../src/origin.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fake } from './fake.mjs';
const esc = RUN.replace(/[.?*+^$()|[\]\\]/g, '\\$&');

test('commands are shown in the form that works', async () => {
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-npx-')); process.env.PATH = tmp; process.env.HOME = process.env.USERPROFILE = tmp; process.env.MEMTRY_HOME = path.join(tmp, 'brain');
  const { serve } = await import('../../src/server.mjs'), mods = fake(); mods.connect.plan = async () => 'Each file is backed up first. `memtry disconnect codex` puts everything back.';
  const s = await serve({ port: 0, mods }), O = new URL(s.url).origin;
  try {
    assert.match(await (await fetch(O)).text(), new RegExp(`data-run="${esc}"`));
    const locked = await fetch(O + '/api/map'); assert.equal(locked.status, 401); assert.doesNotMatch(await locked.text(), /(?<![\w/.] ?)\bmemtry (?:open|scan|help)/);
    const { key } = await (await fetch(O + '/api/enter', { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ ticket: new URL(s.url).hash.slice(3) }) })).json();
    assert.match((await (await fetch(O + '/api/plan/codex', { headers: { 'x-memtry': key } })).json()).plan, new RegExp('`' + esc + ' disconnect codex`'));
  } finally { await s.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
