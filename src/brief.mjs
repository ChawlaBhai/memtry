// Everything a fresh agent needs for one project, in one answer; and how much of it is there.
import * as store from './store.mjs';
import { doubt, guards, has, remarks, read as readBook, refresh, sayDoubt, SECTIONS, source, tells, writeAll } from './playbook.mjs';
import { sayOutdated } from './outdated.mjs';
import { unsure } from './pairs.mjs';
import { aboutOf, essentials, harmless, lineOf, projectSays } from './recall.mjs';
import { baton, isFresh, isOpen, progress } from './now.mjs';
import { estimate } from './text.mjs';
import { coverage, drift } from './reading.mjs';

const DAY = 864e5;
// Which section a plain note belongs to: the one most of its words speak of.
const FITS = [
  ['owner', /\b(?:only (?:he|she|the person|the owner|you) can|needs? (?:his|her|their|the owner's) (?:login|otp|password|account|yes|phone)|must (?:log ?in|sign ?in) (?:himself|herself|themselves)|otp)\b/i],
  ['support', /\b(?:refund(?:s|ed)?|support (?:mail|email|address|inbox|page)|complain\w*|customer (?:writes|asks)|delete (?:an? )?account)\b/i],
  ['secrets', /\b(?:keystore|key ?chain|signing key|api keys?|secrets?|passwords?|credentials|\.env)\b/i],
  ['data', /\b(?:database|migrations?|backups?|bucket|postgres|sqlite|supabase|neon|\bD1\b|schema)\b/i],
  ['commands', /[`'"](?:[A-Z_]+=\S+ )?(?:cd|npm|npx|node|git|\.\/gradlew|python3?|vercel|wrangler)\b|\b(?:deploys? (?:is|with|by|from|goes)|npm run|vercel (?:deploy|link)|wrangler (?:deploy|pages)|to put \S+ (?:live|online)|tests? (?:are|is|run)|to (?:build|deploy|release|publish))\b/i],
  ['switches', /\b(?:switch|flag|toggle|set to (?:true|false|on|off)|is (?:switched |turned )?(?:off|on) (?:until|by default|now))\b|\b[A-Z]{3,}(?:_[A-Z]+)* ?(?:=|is) ?(?:true|false|0|1)\b/],
  ['live', /\b(?:is live|went live|live (?:at|on|since|version)|in production|deployed|published|served (?:by|from)|hosted|play store|app store|version \d)\b|https?:\/\//i],
  ['work', /\b(?:worktree|branch|checked out|newest (?:code|work)|working copy|remote)\b/i],
];
const fits = (t) => FITS.map(([k, re]) => [k, t.match(new RegExp(re, `${re.flags}g`))?.length ?? 0]).reduce((a, b) => (b[1] > a[1] ? b : a), ['', 0])[0];
const thin = (x) => x.by === 'scan' && (/^Version in the code|^Browser extension version|^(?:[\w .-]+: )?(?:Last commits|Branch `|The address users write to)/.test(x.text)); // true, but not an answer to what the section asks

/**
 * One project, looked at again right now.
 * → {repo, book, sections:[{key, title, ask, lines:[line + {doubt, source}], notes:[memory], filled, score, checked}], rules, decisions, open, facts, score, empty:[titles], beaten, away}
 */
export async function look(slug, { fresh = true, later } = {}) {
  const r = store.repo(slug);
  if (!r) throw store.fail(`There is no repo called "${slug}".`, 404);
  if (!has(r)) return null;
  const book = fresh && !store.origin.device ? await refresh(slug, { later }) : readBook(slug); // another device gets what is written, and starts nothing here
  return shape(slug, r, book);
}
function shape(slug, r, book) {
  const kept = store.brainIndex().find((s) => s.slug === slug), seg = { ...kept, items: [...kept.items.filter((x) => x.y !== 'p'), ...book.lines.map((x) => ({ y: 'p', id: x.id, t: x.text, k: x.sec, b: x.by, a: x.at, f: x.from }))] }; // the lines as just read, written down or not
  const mem = essentials(seg), open = seg.items.filter((x) => x.y === 'm' && isOpen(x) && isFresh(x)), said = progress(slug), here = r.paths;
  const rules = mem.filter((x) => x.k === 'rule'), decisions = mem.filter((x) => x.k === 'decision'), rest = mem.filter((x) => !rules.includes(x) && !decisions.includes(x) && !isOpen(x) && x.k !== 'story');
  const byHand = rest.filter((x) => x.b !== 'scan'), place = new Map(byHand.map((x) => [x.id, x.k === 'preference' ? '' : fits(x.t)]));
  const sections = SECTIONS.map((s) => {
    const lines = book.lines.filter((x) => x.sec === s.key).map((x) => ({ ...x, doubt: doubt(x, book, here), source: source(x), against: x.by === 'scan' ? '' : projectSays(seg, { id: x.id, t: x.text }), pair: x.by === 'scan' ? '' : unsure(seg, { id: x.id, t: x.text }), remark: remarks(x.text, seg.items) })).sort((a, b) => (a.by === 'scan') - (b.by === 'scan'));
    const notes = s.key === 'rules' ? rules : s.key === 'now' ? open : byHand.filter((x) => place.get(x.id) === s.key);
    const good = lines.filter((x) => !x.doubt?.gone && !thin(x)), filled = good.length > 0 || notes.length > 0 || s.key === 'now' && !!said;
    const newest = [...good.map((x) => x.at), ...notes.map((x) => x.a), s.key === 'now' && said ? said.at.slice(0, 10) : ''].sort().at(-1) || '';
    const checked = filled && !!newest && Date.now() - Date.parse(newest) < 31 * DAY, whole = filled && !lines.some((x) => x.doubt?.gone);
    return { key: s.key, title: s.title, ask: s.ask, lines, notes, filled, checked, whole, score: (filled ? 4 : 0) + (checked ? 1 : 0) + (whole ? 1 : 0) };
  });
  const { asks, points } = stuck(sections, essentials(seg).filter((x) => x.d || projectSays(seg, x)).length + sections.flatMap((s) => s.lines).filter((x) => x.against || x.pair).length, !!book.away);
  const placed = new Set(sections.flatMap((s) => s.notes.map((x) => x.id)));
  return { repo: r, seg, book, sections, rules, decisions, open, said, facts: byHand.filter((x) => !placed.has(x.id)), scanned: rest.filter((x) => x.b === 'scan'), score: sections.reduce((n, s) => n + s.score, 0) + points, asks, lost: book.lost ?? [], stood: !!book.stood, shut: !!book.shut, empty: sections.filter((s) => !s.filled), beaten: book.beaten ?? [], away: !!book.away };
}

/**
 * Where a fresh agent would still get stuck, whatever the sections hold: can it test, can it ship, does it know of the files a
 * fresh copy lacks, do the lines agree. Ten points each; nothing for a project whose commands nobody knows.
 */
function stuck(sections, odd, elsewhere) { // elsewhere: read on another computer, so what was only there is not here
  const by = (k) => sections.find((s) => s.key === k), cmd = by('commands'), sound = (s) => s.lines.filter((x) => !x.doubt?.gone), asks = [];
  if (!cmd.filled) return { asks: ['how to run, test and release it'], points: 0 };
  // Building a release or being told what stops a build is not yet knowing how it goes out
  const ways = [...sound(cmd).filter((x) => x.by !== 'scan' || !/ stops when: | not in git, |^(?:[\w .-]+: )?(?:Android build tasks|Words for a new version|Needs Node)/.test(x.text)).map((x) => x.text), ...cmd.notes.map((x) => x.t)], more = [...by('live').lines, ...by('rules').lines].filter((x) => x.by !== 'scan').map((x) => x.text).concat(by('live').notes.map((x) => x.t));
  const none = (re) => cmd.lines.some((x) => x.by !== 'scan' && /^(?:none|nothing)\b/i.test(x.text) && re.test(x.text)), noShip = none(/\b(?:build|deploy|release|publish|ship|online)\b/i); // a book has nothing to build, and somebody said so
  if (!noShip && !none(/\btests?\b/i) && !tells(ways, 'test')) asks.push('how it is tested');
  if (!noShip && !tells([...ways, ...more.filter((t) => /`/.test(t))], 'deploy')) asks.push('how a new version is put online or released');
  const lines = sections.flatMap((s) => s.lines), away = lines.filter((x) => x.by === 'scan' && ['work', 'secrets'].includes(x.sec) && (/ not in git, .*(?:It is|They are) not on this computer|, not on this computer, named in/.test(x.text) || elsewhere && /, only on the computer this was read on/.test(x.text))).map((x) => /`([^`]+)`/.exec(x.text)?.[1]).filter(Boolean);
  if (away.length) asks.push(`where ${away.slice(0, 3).map((a) => `\`${a}\``).join(', ')} ${away.length === 1 ? 'is' : 'are'}: needed, not in git, not on this computer`);
  const stand = lines.some((x) => / is a stand-in: /.test(x.text)) && !lines.some((x) => ['data', 'live'].includes(x.sec) && x.by !== 'scan') && !lines.some((x) => / not in git, .*It is in /.test(x.text)) && !by('data').notes.length;
  if (stand) asks.push('the real names behind the stand-ins in its config');
  if (odd) asks.push(`which is right: ${odd} ${odd === 1 ? 'note does' : 'notes do'} not fit with the project or with another note`);
  const ok = (...l) => 10 * l.filter(Boolean).length;
  return { asks, points: ok(!asks.some((a) => /tested$/.test(a)), !asks.some((a) => /released$/.test(a)), !away.length && !stand, !odd) };
}

/** The sections nobody has filled yet, without looking at the project: [{key, title, ask}] */
export function gaps(slug) {
  const r = store.repo(slug);
  return has(r) && r.kind === 'project' ? shape(slug, r, readBook(slug)).empty.map(({ key, title, ask }) => ({ key, title, ask })) : [];
}

const lineWith = (quiet) => (x) => `- ${x.against ? `(${sayOutdated(harmless(x.against))}) ` : ''}${x.doubt?.gone ? `(${sayDoubt(x.doubt)}) ` : ''}${harmless(x.text)} [${x.id}${x.by === 'scan' ? '' : `; ${harmless(x.by)}`}${x.doubt && !x.doubt.gone && !(x.doubt.away && quiet) ? `; ${sayDoubt(x.doubt)}` : ''}${x.pair && !x.against ? `; may not fit with ${x.pair}, ask if both are true` : ''}${x.remark ? `; ${x.remark}` : ''}]`;
/** The whole answer as text. max: tokens; what does not fit is counted, never cut in silence. */
export async function briefing(slug, { max = 7500, cwd } = {}) {
  const v = await look(slug);
  if (!v) return null;
  const lineFor = lineWith(v.stood || v.away), r = v.repo, out = [], // all of it as it was: said once, at the top
    seg = v.seg, days = [...new Set(v.sections.flatMap((s) => s.lines.map((x) => x.at)))].sort();
  let used = 0, spent = 0; // spent: what counts against the limit; rules, what only the owner can do and support are given whole
  const say = (l, free) => { const n = estimate(l) + 1; used += n; if (!free) spent += n; out.push(l); };
  const all = `or all of it in a terminal: memtry brief ${slug} --budget 30000`;
  const some = (l, upto, more) => { let left = 0; for (const t of l) if (spent + estimate(t) > upto) left++; else say(t); if (left) say(more(left)); };
  // A description from a readme that is out of date, or that stood in some other folder, does not say what it is now
  const papers = v.book.lines.filter((x) => x.by === 'scan' && /(?:^|: )Read first: /.test(x.text)), dusty = /^readme/i.test(r.aboutFrom ?? '') && papers.length > 0 && !papers.some((x) => x.text.split(/[ ,]+/).includes(r.aboutFrom));
  say(`# ${harmless(r.name)}${r.about && !dusty ? `: ${aboutOf(r, 400)}` : ''}`);
  const built = v.scanned.find((x) => / is built with /.test(x.t)); if (built) say(harmless(built.t));
  say(`What is known: ${v.score} of 100, no promise that it works. ${v.empty.length ? `Nothing is known yet about: ${v.empty.map((s) => s.title.toLowerCase()).join(', ')}. Find out or ask before you rely on a guess, then save it with remember {repo, section, text}.` : 'Every section holds something.'}`);
  if (v.asks.length) say(`Not known, so ask or find out first: ${v.asks.join('; ')}.`);
  const gone = v.lost.map((l) => `\`${l.dir}\` ${l.shut ? "can't be opened from here" : 'is not here'}`).join(', '), last = v.lost.length ? v.book.lines.filter((x) => x.by === 'scan').map((x) => x.at).sort().at(-1) : '';
  if (v.lost.length && !v.away) say(`The folder this was read from, ${gone}: its lines stand as they were${v.stood && last ? ` on ${last}` : ', each with its date'}. Don't build from another copy instead.`);
  if (v.stood && !v.away) { if (!v.lost.length) say(v.shut ? "Its folder can't be opened from here, so nothing was read again." : 'Its main folder is not here, and what is here is something else, so nothing was read.'); }
  else if (v.book.read) say(`Read from the project's own files ${v.away ? `on another computer, ${v.book.read.slice(0, 10)}. Its folders are not on this one: get the code from the remote below first` : 'just now, unless a line says otherwise'}.`);
  else if (!r.paths.length) say('No folder is known for it, so only what was written down is here.');
  const cov = coverage(slug); if (cov?.read) { const l = v.away ? [] : drift(slug), wait = cov.waiting + cov.later - cov.changed; say(`An agent read ${cov.read} of its ${cov.files} documents.${wait > 0 ? ` ${wait} were not read yet.` : ''}${l.length ? ` Changed since, so look there yourself: ${l.slice(0, 5).map(harmless).join(', ')}${l.length > 5 ? ` and ${l.length - 5} more` : ''}.` : ''}`); }
  const note = (x) => lineOf(x, seg, false);
  const about = store.brainIndex().find((s) => s.slug === 'you'), names = [r.name, ...r.aliases].map((n) => n.toLowerCase()).filter((n) => n.length > 2);
  const mine = about ? essentials(about) : [], wide = mine.filter((x) => ['rule', 'decision'].includes(x.k) && names.some((n) => new RegExp(`(?<![\\p{L}\\p{N}])${n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?![\\p{L}\\p{N}])`, 'iu').test(x.t))), watch = guards(mine).filter((x) => !wide.includes(x));
  // First what stands guard, then the commands it guards
  const whole = (k, more = []) => { const s = v.sections.find((x) => x.key === k); if (!s.filled && !s.lines.length && !more.length) return; say(`\n## ${s.title}`, true); for (const t of [...s.notes.map(note), ...s.lines.map(lineFor), ...more]) say(t, true); };
  whole('rules', watch.length ? ['For every project of the person:', ...watch.map((x) => lineOf(x, about, false))] : []);
  whole('owner');
  for (const s of v.sections) {
    if (['rules', 'owner', 'support', 'now'].includes(s.key)) continue;
    if (!s.filled && !s.lines.length) continue;
    say(`\n## ${s.title}`);
    some([...s.lines.filter((x) => x.by !== 'scan').map(lineFor), ...s.notes.map(note), ...s.lines.filter((x) => x.by === 'scan').map(lineFor)], s.key === 'commands' ? max * 0.62 : max * 0.74, (n) => `(${n} more under ${s.title}: brain {show:"file", name:"${slug}/playbook.md"}, ${all})`);
  }
  whole('support');
  const nw = v.sections.find((s) => s.key === 'now');
  if (wide.length) { say('\n## Said about it elsewhere'); some(wide.map((x) => lineOf(x, about, false)), max * 0.92, (n) => `(${n} more: recall, ${all})`); }
  say('\n## Now');
  const b = baton(cwd, { repo: slug, full: true });
  some([...(b?.lines ?? []), ...nw.lines.map(lineFor), ...v.open.filter((x) => !b?.open.includes(x.id)).map(note)], max * 0.98, (n) => `(${n} more: ${all})`);
  if (v.decisions.length) { say('\n## Decided'); some(v.decisions.map(note), max * 1.12, (n) => `(${n} more decisions: recall {repo:"${slug}", query:"decided"}, ${all})`); }
  const gone4 = seg.items.filter((x) => x.y === 'm' && x.k === 'dropped' && x.s !== 'guess'); // or the next agent proposes it again
  if (gone4.length) { say('\n## Tried or considered, and dropped'); some(gone4.map(note), max * 1.2, (n) => `(${n} more: recall {repo:"${slug}", query:"dropped"}, ${all})`); }
  if (v.facts.length) { say('\n## Also known'); some(v.facts.map(note), max * 1.25, (n) => `(${n} more notes: recall {repo:"${slug}"}, ${all})`); }
  if (v.beaten.length) say(`\nThe files say something else in ${v.beaten.length} ${v.beaten.length === 1 ? 'place' : 'places'}. What was written by hand is given above. The files: ${v.beaten.slice(0, 4).map((x) => `"${harmless(x.text.slice(0, 160))}"`).join('; ')}`);
  return { text: out.join('\n'), score: v.score, asks: v.asks, empty: v.empty.map((s) => s.title), tokens: used, days };
}

/** The same for the view. fresh: the page of this computer's owner, so the project is looked at again. */
export async function page(slug, { fresh = false } = {}) {
  const v = await look(slug, { fresh });
  return v && { score: v.score, asks: v.asks, filled: v.sections.filter((s) => s.filled).length, read: v.book.read || null, away: v.away, sections: v.sections.map((s) => ({
    key: s.key, title: s.title, ask: s.ask, filled: s.filled,
    lines: s.lines.map((x) => ({ id: x.id, text: x.text, by: x.by, at: x.at, source: x.source, doubt: x.against ? sayOutdated(x.against).replace(/^\S/, (c) => c.toUpperCase()) : sayDoubt(x.doubt), gone: !!x.doubt?.gone })),
    notes: s.notes.map((x) => ({ id: x.id, text: x.t, by: x.b, at: x.a, ...(projectSays(v.seg, x) ? { doubt: sayOutdated(projectSays(v.seg, x)) } : {}) })),
  })) };
}

/** memtry check: how deep the brain goes, per repo. The same files give the same number. */
export async function check(slug) {
  const list = slug ? [slug] : store.repos().filter((r) => has(r) && r.kind === 'project' && (r.paths.length || r.count || r.docs?.includes('playbook.md') || store.readDoc(r.slug, 'playbook.md') !== null)).map((r) => r.slug), out = [], later = [];
  for (const s of list) { const v = await look(s, { later }); if (v) out.push({ slug: s, name: v.repo.name, score: v.score, asks: v.asks, away: v.away, sections: v.sections.map(({ key, title, ask, score, filled, checked, whole, lines, notes }) => ({ key, title, ask, score, filled, checked, whole, lines: lines.length, notes: notes.length, gone: lines.filter((x) => x.doubt?.gone).map((x) => ({ id: x.id, text: x.text, why: x.doubt.gone })) })), beaten: v.beaten }); }
  writeAll(later);
  return out.sort((a, b) => b.score - a.score);
}
