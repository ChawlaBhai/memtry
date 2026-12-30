// Turns any path seen in a chat into the project folder it belongs to.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { gitDirs, inspect } from './git.mjs';
import { flat, isCommon, isPart, isMachine, stem } from './names.mjs';

const MANIFESTS = ['package.json', 'pyproject.toml', 'requirements.txt', 'Cargo.toml', 'go.mod', 'pom.xml', 'build.gradle', 'build.gradle.kts', 'settings.gradle.kts', 'settings.gradle', 'Gemfile', 'composer.json',
  'pubspec.yaml', 'Package.swift', 'CMakeLists.txt', 'Makefile', 'deno.json', 'mix.exs', 'index.html', 'project.godot'];
const DEPENDENCY = /[\\/](node_modules|site-packages|\.venv|venv|vendor|Pods|\.gradle|\.cargo|\.rustup|\.npm|\.cache|bower_components)([\\/]|$)/;
const DATED = /^\d{4}-\d{2}(-\d{2})?$/;

export class Places {
  constructor(home = os.homedir()) {
    this.home = this.real(home) || home;
    this.starts = new Set();   // folders where the person opened a chat
    this.cache = new Map(); this.kids = new Map(); this.boxes = new Map(); this.reals = new Map();
    this.temps = [...new Set([os.tmpdir(), '/tmp', '/private/tmp', '/var/folders', '/private/var/folders', '/var/tmp'].flatMap((t) => [t, this.real(t)]).filter(Boolean))]
      .filter((t) => !this.within(this.home, t)); // a test home may itself live in a temp folder
    this.known = new Map(); // flat name -> Set(root), to follow folders that moved
  }
  real(p) {
    if (this.reals?.has(p)) return this.reals.get(p);
    let r = ''; try { r = fs.realpathSync.native(p); } catch { /* gone */ }
    this.reals?.set(p, r); return r;
  }
  within(p, dir) { return p === dir || p.startsWith(dir.endsWith(path.sep) ? dir : dir + path.sep); }
  children(dir) {
    if (!this.kids.has(dir)) {
      let l = []; try { l = fs.readdirSync(dir, { withFileTypes: true }).filter((e) => (e.isDirectory() || e.isSymbolicLink()) && !e.name.startsWith('.') && e.name !== 'node_modules')
        .map((e) => path.join(dir, e.name)).filter((p) => { try { return fs.statSync(p).isDirectory(); } catch { return false; } }); } catch { /* no access */ }
      this.kids.set(dir, l);
    }
    return this.kids.get(dir);
  }
  hasManifest(dir) { return MANIFESTS.some((m) => fs.existsSync(path.join(dir, m))); }

  /** A shelf that holds projects, and is not one itself. */
  isShelf(dir, depth = 2) {
    const k = dir + depth;
    if (this.boxes.has(k)) return this.boxes.get(k);
    const yes = (() => {
      if (this.within(this.home, dir)) return true;
      if (path.dirname(dir) === this.home && /^(pictures|music|movies|videos|public|documents|desktop|downloads|projects?|code|dev|developer|src|repos?|workspaces?|github|git|work|sites)$/i.test(path.basename(dir))) return true;
      if (DATED.test(path.basename(dir))) return true;
      if (!this.within(dir, this.home) && (path.dirname(dir) === dir || /^\/(Volumes|mnt|media|srv|opt|home|Users)(\/[^/]+)?$/.test(dir))) return true;
      if (gitDirs(dir) || this.hasManifest(dir)) return false;
      const kids = this.children(dir);
      if (kids.length && kids.every((c) => DATED.test(path.basename(c)))) return true;
      const own = flat(path.basename(dir));
      const gits = kids.filter((c) => gitDirs(c));
      const apart = gits.filter((c) => !isPart(path.basename(c)) && stem(path.basename(c)) !== own);
      if (gits.length >= 2 && apart.length >= 1) return true;
      // A shelf of shelves counts when the inner one holds the person's own work, not a pile of downloads.
      return depth > 0 && kids.some((c) => this.isShelf(c, depth - 1) && this.children(c).some((k) => inspect(k)?.here.length));
    })();
    this.boxes.set(k, yes);
    return yes;
  }

