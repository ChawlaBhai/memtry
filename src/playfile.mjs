// playbook.md in a repo's folder: ten fixed sections of plain Markdown bullets. This file only knows its shape.
//   - Test: `npm test`, 40 seconds <!-- p:k3f9aa t:2026-12-30 by:scan h:1x9q from:~/kite/package.json -->
// `t` is when the line was last checked, `by` who wrote it (scan: read by a program), `from` where it came from.
import { createHash } from 'node:crypto';
import { clean, today } from './md.mjs';

/** key, heading, what belongs there (also the question when it is empty) */
export const SECTIONS = [
  ['work', 'Working copy', 'Which folder and branch holds the newest work, and which copies are old and must not be used?'],
  ['commands', 'Commands', 'The exact commands to run, test, build and ship it, with the folder to run them in.'],
  ['live', 'Live', 'What is live right now: address, version, which project or account serves it, how to see that it works, how to go back.'],
  ['switches', 'Switches', 'Settings that change what people get: name, value now, file, what each value does.'],
  ['secrets', 'Secrets', 'Which keys and passwords it needs, by name only, and where each one is kept. Never a value.'],
  ['data', 'Data', 'Where its data lives, how the shape of it is changed, where backups are, and what must never be deleted.'],
  ['rules', 'Hard rules', 'What an agent must never do here, and what it must always do before it ships.'],
  ['owner', 'Owner only', 'Steps only the person can do: logins, codes, payments, app store forms, keys.'],
  ['support', 'Support', 'What to do when a user writes, pays without getting it, or asks for a refund or a deletion.'],
  ['now', 'Now', 'What is half done, by whom, on which branch, and what comes next.'],
].map(([key, title, ask]) => ({ key, title, ask }));
export const sectionOf = (s) => { const q = String(s ?? '').trim().toLowerCase(); return SECTIONS.find((x) => x.key === q || x.title.toLowerCase() === q)?.key ?? null; };
export const NAME = 'playbook.md';

// Only 0 to 9 and a to f: letters by chance could spell pw or key, and the masking of secrets would eat the id
const short = (s, n) => createHash('sha256').update(s).digest('hex').slice(0, n);
/** The same thing keeps its id from one reading to the next. */
export const idOf = (slug, key) => `p${short(`${slug}\n${key}`, 7)}`;
const print4 = (t) => short(t, 5);
const enc = (v) => encodeURIComponent(String(v)).replace(/%(2F|3A|40|7E|2C|2B)/g, (x) => decodeURIComponent(x)).replace(/--/g, '%2D%2D');
const dec = (v) => { try { return decodeURIComponent(v); } catch { return v; } };
const MARK = /[ \t]*<!--\s*p:([a-z0-9]{3,20})((?:\s+[a-z]+:[^\s>]*)*)\s*-->/;
const FOOT = /^<!-- read:(\S*)((?:\s+[a-z]+:[^\s>]*)*)\s*-->$/;
const pairs = (s) => [...s.matchAll(/([a-z]+):(\S*)/g)].map((m) => [m[1], dec(m[2])]);

