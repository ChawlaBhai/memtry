// The papers of a project: every document the person or their agents wrote in it, and why the others are left out.
// Nothing is opened but the documents themselves, and those only to count words and notice a change.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitDirs, run } from './git.mjs';
import { isSecretFile, look, TRANSLATED } from './draft.mjs';
import { places } from './playbook.mjs';

export const tilde = (p) => { const h = os.homedir(); return p === h || p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p; };
const DOC = /\.(?:md|mdx|mdc|markdown|rst|adoc|org)$/i, RULES = /^\.(?:cursorrules|windsurfrules|clinerules|goosehints)$/i;
/** A .txt is a paper only when its name says so: most are data. */
const TEXT = /^(?:readme|notes?|to-?do|plan|ideas?|roadmap|brief|spec|context|decisions?|hand-?off|status|journal|meetings?|summary|research|strategy|runbook|how[-_ ]?to|setup|questions|feedback)(?:[-_ .].*)?\.txt$/i;
const isPaper = (n) => DOC.test(n) || TEXT.test(n) || RULES.test(n);
const THEIRS = /^(?:node_modules|bower_components|vendor|vendored|third[-_]?party|external|externals|Pods|site-packages|\.venv|venv|\.gradle|\.cargo|deps)$/i;
const MADE = /^(?:dist|build|out|target|coverage|DerivedData|__pycache__|\.next|\.nuxt|\.svelte-kit|\.wrangler|\.vercel|\.turbo|\.cache|\.git|\.hg|\.svn|\.idea|cache|logs?|tmp|temp)$/i;
/** Folders with a dot in front where people and agents keep notes. */
const DOTS = /^\.(?:github|claude|cursor|planning|kiro|agents?|gemini|codex|windsurf|clinerules|specify|notes|docs|ai)$/i;
const TOOLS = /(?:^|\/)\.[\w-]+\/(?:skills|plugins|commands|agents|hooks|get-shit-done|cache|worktrees|projects|templates|references|workflows)(?:\/|$)/i;
const PRODUCT = /^(?:content|contents|posts|_posts|blog|articles|data|datasets?|raw|fixtures?|testdata|__tests__|tests?|public|static|assets|locales|i18n|examples?|samples|templates?|snippets|scaffolds?)$/i;
const DATA = /^(?:data|datasets?|raw|fixtures?|testdata|templates?|scaffolds?)$/i;
const STANDARD = /^(?:code[-_]of[-_]conduct|licen[cs]es?|copying|notice|third[-_ ]?party.*|pull_request_template|issue_template|bug_report|feature_request|authors|contributors|funding)(?:[-_.].*)?$/i;
const TOOLMADE = /\b(?:auto-?generated|automatically generated|do not edit|generated (?:by|from|with)|bootstrapped with \[?`?create-|this template provides a minimal setup)\b/i;
const LICENCE = /^(?:licen[cs]e|copying)(?:[-_.].*)?$/i;
const MANIFEST = /^(?:package\.json|pyproject\.toml|requirements\.txt|Cargo\.toml|go\.mod|pom\.xml|build\.gradle(?:\.kts)?|Gemfile|composer\.json|pubspec\.yaml|Package\.swift|index\.html)$/;
const MANY = 60; // more papers than this beside each other are a collection, not notes
const HUGE = 3_000_000;

const mark = (b) => createHash('sha256').update(b).digest('hex').slice(0, 12);
export const wordsIn = (t) => (t.match(/\S+/g) || []).length;
/** Text of a paper, or null when it is no text or can't be opened. A link is never followed. */
export function open(p) {
  let fd;
  try {
    fd = fs.openSync(p, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    const st = fs.fstatSync(fd); if (!st.isFile() || st.size > HUGE) return null;
    const b = fs.readFileSync(fd); return b.includes(0) ? null : { text: b.toString('utf8').replace(/^\ufeff/, ''), h: mark(b), m: Math.round(st.mtimeMs), s: st.size };
  } catch { return null; } finally { if (fd !== undefined) fs.closeSync(fd); }
}

/** Which papers come first: what agents must follow, what it is, where it stands, why it is so, then the newest. */
const FIRST = [/^(?:claude|agents|gemini)(?:\.local)?\.md$|^\.\w+rules$|copilot-instructions/i, /^readme/i, /^(?:status|now|next|plan|to-?dos?|tasks|roadmap|hand-?off|state|progress|sync)/i, /decision|adr|architect|prd|spec|product|context|strategy|brief/i, /deploy|release|runbook|support|setup|ops|test/i];
export const weightOf = (rel) => { const n = path.posix.basename(rel), i = FIRST.findIndex((r) => r.test(n)); return (i < 0 ? 6 : i) + (rel.split('/').length > 3 ? 1 : 0); };

/** One folder → {files:[{rel, path, m, s}], left:Map} */
async function walk(root, others) {
  const files = [], left = new Map(), all = [], leave = (rel, why, n = 1) => { const o = left.get(`${rel}|${why}`); if (o) o.n += n; else left.set(`${rel}|${why}`, { path: rel || '.', why, n }); };
  let coded = false, seen = 0;
  const queue = [['', 0]], homes = new Map();
  while (queue.length && seen < 60_000) {
    const [dir, depth] = queue.shift(); let l; try { l = fs.readdirSync(path.join(root, dir), { withFileTypes: true }); } catch { if (dir) leave(dir, "can't be opened"); continue; }
    const names = l.map((e) => e.name); seen += l.length;
    if (depth <= 2 && names.some((n) => MANIFEST.test(n))) coded = true;
    if (dir && names.includes('.git')) { if (!others.has(real(path.join(root, dir)))) leave(dir, 'another repository inside it'); continue; }
    if (dir && names.some((n) => LICENCE.test(n))) homes.set(dir, names.find((n) => LICENCE.test(n)));
    for (const e of l.sort((a, b) => (a.name < b.name ? -1 : 1))) {
      const rel = dir ? `${dir}/${e.name}` : e.name;
      if (e.isDirectory()) {
        if (THEIRS.test(e.name)) { if (e.name !== '.venv' && e.name !== '.gradle') leave(rel, 'code of others'); continue; }
        if (MADE.test(e.name) || e.name[0] === '.' && !DOTS.test(e.name)) continue;
        if (depth < 12) queue.push([rel, depth + 1]);
      } else if (isPaper(e.name)) {
        if (e.isSymbolicLink()) { leave(rel, 'only a link to another file'); continue; }
        if (e.isFile()) all.push(rel);
      }
    }
  }
  if (queue.length) leave('', 'more files than Memtry looks through; the deepest folders were not reached');
  // A folder with a licence of its own that came in one go is somebody else's work
  const text = (rel) => { try { return fs.readFileSync(path.join(root, rel), 'utf8').replace(/\s+/g, ' ').trim(); } catch { return ''; } }, top = homes.size ? fs.readdirSync(root).find((n) => LICENCE.test(n)) : '', foreign = [];
  for (const [d, n] of homes) {
    if (top && text(top) === text(`${d}/${n}`)) continue;
    const r = await run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-C', root, 'log', '--format=%h', '-n', '3', '--', d]);
    if (!r.ok || r.out.trim().split('\n').filter(Boolean).length <= 2) foreign.push(d);
  }
  const beside = new Map(); for (const rel of all) { const d = path.posix.dirname(rel); beside.set(d, (beside.get(d) ?? 0) + 1); }
  const crowd = new Map();
  for (const rel of all) {
    const n = path.posix.basename(rel), dirs = rel.split('/').slice(0, -1), group = (i) => dirs.slice(0, i + 1).join('/');
    const far = foreign.find((d) => rel.startsWith(`${d}/`)); if (far) { leave(far, 'has a licence of its own and came in one piece, so it looks like the work of others'); continue; }
    if (isSecretFile(n)) { leave(rel, 'its name says that it holds keys, so it is never opened'); continue; }
    if (STANDARD.test(n) || TRANSLATED.test(n)) { leave(rel, 'a standard text or a translation'); continue; }
    const tool = TOOLS.exec(rel); if (tool) { leave(rel.slice(0, tool.index + tool[0].length).replace(/\/$/, ''), 'files of an agent tool'); continue; }
    const inDocs = dirs.some((d) => /^(?:docs?|notes?|planning|\.planning|wiki|adr|decisions)$/i.test(d));
    const deep = dirs.findIndex((d) => DATA.test(d)), i = deep >= 0 ? deep : inDocs || !coded || FIRST.slice(0, 2).some((r) => r.test(n)) ? -1 : dirs.findIndex((d) => PRODUCT.test(d)); if (i >= 0) { leave(group(i), 'part of the product, a template or data, not notes about it'); continue; }
    let st; try { st = fs.lstatSync(path.join(root, rel)); } catch { continue; }
    if (!st.size) continue;
    if (st.size > HUGE) { leave(rel, 'larger than 3 MB'); continue; }
    const f = { rel, path: path.join(root, rel), m: Math.round(st.mtimeMs), s: st.size }, d = path.posix.dirname(rel);
    if (beside.get(d) > MANY) (crowd.get(d) ?? crowd.set(d, []).get(d)).push(f); else files.push(f);
  }
  for (const [d, l] of crowd) { l.sort((a, b) => weightOf(a.rel) - weightOf(b.rel) || b.m - a.m); files.push(...l.slice(0, MANY / 2)); leave(d, `${l.length} papers beside each other: the ${MANY / 2} first and newest are read`, l.length - MANY / 2); }
  return { files, left: [...left.values()], coded };
}
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };

/**
 * Every paper of a project, each once, from the newest working copy of each of its repositories.
 * @param {string[]} paths its folders  @param {{known?:(p:string)=>object|undefined, count?:boolean, shut?:(p:string)=>boolean}} [o]
 * known: what was noted about a file before, so an unchanged one is not opened again. count: only sizes, nothing is opened.
 * @returns {Promise<{roots:string[], files:{path,rel,root,m,s,h?,w}[], left:{path,n,why}[]}>}
 */
export async function papers(paths, { known = () => undefined, count = false, shut = () => false } = {}) {
  const { repos, loose, twins } = await places(paths), roots = [...repos.map((g) => g.dir), ...loose].filter((d) => !shut(d)), others = new Set(roots.map(real)), out = [], left = [], texts = new Map();
  for (const root of roots) {
    const w = await walk(root, others), name = roots.length > 1 ? `${path.basename(root)}/` : '';
    left.push(...w.left.map((l) => ({ ...l, path: name + l.path })));
    for (const f of w.files.filter((x) => !shut(x.path))) {
      const p = tilde(f.path), k = known(p), row = { path: p, rel: name + f.rel, root: tilde(root), m: f.m, s: f.s };
      if (count) { out.push({ ...row, w: Math.round(f.s / 6.2) }); continue; }
      let h = k?.h, words = k?.w, made = false;
      if (!k || k.m !== f.m || k.s !== f.s) { const t = open(f.path); if (!t) { left.push({ path: row.rel, n: 1, why: 'not plain text, or it can\'t be opened' }); continue; } h = t.h; words = wordsIn(t.text); made = TOOLMADE.test(t.text.slice(0, 600)) && words < 1500 || /^(?:<!--|#|>)?[^\n]{0,80}\b(?:auto-?generated|do not edit)\b/i.test(t.text); }
      if (made) { left.push({ path: row.rel, n: 1, why: 'made by a program or left over from a starter kit' }); continue; }
      if (!words) continue;
      if (texts.has(h)) { left.push({ path: row.rel, n: 1, why: `the same text as ${texts.get(h)}` }); continue; }
      texts.set(h, row.rel); out.push({ ...row, h, w: words });
    }
  }
  for (const t of twins) left.push({ path: tilde(t.dir), n: 1, why: 'another copy of the same repository' });
  out.sort((a, b) => weightOf(a.rel) - weightOf(b.rel) || b.m - a.m);
  return { roots: roots.map(tilde), files: out, left };
}

/** The files of the code that say most about how it is built: where it starts, the shape of its data, how it goes out. */
const ENTRY = /^(?:main|index|app|server|cli|worker|manage|program|MainActivity|\w+Application|App|ContentView)\.(?:m?[jt]sx?|cjs|py|go|rs|kt|java|swift|rb|php|cs|dart)$/;
const SHAPE = /^(?:schema\.(?:prisma|sql|graphql|[jt]s|rb)|models?\.(?:py|[jt]s|rb|go)|Store\.kt|\w*(?:Dao|Database)\.kt|types\.[jt]s|routes?\.(?:[jt]s|py|rb))$/;
const OUT = /^(?:Dockerfile|docker-compose\.ya?ml|fly\.toml|vercel\.json|wrangler\.(?:toml|jsonc?)|netlify\.toml|Procfile|render\.yaml|app\.json|deploy[\w-]*\.(?:sh|m?js|ya?ml)|release[\w-]*\.(?:sh|m?js|ya?ml))$/i;
export function codeOf(roots, max = 12) {
  const out = [];
  for (const root of roots) {
    const all = look(root, 6000).map((f) => ({ ...f, rel: path.relative(root, f.path).split(path.sep).join('/') })).filter((f) => !isSecretFile(f.name) && !/(?:^|\/)(?:tests?|__tests__|examples?|fixtures?|templates?|third[-_]?party|external)\//i.test(f.rel));
    const near = (re, n) => all.filter((f) => re.test(f.name)).sort((a, b) => a.depth - b.depth || (a.rel < b.rel ? -1 : 1)).slice(0, n);
    const moves = all.filter((f) => /(?:^|\/)(?:migrations|drizzle)\/.*\.sql$/.test(f.rel)).sort((a, b) => (a.rel < b.rel ? -1 : 1));
    let flows = []; try { flows = fs.readdirSync(path.join(root, '.github', 'workflows')).filter((n) => /\.ya?ml$/.test(n)).slice(0, 2).map((n) => ({ path: path.join(root, '.github', 'workflows', n), rel: `.github/workflows/${n}` })); } catch { /* none */ }
    out.push(...[...near(MANIFEST, 2).filter((f) => f.name !== 'index.html'), ...near(ENTRY, 4), ...near(SHAPE, 3), ...moves.slice(0, 1), ...moves.slice(1).slice(-1), ...near(OUT, 3), ...flows].map((f) => tilde(f.path)));
  }
  return [...new Set(out)].slice(0, max);
}
export const isRepo = (d) => !!gitDirs(d);
