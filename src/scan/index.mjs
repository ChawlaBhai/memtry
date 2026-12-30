// The scan: past chats in, a ranked list of real projects out. Reads only. Same input, same answer.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { listSources, readSource, ALL } from './sources.mjs';
import { Places } from './places.mjs';
import { inspect, authors, globalUser, remoteKey, remoteOwner, cleanRemote, hasGit, newest, bestFirst } from './git.mjs';
import { draft } from './draft.mjs';
import { quotesIn, weigh } from './quotes.mjs';
import { isEmptyTalk, titleFrom, titleOf } from './typed.mjs';
import { flat, stem, hadPart, slugify, isCommon, isMachine, isPart, isOrdinary, isJoined, words } from './names.mjs';
import { maskAll, maskPiece, secretsIn } from '../text.mjs';
export { apply } from './apply.mjs';

export const sources = () => listSources();

const DAY = 864e5;
const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/**
 * folders: where the person said projects are, looked through for ones no chat speaks of. skip: folders that must not be looked at.
 * hush: is this message about something the person wants left out?
 * @param {{sources?:string[], onProgress?:(p:object)=>void, now?:number, folders?:string[], skip?:(p:string)=>boolean, hush?:(t:string)=>boolean}} [opts]
 */
export async function scan({ sources: only, onProgress = () => {}, now = Date.now(), mask = maskAll, folders = [], skip = null, hush = null } = {}) {
  const started = Date.now();
  const wanted = listSources().filter((s) => s.found && (!only || only.includes(s.id)));
  const total = wanted.reduce((n, s) => n + s.bytes, 0);
  const chats = [], agents = [];
  let bytes = 0, told = 0;
  for (const s of wanted) {
    let n = 0, m = 0;
    const copies = new Set();
    const r = await readSource(s.id, {
      emit: (c) => {
        if (skip && c.cwd && skip(c.cwd)) return;
        if (skip || hush) { c.msgs = c.msgs.filter((x) => !(skip && x.cwd && skip(x.cwd)) && !hush?.(x.text)); if (!c.msgs.length) return; if (hush?.(c.title ?? '')) c.title = ''; }
        // A chat that was split or continued elsewhere carries copies of what was said before. They count as evidence once.
        for (const x of c.msgs) if (x.text.length > 40) { if (copies.has(x.text)) x.again = true; else copies.add(x.text); }
        chats.push(c); n++; m += c.msgs.length;
      },
      onBytes: (b) => { bytes += b; if (Date.now() - told > 100) { told = Date.now(); onProgress({ step: 'reading', source: s.name, bytes, total, chats: chats.length }); } },
    });
    const why = {};
    for (const k of r.skipped) why[k.why] = (why[k.why] || 0) + 1;
    agents.push({ id: s.id, name: s.name, chats: n, messages: m, skipped: Object.entries(why).map(([w, count]) => ({ why: w, count })) });
  }
  onProgress({ step: 'finding projects', chats: chats.length });

  const places = new Places();
  for (const c of chats) if (c.cwd) places.start(c.cwd);
  const found = new Map(); // root -> candidate
  const leftOut = new Map(); // path -> {why, n}
  const leave = (p, why, extra = {}) => { const o = leftOut.get(p); if (o) o.n++; else leftOut.set(p, { path: p, why, n: 1, ...extra }); };
  const cand = (root) => found.get(root) ?? found.set(root, { root, gone: false, git: null }).get(root);

  const seenPaths = new Set(), looked = new Map();
  const see = (p, isStart) => {
    if (skip && p && skip(p)) return;
    if (!p || (seenPaths.has(p) && !isStart)) return;
    seenPaths.add(p);
    const f = places.find(p);
    if (f.root) cand(f.root);
    else if (f.why && isStart) leave(shorten(places, p), cap(f.why));
  };
  for (const c of chats) {
    see(c.cwd, true);
    for (const p of c.early.keys()) see(p);
    for (const m of c.msgs) { if (m.cwd !== c.cwd) see(m.cwd); for (const p of m.touch.keys()) see(p); }
  }
  // Projects in the folders the person named, whether or not a chat speaks of them
  for (const p of folders.flatMap((d) => projectsIn(d, skip))) { const f = places.find(p); if (f.root) { cand(f.root); looked.set(f.root, (looked.get(f.root) ?? 0) + papersAt(p)); } }
  // Neighbours on the same shelf: projects with commits but no chats.
  for (const shelf of new Set([...found.keys()].map((r) => path.dirname(r)))) {
    if (!places.isShelf(shelf) || shelf === places.home || path.dirname(shelf) === shelf) continue;
    for (const kid of places.children(shelf)) {
      if (places.junk(kid) || skip?.(kid)) continue;
      const near = places.isShelf(kid) ? places.children(kid) : [kid];
      for (const k of near) if (fs.existsSync(path.join(k, '.git'))) { const f = places.find(k); if (f.root) cand(f.root); }
    }
  }

  if (skip) for (const r of [...found.keys()]) if (skip(r)) found.delete(r);
  await whoMadeWhat(found, places);
  for (const [r, k] of looked) if (found.has(r)) found.get(r).papers = k;

  // Names first, so folders that moved can be followed by name.
  for (const c of chats) { const r = places.find(c.cwd).root; if (r && found.has(r)) found.get(r).started = true; }
  for (const c of found.values()) {
    c.names = [path.basename(c.root), ...(c.gits || []).flatMap((g) => [path.basename(g.root), g.remote ? path.basename(g.remote) : ''])].filter((n) => n && !isMachine(n) && !isPart(n));
    places.learn(c.root, c.names);
  }
  const resolved = new Map();
  const where = (p, isStart) => {
    if (!p) return '';
    const k = p + (isStart ? '!' : '');
    if (resolved.has(k)) return resolved.get(k);
    const f = places.find(p);
    let r = f.root || '';
    if (!r && f.gone) {
      const to = places.follow(f.gone);
      if (to.root) r = to.root;
      else if (to.lost && isStart) { r = to.lost; if (!found.has(r)) found.set(r, { root: r, gone: true, git: null, names: [path.basename(r)], own: 0, commits: 0 }); }
    }
    resolved.set(k, r);
    return r;
  };
  for (const c of chats) where(c.cwd, true);

  const groups = merge([...found.values()], places);
  const groupOf = new Map(); for (const g of groups) for (const c of g.parts) groupOf.set(c.root, g);
  shareOut(chats, groups, groupOf, where);
  joinByWork(groups, groupOf);

  onProgress({ step: 'drafting', projects: groups.length });
  const projects = [], you = { quotes: [], messages: 0, chats: 0 };
  for (const g of groups) {
    if (g.into) continue;
    const why = whyNot(g, now);
    if (why === SILENT) continue;
    if (why) { leave(g.parts[0].root, why, { name: g.parts[0].names?.[0] || path.basename(g.parts[0].root), chats: g.chats.size, messages: g.items.length }); continue; }
    const p = describe(g, now, mask);
    g.project = p; projects.push(p);
  }
  projects.sort((a, b) => b.score - a.score || (a.slug < b.slug ? -1 : 1));
  const used = new Set(['you']);
  for (const p of projects) { let s = p.slug, i = 2; while (used.has(s)) s = `${p.slug}-${i++}`; used.add(p.slug = s); }

  const loose = chats.flatMap((c) => c.msgs.filter((m) => !m.group || m.group.hub).map((m) => ({ m, c })));
  you.messages = loose.length;
  you.chats = new Set(loose.map((x) => x.c)).size;
  you.quotes = pickQuotes(chats.flatMap((c) => c.msgs.map((m) => ({ m, c }))), mask, 60, true);
  you.excerpts = excerpts(loose.length > 20 ? loose : chats.flatMap((c) => c.msgs.map((m) => ({ m, c }))), mask, 5000);

  const result = {
    projects, you, agents,
    left_out: [...leftOut.values()].map(({ n, ...x }) => x).sort((a, b) => (b.messages || 0) - (a.messages || 0) || (a.path < b.path ? -1 : 1)),
    chats: chats.length, messages: chats.reduce((n, c) => n + c.msgs.length, 0), bytes, ms: Date.now() - started, git: await hasGit(),
  };
  // The messages themselves, for apply({keep:true}). Hidden, so that printing a result never prints chats.
  Object.defineProperty(result, 'said', { enumerable: false, value: chats.map((c) => ({ agent: c.agent, id: c.id, title: titleOf(c.title), at: c.at, last: c.last, cwd: c.cwd, lines: c.msgs.filter((m) => !m.again).map((m) => ({ at: m.at, text: m.text, short: !!m.short, project: (m.group?.into ?? m.group)?.project ?? null, left: !!m.group && !m.group.hub && !(m.group.into ?? m.group).project })) })) });
  // Which quotes and excerpts were surely typed by hand: the only ones offered as the person's own rules.
  Object.defineProperty(result, 'short', { enumerable: false, value: new Set(chats.flatMap((c) => c.msgs.filter((m) => m.short).map((m) => refOf(c, m)))) });
  return result;
}

