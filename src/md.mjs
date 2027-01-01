// The Markdown on disk. Every line that isn't changed comes back byte for byte, whatever its line endings.
import { createHash } from 'node:crypto';
import { uncommented, visible } from './text.mjs';

export const HEADING_FOR = { fact: 'Facts', rule: 'Rules', preference: 'Preferences', decision: 'Decisions', task: 'To do', dropped: 'Dropped', story: 'Story' };
export const KINDS = Object.keys(HEADING_FOR);
const KIND_OF = Object.fromEntries(Object.entries(HEADING_FOR).map(([k, h]) => [h.toLowerCase(), k]));
export const SRCS = ['said', 'seen', 'guess'];

const NOTE = /(?<![ \t])[ \t]*<!--\s*([mf]):([a-zA-Z0-9]+)((?:\s+[a-z]+:[^\s>]*)*)\s*-->/;
const enc = (v) => encodeURIComponent(String(v)).replace(/%(2F|3A|40|2C|2B)/g, (x) => decodeURIComponent(x)).replace(/--/g, '%2D%2D');
const dec = (v) => { try { return decodeURIComponent(v); } catch { return v; } };

/** Words in which nothing opens or closes one of our comments. A blank goes in; taking marks out could join what is left into a new one. */
export const unmarked = (s) => s.replace(/<!--/g, '<! --').replace(/-->/g, '-- >');

/** One clean line: no breaks, nothing unseen, nothing that could close or open our comment. `max` is for what comes in new; what a file holds already is taken as it is (Infinity). */
export function clean(s, max = 4000) {
  s = unmarked(visible(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim())
    .replace(/^(?:[-*+]\s+)+/, '');
  if (s.length > max) throw Object.assign(new Error(`That is ${s.length} characters. One memory holds up to ${max}. Split it into smaller ones.`), { status: 413, expected: true });
  return s;
}

const hash36 = (s, n) => BigInt('0x' + createHash('sha256').update(s).digest('hex').slice(0, 16)).toString(36).padStart(n, '0').slice(-n);

function pairs(s) {
  const o = {};
  for (const m of s.matchAll(/([a-z]+):(\S*)/g)) o[m[1]] = dec(m[2]);
  return o;
}

/** Split into pieces: raw text, headings and bullets. */
export function parse(text, slug, what = 'm') {
  const lines = (text ?? '').split(/(?<=\n)/);
  const eol = /\r\n/.test(text ?? '') ? '\r\n' : '\n';
  const nodes = [], seen = new Set(), counts = new Map();
  let heading = '', fence = null, front = false;
  const raw = (s) => { const l = nodes[nodes.length - 1]; l?.t === 'raw' ? (l.s += s) : nodes.push({ t: 'raw', s, heading }); };
  for (let i = 0; i < lines.length; i++) {
    const line = lines[i], bare = line.replace(/\r?\n$/, '');
    if (i === 0 && bare === '---' && lines.slice(1, 60).some((l) => l.trim() === '---')) { front = true; raw(line); continue; }
    if (front) { raw(line); if (bare === '---') front = false; continue; }
    const f = /^\s{0,3}(```+|~~~+)/.exec(bare);
    if (fence) { raw(line); if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; continue; }
    if (f) { fence = f[1]; raw(line); continue; }
    const h = /^(#{2,6})\s+(.*?)\s*#*$/.exec(bare);
    if (h) { heading = h[2]; nodes.push({ t: 'h', s: line, title: heading, depth: h[1].length }); continue; }
    const b = /^[-*+][ \t]+(\S.*)$/.exec(bare);
    if (!b || /^[-*_ ]{3,}$/.test(bare)) { raw(line); continue; }
    let s = line;
    while (i + 1 < lines.length && /^(?: {2,}|\t)\S/.test(lines[i + 1])) s += lines[++i];
    const node = { t: 'i', s, heading };
    const m = NOTE.exec(s);
    const body = s.replace(NOTE, '').replace(/^[-*+]\s+/, '').replace(/\s*\r?\n\s*(?:[-*+]\s+)?/g, ' ').trim();
    if (!body) { raw(s); continue; }
    const meta = m && m[1] === what ? pairs(m[3]) : {};
    let id = m && m[1] === what ? m[2] : null;
    node.marked = !!id;
    if (id && seen.has(id)) { id = null; node.marked = false; } // a bullet copied by hand
    if (!id) {
      const n = counts.get(body) ?? 0;
      counts.set(body, n + 1);
      id = 'h' + hash36(`${slug}\n${body}\n${n}`, 6);
      while (seen.has(id)) id = 'h' + hash36(id, 6);
    }
    seen.add(id);
    node.item = what === 'm' ? memoryOf(id, body, slug, heading, meta) : fileOf(id, body, meta);
    if (what === 'm' && s.trimEnd().includes('\n')) node.item.lines = s.replace(new RegExp(NOTE.source, 'g'), '').split(/\r?\n/).map((l) => l.trimEnd()).filter(Boolean).join('\n'); // a bullet with bullets under it keeps its shape
    nodes.push(node);
  }
  return { nodes, eol, slug, what };
}

function memoryOf(id, text, repo, heading, o) {
  const m = { id, text, repo, heading, kind: KINDS.includes(o.kind) ? o.kind : KIND_OF[heading.toLowerCase()] ?? 'fact', src: SRCS.includes(o.src) ? o.src : 'said', by: o.by || 'you', at: o.t || '', tags: o.tags ? o.tags.split(',').filter(Boolean) : [] };
  if (o.no) m.disputed = o.no;
  if (o.was) m.supersedes = o.was;
  if (o.old) { const [at, ...t] = o.old.split('~'); m.was = { text: t.join('~'), at }; }
  if (o.n) m.n = +o.n || 1;
  if (o.link) m.link = o.link;
  return m;
}
const FILE_TYPES = ['file', 'media', 'chat', 'link'];
function fileOf(id, body, o) {
  let path = '', rest = body, m;
  if ((m = /^`([^`]+)`\s*(?:[-:·]\s+)?(.*)$/.exec(body))) [, path, rest] = m;
  else if ((m = /^\[([^\]]*)\]\(([^)]+)\)\s*(?:[-:·]\s+)?(.*)$/.exec(body))) { path = m[2]; rest = [m[1], m[3]].filter(Boolean).join('. '); }
  else if ((m = /(?:https?:\/\/|~?\/|\.{1,2}\/)\S+/.exec(body))) { path = m[0].replace(/[.,;)]+$/, ''); rest = body.replace(path, '').replace(/^\s*[-:·]\s*/, '').trim(); }
  const w = /^(.*?)\s*Use when: (.*)$/s.exec(rest);
  const type = FILE_TYPES.includes(o.type) ? o.type : /^https?:/.test(path) ? 'link' : /\.(png|jpe?g|gif|svg|webp|mp4|mov|mp3|wav|psd|fig|ai|blend)$/i.test(path) ? 'media' : 'file';
  return { id, path, what: w ? w[1] : rest, when: w ? w[2] : '', type, at: o.t || '' };
}

