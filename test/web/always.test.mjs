// The view that is always there: started with the memory server, one at a time, outliving the agent, gone on `memtry stop`.
// Everything runs as real programs in a home of its own, and every one of them is stopped at the end.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const tmp = fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-always-')), brain = path.join(tmp, '.memtry'), bin = fileURLToPath(new URL('../../bin/memtry.mjs', import.meta.url));
const env = { PATH: process.env.PATH, HOME: tmp, USERPROFILE: tmp, MEMTRY_HOME: brain, NO_COLOR: '1', MEMTRY_NO_AUTOSYNC: '1' };
const m = (...a) => { const r = spawnSync(process.execPath, [bin, ...a], { cwd: tmp, env, encoding: 'utf8', input: '', timeout: 60_000 }); return { rc: r.status, out: r.stdout + r.stderr }; };
const kids = new Set(), start = (...a) => { const c = spawn(process.execPath, [bin, ...a], { cwd: tmp, env, stdio: ['pipe', 'ignore', 'ignore'] }); kids.add(c); c.done = new Promise((ok) => c.on('exit', (code) => { kids.delete(c); ok(code); })); return c; };
const view = () => { try { return JSON.parse(fs.readFileSync(path.join(brain, 'state', 'view.json'), 'utf8')); } catch { return null; } };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
const until = async (fn, ms = 12_000) => { for (const end = Date.now() + ms; Date.now() < end; await new Promise((ok) => { setTimeout(ok, 60); })) { const v = await fn(); if (v) return v; } return null; };
const up = () => until(() => { const v = view(); return v?.control && alive(v.pid) ? v : null; });
const seen = new Set();
test.after(() => { m('stop'); for (const c of kids) c.kill('SIGKILL'); for (const pid of seen) if (alive(pid)) process.kill(pid, 'SIGKILL'); fs.rmSync(tmp, { recursive: true, force: true }); });
// A kept connection to a view that has since been replaced is of no use: a new one is opened for every request.
const fetch = (u, o = {}) => globalThis.fetch(u, { ...o, headers: { ...o.headers, connection: 'close' } }).catch(() => globalThis.fetch(u, { ...o, headers: { ...o.headers, connection: 'close' } }));
const enter = async (url) => { const o = new URL(url).origin, r = await fetch(o + '/api/enter', { method: 'POST', headers: { origin: o, 'content-type': 'application/json' }, body: JSON.stringify({ ticket: new URL(url).hash.slice(3) }) }); return { status: r.status, key: (await r.json()).key }; };
const linkOf = (out) => /http:\/\/127\.0\.0\.1:\d+\/#t=[\w-]+/.exec(out)?.[0];