  /** Why a path can never be the person's project, or ''. */
  junk(p) {
    if (this.temps.some((t) => this.within(p, t))) return 'a temporary folder';
    if (DEPENDENCY.test(p)) return 'a dependency';
    if (this.within(p, this.home)) {
      const first = path.relative(this.home, p).split(path.sep)[0];
      if (first.startsWith('.')) return "a tool's own settings folder";
      if (first === 'Library' || first === 'AppData') return "an app's own data";
      if (first === 'Applications') return 'an installed app';
    } else if (/^\/(System|Library|Applications|usr|opt|bin|sbin|etc|dev|proc|var|snap|nix)(\/|$)/.test(p) || /^[A-Z]:\\(Windows|Program Files)/i.test(p)) return 'part of the system';
    return '';
  }

  /** @returns {{root?:string, gone?:string, why?:string}} */
  find(p) {
    if (!p) return {};
    p = path.normalize(p).replace(/(?<=.)[\\/]+$/, '');
    if (!this.cache.has(p)) this.cache.set(p, this.#find(p));
    return this.cache.get(p);
  }
  #find(p) {
    const cut = p.match(DEPENDENCY);
    if (cut && cut.index > 0) p = p.slice(0, cut.index); // work inside node_modules counts for the project around it
    let here = p, rest = [];
    while (!this.real(here)) { rest.unshift(path.basename(here)); const up = path.dirname(here); if (up === here) return {}; here = up; }
    here = this.real(here);
    const why = this.junk(here) || this.junk(path.join(here, ...rest));
    if (why) return { why, root: undefined };
    try { if (!fs.statSync(here).isDirectory()) here = path.dirname(here); } catch { return {}; }
    // Climb to the highest folder below a shelf.
    let root = '', at = here;
    while (!this.isShelf(at)) { root = at; const up = path.dirname(at); if (up === at) break; at = up; }
    if (root && !gitDirs(root)) {
      // A repository inside a plain folder is its own thing, unless it is only a part ("app", "site").
      // So is a folder one level down where the person opened chats.
      const chain = [];
      for (let s = here; s !== root; s = path.dirname(s)) chain.unshift(s);
      const sub = chain.find((s) => gitDirs(s) && !isPart(path.basename(s)) && stem(path.basename(s)) !== stem(path.basename(root)))
        ?? (!this.hasManifest(root) && chain[0] && this.starts.has(chain[0]) && !isPart(path.basename(chain[0])) ? chain[0] : '');
      if (sub) root = sub;
    }
    if (root && !gitDirs(root) && path.relative(this.home, root).split(path.sep).some((x) => x.startsWith('.'))) return { why: 'a hidden folder' };
    if (root) return { root: this.mainCopy(root) };
    return rest.length ? { gone: path.join(here, ...rest) } : {};
  }
  /** A git worktree is a second desk for the same repository. */
  mainCopy(root) {
    const d = gitDirs(root);
    if (!d || d.own === d.common || path.basename(d.common) !== '.git') return root;
    return this.real(path.dirname(d.common)) || root;
  }
  start(p) { const r = this.real(p); if (r) this.starts.add(r); }

  learn(root, names) {
    for (const n of names) { const k = flat(n); if (!k || isCommon(n) || isMachine(n)) continue; (this.known.get(k) ?? this.known.set(k, new Set()).get(k)).add(root); }
  }
  /** A folder that is gone: same name somewhere else, and only one such place, is certain enough. */
  follow(gone) {
    const parts = path.relative(this.home, gone).split(path.sep).filter((x) => x && x !== '..');
    for (let i = parts.length - 1; i >= 0; i--) {
      const hit = this.known.get(flat(parts[i]));
      if (hit) return hit.size === 1 ? { root: [...hit][0] } : {};
    }
    for (let i = parts.length - 1; i >= 0; i--) {
      if (!isCommon(parts[i]) && !isPart(parts[i]) && !isMachine(parts[i]) && !/[+:&]/.test(parts[i])) {
        const lost = path.join(this.home, ...parts.slice(0, i + 1));
        return fs.existsSync(lost) ? {} : { lost }; // a folder that is still there is not the one that went
      }
    }
    return {};
  }
}
