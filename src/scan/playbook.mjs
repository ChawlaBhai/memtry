// Reads what a project's own files and its git say about working on it: folders, branches, commands, addresses, switches,
// names of keys, data. No agent, no network, nothing is run except git, and git only reads. The text of a .env file, a key
// file or a keystore is never opened; of a sample (.env.example) only the names are taken.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { cleanRemote, gitDirs, hasGit, remoteKey, run } from './git.mjs';
import { DEPLOYS, leftOut, NEWS, once, outside, sayOutside, scripts as told, standIn, STOPPERS, stops } from './needs.mjs';
import { isSecretFile, liveLink, look, readSome, SAMPLE, TRANSLATED } from './draft.mjs';
import { maskAll } from '../text.mjs';

const DAY = 864e5;
const tilde = (p) => { const h = os.homedir(); return p === h || p.startsWith(h + path.sep) ? '~' + p.slice(h.length) : p; };
const isDir = (p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } };
const there = (p) => { try { fs.statSync(p); return true; } catch (e) { return e.code !== 'ENOENT' && e.code !== 'ENOTDIR'; } };
const isFile = (p) => { try { return fs.lstatSync(p).isFile(); } catch { return false; } };
const real = (p) => { try { return fs.realpathSync(p); } catch { return p; } };
const uniq = (l) => [...new Set(l)];
const cut = (s, n) => (s.length > n ? `${s.slice(0, n - 3).trimEnd()}...` : s);
const cap = (s) => s.replace(/^./, (c) => c.toUpperCase());
const date = (unix) => new Date(unix * 1000).toISOString().slice(0, 10);
const code = (s) => `\`${s.replace(/`/g, "'")}\``;
/** No line leaves here with a secret in it: not a known kind, not a login inside an address. */
export const safe = (s) => maskAll(String(s).replace(/(\b[a-z][a-z0-9+.-]*:\/\/)[^\s/@'"`]+@/gi, '$1').replace(/\s+/g, ' ').trim());

/* ---------- which folders ---------- */

const remoteOf = (common) => { const l = [...readSome(path.join(common, 'config')).matchAll(/^\s*\[remote "(.+)"\]([^[]*)/gm)].map((m) => [m[1], /^\s*url\s*=\s*(.+)$/m.exec(m[2])?.[1] ?? '']); return remoteKey(((l.find(([n]) => n === 'origin') ?? l[0])?.[1] ?? '').replace(/^["']|["']$/g, '')); };

/** The folders that hold code, one per git repository, the newest worktree of each. A folder that is no repository may hold some. */
export async function places(paths) {
  const found = new Map(), loose = [], git = await hasGit();
  const take = (dir) => { const d = gitDirs(dir); if (!d) return false; const k = real(d.common); if (!found.has(k)) found.set(k, dir); return true; };
  for (const p of uniq(paths.filter(isDir).map(real))) {
    let up = p, hit = false;
    for (let i = 0; i < 4 && up !== path.dirname(up) && up !== real(os.homedir()); i++, up = path.dirname(up)) if (take(up)) { hit = true; break; }
    if (hit) continue;
    const subs = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }).filter((e) => e.isDirectory() && !/^\.|^node_modules$/.test(e.name)).slice(0, 60).map((e) => path.join(d, e.name)); } catch { return []; } };
    const below = subs(p);
    for (const s of below) if (take(s)) hit = true; else for (const t of subs(s)) if (take(t)) hit = true;
    if (!hit) loose.push(p);
  }
  const out = [];
  for (const [common, dir] of found) {
    const main = path.basename(common) === '.git' ? path.dirname(common) : dir;
    const r = git ? await run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-C', dir, 'for-each-ref', '--count=60', '--sort=-committerdate', '--format=%(committerdate:unix)%09%(refname:short)%09%(worktreepath)%09%(upstream:short)%09%(upstream:track,nobracket)', 'refs/heads']) : { ok: false, out: '' };
    const branches = r.out.split('\n').filter(Boolean).map((l) => { const [at, name, tree, up, track] = l.split('\t'); return { at: +at, name, dir: tree && isDir(tree) ? tree : '', up, track }; });
    const top = branches[0], open = branches.find((b) => b.dir);
    // Work goes on in the newest folder that is open; a newer branch that nobody has open is said, not read
    out.push({ common, main, dir: open?.dir || (isDir(main) ? main : dir), branches, top, open, at: top?.at ?? 0, remote: remoteOf(common) });
  }
  out.sort((a, b) => b.at - a.at);
  // Two clones of one repository: the one with the newest work is read, the other only named
  const repos = [], twins = [];
  for (const g of out) { const same = g.remote && repos.find((x) => x.remote === g.remote); if (same) twins.push({ of: same, dir: g.main, older: g.at < same.at }); else repos.push(g); }
  return { repos: repos.slice(0, 4), twins, loose: found.size ? [] : loose.slice(0, 2) };
}

/** The commit a folder is on, from its files. '' when there is none. */
export function headAt(dir) {
  const d = gitDirs(dir), text = (...p) => { try { return fs.readFileSync(path.join(...p), 'utf8').trim(); } catch { return ''; } };
  if (!d) return '';
  const head = text(d.own, 'HEAD'), ref = /^ref: (.+)$/.exec(head)?.[1];
  return (!ref ? head : text(d.own, ref) || text(d.common, ref) || text(d.common, 'packed-refs').split('\n').find((l) => l.endsWith(` ${ref}`))?.split(' ')[0] || '').slice(0, 10);
}
/** Every branch name a folder's repository knows, here and as last seen on its remotes. */
export function branchesOf(dir) {
  const d = gitDirs(dir), out = new Set();
  if (!d) return out;
  const go = (at, name) => { let l = []; try { l = fs.readdirSync(at, { withFileTypes: true }); } catch {} for (const e of l) if (e.isDirectory()) go(path.join(at, e.name), `${name}${e.name}/`); else out.add(name + e.name); };
  go(path.join(d.common, 'refs', 'heads'), '');
  let r = []; try { r = fs.readdirSync(path.join(d.common, 'refs', 'remotes')); } catch {}
  for (const x of r) go(path.join(d.common, 'refs', 'remotes', x), '');
  try { for (const m of fs.readFileSync(path.join(d.common, 'packed-refs'), 'utf8').matchAll(/ refs\/(?:heads|remotes\/[^/\s]+)\/(\S+)/g)) out.add(m[1]); } catch {}
  return out;
}

/* ---------- small readers ---------- */

const json = (t) => { try { return JSON.parse(t); } catch { try { return JSON.parse(t.replace(/("(?:\\.|[^"\\])*")|\/\/[^\n]*|\/\*[\s\S]*?\*\//g, (m, s) => s ?? '').replace(/,(\s*[}\]])/g, '$1')); } catch { return null; } } };
/** As much TOML as a wrangler file needs: tables, lists of tables, strings, numbers, lists on one line. */
function toml(text) {
  const root = {}; let at = root;
  for (const raw of text.split(/\r?\n/)) {
    const l = raw.trim();
    if (!l || l[0] === '#') continue;
    const t = /^(\[\[?)\s*([\w.-]+)\s*\]\]?/.exec(l);
    if (t) {
      const keys = t[2].split('.'), last = keys.pop();
      let o = root; for (const k of keys) { o = o[k] ??= {}; if (Array.isArray(o)) o = o.at(-1) ?? {}; }
      if (t[1] === '[[') { if (!Array.isArray(o[last])) o[last] = []; o[last].push(at = {}); } else at = o[last] ??= {};
      continue;
    }
    const m = /^([\w-]+|"[^"]+")\s*=\s*(.+?)\s*$/.exec(l); if (!m) continue;
    const v = m[2], s = /^"((?:\\.|[^"\\])*)"|^'([^']*)'/.exec(v);
    at[m[1].replace(/"/g, '')] = s ? s[1] ?? s[2] : /^(true|false)\b/.test(v) ? v.startsWith('true') : /^-?[\d_.]+/.test(v) ? Number(/^-?[\d_.]+/.exec(v)[0].replace(/_/g, '')) : v[0] === '[' ? [...v.matchAll(/"([^"]*)"/g)].map((x) => x[1]) : '';
  }
  return root;
}
const SECRETISH = /(?:SECRET|TOKEN|PASSWORD|PASSWD|PASSPHRASE|PRIVATE|CREDENTIAL|WEBHOOK|SALT|(?:^|_)(?:KEY|KEYS|AUTH|PAT|PIN|DSN|JWT|OTP)(?:_|$)|_(?:ID|URL)$(?<=(?:KEY_ID|DATABASE_URL|REDIS_URL|MONGO_URL|POSTGRES_URL|DB_URL)))/;
const NAME = /\b[A-Z][A-Z0-9]*(?:_[A-Z0-9]+)+\b/g;

const RUNS = /^(?:\$\s+|%\s+|>\s+)?(?:sudo |time |env |export )?(?:[A-Z][A-Z0-9_]*=\S*\s+)*(?:npm|npx|pnpm|pnpx|yarn|bunx?|node|deno|git|gh|cd|python3?|pip3?|pipx|uvx?|poetry|cargo|rustup|go|make|cmake|docker|docker-compose|wrangler|vercel|netlify|firebase|flyctl|fly|supabase|adb|curl|brew|psql|sqlite3|bash|sh|zsh|java|javac|kotlinc|gradle|xcodebuild|xcrun|swift|open|cp|mv|mkdir|ls|cat|export|source|echo|ssh|scp|rsync|terraform|kubectl|php|composer|ruby|bundle|rails|flutter|dart|expo|eas|tsx?|tsc|vitest|jest|playwright|prisma|drizzle-kit|\.{1,2}\/\S*[^/\s]|~\/\S*[^/\s]|\/\S*[^/\s]|[A-Z][A-Z0-9_]*=\S+$)(?=\s|$)/;
/** [{head, cmds:[{cmd, note}]}]: the command blocks of a Markdown file, fenced or indented, under the heading they stand in. */
export function blocks(text) {
  const out = [], lines = text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/);
  let head = '', buf = null, fence = '', lang = '';
  const close = () => {
    if (buf) {
      const l = buf.join('\n').replace(/\\\n\s*/g, ' ').split('\n').map((x) => x.trim()).filter(Boolean), cmds = [];
      let note = '';
      for (const x of l) {
        if (/^#/.test(x)) { note = x.replace(/^#+\s*/, ''); continue; }
        if (!RUNS.test(x)) { if (cmds.length && lang !== 'indent') continue; note = ''; continue; }
        const m = /^(.*?)(?:\s+#\s+(.*))?$/.exec(x.replace(/^[$%>]\s+/, ''));
        cmds.push({ cmd: m[1].trim(), note: [note, m[2]].filter(Boolean).join('. ') }); note = '';
      }
      if (cmds.length && (lang !== 'indent' || cmds.length * 2 >= l.length)) out.push({ head, cmds });
    }
    buf = null;
  };
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i], f = /^\s*(```+|~~~+)\s*([\w-]*)/.exec(l);
    if (fence) { if (f && f[1][0] === fence) { close(); fence = ''; } else buf?.push(l); continue; }
    if (f) { close(); fence = f[1][0]; lang = f[2].toLowerCase(); buf = /^(|sh|bash|zsh|shell|console|terminal|shell-session|fish|powershell|text)$/.test(lang) ? [] : null; continue; }
    if (/^(?: {4}|\t)\S/.test(l) && (buf || !lines[i - 1]?.trim())) { if (!buf) { buf = []; lang = 'indent'; } buf.push(l); continue; }
    if (buf && l.trim()) close();
    const h = /^#{1,6}\s+(.*?)\s*#*$/.exec(l);
    if (h) head = h[1].replace(/[*_`]|\[([^\]]*)\]\([^)]*\)/g, (_, t) => t ?? '').trim();
  }
  close();
  return out;
}
const SHIPS = /\b(?:deploy|deploying|release|releasing|publish|publishing|ship|shipping|online|production|go(?:ing)? live|launch|upgrade|roll ?back|migrat|restore|backup|new version)/i;
/** Numbered steps under a heading that speaks of shipping: [{head, n, text}] */
function steps(text) {
  const out = []; let head = '', cur = null, fence = false;
  for (const l of text.split(/\r?\n/)) {
    if (/^\s*(?:```|~~~)/.test(l)) { fence = !fence; if (fence) cur = null; continue; }
    if (fence) continue;
    const h = /^#{1,6}\s+(.*?)\s*#*$/.exec(l);
    if (h) { head = h[1].replace(/[*_`]/g, ''); cur = null; continue; }
    const m = /^\s{0,3}(\d+)[.)]\s+(.*)$/.exec(l);
    if (m && SHIPS.test(head)) out.push(cur = { head, n: m[1], text: m[2] });
    else if (cur && /^\s+\S/.test(l)) cur.text += ` ${l.trim()}`; else cur = null;
  }
  return out.filter((s) => s.text.length > 8);
}
const bare = (s) => s.replace(/\*\*|__/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').replace(/\s+/g, ' ').trim();

const TASKS = /^(?:dev|start|serve|preview|build|test|check|lint|typecheck|type-check|types|deploy|release|publish|ship|migrat|db|e2e|journey|seed|verify|proof|prepublish|smoke|backup|rollback|cron|watch|worker|icons|gen)/i;
const DOC = /^(?:readme|claude|agents|gemini|contributing|deploy(?:ment|ing)?|releas(?:e|ing)|runbook|support|setup|install|operations?|ops|testing|development|hosting|migrations?|backup|troubleshooting|payments?|pay)(?:[-_. ].*)?\.(?:md|markdown)$/i;
const CONFIG = /^(?:config|configs?|switch(?:es)?|flags?|features?|settings|constants|limits|site)\.(?:m?js|cjs|m?ts)$/i;
const SOURCE = /\.(?:m?[jt]sx?|cjs|py|go|rb|kts?|swift|php|sh)$/i;

/* ---------- one folder ---------- */

function readFolder(root, say, { newest, also = [], left = [] }) { // also: other folders of the same repository; what git leaves out may be in one of those only
  const files = look(root, 6000).map((f) => ({ ...f, rel: path.relative(root, f.path).split(path.sep).join('/') })).filter((f) => (!isSecretFile(f.name) || SAMPLE.test(f.name)) && !/(?:^|\/)(?:dist|build|out)[-_.][^/]*\//.test(f.rel));
  const within = (d) => { const r = path.posix.dirname(d); return r === '.' ? '' : r; }, cd = (d) => (d ? `cd ${/\s/.test(d) ? `"${d}"` : d} && ` : '');
  const keys = new Map(), needs = (name, where) => { if (!/^(?:NODE_ENV|CI|HOME|PATH)$|(?:LIMIT|COUNT|TTL|SIZE|LENGTH|DAYS)$/.test(name)) (keys.get(name) ?? keys.set(name, new Set()).get(name)).add(where); };
  const text = (f, n = 60_000) => (f._t ??= readSome(f.path, n));
  const from = (f) => f.path;

  // An old readme beside a living one tells of another time
  const age = (f) => { try { return fs.statSync(f.path).mtimeMs; } catch { return 0; } };
  const dated = (f) => newest.get(f.rel) ?? age(f), last = Math.max(0, ...files.filter((f) => /^(?:readme|package\.json)/i.test(f.name) && f.depth <= 2).map(dated));
  const stale = (f) => last - dated(f) > 120 * DAY, all = files.splice(0);
  files.push(...all.filter((f) => !stale(f))); // what the living parts say is told; the rest is only named

  /* packages */
  const packs = files.filter((f) => f.name === 'package.json' && f.depth <= 2).sort((a, b) => a.depth - b.depth).slice(0, 8);
  const has = (d, n) => files.some((f) => f.rel === (d ? `${d}/${n}` : n));
  let count = 0; const stand = [], maybe = [], ships = () => said.some((t) => DEPLOYS.test(t)), said = [], tell = say;
  say = (sec, key, t, src) => { if (sec === 'commands') said.push(t); tell(sec, key, t, src); };
  for (const f of packs) {
    const j = json(text(f, 200_000)), d = within(f.rel);
    if (!j || typeof j !== 'object') continue;
    const pm = /^(pnpm|yarn|bun)/.exec(j.packageManager ?? '')?.[1] ?? [['pnpm-lock.yaml', 'pnpm'], ['yarn.lock', 'yarn'], ['bun.lockb', 'bun'], ['bun.lock', 'bun']].find(([n]) => has(d, n) || has('', n))?.[1] ?? 'npm';
    const scripts = Object.entries(j.scripts ?? {}).filter(([k, v]) => typeof v === 'string' && !/^(?:pre|post)/.test(k)), main = scripts.filter(([k]) => TASKS.test(k)).slice(0, 14);
    const call = (k) => (pm === 'npm' && (k === 'test' || k === 'start') ? `npm ${k}` : pm === 'yarn' || pm === 'pnpm' ? `${pm} ${k}` : `${pm} run ${k}`);
    for (const [k, v] of main) if (count++ < 40) say('commands', `npm:${d}:${k}`, `${cap(k.replace(/[:_-]+/g, ' '))}${d ? ` (${d})` : ''}: ${code(cd(d) + call(k))}, which runs ${code(cut(v, 140))}`, from(f));
    const rest = scripts.map(([k]) => k).filter((k) => !main.some(([m]) => m === k));
    if (rest.length) say('commands', `npm:${d}:+`, `Other scripts${d ? ` (${d})` : ''}, each with ${code(`${cd(d)}${pm} run NAME`)}: ${rest.slice(0, 30).join(', ')}`, from(f));
    if (j.version && !(j.private && /^0\.[01]\.0$|^1\.0\.0$/.test(j.version))) say('live', `ver:${d}:npm`, `Version in the code${d ? ` (${d})` : ''}: ${j.version}${j.name && !j.private ? ` of the npm package ${j.name}` : ''}; raise it in ${f.rel}`, from(f));
    if (/^https?:/.test(j.homepage ?? '') && !/github\.com|gitlab\.com/.test(j.homepage)) say('live', `home:${d}`, `Address in package.json: ${j.homepage}`, from(f));
    if (j.engines?.node) say('commands', `node:${d}`, `Needs Node ${j.engines.node}${d ? ` (${d})` : ''}`, from(f));
    for (const [, v] of scripts) for (const m of v.matchAll(NAME)) if (SECRETISH.test(m[0])) needs(m[0], f.rel);
  }
  const makefile = files.find((f) => /^makefile$/i.test(f.name) && !f.depth);
  if (makefile) { const t = uniq([...text(makefile).matchAll(/^([a-z][\w-]*)\s*:(?!=)/gim)].map((m) => m[1])).slice(0, 20); if (t.length) say('commands', 'make', `Make targets, each with ${code('make NAME')}: ${t.join(', ')}`, from(makefile)); }

  /* Android and other Gradle builds */
  for (const f of files.filter((x) => /^build\.gradle(?:\.kts)?$/.test(x.name) && x.depth <= 2)) {
    const t = text(f).replace(/^\s*\/\/.*$/gm, ''), id = /applicationId\s*=?\s*["']([\w.]+)["']/.exec(t)?.[1], d = within(f.rel);
    if (!id) continue;
    const line = (k) => new RegExp(`\\b${k}\\s*=?\\s*([^\\n]+)`).exec(t)?.[1] ?? '', name = [...line('versionName').matchAll(/["']([\w.+-]+)["']/g)].at(-1)?.[1], num = [...line('versionCode').matchAll(/\b\d+\b/g)].at(-1)?.[0];
    if (name) say('live', `ver:${d}:gradle`, `Version in the code: ${name}${num ? ` (code ${num})` : ''}, app id ${id}; raise it in ${f.rel}`, from(f));
    const part = (k) => { const i = t.search(new RegExp(`\\b${k}\\s*\\{`)); if (i < 0) return ''; let n = 0, j = t.indexOf('{', i); const s = j; for (; j < t.length; j++) { if (t[j] === '{') n++; if (t[j] === '}' && !--n) break; } return t.slice(s + 1, j); };
    const flavors = uniq([...part('productFlavors').matchAll(/(?:create|register|maybeCreate)\(\s*["'](\w+)["']\s*\)|^\s*(\w+)\s*\{/gm)].map((m) => m[1] ?? m[2]).filter((x) => x && !/^(?:all|configureEach|dimension)$/.test(x))).slice(0, 5);
    const w = files.some((x) => x.rel === 'gradlew') ? './gradlew' : 'gradle', mod = d.split('/').at(-1), each = flavors.length ? flavors : [''];
    const sdk = /\bcompileSdk(?:Version)?\s*(?:=|\()?\s*(\d+)/.exec(t)?.[1], jdk = /\bjvmToolchain\((\d+)\)|JavaVersion\.VERSION_(\d+)|jvmTarget\s*=\s*["'](\d+)/.exec(t);
    if (sdk || jdk) say('commands', `needs:${d}:gradle`, `Setup for a build: ${[sdk && `Android SDK ${sdk} (compileSdk)`, jdk && `JDK ${jdk[1] ?? jdk[2] ?? jdk[3]}`].filter(Boolean).join(' and ')}, as ${f.rel} says. Where the SDK is stands in local.properties or ANDROID_HOME, not in git`, from(f));
    say('commands', `gradle:${d}`, `Android build tasks: ${each.flatMap((x) => ['Debug', 'Release'].map((b) => code(`${w} ${mod ? `:${mod}:` : ''}assemble${cap(x)}${b}`))).join(', ')}${flavors.length ? `. Flavors: ${flavors.join(', ')}` : ''}`, from(f));
    for (const m of t.matchAll(/["']([^"'\n]*(?:keystore|signing|\.jks|\.p12)[^"'\n]*)["']/gi)) if (/[./]/.test(m[1]) && !/\s/.test(m[1])) { const own = /user\.home/.test(t.slice(t.lastIndexOf('\n', m.index) + 1, m.index)), p = `${own && !/^[~/]/.test(m[1]) ? '~/' : ''}${m[1].replace('${System.getProperty(user.home)}', '~')}`, at = p.replace(/^~/, os.homedir()); say('secrets', `sign:${m[1]}`, `Signing details: ${code(p)}${path.isAbsolute(at) ? there(at) ? ', only on the computer this was read on' : ', not on this computer' : ''}, named in ${f.rel}. Never open or copy it; a build reads it by itself`, from(f)); }
    for (const m of t.matchAll(/buildConfigField\(\s*["']\w+["']\s*,\s*["'](\w+)["']\s*,\s*["']([^"']{1,60})["']/g)) if (!SECRETISH.test(m[1]) && !m[2].includes('\\')) say('switches', `bcf:${m[1]}`, `${code(m[1])} is ${m[2]}, in ${f.rel}`, from(f));
  }

  /* where it is served */
  for (const f of files.filter((x) => /^wrangler\.(?:toml|jsonc?)$/.test(x.name) && x.depth <= 3).slice(0, 6)) {
    const t = text(f), j = f.name.endsWith('.toml') ? toml(t) : json(t);
    if (!j) continue;
    const l = (v) => (Array.isArray(v) ? v.filter((x) => x && typeof x === 'object') : []), dir = within(f.rel), w = j.name || path.basename(path.dirname(f.path));
    const fake = l(j.d1_databases).some((d) => standIn(d.database_id, 'd1')) || l(j.kv_namespaces).some((k) => standIn(k.id, 'kv')), sure = fake ? `. Ids in ${f.rel} are stand-ins, so make sure of this name before you use it` : ''; if (fake) stand.push(f.rel);
    if (j.pages_build_output_dir) say('live', `pages:${w}`, `Cloudflare Pages project ${w}, from ${dir || 'the main folder'}`, from(f));
    else {
      const routes = [...l(j.routes).map((r) => r.pattern), ...(Array.isArray(j.routes) ? j.routes.filter((x) => typeof x === 'string') : []), j.route].filter((x) => typeof x === 'string');
      say('live', `worker:${w}`, `Cloudflare Worker ${w}, from ${dir || 'the main folder'}${routes.length ? `, on ${routes.slice(0, 5).join(', ')}` : ''}${j.env ? `. Other environments: ${Object.keys(j.env).join(', ')}` : ''}${sure}`, from(f));
    }
    if (l(j.services).length) say('live', `uses:${w}`, `${w} calls ${l(j.services).map((s) => `the Worker ${s.service} (as ${s.binding})`).join(' and ')}`, from(f));
    if (j.triggers?.crons?.length) say('live', `cron:${w}`, `${w} runs by itself at ${j.triggers.crons.map(code).join(', ')} (UTC)`, from(f));
    for (const d of l(j.d1_databases)) if (standIn(d.database_id, 'd1')) say('data', `d1:${d.database_name}`, `The database ${d.database_name} (as ${d.binding}) in ${f.rel} is a stand-in: its id is not a real one, so the real name stands somewhere else. Don't run anything against this name${d.migrations_dir ? `. Its tables change through files in ${path.posix.join(dir, d.migrations_dir)}` : ''}`, from(f)); else say('data', `d1:${d.database_name}`, `Cloudflare D1 database ${d.database_name} (as ${d.binding})${d.migrations_dir ? `. Its tables change through files in ${path.posix.join(dir, d.migrations_dir)}: ${code(`${cd(dir)}npx wrangler d1 migrations apply ${d.database_name} --remote`)}, and --local for a try` : ''}`, from(f));
    for (const b of l(j.r2_buckets)) say('data', `r2:${b.bucket_name}`, `Cloudflare R2 bucket ${b.bucket_name} (as ${b.binding})${sure}`, from(f));
    for (const b of l(j.kv_namespaces)) say('data', `kv:${b.binding}`, `Cloudflare KV store, as ${b.binding}${standIn(b.id, 'kv') ? `. Its id in ${f.rel} is a stand-in` : ''}`, from(f));
    for (const [k, v] of Object.entries(j.vars ?? {})) if (SECRETISH.test(k)) needs(k, f.rel); else if (['string', 'number', 'boolean'].includes(typeof v) && String(v).length <= 80) say('switches', `var:${w}:${k}`, `${code(k)} is ${code(String(v) || 'empty')} for ${w}, in ${f.rel}`, from(f));
    for (const m of t.matchAll(NAME)) if (SECRETISH.test(m[0])) needs(m[0], f.rel);
  }
  for (const d of uniq(['', ...files.filter((f) => f.name === 'vercel.json' && f.depth <= 2).map((f) => within(f.rel)), ...left.flatMap((l) => l.dirs.filter((d) => d.split('/').length < 5).map((d) => (/(?:^|\/)\.vercel\/$/.test(d) ? within(d.slice(0, -1)) : isFile(path.join(l.root, d, '.vercel', 'project.json')) ? d.slice(0, -1) : ''))).slice(0, 6)])) {
    const p = [root, ...also].map((r) => path.join(r, d, '.vercel', 'project.json')).find(isFile), v = files.find((f) => f.rel === (d ? `${d}/vercel.json` : 'vercel.json')), j = p ? json(readSome(p)) : null;
    if (!j && !v) continue;
    const where = d || 'the main folder';
    say('live', `vercel:${d}`, j?.projectName ? `Vercel project ${j.projectName}, from ${where}${p.startsWith(root + path.sep) ? '' : ` (linked in ${code(tilde(path.dirname(path.dirname(p))))}, not in the newest copy)`}. That link is not in git: in a fresh clone run ${code(`vercel link --project ${j.projectName}`)} in ${where} first, or a deploy makes a new project` : `Served by Vercel from ${where}${j ? ', which is linked to its project already' : ''}. The project's name is not in the files`, j ? p : from(v));
    const c = v && json(text(v)); if (c?.crons?.length) say('live', `vcron:${d}`, `Vercel calls ${c.crons.slice(0, 6).map((x) => `${x.path} at ${code(String(x.schedule))}`).join(', ')}`, from(v));
  }
  for (const f of files.filter((x) => (x.name === 'package.json' || /\.(?:sh|m?js)$/.test(x.name)) && x.depth <= 3).slice(0, 80)) for (const m of text(f).matchAll(/pages deploy[^\n"'`]*--project-name[= ]([\w-]+)/g)) say('live', `pages:${m[1]}`, `Cloudflare Pages project ${m[1]}, named in ${f.rel}`, from(f));
  for (const f of files.filter((x) => x.depth <= 2)) {
    if (f.name === 'CNAME') { const h = text(f).trim().split(/\s/)[0]; if (/^[\w-]+(\.[\w-]+)+$/.test(h)) say('live', `cname:${f.rel}`, `Address in ${f.rel}: https://${h}`, from(f)); }
    if (f.name === 'fly.toml') { const a = toml(text(f)).app; if (a) say('live', 'fly', `Fly app ${a}`, from(f)); }
    if (f.name === 'manifest.json') { const j = json(text(f)); if (j?.manifest_version) say('live', `ver:${f.rel}`, `Browser extension version in the code: ${j.version}; raise it in ${f.rel}`, from(f)); }
    if (/^pyproject\.toml$/.test(f.name)) { const j = toml(text(f)), v = j.project?.version ?? j.tool?.poetry?.version; if (v) say('live', `ver:${f.rel}`, `Version in the code: ${v}; raise it in ${f.rel}`, from(f)); }
    if (/^(?:docker-)?compose\.ya?ml$/.test(f.name)) { const s = [...text(f).matchAll(/^\s+image:\s*["']?([\w./:-]+)/gm)].map((m) => m[1]); if (s.length) say('data', `compose:${f.rel}`, `On this computer ${code(`${cd(within(f.rel))}docker compose up -d`)} starts ${uniq(s).slice(0, 6).join(', ')}`, from(f)); }
  }
  for (const n of ['.firebaserc']) { const p = path.join(root, n), j = isFile(p) ? json(readSome(p)) : null, d = j?.projects?.default; if (d) say('live', 'firebase', `Firebase project ${d}`, p); }

  /* data: how its shape changes */
  const moves = new Map();
  for (const f of files) { const m = /^(.*?(?:^|\/)(?:migrations|drizzle)(?=\/))\/(?:[^/]+\/)?([^/]+\.(?:sql|py|rb|js|ts))$/.exec(f.rel); if (m && !/\btest|fixture/i.test(m[1])) (moves.get(m[1]) ?? moves.set(m[1], []).get(m[1])).push(f.rel.slice(m[1].length + 1)); }
  for (const [d, l] of [...moves].slice(0, 5)) say('data', `mig:${d}`, `Changes to its tables are files in ${d}, ${l.length} so far, the last is ${l.sort().at(-1)}. Add a new one, never change one that has run`, path.join(root, d));

  /* switches */
  for (const f of files.filter((x) => CONFIG.test(x.name) && x.depth <= 4 && !/(?:^|\/)(?:test|tests|fixtures|examples?)\//.test(x.rel)).sort((a, b) => a.depth - b.depth).slice(0, 8)) {
    const l = text(f).split(/\r?\n/); let n = 0;
    for (let i = 0; i < l.length && n < 14; i++) {
      const m = /^export const ([A-Z][A-Z0-9_]{1,40})(?:\s*:[^=]+)?\s*=\s*(.+?);?(?:\s+\/\/\s*(.*))?\s*$/.exec(l[i]);
      if (!m) continue;
      if (SECRETISH.test(m[1])) { needs(m[1], f.rel); continue; }
      const tern = /\?.*:\s*(true|false|null|\d+|'[^']*'|"[^"]*")$/.exec(m[2])?.[1], v = tern ?? m[2];
      if (!/^(?:true|false|null|-?[\d_.]+|(['"]).{0,80}\1|\[.{1,140}\]|\{.*:.{1,140}\})$/.test(v) || /^['"][\w+/=-]{24,}['"]$/.test(v) || /^\{.*#[0-9a-f]{3,8}\b/i.test(v)) continue;
      if (/^['"]https?:/.test(v)) { n++; say('live', `url:${f.rel}:${m[1]}`, `Address in the code: ${v.slice(1, -1)} (${m[1]} in ${f.rel})`, from(f)); continue; }
      if (/^['"][^'"\s]+@[^'"\s]+\.\w+['"]$/.test(v)) { say('support', `mail:${f.rel}:${m[1]}`, `The address users write to stands in ${code(m[1])} in ${f.rel}`, from(f)); continue; }
      let why = m[3] ?? '';
      if (!why) { const up = []; for (let k = i - 1; k >= 0 && k > i - 6 && /^\s*(?:\/\/|\/?\*)/.test(l[k]); k--) { up.unshift(l[k].replace(/^\s*(?:\/\*\*?|\*\/?|\/\/)\s?|\s*\*\/\s*$/g, '')); if (/^\s*\/\*/.test(l[k])) break; } why = up.join(' '); }
      n++; say('switches', `const:${f.rel}:${m[1]}`, `${code(m[1])} is ${code(v)}${tern !== undefined ? ' unless the environment says otherwise' : ''}, in ${f.rel}${why.trim() ? `. ${cut(why.trim(), 220)}` : ''}`, from(f));
    }
  }

  /* what its own papers say */
  const docs = files.filter((f) => !TRANSLATED.test(f.name) && (DOC.test(f.name) && f.depth <= 3 || /^docs?\/[^/]+\.(?:md|markdown)$/i.test(f.rel))).sort((a, b) => a.depth - b.depth || a.rel.localeCompare(b.rel)).slice(0, 24);
  const live = docs, old = all.filter((f) => stale(f) && DOC.test(f.name) && f.depth <= 1);
  let nb = 0;
  for (const f of live) {
    const t = text(f), who = /^(?:claude|agents|gemini)\.md$/i.test(f.name), dir = within(f.rel), byHead = new Map();
    const label = (h) => `${cap(bare(h || f.name.replace(/\.\w+$/, ''))).replace(/:/g, ',').slice(0, 70)} (${f.rel})`;
    const setup = (head, l) => { const w = uniq(l.join(' ').match(/\b(?:account|database|bucket|domain|login|secret|key)s?\b/gi)?.map((x) => x.toLowerCase()) ?? []).slice(0, 4); say('work', `setup:${f.rel}:${head}`, `Set up once, not for a release: "${bare(head || f.name)}" in ${f.rel}${w.length ? ` (${w.join(', ')})` : ''}. Leave it alone unless the person asks to set it up again`, from(f)); };
    for (const b of blocks(t)) {
      b.cmds = b.cmds.filter((c) => !/\bgit clone\b/.test(c.cmd)); if (!b.cmds.length) continue;
      if (once(b.head, b.cmds.map((c) => c.cmd))) { setup(b.head, b.cmds.map((c) => c.cmd)); maybe.push(...b.cmds.filter((c) => DEPLOYS.test(c.cmd)).map((c) => [f, b.head, c.cmd])); continue; }
      const k = byHead.get(b.head) ?? 0; byHead.set(b.head, k + 1);
      let line = '', part = 0;
      const put = () => { if (line && nb++ < 40) say(/support|refund|troubleshoot/i.test(`${f.name} ${b.head}`) ? 'support' : 'commands', `md:${f.rel}:${b.head}:${k}:${part++}`, `${label(b.head)}: ${line}`, from(f)); line = ''; };
      for (const c of b.cmds) { const s = `${code(cut(c.cmd, 300))}${c.note ? ` (${cut(bare(c.note), 140)})` : ''}`; if (line.length + s.length > 520) put(); line += (line ? '; ' : '') + s; }
      put();
    }
    let ns = 0;
    if (!/research|story|market|prd|numbers|ideas/i.test(f.name)) for (const s of steps(t)) { const all = steps(t).filter((x) => x.head === s.head).map((x) => x.text); if (once(s.head, all, true)) { setup(s.head, all); for (const m of s.text.matchAll(/`([^`]+)`/g)) if (DEPLOYS.test(m[1])) maybe.push([f, s.head, m[1]]); } else if (ns++ < 14) say('commands', `step:${f.rel}:${s.head}:${s.n}`, `${label(s.head)}, step ${s.n}: ${cut(bare(s.text), 420)}`, from(f)); }
    if (/^(?:support|runbook|troubleshooting)/i.test(f.name)) { const hs = [...t.matchAll(/^#{2,3}\s+(.+)$/gm)].map((m) => bare(m[1]).replace(/"/g, '')); if (hs.length) say('support', `doc:${f.rel}`, `${f.rel} answers: ${cut(hs.slice(0, 14).join('; '), 600)}`, from(f)); }
    else { const hs = [...t.matchAll(/^#{2,3}\s+(.*\b(?:refunds?|complaints?|take ?down|lost password|delete (?:an? |your |the )?account)\b.*)$/gim)].map((m) => bare(m[1])); if (hs.length) say('support', `head:${f.rel}`, `${f.rel} explains: ${cut(hs.slice(0, 6).join('; '), 300)}`, from(f)); }
    if (who) {
      const own = t.replace(/<!--\s*BEGIN:?\s*([\w:-]+)[\s\S]*?END:?\s*\1\s*-->/g, '');
      let n = 0;
      for (const m of own.matchAll(/^\s{0,3}(?:[-*]|\d+[.)])\s+(.+(?:\n {2,}\S.*)*)/gm)) if (/\b(?:never|always|must|don't|do not|only|before|without|no|goes? into)\b/i.test(m[1]) && n < 12) { n++; say('rules', `rule:${f.rel}:${bare(m[1]).slice(0, 60)}`, cut(bare(m[1]), 420), from(f)); }
    }
    let no = 0;
    const prose = t.replace(/^\s*(```|~~~)[\s\S]*?^\s*\1.*$/gm, '').replace(/^(?: {4}|\t|#).*$/gm, '');
    for (const s of prose.split(/(?<=[.!?])\s+(?=[A-Z*`])|\n\s*(?:[-*]|\d+[.)])\s+|\n\s*\n/)) if (DOC.test(f.name) && no < 4 && s.length > 15 && /\bthe owner (?:must|has to|needs|does|makes?|sets?|signs?|logs?|puts?|creates?|opens?|pays?|decides?)\b|^\W*owner:|\bonly (?:you|the owner) can\b|\bneeds? the owner\b|\bTODO ?\([a-z]+\)/i.test(s)) { no++; say('owner', `own:${f.rel}:${bare(s).slice(0, 60)}`, cut(bare(s), 320), from(f)); }
    let nv = 0, nc = 0;
    if (!who && DOC.test(f.name)) for (const s of prose.split(/(?<=[.!?])\s+(?=[A-Z*`])|\n\s*(?:[-*]|\d+[.)])\s+|\n\s*\n/).map(bare)) {
      if (nv < 4 && s.length > 20 && s.length < 420 && (/^Never\s(?!in\b|on\b|the\b|an?\b|for\b|with\b|by\b)/.test(s) || /^(?:A|An|Any|Every|Each) new\b.{2,60}\bgoes? into\b/.test(s))) { nv++; say('rules', `says:${f.rel}:${s.slice(0, 60)}`, `${s.replace(/[.\s]+$/, '')} (${f.rel})`, from(f)); }
      else if (nc < 2 && s.length < 420 && /`(?:LIVE=1 )?(?:node|npm run|python3?|bash|sh|\.\/)[^`]*\b(?:backup|restore)[^`]*`/.test(s)) { nc++; say('data', `copy:${f.rel}:${nc}`, `${s.replace(/[.\s]+$/, '')} (${f.rel})`, from(f)); }
    }
    for (const m of t.matchAll(/\bsecret put\s+([A-Z][A-Z0-9_]+)/g)) needs(m[1], `${f.rel} (set with wrangler secret put)`);
    for (const m of t.matchAll(NAME)) if (SECRETISH.test(m[0])) needs(m[0], f.rel);
    for (const m of t.matchAll(/(?:~|\$HOME)\/[\w./-]*(?:keystore|\.keys|credentials?|secrets?|\.env|token)[\w./-]*/gi)) say('secrets', `at:${m[0]}`, `Kept outside the project: ${code(m[0].replace('$HOME', '~').replace(/[.,]+$/, ''))}, named in ${f.rel}. Never open or copy it`, from(f));
    for (const m of t.matchAll(/find-generic-password\b[^\n`]*?-s\s+["']?([\w. @:-]+?)["']?(?=\s|$|`)/g)) say('secrets', `chain:${m[1]}`, `In the Mac keychain as ${m[1]}, named in ${f.rel}`, from(f));
  }
  if (!stand.length && !ships()) for (const [f, h, c] of maybe.slice(0, 2)) say('commands', `first:${f.rel}:${h}`, `Deploy${within(f.rel) ? ` of ${within(f.rel)}` : ''}, as the steps for setting up in ${f.rel} have it: ${code(cut(c, 200))}. Make sure it still goes this way`, from(f));

  /* what git leaves out, what stops a build, small scripts, words for a new version */
  for (const o of outside({ files, text, left, tilde, root })) say(o.made ? 'commands' : 'work', `outside:${o.file}`, sayOutside(o, code, bare), from(o.by[0]));
  for (const f of files.filter((x) => STOPPERS.test(x.name) && x.depth <= 2 && !/(?:^|\/)(?:src|test|tests)\//.test(x.rel)).slice(0, 6)) { const s = stops(text(f, 120_000)); if (s.length) say('commands', `stop:${f.rel}`, `${f.rel} stops when: ${s.join('; ')}`, from(f)); }
  for (const { dir, list } of told({ files, text, papers: docs })) { let line = '', part = 0; const put = () => { if (line) say('commands', `tools:${dir}:${part++}`, `Scripts in ${dir}: ${line}`, path.join(root, dir)); line = ''; }; for (const x of list) { const s = `${code(x.cmd)} (${bare(x.says)})`; if (line.length + s.length > 600) put(); line += `${line ? '; ' : ''}${s}`; } put(); }
  for (const f of files.filter((x) => NEWS.test(x.name) && x.depth <= 3).slice(0, 4)) if (/["#\s[]v?\d+\.\d+/.test(text(f))) say('commands', `news:${f.rel}`, `Words for a new version: ${f.rel} has an entry for each one, so write the new one there before a release`, from(f));
  for (const f of files.filter((x) => CONFIG.test(x.name) && x.depth <= 4)) { const m = /^export const (CHANGES|CHANGELOG|RELEASES|WHATS_NEW|NEWS)\b/m.exec(text(f)); if (m) say('commands', `news:${f.rel}`, `Words for a new version: ${code(m[1])} in ${f.rel} has an entry for each one, so write the new one there before a release`, from(f)); }
  for (const f of files.filter((x) => x.name === 'Info.plist' && x.depth <= 5).slice(0, 3)) { const m = /<key>CFBundleShortVersionString<\/key>\s*<string>([\d.]+)<\/string>/.exec(text(f)); if (m) say('live', `ver:${f.rel}`, `Version in the code (${within(f.rel) || 'app'}): ${m[1]}; raise it in ${f.rel}`, from(f)); }
  const top = live.find((f) => /^readme/i.test(f.name) && !f.depth), url = top && liveLink(text(top), () => true);
  if (url) say('live', 'readme', `Address in ${top.rel}: ${url}`, from(top));
  for (const f of files.filter((x) => CONFIG.test(x.name) && x.depth <= 4)) for (const m of [...text(f).matchAll(/TODO ?\((?:the )?owner\):?\s*(.{5,240})/gi)].slice(0, 3)) say('owner', `todo:${f.rel}:${m[1].slice(0, 40)}`, `Still to be filled in, in ${f.rel}: ${m[1].replace(/\s*\*\/.*$/, '')}`, from(f));
  for (const d of uniq(files.map((f) => within(f.rel)).filter((d) => /(?:^|\/)(?:owner|admin|ops|support)$/.test(d) && /(?:^|\/)(?:tools?|scripts?|bin)\//.test(`${d}/`))).slice(0, 3)) say('support', `tools:${d}`, `Scripts for looking after users, in ${d}: ${files.filter((f) => within(f.rel) === d).map((f) => f.name).slice(0, 16).join(', ')}. Read one before you run it`, path.join(root, d));

  /* names of keys, and where they are asked for */
  for (const f of files.filter((x) => SAMPLE.test(x.name) && x.depth <= 3).slice(0, 5)) for (const m of readSome(f.path).matchAll(/^\s*(?:export\s+)?([A-Z][A-Z0-9_]+)\s*=/gm)) needs(m[1], f.rel);
  let bytes = 0;
  for (const f of files.filter((x) => SOURCE.test(x.name) && !/(?:^|\/)(?:test|tests|__tests__|fixtures|vendor)\//.test(x.rel)).slice(0, 700)) {
    if (bytes > 12_000_000) break;
    const t = readSome(f.path, 80_000); bytes += t.length;
    for (const m of t.matchAll(/\b(?:env|environ|import\.meta\.env)(?:\.|\[["']|\.get\(["'])([A-Z][A-Z0-9_]{2,})/g)) if (SECRETISH.test(m[1])) needs(m[1], f.rel);
    if (/SQLiteOpenHelper\s*\(|Room\.databaseBuilder\s*\(/.test(t)) for (const m of t.matchAll(/(?:SQLiteOpenHelper|databaseBuilder)\s*\([^)"]{0,120}"([\w.-]{2,60})"/g)) say('data', `sqlite:${m[1]}`, `Kept on the phone in the SQLite file ${m[1]}, opened in ${f.rel}`, from(f));
    for (const m of t.matchAll(/find-generic-password["'\s,]+[^\n]*?-s["'\s,]+([\w.-]{3,60})/g)) if (!/^[A-Z_]+$/.test(m[1])) say('secrets', `chain:${m[1]}`, `In the Mac keychain as ${m[1]}, read by ${f.rel}`, from(f));
  }
  const held = []; for (const d of uniq(['', ...packs.map((f) => within(f.rel)), ...files.filter((f) => /^wrangler\./.test(f.name)).map((f) => within(f.rel))])) { for (const r of [root, ...also]) { let l = []; try { l = fs.readdirSync(path.join(r, d)); } catch {} for (const n of l) if (isSecretFile(n) && !SAMPLE.test(n)) { const at = d ? `${d}/${n}` : n; if (r === root) held.push(at); else if (!held.some((h) => h === at || h.endsWith(`/${at}`))) held.push(`${tilde(r)}/${at}`); } } }
  if (held.length) say('secrets', 'files', `Files on this computer that hold keys: ${held.slice(0, 8).join(', ')}. Never open them; ask the person when a key is missing`, root);
  const asked = new Map(), best = (w) => w.find((x) => SAMPLE.test(x)) ?? w.find((x) => /\.md\b/i.test(x)) ?? w.find((x) => /wrangler\./.test(x)) ?? w[0];
  for (const [k, where] of keys) { const w = best([...where].sort((a, b) => a.length - b.length)); (asked.get(w) ?? asked.set(w, []).get(w)).push(k); }
  for (const [w, l] of [...asked].sort((a, b) => b[1].length - a[1].length).slice(0, 12)) for (let i = 0; i < l.length && i < 48; i += 16) say('secrets', `names:${w}:${i}`, `Named in ${w}: ${l.slice(i, i + 16).map(code).join(', ')}`, path.join(root, w.replace(/ \(.*$/, '')));

  /* what is where */
  const tops = new Map(); for (const f of files) if (f.depth && !/^\./.test(f.rel)) { const d = f.rel.split('/')[0]; tops.set(d, (tops.get(d) ?? 0) + 1); }
  const parts = [...tops].sort((a, b) => b[1] - a[1]).slice(0, 12).map(([d]) => d);
  if (parts.length > 1) say('work', 'tree', `Its folders: ${parts.join(', ')}`, root);
  const read = live.map((f) => f.rel).slice(0, 12); if (read.length) say('work', 'docs', `Read first: ${read.join(', ')}`, root);
  if (old.length) say('work', 'olddocs', `Out of date, untouched for months while the rest moved on: ${old.map((f) => f.rel).slice(0, 8).join(', ')}. Don't follow them`, root);
  const plan = files.find((f) => f.depth <= 1 && /^(?:todos?|plan|roadmap|next|status|handoff)\.(?:md|txt)$/i.test(f.name));
  if (plan) say('now', 'plan', `Open work is also written down in ${plan.rel}`, from(plan));
}

/* ---------- the whole project ---------- */

/** @returns {Promise<{lines:{key,sec,text,from}[], heads:Record<string,string>, here:boolean}>} here: at least one of its folders is on this computer */
/** Does a folder that is here take the place of one that can't be looked at? The same repository does, unless it is an older copy that lacks what was read. */
async function takesOver(g, l) {
  const all = [g.main, g.dir, ...g.branches.map((b) => b.dir)].filter(Boolean).map((d) => tilde(d));
  if (!(l.remote && g.remote === remoteKey(l.remote)) && !l.beside.some((d) => all.includes(d))) return false;
  if (l.shut) return false;
  if (!l.head || !l.at || date(g.at) >= l.at) return true;
  return (await run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-C', g.dir, 'cat-file', '-e', `${l.head}^{commit}`])).ok;
}
/**
 * lost: folders the last reading was made from and that can't be looked at now, [{dir, head, shut, remote, at, beside}];
 * known: every folder of the last reading; remote: where the project is kept, when one of its folders is missing.
 * The main folder decides: with it gone, a folder of something else is no reason to write the playbook anew. → also {lost}: those nothing took the place of
 */
export async function readProject({ paths, expand = (x) => x, lost = [], known = [], remote = '' }) {
  const dirs = paths.map(expand).filter(isDir);
  if (!dirs.length) return { lines: [], heads: {}, here: false, lost };
  let { repos, loose, twins } = await places(dirs);
  const stay = [], cover = new Set(), knew = new Set(known);
  for (const l of lost) { let hit = null; for (const g of repos) if (await takesOver(g, l)) { hit = g; break; } if (hit) cover.add(hit); else stay.push(l); }
  if (stay.length) { loose = []; repos = repos.filter((g) => cover.has(g) || [g.main, g.dir, ...g.branches.map((b) => b.dir)].some((d) => d && knew.has(tilde(d)))); }
  else if (!known.length && remote && !repos.some((g) => g.remote === remoteKey(remote))) { repos = []; loose = []; }
  if (!repos.length && !loose.length) return { lines: [], heads: {}, here: false, lost: stay };
  const lines = [], heads = {}, many = repos.length + loose.length + stay.length > 1;
  const have = new Set();
  const sayer = (root, name) => (sec, key, text, from) => {
    const k = `${many ? `${name}/` : ''}${sec}:${key}`; if (have.has(k)) return; have.add(k);
    const t = safe(many ? (/^[^:`.,]{2,90}(?: \([^)]*\))?(?:, step \d+)?:\s/.test(text) ? text.replace(/:\s/, ` [${name}]: `) : `${name}: ${text}`) : text);
    lines.push({ key: k, sec, text: cut(t, 700), from: from.startsWith('git:') ? from : tilde(from) });
  };
  for (const g of repos) {
    const name = path.basename(g.main), say = sayer(g.dir, name), src = `git:${tilde(g.dir)}`, git = (...a) => run('git', ['--no-optional-locks', '-c', 'core.hooksPath=/dev/null', '-c', 'log.showSignature=false', '-C', g.dir, ...a]);
    const b = g.open;
    heads[tilde(g.dir)] = headAt(g.dir);
    say('work', 'here', `Work in: ${code(tilde(g.dir))}${b ? `, branch ${code(b.name)}` : ''}, last commit ${b ? date(b.at) : 'unknown'}${/behind/.test(b?.track ?? '') ? `. It is ${b.track.match(/behind (\d+)/)[1]} behind ${b.up}: pull first, what is read from it here is older than that` : ''}`, src);
    if (g.top && !g.top.dir && g.top !== b && g.top.at > (b?.at ?? 0)) say('work', 'newer', `Newer work is on branch ${code(g.top.name)}, ${date(g.top.at)}, which is open in no folder`, src);
    const apart = (x) => { const m = /gone/.test(x.track) ? `its remote branch ${x.up} is gone` : x.track ? `${x.track.replace(/ahead (\d+)/, '$1 not pushed').replace(/behind (\d+)/, '$1 behind')} against ${x.up}` : x.up ? `level with ${x.up}` : 'follows no remote branch'; return m; };
    for (const x of g.branches.filter((y) => y.dir && y !== b).slice(0, 6)) {
      const older = b && x.at < b.at;
      say('work', `tree:${x.dir}`, `${real(x.dir) === real(g.main) ? 'The main folder' : 'Another copy'} ${code(tilde(x.dir))} is on ${code(x.name)}, ${date(x.at)}${older ? ', older: don\'t build from it' : ''}, ${apart(x)}`, src);
      heads[tilde(x.dir)] = headAt(x.dir);
    }
    if (b) {
      const lone = await git('rev-list', '--count', b.name, '--not', '--remotes', '--'), n = lone.ok ? +lone.out.trim() : null;
      say('now', 'push', `Branch ${code(b.name)}: ${apart(b)}${n ? `; ${n} ${n === 1 ? 'commit is' : 'commits are'} on no remote, as last seen from here` : n === 0 ? '; every commit is on a remote' : ''}`, src);
      const log = await git('log', '-3', '--format=%cs %s', b.name, '--');
      if (log.ok && log.out.trim()) say('now', 'last', `Last commits: ${log.out.trim().split('\n').map((l) => cut(l, 110)).join('; ')}`, src);
    }
    for (const t of twins.filter((x) => x.of === g).slice(0, 4)) say('work', `twin:${t.dir}`, `${code(tilde(t.dir))} is another clone of the same repository${t.older ? ', older' : ''}: don't build from it`, src);
    const rest = g.branches.filter((x) => !x.dir); if (rest.length) say('work', 'branches', `Other branches: ${rest.slice(0, 8).map((x) => `${code(x.name)} (${date(x.at)})`).join(', ')}${rest.length > 8 ? ` and ${rest.length - 8} more` : ''}`, src);
    const conf = readSome(path.join(g.common, 'config')); let sec = '';
    for (const l of conf.split(/\r?\n/)) { const r = /^\s*\[remote "(.+)"\]/.exec(l); if (/^\s*\[/.test(l)) sec = r?.[1] ?? ''; const u = sec && /^\s*url\s*=\s*(.+)$/.exec(l)?.[1]; if (u) { say('work', `remote:${sec}`, `Remote ${sec}: ${cleanRemote(u.replace(/^["']|["']$/g, ''))}`, src); } }
    const newest = new Map();
    const when = await git('log', '--format=%x01%ct', '--name-only', '-n', '1500');
    if (when.ok) { let at = 0; for (const l of when.out.split('\n')) if (l[0] === '\x01') at = +l.slice(1) * 1000; else if (l && !newest.has(l)) newest.set(l, at); }
    const also = uniq([g.main, ...g.branches.map((x) => x.dir)]).filter((d) => d && isDir(d) && real(d) !== real(g.dir)).slice(0, 6);
    readFolder(g.dir, say, { newest, also, left: await leftOut([g.dir, ...also]) });
  }
  for (const d of loose) { const say = sayer(d, path.basename(d)); say('work', 'here', `Work in: ${code(tilde(d))}. It is not kept in git, so there is no older version to go back to`, d); readFolder(d, say, { newest: new Map() }); }
  return { lines, heads, here: true, lost: stay };
}
