// Runs memtry as if a person sat at the keyboard: every answer goes in when a question has been asked.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const BIN = fileURLToPath(new URL('../../bin/memtry.mjs', import.meta.url));
const TTY = 'data:text/javascript,' + encodeURIComponent('process.stdin.isTTY = process.stdout.isTTY = true; process.stdout.columns = 100;');
const ASKS = /(?:\[Y\/n[^\]\n]*\]|\[y\/N\]|to skip:|for later:|words:|is right:|type delete:|\n  >) $/;

/** → {rc, out, asked} ; `answers` are typed in order, CTRL_C stops. More questions than answers: the input ends. */
export const CTRL_C = '\x03';
export function talk(args, answers, { env = {}, cwd, bin = BIN } = {}) {
  return new Promise((ok) => {
    const c = spawn(process.execPath, ['--import', TTY, bin, ...args], { cwd, env: { PATH: process.env.PATH, HOME: process.env.HOME, USERPROFILE: process.env.HOME, MEMTRY_HOME: process.env.MEMTRY_HOME, MEMTRY_AGENTS_BY_FILES: '1', NO_COLOR: '1', TERM: 'dumb', ...env } });
    let out = '', from = 0, asked = 0;
    const left = [...answers], timer = setTimeout(() => c.kill('SIGKILL'), 60_000);
    const see = (d) => {
      out += d;
      const now = out.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '');
      if (now.length <= from || !ASKS.test(now)) return;
      from = now.length; asked++;
      const a = left.shift();
      if (a === undefined) c.stdin.end(); else if (left.length || a === CTRL_C) c.stdin.write(a === CTRL_C ? a : `${a}\r`); else c.stdin.end(`${a}\r`);
    };
    c.stdout.on('data', see); c.stderr.on('data', (d) => { out += d; });
    c.stdin.on('error', () => {});
    c.on('close', (rc) => { clearTimeout(timer); ok({ rc, asked, out: out.replace(/\x1b\[[\d;?]*[A-Za-z]/g, '') }); });
  });
}
