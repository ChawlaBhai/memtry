// A brain from a newer Memtry is only read. Damage to the brain's own files is said out loud. The person hears how old this Memtry is.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { base, bin } from './util.mjs';

let n = 0;
function computer(more = {}) {
  const home = path.join(base, `gd${++n}`), dir = path.join(home, 'work');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEMTRY_HOME: path.join(home, '.memtry'), NO_COLOR: '1', MEMTRY_NO_AUTOSYNC: '1', ...more };
  const m = (...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd: dir, env, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
  const later = (...a) => new Promise((ok) => { const c = spawn(process.execPath, [bin, ...a], { cwd: dir, env, stdio: ['ignore', 'pipe', 'pipe'] }); let out = ''; c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { out += d; }); c.on('close', (rc) => ok({ rc, out })); });
  return { home, dir, m, later, env, brain: env.MEMTRY_HOME };
}
const sha = (b) => createHash('sha256').update(b).digest('hex');
/** The brain itself: notes, history, lists and settings. Not what this computer keeps beside it. */
const tree = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath ?? e.path, e.name))).filter((f) => !/^(app|connect|sync|state)\/|^index\.json$|^\.lock/.test(f)).sort().map((f) => `${f} ${sha(fs.readFileSync(path.join(d, f)))}`).join('\n');
const CMD = '(?:memtry|npx \\S+)';
const setFormat = (c, v) => { const f = path.join(c.brain, 'brain.json'), j = JSON.parse(fs.readFileSync(f, 'utf8')); j.version = v; fs.writeFileSync(f, JSON.stringify(j, null, 2)); };

test('a brain marked newer than this Memtry is read, and never written', () => {
  const c = computer(); c.m('--yes'); for (const t of ['Tails are always paper', 'Frames are cut from spruce']) c.m('remember', t);
  const id = /\[(\w{6})\]/.exec(c.m('show', 'you').out)[1], change = /undo (\w+)/.exec(c.m('log').out)[1];
  setFormat(c, 7); const before = tree(c.brain);
  for (const a of [['recall', 'what are the tails made of'], ['show', 'you'], ['repos'], ['log'], ['diff', change], ['copy', 'you', '--print'], ['backup', 'out.gz']]) { const r = c.m(...a); assert.equal(r.rc, 0, `${a.join(' ')}: ${r.out}`); }
  assert.match(c.m('recall', 'what are the tails made of').out, /paper/);
  const hook = spawnSync(process.execPath, [bin, 'hook', 'prompt', '--claude'], { cwd: c.dir, env: c.env, encoding: 'utf8', input: JSON.stringify({ session_id: 's7', cwd: c.dir, prompt: 'what are the tails made of?' }) }); assert.equal(hook.status, 0); assert.match(hook.stdout, /paper/);
  for (const a of [['remember', 'Glue is in the blue tin'], ['forget', id], ['undo', change], ['restore', change], ['private', 'you'], ['now', '--off'], ['sync', path.join(c.home, 'nowhere.git'), '--yes'], ['import', path.join(c.dir, 'out.gz')]]) { const r = c.m(...a); assert.equal(r.rc, 1, a.join(' ')); if (a[0] !== 'private' && a[0] !== 'import') assert.match(r.out, new RegExp(`newer Memtry.*Nothing was changed\\. Run ${CMD} update`), a.join(' ')); }
  fs.appendFileSync(path.join(c.brain, 'repos/you/context.md'), '- Typed in an editor\n'); const edited = tree(c.brain); c.m('log'); c.m('recall', 'editor'); assert.equal(tree(c.brain), edited);
  assert.equal(edited.split('\n').filter((l, i) => l !== before.split('\n')[i]).length, 1); // only the line typed by hand differs
  const d = c.m('doctor'); assert.equal(d.rc, 1); assert.match(d.out, new RegExp(`written by a newer Memtry.*Run ${CMD} update`)); assert.match(c.m().out, /written by a newer Memtry/);
  setFormat(c, 2); assert.match(c.m('remember', 'Glue is in the blue tin').out, /Saved\./);
});

