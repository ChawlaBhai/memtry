// The local view: a small web server for one person on one machine.
// It listens on 127.0.0.1 only, hands out one key per opening link (never as a cookie: every port shares those), and never opens, runs or fetches anything.
// Only when the person turns it on does a second door open for other devices on the same private network: see lan.mjs.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const WEB = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'web');
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.txt': 'text/plain; charset=utf-8' };
const CSP = [
  "default-src 'none'", "script-src 'self'", "style-src 'self'", "img-src 'self'", "font-src 'self'", "connect-src 'self'",
  "base-uri 'none'", "form-action 'none'", "frame-ancestors 'none'", "require-trusted-types-for 'script'", "trusted-types 'none'",
].join('; ');
const HEADERS = {
  'Content-Security-Policy': CSP, 'X-Content-Type-Options': 'nosniff', 'X-Frame-Options': 'DENY', 'Referrer-Policy': 'same-origin',
  'Cross-Origin-Opener-Policy': 'same-origin', 'Cross-Origin-Resource-Policy': 'same-origin',
  'Permissions-Policy': 'camera=(), microphone=(), geolocation=()', 'Cache-Control': 'no-store',
};
const MAX_BODY = 64 * 1024;

const local = (t) => { const d = new Date(t); return Number.isNaN(+d) ? '' : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const oops = (status, message) => Object.assign(new Error(message), { status });
const sha = (s) => crypto.createHash('sha256').update(String(s ?? '')).digest('hex');
/** What a device that is not this computer may do. Everything else is the owner's alone. */
const DEVICE_READS = new Set(['GET map', 'GET growth', 'GET repo/:', 'GET doc/:/:', 'GET search', 'GET log', 'GET diff/:', 'GET desk', 'GET now/:', 'GET receipts', 'GET settle', 'GET agents', 'GET stats', 'GET trail', 'GET note/:']);
const DEVICE_WRITES = new Set(['POST remember', 'POST memory/:', 'POST wrong/:', 'POST repeated/:', 'POST undo/:', 'POST restore/:']);
const same = (a, b) => {
  const x = crypto.createHash('sha256').update(String(a ?? '')).digest(), y = crypto.createHash('sha256').update(String(b ?? '')).digest();
  return crypto.timingSafeEqual(x, y);
};

/** Loads the rest of Memtry. Tests pass their own set instead. */
async function modules() {
  const [store, recall, remember, history, text] = await Promise.all(['./store.mjs', './recall.mjs', './remember.mjs', './history.mjs', './text.mjs'].map((f) => import(f)));
  // The brain still opens if the part that talks to agents cannot load.
  const [connect, now, receipts, repeated, mcp, brief, onboard, reading, newcomers] = await Promise.all([['./connect/index.mjs', { agents: () => [] }], ['./now.mjs', { desk: () => [], now: () => null }], ['./receipts.mjs', { receipts: () => [] }], ['./repeated.mjs', { repeated: () => [] }], ['./mcp.mjs', null], ['./brief.mjs', null], ['./onboard.mjs', { progress: () => null }], ['./reading.mjs', { coverage: () => null }], ['./newcomers.mjs', { newcomers: () => [] }]]
    .map(([f, none]) => import(f).catch(() => none)));
  return { store, recall, remember, history, connect, text, now, receipts, repeated, mcp, brief, onboard, reading, newcomers };
}

// ---------- shaping ----------

const plain = (e) => ({ id: e.id, name: e.name, installed: e.installed !== false, connected: !!e.connected, parts: e.parts || {}, seen: e.seen || null, recall: e.recall || null, note: e.note || '' });

/** Repos that share a file, or a person, or name each other, get a thread between them. */
export function threads(repos) {
  const by = new Map(), links = new Map();
  const put = (key, slug, label) => { let e = by.get(key); if (!e) by.set(key, e = { label, slugs: new Set() }); e.slugs.add(slug); };
  const names = new Map();
  for (const r of repos) for (const g of r.context || []) if (/^(people|who|team|contacts?)\b/i.test(g.heading || '')) {
    for (const m of g.items) {
      const n = /^\s*([\p{Lu}\p{Lo}][\p{L}\p{M}'’.-]+(?:\s+[\p{Lu}][\p{L}'’.-]+)?)(?=\s*(?:is\b|does\b|handles\b|runs\b|owns\b|looks\b|[:,(–-]|$))/u.exec(m.text || '');
      if (n && n[1].length > 2) names.set(n[1].toLowerCase(), n[1]);
    }
  }
  for (const r of repos) {
    if (r.kind === 'you') continue;
    for (const f of r.files || []) if (f.path && f.type !== 'chat') put('f:' + f.path, r.slug, f.path.split(/[\\/]/).filter(Boolean).pop() || f.path);
    const said = ' ' + (r.context || []).flatMap((g) => g.items.map((m) => m.text)).join(' \n ').toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ') + ' ';
    for (const [k, n] of names) if (said.includes(' ' + k.replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ') + ' ')) put('p:' + k, r.slug, n);
    for (const o of repos) if (o !== r && o.kind !== 'you' && o.name.length > 3 && said.includes(' ' + o.name.toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ').trim() + ' ')) {
      put('n:' + [r.slug, o.slug].sort().join('|'), r.slug, `${r.name} mentions ${o.name}`); put('n:' + [r.slug, o.slug].sort().join('|'), o.slug);
    }
  }
  for (const { label, slugs } of by.values()) {
    const s = [...slugs];
    if (s.length < 2 || s.length > 8) continue; // shared by nearly everything says nothing
    for (let i = 0; i < s.length; i++) for (let j = i + 1; j < s.length; j++) {
      const [a, b] = [s[i], s[j]].sort(), k = a + '|' + b;
      if (!links.has(k)) links.set(k, { a, b, why: [] });
      if (links.get(k).why.length < 6) links.get(k).why.push(label);
    }
  }
  return [...links.values()];
}

/** Line diff, good for files where one memory is one line. */
export function lineDiff(a, b) {
  const A = a ? a.replace(/\n$/, '').split('\n') : [], B = b ? b.replace(/\n$/, '').split('\n') : [];
  let s = 0, e = 0;
  while (s < A.length && s < B.length && A[s] === B[s]) s++;
  while (e < A.length - s && e < B.length - s && A[A.length - 1 - e] === B[B.length - 1 - e]) e++;
  const x = A.slice(s, A.length - e), y = B.slice(s, B.length - e), out = [];
  for (const t of A.slice(Math.max(0, s - 1), s)) out.push([' ', t]);
  if (x.length * y.length > 4e6) { x.forEach((t) => out.push(['-', t])); y.forEach((t) => out.push(['+', t])); }
  else {
    const w = y.length + 1, L = new Uint32Array((x.length + 1) * w);
    for (let i = x.length - 1; i >= 0; i--) for (let j = y.length - 1; j >= 0; j--) L[i * w + j] = x[i] === y[j] ? L[(i + 1) * w + j + 1] + 1 : Math.max(L[(i + 1) * w + j], L[i * w + j + 1]);
    for (let i = 0, j = 0; i < x.length || j < y.length;) {
      if (i < x.length && j < y.length && x[i] === y[j]) { out.push([' ', x[i++]]); j++; }
      else if (i < x.length && (j >= y.length || L[(i + 1) * w + j] >= L[i * w + j + 1])) out.push(['-', x[i++]]);
      else out.push(['+', y[j++]]);
    }
  }
  for (const t of A.slice(A.length - e, A.length - e + 1)) out.push([' ', t]);
  // Unchanged stretches are cut down to one line each side.
  return out.filter((l, i) => l[0] !== ' ' || out[i - 1]?.[0] !== ' ' || (out[i + 1] && out[i + 1][0] !== ' ') || i === 0).slice(0, 600);
}

// ---------- pictures ----------

const MAX_PICTURE = 15 * 1024 * 1024, MAX_PIXELS = 60e6;
/** What a file really is, by its first bytes, and how big the picture inside is. Null for anything that is not a plain picture. */
export function picture(b) {
  const at = (n, s) => b.toString('latin1', n, n + s.length) === s;
  let type = null, w = 0, h = 0;
  if (b.length > 24 && at(0, '\x89PNG\r\n\x1a\n') && at(12, 'IHDR')) { type = 'image/png'; w = b.readUInt32BE(16); h = b.readUInt32BE(20); }
  else if (b.length > 10 && (at(0, 'GIF87a') || at(0, 'GIF89a'))) { type = 'image/gif'; w = b.readUInt16LE(6); h = b.readUInt16LE(8); }
  else if (b.length > 30 && at(0, 'RIFF') && at(8, 'WEBP')) {
    type = 'image/webp';
    if (at(12, 'VP8X')) { w = b.readUIntLE(24, 3) + 1; h = b.readUIntLE(27, 3) + 1; }
    else if (at(12, 'VP8L')) { const v = b.readUInt32LE(21); w = (v & 0x3fff) + 1; h = ((v >>> 14) & 0x3fff) + 1; }
    else if (at(12, 'VP8 ')) { w = b.readUInt16LE(26) & 0x3fff; h = b.readUInt16LE(28) & 0x3fff; }
  } else if (b.length > 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length && b[i] === 0xff;) {
      const m = b[i + 1];
      if (m === 0xff) { i++; continue; }
      if (m >= 0xc0 && m <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(m)) { type = 'image/jpeg'; h = b.readUInt16BE(i + 5); w = b.readUInt16BE(i + 7); break; }
      i += 2 + b.readUInt16BE(i + 2);
    }
  }
  return type && w > 0 && h > 0 && w * h <= MAX_PIXELS ? { type, w, h } : null;
}
/** Reads one noted picture. Every reason to refuse gives the same answer, so it says nothing about what is on the disk. */
function readPicture(p) {
  const no = () => oops(404, 'There is no picture to show here.');
  // Network paths would make the computer sign in somewhere else just by looking.
  if (typeof p !== 'string' || !path.isAbsolute(p) || /^[\\/]{2}|\0/.test(p) || !/\.(png|jpe?g|gif|webp)$/i.test(p)) throw no();
  let fd;
  try {
    const real = fs.realpathSync(p);
    if (/^[\\/]{2}/.test(real) || !/\.(png|jpe?g|gif|webp)$/i.test(real)) throw no();
    fd = fs.openSync(real, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW || 0) | (fs.constants.O_NONBLOCK || 0));
    const st = fs.fstatSync(fd);
    if (!st.isFile() || !st.size || st.size > MAX_PICTURE) throw no();
    const b = Buffer.alloc(st.size); let n = 0, k;
    while (n < b.length && (k = fs.readSync(fd, b, n, b.length - n, n))) n += k;
    const is = picture(b); if (!is) throw no();
    return { bytes: b, type: is.type };
  } catch { throw no(); } finally { if (fd !== undefined) fs.closeSync(fd); }
}

// ---------- the server ----------

/**
 * @param {{port?:number, mods?:object, idle?:number, control?:string, keep?:{hashes:string[], save:(h:string[])=>void}, lan?:object}} [o]
 * idle: ms without an open page before it closes by itself (Infinity: never). control: the secret the terminal steers a running view with.
 * keep: pages that were let in stay let in when the view starts again. lan: {dir, ...} lets the person open it to other devices.
 * @returns {Promise<{url:string, port:number, ticket:()=>string, close:()=>Promise<void>, closed:Promise<'idle'|'closed'|'stopped'>, lan:object|null, manage:object}>} url holds a ticket that works once
 */
export async function serve({ port = 4517, mods, idle = 30 * 60_000, control = '', keep = null, lan: lanOpts = null } = {}) {
  const M = mods || await modules();
  const tickets = new Map(), TICKET_MS = 10 * 60_000;
  /** A fresh ticket for one opening link. Old ones run out by themselves. */
  const newTicket = () => { const now = Date.now(); for (const [k, t] of tickets) if (now - t > TICKET_MS) tickets.delete(k); const t = crypto.randomBytes(32).toString('base64url'); tickets.set(sha(t), now); return t; };
  const ticket = newTicket(); tickets.set(sha(ticket), Infinity); // the first link lasts as long as this view does
  const owners = new Set((keep?.hashes || []).filter((h) => /^[0-9a-f]{64}$/.test(h)));
  // Somebody who came by npx has no `memtry` to type; ui knows the form that works for them.
  const ui = await import('./ui.mjs').catch(() => ({})), run = ui.command?.() || 'memtry', typed = ui.commands || ((t) => t);
  const streams = new Map();
  const { makeLan } = lanOpts ? await import('./lan.mjs') : {};
  const L = lanOpts ? makeLan({ ...lanOpts, listener: (req, res) => answer(req, res, true), changed: () => send({ type: 'devices' }, 'owner') }) : null;
  /** Runs a write so that the history says which device it came from. The engine writes at once, so nothing else gets in between. */
  const from = (me, fn) => { const o = M.store.origin; if (!o || !me?.device) return fn(); o.device = me.device.name; try { return fn(); } finally { o.device = ''; } };
  let origin = '', hosts = [], watch = null, quiet = 0, end;
  const closed = new Promise((ok) => { end = ok; });

  // -- reading --
  const HEAD = { rule: 'Rules', decision: 'Decisions' };
  /** Every repo with its memories and file notes, from the index the engine keeps fresh. */
  const brain = async () => (await M.store.brainIndex()).map(({ slug, repo, items }) => {
    const context = new Map(), files = [];
    for (const x of items) {
      if (x.y === 'f') files.push({ path: x.p, type: x.k });
      if (x.y !== 'm') continue;
      const h = x.h || HEAD[x.k] || 'Notes';
      if (!context.has(h)) context.set(h, { heading: h, items: [] });
      context.get(h).items.push({ id: x.id, text: x.t, kind: x.k, src: x.s, by: x.b, at: x.a, disputed: x.d, was: x.o });
    }
    return { ...repo, slug, context: [...context.values()], files };
  });
  const agents = async () => {
    try {
      const own = new Set((await uses()).filter((u) => u.event === 'prompt' || u.event === 'opening').map((u) => u.agent));
      // A step that was asked for counts as done once the agent has been given something by its own hook.
      return (await M.connect.agents()).map((a) => ({ ...plain(a), auto: a.recall === 'automatic' || (a.recall === 'trust' && own.has(a.id)) }));
    } catch { return []; }
  };
  const settle = async () => {
    const s = (await M.remember.settleList()) || {};
    return { disputes: s.disputes || [], inbox: s.inbox || [], repeated: (await M.repeated.repeated()) || [] };
  };
  const lastCommit = async () => (await M.history.log({ limit: 1 }))[0]?.id ?? null;
  const versions = async (repo) => (await M.history.versions?.(repo)) || { n: 0, at: null, by: null, device: null, since: null };
  const QUIET = ['scan', 'memtry', 'sync', 'pack'];
  /** The last things that went in (an agent saved or changed a note) and came out (an agent was handed notes), with today's count. */
  const trail = async (repo) => {
    const text = new Map(), names = new Map();
    for (const s of await M.store.brainIndex()) { names.set(s.slug, s.repo?.kind === 'you' ? 'You' : s.repo?.name || s.slug); for (const x of s.items) text.set(x.id, x.y === 'f' ? `${x.p} ${x.t || ''}`.trim() : x.t); }
    const day = new Date().setHours(0, 0, 0, 0), today = { learnt: 0, changed: 0, given: 0 }, busy = new Set(), events = [];
    const out = ((await M.store.traces('recalls')) || []).filter((u) => u.agent !== 'dashboard' && u.ids?.length && (!repo || u.repo === repo));
    for (const u of out) if (Date.parse(u.at) >= day) { today.given++; busy.add(u.agent); }
    for (const u of out.slice(-14)) events.push({ type: 'out', at: u.at, agent: u.agent, device: u.device || null, repo: u.repo || null, name: names.get(u.repo) || '', q: String(u.q || '').slice(0, 140), n: u.ids.length, text: String(u.ids.map((i) => text.get(i)).find(Boolean) || '').slice(0, 240), opening: u.event === 'opening' });
    const log = (await M.history.log({ repo, limit: 200 })).filter((c) => !QUIET.includes(c.by) && c.items?.length);
    for (const c of log) { if (Date.parse(c.at) < day) break; busy.add(c.by); for (const i of c.items) today[i.op === 'add' ? 'learnt' : 'changed']++; }
    for (const c of log.slice(0, 14)) { const i = c.items[0]; events.push({ type: 'in', at: c.at, agent: c.by, device: c.device || null, repo: i.repo || c.repos?.[0] || null, name: names.get(i.repo || c.repos?.[0]) || '', op: c.undoes ? 'undo' : c.restores ? 'restore' : i.op || 'add', n: c.count ?? c.n ?? c.items.length, text: String(i.text || '').slice(0, 240), was: i.was ? String(i.was).slice(0, 240) : null, commit: c.id }); }
    events.sort((a, b) => (a.at < b.at ? 1 : -1));
    return { events: events.slice(0, 14), today: { ...today, agents: [...busy].filter((a) => a && a !== 'you') } };
  };
  /** Onboarding as it goes, or null when it never began or is through. */
  const reading = async () => { try { const p = await M.onboard?.progress(); return p && (p.stage !== 'done' || p.now.length || p.files > p.read) ? p : null; } catch { return null; } };
  // -- other devices: the same few moves for the page and for the terminal
  const need = () => { if (!L) throw oops(409, 'This view cannot be opened to other devices.'); return L; };
  const dropStreams = (id) => { for (const [r, me] of streams) if (me.device && (id === 'all' || me.device.id === id)) { try { r.write(`data: ${JSON.stringify({ type: 'bye' })}\n\n`); } catch { /* it had gone */ } r.end(); } };
  const waiting = (id) => { const k = String(id ?? ''), l = need().pending(); return l.find((p) => p.id === k) || l.find((p) => p.code === k.replace(/\D/g, '')) || l.find((p) => p.name.toLowerCase() === k.toLowerCase()); };
  const manage = {
    async state() {
      if (!L) return { available: false, lan: { on: false }, devices: [], pending: [] };
      const i = L.info(), { shareBlock } = await import('./lan.mjs');
      return { available: true, lan: i, devices: L.devices(), pending: L.pending(), share: i.on && i.listening ? shareBlock(i, { run }) : null };
    },
    async on() { await need().start(); return manage.state(); },
    async off() { await need().stop(); dropStreams('all'); if (mcpSessions) mcpSessions.clear(); return manage.state(); },
    async approve(id, role) { const p = waiting(id); if (!p) throw oops(404, 'No device with that code is waiting. Ask it to try again.'); const d = L.approve(p.id, role === 'view' ? 'view' : role === 'use' ? 'use' : ''); return { ...await manage.state(), approved: d }; },
    async deny(id) { const p = waiting(id); if (p) L.deny(p.id); return manage.state(); },
    async revoke(id) { const l = need().devices(), hit = id === 'all' ? l : l.filter((d) => d.id === id || d.name.toLowerCase() === String(id).toLowerCase()), n = L.revoke(id); for (const d of hit) { dropStreams(d.id); for (const [k, s] of mcpSessions) if (s.device === d.id) mcpSessions.delete(k); } return { ...await manage.state(), removed: n }; },
    async add(name, role) { const r = need().add(name, role), { shareBlock } = await import('./lan.mjs'); return { ...await manage.state(), made: { device: r.device, entries: shareBlock(L.info(), { run, token: r.token }).entries } }; },
  };
  const mcpSessions = new Map();
  const uses = async () => ((await M.store.traces('recalls')) || []).filter((u) => u.agent !== 'dashboard').map((u) => ({ type: 'recall', at: u.at, agent: u.agent, repo: u.repo, n: (u.ids || []).length, tokens: u.tokens || 0, ms: u.ms, event: u.event, opening: u.event === 'opening' }));
  const batons = () => { try { return fs.readdirSync(path.join(M.store.home(), 'state', 'now')).slice(0, 200).map((d) => `state/now/${d}`); } catch { return []; } };
  /** Changes when another program has written; cheap enough to ask every second. */
  const mark = () => { if (!M.store.home) return NaN; return [...batons(), 'state/recalls.jsonl', 'history/log.jsonl', 'queue.jsonl', 'state/onboarding.json', 'state/reading.json'].map((f) => { try { const x = fs.statSync(path.join(M.store.home(), f)); return `${x.size}:${x.mtimeMs}`; } catch { return ''; } }).join('|'); };

  const api = {
    async 'GET map'() {
      const [repos, ag, st, used] = await Promise.all([brain(), agents(), settle(), uses()]);
      const at = {};
      for (const u of used) if (u.repo && u.n && (!at[u.repo] || at[u.repo] < u.at)) at[u.repo] = u.at;
      const you = repos.find((r) => r.kind === 'you');
      return {
        repos: repos.map((r) => {
          const items = (r.context || []).flatMap((g) => g.items);
          return {
            slug: r.slug, name: r.name, kind: r.kind, about: r.about || '', aboutFrom: r.aboutFrom, count: items.length, updated: r.updated, used: at[r.slug] || null,
            borrowed: !!r.borrowed, private: r.private === true, disputed: items.filter((m) => m.disputed).length, files: (r.files || []).length,
            ages: items.map((m) => m.at || r.updated).slice(0, 400),
          };
        }),
        links: threads(repos), agents: ag, you: you?.slug || null, me: { role: this?.role || 'owner', device: this?.device?.name || null },
        totals: { memories: repos.reduce((n, r) => n + (r.context || []).reduce((k, g) => k + g.items.length, 0), 0), disputes: st.disputes.length, inbox: st.inbox.length, repeated: st.repeated.length },
        last: used.findLast((u) => u.n) || null,
      };
    },
    /** How the brain keeps itself up: what was learnt lately, what was put right, and how often each note was of use. */
    async 'GET growth'() {
      const given = {}, week = Date.now() - 7 * 864e5, now = { learnt: 0, corrected: 0, given: 0 };
      for (const u of (await M.store.traces('recalls')) || []) {
        if (u.agent === 'dashboard' || !u.ids?.length) continue;
        if (Date.parse(u.at) > week) now.given++;
        for (const id of u.ids) { const g = given[id] ??= { n: 0, by: [] }; g.n++; if (u.agent && !g.by.includes(u.agent)) g.by.push(u.agent); }
      }
      const learnt = [], names = Object.fromEntries((await M.store.repos()).map((r) => [r.slug, r.name]));
      for (const c of [...await M.store.commits()].reverse()) {
        if (['scan', 'memtry', 'sync', 'pack'].includes(c.by) || c.undoes) continue;
        const recent = Date.parse(c.at) > week;
        if (!recent && learnt.length >= 60) break;
        const gone = (c.items || []).filter((i) => i.op === 'remove');
        for (const i of c.items || []) {
          if (i.op === 'remove') { if (recent && gone.length === c.items.length) now.corrected++; continue; }
          const was = i.was || (gone.length === 1 && i.op === 'add' ? gone[0].text : '');
          if (was && was === i.text) continue; // said again, nothing new
          if (recent) now[was ? 'corrected' : 'learnt']++;
          if (learnt.length < 60) learnt.push({ id: i.id, at: c.at, by: c.by, repo: i.repo, name: names[i.repo] || i.repo, text: i.text, was: was || null, commit: c.id });
        }
      }
      return { given, learnt, week: now };
    },
    async 'GET repo/:'(q, slug) {
      const r = await M.store.repo(slug);
      if (!r) throw oops(404, 'There is no repo with that name.');
      let changelog = '';
      try { changelog = await M.store.readDoc(slug, 'changelog.md') || ''; } catch { /* none yet */ }
      // The playbook goes where the notes of the repo go. Only the owner's own page makes the program look at the project again.
      let playbook = null; try { playbook = await M.brief?.page(slug, { fresh: !this?.device }) ?? null; } catch { /* the notes are still there */ }
      let papers = null; try { const c = await M.reading?.coverage(slug); if (c) papers = { files: c.files, read: c.read, skipped: c.skipped, waiting: c.waiting + c.later, changed: c.changed, words: c.wordsRead, at: c.at, ...(this?.device ? {} : { list: c.list.slice(0, 400), left: c.left }) }; } catch { /* never read */ }
      return { ...r, playbook, papers, changelog: String(changelog).slice(0, 200_000), versions: await versions(slug) };
    },
    /** What goes into the brain and what comes out of it, newest first, with the words. */
    async 'GET trail'(q) { return { ...await trail(q.get('repo') || undefined), versions: await versions(), reading: q.get('repo') ? null : await reading() }; },
    /** Agents that came onto this computer after Memtry, until the person was told here. */
    async 'GET newcomers'() { return { agents: (await M.newcomers?.newcomers('view') ?? []).map(({ id, name }) => ({ id, name })) }; },
    async 'POST newcomers'(b) { M.newcomers?.told([].concat(b.ids ?? []).map(String).filter((x) => /^[a-z-]{2,20}$/.test(x)).slice(0, 20), 'view'); return { ok: true }; },
    /** Every wording one note has had. */
    async 'GET note/:'(q, id) { return { id, versions: (await M.history.noteVersions?.(id)) || [] }; },
    async 'GET doc/:/:'(q, slug, name) {
      const r = await M.store.repo(slug);
      if (!r || !(r.docs || []).includes(name)) throw oops(404, 'There is no note with that name.');
      return { name, text: String(await M.store.readDoc(slug, name) ?? '').slice(0, 400_000) };
    },
    async 'GET search'(q) {
      const prompt = (q.get('q') || '').slice(0, 2000);
      const budget = (await M.store.open?.())?.settings?.budget || 600;
      if (!prompt.trim()) return { text: '', items: [], tokens: 0, budget, repo: null };
      // 'prompt' is what a hook adds by itself; 'recall' is an agent looking something up. Quiet: looking here is not counted as a use.
      const r = await M.recall.recall({ prompt, cwd: q.get('cwd') || undefined, agent: 'dashboard', quiet: true, event: q.get('ask') ? 'recall' : 'prompt' });
      const cache = new Map(), items = [];
      for (const it of r?.items || []) {
        if (!cache.has(it.repo)) cache.set(it.repo, await M.store.repo(it.repo));
        const rep = cache.get(it.repo), m = rep?.context?.flatMap((g) => g.items.map((x) => ({ ...x, heading: x.heading || g.heading }))).find((x) => x.id === it.id);
        const f = m ? null : rep?.files?.find((x) => x.id === it.id), l = m || f ? null : (await M.store.brainIndex()).find((s) => s.slug === it.repo)?.items.find((x) => x.y === 'p' && x.id === it.id);
        items.push({ ...it, name: rep?.name || it.repo, memory: m || (f ? { id: f.id, text: `${f.path}  ${f.what || ''}`, file: true } : l ? { id: l.id, text: l.t, file: true } : null) });
      }
      return { text: r?.text || '', tokens: r?.tokens || 0, budget, repo: r?.repo || null, items };
    },
    async 'GET log'(q) {
      const repo = q.get('repo') || undefined;
      return { versions: await versions(repo), commits: (await M.history.log({ repo, before: q.get('before') || undefined, limit: 60 })).map(({ id, at, by, why, repos, items, count, n, device, undoes, restores }) => ({ id, at, by, why, repos, device: device || null, undoes: undoes || null, restores: restores || null, items: (items || []).slice(0, 8), count: count ?? n })) };
    },
    async 'GET diff/:'(q, id) {
      const d = await M.history.diff(id);
      if (!d) throw oops(404, 'That change is not in the history.');
      const files = (Array.isArray(d) ? d : d.files || []).map((f) => ({ repo: f.repo, name: f.name || f.file || f.path || '', lines: lineDiff(f.before || '', f.after || '') }));
      return { id, files };
    },
    async 'GET desk'() { return { desk: (await M.now.desk(5)) || [] }; },
    async 'GET now/:'(q, slug) { return { now: (await M.now.now(slug)) || null }; },
    async 'GET receipts'(q) { return { sessions: (await M.receipts.receipts({ repo: q.get('repo') || undefined, limit: 40 })) || [] }; },
    /** The picture behind a noted file. The address holds a note's id and never a path. */
    async 'GET thumb/:/:'(q, slug, id) {
      const r = await M.store.repo(slug), f = r && !r.borrowed && (r.files || []).find((x) => x.id === id);
      return readPicture(f && (M.store.expand ? M.store.expand(f.path) : f.path));
    },
    async 'GET settle'() { return settle(); },
    async 'GET agents'() { return { agents: await agents() }; },
    async 'GET plan/:'(q, id) { await known(id); const p = await plainly(() => M.connect.plan(id)); return { plan: typed(typeof p === 'string' ? p : p.text) }; },
    async 'GET stats'() {
      const [repos, used] = await Promise.all([brain(), uses()]);
      const est = M.text?.estimate || ((s) => Math.ceil(s.length / 4));
      const mem = repos.flatMap((r) => (r.context || []).flatMap((g) => g.items));
      const count = (list, f) => { const o = {}; for (const x of list) { const k = f(x) || 'unknown'; o[k] = (o[k] || 0) + 1; } return o; };
      const reads = used.filter((u) => u.n);
      return {
        memories: mem.length, repos: repos.filter((r) => r.kind !== 'you').length, size: mem.reduce((n, m) => n + est(m.text), 0),
        bySrc: count(mem, (m) => m.src), byAgent: count(mem, (m) => m.by), oldest: mem.reduce((a, m) => (m.at && (!a || m.at < a) ? m.at : a), null),
        recalls: reads.length, quiet: used.length - reads.length, openings: reads.filter((u) => u.opening).length, given: reads.reduce((n, u) => n + (u.tokens || 0), 0), since: reads[0]?.at || null,
        readers: count(reads, (u) => u.agent), days: count(reads, (u) => `${u.agent || 'unknown'} ${local(u.at)}`),
        ms: reads.map((u) => u.ms).filter(Number.isFinite).sort((a, b) => a - b).at(Math.floor(reads.filter((u) => Number.isFinite(u.ms)).length / 2)) ?? null,
      };
    },
    async 'POST remember'(b) {
      const text = words(b.text);
      const r = await from(this, () => M.remember.remember({ text, repo: b.repo || undefined, heading: b.heading || undefined, kind: b.kind || undefined, src: 'said', by: 'you' }));
      return { ...r, commit: ['saved', 'changed', 'clash', 'secret'].includes(r?.status) ? await lastCommit() : null };
    },
    async 'POST memory/:'(b, id) {
      if (!['edit', 'forget', 'settle', 'confirm', 'done'].includes(b.action)) throw oops(400, 'That is not something Memtry can do to a memory.');
      const before = await lastCommit();
      const text = b.text == null ? undefined : words(b.text);
      const r = await from(this, () => M.remember.change({ id, ids: b.action === 'settle' && typeof b.over === 'string' ? [id, b.over] : undefined, action: b.action, text, by: 'you' }));
      const now = await lastCommit();
      return { ok: true, status: r?.status, commit: now !== before ? now : null };
    },
    /** "That's wrong" on a receipt: taken out, or put right with the person's own words. */
    async 'POST wrong/:'(b, id) { const text = b.text == null ? undefined : words(b.text), r = await from(this, () => M.receipts.markWrong(id, { text, by: 'you' })); return { ok: true, status: r?.status, commit: r?.commit || null }; },
    async 'POST repeated/:'(b, id) { const text = b.text == null ? undefined : words(b.text), r = await from(this, () => M.repeated.answerRepeated(id, { yes: b.yes === true, text, by: 'you' })); return { ok: true, status: r?.status, commit: r?.commit || null }; },
    async 'POST undo/:'(b, id) { const r = await from(this, () => M.history.undo(id, { by: 'you' })); return { ok: true, skipped: r?.skipped || [], commit: await lastCommit() }; },
    /** The way back from the history view: one note as it read after a change, or a whole repo as it was then. The same code the terminal uses. */
    async 'POST restore/:'(b, id) {
      if (b.sure !== true) throw oops(400, 'Say that you are sure first.');
      if (b.note != null && typeof b.note !== 'string') throw oops(400, 'That is not a note.');
      const r = await from(this, () => (b.note ? M.history.restoreNote(b.note, id, { by: 'you' }) : M.history.restore(id, { repo: typeof b.repo === 'string' ? b.repo : undefined, by: 'you' })));
      return { ok: true, commit: r?.commit || await lastCommit() };
    },
    // -- other devices: only this computer's own page may ask
    async 'GET devices'() { return manage.state(); },
    async 'POST lan'(b) { return b.on === true ? manage.on() : manage.off(); },
    async 'POST device/:'(b, id) {
      if (b.action === 'approve') return manage.approve(id, b.role);
      if (b.action === 'deny') return manage.deny(id);
      if (b.action === 'revoke') return manage.revoke(id);
      throw oops(400, 'Choose approve, deny or revoke.');
    },
    async 'POST devices'(b) { return b.action === 'revoke-all' ? manage.revoke('all') : manage.add(words(b.name, 40), b.role === 'view' ? 'view' : 'use'); },
    async 'POST repo/:'(b, slug) {
      if (!await M.store.repo(slug)) throw oops(404, 'There is no repo with that name.');
      const patch = {};
      if (b.name != null) patch.name = words(b.name, 80);
      if (b.about != null) patch.about = String(b.about).trim().slice(0, 400);
      if (Array.isArray(b.aliases)) patch.aliases = b.aliases.map((s) => String(s).trim().slice(0, 60)).filter(Boolean).slice(0, 20);
      if (typeof b.private === 'boolean') patch.private = b.private;
      return { repo: await M.store.updateRepo(slug, patch) };
    },
    async 'POST agent/:'(b, id) {
      await known(id);
      if (!['connect', 'disconnect'].includes(b.action)) throw oops(400, 'Choose connect or disconnect.');
      await plainly(() => M.connect[b.action](id));
      return { agents: await agents() };
    },
  };
  /** What the connector says is already in plain words. */
  const plainly = async (fn) => { try { return await fn(); } catch (e) { throw oops(409, e.message); } };
  const known = async (id) => { if (!(await agents()).some((a) => a.id === id)) throw oops(404, 'Memtry does not know that agent.'); };
  const words = (s, max = 8000) => {
    if (typeof s !== 'string' || !s.trim()) throw oops(400, 'Write something first.');
    if (s.length > max) throw oops(413, 'That is too long for one memory. Split it into smaller ones.');
    return s.trim();
  };

  // -- live events: what other programs did, noticed by looking at the brain's own log once a second --
  const send = (e, only) => { const s = `data: ${JSON.stringify(e)}\n\n`; for (const [r, me] of streams) if (!only || me.role === only) r.write(s); };
  async function startWatch() {
    let seen = (await uses()).length, top = await lastCommit().catch(() => null), busy = false, beat = 0, was = mark(), far = 0;
    if (!streams.size) return;
    watch = setInterval(async () => {
      if (busy) return; busy = true;
      try {
        if (++beat % 20 === 0) for (const r of streams.keys()) r.write(': still here\n\n');
        const is = mark(); if (is === was) return; was = is; send({ type: 'desk' });
        const p = await reading(), step = p ? p.read : 0; if (p?.now[0] && step > far) send({ type: 'reading', agent: p.now[0].by, repo: p.now[0].slug, n: step - far }); far = step;
        const u = await uses();
        if (u.length < seen) seen = 0;
        for (const e of u.slice(Math.max(seen, u.length - 12))) if (e.n) send(e);
        seen = u.length;
        const log = await M.history.log({ limit: 12 }), stop = log.findIndex((c) => c.id === top);
        for (const c of (stop < 0 ? log.slice(0, 1) : log.slice(0, stop)).reverse()) {
          const slugs = [].concat(c.repos || c.repo || []);
          for (const slug of slugs.slice(0, 6)) send({ type: 'write', agent: c.by, repo: slug, n: Math.max(1, Math.round((c.count || 1) / slugs.length)), at: c.at });
        }
        if (log[0] && log[0].id !== top) { top = log[0].id; send({ type: 'changed' }); }
      } catch { /* a file was mid-write; the next look will do */ } finally { busy = false; }
    }, 1000);
    watch.unref?.();
  }
  function events(req, res, me) {
    if (streams.size >= 16) throw oops(429, 'Memtry is open in too many tabs. Close one and reload.');
    res.writeHead(200, { ...HEADERS, 'Content-Type': 'text/event-stream', Connection: 'keep-alive' });
    res.write(': hello\n\n');
    streams.set(res, me);
    if (!watch) startWatch();
    res.on('close', () => { streams.delete(res); if (!streams.size) { clearInterval(watch); watch = null; } });
  }

  // -- the door --
  const reply = (res, status, body, type = 'application/json; charset=utf-8', extra = {}) => { res.writeHead(status, { ...HEADERS, 'Content-Type': type, ...extra }); res.end(body); };

  async function body(req, list = false) {
    if (!/^application\/json\b/i.test(req.headers['content-type'] || '')) throw oops(415, 'Send JSON.');
    let n = 0; const parts = [];
    for await (const c of req) { n += c.length; if (n > MAX_BODY) throw oops(413, 'That is too long.'); parts.push(c); }
    let v; try { v = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { throw oops(400, 'That was not readable JSON.'); }
    if (!v || typeof v !== 'object' || (Array.isArray(v) && !list)) throw oops(400, 'Send one JSON object.');
    return v;
  }
  /** Who is asking. This computer's own pages hold a key from an opening link; another device holds the token it was given when the person approved it. Neither works at the other's door. */
  const who = (req, net) => {
    const t = req.headers['x-memtry'];
    if (!net) return typeof t === 'string' && t && owners.has(sha(t)) ? { role: 'owner' } : null;
    const d = L.auth(t, net.ip);
    return d ? { role: d.role === 'use' ? 'use' : 'view', device: d } : null;
  };

  async function handle(req, res, lan) {
    const net = lan ? L.door(req) : null, scheme = lan ? 'https' : 'http';
    // A page elsewhere can point its own name at this computer. The Host header gives it away.
    if (!(lan ? net.hosts : hosts).includes(req.headers.host)) throw oops(421, lan ? 'Open Memtry with the address its owner gave you.' : `Open Memtry with: ${run} open`);
    const url = new URL(req.url, lan ? net.origin : origin), p = url.pathname;
    if (!lan && p === '/control') return steer(req, res);
    if (lan && p === '/mcp') return mcp(req, res, net);
    const from = req.headers.origin, site = req.headers['sec-fetch-site'], write = req.method === 'POST';
    if (req.method !== 'GET' && !write) throw oops(405, 'Not allowed.');
    if (from ? from !== `${scheme}://${req.headers.host}` : write) throw oops(403, 'That request came from another page.');
    if (site && !['same-origin', 'none'].includes(site) && p !== '/') throw oops(403, 'That request came from another page.');
    if (p.startsWith('/api/')) {
      // The page sends the key itself. A cookie would also go to every other server on this computer.
      if (p === '/api/enter' && write && !lan) {
        const b = await body(req), h = typeof b.ticket === 'string' && b.ticket ? sha(b.ticket) : '';
        if (!h || !tickets.has(h) || Date.now() - tickets.get(h) > TICKET_MS) throw oops(401, 'This link was used already.');
        tickets.delete(h);
        const key = crypto.randomBytes(32).toString('base64url');
        owners.add(sha(key)); while (owners.size > 30) owners.delete(owners.values().next().value);
        try { keep?.save([...owners]); } catch { /* it still works until the view starts again */ }
        return reply(res, 200, JSON.stringify({ key }));
      }
      // A device that is not let in yet may do one thing: ask.
      if (lan && write && p === '/api/pair') return reply(res, 200, JSON.stringify(L.pair(await body(req), net.ip)));
      if (lan && write && p === '/api/pair/wait') return reply(res, 200, JSON.stringify(L.wait(await body(req))));
      const me = who(req, net);
      if (!me) throw oops(401, lan ? 'This device has not been let in yet.' : 'This page has expired. Open your brain again from the terminal.');
      quiet = 0;
      const parts = p.slice(5).split('/').map((s) => { try { return decodeURIComponent(s); } catch { throw oops(400, 'That address is not readable.'); } });
      if (parts.some((s) => !s || s.length > 200 || /[\0/\\]|^\.+$/.test(s))) throw oops(400, 'That address is not readable.');
      const route = `${req.method} ${parts[0]}${'/:'.repeat(parts.length - 1)}`;
      if (me.role !== 'owner' && route !== 'GET events' && !DEVICE_READS.has(route) && !(me.role === 'use' && DEVICE_WRITES.has(route))) {
        throw oops(403, DEVICE_WRITES.has(route) ? 'This device may look, but not change anything. The owner can allow more.' : Object.hasOwn(api, route) ? 'Only the computer the brain lives on can do that.' : 'There is nothing at that address.');
      }
      if (route === 'GET events') return events(req, res, me);
      const fn = Object.hasOwn(api, route) && api[route];
      if (!fn) throw oops(404, 'There is nothing at that address.');
      const out = await fn.call(me, write ? await body(req) : url.searchParams, ...parts.slice(1)) ?? {};
      return Buffer.isBuffer(out.bytes) ? reply(res, 200, out.bytes, out.type, { 'Content-Security-Policy': "default-src 'none'; sandbox" }) : reply(res, 200, JSON.stringify(out));
    }
    if (lan && p === '/cert.pem' && !write) return reply(res, 200, L.cert, 'application/x-pem-file');
    if (write) throw oops(405, 'Not allowed.');
    return file(res, p === '/' ? 'index.html' : p.slice(1), lan);
  }
  function file(res, name, lan) {
    // Only names that are really in the web folder; no path is ever built from the request.
    if (!fs.readdirSync(WEB).includes(name)) throw oops(404, 'There is nothing at that address.');
    const is = fs.readFileSync(path.join(WEB, name));
    reply(res, 200, name === 'index.html' ? is.toString().replaceAll('{run}', run).replaceAll('{lan}', lan ? 'yes' : '') : is, TYPES[path.extname(name)] || 'application/octet-stream');
  }
  /** The terminal steering a view that is already running. The secret is in a file only this person can read. */
  async function steer(req, res) {
    if (!control || req.headers.origin || req.method !== 'POST' || !same(req.headers['x-memtry-control'], control)) throw oops(403, 'Not allowed.');
    const b = await body(req); let out;
    if (b.do === 'ticket') out = { url: `${origin}/#t=${newTicket()}` };
    else if (b.do === 'stop') { out = { ok: true }; setTimeout(() => close('stopped'), 30); }
    else if (b.do === 'state') out = await manage.state();
    else if (b.do === 'lan') out = await (b.on === true ? manage.on() : manage.off());
    else if (b.do === 'approve') out = await manage.approve(b.id, b.role);
    else if (b.do === 'deny') out = await manage.deny(b.id);
    else if (b.do === 'revoke') out = await manage.revoke(b.id);
    else if (b.do === 'add') out = await manage.add(words(b.name, 40), b.role === 'view' ? 'view' : 'use');
    else throw oops(400, 'That is not something a running view can do.');
    if (b.do !== 'ticket' && b.do !== 'stop' && b.do !== 'state') send({ type: 'devices' }, 'owner');
    reply(res, 200, JSON.stringify(out));
  }
  /** Agents on an approved device, speaking MCP over HTTP: one JSON-RPC message or a list of them in, the answers out. */
  async function mcp(req, res, net) {
    if (req.headers.origin) throw oops(403, 'That request came from a web page.');
    if (req.method !== 'POST') { res.writeHead(405, { ...HEADERS, Allow: 'POST' }); return res.end(); }
    const d = L.auth(/^Bearer (\S+)$/i.exec(req.headers.authorization || '')?.[1], net.ip);
    if (!d) throw oops(401, 'This device has not been let in.');
    if (d.role !== 'use') throw oops(403, 'This device may look, but agents on it may not use the brain. The owner can allow more.');
    if (!M.mcp?.connection) throw oops(501, 'Agents cannot be served from here.');
    const msg = await body(req, true), list = Array.isArray(msg) ? msg.slice(0, 50) : [msg], out = [];
    const sid = String(req.headers['mcp-session-id'] || ''), starts = list.some((m) => m?.method === 'initialize');
    let s = !starts && mcpSessions.get(sid);
    if (s && s.device !== d.id) s = null;
    let made = '';
    if (!s) {
      s = { device: d.id, at: Date.now(), queue: Promise.resolve(), sink: null };
      s.receive = M.mcp.connection({ send: (m) => { if (!m.method) s.sink?.push(m); }, cwd: '', ...(typeof req.headers['x-memtry-agent'] === 'string' && !starts ? { agent: req.headers['x-memtry-agent'].replace(/[^\w .-]/g, '').slice(0, 30) || 'agent' } : {}) });
      if (starts) { made = crypto.randomBytes(18).toString('base64url'); for (const [k, x] of mcpSessions) if (mcpSessions.size >= 100 || Date.now() - x.at > 12 * 36e5) mcpSessions.delete(k); mcpSessions.set(made, s); }
    }
    s.at = Date.now();
    const run1 = async () => {
      s.sink = out;
      for (const m of list) {
        const name = m?.params?.name;
        // What lives on the workstation's disk stays there: no reading of old chats from another device.
        if (m?.method === 'tools/call' && name === 'onboard') { if (m.id != null) out.push({ jsonrpc: '2.0', id: m.id, result: { content: [{ type: 'text', text: 'Filling the brain from old chats is done on the computer the brain lives on.' }], isError: true } }); continue; }
        if (m?.method === 'prompts/get' && name === 'memtry-onboarding') { if (m.id != null) out.push({ jsonrpc: '2.0', id: m.id, error: { code: -32602, message: 'That is done on the computer the brain lives on.' } }); continue; }
        if (m?.method === 'tools/call' && name === 'recall' && m.params.arguments && typeof m.params.arguments === 'object') delete m.params.arguments.deep;
        const o = M.store.origin; if (o) o.device = d.name;
        let pr; try { pr = s.receive(m); } finally { if (o) o.device = ''; }
        await pr;
      }
      s.sink = null;
      for (const r of out) { if (Array.isArray(r.result?.tools)) r.result.tools = r.result.tools.filter((t) => t.name !== 'onboard').map((t) => (t.name === 'recall' ? { ...t, inputSchema: { ...t.inputSchema, properties: Object.fromEntries(Object.entries(t.inputSchema.properties).filter(([k]) => k !== 'deep')) } } : t)); if (Array.isArray(r.result?.prompts)) r.result.prompts = r.result.prompts.filter((x) => x.name !== 'memtry-onboarding'); }
    };
    await (s.queue = s.queue.then(run1, run1));
    const extra = made ? { 'Mcp-Session-Id': made } : {};
    if (!out.length) { res.writeHead(202, { ...HEADERS, ...extra }); return res.end(); }
    reply(res, 200, JSON.stringify(Array.isArray(msg) ? out : out[0]), undefined, extra);
  }

  const answer = (req, res, lan) => handle(req, res, lan).catch((e) => {
    if (res.headersSent) return res.end();
    const known = e.status || (e.expected ? 400 : 0);
    reply(res, known || 500, JSON.stringify({ error: known ? typed(e.message) : `Something went wrong: ${String(e?.message || e).slice(0, 300)}` }), undefined, req.method === 'POST' ? { Connection: 'close' } : {});
  });
  const server = http.createServer((req, res) => answer(req, res, false));
  server.requestTimeout = 15_000;
  const listen = (n) => new Promise((ok, no) => { server.once('error', no); server.listen(n, '127.0.0.1', () => { server.off('error', no); ok(); }); });
  try { await listen(port); } catch (e) { if (e.code !== 'EADDRINUSE' && e.code !== 'EACCES') throw e; await listen(0); }
  const n = server.address().port;
  origin = `http://127.0.0.1:${n}`; hosts = [`127.0.0.1:${n}`, `localhost:${n}`];
  const url = `${origin}/#t=${ticket}`; // what follows # never leaves the browser
  if (L?.on) try { await L.start(); } catch { /* the view itself still opens */ }
  let closing = null;
  const close = (why = 'closed') => (closing ||= new Promise((ok) => {
    clearInterval(sit); clearInterval(watch); watch = null; send({ type: 'bye' }); for (const r of streams.keys()) r.end();
    Promise.resolve(L?.close()).catch(() => {}).then(() => { server.close(() => { end(why); ok(); }); setTimeout(() => server.closeAllConnections?.(), 60); });
  }));
  // An open page holds a stream, so only a view nobody has open gets this far. Time asleep does not count. A view that is always on never closes this way.
  const step = Math.min(30_000, idle / 4), sit = Number.isFinite(idle) ? setInterval(() => { quiet = streams.size ? 0 : quiet + step; if (quiet >= idle) close('idle'); }, step) : null; sit?.unref();
  return { url, port: n, ticket: () => `${origin}/#t=${newTicket()}`, close: () => close(), closed, lan: L, manage };
}