/** Several lines as one, the way a bullet's text is read. */
const flat = (s) => clean(s.replace(/^[-*+]\s+/, '').replace(/\s*\r?\n\s*(?:[-*+]\s+)?/g, ' '), Infinity);
export function memoryLine(m, eol = '\n') {
  const o = [`m:${m.id}`, `t:${m.at || today()}`, `by:${enc(m.by || 'you')}`, `src:${m.src || 'said'}`, `kind:${m.kind || 'fact'}`];
  if (m.tags?.length) o.push(`tags:${enc(m.tags.join(','))}`);
  if (m.n > 1) o.push(`n:${m.n}`);
  if (m.disputed) o.push(`no:${enc(m.disputed)}`);
  if (m.supersedes) o.push(`was:${enc(m.supersedes)}`);
  if (m.was?.text) o.push(`old:${enc(`${m.was.at || ''}~${[...m.was.text].slice(0, 200).join('')}`)}`);
  if (m.link) o.push(`link:${enc(m.link)}`);
  if (m.lines && flat(m.lines) === flat(`- ${m.text}`)) { const [first, ...rest] = m.lines.split('\n'); return [`${first} <!-- ${o.join(' ')} -->`, ...rest].join(eol); }
  return `- ${m.text} <!-- ${o.join(' ')} -->`;
}
export function fileLine(f) {
  const body = [`\`${String(f.path).replace(/`/g, "'")}\``, clean(f.what, Infinity), f.when ? `Use when: ${clean(f.when, Infinity)}` : ''].filter(Boolean).join(' ');
  return `- ${body} <!-- f:${f.id} t:${f.at || today()} type:${f.type || 'file'} -->`;
}
export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

export const items = (doc) => doc.nodes.filter((n) => n.t === 'i').map((n) => n.item);
const line = (doc, item) => (doc.what === 'm' ? memoryLine(item, doc.eol) : fileLine(item));

/** Give every hand-written bullet its id, on its own first line, leaving the words alone. */
export function markAll(doc) {
  for (const n of doc.nodes) {
    if (n.t !== 'i' || n.marked) continue;
    n.item.at ||= today();
    const one = line(doc, { ...n.item, lines: undefined }), mark = one.slice(one.lastIndexOf('<!--'));
    n.s = n.s.replace(new RegExp(NOTE.source, 'g'), '').replace(/[ \t]*(\r?\n|$)/, (_, e) => ` ${mark}${e}`);
    n.marked = true;
  }
}

