// Taking Memtry off a computer: agents get their settings back, the brain is set aside and never silently deleted,
// and a hook that outlives a deleted brain folder stays quiet.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { base, bin } from './util.mjs';
import { talk } from '../scan/talk.mjs';

let n = 0;
function computer() {
  const home = path.join(base, `un${++n}`), dir = path.join(home, 'work');
  fs.mkdirSync(path.join(home, '.claude'), { recursive: true }); fs.mkdirSync(dir, { recursive: true });
  const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEMTRY_HOME: path.join(home, '.memtry'), NO_COLOR: '1', MEMTRY_NO_AUTOSYNC: '1' };
  const m = (...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd: dir, env, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
  return { home, dir, m, env, brain: env.MEMTRY_HOME };
}
const files = (d) => fs.readdirSync(d, { recursive: true, withFileTypes: true }).filter((e) => e.isFile()).map((e) => path.relative(d, path.join(e.parentPath ?? e.path, e.name)));
const outside = (c) => files(c.home).filter((f) => !f.startsWith('.memtry'));

test('uninstall puts every agent back, sets the brain aside and names the last step', () => {
  const c = computer(); assert.equal(c.m('--yes').rc, 0); c.m('remember', 'Tails are always paper'); assert.ok(outside(c).length > 0);
  const no = c.m('uninstall'); assert.equal(no.rc, 1); assert.match(no.out, /Disconnect .*Claude Code/); assert.match(no.out, /Nothing was changed\. Add --yes/); assert.ok(fs.existsSync(path.join(c.brain, 'repos/you/context.md'))); assert.ok(outside(c).length > 0);
  const r = c.m('uninstall', '--yes'); assert.equal(r.rc, 0, r.out); assert.match(r.out, /Claude Code is disconnected/); assert.match(r.out, /npm uninstall -g memtry/);
  assert.deepEqual(outside(c), []); assert.ok(!fs.existsSync(c.brain));
  const aside = fs.readdirSync(c.home).filter((f) => f.startsWith('.memtry')); assert.equal(aside.length, 1); assert.match(aside[0], /^\.memtry\.removed-\d{4}-\d\d-\d\d$/); assert.ok(r.out.includes(`~/${aside[0]}`));
  assert.match(fs.readFileSync(path.join(c.home, aside[0], 'repos/you/context.md'), 'utf8'), /Tails are always paper/);
  const again = c.m('uninstall', '--yes'); assert.equal(again.rc, 0); assert.match(again.out, /nothing to take out/); assert.ok(!fs.existsSync(c.brain));
});

test('--keep leaves the brain where it is, readable, with no program in it', () => {
  const c = computer(); c.m('--yes'); c.m('remember', 'Tails are always paper');
  const r = c.m('uninstall', '--yes', '--keep'); assert.equal(r.rc, 0, r.out); assert.match(r.out, /Your brain stays in ~\/\.memtry/);
  assert.deepEqual(outside(c), []); assert.ok(!fs.existsSync(path.join(c.brain, 'app'))); assert.match(fs.readFileSync(path.join(c.brain, 'repos/you/context.md'), 'utf8'), /paper/);
  assert.deepEqual(fs.readdirSync(c.home).filter((f) => f.startsWith('.memtry')), ['.memtry']);
});

test('a hook whose brain folder was deleted says nothing and ends well', () => {
  const c = computer(); c.m('--yes'); c.m('remember', 'Tails are always paper, never cloth');
  const cmd = JSON.parse(fs.readFileSync(path.join(c.home, '.claude/settings.json'), 'utf8')).hooks.UserPromptSubmit[0].hooks[0].command;
  const run = () => spawnSync('/bin/sh', ['-c', cmd], { cwd: c.dir, env: { PATH: process.env.PATH, HOME: c.home }, encoding: 'utf8', input: JSON.stringify({ session_id: 's1', cwd: c.dir, prompt: 'what are the tails made of?' }), timeout: 30_000 });
  const live = run(); assert.equal(live.status, 0, live.stderr); assert.match(live.stdout, /paper/);
  fs.rmSync(c.brain, { recursive: true, force: true }); // what the privacy page used to suggest
  const dead = run(); assert.equal(dead.status, 0); assert.equal(dead.stdout, ''); assert.equal(dead.stderr, ''); assert.ok(!fs.existsSync(c.brain));
});