test('a synced repo written by a newer Memtry is left alone', () => {
  const c = computer(), bare = path.join(base, `gd-bare${n}.git`), git = (...a) => { const r = spawnSync('git', a, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout.trim(); };
  git('init', '--quiet', '--bare', bare); c.m('--yes'); c.m('remember', 'Tails are always paper'); assert.equal(c.m('sync', bare, '--yes').rc, 0);
  const work = path.join(base, `gd-work${n}`); git('clone', '--quiet', '--branch', git('--git-dir', bare, 'branch', '--format=%(refname:short)').split('\n')[0], bare, work); assert.deepEqual(JSON.parse(fs.readFileSync(path.join(work, 'memtry.json'), 'utf8')), { format: 2 });
  fs.writeFileSync(path.join(work, 'memtry.json'), '{"format":9}\n'); fs.appendFileSync(path.join(work, 'repos/you/context.md'), '- Written in a way this Memtry does not know <!-- m:newone t:2027-01-01 by:you src:said kind:fact future:1 -->\n');
  git('-C', work, '-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '--quiet', '-am', 'newer'); git('-C', work, 'push', '--quiet', 'origin', 'HEAD');
  const head = git('--git-dir', bare, 'rev-parse', '--all'), before = tree(c.brain); c.m('remember', 'Frames are cut from spruce'); const mine = tree(c.brain);
  const r = c.m('sync'); assert.equal(r.rc, 1); assert.match(r.out, new RegExp(`other computer uses a newer Memtry.*Nothing was changed or sent\\. Run ${CMD} update`));
  assert.equal(git('--git-dir', bare, 'rev-parse', '--all'), head); assert.equal(tree(c.brain), mine); assert.notEqual(mine, before);
});

test('notes that leave a file outside Memtry are named, with the way back', () => {
  const c = computer(); c.m('--yes'); for (const t of ['Tails are always paper', 'Frames are cut from spruce', 'The shop opens at nine', 'Glue is kept in the blue tin', 'Paper comes from the mill']) c.m('remember', t);
  const f = path.join(c.brain, 'repos/you/context.md'), whole = fs.readFileSync(f, 'utf8'); assert.doesNotMatch(c.m().out, /outside Memtry/);
  fs.writeFileSync(f, whole.slice(0, whole.indexOf('- Frames'))); // an editor that saved the top of the file
  const s = c.m(), say = new RegExp(`4 notes left You outside Memtry on \\d{4}-\\d\\d-\\d\\d: ${CMD} restore (\\w{10}) brings them back`); assert.match(s.out, say); assert.match(c.m('doctor').out, say);
  assert.match(c.m('recall', 'where is the glue kept').out, /told nothing/);
  assert.match(c.m('restore', say.exec(s.out)[1]).out, /Brought back/); assert.match(c.m('recall', 'where is the glue kept').out, /blue tin/); assert.doesNotMatch(c.m().out, /outside Memtry/); assert.doesNotMatch(c.m('doctor').out, /outside Memtry/);
  // one note taken out by hand is an edit, not damage
  fs.writeFileSync(f, fs.readFileSync(f, 'utf8').replace(/^- Paper comes.*\n/m, '')); assert.doesNotMatch(c.m().out, /outside Memtry/);
  // when work went on after the loss, only what left comes back
  const now = fs.readFileSync(f, 'utf8'); fs.writeFileSync(f, now.slice(0, now.indexOf('- Frames'))); c.m('log'); c.m('remember', 'The till is in the back room');
  const again = new RegExp(`3 notes left You outside Memtry on \\S+: ${CMD} undo (\\w{10}) brings them back`), t = c.m(); assert.match(t.out, again);
  assert.match(c.m('undo', again.exec(t.out)[1]).out, /Taken back/); const all = c.m('show', 'you').out; for (const w of ['spruce', 'nine', 'blue tin', 'back room', 'paper']) assert.match(all, new RegExp(w)); assert.doesNotMatch(c.m().out, /outside Memtry/);
});

test('a settings file that cannot be read is kept, said, and the brain goes on', () => {
  const c = computer(); c.m('--yes'); c.m('remember', 'Tails are always paper');
  fs.writeFileSync(path.join(c.brain, 'brain.json'), '{"version": 2, "settings": {"budg');
  const s = c.m(), say = /The settings file was unreadable on \d{4}-\d\d-\d\d; the broken copy is kept at (~\/\.memtry\/brain\.broken-\d+\.json)/; assert.equal(s.rc, 0, s.out); assert.match(s.out, /1 memory in 1 repo/); assert.match(s.out, say); assert.match(c.m('doctor').out, say);
  const kept = say.exec(s.out)[1].replace('~', c.home); assert.equal(fs.readFileSync(kept, 'utf8'), '{"version": 2, "settings": {"budg'); assert.match(c.m('recall', 'what are the tails made of').out, /paper/);
  fs.unlinkSync(kept); assert.doesNotMatch(c.m().out, /settings file/);
  fs.unlinkSync(path.join(c.brain, 'brain.json')); const gone = c.m(); assert.equal(gone.rc, 0); assert.match(gone.out, /The settings file was missing on \d{4}-\d\d-\d\d/);
  const fresh = computer(); fresh.m('--yes'); assert.doesNotMatch(fresh.m().out + fresh.m('doctor').out, /settings file/);
});

test('update asks npm for memtry-cli', async () => {
  const mine = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')), asked = [];
  assert.equal(mine.name, 'memtry-cli'); assert.deepEqual(Object.keys(mine.bin), ['memtry'], 'npx memtry-cli runs the one command there is');
  const npm = http.createServer((q, r) => { asked.push(q.url); r.end(JSON.stringify({ version: mine.version })); });
  await new Promise((ok) => npm.listen(0, '127.0.0.1', ok));
  try {
    const c = computer({ npm_config_registry: `http://127.0.0.1:${npm.address().port}/` }); c.m('--yes');
    const r = await c.later('update'); assert.equal(r.rc, 0, r.out); assert.match(r.out, /You have the newest Memtry/); assert.deepEqual(asked, ['/memtry-cli/latest']);
  } finally { npm.close(); }
});

test('the installed version is shown with the day update last looked, and update checks the file it gets', async () => {
  const mine = JSON.parse(fs.readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).version, file = Buffer.from('not really a package');
  let answer = { version: mine }, asked = 0;
  const site = http.createServer((q, r) => { asked++; if (q.url === '/version.json') r.end(JSON.stringify(answer)); else if (/^\/get\/memtry-.*\.tgz$/.test(q.url)) r.end(file); else { r.statusCode = 404; r.end(); } });
  await new Promise((ok) => site.listen(0, '127.0.0.1', ok));
  try {
    const c = computer({ MEMTRY_SITE: `http://127.0.0.1:${site.address().port}` }); c.m('--yes'); c.m('remember', 'Tails are always paper');
    const v = mine.replaceAll('.', '\\.');
    for (const r of [c.m(), c.m('doctor')]) assert.match(r.out, new RegExp(`Memtry ${v}, never looked for a newer one`));
    c.m('recall', 'tails'); c.m('log'); c.m('backup'); assert.equal(asked, 0, 'nothing but update asks the site');
    const same = await c.later('update'); assert.equal(same.rc, 0, same.out); assert.match(same.out, /You have the newest Memtry/); assert.equal(asked, 1);
    for (const r of [c.m(), c.m('doctor')]) assert.match(r.out, new RegExp(`Memtry ${v}, checked for a newer one today`));
    const u = path.join(c.brain, 'state/update.json'), old = JSON.parse(fs.readFileSync(u, 'utf8')); old.at = new Date(Date.now() - 40 * 864e5).toISOString(); fs.writeFileSync(u, JSON.stringify(old));
    for (const r of [c.m(), c.m('doctor')]) assert.match(r.out, new RegExp(`Memtry ${v}, checked 40 days ago: run ${CMD} update`)); assert.equal(c.m('doctor').rc, 0);
    const app = () => fs.readFileSync(path.join(c.brain, 'app/package.json'), 'utf8'), was = app();
    answer = { version: '99.0.0', sha256: 'a'.repeat(64) }; const wrong = await c.later('update'); assert.equal(wrong.rc, 1); assert.match(wrong.out, /not the one the site names.*Nothing was installed/s); assert.equal(app(), was);
    assert.match(c.m().out, new RegExp(`Memtry 99\\.0\\.0 is out and this is ${v}: run ${CMD} update`));
    answer = { version: '99.0.0' }; const bare = await c.later('update'); assert.equal(bare.rc, 1); assert.match(bare.out, /names no SHA-256.*nothing was installed/); assert.equal(app(), was);
    assert.deepEqual(fs.readdirSync(c.home).filter((f) => /update/.test(f)), []);
  } finally { site.close(); }
});
