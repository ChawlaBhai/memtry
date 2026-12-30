import { h, still, add, icon, api, call, hold, run, ago, many, num, who, inline, markdown } from './dom.js';
import { qr } from './qr.js';

const SRC = { said: ['You said it', 'said'], seen: ['Read in a file or chat', 'seen'], guess: ['An agent’s own guess', 'guess'] };
const BACK = 'M12 4 6 10l6 6', PLUS = 'M10 4v12M4 10h12';
const enc = encodeURIComponent, repoAt = (s) => '#/repo/' + enc(s), memAt = (id) => 'memory/' + enc(id);
/** A button: what it says, what it does, how it looks. */
const btn = (name, onclick, cls = 'btn') => h('button', { class: cls, onclick }, name);
/** A line taken from a file or a pack is never shown as the person's own words. */
const says = (r) => { const by = r.borrowed ? 'pack' : r.aboutFrom?.replace(/\.md$/i, ''); return r.about && by ? `Its ${by} says: ${r.about}` : r.about || ''; };
const p = (cls, ...kids) => h('p', cls, kids), row = (...kids) => h('div', 'row', kids), small = (...kids) => h('small', null, kids);
const words = (n) => many(n, 'memory', 'memories');
export const cmd = (text) => h('span', 'cmd', h('code', null, text), btn('Copy', (e) => copy(e.currentTarget, text), 'link'));
async function copy(b, text, done = 'Copied') { const was = b.textContent; b.textContent = await navigator.clipboard.writeText(text).then(() => done, () => 'The browser said no, try again'); setTimeout(() => { b.textContent = was; }, 2400); }

/** Long lists come in as they are scrolled to, so 2,000 memories open as fast as 20. */
function slowly(box, items, make, first = 60, root = null) {
  let n = 0; const end = h('div', 'end');
  const more = (k) => { const f = document.createDocumentFragment(); for (const it of items.slice(n, n + k)) f.append(make(it)); n += k; end.before(f); if (n >= items.length) { eye.disconnect(); end.remove(); } };
  const eye = new IntersectionObserver((e) => { if (e.some((x) => x.isIntersecting)) { more(60); if (n < items.length) { eye.unobserve(end); eye.observe(end); } } }, { root, rootMargin: '900px' });
  box.append(end); more(first); if (n < items.length) eye.observe(end);
  return { all: () => more(items.length), stop: () => eye.disconnect() };
}

const dated = (t) => { const d = new Date(/^\d{4}-\d\d-\d\d$/.test(t) ? t + 'T00:00' : t); return Number.isNaN(+d) ? 'some time ago' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) }); };
/** Dropped things come last, whatever order the file has. */
const ordered = (r) => (r.context || []).filter((g) => g.items.length).sort((a, b) => (a.heading === 'Dropped') - (b.heading === 'Dropped'));
const headOf = (g, extra) => h('h2', { tabindex: -1, class: g.heading === 'Dropped' ? 'gave' : null }, g.heading || 'Notes', extra, g.heading === 'Dropped' ? h('small', 'gaveup', 'Tried and given up. History, so nobody tries it twice by accident.') : null);

// --- one memory, used by the page and by the cards
function memory(app, m, locked) {
  const text = h('p', 'say', inline(m.text));
  const facts = h('div', 'by', h('span', null, h('i', { class: 'src ' + (SRC[m.src]?.[1] || ''), title: SRC[m.src]?.[0] }), m.src === 'said' ? 'You said it' : m.src === 'guess' ? 'A guess' : 'Seen', m.by && m.by !== 'you' ? `, kept by ${who(m.by)}` : ''), h('span', null, ago(m.at)));
  const el = h('article', { class: 'mem', 'data-kind': m.kind });
  const was = m.was?.text ? h('p', 'was', h('span', null, `Was, until ${dated(m.was.at)}: `), inline(m.was.text)) : null;
  const tools = locked ? null : h('div', 'do', m.kind === 'task' ? h('button', { onclick: () => app.act(memAt(m.id), { action: 'done' }, 'Done. It is off the list.', () => el.remove()) }, 'Done') : null, h('button', { onclick: edit }, 'Edit'), h('button', { onclick: () => app.act(memAt(m.id), { action: 'forget' }, 'Forgotten.', () => { const next = el.nextElementSibling?.querySelector?.('.say') ; el.remove(); next?.focus?.(); }) }, 'Forget'));
  const label = m.kind && m.kind !== 'fact' ? h('span', 'kind', m.kind) : null;
  const flag = m.disputed ? h('a', { class: 'flag', href: '#/settle' }, 'Disputed, settle it') : null;
  const rest = () => { el.replaceChildren(h('div', null, text, was), h('div', 'side', label, facts, flag, tools)); };
  function edit() {
    const box = h('textarea', { rows: Math.min(10, 2 + Math.ceil(m.text.length / 60)), label: 'Edit this memory', value: m.text });
    const save = async () => { if (box.value.trim() === m.text) return rest(); const r = await app.act(memAt(m.id), { action: 'edit', text: box.value }, 'Changed.'); if (r) { m.text = box.value.trim(); text.replaceChildren(inline(m.text)); rest(); [...tools.children].at(-2).focus(); } };
    box.addEventListener('keydown', (e) => { if (e.key === 'Escape') { e.stopPropagation(); rest(); [...tools.children].at(-2).focus(); } if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) save(); });
    el.replaceChildren(box, row(btn('Save', save, 'btn main'), btn('Leave it', () => { rest(); [...tools.children].at(-2).focus(); })));
    box.focus();
  }
  rest(); return el;
}

// --- Brain
export async function brain(app, { rest }) {
  const map = app.map, b = app.brain, slug = rest[0];
  let space = document.querySelector('.space');
  if (space && !map.totals.memories !== space.classList.contains('empty')) space = null;
  let v = null;
  if (!space) {
    const empty = !map.totals.memories, repos = map.repos.filter((r) => r.kind !== 'you');
    const list = h('div', { class: 'aslist', hidden: b.ok ? true : null });
    const flip = h('button', { class: 'pill', 'aria-pressed': String(!b.ok), onclick: () => { const on = list.hidden; list.hidden = !on; flip.setAttribute('aria-pressed', on); flip.textContent = on ? 'As a picture' : 'As a list'; space.classList.toggle('listing', on); on ? b.hide() : b.show(); } }, 'As a list');
    const fill = () => list.replaceChildren(h('h2', null, 'Everything in your brain'), h('ul', null, [...app.map.repos].sort((x, y) => (y.kind === 'you') - (x.kind === 'you') || y.count - x.count).map((r) => h('li', null, h('a', { href: repoAt(r.slug) }, r.kind === 'you' ? 'You' : r.name), h('p', null, says(r)), small(`${words(r.count)}, last used ${ago(r.used || r.updated)}`)))));
    fill();
    const head = empty
      ? h('div', 'hello', h('h1', null, 'This is your brain. It has nothing in it yet.'), h('p', null, 'Memtry can fill it from the chats and projects already on this computer. It asks before reading each one, and nothing leaves the machine. Type this in the terminal:'), cmd(run('scan')), p('or', 'Or ', btn('tell it one thing yourself', () => app.add(map.you), 'link'), '.'))
      : live(app, flip);
    space = h('div', { class: 'space' + (empty ? ' empty' : '') + (b.ok ? '' : ' listing') }, head, b.el, list);
    if (!b.ok) list.prepend(p('note', 'This browser cannot draw the picture, so here is everything as a list.'));
    v = { el: space, title: 'Brain', ready: () => { b.show(); head.start?.(); if (slug) enter(); }, leave: () => { head.stop?.(); b.fit({ left: 0, bottom: 0 }); b.hide(); b.shut(); } };
  }
  const enter = async () => {
    const r = map.repos.find((x) => x.slug === slug); if (!r) return app.go('');
    space.querySelector('.inside')?.remove(); space.classList.add('in'); b.open(slug);
    const full = await api('repo/' + enc(slug)); if (!document.location.hash.includes('/in/' + enc(slug))) return;
    space.append(inside(app, full, b));
    space.querySelector('.inside .back')?.focus(still);
  };
  if (v) return v;
  if (slug) await enter();
  else if (space.classList.contains('in')) { space.querySelector('.inside')?.remove(); space.classList.remove('in'); b.shut(); }
  return null;
}

