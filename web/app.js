import { h, still, icon, api, call, enter, run, who, learnNames, many } from './dom.js';
import { makeBrain } from './brain.js';
import * as views from './views.js';

/** The same mark as on the website. */
function logo() {
  const make = (tag, props) => { const e = document.createElementNS('http://www.w3.org/2000/svg', tag); for (const [k, v] of Object.entries(props)) e.setAttribute(k, v); return e; };
  const s = make('svg', { viewBox: '10 4 84 92', class: 'spark', 'aria-hidden': 'true' });
  s.append(make('path', { d: 'M19 56V28a15.5 15.5 0 0 1 31 0V88M50 28a15.5 15.5 0 0 1 31 0V38' }), make('circle', { cx: 81, cy: 63, r: 11 }));
  return s;
}

const ICON = {
  brain: 'M10 7.2a2.8 2.8 0 1 0 0 5.6 2.8 2.8 0 0 0 0-5.6M3.6 5.2v.1M16.2 4.4v.1M17 14.4v.1M4.6 15.8v.1M10 2v.1M10 17.8v.1',
  you: 'M10 3.2a3.3 3.3 0 1 0 0 6.6 3.3 3.3 0 0 0 0-6.6M3.6 17a6.4 6.4 0 0 1 12.8 0',
  search: 'M8.6 3.2a5.4 5.4 0 1 0 0 10.8 5.4 5.4 0 0 0 0-10.8M12.6 12.6 17 17', settle: 'M10 3v14M4 6h12M4 6l-2 5h4zM16 6l-2 5h4zM7 17h6',
  work: 'M3.5 6.5h13v9.5h-13zM7.5 6.5V4.2h5v2.3M3.5 10.5h13',
  time: 'M10 2.8a7.2 7.2 0 1 0 0 14.4 7.2 7.2 0 0 0 0-14.4M10 6v4.3l2.8 1.7', agents: 'M7 3v4M13 3v4M5 7h10v2.5a5 5 0 0 1-10 0zM10 14.5V18',
  sun: 'M10 6.6a3.4 3.4 0 1 0 0 6.8 3.4 3.4 0 0 0 0-6.8M10 2v1.6M10 16.4V18M2 10h1.6M16.4 10H18M4.3 4.3l1.2 1.2M14.5 14.5l1.2 1.2M4.3 15.7l1.2-1.2M14.5 5.5l1.2-1.2',
};
const PAGES = [['', 'Brain', 'brain'], ['work', 'Projects', 'work'], ['you', 'You', 'you'], ['search', 'Search', 'search'], ['settle', 'To settle', 'settle'], ['time', 'History', 'time'], ['agents', 'Agents', 'agents']];
/** Other names for the same pages. */
const SAME = { in: '', history: 'time', devices: 'agents', repo: 'work' };
const $ = (s) => document.querySelector(s), main = $('#main'), bar = $('#bar'), toastBox = $('#toast');

/** What every view gets. */
const app = {
  map: null, brain: null,
  async refresh() { app.map = await api('map'); learnNames(app.map.agents); app.brain?.set(app.map); document.documentElement.dataset.role = app.map.me?.role || 'owner'; header(); return app.map; },
  go: (to) => { location.hash = '#/' + to; },
  redraw: () => show(true),
  name: (slug) => app.map?.repos.find((r) => r.slug === slug)?.name || slug,
  toast, add: addMemory, palette,
  /** Runs one change, says so, and offers the way back. */
  async act(path, body, said, after) {
    try {
      const r = await api(path, body);
      app.refresh().catch(() => {});
      toast(r.status === 'secret' ? SECRET : r.status === 'known' ? 'Your brain already knew that.' : said, r.commit && undo(r.commit, 'Put back as it was.'));
      after?.(r); return r;
    } catch (e) { toast(e.message); return null; }
  },
};

const SECRET = `Saved without the password or key in it. To keep that safely, use ${run('vault add')} in the terminal.`;
const undo = (commit, said) => ({ label: 'Undo', run: async () => { const u = await api('undo/' + encodeURIComponent(commit), {}); await app.refresh(); toast(u.skipped.length ? `Mostly put back, but ${u.skipped[0]}.` : said); app.redraw(); } });

