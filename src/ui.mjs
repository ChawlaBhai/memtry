// What the terminal looks like: calm, a little colour, nothing that breaks in a pipe.
import fs from 'node:fs';
import path from 'node:path';
import readline from 'node:readline';

const colourful = (s) => !process.env.NO_COLOR && process.env.TERM !== 'dumb' && (!!s.isTTY || !!process.env.FORCE_COLOR);
const paint = (a, b) => (t) => (colourful(process.stdout) ? `\x1b[${a}m${t}\x1b[${b}m` : String(t));
import { RUN } from './origin.mjs';
export const bold = paint(1, 22), dim = paint(2, 22), amber = paint('38;5;214', 39), blue = paint('38;5;75', 39), green = paint(32, 39), red = paint(31, 39);
/** Text from the brain or the disk must not move the cursor or recolour the screen. */
export const plain = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/g, '');
/** The same for something that belongs on one line: a name, a date, an id. */
export const flat = (s) => plain(s).replace(/\s+/g, ' ').trim();
export const say = (t = '') => process.stdout.write(`${t}\n`);
export const title = (t) => say(`\n${amber('●')} ${bold(t)}\n`);

/* ---------- commands the person can really type ---------- */

let name;
/** Is there a memtry of this kind on the PATH? npx puts its own there for a moment; that one doesn't count, and neither does version 1. */
function installed() {
  const names = process.platform === 'win32' ? ['memtry.cmd', 'memtry.exe'] : ['memtry'];
  for (const d of (process.env.PATH || '').split(path.delimiter)) {
    if (!path.isAbsolute(d) || /[\\/](?:_npx|node_modules[\\/]\.bin)(?:[\\/]|$)/.test(d)) continue;
    for (const n of names) {
      let real;
      try { real = fs.realpathSync(path.join(d, n)); fs.accessSync(real, fs.constants.X_OK); } catch { continue; }
      if (process.platform === 'win32') return true;
      try { return parseInt(JSON.parse(fs.readFileSync(path.join(path.dirname(path.dirname(real)), 'package.json'), 'utf8')).version, 10) >= 2; } catch { return true; }
    }
  }
  return false;
}
/** command('open') → 'memtry open', or 'npx ... open' when memtry was never installed. command() → the first part alone. */
export function command(rest = '') {
  name ??= installed() ? 'memtry' : RUN;
  return rest ? `${name} ${rest}` : name;
}
/** The same for a text of ours that has commands in it. Never for a text from the brain. */
export const commands = (t) => (command() === 'memtry' ? t : String(t).replace(/(?<!npx |[\w/.@-])memtry(?= (?:"|<|[a-z]))/g, RUN));

export const next = (cmd, why) => say(`\n${dim('Next:')} ${blue(commands(cmd))}${why ? dim(`  ${commands(why)}`) : ''}`);
export const interactive = () => !!process.stdin.isTTY && !!process.stdout.isTTY;
export const n = (x, one, many = `${one}s`) => `${x.toLocaleString('en')} ${x === 1 ? one : many}`;
export const width = () => Math.min(100, process.stdout.columns || 100);
export const cut = (s, max = width() - 4) => { const p = [...plain(s)]; return p.length > max ? p.slice(0, max - 3).join('') + '...' : p.join(''); };

let stopped = () => 'Stopped.';
/** What to say when the person presses Ctrl+C: what is done by then, and how to go on. */
export const onStop = (fn) => { stopped = fn; };
const stop = () => { say(`\n${stopped()}`); process.exit(130); };
export function ask(question) {
  return new Promise((ok) => {
    if (process.stdin.readableEnded || process.stdin.destroyed) { process.stdout.write(`${question} `); return ok(null); } // nobody is there any more; Node 20 would wait without a word
    const r = readline.createInterface({ input: process.stdin, output: process.stdout });
    let done = false;
    r.on('SIGINT', () => { r.close(); stop(); });
    r.on('close', () => { if (!done) ok(null); });
    r.question(`${question} `, (a) => { done = true; r.close(); ok(a.trim()); });
  });
}
/** Yes or no. Without a terminal the answer is `fallback`, which should be the safe one. */
export async function yes(question, { preset = true, fallback = false } = {}) {
  if (!interactive()) return fallback;
  for (;;) {
    const a = await ask(`${question} ${dim(preset ? '[Y/n]' : '[y/N]')}`);
    if (a === null) return false;
    if (!a) return preset;
    if (/^(y|yes|haan|ha|si|oui|ja)$/i.test(a)) return true;
    if (/^(n|no|nahi|non|nein)$/i.test(a)) return false;
    say(dim('Type y or n.'));
  }
}
/** One of a few answers. Anything else is asked again, never taken for one. '' on Enter, null when there is nobody to ask. */
export async function choose(question, keys) {
  if (!interactive()) return null;
  const all = Object.entries(keys); // answer → every way to type it
  for (;;) {
    const a = await ask(question);
    if (a === null || a === '') return a;
    const hit = all.find(([k, more]) => k === a.toLowerCase() || more.includes(a.toLowerCase()));
    if (hit) return hit[0];
    say(dim(`That is not one of the answers. Type ${all.map(([k]) => k).join(', ')}, or press Enter to skip.`));
  }
}
/** The person's own words, shown again before they count. null when they change their mind. */
export async function ownWords(question) {
  const t = await ask(question);
  if (!t) return null;
  say(`  "${flat(t)}"`);
  return (await yes('  Save exactly this?', { fallback: false })) ? t : null;
}
/** Some of a numbered list. Enter takes all, n none. → places in the list */
export async function pick(question, size) {
  for (;;) {
    const a = await ask(`${question} ${dim(size > 2 ? '[Y/n, or numbers such as 1 3]' : size === 2 ? '[Y/n, or just 1 or 2]' : '[Y/n]')}`);
    if (a === null || /^(n|no|none|nahi)$/i.test(a)) return [];
    if (!a || /^(y|yes|all|haan|ha)$/i.test(a)) return [...Array(size).keys()];
    const l = a.split(/[\s,]+/).filter(Boolean).map(Number);
    if (l.every((x) => Number.isInteger(x) && x >= 1 && x <= size)) return [...new Set(l)].map((x) => x - 1);
    say(dim(size > 1 ? `Press Enter for all, type numbers from 1 to ${size}, or n for none.` : 'Type y or n.'));
  }
}
/** Read something that must not show on screen. From a pipe, the whole input. */
export function secret(question) {
  const { stdin, stdout } = process;
  if (!stdin.isTTY) return new Promise((ok) => { const b = []; stdin.on('data', (d) => b.push(d)).on('end', () => ok(Buffer.concat(b).toString('utf8').replace(/\r?\n$/, ''))); });
  return new Promise((ok) => {
    stdout.write(`${question} `);
    stdin.setRawMode(true); stdin.resume(); stdin.setEncoding('utf8');
    let v = '';
    const end = (r) => { stdin.setRawMode(false); stdin.pause(); stdin.off('data', on); stdout.write('\n'); ok(r); };
    const on = (d) => {
      const paste = d.length > 1;
      for (const c of d) {
        if (c === '\x03') { end(''); say('Stopped. Nothing was kept.'); process.exit(130); }
        if (c === '\x04' || (!paste && (c === '\r' || c === '\n'))) return end(v);
        if (c === '\x7f' || c === '\b') v = [...v].slice(0, -1).join(''); else v += c === '\r' ? '\n' : c;
      }
      if (paste && /[\r\n]$/.test(d)) return end(v.replace(/\n$/, '')); // pasted with its line end
    };
    stdin.on('data', on);
  });
}
/** One line that updates itself; in a pipe it says nothing. */
export function progress() {
  const live = process.stdout.isTTY && process.env.TERM !== 'dumb';
  let last = 0;
  return {
    show(t) { if (live && Date.now() - last > 80) { last = Date.now(); process.stdout.write(`\r\x1b[2K${dim(cut(t))}`); } },
    done() { if (live) process.stdout.write('\r\x1b[2K'); },
  };
}