// --- the trail: what goes into the brain and what comes out of it, as it happens. Nothing else is on the first screen.
const IN = 'M10 3.5v9M6.2 9l3.8 3.8L13.8 9M4 16.5h12', OUT = 'M10 12.8v-9M6.2 7.5 10 3.7l3.8 3.8M4 16.5h12';
const DID = { add: 'saved a note in', edit: 'changed a note in', remove: 'took a note out of', undo: 'took a change back in', restore: 'brought a note back in' };
const whoOn = (e) => (e.device ? `${who(e.agent)} on ${e.device}` : who(e.agent));
function trailLine(e, big) {
  const where = h('b', null, e.repo ? e.name || e.repo : 'the brain'), out = e.type === 'out';
  const head = out ? (e.q ? [h('b', null, whoOn(e)), ' asked'] : [h('b', null, whoOn(e)), e.opening ? ' started a chat and was handed ' : ' was handed ', many(e.n, 'note'), ' from ', where])
    : [h('b', null, whoOn(e)), ` ${DID[e.op] || 'changed'} `, where];
  return h('li', { class: `${e.type}${big ? ' big' : ''}` }, h('span', { class: 'way', title: out ? 'Out of the brain' : 'Into the brain' }, icon(out ? OUT : IN, big ? 22 : 16), h('span', 'vh', out ? 'Out: ' : 'In: ')),
    h('div', null, h('p', 'who', h('span', null, head), h('time', null, ago(e.at))),
      out && e.q ? h('p', 'q', `“${e.q}”`) : null,
      out && e.q ? h('p', 'got', 'Handed ', many(e.n, 'note'), ' from ', where, e.text ? ': ' : '', e.text) : e.text ? h('p', 'got', e.text) : null));
}
function live(app, flip) {
  const b = app.brain, narrow = matchMedia('(max-width: 800px)'), count = h('span', null), corner = h('div', 'corner', count, flip);
  const nowline = h('p', { class: 'nowline', role: 'status' }), today = h('p', 'today'), book = h('div', { class: 'reading', role: 'group', label: 'Onboarding' }), list = h('ol'), box = h('section', { class: 'trail', label: 'What goes into the brain and what comes out' }, nowline, today, book, list);
  let d = null, eye = null, tick = 0, seen = '';
  const place = () => { const r = box.getBoundingClientRect(); if (!r.width) return b.fit({ left: 0, bottom: 0 }); b.fit(narrow.matches ? { left: 0, bottom: Math.round(innerHeight - r.top) } : { left: Math.round(r.right), bottom: 0 }); };
  const draw = () => {
    const t = app.map.totals; count.textContent = `${words(t.memories)} in ${many(app.map.repos.length - 1, 'place')}`;
    if (!d) return;
    const first = d.events[0], age = first ? (Date.now() - new Date(first.at)) / 1000 : Infinity, y = d.today;
    nowline.replaceChildren(...(age < 90 ? [h('i', { class: 'beat', 'aria-hidden': 'true' }), h('span', null, h('b', null, whoOn(first)), ' is talking to the brain')] : [first ? `Quiet. The last word was ${ago(first.at)}.` : 'Quiet. No agent has used the brain yet.']));
    today.textContent = y.learnt + y.changed + y.given ? `Today: ${[y.learnt && `${num(y.learnt)} learnt`, y.changed && `${num(y.changed)} changed`, y.given && `${num(y.given)} handed over`].filter(Boolean).join(' · ')}` : 'Nothing has gone in or come out today.';
    const r = d.reading; book.hidden = !r; if (r) book.replaceChildren(...onboarding(r));
    const n = (narrow.matches ? 2 : innerHeight < 720 ? 3 : 5) - (r ? 1 : 0), k = d.events.slice(0, n).map((e) => e.at + e.type + e.text).join('|');
    if (k !== seen) { const fresh = seen && d.events[0] && !seen.startsWith(d.events[0].at + d.events[0].type); seen = k; list.replaceChildren(...d.events.slice(0, n).map((e, i) => trailLine(e, i === 0))); if (fresh) list.firstChild?.classList.add('fresh'); }
    else for (const [i, li] of [...list.children].entries()) li.querySelector('time').textContent = ago(d.events[i].at);
    if (!d.events.length) list.replaceChildren(h('li', 'none', h('div', null, p('got', 'When an agent saves a note or asks for one, you see it here: who, in which project, and the words.'))));
    while (list.children.length > 1 && box.scrollHeight > box.clientHeight + 1) { list.lastChild.remove(); seen = ''; } // never half a line at the bottom
    place();
  };
  const load = async () => { try { d = await api('trail'); draw(); } catch { /* the brain is still there */ } };
  const wrap = h('div', 'over', corner, box);
  wrap.start = () => { draw(); load(); eye = new ResizeObserver(place); eye.observe(box); addEventListener('trail', load); narrow.addEventListener('change', draw); tick = setInterval(draw, 20_000); };
  wrap.stop = () => { eye?.disconnect(); removeEventListener('trail', load); narrow.removeEventListener('change', draw); clearInterval(tick); };
  return wrap;
}

/** The brain being filled: which project is read just now, how far it is, what came of it. */
function onboarding(r) {
  const now = r.now[0], it = now && r.projects.find((x) => x.slug === now.slug), full = r.projects.filter((x) => !x.open).length, B = (t) => h('b', null, t);
  const done = it && now.what === 'papers' ? (it.read + it.skipped) / Math.max(1, it.files) : r.files ? r.read / r.files : (r.scan?.percent || 0) / 100;
  const head = r.stage === 'looking' ? ['Looking for your projects', r.scan?.percent ? `, ${r.scan.percent}%` : ''] : r.stage === 'pick' ? [B('Your projects are found.')]
    : now ? [now.what === 'gaps' ? 'Looking for what is missing in ' : now.what === 'chats' ? 'Reading old chats about ' : 'Reading ', B(now.name), it && now.what === 'papers' ? `: ${it.read + it.skipped} of ${many(it.files, 'document')}` : ''] : [r.packets.waiting ? 'The reading paused.' : 'Everything is read. A few questions wait for you.'];
  const bar = h('div', { class: 'rbar', role: 'img', label: `${Math.round(done * 100)} percent` }, h('i')); bar.firstChild.style.setProperty('width', `${Math.round(done * 100)}%`); // an inline style would be blocked
  return [h('p', 'rhead', now ? h('i', { class: 'beat', 'aria-hidden': 'true' }) : null, h('span', null, head)), r.stage === 'pick' ? null : bar,
    h('p', 'rnote', r.projects.length ? `${full} of ${many(r.projects.length, 'project')} done · ${many(r.saved, 'note')} written${now ? ` · ${who(now.by)}` : ''}` : r.stage === 'looking' ? 'It only reads, and nothing leaves this computer.' : null, now || r.stage === 'looking' ? null : [r.projects.length ? h('br') : null, 'Type ', h('code', null, '/memtry-onboarding'), ' in any connected agent.'])].filter(Boolean);
}

// --- where each project stands: what was left open, and where
const openIn = (n) => (n.files?.uncommitted?.length || 0) + (n.files?.uncommitted?.length ? n.files.more || 0 : 0) + (n.open?.length || 0);
const leftIn = (n) => { const u = n.files?.uncommitted?.length || 0, more = u && n.files.more; return [u ? `${more ? `${u + more}` : u} ${u + (more || 0) === 1 ? 'file' : 'files'} not committed` : '', n.open?.length ? `${n.open.length} still to do` : ''].filter(Boolean).join(', ') || (n.files ? 'Everything is committed' : 'Nothing noted as open'); };
const dots = (n) => { const k = openIn(n); return h('span', { class: 'dots', 'aria-hidden': 'true' }, Array.from({ length: Math.min(k, 7) }, () => h('i')), k > 7 ? '+' : null); };
const lastWord = (n, tag = 'p') => h(tag, { class: 'word' }, h('span', null, n.state?.text ? `${who(n.state.by)} says ` : n.asked?.[0] ? 'Last asked ' : 'Still to do '), n.state?.text || n.asked?.[0] || n.open?.[0]?.text);
const carry = (n, cls = 'btn') => h('button', { class: cls, label: `Copy to continue ${n.name}`, onclick: (e) => { e.stopPropagation(); copy(e.currentTarget, n.copyText, 'Copied, paste it in any agent'); } }, 'Copy to continue');

