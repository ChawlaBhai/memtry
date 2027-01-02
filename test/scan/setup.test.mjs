// Setting up as a person does it: picking agents, stopping halfway, coming back, and answering what was heard.
import { RUN } from '../../src/origin.mjs';
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { tempHome, put, lines } from './help.mjs';
import { talk, CTRL_C } from './talk.mjs';
const esc = RUN.replace(/[.?*+^$()|[\]\\]/g, '\\$&');

const BASE = tempHome(), BIN = fileURLToPath(new URL('../../bin/memtry.mjs', import.meta.url));
let k = 0;
const SKIP = ['', '', '', '', '']; // the five questions
const LATER = ''; // connect agents that come later by themselves? Enter means no
function person({ chats = true } = {}) {
  const home = path.join(BASE, `p${++k}`), h = (...p) => path.join(home, ...p), env = { HOME: home, USERPROFILE: home, MEMTRY_HOME: h('.memtry') };
  put(h('.claude/settings.json'), '{}\n'); put(h('.cursor/mcp.json'), '{}\n'); put(h('.kiro/settings/mcp.json'), '{}\n');
  if (chats) {
    put(h('work/kestrel/package.json'), '{"name":"kestrel"}'); put(h('work/kestrel/README.md'), '# Kestrel\n\nBooking for kite schools\n');
    [['2026-12-10', 'We are building Kestrel, a booking app for kite schools', 'Always use pnpm in this project, never npm'], ['2026-12-14', 'We decided to use Postgres instead of MySQL because we need row level security', 'Make the header sticky'], ['2026-12-18', 'The launch is on 15 January 2027, so the payment page has to be ready by then', 'Write the empty state for the calendar']]
      .forEach(([day, ...said], i) => put(h('.claude/projects/-work-kestrel', `aaaaaaaa-0000-0000-0000-00000000000${i}.jsonl`), lines(...said.map((t, j) => ({ type: 'user', uuid: `${i}${j}`, sessionId: `s${i}`, cwd: h('work/kestrel'), timestamp: `${day}T10:0${j}:00Z`, userType: 'external', message: { role: 'user', content: t } })))));
  }
  const run = (args, answers, more = {}) => talk(args, answers, { cwd: home, env: { ...env, ...more } });
  const m = (...a) => { const r = spawnSync(process.execPath, [BIN, ...a], { cwd: home, env: { PATH: process.env.PATH, MEMTRY_AGENTS_BY_FILES: '1', NO_COLOR: '1', ...env }, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
  const has = (f) => fs.existsSync(h(f)) && fs.readFileSync(h(f), 'utf8').includes('memtry');
  return { home, h, env, run, m, has };
}

test('pick some agents, say no to the chats, come back for the rest', async () => {
  const p = person();
  const a = await p.run([], ['9', '1 3', 'n']);
  assert.equal(a.rc, 0, a.out); assert.match(a.out, /numbers from 1 to 3/); assert.match(a.out, /Not connected: Cursor\. Any time: .*(?:memtry|memtry-cli) connect cursor/);
  assert.ok(p.has('.claude.json') && p.has('.kiro/settings/mcp.json') && !p.has('.cursor/mcp.json'));
  const skip = await p.run([], ['']); assert.match(skip.out, /Not done yet: connect Cursor, and find your projects in 3 old chats/); assert.equal(skip.asked, 1);
  const b = await p.run([], ['y', 'y', 'y', ...SKIP, 'y', 'n', 'n', 'y', '']);
  assert.match(b.out, /Cursor is connected/); assert.match(b.out, /1 project, /); assert.ok(p.has('.cursor/mcp.json'));
  assert.match(b.out, /Your agent does the rest:.*type \/memtry-onboarding/);
  assert.doesNotMatch((await p.run([], [])).out, /Not done yet/);
});

test('Ctrl+C says what is done, and the next run goes on from there', async () => {
  const p = person();
  const a = await p.run([], [CTRL_C]); assert.equal(a.rc, 130); assert.match(a.out, /Stopped\. Nothing was changed\./); assert.ok(!p.has('.claude.json'));
  const b = await p.run([], ['1', CTRL_C]); assert.equal(b.rc, 130); assert.match(b.out, /Done so far: Claude Code is connected\. Run .*(?:memtry|memtry-cli) again for the rest/); assert.ok(p.has('.claude.json'));
  const c = await p.run([], ['n', 'y', ...SKIP, 'y', 'n', CTRL_C]); assert.match(c.out, /Connected already: Claude Code/); assert.match(c.out, /Done so far: 1 project from your chats/);
  assert.match(p.m('inbox').out, /pnpm|Postgres|15 January/);
});

test('the first scan offers what the person laid down, and a yes makes it known', async () => {
  const p = person();
  const a = await p.run(['setup', '--agents', 'claude'], ['', LATER, '', ...SKIP, '', 'n', 'y', 'y', 'y']);
  for (const t of ['Always use pnpm', 'We decided to use Postgres', 'The launch is on 15 January 2027']) assert.ok(a.out.includes(t), t);
  assert.doesNotMatch(a.out, /Make the header sticky"?\s.*Save it/); assert.equal((a.out.match(/ {2}Saved\./g) ?? []).length, 3, a.out);
  const s = p.m('show', 'kestrel').out; assert.match(s, /never npm/); assert.match(s, /Postgres/); assert.match(s, /15 January/);
  const q = person(); assert.match(q.m('--yes').out, /3 things you laid down in old chats wait for your yes: .*(?:memtry|memtry-cli) inbox/);
});

test('without an agent the terminal asks the same five questions, before it reads', async () => {
  const p = person(); put(p.h('work/secret-client/README.md'), '# Client\n\nPrivate.\n'); put(p.h('work/secret-client/package.json'), '{"name":"secret-client"}');
  const a = await p.run(['setup', '--agents', 'claude'], ['', LATER, '', 'Noor builds booking apps.', 'Short answers.', '', 'Never deploy without asking Noor.', 'the folder ~/work/secret-client', '', 'n', '', '', '']);
  assert.match(a.out, /What is never opened: \.env/); assert.ok(a.out.indexOf('Five short questions') < a.out.indexOf('Read 3 chats'), a.out); assert.match(a.out, /~\/work/);
  const you = p.m('show', 'you').out; assert.match(you, /Noor builds booking apps/); assert.match(you, /Never deploy without asking/); assert.doesNotMatch(you, /secret-client/); assert.doesNotMatch(p.m('repos').out, /secret/i);
  assert.match(p.m('onboarding').out, /Nothing was read yet: type \/memtry-onboarding/); assert.doesNotMatch(p.m('scan', '--yes').out, /Five short/);
});

test('inbox: only a real answer counts', async () => {
  const p = person({ chats: false }); p.m('--yes');
  p.m('remember', 'The price is 5 dollars a month', '--repo', 'you'); const c = p.m('remember', 'The price is 9 dollars a month', '--repo', 'you'); assert.match(c.out, /disagrees/, c.out);
  const facts = () => { const o = p.m('show', 'you').out; return ['5 dollars', '9 dollars', 'skip', 'dunno', '7 dollars'].filter((x) => o.includes(x)); };
  const a = await p.run(['inbox'], ['skip', 'y', '3', 'dunno', '']); assert.equal((a.out.match(/not one of the answers/g) ?? []).length, 4); assert.deepEqual(facts(), ['5 dollars', '9 dollars']);
  await p.run(['inbox'], ['w', 'The price is 7 dollars a month', 'n']); assert.deepEqual(facts(), ['5 dollars', '9 dollars'], 'own words count only after a yes');
  const w = await p.run(['inbox'], ['w', 'The price is 7 dollars a month', 'y']); assert.match(w.out, /"The price is 7 dollars a month"/); assert.deepEqual(facts(), ['7 dollars']);
});

test('typos are told, never acted on', () => {
  const p = person({ chats: false }); p.m('--yes'); const repos = () => fs.readdirSync(p.h('.memtry/repos')).sort(), before = repos();
  const no = (re, ...a) => { const r = p.m(...a); assert.equal(r.rc, 1, a.join(' ')); assert.match(r.out, re, a.join(' ')); assert.doesNotMatch(r.out, /undefined|ERR_|at .*\.mjs/); };
  no(/no repo called "nope".*--new/, 'remember', 'The site runs on port 4000', '--repo', 'nope'); no(/Did you mean --repo/, 'remember', 'The site runs on port 4000', '--reop', 'you');
  no(/too little/, 'remember', '?'); no(/too little/, 'remember', 'ok'); no(/needs something after it/, 'remember', 'The site runs on port 4000', '--repo'); no(/twice/, 'recall', 'the port', '--repo', 'you', '--repo', 'you');
  no(/not a port/, 'open', '--port=abc'); no(/not a port/, 'open', '--port', '99999'); no(/Say which change: .*(?:memtry|memtry-cli) diff/, 'diff'); no(/not a number/, 'log', '--limit', 'many');
  assert.deepEqual(repos(), before); assert.doesNotMatch(p.m('show', 'you').out, /4000/);
  assert.equal(p.m('remember', 'The site runs on port 4000', '--repo', 'nope', '--new').rc, 0); assert.ok(repos().includes('nope')); no(/Did you mean nope/, 'show', 'nopee');
});

test('commands are printed the way they work here', async () => {
  const p = person({ chats: false }), npx = path.join(p.home, '_npx/abc/node_modules/.bin'), real = path.join(p.home, 'bin'), old = path.join(p.home, 'old');
  const at = (dir, v) => { put(path.join(dir, 'pkg/package.json'), JSON.stringify({ version: v })); put(path.join(dir, 'pkg/bin/memtry.mjs'), '', 0o755); fs.symlinkSync(path.join(dir, 'pkg/bin/memtry.mjs'), path.join(dir, 'memtry')); };
  for (const [d, v] of [[npx, '2.0.0'], [real, '2.1.0'], [old, '1.4.0']]) at(d, v);
  const say = (PATH) => { const r = spawnSync(process.execPath, ['--input-type=module', '-e', `const u = await import(${JSON.stringify(pathToFileURL(path.dirname(path.dirname(BIN)) + '/src/ui.mjs').href)}); console.log(u.command('open') + '|' + u.command() + '|' + u.commands('Run memtry log, or npx memtry. See ~/.memtry and memtry.md.'))`], { env: { PATH }, encoding: 'utf8' }); return r.stdout.trim(); };
  assert.equal(say('/usr/bin:/bin'), `${RUN} open|${RUN}|Run ${RUN} log, or npx memtry. See ~/.memtry and memtry.md.`);
  assert.match(say(npx + ':/usr/bin'), new RegExp(`^${esc} open`)); assert.match(say(old), new RegExp(`^${esc} open`), 'version 1 has no such command');
  assert.equal(say(real), 'memtry open|memtry|Run memtry log, or npx memtry. See ~/.memtry and memtry.md.');
  assert.match((await p.run([], ['n'], { PATH: npx + ':/usr/bin:/bin' })).out, new RegExp(`Next: ${esc} open`)); assert.match((await p.run(['setup'], ['n'], { PATH: `${real}:/usr/bin:/bin` })).out, /Next: memtry open/);
});

test('show and inbox print no escape codes, whatever a file says', () => {
  const p = person({ chats: false }); p.m('--yes');
  fs.appendFileSync(p.h('.memtry/repos/you/context.md'), '\n- Tea is green <!-- m:abc123 by:evil%1B]0;owned%07%1B[31m%0Afake at:2026-01-01%1B[2J src:said -->\n');
  fs.writeFileSync(p.h('.memtry/inbox.jsonl'), JSON.stringify({ id: 'iabcdef', text: 'Coffee is black\x1b[31m', repo: 'you\x1b[2J', by: 'x\x1b]0;t\x07', at: '2026-01-01\x1b[5m', kind: 'fact', src: 'said' }) + '\n');
  for (const a of [['show', 'you'], ['inbox'], ['log'], []]) { const { out } = p.m(...a); assert.doesNotMatch(out, /[\x00-\x08\x0b-\x1f\x7f-\x9f]/, a.join()); }
  assert.match(p.m('show', 'you').out, /Tea is green/); assert.match(p.m('inbox').out, /Coffee is black/);
});

test('the key to the dashboard is in no program\'s arguments', { skip: process.platform !== 'darwin' }, async (t) => {
  const p = person({ chats: false }); p.m('--yes'); const bin = p.h('fake'), log = p.h('log');
  for (const c of ['osascript', 'open']) put(path.join(bin, c), `#!/bin/sh\necho "${c} args: $*" >> ${log}\necho "in: $(cat)" >> ${log}\n`, 0o755);
  const c = spawn(process.execPath, [BIN, 'open', '--port', String(20000 + (process.pid % 20000))], { env: { PATH: `${bin}:/usr/bin:/bin`, ...p.env } });
  t.after(() => c.kill('SIGKILL'));
  let out = ''; await new Promise((ok) => c.stdout.on('data', (d) => { out += d; if (/Ctrl\+C/.test(out)) ok(); }));
  const l = fs.readFileSync(log, 'utf8'), args = l.split('\n').filter((x) => / args: /.test(x)).join();
  assert.doesNotMatch(args, /http|t=/); assert.match(l, /in: open location "http:\/\/127\.0\.0\.1:\d+\/[#?]t=/); assert.doesNotMatch(l, /^open args/m);
  c.kill('SIGINT'); await new Promise((ok) => c.on('close', ok));
});