let toastTimer;
function toast(text, action, ms = action ? 12000 : 6000) {
  clearTimeout(toastTimer);
  toastBox.replaceChildren(h('span', null, text));
  if (action) toastBox.append(h('button', { onclick: async (e) => { e.target.disabled = true; try { await action.run(); } catch (x) { toast(x.message); } } }, action.label));
  toastBox.className = 'on';
  toastTimer = setTimeout(() => { toastBox.className = ''; }, ms);
}

const here = () => { const [path, q] = location.hash.replace(/^#\/?/, '').split('?'); const [page = '', ...rest] = path.split('/'); return { page, rest: rest.map((s) => { try { return decodeURIComponent(s); } catch { return s; } }), q: new URLSearchParams(q || '') }; };

function header() {
  const page = here().page, at = SAME[page] ?? page, t = app.map?.totals, wait = t ? t.disputes + t.inbox + (t.repeated || 0) : 0;
  bar.replaceChildren(
    h('a', { class: 'brand', href: '#/', label: 'Memtry, back to the brain' }, logo(), 'Memtry'),
    h('nav', { class: 'pages', label: 'Pages' }, PAGES.map(([p, name, ic]) => h('a', { href: '#/' + p, 'aria-current': at === p ? 'page' : null }, icon(ICON[ic]), h('span', null, name), p === 'settle' && wait ? h('b', { label: `${wait} waiting` }, wait > 99 ? '99+' : wait) : null))),
    h('div', 'tools',
      h('button', { class: 'jump', onclick: palette, label: 'Go to anything', 'aria-keyshortcuts': 'Meta+K Control+K' }, icon(ICON.search, 18), h('kbd', null, /Mac|iP/.test(navigator.platform) ? '⌘K' : 'Ctrl K')),
      h('button', { class: 'round', onclick: theme, label: 'Switch between light and dark', title: 'Light or dark' }, icon(ICON.sun, 18))));
}
function theme() {
  const root = document.documentElement, now = root.dataset.theme, next = now === 'dark' ? 'light' : 'dark';
  root.dataset.theme = next; try { localStorage.setItem('memtry-theme', next); } catch { /* only for this visit then */ }
  if (['', 'in', 'you'].includes(here().page)) toast(`The other pages are ${next} now. This one stays dark.`);
}

let turn = 0, leave = null, lastPage = null;
async function show(keep) {
  const { page, rest, q } = here(), mine = ++turn, y = scrollY;
  const inBrain = page === '' || page === 'in', make = views[inBrain ? 'brain' : page === 'history' ? 'time' : page] || views.lost;
  document.body.className = inBrain ? 'night' : here().page === 'you' ? 'night self' : ''; header();
  if (!inBrain || !main.querySelector('.space')) { leave?.(); leave = null; }
  try {
    const v = await make(app, { rest, q, keep });
    if (mine !== turn) return;
    if (v) { main.replaceChildren(v.el); leave = v.leave || null; v.ready?.(); }
    const title = v?.title || 'Brain'; document.title = `${title} · Memtry`;
    if (keep) scrollTo(0, y); else if (!inBrain) { scrollTo(0, 0); if (lastPage !== null) (main.querySelector('[data-first]') || main).focus(still); }
    lastPage = page;
  } catch (e) {
    if (mine === turn) main.replaceChildren(h('div', 'page', h('h1', null, 'That did not load'), h('p', 'lead', e.message), h('button', { class: 'btn', onclick: () => show() }, 'Try again')));
  }
}

// --- add a memory
function sheet(label, ...kids) {
  // Typed words are never thrown away by one slip: the first Esc or tap outside only asks.
  let typed = false; const ask = h('p', { class: 'note', role: 'status' });
  const slip = (e) => { if (typed) { e.preventDefault(); typed = false; ask.textContent = 'Not saved yet. Once more throws it away.'; } else d.close(); };
  const d = h('dialog', { class: 'sheet', label, oninput: () => { typed = !d.classList.contains('palette'); ask.textContent = ''; }, oncancel: slip, onclick: (e) => { if (e.target === d) slip(e); }, onclose: () => d.remove() }, kids, ask);
  document.body.append(d); d.showModal(); return d;
}
app.sheet = sheet;
function addMemory(slug, heading) {
  const text = h('textarea', { rows: 4, label: 'What should every agent know?' });
  const pick = h('select', { label: 'Where it belongs' }, app.map.repos.filter((r) => !r.borrowed).map((r) => h('option', { value: r.slug }, r.kind === 'you' ? 'About you' : r.name)));
  if (slug) pick.value = slug;
  const hint = () => { text.placeholder = pick.value === app.map.you ? 'For example: Ask me before you install anything.' : `For example: ${app.name(pick.value)} ships with pnpm, never npm.`; }; pick.addEventListener('change', hint); hint();
  const note = h('p', { class: 'note', role: 'status' });
  const save = async () => {
    try {
      const r = await api('remember', { text: text.value, repo: pick.value, heading });
      if (r.status === 'known') { note.textContent = 'Your brain already knows that.'; return; }
      d.close(); await app.refresh();
      if (r.status === 'clash') { toast('Saved, but it disagrees with something older.', { label: 'Settle it', run: () => app.go('settle') }); return; }
      app.brain?.event({ type: 'write', agent: 'you', repo: pick.value, n: 1 });
      const old = r.close?.find((m) => m.alike);
      if (old) toast(`Saved. It may not fit with this older one: “${old.text.slice(0, 90)}”`, { label: 'Replace it', run: () => app.act('memory/' + r.memory.id, { action: 'settle', over: old.id }, 'Replaced.', app.redraw) });
      else toast(r.status === 'secret' ? SECRET : 'Saved. Every agent can use it now.', r.commit && undo(r.commit, 'Taken out again.'));
      if (here().page !== 'in') app.redraw();
    } catch (e) { note.textContent = e.message; }
  };
  const d = sheet('Add a memory', h('h2', null, 'Tell your brain one thing'), text, h('div', 'row', pick, h('button', { class: 'btn main', onclick: save }, 'Save')), note);
  text.addEventListener('keydown', (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); }); text.focus();
}

// --- go to anything
function palette() {
  if (document.querySelector('dialog[open]')) return;
  let at = 0, rows = [];
  const all = [...PAGES.map(([p, n]) => ({ name: n, hint: 'Page', run: () => app.go(p) })), ...(app.map?.repos || []).map((r) => ({ name: r.name, more: `${r.slug} ${r.about}`, hint: many(r.count, 'memory', 'memories'), run: () => app.go('repo/' + encodeURIComponent(r.slug)) })),
    { name: 'Add a memory', hint: 'Do', run: () => addMemory() }, { name: 'Switch light and dark', hint: 'Do', run: theme }];
  const input = h('input', { type: 'text', role: 'combobox', 'aria-expanded': 'true', 'aria-controls': 'found', 'aria-autocomplete': 'list', label: 'Go to a page or repo, or ask your brain', placeholder: 'Go to, or ask your brain', autocomplete: 'off', spellcheck: 'false' });
  const box = h('ul', { id: 'found', role: 'listbox', label: 'Results' });
  const d = sheet('Go to anything', input, box); d.classList.add('palette');
  const fill = () => {
    const q = input.value.trim().toLowerCase(), score = (x) => { const n = x.name.toLowerCase(); return n.startsWith(q) ? 0 : n.includes(q) ? 1 : (x.more || '').toLowerCase().includes(q) ? 2 : 9; };
    rows = q ? all.map((x) => [score(x), x]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0]).map((x) => x[1]) : all;
    rows = rows.slice(0, 40); if (q) rows.push({ name: `Ask the brain: ${input.value.trim()}`, hint: 'Search', run: () => app.go('search?q=' + encodeURIComponent(input.value.trim())) });
    at = 0; box.replaceChildren(...rows.map((r, i) => h('li', { role: 'option', id: 'o' + i, onclick: () => choose(i), onpointermove: () => mark(i) }, h('span', null, r.name), h('small', null, r.hint)))); mark(0);
  };
  const mark = (i) => { at = i; [...box.children].forEach((c, k) => c.setAttribute('aria-selected', k === i)); input.setAttribute('aria-activedescendant', 'o' + i); };
  const choose = (i) => { d.close(); rows[i]?.run(); };
  input.addEventListener('input', fill);
  input.addEventListener('keydown', (e) => { const n = rows.length; if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark((at + (e.key === 'ArrowDown' ? 1 : n - 1)) % n); box.children[at]?.scrollIntoView({ block: 'nearest' }); } else if (e.key === 'Enter' && !e.isComposing) { e.preventDefault(); choose(at); } });
  fill(); input.focus();
}

