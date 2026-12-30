import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { base, bin } from './util.mjs';

let n = 0;
/** A computer of its own: HOME, a project folder and no brain. */
function computer() {
  const home = path.join(base, `home${++n}`), dir = path.join(home, 'work', 'kite');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEMTRY_HOME: path.join(home, '.memtry'), NO_COLOR: '1' };
  const m = (...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd: dir, env, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
  return { home, dir, m, brain: env.MEMTRY_HOME };
}
const files = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath ?? e.path, e.name))).filter((f) => !f.startsWith('.memtry'));

test('without a yes, nothing is touched', () => {
  const c = computer(), r = c.m();
  assert.equal(r.rc, 1); assert.match(r.out, /--yes/); assert.ok(!fs.existsSync(c.brain)); assert.deepEqual(files(c.home), []);
});

test('set up, use, take a change back, disconnect', () => {
  const c = computer();
  const r = c.m('--yes'); assert.equal(r.rc, 0, r.out); assert.match(r.out, /Claude Code is connected/); assert.ok(fs.existsSync(path.join(c.brain, 'app/bin/memtry.mjs')));
  assert.match(c.m().out, /Connected: .*Claude Code/);
  assert.match(c.m('remember', 'Tails are always paper').out, /Saved\./); assert.match(c.m('recall', 'what are the tails made of').out, /paper/); assert.match(c.m('recall', 'write a haiku about rain').out, /told nothing/);
  const id = /(?:memtry|get) undo (\w+)/.exec(c.m('log').out)[1]; assert.match(c.m('diff', id).out, /\+ - Tails are always paper/); assert.match(c.m('undo', id).out, /Taken back/); assert.doesNotMatch(c.m('show', 'you').out, /paper/);
  const h = spawnSync(process.execPath, [path.join(c.brain, 'app/bin/memtry.mjs'), 'version'], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: c.home } }); assert.match(h.stdout, /^\d+\.\d+\.\d+/);
  assert.equal(c.m('doctor').rc, 0); assert.equal(c.m('disconnect', '--yes').rc, 0); assert.deepEqual(files(c.home), []); assert.ok(fs.existsSync(path.join(c.brain, 'repos/you/repo.json')));
});

test('the copy inside a brain serves that brain, also when it lives elsewhere', () => {
  const c = computer(); c.m('--yes'); c.m('remember', 'Tails are always paper');
  const far = path.join(c.home, 'elsewhere'); fs.renameSync(c.brain, far);
  const r = spawnSync(process.execPath, [path.join(far, 'app/bin/memtry.mjs'), 'recall', 'what are the tails made of'], { encoding: 'utf8', env: { PATH: process.env.PATH, HOME: c.home, NO_COLOR: '1' } });
  assert.match(r.stdout, /paper/); assert.ok(!fs.existsSync(c.brain));
});

test('mistakes get a plain answer', () => {
  const c = computer(); c.m('--yes');
  assert.match(c.m('remembr', 'x').out, /Did you mean: (?:memtry|npx \S+) remember/); assert.equal(c.m('remembr').rc, 2);
  for (const a of [['show', 'nothing-like-this'], ['diff', 'zzz'], ['undo', 'zzz'], ['restore'], ['import', 'none.md'], ['connect', 'nobody'], ['forget'], ['recall'], ['inbox', 'maybe', 'x'], ['add', 'http://x.example/a.md'], ['share', 'you'], ['sync'], ['run', '--with', 'NOPE', '--', 'env']]) { const r = c.m(...a); assert.ok(r.rc > 0, a.join(' ')); assert.doesNotMatch(r.out, /\bat .*\.mjs|TypeError|undefined/, a.join(' ')); }
  const leak = c.m('vault', 'add', 'KEY', 'some-value-here'); assert.equal(leak.rc, 1); assert.match(leak.out, /shell history/);
});

test('a pack leaves without private parts, and arrives borrowed and silent', () => {
  const a = computer(); a.m('--yes');
  const env = a.brain, ctx = (p) => fs.readFileSync(path.join(env, p), 'utf8');
  fs.mkdirSync(path.join(env, 'repos/kite'), { recursive: true }); fs.writeFileSync(path.join(env, 'repos/kite/repo.json'), JSON.stringify({ slug: 'kite', name: 'Kite', kind: 'project', about: 'How to build a kite', paths: [a.dir] }));
  for (const t of ['The kite tail is six times as long as the body', 'Use spruce for the kite frame', 'Mail zoya@example.com about spruce', `The drawings are in ${a.home}/drawings`, 'Call +91 98765 01234 for glue']) assert.equal(a.m('remember', t, '--repo', 'kite').rc, 0);
  assert.equal(a.m('share', 'kite').rc, 1); assert.ok(!fs.existsSync(path.join(a.dir, 'kite.memtry.md')));
  const r = a.m('share', 'kite', '--yes'); assert.equal(r.rc, 0, r.out); assert.match(r.out, /Left out 3 things/);
  const f = path.join(a.dir, 'kite.memtry.md'), t = fs.readFileSync(f, 'utf8'); assert.match(t, /spruce for the kite frame/); assert.doesNotMatch(t, /zoya|98765|drawings|m:\w{6}/); assert.ok(!t.includes(a.home));
  const b = computer(); b.m('--yes'); assert.equal(b.m('add', f).rc, 1);
  assert.equal(b.m('add', f, '--yes').rc, 0); assert.match(b.m('recall', 'which wood for the kite frame').out, /told nothing/); assert.match(b.m('recall', 'which wood for the kite frame', '--repo', 'kite').out, /spruce[\s\S]*borrowed|borrowed[\s\S]*spruce/);
  assert.equal(b.m('allow', 'kite').rc, 0); assert.match(b.m('recall', 'which wood for the kite frame').out, /borrowed/);
  assert.notEqual(b.m('remember', 'Use balsa', '--repo', 'kite').out.includes('Saved.'), true);
  assert.equal(b.m('add', f, '--yes').rc, 0); assert.equal((b.m('repos').out.match(/Kite/g) ?? []).length, 1); void ctx;
});