/** → {lines:[{id, sec, text, by, at, from}], loose: Map section → other text, read: ISO time of the last reading, heads: {folder: commit}, seen:[ids], out:[ids]} */
export function parse(text, slug = '') {
  const o = { lines: [], loose: new Map(), read: '', heads: {}, seen: [], out: [], other: '' };
  let sec = '', other = false, fence = false;
  const ids = new Set();
  for (const l of String(text ?? '').split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(l)) fence = !fence;
    const f = !fence && FOOT.exec(l.trim());
    if (f) { o.read = dec(f[1]); for (const [k, v] of pairs(f[2])) if (k === 'at') { const i = v.lastIndexOf('@'); if (i > 0) o.heads[v.slice(0, i)] = v.slice(i + 1); } else if (k === 'seen' || k === 'out') o[k] = v.split(',').filter(Boolean); continue; }
    const h = !fence && /^##\s+(.*?)\s*#*$/.exec(l);
    if (h) { sec = sectionOf(h[1]) ?? ''; other = !sec; if (other) o.other += `\n${l}\n`; continue; }
    if (other) { o.other += `${l}\n`; continue; }
    const b = !fence && sec && /^[-*+][ \t]+(\S.*)$/.exec(l);
    if (!b) { if (sec && l.trim() && !/^_Empty\. .*_$/.test(l.trim())) o.loose.set(sec, `${o.loose.get(sec) ?? ''}${l}\n`); continue; }
    const m = MARK.exec(b[1]), say = clean(b[1].replace(MARK, ''), Infinity), v = m ? Object.fromEntries(pairs(m[2])) : {};
    if (!say) continue;
    let id = m?.[1] ?? idOf(slug, `typed\n${sec}\n${say}`), by = v.by || 'you', from = v.from || '';
    if (by === 'scan' && v.h !== print4(say)) { by = 'you'; from = ''; } // somebody rewrote what the scan had put there: theirs now
    while (ids.has(id)) id = idOf(slug, `${id}+`);
    ids.add(id);
    o.lines.push({ id, sec, text: say, by, at: /^\d{4}-\d\d-\d\d$/.test(v.t ?? '') ? v.t : '', from });
  }
  return o;
}
export function print(o, name) {
  const out = [`# ${name}: playbook\n`, 'What an agent needs to work here. A scan fills in what the code shows; people and agents write the rest, and their lines win.\n'];
  for (const s of SECTIONS) {
    const l = o.lines.filter((x) => x.sec === s.key), loose = o.loose.get(s.key);
    out.push(`## ${s.title}\n`);
    if (l.length) out.push(l.map((x) => { const t = clean(x.text, Infinity); return `- ${t} <!-- p:${x.id} t:${x.at || today()} by:${enc(x.by)}${x.by === 'scan' ? ` h:${print4(t)}` : ''}${x.from ? ` from:${enc(x.from)}` : ''} -->`; }).join('\n') + '\n');
    if (loose) out.push(loose);
    if (!l.length && !loose) out.push(`_Empty. ${s.ask}_\n`);
  }
  if (o.other.trim()) out.push(o.other.trim() + '\n');
  if (o.read) out.push(`<!-- read:${enc(o.read)}${Object.entries(o.heads).map(([d, c]) => ` at:${enc(`${d}@${c}`)}`).join('')}${o.seen.length ? ` seen:${o.seen.join(',')}` : ''}${o.out.length ? ` out:${o.out.join(',')}` : ''} -->\n`);
  return out.join('\n');
}

/** Two copies of one playbook that both changed (sync): per line the one checked last, and what was written by hand is never lost. */
export function merge(base, mine, theirs, slug, name) {
  const [b, a, t] = [base, mine, theirs].map((x) => parse(x, slug)), had = new Map(b.lines.map((x) => [x.id, x])), A = new Map(a.lines.map((x) => [x.id, x])), T = new Map(t.lines.map((x) => [x.id, x]));
  const newer = a.read >= t.read ? a : t, lines = [];
  for (const id of new Set([...A.keys(), ...T.keys()])) {
    const x = A.get(id), y = T.get(id), was = had.get(id);
    if (x && y) lines.push(x.by === 'scan' && y.by !== 'scan' ? y : y.by === 'scan' && x.by !== 'scan' ? x : was && x.text === was.text && y.text !== was.text ? y : was && y.text === was.text && x.text !== was.text ? x : y.at > x.at ? y : x);
    else if ((x ?? y).by === 'scan') { if ((x ? a : t) === newer) lines.push(x ?? y); } // the last reading knows best what the code shows
    else if (!was || was.text !== (x ?? y).text) lines.push(x ?? y); // new here, or changed here and removed there
  }
  const loose = new Map(a.loose);
  for (const [k, v] of t.loose) if (!loose.has(k)) loose.set(k, v); else if (loose.get(k) !== v && b.loose.get(k) !== v) loose.set(k, b.loose.get(k) === loose.get(k) ? v : `${loose.get(k)}${v}`);
  return print({ ...newer, lines, loose, other: a.other || t.other, out: [...new Set([...a.out, ...t.out])] }, name);
}

/** Take one change back line by line, leaving what came later alone. → {text, skipped:[line]} */
export function revert(now, before, after, slug, name) {
  const [n, b, a] = [now, before, after].map((x) => parse(x ?? '', slug)), B = new Map(b.lines.map((x) => [x.id, x])), A = new Map(a.lines.map((x) => [x.id, x])), skipped = [];
  let lines = n.lines;
  for (const id of new Set([...B.keys(), ...A.keys()])) {
    const x = B.get(id), y = A.get(id), here = lines.find((l) => l.id === id);
    if (x?.text === y?.text && x?.sec === y?.sec || y?.by === 'scan' && (!x || x.by === 'scan')) continue; // what the scan reads, it reads again
    if (y && here && here.text !== y.text) skipped.push(y.text);
    else if (!y && here) continue;
    else lines = here ? lines.flatMap((l) => (l.id !== id ? [l] : x ? [x] : [])) : x ? [...lines, x] : lines;
  }
  const newOut = a.out.filter((i) => !b.out.includes(i));
  return { text: print({ ...n, lines, seen: n.seen.filter((i) => !newOut.includes(i)), out: n.out.filter((i) => !newOut.includes(i)) }, name), skipped };
}