test('hooks from before this version still work, and doctor says how to get the newer ones without calling it a fault', () => {
  const c = computer(); c.m('--yes'); c.m('remember', 'Tails are always paper, never cloth');
  const f = path.join(c.home, '.claude/settings.json'), now = fs.readFileSync(f, 'utf8'), old = now.replace(/ -e \\"import\(require\('url'\)\.pathToFileURL\(process\.argv\[1\]\)\)\.catch\(Boolean\)\\"/g, '');
  assert.notEqual(old, now); assert.doesNotMatch(old, /pathToFileURL/); fs.writeFileSync(f, old); // as 2.1.0 wrote them
  const cmd = JSON.parse(old).hooks.UserPromptSubmit[0].hooks[0].command, r = spawnSync('/bin/sh', ['-c', cmd], { cwd: c.dir, env: { PATH: process.env.PATH, HOME: c.home }, encoding: 'utf8', input: JSON.stringify({ session_id: 's2', cwd: c.dir, prompt: 'what are the tails made of?' }) });
  assert.equal(r.status, 0); assert.match(r.stdout, /paper/); assert.match(c.m().out, /Connected: .*Claude Code/);
  const d = c.m('doctor'); assert.equal(d.rc, 0, d.out); assert.match(d.out, /✓ Claude Code is connected/); assert.match(d.out, /! Claude Code still has the hooks of an older Memtry\. They work\..*connect claude/);
  assert.equal(c.m('connect', 'claude', '--yes').rc, 0); assert.equal(fs.readFileSync(f, 'utf8'), now); assert.doesNotMatch(c.m('doctor').out, /older Memtry/);
  assert.equal(c.m('uninstall', '--yes').rc, 0); assert.deepEqual(outside(c), []);
});

test('at the keyboard: the brain is deleted only for the whole word, kept for k, set aside for Enter', async () => {
  const person = () => { const c = computer(); fs.writeFileSync(path.join(c.home, '.claude/settings.json'), '{}'); const env = { HOME: c.home, USERPROFILE: c.home, MEMTRY_HOME: c.brain, MEMTRY_NO_AUTOSYNC: '1' }; assert.equal(spawnSync(process.execPath, [bin, '--yes'], { cwd: c.dir, env: { ...c.env, MEMTRY_AGENTS_BY_FILES: '1' }, encoding: 'utf8', input: '' }).status, 0); c.m('remember', 'Tails are always paper'); return { ...c, say: (answers) => talk(['uninstall'], answers, { cwd: c.dir, env }) }; };
  const left = (c) => fs.readdirSync(c.home).filter((f) => f.startsWith('.memtry')), clean = (c) => assert.doesNotMatch(fs.readFileSync(path.join(c.home, '.claude/settings.json'), 'utf8'), /memtry/);
  const no = person(), a = await no.say(['n']); assert.equal(a.rc, 1); assert.match(a.out, /Nothing was changed\./); assert.match(fs.readFileSync(path.join(no.home, '.claude/settings.json'), 'utf8'), /memtry/); assert.deepEqual(left(no), ['.memtry']);
  const keep = person(), b = await keep.say(['y', 'what', 'k']); assert.equal(b.rc, 0, b.out); assert.match(b.out, /Press Enter, or type k, or the whole word delete/); assert.match(b.out, /Your brain stays in/); clean(keep); assert.deepEqual(left(keep), ['.memtry']); assert.ok(fs.existsSync(path.join(keep.brain, 'repos/you/context.md')));
  const shout = person(), c = await shout.say(['y', 'DELETE', 'yes']); assert.equal(c.rc, 0, c.out); clean(shout); assert.deepEqual(left(shout), ['.memtry']); assert.ok(fs.existsSync(path.join(shout.brain, 'repos/you/context.md'))); // not the word, and then nobody answers: it stays
  const aside = person(), d = await aside.say(['y', '']); assert.equal(d.rc, 0, d.out); clean(aside); assert.equal(left(aside).length, 1); assert.match(left(aside)[0], /^\.memtry\.removed-/); assert.match(d.out, /set aside at ~\/\.memtry\.removed-/);
  const gone = person(), e = await gone.say(['y', 'delete']); assert.equal(e.rc, 0, e.out); assert.match(e.out, /~\/\.memtry is deleted/); clean(gone); assert.deepEqual(left(gone), []);
});
