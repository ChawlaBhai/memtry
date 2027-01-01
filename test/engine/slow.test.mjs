// A file in a scanned project, a pack from the web or a command an agent ran may be written to keep a pattern busy for hours. Each of these has to be over in a moment.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';

const src = (f) => JSON.stringify(new URL(`../../src/${f}`, import.meta.url).href);
/** Runs in a program of its own: a pattern that hangs can't be stopped from inside. */
const quick = (name, code) => test(name, () => {
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', code], { encoding: 'utf8', timeout: 8000 });
  assert.equal(r.signal, null, 'it was still busy after eight seconds'); assert.equal(r.status, 0, r.stderr);
});
const call = (file, fn, arg) => `const m = await import(${src(file)}); m.${fn}(${arg});`;

quick('a command that looks like a migration', call('ran.mjs', 'did', `'npm run migrat-' + '0_'.repeat(200) + '!', '/x'`));
quick('a long name with letters and digits', call('text.mjs', 'mask', `'see A' + 'a'.repeat(200) + '111_ here'`));
quick('a long word where a password would be', call('text.mjs', 'mask', `'password: ' + 'a'.repeat(5000) + 'é1!x'`));
for (const [what, text] of [['comments that never close', `'<!--'.repeat(15000)`], ['headings that never close', `'<h1'.repeat(20000)`], ['nothing but brackets', `'<'.repeat(60000)`], ['a line of blanks', `' '.repeat(60000) + ':x'`]]) quick(`a README with ${what}`, call('scan/draft.mjs', 'readme', text));
quick('an instruction file with comments that never close', call('import.mjs', 'rulesIn', `'<!--'.repeat(150000)`));
quick('a note with a long run of blanks', `const m = await import(${src('md.mjs')}); m.parse('- ' + ' '.repeat(200000) + 'x'); m.prose(m.parse('<!--'.repeat(150000)));`);

test('what the patterns find is the same as before', async () => {
  const { uncommented } = await import('../../src/text.mjs'), { did } = await import('../../src/ran.mjs'), { clean, unmarked } = await import('../../src/md.mjs');
  for (const t of ['', 'a', 'a<!-- b -->c', 'a<!--b\nc-->d<!---->e', '<!-->x-->y', 'a<!-- open', '<!<!-- x -->-- y', 'x-->y<!--z-->']) assert.equal(uncommented(t), t.replace(/<!--[\s\S]*?-->/g, ''), t);
  for (const [cmd, yes] of [['npm run db:migrate', true], ['pnpm migrate:prod', true], ['yarn migrate_all-now', true], ['npm run migrations', true], ['npm run migrate.js', false], ['npm run emigrate', false]]) assert.equal(did(cmd, '/x').some((x) => x.key === 'migrate'), yes, cmd);
  // Taking a comment mark out must not make a new one from what stood around it.
  for (const t of ['<!<!----', '<!--<!-- m:abc -->-->', '--->', '<!-<!---']) for (const f of [clean, unmarked]) assert.doesNotMatch(f(t), /<!--|-->/, t);
});