const SIGN = /^(?:\.git|package\.json|pyproject\.toml|Cargo\.toml|go\.mod|build\.gradle(?:\.kts)?|settings\.gradle(?:\.kts)?|Package\.swift|pubspec\.yaml|composer\.json|Gemfile|index\.html|CLAUDE\.md|AGENTS\.md|GEMINI\.md|README\.md)$/;
const kidsOf = (d) => { try { return fs.readdirSync(d, { withFileTypes: true }); } catch { return []; } };
/** Folders below this one that are projects by the names in them. */
function projectsIn(dir, skip, depth = 4, out = []) {
  if (skip?.(dir) || out.length >= 400) return out;
  const l = kidsOf(dir); if (l.some((e) => SIGN.test(e.name))) { out.push(dir); return out; }
  if (depth > 0) for (const e of l.slice(0, 500)) if (e.isDirectory() && e.name[0] !== '.' && !/^(?:node_modules|vendor|Pods|venv)$/.test(e.name)) projectsIn(path.join(dir, e.name), skip, depth - 1, out);
  return out;
}
const papersAt = (d) => kidsOf(d).reduce((k, e) => k + (e.isFile() && /\.md$/i.test(e.name) ? 1 : e.isDirectory() && !/^\.|^(?:node_modules|vendor|venv|third[-_]?party)$/.test(e.name) ? kidsOf(path.join(d, e.name)).filter((x) => /\.md$/i.test(x.name)).length : 0), 0);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
/** Many temp folders are one line, not a hundred. */
function shorten(places, p) {
  const t = places.temps.find((x) => places.within(p, x));
  if (t) return t;
  const rel = path.relative(places.home, p).split(path.sep);
  return rel[0] === '..' ? p : path.join(places.home, ...rel.slice(0, rel[0] === 'Library' || rel[0] === 'AppData' ? 3 : 2));
}

