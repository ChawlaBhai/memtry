// One file holds the whole brain; it comes back whole on another computer, and a bad file changes nothing.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { gunzipSync, gzipSync } from 'node:zlib';
import { spawnSync } from 'node:child_process';
import { base, bin } from './util.mjs';

let n = 0;
function computer() {
  const home = path.join(base, `bk${++n}`), dir = path.join(home, 'work');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEMTRY_HOME: path.join(home, '.memtry'), NO_COLOR: '1' };
  const m = (...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd: dir, env, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
  return { home, dir, m, brain: env.MEMTRY_HOME };
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** Every file under a folder with what is in it, to see that nothing moved. */
const tree = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.join(e.parentPath ?? e.path, e.name)).filter((f) => !/index\.json$|\.lock$/.test(f)).sort().map((f) => `${path.relative(d, f)} ${sha(fs.readFileSync(f))}`).join('\n');
const ids = (out) => [...out.matchAll(/^\s+([0-9a-f]{10}) /gm)].map((x) => x[1]);
/** A backup file with these files in it, every checksum right. */
function forge(file, files, more = {}) {
  const list = files.map(([p, t]) => { const b = Buffer.from(t); return { path: p, size: b.length, sha256: sha(b), data: b.toString('base64') }; });
  fs.writeFileSync(file, gzipSync(JSON.stringify({ memtry: 'backup', format: 1, brain: 2, made: new Date().toISOString(), files: list, sum: sha(list.map((f) => `${f.path}\0${f.sha256}\n`).join('')), ...more })));
  return file;
}
function filled() {
  const a = computer(); assert.equal(a.m('--yes').rc, 0);
  for (const t of ['Tails are always paper', 'The kite shop opens at nine', 'Frames are cut from spruce']) assert.match(a.m('remember', t).out, /Saved\./);
  const id = /\[(\w{6})\]/.exec(a.m('show', 'you').out.split('\n').find((l) => /opens at nine/.test(l)))[1];
  assert.equal(a.m('forget', id).rc, 0);
  fs.writeFileSync(path.join(a.brain, 'inbox.jsonl'), JSON.stringify({ id: 'inb001', text: 'Glue is kept in the blue tin', repo: 'you', src: 'said', by: 'claude', at: new Date().toISOString() }) + '\n');
  fs.writeFileSync(path.join(a.brain, 'vault.json'), JSON.stringify({ STRIPE_KEY: { where: '1Password, Work', kept: false, about: '', added: '2026-12-30' } }));
  return a;
}

test('a backup comes back whole on another computer: the same recall, the same history, undo still works', () => {
  const a = filled(), r = a.m('backup'); assert.equal(r.rc, 0, r.out); assert.match(r.out, /Backed up\. 2 memories in 1 repo/); assert.match(r.out, /Not in it: the values of secrets/);
  const file = path.join(a.dir, fs.readdirSync(a.dir).find((f) => /^memtry-backup-\d{4}-\d\d-\d\d\.json\.gz$/.test(f)));
  assert.equal(fs.statSync(file).mode & 0o077, 0);
  const doc = JSON.parse(gunzipSync(fs.readFileSync(file))), names = doc.files.map((f) => f.path);
  assert.equal(doc.format, 1); assert.equal(doc.brain, 2);
  for (const p of ['brain.json', 'repos/you/context.md', 'history/log.jsonl', 'inbox.jsonl', 'vault.json']) assert.ok(names.includes(p), p);
  assert.ok(!names.some((p) => /^(app|connect|sync)\/|index\.json$|\.lock/.test(p)), names.join());
  assert.match(a.m('backup').out, /memtry-backup-\d{4}-\d\d-\d\d-2\.json\.gz/); // the first one of the day is never written over
  const b = computer(), back = b.m('restore-backup', file); assert.equal(back.rc, 0, back.out); assert.match(back.out, /Brought back\. 2 memories in 1 repo/);
  for (const q of ['what are the tails made of', 'which wood for frames', 'when does the shop open']) assert.equal(b.m('recall', q).out, a.m('recall', q).out, q);
  assert.equal(fs.readFileSync(path.join(b.brain, 'history/log.jsonl'), 'utf8'), fs.readFileSync(path.join(a.brain, 'history/log.jsonl'), 'utf8'));
  assert.deepEqual(ids(b.m('log').out), ids(a.m('log').out)); assert.ok(ids(b.m('log').out).length >= 5);
  assert.match(b.m('inbox').out, /Glue is kept in the blue tin/); assert.match(b.m('vault').out, /STRIPE_KEY/);
  const forgot = ids(b.m('log').out)[0]; assert.match(b.m('undo', forgot).out, /Taken back/); assert.match(b.m('recall', 'when does the shop open').out, /opens at nine/);
  assert.equal(b.m('doctor').rc, 0, b.m('doctor').out);
  assert.ok(!fs.readdirSync(b.home).some((f) => /restoring|replaced/.test(f)));
});