test('one view per brain, however many are started at once', async () => {
  assert.match(m('view').out, /not running now/);
  const a = start('view-serve'), b = start('view-serve'), v = await up(); assert.ok(v, 'it came up'); seen.add(v.pid);
  const [first, other] = v.pid === a.pid ? [a, b] : [b, a]; assert.equal(v.pid, first.pid);
  assert.equal(await Promise.race([other.done, new Promise((ok) => setTimeout(() => ok('still running'), 10_000))]), 0, 'the second one leaves quietly');
  const c = start('view-serve'); assert.equal(await Promise.race([c.done, new Promise((ok) => setTimeout(() => ok('still running'), 10_000))]), 0); assert.equal(view().pid, v.pid); assert.ok(alive(v.pid));
  assert.equal((await fetch(`http://127.0.0.1:${v.port}/`)).status, 200);
  for (const i of Object.values(os.networkInterfaces()).flat().filter((x) => x.family === 'IPv4' && !x.internal)) await new Promise((ok) => { const s = net.connect(v.port, i.address); s.setTimeout(1500, () => { s.destroy(); ok(); }); s.on('error', ok); s.on('connect', () => assert.fail(`the view answers on ${i.address}`)); });
  assert.equal(fs.statSync(path.join(brain, 'state', 'view.json')).mode & 0o077, 0, 'what steers it is the person\'s alone');
  assert.match(m('view').out, new RegExp(`The view is running at http://127\\.0\\.0\\.1:${v.port}`)); assert.match(m('doctor').out, /The view is running at/); assert.match(m('status').out, /The view is running at/);
  assert.equal((await fetch(`http://127.0.0.1:${v.port}/control`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-memtry-control': 'guess' }, body: '{"do":"stop"}' })).status, 403, 'only who can read the file can steer it');
});
test('memtry open only points the browser at it; stop closes it; a page stays let in when it comes back', async () => {
  const was = view(), r = m('open', '--no-browser'), url = linkOf(r.out); assert.equal(r.rc, 0, r.out); assert.ok(url, r.out); assert.equal(view().pid, was.pid, 'no second view');
  const a = await enter(url); assert.equal(a.status, 200); assert.equal((await enter(url)).status, 401, 'each link works once');
  const O = new URL(url).origin, map = (key, o = O) => fetch(o + '/api/map', { headers: { 'x-memtry': key } }).then((x) => x.status); assert.equal(await map(a.key), 200);
  const two = linkOf(m('open', '--no-browser').out); assert.notEqual(two, url); assert.equal((await enter(two)).status, 200, 'and a fresh one each time');
  assert.match(m('stop').out, /The view is closed/); assert.ok(await until(() => !alive(was.pid)), 'the program is gone'); assert.equal(view(), null); await assert.rejects(fetch(O + '/'));
  assert.match(m('stop').out, /was not running/); assert.match(m('view').out, /not running now/);
  const again = linkOf(m('open', '--no-browser').out), v = await up(); assert.ok(again && v); seen.add(v.pid); assert.notEqual(v.pid, was.pid);
  assert.equal(await map(a.key, new URL(again).origin), 200, 'the page that was open goes on working'); assert.equal(await map(a.key.slice(0, -3) + 'abc', new URL(again).origin), 401);
  for (const f of fs.readdirSync(path.join(brain, 'state'))) assert.ok(!fs.readFileSync(path.join(brain, 'state', f), 'utf8').includes(a.key), `${f} holds a page's key`);
});
test('an older Memtry makes way for a newer one, and never the other way round', async () => {
  const old = view(), f = path.join(brain, 'state', 'view.json');
  fs.writeFileSync(f, JSON.stringify({ ...old, version: '99.0.0' })); assert.equal(m('open', '--no-browser').rc, 0); assert.equal(view().pid, old.pid, 'a newer one is left alone');
  fs.writeFileSync(f, JSON.stringify({ ...old, version: '1.0.0' })); const url = linkOf(m('open', '--no-browser').out); assert.ok(url);
  const v = await until(() => { const x = view(); return x && x.pid !== old.pid && x.control && alive(x.pid) ? x : null; }); assert.ok(v, 'the new one took over'); seen.add(v.pid);
  assert.ok(await until(() => !alive(old.pid)), 'and the old one left'); assert.equal((await enter(url)).status, 200);
});
test('it comes up with the memory server, outlives it, and comes back when a session starts after a crash', async () => {
  assert.match(m('stop').out, /closed/); assert.equal(view(), null);
  const hook = () => spawnSync(process.execPath, [bin, 'hook', 'session-start', '--claude'], { cwd: tmp, env, encoding: 'utf8', input: JSON.stringify({ session_id: 's' + Math.random(), cwd: tmp, source: 'startup' }), timeout: 30_000 });
  hook(); await new Promise((ok) => { setTimeout(ok, 1500); }); assert.equal(view(), null, 'a hook alone starts nothing after the person said stop');
  const quick = spawnSync(process.execPath, [bin, 'mcp'], { cwd: tmp, env, encoding: 'utf8', input: '{"jsonrpc":"2.0","id":1,"method":"ping"}\n', timeout: 30_000 }); assert.match(quick.stdout, /"id":1/); await new Promise((ok) => { setTimeout(ok, 800); }); assert.equal(view(), null, 'one question and gone is not a session');
  const agent = start('mcp'), v = await up(); assert.ok(v, 'the view came up with the memory server'); seen.add(v.pid);
  agent.stdin.end(); await agent.done; await new Promise((ok) => { setTimeout(ok, 600); }); assert.ok(alive(v.pid), 'and is still there when the agent has gone');
  process.kill(v.pid, 'SIGKILL'); assert.ok(await until(() => !alive(v.pid))); assert.ok(view(), 'it left without a goodbye');
  hook(); const back = await until(() => { const x = view(); return x && x.pid !== v.pid && x.control && alive(x.pid) ? x : null; }); assert.ok(back, 'the next session brings it back'); seen.add(back.pid);
});
test('memtry view off keeps it closed, and on brings it back', async () => {
  const v = view(); assert.match(m('view', 'off').out, /stays closed/); assert.ok(await until(() => !alive(v.pid))); assert.match(m('view').out, /switched off/); assert.match(m('status').out, /switched off/);
  const agent = start('mcp'); await new Promise((ok) => { setTimeout(ok, 4000); }); assert.equal(view(), null, 'the memory server leaves it alone'); agent.stdin.end(); await agent.done;
  assert.equal(start('view-serve') && await [...kids].at(-1).done, 0, 'and it will not start by hand either');
  assert.match(m('lan').out, /switched off/); assert.match(m('view', 'on').out, /The view is on/); const on = await up(); assert.ok(on); seen.add(on.pid);
  assert.match(m('stop').out, /closed/); assert.ok(await until(() => !alive(on.pid)));
});