/** Fills git facts, and works out which repositories are the person's own. */
async function whoMadeWhat(found, places) {
  const list = [...found.values()];
  for (const c of list) {
    c.gits = [];
    const top = inspect(c.root);
    if (top) c.gits.push(top);
    else for (const k of places.children(c.root)) if (places.find(k).root === c.root) { const g = inspect(k); if (g) c.gits.push(g); }
    c.git = c.gits[0] || null;
  }
  const emails = new Set(), names = new Set();
  const me = await globalUser();
  const know = (email, name) => { if (email && !/^(noreply|no-reply)@/.test(email)) emails.add(email.toLowerCase()); if (name && flat(name).length > 3) names.add(flat(name)); };
  know(me.email, me.name);
  for (const c of list) for (const g of c.gits) if (g.here.length) for (const [e, n] of g.people) know(e, n);
  const all = list.flatMap((c) => c.gits.map((g) => ({ c, g })));
  await pool(all, 8, async ({ g }) => { [g.authors, g.fresh] = await Promise.all([authors(g.root), newest(g.root, g.common)]); });
  const owners = new Map();
  for (const { g } of all) {
    const mine = (g.authors || []).filter((a) => emails.has(a.email) || names.has(flat(a.name)) || [...emails].some((e) => /noreply\.github\.com$/.test(a.email) && a.email.includes(e.split('@')[0])));
    g.own = Math.max(g.here.length, mine.reduce((n, a) => n + a.n, 0));
    g.total = (g.authors || []).reduce((n, a) => n + a.n, 0) || g.here.length;
    g.last = Math.max(0, ...mine.map((a) => a.last), ...g.here);
    const o = remoteOwner(g.remote);
    if (o && g.own && g.own >= g.total / 2) owners.set(o, (owners.get(o) || 0) + 1);
  }
  for (const c of list) {
    c.own = c.gits.reduce((n, g) => n + g.own, 0);
    c.commits = c.own;
    c.lastCommit = Math.max(0, ...c.gits.map((g) => g.last));
    c.theirs = '';
    if (c.git && !c.own) {
      const g = c.git, o = remoteOwner(g.remote);
      if (g.remote && !owners.has(o)) c.theirs = `Downloaded from ${o || g.remote}, you never committed to it`;
      else if (g.total && !g.remote) c.theirs = 'Someone else\'s work, you never committed to it';
    }
    if (!c.git) {
      try {
        const p = JSON.parse(fs.readFileSync(path.join(c.root, 'package.json'), 'utf8'));
        const o = remoteOwner(typeof p.repository === 'string' ? p.repository.replace(/^(github:)?([\w.-]+\/[\w.-]+)$/, 'https://github.com/$2') : p.repository?.url?.replace(/^git\+/, ''));
        if (o && owners.size && !owners.has(o)) c.theirs = `A copy of ${o}'s work without its history`;
      } catch { /* no package file */ }
    }
  }
}
async function pool(items, n, fn) {
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) await fn(items[i++]); }));
}