export function setItem(doc, id, item) {
  const n = doc.nodes.find((x) => x.t === 'i' && x.item.id === id);
  if (!n) return false;
  const end = /\r?\n$/.exec(n.s)?.[0] ?? '';
  n.item = item; n.s = line(doc, item) + end; n.marked = true;
  return true;
}
export function dropItem(doc, id) {
  const i = doc.nodes.findIndex((x) => x.t === 'i' && x.item.id === id);
  if (i < 0) return null;
  return doc.nodes.splice(i, 1)[0].item;
}
export function addItem(doc, item, heading) {
  const { nodes, eol } = doc;
  const node = { t: 'i', s: line(doc, item) + eol, heading, item, marked: true };
  const last = nodes[nodes.length - 1];
  if (last && !last.s.endsWith('\n') && last.s) last.s += eol;
  const at = nodes.findIndex((n) => n.t === 'h' && n.title.toLowerCase() === heading.toLowerCase());
  if (at < 0) {
    if (last && !/(\r?\n){2}$/.test(last.s)) nodes.push({ t: 'raw', s: eol });
    nodes.push({ t: 'h', s: `## ${heading}${eol}`, title: heading, depth: 2 }, node);
    return;
  }
  item.heading = node.heading = nodes[at].title;
  let to = at + 1;
  for (let i = at + 1; i < nodes.length && nodes[i].t !== 'h'; i++) if (nodes[i].t === 'i') to = i + 1;
  if (to === at + 1 && nodes[to]?.t === 'raw' && /^\s*$/.test(nodes[to].s) && nodes[to + 1] === undefined) to++;
  nodes.splice(to, 0, node);
  if (nodes[to + 1]?.t === 'h') node.s += eol;
}
// ---------------------------------------------------------------- text that is no memory: paragraphs, headings, code

