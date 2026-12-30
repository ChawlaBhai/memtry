// The view that is always there: one small server in the background, started when agents start working.
// One at a time per brain, it outlives the agent that started it, makes way for a newer Memtry, and goes when the person says stop.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import * as store from './store.mjs';
import { newer } from './origin.mjs';

const PORT = 4517;
const at = (n) => path.join(store.home(), 'state', n);
const json = (n) => { try { return JSON.parse(fs.readFileSync(at(n), 'utf8')); } catch { return null; } };
const put = (n, v) => { fs.mkdirSync(at(''), { recursive: true, mode: 0o700 }); const t = `${at(n)}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(v), { mode: 0o600 }); fs.renameSync(t, at(n)); };
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch (e) { return e.code === 'EPERM'; } };
const sleep = (ms) => new Promise((ok) => { setTimeout(ok, ms); });
export const version = () => { try { return JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8')).version; } catch { return '0'; } };

/** The person's choice: memtry view on|off. On unless they said off. Kept on this computer only. */
export const on = () => !fs.existsSync(at('view.off'));
export function setOn(yes) {
  fs.mkdirSync(at(''), { recursive: true, mode: 0o700 });
  if (yes) fs.rmSync(at('view.off'), { force: true }); else fs.writeFileSync(at('view.off'), '', { mode: 0o600 });
}
/** The view that is running now: {pid, port, version, started, control}, or null. */
export function running() { const v = json('view.json'); return v && Number.isInteger(v.pid) && v.pid !== process.pid && alive(v.pid) ? v : null; }
/** A view ran here before and did not say goodbye: the computer was restarted, or it was killed. */
export const left = () => fs.existsSync(at('view.json')) && !running();

/**
 * Starts the view if it should run and does not. Never waits and never throws: an agent must not notice.
 * @returns {'running'|'started'|'off'|'no'}
 */
export function ensure() {
  try {
    if (process.env.MEMTRY_NO_VIEW || !store.exists() || !on()) return 'off';
    const v = running();
    if (v && newer(version(), v.version ?? '0') <= 0) return 'running'; // an older one makes way for this one, never the other way round
    // The copy inside the brain is the one that stays put (npx keeps its own only for a while), unless this one is newer.
    const own = fileURLToPath(new URL('../bin/memtry.mjs', import.meta.url)), app = path.join(store.home(), 'app');
    let bin = own; try { if (newer(version(), JSON.parse(fs.readFileSync(path.join(app, 'package.json'), 'utf8')).version) <= 0 && fs.existsSync(path.join(app, 'bin', 'memtry.mjs'))) bin = path.join(app, 'bin', 'memtry.mjs'); } catch { /* no copy there */ }
    spawn(process.execPath, [bin, 'view-serve'], { detached: true, stdio: 'ignore', windowsHide: true, env: { ...process.env, MEMTRY_HOME: store.home() } }).unref();
    return 'started';
  } catch { return 'no'; }
}
/** Waits a moment for a view that was just started. */
export async function ready(ms = 8000) {
  for (const end = Date.now() + ms; Date.now() < end; await sleep(80)) { const v = running(); if (v?.control && v.port && newer(version(), v.version ?? '0') <= 0) return v; }
  return running();
}
/** Tells the running view to do something. start: bring it up first if it is not there. */
export async function steer(body, { start = true } = {}) {
  let v = running();
  if ((!v || newer(version(), v.version ?? '0') > 0) && start) { if (ensure() === 'off') throw store.fail(on() ? 'The view cannot run here.' : 'The view is switched off. Turn it on with: memtry view on'); v = await ready(); }
  if (!v?.control) throw store.fail('The view is not running. Start it with: memtry open');
  let r;
  try { r = await fetch(`http://127.0.0.1:${v.port}/control`, { method: 'POST', headers: { 'content-type': 'application/json', 'x-memtry-control': v.control }, body: JSON.stringify(body), signal: AbortSignal.timeout(15_000) }); } catch { throw store.fail('The view did not answer. Try: memtry stop, then memtry open'); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw store.fail(j.error || 'The view could not do that.', r.status);
  return j;
}
/** Stops the running view. → true when there was one */
export async function stop() {
  const v = running();
  if (!v) { fs.rmSync(at('view.json'), { force: true }); return false; }
  try { await steer({ do: 'stop' }, { start: false }); } catch { /* the signal below does it */ }
  for (let i = 0; i < 40 && alive(v.pid); i++) { if (i === 10) try { process.kill(v.pid, 'SIGTERM'); } catch { /* gone already */ } await sleep(100); }
  if (alive(v.pid)) try { process.kill(v.pid, 'SIGKILL'); } catch { /* gone already */ }
  if (json('view.json')?.pid === v.pid) fs.rmSync(at('view.json'), { force: true });
  return true;
}