/** Joins folders that are parts of the same project. */
function merge(list, places) {
  const up = new Map(list.map((c) => [c, c]));
  const top = (c) => { while (up.get(c) !== c) c = up.get(c); return c; };
  const join = (a, b) => { a = top(a); b = top(b); if (a !== b) up.set(b, a); };
  const by = (keyOf) => {
    const m = new Map();
    for (const c of list) for (const k of keyOf(c)) { if (!k) continue; if (m.has(k)) join(m.get(k), c); else m.set(k, c); }
  };
  by((c) => (c.gits || []).map((g) => g.common));
  by((c) => (c.gits || []).map((g) => remoteKey(g.remote)));
  const mine = list.filter((c) => !c.theirs && (c.git || c.gone || c.started));
  const stems = new Map();
  for (const c of mine) for (const n of c.names || []) {
    const s = stem(n);
    if (s.length < 3 || (isCommon(s) && (s.length !== 3 || !hadPart(n)))) continue;
    if (stems.has(s)) join(stems.get(s), c); else stems.set(s, c);
  }
  // "kite-site" belongs to "kite-flying-club" when only one project starts with that word.
  for (const c of mine) for (const n of c.names || []) {
    if (!hadPart(n)) continue;
    const s = stem(n); if (s.length < 5 || isCommon(s)) continue;
    const longer = new Set(mine.filter((o) => top(o) !== top(c) && (o.names || []).some((x) => words(x)[0] === s && flat(x) !== s)).map(top));
    if (longer.size === 1) join([...longer][0], c);
  }
  const out = new Map();
  for (const c of list) { const t = top(c); (out.get(t) ?? out.set(t, []).get(t)).push(c); }
  return [...out.values()].map((parts) => ({
    parts: parts.sort((a, b) => (a.gone ? 1 : 0) - (b.gone ? 1 : 0) || b.own - a.own || (a.root < b.root ? -1 : 1)),
    items: [], chats: new Map(), days: new Set(), worked: new Map(), writes: 0, near: new Map(),
  }));
}

/** Gives every message to the project it was about: where work followed, what it names, then where the chat was opened. */
function shareOut(chats, groups, groupOf, where) {
  const named = new Map(), solid = new Map(), byPath = []; // solid: names that count only when written in one piece
  for (const g of groups) if (g.parts.some((c) => c.git || c.gone || c.started)) for (const x of new Set(g.parts.flatMap((c) => c.names || []))) for (const n of new Set([flat(x), stem(x)])) {
    if (isCommon(n) || n.length < 4 || isOrdinary(n)) continue;
    if (isOrdinary(x)) { byPath.push(g); continue; } // "Of us" comes up in every second message
    const into = isJoined(x) ? solid : named;
    if (into.has(n) && into.get(n) !== g) into.set(n, null); else into.set(n, g);
  }
  const paths = [...new Set(byPath)].flatMap((g) => g.parts.map((p) => [g, new RegExp(`${esc(path.sep + path.basename(p.root))}(?![\\p{L}\\p{N}_-])`, 'iu')]));
  const mentions = (text) => {
    const w = words(text).slice(0, 600), hit = new Map();
    if (solid.size) for (const t of text.toLowerCase().split(/[^\p{L}\p{M}\p{N}]+/u).slice(0, 600)) { const g = solid.get(t); if (g) hit.set(g, (hit.get(g) || 0) + 1); }
    for (const [g, re] of paths) if (re.test(text)) hit.set(g, (hit.get(g) || 0) + 1);
    for (let i = 0; i < w.length; i++) for (const k of [w[i], w[i] + (w[i + 1] || ''), w[i] + (w[i + 1] || '') + (w[i + 2] || '')]) {
      const g = named.get(k); if (g) hit.set(g, (hit.get(g) || 0) + 1);
    }
    return hit;
  };
  // A folder people talk from about several projects: there a name in the message says more than the folder does.
  const talk = new Map();
  for (const c of chats) {
    const home = groupOf.get(where(c.cwd, true)) || null;
    for (const m of c.msgs) {
      m.base = groupOf.get(where(m.cwd, true)) || home; m.said = mentions(m.text.slice(0, 4000));
      if (!m.base) continue;
      const t = talk.get(m.base) ?? talk.set(m.base, { all: 0, away: 0, to: new Set() }).get(m.base);
      t.all++; if (m.said.size && !m.said.has(m.base)) { t.away++; for (const g of m.said.keys()) t.to.add(g); }
    }
  }
  const shared = (g) => { const t = talk.get(g); return !!t && (t.to.size >= 5 && t.away >= t.all * 0.1 || t.to.size >= 3 && t.away >= t.all * 0.2); };
  // In a long message one mention far down (a mail that lists what the person made) doesn't say what it is about.
  const clear = (m, n) => n > 1 || m.text.length <= 600;
  // A folder where chats are opened but the work happens elsewhere is a desk, not a project.
  const desk = new Map();
  for (const c of chats) {
    const home = groupOf.get(where(c.cwd, true)) || null;
    let last = null;
    const spread = new Map(), came = new Map(); // came: what was worked on or named in this chat
    for (const m of c.msgs) {
      const votes = new Map();
      for (const [p, w] of m.touch) { const g = groupOf.get(where(p)); if (g) votes.set(g, (votes.get(g) || 0) + Math.min(w, 40)); }
      const { base, said } = m;
      for (const [g, n] of said) votes.set(g, (votes.get(g) || 0) + (clear(m, n) || mentions(m.text.slice(0, 200)).has(g) ? Math.min(n, 3) * 12 : 4));
      const others = [...votes].filter(([g]) => g !== base).sort((a, b) => b[1] - a[1]);
      const baseVotes = votes.get(base) || 0;
      let to = others.length && others[0][1] >= 6 && others[0][1] > baseVotes * (base?.parts[0].git ? 1 : 0.5) ? others[0][0] : null;
      if (said.size === 1 && !said.has(base) && shared(base) && votes.get([...said.keys()][0]) >= 12) to = [...said.keys()][0];
      if (!to && base && (baseVotes >= 6 || base.parts[0].git)) to = base;
      if (!to && last && m.text.length < 400 && (!others.length || votes.has(last))) to = last; // "make it bigger" is about what came before
      to ??= base;
      for (const g of new Set([...said.keys(), ...(to ? [to] : [])])) came.set(g, (came.get(g) || 0) + 1);
      m.group = to; m.touchTotal = [...votes.values()].reduce((a, b) => a + b, 0);
      if (to) {
        to.items.push({ m, c });
        const n = to.chats.get(c) || 0; to.chats.set(c, n + 1);
        if (m.at) to.days.add(m.at.slice(0, 10));
        last = to;
        spread.set(to, (spread.get(to) || 0) + 1);
      }
      for (const [p, w] of m.touch) { const g = groupOf.get(where(p)); if (g) { g.worked.set(p, (g.worked.get(p) || 0) + w); g.writes += w; } }
    }
    for (const [p, w] of c.early) { const g = groupOf.get(where(p)); if (g) { g.worked.set(p, (g.worked.get(p) || 0) + w); g.writes += w; } }
    if (home && !home.parts[0].git) { const d = desk.get(home) || { in: 0, out: 0, to: new Set() }; for (const [g, n] of spread) if (g === home) d.in += n; else { d.out += n; d.to.add(g); } desk.set(home, d); }
    for (const a of came.keys()) for (const b of came.keys()) if (a !== b) a.near.set(b, (a.near.get(b) || 0) + Math.min(came.get(a), came.get(b)));
  }
  for (const [g, d] of desk) if (d.to.size >= 3 && d.out > d.in * 0.5) g.hub = true;
}

