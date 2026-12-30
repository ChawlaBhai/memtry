// Secrets live in the computer's own keychain. Memtry keeps names and notes, never a value on disk, never a value in a command line.
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { StringDecoder } from 'node:string_decoder';
import * as store from './store.mjs';
import { clean, today } from './md.mjs';

const { fail } = store;
const SERVICE = () => (process.env.MEMTRY_VAULT_SERVICE || 'memtry').replace(/["\\\r\n]/g, '');
const file = () => path.join(store.home(), 'vault.json');
const names = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')); } catch { return {}; } };
const okName = (n) => { if (!/^[A-Za-z_][A-Za-z0-9_]{0,63}$/.test(n ?? '')) throw fail('A vault name looks like an environment variable: letters, numbers and _, such as STRIPE_KEY.'); return n; };
const has = (cmd) => (process.env.PATH ?? '').split(path.delimiter).some((d) => { try { fs.accessSync(path.join(d, cmd), fs.constants.X_OK); return true; } catch { return false; } });

/** 'macOS Keychain', 'Secret Service', or null when this computer has none Memtry can use. */
export function keychain() {
  if (process.platform === 'darwin' && fs.existsSync('/usr/bin/security')) return 'macOS Keychain';
  if (process.platform === 'linux' && has('secret-tool')) return 'Secret Service';
  return null;
}

// macOS: "security -i" reads its commands from stdin, so the value never shows up in the process list.
// One line there holds about 4,000 characters, so a long value goes in as several entries.
const PIECE = 1300;
const sec = (args) => spawnSync('/usr/bin/security', args, { encoding: 'utf8' });
const mac = {
  put(name, value) {
    const b = Buffer.from(value, 'utf8'), n = Math.max(1, Math.ceil(b.length / PIECE));
    mac.drop(name);
    for (let i = 0; i < n; i++) {
      const hex = Buffer.from(`${n}:${b.subarray(i * PIECE, (i + 1) * PIECE).toString('base64')}`).toString('hex');
      spawnSync('/usr/bin/security', ['-i'], { input: `add-generic-password -U -a ${name}${i ? `.${i}` : ''} -s "${SERVICE()}" -D "Memtry vault" -X ${hex}\n`, encoding: 'utf8' });
    }
  },
  get(name) {
    const one = (i) => { const r = sec(['find-generic-password', '-a', name + (i ? `.${i}` : ''), '-s', SERVICE(), '-w']); return r.status === 0 ? /^(\d+):(.*)$/.exec(r.stdout.trim()) : null; };
    const a = one(0);
    if (!a) return null;
    const parts = [a[2]];
    for (let i = 1; i < +a[1]; i++) { const p = one(i); if (!p) return null; parts.push(p[2]); }
    return Buffer.concat(parts.map((p) => Buffer.from(p, 'base64'))).toString('utf8');
  },
  drop(name) { let gone = false; for (let i = 0; i < 200; i++) { if (sec(['delete-generic-password', '-a', name + (i ? `.${i}` : ''), '-s', SERVICE()]).status !== 0) break; gone = true; } return gone; },
};
const linux = {
  put(name, value) { spawnSync('secret-tool', ['store', `--label=Memtry ${name}`, 'service', SERVICE(), 'name', name], { input: Buffer.from(value, 'utf8').toString('base64') }); },
  get(name) { const r = spawnSync('secret-tool', ['lookup', 'service', SERVICE(), 'name', name], { encoding: 'utf8' }); return r.status === 0 && r.stdout ? Buffer.from(r.stdout.trim(), 'base64').toString('utf8') : null; },
  drop(name) { return spawnSync('secret-tool', ['clear', 'service', SERVICE(), 'name', name]).status === 0; },
};
const box = () => (keychain() === 'macOS Keychain' ? mac : keychain() ? linux : null);

/** Keep a value, or only where it is when `where` is given or there is no keychain. */
export function add(name, { value, where, about = '' } = {}) {
  okName(name); store.open();
  const b = box();
  if (value !== undefined && !where) {
    if (!b) throw fail(`This computer has no keychain Memtry can use, so it only keeps where a secret is. Try: memtry vault add ${name} --where "1Password, Work"`);
    if (!value) throw fail('That was empty, so nothing was kept.');
    if (Buffer.byteLength(value) > 100_000) throw fail('That is too long for a keychain entry. Keep the file, and tell Memtry where it is with --where.');
    b.put(name, value);
    if (b.get(name) !== value) { b.drop(name); throw fail(`The ${keychain()} did not take it, so nothing was kept. If a window asked for permission, allow it and try again.`); }
  }
  const row = { where: where ? clean(where, 300) : keychain(), kept: !where, about: clean(about, 300), added: today() };
  store.withLock(() => store.writeAtomic(file(), JSON.stringify(store.maskDeep({ ...names(), [name]: row }), null, 2) + '\n'));
  return { name, ...row };
}
/** Names and notes, never values. */
export const list = () => Object.entries(names()).map(([name, r]) => ({ name, ...r })).sort((a, b) => (a.name < b.name ? -1 : 1));
export function remove(name) {
  okName(name);
  const had = names()[name];
  if (!had) throw fail(`There is nothing called ${name} in the vault.`, 404);
  if (had.kept) { box()?.drop(name); if (box()?.get(name) != null) throw fail(`${name} could not be taken out of the ${keychain()}. Remove it there by hand.`); }
  store.withLock(() => { const n = names(); delete n[name]; store.writeAtomic(file(), JSON.stringify(n, null, 2) + '\n'); });
  return had;
}
function value(name) {
  const row = names()[okName(name)];
  if (!row) throw fail(`There is nothing called ${name} in the vault. Add it with: memtry vault add ${name}`, 404);
  if (!row.kept) throw fail(`Memtry only knows where ${name} is: ${row.where}. It has no value to pass on.`);
  const v = box()?.get(name) ?? null;
  if (v === null) throw fail(`${name} is no longer in the ${keychain() ?? 'keychain'}. Add it again with: memtry vault add ${name}`);
  return v;
}

/** Hides values in a stream, also when one is cut across two pieces. Returns {push(text), end()}, both giving safe text. */
export function masker(secrets) {
  const forms = new Map();
  for (const [name, v] of Object.entries(secrets)) {
    const add = (s) => { if (s && s.length >= 4) forms.set(s, `[hidden: ${name}]`); };
    add(v); add(v.trim()); add(Buffer.from(v).toString('base64')); add(encodeURIComponent(v)); add(JSON.stringify(v).slice(1, -1));
    for (const l of v.split(/\r?\n/)) if (l.trim().length >= 8) add(l.trim());
  }
  const list = [...forms].sort((a, b) => b[0].length - a[0].length), longest = Math.max(0, ...list.map(([s]) => s.length));
  let held = '';
  const cut = (text, last) => {
    let out = '', i = 0;
    while (i < text.length) {
      const hit = list.find(([s]) => text.startsWith(s, i));
      if (!last && text.length - i < longest && list.some(([s]) => s.length > text.length - i && s.startsWith(text.slice(i)))) break; // may still become one
      if (hit) { out += hit[1]; i += hit[0].length; } else out += text[i++];
    }
    held = text.slice(i);
    return out;
  };
  return { push: (t) => cut(held + t, false), end: () => cut(held, true) };
}

/** Run a command with secrets as environment variables; they are hidden in what it prints. → exit code */
export function run(wanted, command, { out = process.stdout, err = process.stderr } = {}) {
  if (!wanted.length) throw fail('Say which secret to pass: memtry run --with STRIPE_KEY -- npm test');
  if (!command.length) throw fail('Say what to run after --, for example: memtry run --with STRIPE_KEY -- npm test');
  const secrets = Object.fromEntries(wanted.map((n) => [n, value(n)]));
  return new Promise((ok, no) => {
    const child = spawn(command[0], command.slice(1), { env: { ...process.env, ...secrets }, stdio: ['inherit', 'pipe', 'pipe'], shell: process.platform === 'win32' });
    const pass = (from, to) => {
      const m = masker(secrets), d = new StringDecoder('utf8');
      let timer = null;
      from.on('data', (b) => { to.write(m.push(d.write(b))); });
      from.on('end', () => { clearTimeout(timer); to.write(m.push(d.end()) + m.end()); });
    };
    pass(child.stdout, out); pass(child.stderr, err);
    const stop = (s) => child.kill(s);
    process.on('SIGINT', stop).on('SIGTERM', stop);
    child.on('error', (e) => no(fail(e.code === 'ENOENT' ? `There is no command called ${command[0]}.` : e.message)));
    child.on('close', (code, signal) => { process.off('SIGINT', stop).off('SIGTERM', stop); ok(code ?? 128 + (os.constants.signals[signal] ?? 0)); });
  });
}
