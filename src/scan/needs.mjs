// What a fresh agent trips over although the code knows it: files that git leaves out and a script needs, setting up that is done
// once, stand-ins in config files, where a version is raised, what stops a build, and what each small script is for.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitDirs, run } from './git.mjs';
import { isSecretFile } from './draft.mjs';

const MADE = /\.(?:apk|aab|ipa|zip|dmg|pkg|exe|tgz|gz|jar|class|pyc|map|png|jpe?g|webp|mp[34]|pdf|log|lock|sqlite3?|db|tsbuildinfo|d\.ts)$|\.gen\.\w+$/i;
const NOISE = /^(?:\.DS_Store|Thumbs\.db|local\.properties|next-env\.d\.ts|node_modules|\.eslintcache|npm-debug.*)$|\.(?:log|pyc|tsbuildinfo|swp|iml)$|(?:^|[-_.])(?:lock|cache|pid|dismissed|tmp|history|session|state)(?:[-_.]|$)/i;
const SCRIPT = /\.(?:sh|m?js|cjs|ts|py|rb)$/i;

/** What git leaves out, per folder: [{root, files, dirs}]. A folder it leaves out as a whole is one of dirs, with a slash at the end. */
export async function leftOut(roots) {
  const out = [];
  for (const root of roots) {
    if (!gitDirs(root)) continue;
    const r = await run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-c', 'core.fsmonitor=false', '-C', root, 'ls-files', '-z', '--others', '--ignored', '--exclude-standard', '--directory']);
    const l = r.ok ? r.out.split('\0').filter((f) => f && !NOISE.test(path.basename(f)) && !/(?:^|\/)node_modules\//.test(f)) : [];
    out.push({ root, files: l.filter((f) => !f.endsWith('/')).slice(0, 20_000), dirs: l.filter((f) => f.endsWith('/')).slice(0, 5000) });
  }
  return out;
}

const sentence = (text, name) => { // the comment or line of prose that speaks of it
  for (const l of text.split(/\r?\n/)) {
    const c = /^\s*(?:#(?!!)|\/\/|\*|\/\*+|<!--|-|\d+\.)\s*(.+)$/.exec(l)?.[1] ?? (/^[A-Z`]/.test(l) ? l : '');
    if (!c.includes(name)) continue;
    const s = c.replace(/\s*(?:\*\/|-->)\s*$/, '').split(/(?<=[.!?])\s+(?=[A-Z`])/).find((x) => x.includes(name));
    if (s && s.split(/\s+/).length > 3 && !/;|"""|\w\(|\[|\s=\s/.test(s)) return (s.length > 200 ? `${s.slice(0, 197)}...` : s).replace(/(?<!\.)\.$/, '');
  }
  return '';
};
/* What a script does with a path, read from its own lines: a path in quotes, or the name it was given. */
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const WRITES = /\b(?:write\w*|mkdir\w*|makedirs|rm\w*|unlink\w*|rename\w*|dump|save\w*|outfile|outDir|to_csv)\b|\bopen\([^)]*,\s*['"][wax]b?\+?['"]|(?:^|\s)>>?\s/i;
const READS = /\b(?:read\w*|open|load\w*|glob|rglob|listdir|scandir|iterdir|walk|exists\w*|is_?file|is_?dir|cat|import|from|require|source|rd|stat\w*)\b|^\s*\.\s/i;
/** → {reads, writes} of `found` (a pattern for the path itself) in this text. deeper: a use that goes on into a named place inside it is no use of it. */
function uses(t, found, folder) {
  const l = t.replace(/^\s*(?:#|\/\/|\*).*$/gm, '').split(/\n|;(?=\s)/), out = { reads: false, writes: false }, names = new Set();
  for (const x of l) if (found.test(x)) { const n = /(?:^|[\s,({])([A-Za-z_]\w*)\s*=(?!=)/.exec(x.slice(0, x.search(found)))?.[1]; if (n) names.add(n); }
  const by = [...names].map((n) => new RegExp(`(?<![\\w.])${n}(?!\\w)${folder ? `(?!\\s*[,+/]\\s*f?['"\`]/?[\\w-]|\\}?/[\\w-])` : ''}(?!\\s*=(?!=))`));
  for (const x of l) for (const re of [found, ...by]) {
    if (!re.test(x)) continue;
    const from = new RegExp(`\\bcop(?:y\\w*)\\(\\s*[^,]*(?:${re.source})`, 'i').test(x), to = /\bcopy\w*\(|(?:^|\s)cp\s/i.test(x) && !from;
    if (WRITES.test(x) || to) out.writes = true; else if (from || READS.test(x)) out.reads = true;
  }
  return out;
}
const JUNK = /^(?:node_modules|bower_components|build|dist|out|target|coverage|venv|DerivedData|Pods|__pycache__|shots|work|tmp|temp|\.(?!dev\.vars).*)$/i;
/** The scripts that a package, a Makefile or Gradle starts, and those they start. */
function started(files, text) {
  const all = files.filter((f) => SCRIPT.test(f.name)), out = new Set();
  let next = files.filter((f) => f.name === 'package.json' || /^makefile$/i.test(f.name) || /\.gradle(?:\.kts)?$/.test(f.name)).map((f) => (f.name === 'package.json' ? /"scripts"\s*:\s*\{[^}]*\}/.exec(text(f))?.[0] ?? '' : text(f)));
  for (let i = 0; i < 3 && next.length; i++) { const t = next.join('\n'); next = []; for (const f of all) if (!out.has(f) && f.name.length > 5 && new RegExp(`(?:^|[\\s"'\`/])${esc(f.name)}(?![\\w])`).test(t)) { out.add(f); if (i < 2) next.push(text(f)); } }
  return out;
}
const weigh = (n) => (n < 1000 ? `${n} bytes` : n < 1e6 ? `${Math.round(n / 1000)} KB` : n < 1e9 ? `${(n / 1e6).toFixed(n < 1e7 ? 1 : 0)} MB` : `${(n / 1e9).toFixed(1)} GB`);
function measure(paths) { // files and bytes, nothing opened
  let n = 0, size = 0; const go = [...paths];
  while (go.length && n < 200_000) { const p = go.pop(); let s; try { s = fs.lstatSync(p); } catch { continue; } if (s.isFile()) { if (!NOISE.test(path.basename(p))) { n++; size += s.size; } } else if (s.isDirectory()) try { for (const e of fs.readdirSync(p)) if (!/^(?:__pycache__|node_modules|\.vercel|\.git)$/.test(e)) go.push(path.join(p, e)); } catch {} }
  return { n, size };
}
/**
 * Files and folders that git leaves out and a build, test or release script reads. What the build writes itself, and what only
 * other loose scripts or papers speak of, is left alone. None is opened. → [{file, by:[..], made, here, at, says, count?, size?}]
 */
export function outside({ files, text, left, tilde, root }) {
  const loose = new Set(left.filter((l) => l.root === root).flatMap((l) => l.files)), looseDirs = left.filter((l) => l.root === root).flatMap((l) => l.dirs), ignored = (rel) => loose.has(rel) || looseDirs.some((d) => rel.startsWith(d));
  const run = started(files, text), all = files.filter((f) => SCRIPT.test(f.name) && !ignored(f.rel) && !/(?:^|\/)(?:test|tests|src|raw|scratch|tmp)\/|\.test\./.test(f.rel)), needy = all.filter((f) => run.has(f) || VERB.test(f.name) || STOPPERS.test(f.name) || DEPLOYS.test(text(f))).sort((a, b) => run.has(b) - run.has(a) || a.depth - b.depth);
  const asked = files.filter((f) => f.name === '.gitignore').flatMap((g) => text(g).split(/\r?\n/).map((l) => l.trim()).filter((l) => /^\/?[\w.-]+(?:\/[\w.-]+)*(?:\/\*{0,2})?$/.test(l)).map((l) => ({ at: path.posix.join(path.posix.dirname(g.rel), l.replace(/^\//, '').replace(/\/\*{0,2}$/, '')), dir: /\/\*{0,2}$/.test(l) || !path.basename(l).includes('.') })));
  const anywhere = (rel) => left.some((l) => fs.existsSync(path.join(l.root, rel))) || fs.existsSync(path.join(root, rel)), out = [];

  /* folders */
  const dirs = new Map(); // folder → {root, parts: what git leaves out in it, whole}
  for (const l of left) for (const e of [...l.dirs.map((d) => d.slice(0, -1)), ...l.files]) {
    if (e.split('/').some((p) => JUNK.test(p)) && !l.files.includes(e)) continue;
    for (let d = l.files.includes(e) ? path.posix.dirname(e) : e; d !== '.'; d = path.posix.dirname(d)) { const o = dirs.get(d) ?? dirs.set(d, { root: l.root, parts: [], whole: false }).get(d); if (o.root === l.root) { o.parts.push(e); o.whole ||= d === e; } }
  }
  for (const { at, dir } of asked) if (dir && !dirs.has(at) && !anywhere(at) && !at.split('/').some((p) => JUNK.test(p))) dirs.set(at, { root: '', parts: [], whole: true });
  const chosen = [];
  for (const [d, o] of [...dirs].sort((a, b) => a[0].split('/').length - b[0].split('/').length)) {
    if (chosen.some((c) => d.startsWith(`${c}/`)) || o.root && !o.whole && o.parts.length < 3 || o.parts.length && !o.whole && o.parts.every((p) => MADE.test(p))) continue;
    const one = !d.includes('/'), re = new RegExp(`${one ? `(?<=['"\`/}])` : '(?<![\\w-])'}${esc(d)}(?:(?=/?['"\`])(?!/?['"\`]\\s*[,/]\\s*['"\`]\\w)|(?=/[*{$<%]))`), use = needy.map((f) => [f, uses(text(f), re, true)]);
    if (use.some(([f, u]) => u.writes && run.has(f))) continue; // the build makes it
    const by = use.filter(([, u]) => u.reads && !u.writes).map(([f]) => f); if (!by.length || !o.root && use.some(([, u]) => u.writes)) continue;
    const m = o.root ? measure(o.whole ? [path.join(o.root, d)] : o.parts.map((p) => path.join(o.root, p))) : null;
    if (m && !m.n) continue;
    chosen.push(d); out.push({ file: d, by: by.slice(0, 3), here: !!o.root, at: !o.root || o.root === root ? '' : tilde(o.root), says: '', made: false, ...(m ? { count: m.n, size: weigh(m.size) } : {}) });
  }

  /* single files */
  const seen = new Map();
  for (const { root: r, files: l } of left) for (const f of l) if (!isSecretFile(path.basename(f)) && !chosen.some((c) => f.startsWith(`${c}/`)) && !(r !== root && files.some((x) => x.rel === f))) (seen.get(f) ?? seen.set(f, []).get(f)).push(r);
  for (const { at, dir } of asked) { const base = path.basename(at); if (!dir && base.includes('.') && !MADE.test(at) && !NOISE.test(base) && !isSecretFile(base) && !anywhere(at) && ![...seen.keys()].some((f) => path.basename(f) === base)) seen.set(at, []); }
  for (const [f, roots] of seen) {
    const base = path.basename(f), dot = base[0] === '.', made = MADE.test(f); if (base.length < 5) continue;
    const re = new RegExp(`(?<![\\w-])${esc(base)}(?![\\w-])`), dir = f.split('/')[0], use = needy.filter((p) => p.rel !== f && re.test(text(p))).map((p) => [p, uses(text(p), re)]);
    if (!dot && !(made && /\.\w+$/.test(f) && !/\.gen\./.test(f)) && use.some(([p, u]) => u.writes && run.has(p)) || /\.gen\./.test(f) && use.some(([, u]) => u.writes)) continue;
    const by = use.filter(([, u]) => dot || made || u.reads && !u.writes).map(([p]) => p).sort((a, b) => (b.rel.split('/')[0] === dir) - (a.rel.split('/')[0] === dir))[0];
    if (by) out.push({ file: f, by: [by], made, here: roots.length > 0, at: roots.includes(root) || !roots.length ? '' : tilde(roots[0]), says: sentence(text(by), base) });
  }
  // One name in two places is one file to know of
  return out.sort((a, b) => !!a.at - !!b.at || b.here - a.here).filter((o, i, l) => o.count || l.findIndex((x) => path.basename(x.file) === path.basename(o.file)) === i).sort((a, b) => a.made - b.made || !!b.count - !!a.count || a.file.length - b.file.length).slice(0, 8);
}
/** The words for it. */
export function sayOutside(o, code, bare) {
  const by = o.by.map((f) => f.rel), many = o.count !== undefined, them = many ? 'them' : 'it', where = o.at ? code(o.at) : 'this folder';
  return `${code(o.file)} ${many ? `holds ${o.count < 1000 ? o.count : `about ${Math.round(o.count / 1000) * 1000}`} ${o.count === 1 ? 'file' : 'files'}, ${o.size},${o.count === 1 ? ' that is' : ' that are'}` : 'is'} not in git, and ${by.length > 1 ? `${by.slice(0, -1).join(', ')} and ${by.at(-1)} need` : `${by[0]} needs`} ${them}. ${many ? 'They are' : 'It is'} ${o.here ? `in ${where}, only on the computer this was read on${many ? ': copy them before you run those elsewhere' : ''}` : `not on this computer: ask for ${them}`}${o.says && !o.made ? `. It says there: "${bare(o.says)}"` : ''}${/^\./.test(path.basename(o.file)) ? '. Never show what is in it' : ''}`;
}

/* ---------- programs of this computer only ---------- */

/** Small scripts in ~/.local/bin and ~/bin: [{name, path, says}]. A program that was installed there (a link, a binary) is none. */
export function ownPrograms(home = os.homedir()) {
  const out = [];
  for (const d of ['.local/bin', 'bin']) { let l = []; try { l = fs.readdirSync(path.join(home, d)); } catch {} for (const name of l) {
    const p = path.join(home, d, name); let s; try { s = fs.lstatSync(p); } catch { continue; }
    if (name.length < 3 || !/^[\w.-]+$/.test(name) || !s.isFile() || s.size > 100_000 || !(s.mode & 0o111)) continue;
    let t = ''; try { t = fs.readFileSync(p, 'utf8'); } catch {}
    if (/^#!/.test(t)) out.push({ name, path: `~/${d}/${name}`, says: saysOfItself(t.replace(new RegExp(`(^|["'#\\s])${esc(name)}\\b[^:\\n]{0,40}:\\s*`), '$1')).replace(/\.$/, '') });
  } }
  return out;
}
/** Does a command in this text start with that program? */
export const startsWith = (t, name) => new RegExp(`(?:^|[\`'"“]|&& |; |\\| |[A-Z_]=\\S+ )(?:~/\\.local/bin/|~/bin/)?${esc(name)} (?=[\\w./])`).test(t);

/* ---------- once, or every day ---------- */

const MAKES = /\b(?:d1|r2 bucket|kv[ :]namespace|pages project|queues|vectorize) create\b|\bsecret put\b|\bsecrets? (?:set|bulk)\b|\bopenssl rand\b|\bkeytool\b.*-genkey|\bcreatedb\b|\b(?:vercel|netlify|firebase|supabase|gh|wrangler|fly|flyctl|railway|heroku)\s+(?:auth |repo )?(?:login|link|init|create)\b|\b(?:gcloud|aws)\b.*\bcreate\b|\bgit (?:clone|init)\b|\b(?:npm|pnpm|yarn) (?:init|create)\b/i;
const ONCE = /\bfirst[- ]time\b|\bone[- ]time\b|\b(?:only|just) once\b|\bonce\b(?! \w+ (?:is|are|has|have)\b)|\bfrom (?:scratch|zero)\b|\bbefore the first\b|\bnew (?:account|server|machine|project)\b/i;
const CREATES = /\b(?:make|create|open|sign up|register|buy|set up)\b[^.;]{0,50}\b(?:accounts?|databases?|buckets?|projects?|domain|workspace|tokens?|(?:api )?keys?|repository|D1|R2)\b/i;
/** Is this list about setting up, which is done once? texts: its commands, or (prose) its steps in words */
export const once = (head, texts, prose) => ONCE.test(head) || texts.some((t) => MAKES.test(t) || prose && CREATES.test(t));
export const DEPLOYS = /(?:[\w./&;= -]*\s)?(?:npx )?(?:wrangler (?:pages )?deploy|vercel (?:deploy|--prod)|netlify deploy|firebase deploy|fly(?:ctl)? deploy|npm publish|npm run (?:deploy|release|publish))\b[^`]*/;
/** An id in a config file that nobody's cloud gave out: "put-it-here", zeros. */
export const standIn = (id, kind) => typeof id === 'string' && id !== '' && !((kind === 'd1' ? /^[0-9a-f]{8}-[0-9a-f-]{27}$/i : /^[0-9a-f]{32}$/i).test(id) && !/^[0-]+$/.test(id));

/* ---------- scripts, versions, what stops a build ---------- */

const RUN = { py: 'python3', sh: 'bash', rb: 'ruby', ts: 'npx tsx' };
const VERB = /^(?:make|build|check|verify|validate|publish|sync|index|lock|run|test|gen|generate|import|export|seed|deploy|release|backup|restore|fetch|update|convert|render|serve|pages|lint|migrate|refund|proof|bump|sign|upload|push|pull|clean|draw|cut|tcheck|audit)(?:[-_.]|$)|(?:check|test|build|sync|verify)\.\w+$/i;
/** The first words a script says about itself: its first comment, or its docstring. */
export function saysOfItself(t) {
  const l = t.replace(/^#!.*\r?\n/, '').replace(/^(?:\s*(?:#.*coding[:=].*|['"]use strict['"];?|import .*|from .* import .*|set -.*))*\s*/, '');
  const m = /^(?:[rbu]?("""|''')\s*([\s\S]*?)\1|((?:[ \t]*(?:#|\/\/)[^\n]*\n?)+)|\/\*+([\s\S]*?)\*\/)/.exec(l); if (!m) return '';
  const s = (m[2] ?? m[3] ?? m[4]).split(/\r?\n/).map((x) => x.replace(/^\s*(?:#+|\/\/+|\*)\s?/, '').trim()).join(' ').replace(/^[\s*-]+/, '').replace(/^[\w./-]+\.(?:py|m?js|sh|rb|ts)\s*(?::|-|,)\s*/i, '').replace(/^(?:python3?|node|bash|sh|npx tsx) \S+[^:]{0,40}?\s*:\s+/, '').replace(/\s+/g, ' ').trim();
  const l2 = s.split(/(?<=[.!?])\s+(?=[A-Z`'"(])/), one = (l2[0] ?? '').split(/\s+/).length < 4 && l2[1] ? `${l2[0]} ${l2[1]}` : l2[0] ?? '';
  return /^(?:eslint|@ts-|prettier|copyright|license|spdx|type:|noqa|pylint)/i.test(one) || one.split(/\s+/).length < 3 ? '' : one.length > 150 ? `${one.slice(0, 147)}...` : one;
}
/** [{dir, list:[{cmd, says}]}] */
export function scripts({ files, text, papers }) {
  const by = new Map(), told = papers.map((f) => text(f)).join('\n');
  for (const f of files) {
    if (!SCRIPT.test(f.name) || f.depth < 1 || f.depth > 4 || !/(?:^|\/)(?:tools?|scripts?|mocks?|ops|jobs|tasks)\//.test(f.rel) && !(f.name.endsWith('.sh') && f.depth <= 2 && VERB.test(f.name)) || /(?:^|\/)(?:src|test|tests|vendor|fixtures|lib)\//.test(f.rel) || /^(?:_|test_)|\.(?:test|spec|config)\./.test(f.name)) continue;
    const named = told.includes(f.rel) || told.includes(`${path.posix.basename(path.posix.dirname(f.rel))}/${f.name}`);
    if (!named && !VERB.test(f.name) && !DEPLOYS.test(text(f))) continue;
    const says = saysOfItself(text(f)); if (!says) continue;
    const d = path.posix.dirname(f.rel); (by.get(d) ?? by.set(d, []).get(d)).push({ cmd: `${RUN[f.name.split('.').pop()] ?? 'node'} ${/\s/.test(f.rel) ? `"${f.rel}"` : f.rel}`, says, n: named + VERB.test(f.name) });
  }
  return [...by].map(([dir, l]) => ({ dir, list: l.sort((a, b) => b.n - a.n).slice(0, 14) })).slice(0, 8);
}
/** What a build or release script refuses, in its own words, when they name a file or say what to run. */
export function stops(t) {
  const out = [];
  for (const m of t.matchAll(/(?:\bthrow (?:new )?\w*Error\(\s*|\b(?:die|fail|sys\.exit|SystemExit|abort)\(\s*f?|\becho\s+)(['"`])((?:\\.|(?!\1).){12,260})\1/g)) {
    const s = m[2].replace(/\$\{(?:[^{}]|\{[^{}]*\})*\}/g, '...').replace(/\\(['"`])/g, '$1').trim();
    if (/^echo/.test(m[0]) && !/exit 1/.test(t.slice(m.index, m.index + m[0].length + 30))) continue;
    if (s.startsWith('...') && s.split(/\s+/).length < 5) continue;
    if (/[\w-]+\/[\w./-]+\.\w{2,5}\b|\b[\w-]+\.(?:json|md|apk|zip|toml|sql|txt)\b|\brun ["'`(]|npm run|\bis missing\b/.test(s) && !out.includes(s)) out.push(s.length > 170 ? `${s.slice(0, 167)}...` : s);
  }
  return out.slice(0, 6);
}
export const STOPPERS = /^(?:build|sync|deploy|release|publish|pages|ship|prepublish)[\w-]*\.(?:m?js|cjs|ts|py|sh)$/i;
export const NEWS = /^(?:changelog|changes|notes|whats-?new|release-?notes|releases)\.(?:md|json|txt)$/i;
