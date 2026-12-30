// Building the page. Text only ever goes in as text; nothing in this app parses HTML.

const SVG = 'http://www.w3.org/2000/svg';

/** h('button', {class:'x', label:'for screen readers', onclick:fn}, 'text', child), or h('p', 'x', 'text') when there is only a class */
export const still = { preventScroll: true };
export function h(tag, props, ...kids) {
  const el = document.createElement(tag);
  if (typeof props === 'string') props = { class: props };
  for (const [k, v] of Object.entries(props || {})) {
    if (v == null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = v;
    else if (k === 'value' || k === 'checked') el[k] = v;
    else el.setAttribute(k === 'label' ? 'aria-label' : k, v === true ? '' : v);
  }
  add(el, kids);
  return el;
}
export function add(el, kids) { for (const k of [kids].flat(4)) if (k != null && k !== false && k !== '') el.append(k); return el; }

/** A small line icon from path data. */
export function icon(d, size = 20) {
  const s = document.createElementNS(SVG, 'svg'), p = document.createElementNS(SVG, 'path');
  for (const [k, v] of Object.entries({ viewBox: '0 0 20 20', width: size, height: size, 'aria-hidden': 'true', class: 'ic' })) s.setAttribute(k, v);
  p.setAttribute('d', d); s.append(p); return s;
}

// --- words

export const num = (n) => Number(n || 0).toLocaleString('en');
export const many = (n, one, more = one + 's') => `${num(n)} ${n === 1 ? one : more}`;
export function ago(t) {
  if (!t) return 'never';
  if (/^\d{4}-\d\d-\d\d$/.test(t)) { const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(t + 'T00:00')) / 864e5); if (n < 2) return n < 1 ? 'today' : 'yesterday'; }
  const s = (Date.now() - new Date(t)) / 1000;
  if (!Number.isFinite(s)) return '';
  if (s < 45) return 'just now';
  if (s < 3600) return `${many(Math.max(1, Math.round(s / 60)), 'minute')} ago`;
  if (s < 86400) return `${many(Math.round(s / 3600), 'hour')} ago`;
  if (s < 86400 * 2) return 'yesterday';
  if (s < 86400 * 30) return `${many(Math.round(s / 86400), 'day')} ago`;
  if (s < 86400 * 350) return `${many(Math.round(s / 86400 / 30.4), 'month')} ago`;
  return new Date(t).toLocaleDateString('en-GB', { month: 'short', year: 'numeric' });
}
const NAMES = { you: 'You', scan: 'The scan' }; // the agents' own names come with the map
export const learnNames = (list) => { for (const a of list || []) NAMES[a.id] = a.name; };
export const who = (id) => (!id ? 'Someone' : Object.hasOwn(NAMES, id) ? NAMES[id] : String(id).replace(/[-_]/g, ' ').replace(/^./, (c) => c.toUpperCase()));

// --- Markdown, the small safe part of it

const INLINE = /(`+)([^`]+?)\1|\*\*([^*\n]+)\*\*|\*([^*\s][^*\n]*)\*|\[([^\]\n]+)\]\(([^)\s]+)\)|(https?:\/\/[^\s<>"')\]]+)/g;
const web = (u) => { try { const x = new URL(u); return (x.protocol === 'https:' || x.protocol === 'http:') && !x.username ? x.href : null; } catch { return null; } };
const link = (text, u) => { const href = web(u); return href ? h('a', { href, target: '_blank', rel: 'noopener noreferrer', title: href }, text) : null; };

/** One line of text with code, bold, emphasis and web links. Anything else stays as the characters it is. */
export function inline(text) {
  const out = document.createDocumentFragment(); let at = 0;
  for (const m of String(text ?? '').matchAll(INLINE)) {
    const el = m[2] != null ? h('code', null, m[2]) : m[3] != null ? h('strong', null, m[3]) : m[4] != null ? h('em', null, m[4]) : m[5] != null ? link(m[5], m[6]) : link(m[7], m[7]);
    if (!el) continue;
    out.append(text.slice(at, m.index), el); at = m.index + m[0].length;
  }
  out.append(String(text ?? '').slice(at));
  return out;
}

export function markdown(text) {
  const out = document.createDocumentFragment();
  let list = null, para = [];
  const flush = () => { if (para.length) out.append(h('p', null, inline(para.join(' ')))); para = []; list = null; };
  const lines = String(text ?? '').replace(/<!--\s*m:[^\n]*?-->/g, '').split('\n');
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]; let m;
    if (/^\s*```/.test(l)) { flush(); const code = []; while (++i < lines.length && !/^\s*```/.test(lines[i])) code.push(lines[i]); out.append(h('pre', { tabindex: 0 }, code.join('\n'))); }
    else if ((m = /^(#{1,6})\s+(.*)/.exec(l))) { flush(); out.append(h('h' + Math.min(6, m[1].length + 2), null, inline(m[2]))); }
    else if ((m = /^\s*(?:[-*+]|(\d+)[.)])\s+(.*)/.exec(l))) {
      const tag = m[1] ? 'OL' : 'UL', now = list;
      if (now?.tagName !== tag) { flush(); out.append(list = h(tag.toLowerCase())); }
      list.append(h('li', null, inline(m[2])));
    } else if ((m = /^>\s?(.*)/.exec(l))) { flush(); out.append(h('blockquote', null, inline(m[1]))); }
    else if (/^\s*([-*_])(\s*\1){2,}\s*$/.test(l)) { flush(); out.append(h('hr')); }
    else if (!l.trim()) flush();
    else { list = null; para.push(l.trim()); }
  }
  flush();
  return out;
}

// --- the server

// The key opens the brain. It stays in this page's own storage, which no other port can read, and travels as a header.
let mine = '';
const key = () => { try { return localStorage.getItem('memtry-key') || mine; } catch { return mine; } };
export const call = (path, body) => fetch('/api/' + path, { headers: { 'X-Memtry': key(), ...(body && { 'Content-Type': 'application/json' }) }, ...(body && { method: 'POST', body: JSON.stringify(body) }) });
/** A device that was let in keeps the key it was given, the same way. */
export const hold = (k) => { mine = k; try { localStorage.setItem('memtry-key', k); } catch { /* until it is reloaded, then */ } };
/** Swaps the ticket in the opening link for the key, once, and takes it out of the address. */
export async function enter() {
  const ticket = /^#t=(.+)/.exec(location.hash)?.[1]; if (!ticket) return;
  history.replaceState(null, '', '/'); const r = await call('enter', { ticket }); if (!r.ok) return;
  mine = (await r.json()).key; try { localStorage.setItem('memtry-key', mine); } catch { /* until it is reloaded, then */ }
}
export async function api(path, body) {
  let r;
  try { r = await call(path, body); } catch { throw new Error(`Memtry is not running any more. Type ${run('open')} in the terminal.`); }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw Object.assign(new Error(j.error || 'Something went wrong. Try once more.'), { status: r.status });
  return j;
}
/** A command the way this person has to type it. */
export const run = (c) => `${document.documentElement.dataset.run} ${c}`;