/** Projects: where the work stands in each, then every place in the brain. Off the first screen, one tap away. */
export async function work(app) {
  const el = h('div', 'page work'), box = h('ol', 'stands'), head = h('h1', null, 'Projects'), lead = p('lead'); let seen = '';
  const draw = (rows) => {
    const busy = rows.filter(openIn).length;
    lead.textContent = !rows.length ? 'Once an agent works in a project, this is where you see how far it got and what is still open.' : busy ? `${busy === 1 ? `${rows.find(openIn).name} has` : `${many(busy, 'project')} have`} something left open. Copy where it stands into any agent to carry on.` : 'Nothing is left open. Copy where a project stands into any agent to carry on.';
    box.replaceChildren(...rows.map((n) => h('li', { class: openIn(n) ? null : 'calm' },
      h('div', null, h('h2', null, n.repo ? h('a', { href: repoAt(n.repo) }, n.name) : n.name, dots(n)), lastWord(n), p('left', h('span', { class: openIn(n) ? 'has' : null }, leftIn(n)), n.agent ? small(`${who(n.agent)}, ${ago(n.at)}`) : null)),
      carry(n, 'btn'))));
  };
  const load = async () => { try { const d = (await api('desk')).desk, k = JSON.stringify(d); if (k === seen) return; seen = k; draw(d); } catch { /* the list below is still right */ } };
  await load();
  const t = app.map.totals, all = [...app.map.repos].sort((x, y) => (y.kind === 'you') - (x.kind === 'you') || y.count - x.count);
  add(el, [h('header', null, head, lead), box,
    t.repeated ? p('note', h('a', { href: '#/settle' }, `${many(t.repeated, 'thing')} you keep repeating`), ` could become ${t.repeated === 1 ? 'a rule' : 'rules'}.`) : null,
    h('section', 'places', h('h2', null, 'Everything in your brain'), p('note', `${words(t.memories)} in ${many(app.map.repos.length - 1, 'place')}.`),
      h('ul', null, all.map((r) => h('li', null, h('div', null, h('a', { href: repoAt(r.slug) }, r.kind === 'you' ? 'You' : r.name), r.private ? h('span', 'kind', 'private') : null, r.borrowed ? h('span', 'kind', 'borrowed') : null, h('p', null, says(r))), small(words(r.count), h('span', null, `used ${ago(r.used || r.updated)}`))))))]);
  return { el, title: 'Projects', ready: () => addEventListener('desk', load), leave: () => removeEventListener('desk', load) };
}
/** The whole baton, on the project's own page. */
function baton(app, n, slug) {
  const u = n.files?.uncommitted || [], c = n.files?.changed || [];
  return h('section', { class: 'baton', label: 'Where it stands' }, h('div', 'bhead', h('h2', null, 'Where it stands'), small(n.agent && `${who(n.agent)}, ${ago(n.at)}`), carry(n, 'btn main')),
    n.state?.text ? h('p', 'state', n.state.text, small(`said by ${who(n.state.by)}, ${ago(n.state.at)}`)) : null,
    h('div', 'parts', n.asked?.length ? h('div', null, h('h3', null, 'Last asked'), h('ul', null, n.asked.map((t) => h('li', null, t)))) : null,
      n.open?.length ? h('div', null, h('h3', null, 'Still to do'), h('ul', 'todo', n.open.map((o) => { const li = h('li', null, h('span', null, o.text), h('button', { class: 'link', label: `Done: ${o.text}`, onclick: () => app.act(memAt(o.id), { action: 'done' }, 'Done. It is off the list.', () => app.redraw()) }, 'Done')); return li; }))) : null,
      n.files ? h('div', null, h('h3', null, u.length ? 'Not committed yet' : 'Files'), h('ul', 'paths', u.map((f) => h('li', null, f)), n.files.more ? h('li', 'soft', `and ${n.files.more} more`) : null, !u.length ? h('li', 'soft', c.length ? `All committed: ${c.join(', ')}` : 'Nothing changed') : null)) : null),
    n.others?.length ? p('note', 'Also here: ', n.others.map((o) => `${who(o.agent)} ${ago(o.at)}${o.asked?.[0] ? `, asked “${o.asked[0]}”` : ''}`).join('; ')) : null);
}