test('a damaged or strange file changes nothing', () => {
  const a = filled(); a.m('backup', 'good.gz'); const good = fs.readFileSync(path.join(a.dir, 'good.gz'));
  const b = computer(); b.m('--yes'); b.m('remember', 'This brain must stay as it is');
  const before = tree(b.brain), bad = (name, bytes) => { const f = path.join(b.dir, name); fs.writeFileSync(f, bytes); return f; };
  const flipped = Buffer.from(good); flipped[flipped.length >> 1] ^= 0xff;
  const inner = JSON.parse(gunzipSync(good)); inner.files[1].data = Buffer.from('something else').toString('base64');
  const cases = [bad('cut.gz', good.subarray(0, good.length - 40)), bad('flipped.gz', flipped), bad('words.gz', 'not a backup at all'), bad('other.gz', gzipSync('{"hello":1}')), bad('swapped.gz', gzipSync(JSON.stringify(inner))),
    forge(path.join(b.dir, 'out.gz'), [['brain.json', '{"version":2}'], ['repos/you/context.md', '# You\n'], ['../../evil.md', 'x']]),
    forge(path.join(b.dir, 'abs.gz'), [['brain.json', '{"version":2}'], ['repos/you/context.md', '# You\n'], ['/tmp/evil.md', 'x']]),
    forge(path.join(b.dir, 'deep.gz'), [['brain.json', '{"version":2}'], ['repos/you/context.md', '# You\n'], ['repos/../../evil/context.md', 'x']]),
    forge(path.join(b.dir, 'app.gz'), [['brain.json', '{"version":2}'], ['repos/you/context.md', '# You\n'], ['app/bin/memtry.mjs', 'process.exit(1)']]),
    forge(path.join(b.dir, 'hook.gz'), [['brain.json', '{"version":2}'], ['repos/you/context.md', '# You\n'], ['connect/state.json', '{}']]),
    forge(path.join(b.dir, 'nobody.gz'), [['brain.json', '{"version":2}']]), path.join(b.dir, 'missing.gz')];
  for (const f of cases) { const r = b.m('restore-backup', f, '--yes'); assert.equal(r.rc, 1, `${path.basename(f)}: ${r.out}`); assert.match(r.out, /Nothing was changed|There is no file/, path.basename(f)); assert.doesNotMatch(r.out, /TypeError|\.mjs:\d/); assert.equal(tree(b.brain), before, path.basename(f)); }
  assert.ok(!fs.existsSync(path.join(base, 'evil.md'))); assert.deepEqual(fs.readdirSync(b.home).filter((f) => f.startsWith('.memtry')), ['.memtry']);
  const c = computer(); for (const f of cases) { assert.equal(c.m('restore-backup', f).rc, 1); assert.ok(!fs.existsSync(c.brain), path.basename(f)); }
});

test('a backup from a newer Memtry is refused with the way out', () => {
  const c = computer();
  for (const more of [{ format: 9 }, { brain: 7 }]) { const r = c.m('restore-backup', forge(path.join(c.dir, 'new.gz'), [['brain.json', '{"version":2}'], ['repos/you/context.md', '# You\n']], more)); assert.equal(r.rc, 1); assert.match(r.out, /newer Memtry.*update/); assert.ok(!fs.existsSync(c.brain)); }
  const r = c.m('restore-backup', forge(path.join(c.dir, 'new.gz'), [['brain.json', '{"version":7}'], ['repos/you/context.md', '# You\n']])); assert.match(r.out, /newer Memtry.*update/); assert.ok(!fs.existsSync(c.brain));
});

test('a brain that is here is asked about, kept beside the new one, and the agents stay connected', () => {
  const a = filled(); a.m('backup', 'kite.gz');
  const b = computer(); b.m('--yes'); b.m('remember', 'The boat is painted green'); assert.match(b.m().out, /Connected: Claude Code/);
  const before = tree(b.brain), no = b.m('restore-backup', path.join(a.dir, 'kite.gz')); assert.equal(no.rc, 1); assert.match(no.out, /--yes/); assert.equal(tree(b.brain), before);
  const yes = b.m('restore-backup', path.join(a.dir, 'kite.gz'), '--yes'); assert.equal(yes.rc, 0, yes.out);
  const aside = /kept at (\S+)\./.exec(yes.out)[1].replace('~', b.home); assert.match(fs.readFileSync(path.join(aside, 'repos/you/context.md'), 'utf8'), /boat is painted green/);
  assert.match(b.m('recall', 'what are the tails made of').out, /paper/); assert.doesNotMatch(b.m('show', 'you').out, /boat/);
  assert.match(b.m().out, /Connected: Claude Code/); assert.equal(b.m('doctor').rc, 0, b.m('doctor').out);
  assert.equal(b.m('disconnect', '--yes').rc, 0); assert.ok(!fs.existsSync(path.join(b.home, '.claude', 'settings.json')) || !/memtry/.test(fs.readFileSync(path.join(b.home, '.claude', 'settings.json'), 'utf8')));
});

test('an existing file is not written over without a yes, and there must be a brain', () => {
  const a = filled(); fs.writeFileSync(path.join(a.dir, 'mine.gz'), 'precious');
  assert.equal(a.m('backup', 'mine.gz').rc, 1); assert.equal(fs.readFileSync(path.join(a.dir, 'mine.gz'), 'utf8'), 'precious');
  assert.equal(a.m('backup', 'mine.gz', '--yes').rc, 0); assert.notEqual(fs.readFileSync(path.join(a.dir, 'mine.gz'), 'utf8'), 'precious');
  const c = computer(), r = c.m('backup'); assert.equal(r.rc, 1); assert.match(r.out, /no brain/); assert.ok(!fs.existsSync(c.brain)); assert.deepEqual(fs.readdirSync(c.dir), []);
});