/** The background program itself: `memtry view-serve`. Returns when the view has closed. */
export async function serveForever() {
  store.open();
  if (!on()) return 0;
  // One at a time: a file that only one program can create. A newer Memtry asks the older one to leave first.
  const mine = () => { try { return Number(fs.readFileSync(at('view.lock'), 'utf8')) === process.pid; } catch { return false; } };
  const take = () => {
    // The file appears whole or not at all: written beside, then linked into place, which fails when somebody holds it.
    const t = `${at('view.lock')}.${process.pid}`;
    try { fs.mkdirSync(at(''), { recursive: true, mode: 0o700 }); fs.writeFileSync(t, String(process.pid), { mode: 0o600 }); fs.linkSync(t, at('view.lock')); return true; } catch { /* somebody holds it */ } finally { fs.rmSync(t, { force: true }); }
    let pid = 0, age = 0; try { pid = Number(fs.readFileSync(at('view.lock'), 'utf8')); age = Date.now() - fs.statSync(at('view.lock')).mtimeMs; } catch { return false; }
    const v = json('view.json'), same = !!pid && v?.pid === pid;
    if (pid && alive(pid)) {
      if (same && newer(version(), v.version ?? '0') > 0) { try { process.kill(pid, 'SIGTERM'); } catch { /* gone */ } return false; }
      if (same || age < 20_000) return false; // it is running, or still coming up
    } else if (!pid && age < 5000) return false;
    try { fs.unlinkSync(at('view.lock')); } catch { /* another one was quicker */ }
    return false;
  };
  let got = false;
  for (let i = 0; i < 50 && !(got = take()); i++) { const v = running(); if (v && newer(version(), v.version ?? '0') <= 0 && i > 2) return 0; await sleep(100); }
  if (!got) return 0;
  const { serve } = await import('./server.mjs');
  // The one that made way may still be letting go of the port: a moment's patience keeps the address the same after an update.
  const net = await import('node:net'), free = () => new Promise((ok) => { const t = net.createServer(); t.once('error', () => ok(false)); t.listen(PORT, '127.0.0.1', () => t.close(() => ok(true))); });
  for (let i = 0; i < 25 && !(await free()); i++) await sleep(120);
  const state = { pid: process.pid, port: 0, version: version(), started: store.nowIso(), control: crypto.randomBytes(32).toString('base64url') };
  let s;
  try {
    // Pages that were let in stay let in when the view comes back after an update or a restart.
    s = await serve({ port: PORT, idle: Infinity, control: state.control, keep: { hashes: json('view-pages.json')?.pages || [], save: (pages) => put('view-pages.json', { pages }) }, lan: { dir: at('') } });
  } catch (e) { if (mine()) fs.rmSync(at('view.lock'), { force: true }); throw e; }
  state.port = s.port; put('view.json', state);
  let ending = false;
  const end = async (clean) => {
    if (ending) return; ending = true; clearInterval(look);
    await s.close().catch(() => {});
    try { if (mine()) fs.rmSync(at('view.lock'), { force: true }); if (clean && json('view.json')?.pid === process.pid) fs.rmSync(at('view.json'), { force: true }); } catch { /* the folder went first */ }
  };
  // Gone when the brain is gone, when the person switched it off, or when another one took its place.
  const look = setInterval(() => { if (!fs.existsSync(path.join(store.home(), 'brain.json')) || !on() || !mine()) end(true); }, 15_000);
  for (const sig of ['SIGTERM', 'SIGINT', 'SIGHUP']) process.on(sig, () => end(true));
  const why = await s.closed;
  await end(why === 'stopped');
  return 0;
}

/** One line for status and doctor. */
export function line() {
  if (!on()) return { ok: true, text: 'The view is switched off (memtry view on brings it back)' };
  const v = running();
  if (!v) return { ok: true, text: 'The view is not running now. It starts with the next agent session, or with memtry open' };
  const lan = json('lan.json')?.on ? `, open to this network (${(json('devices.json')?.devices || []).length} devices let in; memtry lan off closes it)` : '';
  return { ok: true, text: `The view is running at http://127.0.0.1:${v.port}${lan}. memtry open shows it` };
}