/** How to work on the project, at the top of its page: ten sections, each open to a tap, the empty ones saying what they want. */
function playbook(b, base) {
  const line = (x, note) => h('li', { class: x.gone ? 'lost' : null }, h('p', null, inline(x.text)), small([x.doubt ? h('b', null, x.doubt.replace('NOT TRUE ANY MORE', 'Not true any more').replace(/^./, (c) => c.toUpperCase())) : null, x.doubt ? ' · ' : null, note ? 'a note' : x.by === 'scan' ? x.source : who(x.by), ' · checked ', ago(x.at)]));
  return h('section', { class: 'book', label: 'Playbook' }, h('div', 'bhead', h('h2', null, 'Playbook'), small(`${b.filled} of ${b.sections.length} sections filled`, b.read ? `, read ${ago(b.read)}` : ''), h('a', { href: `${base}/${enc('doc:playbook.md')}`, class: b.read ? null : 'none' }, 'As text')),
    h('div', { class: 'cover', 'aria-hidden': 'true' }, b.sections.map((s) => h('i', s.filled ? 'on' : null))),
    b.away ? p('note', 'Its folders are not on this computer. This is how things were on the one that read them.') : null,
    b.sections.map((s) => { const all = [...s.lines, ...s.notes]; return !all.length ? h('div', 'gap', h('span', null, s.title), h('p', null, s.ask)) : h('details', null, h('summary', null, h('span', null, s.title), h('span', 'peek', all[0].text.replace(/`/g, '')), small(num(all.length))), h('ul', null, s.lines.filter((x) => x.by !== 'scan').map((x) => line(x)), s.notes.map((x) => line(x, true)), s.lines.filter((x) => x.by === 'scan').map((x) => line(x)))); }));
}

/** Which documents an agent read, and why some were left out. */
function documents(d) {
  const say = [`${d.read} of ${many(d.files, 'document')} read`, d.skipped ? `${d.skipped} skipped` : '', d.changed ? `${d.changed} changed since` : '', d.waiting - d.changed > 0 ? `${d.waiting - d.changed} not read yet` : ''].filter(Boolean).join(', ');
  const row = (name, note, cls) => h('li', cls || null, h('span', null, name), small(note));
  return !d.list ? h('p', 'note', say, '.') : h('details', 'papers', h('summary', null, h('span', null, 'Documents'), h('span', 'peek', say)),
    h('ul', null, d.list.map((f) => row(f.rel, f.state === 'read' ? `read ${ago(f.at)}${f.by ? `, ${who(f.by)}` : ''}` : f.state === 'skipped' ? `skipped: ${f.why}` : f.changed ? 'changed since it was read' : 'not read yet', f.state === 'waiting' || f.state === 'later' ? 'wait' : null)), d.left.map((l) => row(`${l.path}${l.n > 1 ? ` (${l.n})` : ''}`, `left out: ${l.why}`, 'leave'))));
}

function inside(app, r, b) {
  const groups = ordered(r), flat = groups.flatMap((g) => [g, ...g.items]), total = flat.length - groups.length;
  const field = h('div', 'field'), box = h('section', { class: 'inside', label: `Inside ${r.name}` });
  const heads = new Map(); let sec = null, i = 0;
  const load = slowly({ append: (x) => field.append(x) }, flat, (x) => {
    if (x.items) { const t = headOf(x, small(x.items.length)); heads.set(x.heading, t); sec = null; return t; }
    const c = memory(app, x, !!r.borrowed); c.classList.add('card'); c.style.setProperty('--w', Math.round(150 + Math.min(260, x.text.length * 2.1)) + 'px'); c.style.setProperty('--d', Math.min(14, i++) * 45 + 'ms'); if (x.text.length < 52) c.classList.add('big'); return c;
  }, 70, box);
  // Three things a glance wants to know: who is here, what it just learnt, what changed today.
  const lately = h('div', { class: 'lately', role: 'status' });
  const fact = (name, ...kids) => h('div', null, h('h3', null, name), kids);
  const glance = async () => {
    if (!box.isConnected && lately.firstChild) return removeEventListener('trail', glance);
    let t; try { t = await api('trail?repo=' + enc(r.slug)); } catch { return; }
    const e = t.events[0], learnt = t.events.find((x) => x.type === 'in' && x.op !== 'remove'), y = t.today, v = t.versions?.n ? t.versions : r.versions;
    lately.replaceChildren(
      fact('Here last', e ? p(null, h('b', null, whoOn(e)), e.type === 'out' ? ` was handed ${many(e.n, 'note')}` : ` ${(DID[e.op] || 'changed a note in').replace(/ (in|out of)$/, '')}`, small(ago(e.at))) : p(null, 'No agent has been here yet.')),
      fact('Just learnt', learnt ? p('clip', learnt.text, small(`${whoOn(learnt)}, ${ago(learnt.at)}`)) : p(null, 'Nothing lately.')),
      fact('Today', p(null, y.learnt + y.changed + y.given ? [y.learnt && `${num(y.learnt)} learnt`, y.changed && `${num(y.changed)} changed`, y.given && `${num(y.given)} handed over`].filter(Boolean).join(', ') : 'Nothing went in or came out.', v?.n ? small(h('a', { href: '#/time?repo=' + enc(r.slug) }, many(v.n, 'version'))) : null)));
  };
  glance(); addEventListener('trail', glance);
  add(box, [
    h('div', 'inhead', h('button', { class: 'back', onclick: () => app.go('') }, icon(BACK, 18), 'Whole brain'),
      h('h1', null, r.kind === 'you' ? 'You' : r.name), h('p', null, says(r)), lately,
      row(h('a', { class: 'pill', href: repoAt(r.slug) }, 'Open its page'), r.borrowed ? h('span', 'tagline', 'Borrowed. Agents only see it when you say so.') : h('button', { class: 'pill write', onclick: () => app.add(r.slug) }, 'Add a memory')),
      groups.length > 1 ? h('nav', { class: 'jumps', label: 'Headings' }, groups.map((g) => h('button', { onclick: () => { if (!heads.has(g.heading)) load.all(); const t = heads.get(g.heading); box.scrollTo({ top: t.offsetTop - 20, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' }); t.focus(still); } }, g.heading || 'Notes', small(g.items.length)))) : null),
    total ? field : p('nothing', 'Nothing here yet. The next agent that works on it will leave the first memory.')]);
  box.addEventListener('scroll', () => b.drift(Math.min(3, box.scrollTop / 1600)), { passive: true });
  return box;
}

// --- Repo
export async function repo(app, { rest: [slug, tab = 'context'] }) {
  const [r, { now: at }] = await Promise.all([api('repo/' + enc(slug)), api('now/' + enc(slug)).catch(() => ({}))]), base = repoAt(slug), files = r.files || [];
  const chats = files.filter((f) => f.type === 'chat'), things = files.filter((f) => f.type !== 'chat'), total = (r.context || []).reduce((n, g) => n + g.items.length, 0);
  const tabs = [['context', 'Memories', total], ['highlights', 'Where things are', things.length], ['chats', 'Chats', chats.length], ['changes', 'Changelog', null], ...(r.docs || []).filter((d) => d !== 'playbook.md').map((d) => ['doc:' + d, d.replace(/\.md$/, ''), null])];
  const body = h('div', 'tabbody'), el = h('div', 'page repo');
  const about = h('p', 'lead', says(r) || 'No description yet.');
  add(el, [
    h('header', null, h('h1', null, r.kind === 'you' ? 'You' : r.name), about,
      p('meta', [r.kind === 'you' ? null : r.kind === 'topic' ? 'Topic' : 'Project', words(total), r.borrowed ? 'borrowed, read only' : null, r.private ? 'private' : null].filter(Boolean).join(' · '),
        r.versions?.n ? [' · ', h('a', { class: 'vers', href: '#/time?repo=' + enc(slug) }, `${many(r.versions.n, 'version')}, last changed ${ago(r.versions.at)} by ${who(r.versions.by)}${r.versions.device ? ` on ${r.versions.device}` : ''}`)] : ` · changed ${ago(r.updated)}`),
      row(r.borrowed ? null : h('button', { class: 'btn main write', onclick: () => app.add(r.slug) }, icon(PLUS, 16), 'Add a memory'), r.borrowed ? null : h('button', { class: 'btn owner', onclick: () => details(app, r) }, 'Edit details'), h('a', { class: 'btn quiet', href: '#/in/' + enc(slug) }, 'See it in the brain'))),
    h('nav', { class: 'tabs', label: 'Parts of this repo' }, tabs.map(([id, name, n]) => h('a', { href: `${base}/${enc(id)}`, 'aria-current': tab === id ? 'page' : null }, name, n ? small(num(n)) : null))), body]);
  let stop = null;
  if (tab === 'context') {
    if (r.playbook) body.before(playbook(r.playbook, base));
    if (r.papers) body.before(documents(r.papers));
    if (at) body.before(baton(app, at, slug));
    const groups = ordered(r);
    if (!groups.length) add(body, p('nothing', 'Nothing here yet. Add the first memory, or let an agent leave one when it works here.'));
    else {
      const flat = groups.flatMap((g) => [g, ...g.items]), sheet = h('div', 'sheetof'), heads = new Map();
      const load = slowly(sheet, flat, (x) => { if (x.items) { const t = headOf(x); heads.set(x.heading, t); return t; } return memory(app, x, !!r.borrowed); });
      stop = load.stop;
      add(body, [groups.length > 1 ? h('nav', { class: 'outline', label: 'Headings' }, groups.map((g) => h('button', { onclick: () => { if (!heads.has(g.heading)) load.all(); const t = heads.get(g.heading); t.scrollIntoView({ block: 'start' }); t.focus(still); } }, g.heading || 'Notes', small(g.items.length)))) : null, sheet]);
    }
  } else if (tab === 'highlights' || tab === 'chats') {
    const l = tab === 'chats' ? chats : things;
    add(body, l.length ? h('ul', 'files', l.map((f) => h('li', { class: f.exists === false ? 'gone' : null },
      h('div', null, picture(r, f), h('div', null, h('p', null, inline(f.what || 'No note')), h('code', null, f.path))), small(f.exists === false ? 'Moved or deleted' : f.when ? `For: ${f.when}` : '', h('span', null, ago(f.at))), h('button', { class: 'link', label: `Copy ${f.path}`, onclick: (e) => copy(e.currentTarget, f.path) }, 'Copy')))) : p('nothing', tab === 'chats' ? `No chats are linked to this yet. ${run('scan')} finds them.` : 'No files, pictures or links noted yet. Agents add them as they work.'));
  } else if (tab === 'changes') add(body, h('div', 'prose', r.changelog.trim() ? markdown(r.changelog) : p('nothing', 'No changes yet.')));
  else { const d = await api(`doc/${enc(slug)}/${enc(tab.slice(4))}`); add(body, h('div', 'prose', markdown(d.text))); }
  return { el, title: r.kind === 'you' ? 'You' : r.name, leave: () => stop?.() };
}
/** Small pictures, made here in the page: one at a time, only when they come into view, and only the small copy is kept. */
let queue = Promise.resolve(); const near = new IntersectionObserver((l) => { for (const e of l) if (e.isIntersecting) { near.unobserve(e.target); queue = queue.then(() => e.target.load?.()).catch(() => {}); } }, { rootMargin: '200px' });
function picture(r, f) {
  if (r.borrowed || f.exists === false || !/\.(png|jpe?g|gif|webp)$/i.test(f.path)) return null;
  const c = h('canvas', { class: 'thumb', width: 176, height: 132, role: 'img', label: f.what || 'Picture' });
  c.load = async () => {
    if (!c.isConnected) return; const a = await call(`thumb/${enc(r.slug)}/${enc(f.id)}`); if (!a.ok) return c.remove();
    let m; try { m = await createImageBitmap(await a.blob()); } catch { return c.remove(); }
    const k = Math.max(c.width / m.width, c.height / m.height), w = m.width * k, y = m.height * k; c.getContext('2d').drawImage(m, (c.width - w) / 2, (c.height - y) / 2, w, y); m.close(); c.classList.add('there');
  };
  near.observe(c); return c;
}
function details(app, r) {
  const name = h('input', { type: 'text', value: r.name, maxlength: 80 }), about = h('textarea', { rows: 3, maxlength: 400, value: r.about || '' }), al = h('input', { type: 'text', value: (r.aliases || []).join(', ') }), shut = h('input', { type: 'checkbox', checked: r.private ? true : null }), note = h('p', { class: 'note', role: 'status' });
  const d = app.sheet('Edit details', h('h2', null, 'Details'), h('label', null, 'Name', name), h('label', null, 'What it is', about), h('label', null, 'Other names you use for it, with commas', al), r.kind === 'you' ? null : h('label', 'tick', shut, h('span', null, 'Private. Agents only hear of it in its own folder, or when you name it.')),
    row(btn('Save', async () => { try { await api('repo/' + enc(r.slug), { name: name.value, about: about.value, aliases: al.value.split(','), private: shut.checked }); d.close(); await app.refresh(); app.toast('Changed.'); app.redraw(); } catch (e) { note.textContent = e.message; } }, 'btn main')), note);
}

// --- You: what every agent knows about the person, and how that knowledge keeps itself up
const PARTS = [['Rules', 'What every agent must do', (m) => m.kind === 'rule'], ['Preferences', 'How you like it', (m) => m.kind === 'preference'], ['Decisions', 'What you have settled', (m) => m.kind === 'decision'], ['Story', 'Where you come from', (m) => m.kind === 'story'], ['Facts', 'Who you are', () => true]];
const listed = (l) => (l.length > 1 ? `${l.slice(0, -1).join(', ')} and ${l.at(-1)}` : l[0] || '');
export async function you(app) {
  const slug = app.map.you, [r, first] = await Promise.all([api('repo/' + enc(slug)), api('growth')]);
  let g = first; const items = r.context.flatMap((x) => x.items).filter((m) => m.kind !== 'dropped'), used = (m) => g.given[m.id]?.n || 0;
  const left = new Set(items), groups = PARTS.map(([id, name, is]) => { const l = [...left].filter(is); l.forEach((m) => left.delete(m)); return { id, name, l: l.sort((a, b) => used(b) - used(a)) }; }).filter((x) => x.l.length).sort((a, b) => (a.id === 'Facts') - (b.id === 'Facts') || 0);
  const said = h('p', 'lead'), feed = h('ol', 'learnt'), seen = new Set();
  const tell = () => { const w = g.week, wait = app.map.totals.inbox + app.map.totals.disputes + app.map.totals.repeated;
    said.replaceChildren(...[`This week it learnt ${many(w.learnt, 'thing')}`, w.corrected ? `, corrected ${num(w.corrected)}` : '', ` and spoke up ${many(w.given, 'time')} so that you didn’t have to. `, wait ? h('a', { href: '#/settle' }, `${many(wait, 'thing')} ${wait === 1 ? 'waits' : 'wait'} for your yes.`) : 'Nothing waits for you.'].filter(Boolean)); };
  const line = (x, fresh) => h('li', { class: fresh ? 'fresh' : null }, h('p', 'src2', h('b', null, who(x.by)), ` ${x.was ? 'corrected' : 'learnt'} `, x.repo === slug ? 'about you' : h('a', { href: repoAt(x.repo) }, x.name), h('time', null, ago(x.at))), x.was ? h('p', 'was', inline(x.was)) : null, h('p', 'say', inline(x.text)));
  const grow = (live) => { for (const x of [...g.learnt].reverse()) { const k = x.commit + x.id; if (seen.has(k)) continue; seen.add(k); feed.prepend(line(x, live)); } while (feed.children.length > 60) feed.lastChild.remove(); };
  tell(); grow(false);
  const again = async () => { try { g = await api('growth'); tell(); grow(true); } catch { /* the next one brings it */ } };
  const one = (m) => { const el = memory(app, m), u = g.given[m.id]; if (u) { const bar = h('i'); bar.style.width = Math.round(14 + 66 * Math.min(1, u.n / top)) + 'px'; el.firstChild.append(h('p', 'usedby', bar, `handed over ${many(u.n, 'time')}, to ${listed(u.by.map(who))}`)); } return el; };
  const top = Math.max(1, ...items.map(used));
  const el = h('div', 'page you', h('header', null, h('h1', null, items.length ? `${words(items.length)} make up you` : 'Your agents don’t know you yet'), said),
    h('div', 'both', h('div', 'portrait', items.length ? groups.map((x) => { const box = h('div'), more = x.l.slice(8); box.append(...x.l.slice(0, 8).map(one)); return h('section', null, h('h2', null, x.name, small(x.l.length)), box, more.length ? btn(`Show the other ${more.length}`, (e) => { const n = more.map(one); box.append(...n); e.currentTarget.remove(); n[0].querySelector('button')?.focus(still); }, 'link') : null); }) : p('nothing', 'Tell any connected agent how you like things done. It lands here.')),
      h('aside', { label: 'What it learnt lately' }, h('h2', null, 'Learning'), p('note', 'Your agents write this while they work. You only read, and say when something is wrong.'), g.learnt.length ? feed : p('nothing', 'Nothing yet. Work with any connected agent and watch this fill.'))));
  return { el, title: 'You', ready: () => addEventListener('grown', again), leave: () => removeEventListener('grown', again) };
}

// --- Search
const reason = (w) => { const t = String([].concat(w || []).join(', ')).replace(/ \(\d+%\)/, '').replace(/(, )?#\p{L}+/gu, ''); return /^you |^says /.test(t) ? t : `matched ${t}`; };
export async function search(app, { q }) {
  const asked = q.get('q') || '', at = q.get('in') || '', here = app.map.repos.find((r) => r.slug === at);
  const input = h('input', { type: 'search', 'data-first': true, value: asked, placeholder: 'Type what you would type to an agent', label: 'What would you ask an agent?', enterkeyhint: 'search', autocomplete: 'off' });
  const pick = h('select', { label: 'Folder the agent is working in', onchange: () => run(true) }, h('option', { value: '' }, 'no folder in particular'), app.map.repos.filter((r) => r.kind === 'project').map((r) => h('option', { value: r.slug }, r.name))); pick.value = here ? at : '';
  const how = h('select', { label: 'How the agent gets it', onchange: () => run(true) }, h('option', { value: '' }, 'by itself, with your prompt'), h('option', { value: '1' }, 'when the agent looks it up')); how.value = q.get('ask') ? '1' : '';
  const out = h('div', { class: 'answer', 'aria-live': 'polite' }); let t, n = 0;
  const run = async (now) => {
    clearTimeout(t); await new Promise((ok) => { t = setTimeout(ok, now ? 0 : 220); });
    const text = input.value.trim(), mine = ++n; history.replaceState(null, '', '#/search' + (text || pick.value ? '?' + new URLSearchParams({ ...(text && { q: text }), ...(pick.value && { in: pick.value }), ...(how.value && { ask: 1 }) }) : ''));
    if (!text) { out.replaceChildren(p('nothing', 'You will see the exact words an agent would be handed, and why each one was picked.')); return; }
    let r; try { const full = pick.value ? await api('repo/' + enc(pick.value)) : null; r = await api('search?' + new URLSearchParams({ q: text, ...(full?.paths?.[0] && { cwd: full.paths[0] }), ...(how.value && { ask: 1 }) })); } catch (e) { r = { error: e.message }; }
    if (mine !== n) return;
    if (r.error) return out.replaceChildren(p('nothing', r.error));
    if (!r.items.length && !r.text) return out.replaceChildren(h('div', 'silent', h('h2', null, 'The agent would get nothing'), h('p', null, how.value ? 'Nothing in your brain fits this. If something should have come up, add it.' : 'On a normal prompt Memtry only speaks up when something clearly fits.'), how.value ? null : btn('Try looking it up', () => { how.value = '1'; run(true); }, 'btn main'), ' ', btn('Add a memory', () => app.add(pick.value))));
    const meter = h('div', { class: 'meter', role: 'img', label: `${r.tokens} of ${r.budget} tokens` }, h('span')); meter.firstChild.style.width = Math.min(100, (r.tokens / r.budget) * 100) + '%';
    out.replaceChildren(
      h('section', null, h('h2', null, 'This is exactly what an agent would get'), h('div', 'spend', meter, h('span', null, h('b', null, num(r.tokens)), ` of ${num(r.budget)} tokens`)), h('pre', { class: 'block', tabindex: 0 }, r.text)),
      h('section', null, h('h2', null, `Why these ${r.items.length === 1 ? 'words' : num(r.items.length)}`), h('ol', 'why', r.items.map((i) => h('li', null, h('p', null, i.memory ? inline(i.memory.text) : 'A line from a note'), small(h('a', { href: repoAt(i.repo) }, i.name), ' · ', reason(i.why), Number.isFinite(i.score) ? h('span', { class: 'score', title: 'Match score' }, i.score.toFixed(1)) : null))))));
  };
  input.addEventListener('input', () => run()); const form = h('form', { onsubmit: (e) => { e.preventDefault(); run(true); }, role: 'search' }, input, p('where', 'working in', pick, 'and handed over', how));
  run(true);
  return { el: h('div', 'page search', h('h1', null, 'What would an agent know?'), form, out), title: 'Search', ready: () => { if (innerWidth > 700) input.focus(); } };
}

// --- To settle
export async function settle(app) {
  const { disputes, inbox, repeated = [] } = await api('settle'), el = h('div', 'page settle');
  const sum = [repeated.length ? `You keep repeating ${many(repeated.length, 'thing')}.` : '', disputes.length ? `${many(disputes.length, 'pair')} of memories ${disputes.length === 1 ? 'disagrees' : 'disagree'}.` : '', inbox.length ? `${many(inbox.length, 'thing')} ${inbox.length === 1 ? 'is' : 'are'} only half sure and ${inbox.length === 1 ? 'needs' : 'need'} your word.` : ''].filter(Boolean).join(' ');
  add(el, h('header', null, h('h1', null, sum ? 'Only you can settle these' : 'Nothing to settle'), p('lead', sum || 'Your brain agrees with itself. When two memories clash, or an agent overhears something it is not sure of, it waits here for you.')));
  const post = (id, body, said, box) => app.act(memAt(id), body, said, () => { const next = box.nextElementSibling; box.remove(); (next?.querySelector('button') || document.querySelector('#main')).focus(still); if (!el.querySelector('.pair,.heard,.again')) app.redraw(); else el.querySelectorAll('section').forEach((s) => { if (!s.querySelector('.pair,.heard,.again')) s.remove(); }); });
  if (repeated.length) add(el, h('section', null, repeated.map((x) => {
    const box = h('article', 'again'), id = enc(x.id), rest = x.times.slice(3), gone = () => { box.remove(); if (!el.querySelector('.pair,.heard,.again')) app.redraw(); };
    const line = (t) => h('li', null, h('time', null, t.at ? dated(t.at) : ''), h('q', null, t.quote), small(who(t.agent)));
    const own = h('textarea', { rows: 2, label: 'The rule, in your words', value: x.text, hidden: true }), all = h('ul', null, x.times.slice(0, 3).map(line));
    return add(box, [h('div', { class: 'times', 'aria-hidden': 'true' }, x.count), h('div', null, p('youve', `You’ve said this ${x.count} times, in ${many(x.chats, 'chat')}`), h('h2', null, x.text), own,
      row(btn(x.repo === app.map.you ? 'Yes, tell every agent' : `Yes, a rule for ${app.name(x.repo)}`, () => app.act('repeated/' + id, { yes: true, ...(!own.hidden && { text: own.value }) }, 'Now it is a rule. You can stop saying it.', gone), 'btn main'), btn('Change the words', (e) => { own.hidden = false; e.currentTarget.remove(); own.focus(); }), btn('No', () => app.act('repeated/' + id, { yes: false }, 'It will not ask again.', gone), 'btn quiet')),
      all, rest.length ? btn(`See all ${x.times.length}`, (e) => { all.append(...rest.map(line)); e.currentTarget.remove(); }, 'link') : null)]);
  })));
  if (disputes.length) add(el, h('section', { label: 'Memories that disagree' }, disputes.map((d) => {
    const box = h('article', 'pair'), [a, b] = [d.a, d.b].sort((x, y) => (x.at < y.at ? -1 : 1));
    const side = (m, when) => h('div', 'claim', small(when), h('p', null, inline(m.text)), small(`${m.src === 'said' ? 'You said it' : m.src === 'guess' ? 'A guess' : 'Seen'}${m.by && m.by !== 'you' ? `, kept by ${who(m.by)}` : ''}, ${ago(m.at)}`), btn(when === 'Earlier' ? 'The earlier one is right' : 'The newer one is right', () => post(m.id, { action: 'settle' }, 'Settled. The other one is in the history.', box)));
    const own = h('textarea', { rows: 2, label: 'Your own version', placeholder: 'Neither? Write how it really is', oninput: () => { send.hidden = !own.value.trim(); } }), send = h('button', { class: 'btn main', hidden: true, onclick: () => post(b.id, { action: 'settle', text: own.value }, 'Settled in your words.', box) }, 'Use my words');
    return add(box, [h('h2', null, h('a', { href: repoAt(d.repo || a.repo) }, app.name(d.repo || a.repo)), small(a.heading)), h('div', 'two', side(a, 'Earlier'), h('span', { class: 'vs', 'aria-hidden': 'true' }, 'or'), side(b, 'Now')), h('div', 'own', own, send, btn('Both are true', () => post(b.id, { action: 'confirm' }, 'Both kept as true.', box), 'btn quiet'))]);
  })));
  if (inbox.length) add(el, h('section', 'inbox', h('h2', null, 'Waiting for your yes'), p('note', 'Heard in passing, or guessed by an agent. No agent uses these until you keep them.'), inbox.map((m) => {
    const box = h('article', 'heard');
    const id = m.id, rest = () => box.replaceChildren(h('div', null, h('p', null, inline(m.text)), small([app.name(m.repo), m.link && String(m.link), ago(m.at)].filter(Boolean).join(' · '))),
      row(btn('Keep', () => post(id, { action: 'confirm' }, 'Kept. Every agent knows it now.', box)), btn('Fix', fix), btn('Drop', () => post(id, { action: 'forget' }, 'Dropped.', box), 'btn quiet')));
    const fix = () => { const t = h('textarea', { rows: 2, label: 'Fix the words', value: m.text }); box.replaceChildren(t, row(btn('Keep this', () => post(id, { action: 'confirm', text: t.value }, 'Kept, in your words.', box), 'btn main'), btn('Leave it', rest))); t.focus(); };
    rest(); return box;
  })));
  return { el, title: 'To settle' };
}

// --- Time
const timeTabs = (on) => h('nav', { class: 'tabs', label: 'Two ways to look' }, [['', 'Versions'], ['/sessions', 'By session']].map(([p, n]) => h('a', { href: '#/time' + p, 'aria-current': on === p ? 'page' : null }, n)));
function whose(app, page, repo) { const pick = h('select', { label: 'Which repo', onchange: () => app.go('time' + page + (pick.value ? '?repo=' + enc(pick.value) : '')) }, h('option', { value: '' }, 'everything'), app.map.repos.map((r) => h('option', { value: r.slug }, r.kind === 'you' ? 'You' : r.name))); pick.value = repo; return p('where', 'Showing ', pick); }
async function sessions(app, q) {
  const repo = q.get('repo') || '', { sessions: list } = await api('receipts' + (repo ? '?repo=' + enc(repo) : '')), el = h('div', 'page time');
  const item = (m, saved) => {
    const gone = m.gone || m.op === 'remove', li = h('li', { class: gone ? 'gone' : null }), text = h('p', null, inline(m.text)), done = (said) => () => { li.className = 'gone'; li.replaceChildren(text, small(said)); };
    const tag = saved && m.op !== 'add' ? { edit: 'changed', remove: 'taken out' }[m.op] : m.times > 1 ? `given ${m.times} times` : '';
    const fix = () => {
      const t = h('textarea', { rows: 2, label: 'What is right?', placeholder: 'What is right? Leave it empty to take it out', oninput: () => { go.textContent = t.value.trim() ? 'Put it right' : 'Take it out'; } });
      const go = btn('Take it out', () => { const v = t.value.trim(); app.act('wrong/' + enc(m.id), v ? { text: v } : {}, v ? 'Put right, for every agent.' : 'Taken out. No agent gets it again.', done(v ? `Now says: ${v}` : 'Taken out')); }, 'btn main');
      li.replaceChildren(text, t, row(go, btn('Leave it', () => { rest(); li.querySelector('button').focus(); }))); t.focus();
    };
    const rest = () => li.replaceChildren(text, small([app.name(m.repo), tag].filter(Boolean).join(', '), gone && !saved ? '. No longer in the brain' : ''), gone ? '' : h('button', { class: 'wrong', label: `Wrong: ${m.text.slice(0, 80)}`, onclick: fix }, 'Wrong'));
    rest(); return li;
  };
  add(el, [h('header', null, h('h1', null, 'What each session was given'), whose(app, '/sessions', repo)), timeTabs('/sessions'), list.length ? list.map((s, i) => h('details', { class: 'sess', open: i === 0 }, h('summary', null, h('b', null, who(s.agent)), s.repo && [' in ', h('b', null, s.name || app.name(s.repo))], h('span', null, `${ago(s.last || s.at)}${s.session ? '' : ', that whole day'}`), small(`${s.given.length} given, ${s.saved.length} saved, ${num(s.tokens)} tokens`)),
    h('div', 'ledger', h('div', null, h('h3', null, 'Given to the agent'), s.given.length ? h('ul', null, s.given.map((m) => item(m))) : p('note', 'Nothing fitted, so Memtry stayed quiet.')), h('div', null, h('h3', null, 'Saved from it'), s.saved.length ? h('ul', null, s.saved.map((m) => item(m, true))) : p('note', 'Nothing was saved.')))))
    : p('nothing', 'No sessions yet. After an agent works with your brain, you can check here what it was told.')]);
  return { el, title: 'Sessions' };
}
export async function time(app, { q, rest }) {
  if (rest[0] === 'sessions') return sessions(app, q);
  const repo = q.get('repo') || '', el = h('div', 'page time'), list = h('div', 'days'); let last = null, day = '', box = null;
  const more = btn('Show older changes', () => load());
  const item = (c) => {
    const slugs = [].concat(c.repos || c.repo || []), out = h('div', { class: 'diff', hidden: true });
    const b = h('button', { class: 'change', 'aria-expanded': 'false', onclick: async () => {
      const open = out.hidden; out.hidden = !open; b.setAttribute('aria-expanded', open); if (!open || out.firstChild) return;
      try {
        const d = await api('diff/' + enc(c.id)), notes = (c.items || []).filter((i) => i.id && !i.file);
        out.replaceChildren(...[...d.files.flatMap((f) => [d.files.length > 1 || f.name !== 'context.md' ? p('file', `${app.name(f.repo) || ''} ${f.name}`) : null, ...pairUp(f.lines)]),
          h('div', 'row back2', btn('Undo this change', () => app.act('undo/' + enc(c.id), {}, 'Undone.', () => app.redraw())),
            slugs.slice(0, 3).map((s) => btn(`Bring ${app.name(s)} back to this point`, () => sure(app, `Bring ${app.name(s)} back to how it was on ${stamp(c.at)}?`, `Every change made to ${app.name(s)} after that is taken back in one step. That step is in the history too, so it can be undone.`, 'Yes, bring it back', { path: 'restore/' + enc(c.id), body: { repo: s, sure: true }, said: `${app.name(s)} is back to how it was on ${stamp(c.at)}.` }))),
            notes.length === 1 ? btn('Earlier versions of this note', () => noteHistory(app, notes[0])) : null),
          notes.length > 1 ? h('ul', 'notes', notes.map((i) => h('li', null, h('span', null, i.text), btn('Earlier versions', () => noteHistory(app, i), 'link')))) : null].filter(Boolean));
      } catch (e) { out.replaceChildren(p('note', e.message)); }
    } }, h('time', { datetime: c.at }, new Date(c.at).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })), h('span', 'what', h('b', null, who(c.by)), c.device ? ` on ${c.device}` : '', ` ${verb(c)} `, h('b', null, slugs.length > 3 ? `${slugs.length} places` : slugs.map((s) => app.name(s)).join(', ') || 'the brain'), c.why && !/^(saved|start)$/.test(c.why) ? h('i', null, c.why) : null, c.items?.[0]?.text ? h('span', 'bit', c.items[0].text) : null));
    return h('div', 'moment', b, out);
  };
  const VERB = { add: ['saved', 'in'], edit: ['edited', 'in'], remove: ['removed', 'from'] };
  const verb = (c) => { const n = c.count || c.items?.length || 0, ops = new Set((c.items || []).map((i) => i.op)), [did, where] = VERB[[...ops][0]] || []; return !n || ops.size !== 1 || !did ? (n > 1 ? `made ${n} changes in` : 'changed') : `${did} ${n > 1 ? `${n} things` : 'this'} ${where}`; };
  const lead = p('lead');
  async function load() {
    const { commits, versions: v } = await api('log?' + new URLSearchParams({ ...(repo && { repo }), ...(last && { before: last }) }));
    if (v?.n) lead.replaceChildren(h('b', null, many(v.n, 'version')), ` of ${repo ? app.name(repo) : 'your brain'} since ${dated(v.since)}. Last changed ${ago(v.at)} by ${who(v.by)}${v.device ? ` on ${v.device}` : ''}. Every one can be looked at, undone, or brought back.`);
    else lead.textContent = 'Every change is kept as a version: who made it, when, and what it read before and after.';
    for (const c of commits) {
      const d = new Date(c.at), k = d.toDateString();
      if (k !== day) { day = k; const n = Math.round((new Date().setHours(0, 0, 0, 0) - new Date(c.at).setHours(0, 0, 0, 0)) / 864e5); list.append(h('section', null, h('h2', null, n === 0 ? 'Today' : n === 1 ? 'Yesterday' : d.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', ...(d.getFullYear() !== new Date().getFullYear() && { year: 'numeric' }) })), box = h('div'))); }
      box.append(item(c)); last = c.id;
    }
    more.hidden = commits.length < 60; if (!last) list.replaceChildren(p('nothing', 'No changes yet. Everything that is ever added, edited or forgotten will be listed here, with a way back.'));
  }
  await load();
  return { el: add(el, [h('header', null, h('h1', null, 'History'), lead, whose(app, '', repo)), timeTabs(''), list, more]), title: 'History' };
}
const stamp = (t) => { const d = new Date(t); return Number.isNaN(+d) ? 'that day' : `${dated(t)}, ${d.toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' })}`; };
/** Nothing is brought back without a clear yes. */
function sure(app, title, what, yes, { path, body, said }) {
  const note = h('p', { class: 'note', role: 'status' });
  const d = app.sheet(title, h('h2', null, title), p(null, what), row(btn(yes, async (e) => { e.currentTarget.disabled = true; const r = await app.act(path, body, said, () => app.redraw()); if (r) d.close(); else { note.textContent = 'Nothing was changed.'; e.target.disabled = false; } }, 'btn main'), btn('Leave it', () => d.close())), note);
}
/** Every wording one note has had, with the way back to each. */
async function noteHistory(app, i) {
  const box = h('ol', 'versions'), d = app.sheet('Versions of this note', h('h2', null, 'Versions of this note'), p('note', 'Newest first. Bringing one back is a new change, so nothing is lost.'), box);
  d.classList.add('wide');
  try {
    const { versions: l } = await api('note/' + enc(i.id));
    box.replaceChildren(...(l.length ? l : [{ at: '', by: '', op: 'add', text: i.text, commit: '' }]).map((v, k) => {
      const li = h('li', { class: v.op === 'remove' ? 'gone' : null }, h('p', 'src2', h('b', null, who(v.by)), v.device ? ` on ${v.device}` : '', ` ${{ add: 'wrote it', edit: 'changed it', remove: 'took it out' }[v.op] || 'changed it'}`, h('time', null, v.at ? stamp(v.at) : '')), h('p', 'say', inline(v.text)));
      if (k === 0 && v.op !== 'remove') li.append(small('This is how it reads now.'));
      else if (v.op !== 'remove' && v.commit) { const b = btn('Bring this version back', () => { b.replaceWith(row(btn('Yes, bring it back', async () => { const r = await app.act('restore/' + enc(v.commit), { note: i.id, sure: true }, 'The note reads that way again.', () => app.redraw()); if (r) d.close(); }, 'btn main'), btn('Leave it', () => d.close()))); }, 'link'); li.append(b); }
      return li;
    }));
  } catch (e) { box.replaceChildren(h('li', null, p('note', e.message))); }
}
/** Puts an old line beside its new one and marks only the words that differ. */
function pairUp(lines) {
  const out = [], clean = (t) => t.replace(/<!--.*?-->/g, '').replace(/^\s*[-*]\s+/, '').trim(), put = (s, kids) => out.push(h('p', { class: s === '+' ? 'new' : s === '-' ? 'old' : 'same' }, s === ' ' ? null : h('span', 'vh', s === '+' ? 'Added: ' : 'Removed: '), kids));
  lines = lines.filter(([, t]) => !/^\s*#/.test(t));
  for (let i = 0; i < lines.length; i++) {
    const [s, t] = lines[i], n = lines[i + 1], a = clean(t); if (!a) continue;
    if (s === '-' && n?.[0] === '+' && lines[i + 2]?.[0] !== '+') {
      const x = a.split(/(\s+)/), y = clean(n[1]).split(/(\s+)/); let p = 0, e = 0;
      while (p < x.length && x[p] === y[p]) p++; while (e < x.length - p && e < y.length - p && x[x.length - 1 - e] === y[y.length - 1 - e]) e++;
      if (p + e > 1) { const mark = (w) => [w.slice(0, p).join(''), h('mark', null, w.slice(p, w.length - e).join('')), w.slice(w.length - e).join('')]; put('-', mark(x)); put('+', mark(y)); i++; continue; }
    }
    put(s, a);
  }
  return out.length ? out : [p('note', 'Only the order or a small mark changed.')];
}

// --- Agents
export async function agents(app) {
  const [{ agents: list }, s] = await Promise.all([api('agents'), api('stats')]), on = list.filter((a) => a.connected).length, el = h('div', 'page agents');
  const change = async (a, action) => {
    if (action === 'connect') {
      let plan; try { plan = (await api('plan/' + enc(a.id))).plan; } catch (e) { return app.toast(e.message); }
      const d = app.sheet(`Connect ${a.name}`, h('h2', null, `Connect ${a.name}`), p('note', 'This is what will change:'), h('pre', { class: 'block', tabindex: 0 }, plan), p('note', [[/tools/, 'The tools let it search your brain.'], [/instructions/, 'The instructions say when to.'], [/hooks/, 'Hooks hand it the right notes without being asked.'], [/command/, 'The command helps you fill the brain.']].filter(([w]) => w.test(plan)).map((x) => x[1]).join(' ')), row(btn('Connect', () => { d.close(); send(a, 'connect'); }, 'btn main'), btn('Not now', () => d.close())));
    } else send(a, 'disconnect');
  };
  const send = async (a, action) => { try { await api('agent/' + enc(a.id), { action }); await app.refresh(); app.toast(action === 'connect' ? `${a.name} is connected. ${a.note || 'Restart it once.'}` : `${a.name} is disconnected and its settings are back as they were.`, action === 'connect' ? null : { label: 'Connect again', run: () => send(a, 'connect') }); app.redraw(); } catch (e) { app.toast(e.message); } };
  const span = Array.from({ length: 28 }, (_, i) => { const t = new Date(Date.now() - (27 - i) * 864e5); return t.toLocaleDateString('sv'); }), top = Math.max(1, ...Object.values(s.days));
  const days = (a) => { const v = span.map((d) => s.days[`${a.id} ${d}`] || 0), sum = v.reduce((x, y) => x + y, 0); return h('figure', null, h('div', { class: 'bars', role: 'img', label: `Given something ${many(sum, 'time')} in 28 days` }, v.map((n, i) => { const b = h('span', { title: `${dated(span[i])}: ${n}`, class: n ? null : 'zero' }); b.style.height = n ? Math.max(8, (n / top) * 100) + '%' : '2px'; return b; })), h('figcaption', null, h('span', null, `given ${many(sum, 'time')} in 28 days`), h('span', null, a.seen ? `last ${ago(a.seen)}` : 'not used yet'))); };
  const have = list.filter((a) => a.installed || a.connected), not = list.filter((a) => !a.installed && !a.connected);
  add(el, [h('header', null, h('h1', null, on ? `${many(on, 'agent')} ${on === 1 ? 'shares' : 'share'} this brain` : 'No agent is connected yet'), p('lead', on ? 'Tell one of them something and the others know it too.' : 'Connect one, and it starts using your brain from its next session.')), agentTabs(app, 'agents'),
    h('ul', 'cords', have.map((a) => h('li', null, h('div', null, h('h2', null, a.name), a.connected ? [h('p', { class: 'how' + (a.auto ? ' auto' : '') }, a.auto ? 'Remembers by itself' : 'Needs one step'), a.auto ? null : p('note', stepFor(a)), Object.values(a.parts).includes(false) ? p('note', 'A part of it is missing. ', btn('Connect it again', () => change(a, 'connect'), 'link')) : null] : p('note', 'Not connected')),
      a.connected ? days(a) : null, h('button', { class: a.connected ? 'btn quiet' : 'btn', onclick: () => change(a, a.connected ? 'disconnect' : 'connect') }, a.connected ? 'Disconnect' : 'Connect')))),
    have.length ? null : p('nothing', 'No agents were found on this computer.'),
    not.length ? p('note', `Not found on this computer: ${not.map((a) => a.name).join(', ')}.`) : null, s.memories ? measured(s) : null]);
  return { el, title: 'Agents' };
}

/** The one step, in words that start with what to do. */
const stepFor = (a) => ({ trust: (a.note || '').replace(/^One step by hand: ?/, '').replace(/^./, (c) => c.toUpperCase()), start: 'It gets a short brief when a chat starts. Later in the same chat, say “check Memtry”.' })[a.recall] || 'It has the tools and looks things up when it thinks of it. To be sure, say “check Memtry”.';

// --- what was measured, under the agents
function measured(s) {
  const each = s.recalls ? Math.round(s.given / s.recalls) : 0, B = (t) => h('b', null, t), split = (o, name) => Object.entries(o).sort((a, b) => b[1] - a[1]).map(([k, n]) => `${name(k)} ${num(n)}`).join(', ');
  const fact = (say, how, extra) => h('div', null, p('fact', say), extra, p('note', how));
  const share = () => { const w = h('div', { class: 'share', role: 'img', label: `${each} of ${s.size} tokens` }, h('span')); w.firstChild.style.width = Math.max(0.4, Math.min(100, (each / s.size) * 100)) + '%'; return w; };
  return h('section', 'measured', h('h2', null, 'Measured on this computer'), h('div', 'facts',
    fact(['Your brain holds ', B(words(s.memories)), '.'], `Counted just now. ${split(s.bySrc, (k) => ({ said: 'You said', seen: 'seen in files and chats', guess: 'guessed by an agent' })[k] || k)}.`),
    s.recalls ? fact(['Agents were given something ', B(many(s.recalls, 'time')), s.quiet ? [' and ', B(num(s.quiet)), ' times nothing, because nothing fitted.'] : '.'], `From Memtry’s own log${s.since ? `, which starts ${ago(s.since)}` : ''}.${s.ms != null ? ` The middle one took ${num(s.ms)} ms, not counting the start of the program.` : ''}`) : null,
    each ? fact(['Each time it was about ', B(`${num(each)} tokens`), each < s.size ? ` of the ${num(s.size)} in the whole brain.` : '.'], 'An average, worked out from the length of the text. It can be off by about a tenth.', share()) : null));
}

// --- Other devices on the same network: closed until the person opens it, and every device waits for a yes
const agentTabs = (app, on) => (app.map.me?.role === 'owner' ? h('nav', { class: 'tabs', label: 'Where the agents are' }, [['agents', 'On this computer'], ['devices', 'Other devices']].map(([to, n]) => h('a', { href: '#/' + to, 'aria-current': on === to ? 'page' : null }, n))) : null);
const spaced = (code) => String(code).replace(/(\d{3})(?=\d)/g, '$1 ');
function qrCode(text) {
  const q = qr(text); if (!q) return null;
  const k = 6, pad = 4, c = h('canvas', { class: 'qr', width: (q.size + pad * 2) * k, height: (q.size + pad * 2) * k, role: 'img', label: `QR code for ${text}` }), g = c.getContext('2d');
  g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.fillStyle = '#000';
  for (let y = 0; y < q.size; y++) for (let x = 0; x < q.size; x++) if (q.dark(x, y)) g.fillRect((x + pad) * k, (y + pad) * k, k, k);
  return c;
}
export async function devices(app) {
  if (app.map.me?.role !== 'owner') return lost();
  const el = h('div', 'page devices'), body = h('div', 'devbody'); let made = null;
  const act = async (path, b, said) => { try { const s = await api(path, b); if (s.made) made = s.made; if (said) app.toast(said); draw(s); return s; } catch (e) { app.toast(e.message); return null; } };
  const block = (text) => h('div', 'entry', h('pre', { class: 'block', tabindex: 0 }, text), btn('Copy', (e) => copy(e.currentTarget, text), 'link'));
  const draw = (s) => {
    if (!s.available) return body.replaceChildren(p('nothing', 'Other devices need the view that runs by itself. Type this in the terminal, then open the brain again:'), p(null, cmd(run('view on'))));
    if (!s.lan.on) return body.replaceChildren(h('section', 'closed', h('h2', null, 'Closed. Only this computer can see the brain.'),
      p('lead2', 'When you open it, devices on the same Wi-Fi or cable can ask to come in. Each one shows a code, and nothing is shown to it until you say yes here. The connection is encrypted with a certificate this computer makes for itself. Your secrets in the vault are never sent to any device.'),
      row(btn('Open it to this network', () => act('lan', { on: true }, 'Open to this network. Each device still waits for your yes.'), 'btn main'))));
    if (!s.share) return body.replaceChildren(p('nothing', 'This computer is on no private network right now, so there is nobody to open it to. It opens by itself once Wi-Fi or a cable is back.'), row(btn('Close it', () => act('lan', { on: false }, 'Closed. Every device has to ask again next time.'))));
    const name = h('input', { type: 'text', maxlength: 40, placeholder: 'Its name, for example: Asha’s laptop', label: 'A name for that computer' });
    body.replaceChildren(...[
      s.pending.length ? h('section', { class: 'asking', label: 'Devices that ask to come in' }, s.pending.map((x) => h('article', null,
        h('div', null, h('h2', null, `${x.name} wants access`), p('code', spaced(x.code)), small(`Check that the device shows this code. It asked ${ago(x.at)} from ${x.ip}.`)),
        row(btn('Let it look', () => act('device/' + enc(x.id), { action: 'approve', role: 'view' }, `${x.name} may look.`), 'btn'), btn('Let it look and use', () => act('device/' + enc(x.id), { action: 'approve', role: 'use' }, `${x.name} may look, and agents on it may use the brain.`), 'btn main'), btn('No', () => act('device/' + enc(x.id), { action: 'deny' }, 'Turned away.'), 'btn quiet'))))) : null,
      h('section', 'handout', h('div', 'scan', qrCode(s.share.link), h('div', null, h('h2', null, 'To look, on a phone or another computer'), p(null, 'Point the camera at the code, or open this address in a browser on the same network:'), cmd(s.share.link),
        p('note', `The browser warns once that it does not know this computer’s certificate, because the computer made it itself. To be sure nobody sits in between, compare the SHA-256 the browser shows with this one: ${s.share.fingerprint.match(/.{4}/g).join(' ')}`))),
      h('div', null, h('h2', null, 'So agents on another computer use this brain'), p(null, 'On a computer that has Memtry, type this. It checks the certificate by itself, then asks you here for a yes:'), cmd(s.share.use),
        h('details', null, h('summary', null, 'That computer has no Memtry'), p('note', 'Make it a key of its own. The entry for each agent is shown once, here, with the key in it.'), h('div', 'row', name, btn('Make its entry', () => name.value.trim() && act('devices', { name: name.value, role: 'use' }, 'Made. Copy the entry now: it is not shown again.'))),
          made ? h('div', 'made', p('note', `For ${made.device.name}. Paste the one that fits its agent:`), made.entries.map((x) => [h('h3', null, `${x.agent} · ${x.where}`), block(x.text)]), p('note', s.share.note)) : null))),
      h('section', 'known', h('h2', null, s.devices.length ? `${many(s.devices.length, 'device')} let in` : 'No device is let in yet'),
        s.devices.length ? h('ul', null, s.devices.map((x) => h('li', null, h('div', null, h('b', null, x.name), small(x.role === 'use' ? 'May look, and its agents may use the brain' : 'May look only')), small(x.seen ? `last here ${ago(x.seen)}${x.ip ? `, from ${x.ip}` : ''}` : 'not used yet'), btn('Remove', () => act('device/' + enc(x.id), { action: 'revoke' }, `${x.name} is out. Its key no longer works.`), 'link')))) : p('note', 'A device that asks shows up here at once.'),
        row(s.devices.length > 1 ? btn('Remove all', () => act('devices', { action: 'revoke-all' }, 'All devices are out.')) : null, btn('Close it to the network', () => { made = null; act('lan', { on: false }, 'Closed. Every device has to ask again next time.'); })))].filter(Boolean));
  };
  const load = async () => { try { draw(await api('devices')); } catch (e) { body.replaceChildren(p('nothing', e.message)); } };
  await load();
  add(el, [h('header', null, h('h1', null, 'Other devices'), p('lead', 'Your phone or another computer on the same network can look at this brain, and agents there can use it. The brain stays here, in one place.')), agentTabs(app, 'devices'), body]);
  return { el, title: 'Other devices', ready: () => addEventListener('devices', load), leave: () => removeEventListener('devices', load) };
}
/** What a device sees before it is let in: it asks, shows a code, and waits. */
export function pair() {
  const ua = navigator.userAgent, guess = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android phone' : /Mac/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows computer' : 'Computer';
  const name = h('input', { type: 'text', maxlength: 40, value: guess, label: 'A name for this device' }), note = h('p', { class: 'note', role: 'status' }), el = h('div', 'page pair');
  const post = async (path, b) => { const r = await call(path, b), j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.error || 'That did not work. Try once more.'); return j; };
  const start = () => el.replaceChildren(h('h1', null, 'Ask to see this brain'), p('lead', 'This is somebody’s Memtry. Give this device a name they will know, and they get asked whether to let it in.'), h('div', 'row', name, btn('Ask', ask, 'btn main')), note);
  const ask = async () => {
    let j; try { j = await post('pair', { name: name.value }); } catch (e) { note.textContent = e.message; return; }
    el.replaceChildren(h('h1', null, 'Waiting for a yes'), p('lead', 'The computer the brain lives on now shows that this device wants in. It should show the same code:'), p('code', spaced(j.code)), p('note', `The request runs out after ${j.minutes} minutes.`));
    for (;;) {
      await new Promise((ok) => { setTimeout(ok, 2000); });
      let w; try { w = await post('pair/wait', { id: j.id }); } catch { continue; }
      if (w.status === 'waiting') continue;
      if (w.status === 'approved') { hold(w.token); location.reload(); return; }
      note.textContent = w.status === 'denied' ? 'The owner said no.' : 'That took too long. Ask again.'; start(); return;
    }
  };
  start(); return el;
}

export async function lost() { return { el: h('div', 'page', h('h1', null, 'There is nothing at this address'), p('lead', h('a', { href: '#/' }, 'Back to your brain'))), title: 'Not found' }; }