/** Cut the raw pieces into paragraphs. Code and comments stay whole. print() gives the same text as before. */
function explode(doc) {
  const out = [];
  doc.nodes.forEach((n, k) => {
    if (n.t !== 'raw') return out.push(n);
    const lines = n.s.split(/(?<=\n)/), start = out.length;
    let cur = null, fence = null, note = false, front = k === 0 && /^\ufeff?---\s*$/.test(lines[0]) && lines.slice(1).some((l) => l.trim() === '---');
    lines.forEach((l, i) => {
      const t = l.trim(), open = fence || note || front && i;
      if (!t && !open) { cur = null; out.push({ t: 'raw', s: l, heading: n.heading, blank: true }); return; }
      if (!cur || cur.title && !open) out.push(cur = { t: 'raw', s: '', heading: n.heading });
      cur.s += l;
      if (front) { if (i && t === '---') { front = false; cur = null; } return; }
      const f = /^(```+|~~~+)/.exec(t);
      if (fence) { if (f && f[1][0] === fence[0] && f[1].length >= fence.length) fence = null; } else if (f && !note) fence = f[1];
      if (!fence) { if (note) note = !t.includes('-->'); else if (t.includes('<!--') && !t.slice(t.lastIndexOf('<!--')).includes('-->')) note = lines.slice(i + 1).some((x) => x.includes('-->')); }
      if (!open && /^\ufeff?#\s/.test(l) && cur.s === l) cur.title = !out.slice(0, -1).some((x) => x.title);
    });
    if (fence && cur) cur.open = fence;
    if (out.length === start && n.s) out.push(n);
  });
  doc.nodes = out;
  return doc;
}
const TITLE = 'title';
/** What stands in a file beside its memories: Map key → {key, kind:'p'|'h'|'title', heading, s, after}. `after` is what comes right before it. */
export function loose(doc, hide = (s) => s) {
  explode(doc);
  const out = new Map(), times = new Map();
  let after = null;
  for (const n of doc.nodes) {
    if (n.blank || n.t === 'raw' && !n.s.trim()) continue;
    if (n.t === 'i') { after = `i ${n.item.id}`; continue; }
    const head = String((n.t === 'h' ? '' : n.heading) ?? '').toLowerCase(), body = hide(n.s.replace(/^\ufeff/, '').split(/\r?\n/).map((l) => l.trimEnd()).join('\n').trimEnd());
    let key = n.title === true ? TITLE : `${n.t === 'h' ? 'h' : 'p'} ${head}\n${n.t === 'h' ? body.toLowerCase() : body}`;
    if (key !== TITLE) { const c = (times.get(key) ?? 0) + 1; times.set(key, c); if (c > 1) key += `\n${c}`; }
    n.key = key;
    out.set(key, { key, kind: key === TITLE ? TITLE : n.t === 'h' ? 'h' : 'p', heading: n.t === 'h' ? n.title : n.heading ?? '', s: body + (n.open ? `\n${n.open}` : ''), after });
    after = n.t === 'h' ? null : key;
  }
  return out;
}
/** Take blocks out and put blocks in: what loose() gave for another version of the same file. */
export function setLoose(doc, { drop = [], add = [], title, hide }) {
  loose(doc, hide);
  const { eol } = doc, gone = new Set(drop), lines = (s) => s.split('\n').join(eol) + eol;
  doc.nodes = doc.nodes.filter((n) => n.t !== 'raw' || !gone.has(n.key));
  if (title) { const n = doc.nodes.find((x) => x.title === true); if (n) n.s = lines(title); else doc.nodes.unshift({ t: 'raw', s: lines(title), title: true, key: TITLE, heading: '' }, { t: 'raw', s: eol, blank: true, heading: '' }); }
  const end = () => { const l = doc.nodes.at(-1); if (l?.s && !l.s.endsWith('\n')) l.s += eol; if (l && !l.blank) doc.nodes.push({ t: 'raw', s: eol, blank: true, heading: l.heading ?? '' }); };
  const headAt = (h) => doc.nodes.findIndex((n) => n.t === 'h' && n.title.toLowerCase() === h.toLowerCase());
  for (const b of add) {
    if (b.kind === 'h') { if (!doc.nodes.some((n) => n.key === b.key)) { end(); doc.nodes.push({ t: 'h', s: lines(b.s), title: b.heading, depth: /^#+/.exec(b.s)?.[0].length ?? 2, key: b.key }); } continue; }
    if (b.kind !== 'p') continue;
    const node = { t: 'raw', s: lines(b.s), heading: b.heading, key: b.key };
    if (/^---\n/.test(b.s) && !b.heading && !b.after && !doc.nodes[0]?.s.startsWith('---')) { doc.nodes.unshift(node, { t: 'raw', s: eol, blank: true, heading: '' }); continue; }
    let from = b.heading ? headAt(b.heading) : -1;
    if (b.heading && from < 0) { end(); doc.nodes.push({ t: 'h', s: `## ${b.heading}${eol}`, title: b.heading, depth: 2 }); from = doc.nodes.length - 1; }
    let to = doc.nodes.findIndex((n, i) => i > from && n.t === 'h');
    if (to < 0) to = doc.nodes.length;
    const pred = b.after && doc.nodes.findIndex((n, i) => i > from && i < to && (n.key === b.after || n.t === 'i' && `i ${n.item.id}` === b.after));
    const at = b.after === null && from >= 0 ? from + 1 : pred >= 0 && b.after ? pred + 1 : to, prev = doc.nodes[at - 1], next = doc.nodes[at];
    if (prev?.s && !prev.s.endsWith('\n')) prev.s += eol;
    doc.nodes.splice(at, 0, ...(prev && !prev.blank ? [{ t: 'raw', s: eol, blank: true, heading: b.heading }] : []), node, ...(next && !next.blank ? [{ t: 'raw', s: eol, blank: true, heading: b.heading }] : []));
  }
  // A heading that went away there goes here too, once nothing stands under it
  for (let i = doc.nodes.length - 1; i >= 0; i--) {
    const n = doc.nodes[i];
    if (n.t !== 'h' || !gone.has(n.key)) continue;
    let j = i + 1;
    while (j < doc.nodes.length && doc.nodes[j].t === 'raw' && !doc.nodes[j].s.trim()) j++;
    if (j === doc.nodes.length || doc.nodes[j].t === 'h') doc.nodes.splice(i, j - i);
  }
}
/** The lines of a file, each with its heading, in no order: two files with the same lines say the same. */
export const gist = (doc) => { let h = ''; return doc.nodes.flatMap((n) => { if (n.t === 'h') h = n.title.toLowerCase(); return n.s.split(/\r?\n/).map((l) => l.trim()).filter(Boolean).map((l) => `${h}\t${l}`); }).sort().join('\n'); };
export const print = (doc) => doc.nodes.map((n) => n.s).join('');
/** Paragraphs that aren't bullets, so words written by hand can be found too. */
export function prose(doc) {
  const out = [];
  let heading = '';
  for (const n of doc.nodes) {
    if (n.t === 'h') { heading = n.title; continue; }
    if (n.t !== 'raw') continue;
    for (const p of n.s.replace(/^\ufeff?---\r?\n[\s\S]*?\n---\r?\n/, '').split(/\r?\n\s*\r?\n/)) {
      const t = uncommented(p).replace(/^#\s.*$/gm, '').replace(/\s+/g, ' ').trim();
      if (t.length < 12) continue;
      for (let i = 0; i < t.length; i += 700) out.push({ heading, text: t.slice(i, i + 700) });
    }
  }
  return out;
}