/** "vanitha" and "vanitatejwani", worked on in the same chats: one project under two spellings. */
function joinByWork(groups, groupOf) {
  for (const a of groups) for (const [b, n] of a.near) {
    if (a.into || b.into || a.hub || b.hub || n < 2) continue;
    const alike = a.parts.some((x) => b.parts.some((y) => (x.names || []).some((p) => (y.names || []).some((q) => sameStart(flat(p), flat(q))))));
    if (!alike) continue;
    const [to, from] = a.items.length + a.parts[0].own >= b.items.length + b.parts[0].own ? [a, b] : [b, a];
    to.parts.push(...from.parts); to.items.push(...from.items); to.writes += from.writes;
    for (const [k, v] of from.chats) to.chats.set(k, (to.chats.get(k) || 0) + v);
    for (const d of from.days) to.days.add(d);
    for (const [k, v] of from.worked) to.worked.set(k, (to.worked.get(k) || 0) + v);
    for (const i of from.items) i.m.group = to;
    from.into = to; for (const p of from.parts) groupOf.set(p.root, to);
  }
}
const sameStart = (p, q) => { let i = 0; while (i < p.length && p[i] === q[i]) i++; return i >= 5 && i >= Math.min(p.length, q.length) - 2 && p !== q; };

const SILENT = 'silent'; // an agent only passed through: not worth a line
function whyNot(g, now) {
  const c = g.parts[0], msgs = g.items.length, own = g.parts.reduce((n, p) => n + p.own, 0);
  const last = Math.max(...g.parts.map((p) => p.lastCommit || 0)) * 1000;
  if (g.hub) return `A desk you talk from: the chats here were about other projects`;
  if (!own && g.parts.some((p) => p.theirs)) return g.parts.find((p) => p.theirs).theirs;
  if (!own && g.parts.every((p) => /(^|[\\/])\.?(plugins?|skills?|extensions?)([-_ ]?(external|cache))?([\\/]|$)/i.test(p.root))) return 'A plugin or skill folder';
  if (own && !msgs && now - last > 540 * DAY) return `Old: last commit ${new Date(last).toISOString().slice(0, 7)}, no chats`;
  if (!g.parts.some((p) => p.theirs) && g.parts.some((p) => p.papers >= (p.git ? 1 : 2))) return ''; // found where the person said projects are, with something written in it
  if (g.parts.every((p) => !p.git && !p.gone && !p.started) && (msgs < 10 || g.days.size < 3)) return msgs >= 3 ? 'A folder of files that came up in chats. You never opened a chat in it' : SILENT;
  if (own < 3 && msgs < 3 && g.days.size < 2) {
    if (g.parts.every((p) => p.gone)) return `Gone from this computer, with only ${plural(msgs, 'message')} about it`;
    return msgs || own || g.parts[0].git ? `Too little to go on (${plural(msgs, 'message')}, ${plural(own, 'commit')})` : SILENT;
  }
  if (!own && msgs < 8 && g.items.every(({ m }) => isEmptyTalk(m.text) || m.text.length < 25)) return 'Only short tries, nothing to remember';
  return '';
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

function describe(g, now, mask) {
  const live = g.parts.filter((p) => !p.gone && fs.existsSync(p.root)), told = live.length ? live : g.parts; // a folder that is gone matters only when none is left
  const roots = live.map((p) => p.root);
  const d = roots.length ? draft(roots, g.worked, g.parts.flatMap((p) => p.names || []), new Map(live.map((p) => [p.root, p.gits?.find((x) => x.root === p.root)?.fresh]).filter(([, f]) => f))) : { about: '', title: '', packageNames: [], url: '', stack: [], files: [], media: [] };
  const remotes = bestFirst(new Set(g.parts.flatMap((p) => (p.gits || []).map((x) => x.remote)).filter(Boolean)));
  const name = pickName(g, d, remotes);
  const commits = g.parts.reduce((n, p) => n + p.own, 0);
  const days = new Set(g.days);
  for (const p of g.parts) for (const x of p.gits || []) for (const t of x.here) days.add(new Date(t * 1000).toISOString().slice(0, 10));
  const chats = [...g.chats].map(([c, n]) => ({ agent: c.agent, id: c.id, title: titleOf(c.title) || titleFrom(c.msgs[0].text), at: c.last || c.at, path: /\.(db|sqlite3?|vscdb)$|history\.jsonl$/.test(c.file) ? `${c.agent}:${c.id}` : c.file, messages: n }))
    .sort((a, b) => (a.at < b.at ? 1 : -1));
  const lastAt = Math.max(0, ...g.items.map(({ m }) => (m.at ? Date.parse(m.at) : 0)), ...g.parts.map((p) => (p.lastCommit || 0) * 1000));
  const ago = lastAt ? (now - lastAt) / DAY : 999;
  const aliases = [...new Set([...g.parts.flatMap((p) => p.names || []), ...d.packageNames, ...(d.title && d.title.length < 30 ? [d.title] : [])])]
    .filter((a) => flat(a) !== flat(name) && !isMachine(a) && !isPart(a) && !/\d{6,}/.test(a) && flat(a).length > 2)
    .filter((a, i, l) => l.findIndex((b) => flat(b) === flat(a)) === i).slice(0, 8);
  return {
    slug: slugify(name), name, kind: 'project', about: mask(d.about || ''), aboutFrom: d.aboutFrom ? path.basename(d.aboutFrom) : '', paths: [...new Set(told.map((p) => p.root))], gone: live.length ? [] : told.map((p) => p.root),
    aliases, remote: cleanRemote(remotes[0] || ''), remotes, url: d.url || '', stack: d.stack, chats, files: d.files, media: d.media,
    days: days.size, messages: g.items.length, commits, last: lastAt ? new Date(lastAt).toISOString() : '',
    quotes: pickQuotes(g.items, mask, 40), excerpts: excerpts(g.items, mask, 6000),
    score: Math.round((days.size * 3 + Math.sqrt(g.items.length) * 4 + Math.sqrt(commits) * 2 + 20 * Math.exp(-ago / 45)) * 10) / 10,
  };
}

/** The name the person actually says wins. Then the title, then the folder. */
function pickName(g, d, remotes) {
  const bare = (n) => {
    const w = n.replace(/[_-](archived|backup|copy|old)?[_-]?\d{6,}$/i, '').split(/[-_ ]+/);
    while (w.length > 1 && isPart(w.at(-1))) w.pop();
    return w.join(' ').trim();
  };
  const folders = g.parts.map((p) => path.basename(p.root)), repos = remotes.map((r) => path.basename(r));
  const known = [...folders, ...g.parts.flatMap((p) => p.names || []), ...repos].filter((n) => !isMachine(n));
  const stems = new Set(known.flatMap((n) => [flat(n), stem(n)]).filter((s) => s.length > 2));
  // Of a title like "Kite · Flying book", keep the piece that is also a folder or repository name.
  const pieces = (d.title || '').split(/\s*[:|·•–—(),]\s*|\s+-\s+/).map((s) => s.replace(/[^\p{L}\p{M}\p{N}\s.&'’+-]|[\uFE00-\uFE0F]/gu, '').trim()).filter((s) => s && words(s).length <= 4 && s.length <= 28);
  const title = pieces.find((s) => stems.has(flat(s))) || pieces.map((s) => s.split(' ')[0]).find((s) => stems.has(flat(s))) || pieces[0] || '';
  const list = [title, ...known, ...d.packageNames].map((n, i) => ({ n: bare(n), i })).filter(({ n }) => n && !isMachine(n) && !isPart(n));
  if (!list.length) return folders[0];
  const text = g.items.slice(0, 400).map(({ m }) => words(m.text).join(' ')).join(' \n ');
  let best = null;
  const at = new Map();
  for (const { n, i } of list) {
    const k = flat(n);
    const old = at.get(k);
    if (old) { if (/[A-Z]/.test(n) && !/[A-Z]/.test(old.n)) old.n = n; continue; } // same name, better capitals
    // "job hunt" is also just something people say, so a name of several words counts for less than one written together.
    const spaced = words(n).join(' '), said = spaced === k ? count(text, k) : /\p{L}[-_ ]+\p{L}/u.test(n) ? count(text, k) * 2 + count(text, spaced) / 3 : count(text, spaced) + count(text, k);
    const pkg = i > known.length;
    const x = { n, score: (isCommon(n) ? -4 : pkg ? 0 : Math.min(said, 500)) + (n === bare(title) ? 2.5 : 0) + (n === bare(folders[0]) ? 1.5 : 0) - i * 0.1 };
    at.set(k, x);
    if (!best || x.score > best.score) best = x;
  }
  return /[^\p{Ll}\d\s.-]/u.test(best.n) ? best.n : best.n.replace(/^\p{L}/u, (c) => c.toUpperCase());
}
const count = (text, w) => { if (w.length < 3) return 0; let n = 0, i = -1; const t = ` ${text} `, k = ` ${w} `; while ((i = t.indexOf(k, i + 1)) !== -1) n++; return n; };

const refOf = (c, m) => `${c.file}#${m.ref}`;

const bagOf = (t) => new Set(words(t).filter((w) => w.length > 2));
const overlap = (a, b) => { let n = 0; const [s, l] = a.size < b.size ? [a, b] : [b, a]; for (const w of s) if (l.has(w)) n++; return s.size ? n / Math.max(s.size, l.size * 0.6) : 0; };

/**
 * Rules, corrections and decisions first, then likings; newest first among equals. Of a point made more than once the
 * newest version stays and counts for more. With `wide`, what holds across projects or is about the person leads.
 */
export function pickQuotes(items, mask, max, wide = false) {
  const all = [];
  for (const { m, c } of items) if (!m.again) for (const q of quotesIn(m.text)) {
    const about = /\b(i am|i'm|my name|my (wife|father|mother|friend|company|laptop|phone)|for me|all (my )?projects|every project|everywhere|any project|all agents|every agent)\b/i.test(q.text);
    all.push({ m, text: q.text, at: m.at, agent: c.agent, ref: refOf(c, m), kind: q.kind, w: q.w + (wide && about ? 4 : 0), bag: bagOf(q.text) });
  }
  all.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)); // newest first, so the newest wording is met first
  const kept = [], by = new Map(); // word -> quotes that have it
  for (const x of all) {
    const near = new Map();
    for (const w of x.bag) for (const o of by.get(w) || []) near.set(o, (near.get(o) || 0) + 1);
    const same = [...near].find(([o, n]) => n >= 3 && overlap(o.bag, x.bag) > 0.7)?.[0];
    if (same) { same.times = (same.times || 1) + 1; continue; }
    kept.push(x);
    for (const w of x.bag) (by.get(w) ?? by.set(w, []).get(w)).push(x);
  }
  return kept.map((x) => ({ ...x, w: x.w + Math.min((x.times || 1) - 1, 3) * 0.7 }))
    .sort((a, b) => b.w - a.w || (a.at < b.at ? 1 : -1)).slice(0, max)
    .map(({ w, times, bag, m, ...x }) => ({ ...x, text: mask(piece(m, x.text)) }));
}

/** A sentence out of a message, without the secrets that only the whole message gives away. */
const inside = new WeakMap();
const piece = (m, text) => { let v = inside.get(m); if (!v) inside.set(m, v = secretsIn(m.text)); return v.length ? maskPiece('', text, v) : text; };

const PIECE = 1000; // characters: no message takes more of a packet than this, its opening one twice as much
/** The part of a long message that teaches most: whole sentences around its strongest points. */
function essence(text, max) {
  if (text.length <= max * 1.15) return text;
  const parts = text.split(/(?<=[.!?।])\s+|\n+/).filter((s) => s.trim()).flatMap((s) => (s.length > 400 ? s.match(/.{1,320}(?:\s|$)|.{1,320}/gs) : [s]));
  const w = parts.map((s) => weigh(s)), pick = new Set([0]);
  let used = parts[0].length;
  const order = parts.map((_, i) => i).sort((a, b) => w[b] - w[a] || a - b);
  for (const i of order) for (const k of [i, i - 1, i + 1]) { // a point is hard to read without what stands beside it
    if (!w[i] && !pick.has(i - 1) && !pick.has(i + 1)) break; // no crumbs from elsewhere
    if (k < 0 || k >= parts.length || pick.has(k) || used + parts[k].length > max) continue;
    pick.add(k); used += parts[k].length + 1;
  }
  let out = '', last = -1;
  for (const k of [...pick].sort((a, b) => a - b)) { out += (last < 0 ? '' : k === last + 1 ? ' ' : ' […] ') + parts[k].trim(); last = k; }
  return last < parts.length - 1 ? `${out} […]` : out;
}

/**
 * The messages that teach most, within a token budget: rules, corrections, decisions and reasons before the rest.
 * `strong` marks those. Strong ones come first, newest first; the others follow in the order they were said.
 */
export function excerpts(items, mask, budget) {
  const list = items.filter(({ m }) => !m.again && !isEmptyTalk(m.text) && m.text.length > 30);
  if (!list.length) return [];
  const df = new Map(), opening = new Set(), heard = new Set();
  let from = '9', to = '';
  const all = list.map(({ m, c }, i) => {
    const bag = bagOf(m.text);
    for (const w of bag) df.set(w, (df.get(w) || 0) + 1);
    if (!heard.has(c)) { heard.add(c); opening.add(i); }
    if (m.at) { if (m.at < from) from = m.at; if (m.at > to) to = m.at; }
    return { m, c, i, bag };
  });
  const born = Date.parse(from), span = Math.max(1, Date.parse(to) - born);
  const eldest = all.reduce((a, b) => (a.m.at <= b.m.at ? a : b));
  for (const x of all) {
    const t = x.m.text, q = quotesIn(t, 5);
    let rare = 0; for (const w of x.bag) rare += Math.log(1 + list.length / df.get(w));
    x.points = q.reduce((n, y, k) => n + y.w / (k + 1), 0); // the second point counts half, so length alone does not win
    x.strong = q.some((y) => y.kind !== 'preference' && y.w >= 3);
    x.s = x.points + rare / Math.sqrt(x.bag.size + 4) + Math.min(t.length, 600) / 300 + (opening.has(x.i) ? 1.5 : 0) + (x === eldest ? 4 : 0) + (x.m.at ? 1.5 * (Date.parse(x.m.at) - born) / span : 0);
  }
  all.sort((a, b) => b.s - a.s || a.i - b.i);
  const out = [], per = new Map();
  let used = 0;
  for (const x of all) {
    if (used >= budget * 0.97) break;
    const same = out.find((o) => overlap(o.bag, x.bag) > 0.6);
    if (same && !(x.m.at > same.m.at && x.points >= same.points * 0.7)) continue; // said before, and not newer
    const n = per.get(x.c) || 0;
    if (!same && n >= 8 && per.size < heard.size) continue; // let other chats speak too
    const text = mask(essence(mask(x.m.text).replace(/\n{3,}/g, '\n\n'), x === eldest ? PIECE * 2 : PIECE)), cost = Math.ceil(text.length / 3.6) + 20;
    if (used - (same?.cost || 0) + cost > budget) continue;
    if (same) { out.splice(out.indexOf(same), 1); used -= same.cost; per.set(same.c, per.get(same.c) - 1); }
    used += cost; per.set(x.c, (per.get(x.c) || 0) + 1);
    out.push({ ...x, text, cost });
  }
  return out.sort((a, b) => b.strong - a.strong || (a.strong ? (a.m.at < b.m.at ? 1 : -1) : a.m.at < b.m.at ? -1 : 1))
    .map((x) => ({ at: x.m.at, agent: x.c.agent, ref: refOf(x.c, x.m), ...(x.strong ? { strong: true } : {}), text: x.text }));
}
export { ALL };
