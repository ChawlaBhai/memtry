// What git knows about a folder. Mostly read straight from .git; git itself is asked only for authors.
import fs from 'node:fs';
import path from 'node:path';
import { execFile } from 'node:child_process';
import { gitEnv } from '../store.mjs';

const read = (f) => { try { return fs.readFileSync(f, 'utf8'); } catch { return ''; } };

/** Finds .git for a folder that is itself a git root. Follows worktrees to the shared one. */
export function gitDirs(root) {
  const dot = path.join(root, '.git');
  let st; try { st = fs.statSync(dot); } catch { return null; }
  if (st.isDirectory()) return fs.existsSync(path.join(dot, 'HEAD')) ? { own: dot, common: dot } : null;
  const m = read(dot).match(/^gitdir:\s*(.+)$/m);
  if (!m) return null;
  const own = path.resolve(root, m[1].trim());
  const c = read(path.join(own, 'commondir')).trim();
  return fs.existsSync(own) ? { own, common: c ? path.resolve(own, c) : own } : null;
}

export function cleanRemote(url) {
  if (!url) return '';
  let s = url.trim().replace(/^(\w+:\/\/)[^@/]*@/, '$1').replace(/^ssh:\/\//, 'https://');
  const scp = s.match(/^[\w.-]+@([\w.-]+):(.+)$/);
  if (scp) s = `https://${scp[1]}/${scp[2]}`;
  return s.replace(/\.git\/?$/, '').replace(/\/$/, '');
}
export const remoteKey = (url) => cleanRemote(url).toLowerCase().replace(/^\w+:\/\/(www\.)?/, '');
export const remoteOwner = (url) => { const p = remoteKey(url).split('/'); return p.length >= 3 ? p.slice(0, 2).join('/') : ''; };

const HOSTS = /^https?:\/\/(?:www\.)?(?:github\.com|gitlab\.com|bitbucket\.org|codeberg\.org|git\.sr\.ht|gitlab\.[\w.-]+|github\.[\w.-]+)\//i;
/** The addresses of a repository, the one worth writing down first: a known code host before a mirror of some tool. */
export const bestFirst = (urls) => [...urls].sort((a, b) => HOSTS.test(b) - HOSTS.test(a));

export function inspect(root) {
  const d = gitDirs(root);
  if (!d) return null;
  const conf = read(path.join(d.common, 'config'));
  const remotes = {};
  let section = '';
  for (const line of conf.split(/\r?\n/)) {
    const s = line.match(/^\s*\[remote "(.+)"\]/);
    if (s) section = s[1]; else if (/^\s*\[/.test(line)) section = '';
    const u = section && line.match(/^\s*url\s*=\s*(.+)$/);
    if (u && !remotes[section]) remotes[section] = u[1];
  }
  const user = {
    email: conf.match(/^\s*email\s*=\s*(.+)$/m)?.[1]?.trim(),
    name: conf.match(/^\s*name\s*=\s*(.+)$/m)?.[1]?.trim(),
  };
  // The reflog is this machine's own diary: a "commit" line means it was committed here.
  const here = [], people = new Map();
  for (const l of read(path.join(d.own, 'logs', 'HEAD')).split('\n')) {
    const m = l.match(/^\w+ \w+ (.*?) <([^>]*)> (\d+) [+-]\d+\t(commit|merge)/);
    if (m && m[4] === 'commit') { here.push(+m[3]); people.set(m[2].toLowerCase(), m[1]); }
  }
  return { root, common: d.common, remote: bestFirst([remotes.origin, ...Object.values(remotes)].filter(Boolean).map(cleanRemote))[0] || '', user, here, people };
}

let gitWorks;
export async function hasGit() {
  if (gitWorks !== undefined) return gitWorks;
  // On a Mac without developer tools, calling git opens an install window. Ask first.
  if (process.platform === 'darwin' && !(await run('/usr/bin/xcode-select', ['-p'])).ok) return (gitWorks = false);
  return (gitWorks = (await run('git', ['--version'])).ok);
}
export function run(cmd, args, timeout = 8000) {
  return new Promise((done) => {
    execFile(cmd, args, { timeout, maxBuffer: 16 << 20, windowsHide: true, env: gitEnv({ GIT_OPTIONAL_LOCKS: '0', GIT_NO_LAZY_FETCH: '1', GIT_PAGER: 'cat', LC_ALL: 'C' }) },
      (err, stdout) => done({ ok: !err, out: String(stdout || '') }));
  });
}

/** Commits per author: [{name,email,n,last}] */
export async function authors(root) {
  if (!(await hasGit())) return null;
  const r = await run('git', ['-C', root, '-c', 'log.showSignature=false', 'log', '-n', '20000', '--format=%aE%x09%aN%x09%at']);
  if (!r.ok) return [];
  const by = new Map();
  for (const l of r.out.split('\n')) {
    const [email, name, at] = l.split('\t');
    if (!at) continue;
    const k = email.toLowerCase();
    const a = by.get(k) || { email: k, name, n: 0, last: 0 };
    a.n++; a.last = Math.max(a.last, +at); by.set(k, a);
  }
  return [...by.values()];
}
const heads = (common) => {
  let n = 0;
  const go = (d) => { let l = []; try { l = fs.readdirSync(d, { withFileTypes: true }); } catch { /* none */ } for (const e of l) if (e.isDirectory()) go(path.join(d, e.name)); else n++; };
  go(path.join(common, 'refs', 'heads'));
  return n + (read(path.join(common, 'packed-refs')).match(/ refs\/heads\//g) || []).length;
};
const WANTED = /^(?:[^/]+\/){0,2}(?:readme\.(?:md|markdown|txt)|package\.json|pyproject\.toml|requirements\.txt|CNAME|vercel\.json|wrangler\.(?:toml|jsonc?)|index\.html)$/i;
/**
 * Where the newest work of a repository is, when that isn't the folder itself: another worktree ({dir}), or a branch
 * nobody has open ({list, text}). null: the folder is the newest.
 */
export async function newest(root, common) {
  if (!(await hasGit()) || (!fs.existsSync(path.join(common, 'worktrees')) && heads(common) < 2)) return null;
  const r = await run('git', ['-C', root, 'for-each-ref', '--sort=-committerdate', '--format=%(HEAD)%09%(committerdate:unix)%09%(refname)%09%(worktreepath)', 'refs/heads']);
  if (!r.ok) return null;
  const all = r.out.split('\n').filter(Boolean).map((l) => { const [head, at, ref, dir] = l.split('\t'); return { here: head === '*', at: +at, ref, dir }; });
  const top = all[0];
  let here = all.find((x) => x.here)?.at;
  if (here === undefined) here = +(await run('git', ['-C', root, 'log', '-1', '--format=%ct'])).out || 0; // on no branch
  if (!top || top.here || top.at <= here) return null;
  if (top.dir) return fs.existsSync(top.dir) ? { dir: top.dir } : null;
  const list = (await run('git', ['-C', root, 'ls-tree', '-r', '--name-only', '-z', top.ref])).out.split('\0').filter(Boolean).slice(0, 20000);
  const text = new Map(), want = list.filter((f) => WANTED.test(f)).sort((a, b) => a.split('/').length - b.split('/').length).slice(0, 8);
  await Promise.all(want.map(async (f) => { const x = await run('git', ['-C', root, 'show', `${top.ref}:${f}`]); if (x.ok) text.set(f, x.out); }));
  return list.length ? { list, text } : null;
}
export async function globalUser() {
  if (!(await hasGit())) return {};
  const [e, n] = await Promise.all([run('git', ['config', '--global', 'user.email']), run('git', ['config', '--global', 'user.name'])]);
  return { email: e.out.trim().toLowerCase(), name: n.out.trim() };
}