addEventListener('keydown', (e) => {
  if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); palette(); }
  else if (e.key === 'Escape' && here().page === 'in' && !document.querySelector('dialog[open]') && !/TEXTAREA|INPUT/.test(document.activeElement?.tagName)) app.go('');
});
addEventListener('hashchange', () => {
  if (location.hash.startsWith('#t=')) return enter().then(() => location.reload());
  document.querySelectorAll('dialog[open]').forEach((d) => d.close()); show(); });

// --- start
let wait, soon, trail, asked = 0;
/** A device asks to come in: said at once, wherever the person is looking. */
async function knock() {
  try { const s = await api('devices'), n = s.pending.length; if (n && n !== asked && here().page !== 'devices') toast(n === 1 ? `${s.pending[0].name} wants access to your brain.` : `${n} devices want access to your brain.`, { label: 'Answer', run: () => app.go('devices') }); asked = n; } catch { /* the page for it says more */ }
}
/** An agent that is new on this computer: said once, and connecting it stays a choice. */
async function arrivals() {
  if (document.documentElement.dataset.role && document.documentElement.dataset.role !== 'owner') return;
  try { const { agents: l } = await api('newcomers'); if (!l.length) return; await api('newcomers', { ids: l.map((a) => a.id) }); toast(`${l.map((a) => a.name).join(' and ')} ${l.length === 1 ? 'is' : 'are'} new on this computer and not connected yet.`, { label: 'Connect', run: () => app.go('agents') }); } catch { /* another time */ }
}
function got(e) {
  clearTimeout(trail); trail = setTimeout(() => dispatchEvent(new Event('trail')), 500);
  if (e.type === 'devices') { dispatchEvent(new Event('devices')); knock(); }
  else if (e.type === 'changed') { clearTimeout(wait); wait = setTimeout(() => { app.refresh().then(() => { if (here().page === 'you') dispatchEvent(new Event('grown')); if (here().page === 'settle' && !main.contains(document.activeElement?.closest('textarea'))) app.redraw(); }).catch(() => {}); }, 1200); }
  else if (e.type === 'desk') { clearTimeout(soon); soon = setTimeout(() => dispatchEvent(new Event('desk')), 700); }
  else app.brain.event(e);
}
/** What other programs do, as it happens. The open stream also tells the server that somebody is here. */
async function listen() {
  for (let down = 0, note = null; ;) {
    try {
      const r = await call('events'); if (r.status === 401) down = 9; if (!/event-stream/.test(r.headers.get('content-type'))) throw r;
      if (note) { note.close(); note = null; await app.refresh(); app.redraw(); }
      const from = r.body.pipeThrough(new TextDecoderStream()).getReader(); let text = ''; down = 0;
      for (let x; !(x = await from.read()).done;) {
        const all = (text + x.value).split('\n\n'); text = all.pop();
        for (const m of all) if (m.startsWith('data: ')) { const e = JSON.parse(m.slice(6)); if (e.type === 'bye') down = 9; else got(e); }
      }
    } catch { /* tried again below */ }
    if (++down > 2) note ||= document.documentElement.dataset.lan
      ? sheet('This device is not connected any more', h('h2', null, 'This device is not connected any more'), h('p', null, 'The owner closed the brain to the network, took this device out, or the computer is asleep.'), h('p', 'row', h('button', { class: 'btn main', onclick: () => location.reload() }, 'Try again')))
      : sheet('Memtry has closed', h('h2', null, 'Memtry has closed'), h('p', null, 'Your brain is safe on this computer. To come back, type this in the terminal:'), h('p', null, views.cmd(run('open'))));
    await new Promise((ok) => { setTimeout(ok, Math.min(4, down) * 1500); });
  }
}
try {
  await enter(); await app.refresh();
  app.brain = makeBrain({ onopen: (slug) => app.go('in/' + encodeURIComponent(slug)) });
  app.brain.set(app.map);
  await show(); listen(); arrivals();
} catch (e) {
  const [title, say, c] = e.status === 401 ? ['Open your brain from the terminal', 'Each link works once, so nobody else can use it. For a fresh one, type this:', 'open'] : ['Your brain could not be read', e.message, 'doctor'];
  // On another device there is no terminal to go back to: it asks the owner to be let in.
  if (document.documentElement.dataset.lan) main.replaceChildren(e.status === 401 || e.status === 403 ? views.pair() : h('div', 'page', h('h1', null, 'This brain could not be read'), h('p', 'lead', e.message)));
  else main.replaceChildren(h('div', 'page', h('h1', null, title), h('p', 'lead', say), h('p', 'row', views.cmd(run(c)))));
}
