import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { Writable } from 'node:stream';
import { fresh, findIn } from './util.mjs';
import * as vault from '../../src/vault.mjs';
process.env.MEMTRY_VAULT_SERVICE = `memtry-test-${process.pid}`; // a clearly named entry, removed at the end

test('names are checked, and a place can be kept without a value', () => {
  fresh();
  for (const n of ['a b', '', '-x', 'a;b', 'x"y', undefined]) assert.throws(() => vault.add(n, { where: 'x' }));
  vault.add('BANK_PIN', { where: 'the blue notebook' }); assert.equal(vault.list()[0].where, 'the blue notebook'); assert.throws(() => vault.run(['BANK_PIN'], ['true']), /only knows where/); vault.remove('BANK_PIN'); assert.equal(vault.list().length, 0);
});
test('hides values in output, also when cut in two', () => {
  const v = 'p@ss word/1234', all = `a ${v} b ${Buffer.from(v).toString('base64')} c ${encodeURIComponent(v)} p@ss wor`;
  for (let n = 1; n < 20; n++) { const m = vault.masker({ KEY: v }); let out = ''; for (let i = 0; i < all.length; i += n) out += m.push(all.slice(i, i + n)); out += m.end(); assert.equal(out, 'a [hidden: KEY] b [hidden: KEY] c [hidden: KEY] p@ss wor'); }
  const m = vault.masker({ K: 'line-one-secret\nline-two-secret' }); assert.equal(m.push('x line-two-secret y') + m.end(), 'x [hidden: K] y');
});
test('keychain: kept, passed to a command, hidden in its output, never in ps or on disk', { skip: process.env.MEMTRY_TEST_KEYCHAIN ? false : 'set MEMTRY_TEST_KEYCHAIN=1 to use the real keychain' }, async () => {
  const h = fresh(), v = `t3st-"quote" \\ नमस्ते-${'x'.repeat(3000)}-end`;
  let seen = false, stop = false;
  const watch = (async () => { while (!stop) await new Promise((ok) => { const p = spawn('ps', ['axww', '-o', 'command=']); let o = ''; p.stdout.on('data', (d) => (o += d)); p.on('close', () => { const hex = Buffer.from('t3st-').toString('hex'); if (o.includes('t3st-"') || o.includes(hex) || o.includes(Buffer.from(v).toString('base64').slice(0, 20))) seen = true; ok(); }); }); })();
  try {
    vault.add('MEMTRY_TEST', { value: v });
    await new Promise((ok) => setTimeout(ok, 300));
    const got = []; const out = new Writable({ write(b, e, cb) { got.push(b); cb(); } });
    const code = await vault.run(['MEMTRY_TEST'], [process.execPath, '-e', 'const v=process.env.MEMTRY_TEST;console.log("len",v.length,v);process.exit(v.endsWith("-end")?3:1)'], { out, err: out });
    assert.equal(code, 3); const text = Buffer.concat(got).toString(); assert.match(text, new RegExp(`len ${v.length} \\[hidden: MEMTRY_TEST\\]`)); assert.ok(!text.includes('t3st'));
    assert.deepEqual(await findIn(h, 't3st'), []); assert.equal(JSON.stringify(vault.list()).includes('t3st'), false);
  } finally { stop = true; await watch; try { vault.remove('MEMTRY_TEST'); } catch {} }
  assert.equal(seen, false); assert.equal(vault.list().length, 0);
});
