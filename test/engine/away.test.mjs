// The person is told when the brain last left this computer; with a sync address it leaves by itself; the history stays, and help says so.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { base, bin } from './util.mjs';

let n = 0;
function computer(more = {}) {
  const home = path.join(base, `aw${++n}`), dir = path.join(home, 'work');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEMTRY_HOME: path.join(home, '.memtry'), NO_COLOR: '1', MEMTRY_NO_AUTOSYNC: '1', ...more };
  for (const k of Object.keys(env)) if (env[k] === undefined) delete env[k];
  const m = (...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd: dir, env, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
  return { home, dir, m, brain: env.MEMTRY_HOME };
}
const bare = () => { const d = path.join(base, `bare${++n}.git`); assert.equal(spawnSync('git', ['init', '--quiet', '--bare', d]).status, 0); return d; };
const inBare = (d, f) => { const r = spawnSync('git', ['--git-dir', d, 'show', `HEAD:${f}`], { encoding: 'utf8' }); return r.status === 0 ? r.stdout : spawnSync('git', ['--git-dir', d, 'show', `main:${f}`], { encoding: 'utf8' }).stdout; };
const until = async (fn, ms = 30_000) => { for (const t = Date.now(); Date.now() - t < ms;) { if (fn()) return true; await new Promise((ok) => setTimeout(ok, 200)); } return false; };
const ids = (out) => [...out.matchAll(/^\s+([0-9a-f]{10}) /gm)].map((x) => x[1]);

test('status and doctor say when the brain last left this computer', () => {
  const c = computer(); c.m('--yes'); c.m('remember', 'Tails are always paper');
  for (const r of [c.m(), c.m('doctor')]) assert.match(r.out, /Never synced, never backed up: a dead disk loses everything\. Run (?:memtry|npx \S+) backup or (?:memtry|npx \S+) sync/);
  assert.equal(c.m('doctor').rc, 0); // worth a look, but nothing is broken
  c.m('backup'); for (const r of [c.m(), c.m('doctor')]) { assert.match(r.out, /Last backed up today \(~\/work\/memtry-backup-/); assert.doesNotMatch(r.out, /Never synced/); }
  const b = JSON.parse(fs.readFileSync(path.join(c.brain, 'state/backup.json'), 'utf8')); b.at = new Date(Date.now() - 40 * 864e5).toISOString(); fs.writeFileSync(path.join(c.brain, 'state/backup.json'), JSON.stringify(b));
  assert.match(c.m().out, /Last backed up 40 days ago .*\. \d+ changes? since then (?:is|are) only on this disk: run (?:memtry|npx \S+) backup/);
  assert.equal(c.m('sync', bare(), '--yes').rc, 0); assert.match(c.m().out, /Last synced today, last backed up 40 days ago/); assert.match(c.m('doctor').out, /✓ Last synced today/);
});

test('with a sync address a change leaves by itself, and the write does not wait for it', async () => {
  const c = computer({ MEMTRY_NO_AUTOSYNC: undefined, MEMTRY_SYNC_DELAY: '300' }), d = bare(); c.m('--yes');
  const first = c.m('sync', d, '--yes'); assert.equal(first.rc, 0, first.out); assert.match(first.out, /syncs by itself/);
  for (const t of ['Tails are always paper', 'Frames are cut from spruce', 'The shop opens at nine']) assert.match(c.m('remember', t).out, /Saved\./);
  assert.ok(await until(() => /opens at nine/.test(inBare(d, 'repos/you/context.md'))), 'the notes reached the repo'); assert.match(inBare(d, 'repos/you/context.md'), /paper[\s\S]*spruce/);
  assert.ok(await until(() => !fs.existsSync(path.join(c.brain, 'state/sync-runner')))); assert.ok(!fs.existsSync(path.join(c.brain, 'state/sync-error.json')));
  // only when asked
  assert.match(c.m('sync', '--manual').out, /only when you run/); c.m('remember', 'Glue is in the blue tin'); await new Promise((ok) => setTimeout(ok, 2500));
  assert.doesNotMatch(inBare(d, 'repos/you/context.md'), /blue tin/); assert.match(c.m().out, /1 change not sent yet/);
  assert.match(c.m('sync', '--auto').out, /by itself again/);
  // a failure is quiet, and doctor shows it
  fs.renameSync(d, d + '.gone');
  const r = c.m('remember', 'Paper comes from the mill'); assert.equal(r.rc, 0); assert.match(r.out, /^Saved\. you \[\w+\]\n$/);
  assert.ok(await until(() => fs.existsSync(path.join(c.brain, 'state/sync-error.json'))), 'the failure was written down');
  const doc = c.m('doctor'); assert.equal(doc.rc, 1); assert.match(doc.out, /Syncing by itself has failed 1 time since \d{4}-\d\d-\d\d: .*Run (?:memtry|npx \S+) sync to see it/); assert.match(c.m().out, /! Last synced today.*has failed/);
  fs.renameSync(d + '.gone', d); assert.equal(c.m('sync').rc, 0); assert.equal(c.m('doctor').rc, 0, c.m('doctor').out); assert.match(inBare(d, 'repos/you/context.md'), /mill/);
});

test('the history stays on its own computer, and what a sync brings in can be taken back as one change', () => {
  const a = computer(), b = computer(), d = bare(); a.m('--yes'); b.m('--yes');
  a.m('remember', 'Tails are always paper'); a.m('remember', 'Frames are cut from spruce');
  const mine = ids(a.m('log').out); assert.equal(a.m('sync', d, '--yes').rc, 0);
  const all = spawnSync('git', ['--git-dir', d, 'log', '--all', '--name-only', '--format='], { encoding: 'utf8' }).stdout; assert.match(all, /repos\/you\/context\.md/); assert.doesNotMatch(all, /history|log\.jsonl|inbox|vault/);
  assert.equal(b.m('sync', d, '--yes').rc, 0); assert.match(b.m('show', 'you').out, /spruce/);
  const there = ids(b.m('log', '--limit', '50').out); for (const id of mine) assert.ok(!there.includes(id), id);
  assert.match(b.m('log').out, new RegExp(`${there[0]} .* sync `)); assert.match(b.m('undo', there[0]).out, /Taken back/); assert.doesNotMatch(b.m('show', 'you').out, /spruce|paper/);
  assert.match(a.m('sync', '--help').out, /history, inbox and vault stay here/);
});
