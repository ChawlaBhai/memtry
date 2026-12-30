// Older words about how things stand ("not pushed yet", "2.9 is live") beside what was just read from the project itself.
// The project wins; the older words are marked, and the person is asked once.
const UNPUSHED = /\bnot (?:yet |been |even )*pushed\b|\b(?:is|are|was|were|has|have)(?:n't| not)\b[^.;]{0,20}\bpushed\b|\bnothing (?:is |was |has been )?pushed\b|\bunpushed\b|\bnever (?:been )?pushed\b/i;
const CONDITION = /^[^.;]{0,30}\b(?:without|unless|until (?:he|she|they|the owner|somebody)|before (?:he|she|they|the owner))\b/i;
const V = '(\\d+\\.\\d+(?:\\.\\d+)*)';
const STANDS = [new RegExp(`(?:\\b|\\bv)${V}\\b[^.;,]{0,40}?\\b(?:is|are|stays|still)\\b[^;.]{0,30}?\\b(?:live|current|latest|newest|published|installed|out)\\b`, 'gi'), new RegExp(`\\b(?:live|current|latest|newest)\\b(?: (?:version|release|one|build|is|at|on|now))*:? v?${V}\\b`, 'gi'), new RegExp(`(?:\\b|\\bv)${V} until \\d`, 'gi'), new RegExp(`\\bversion in the code[^:]{0,30}: v?${V}\\b`, 'gi')];
const OTHERS = /\b(?:node|npm|java|jdk|kotlin|gradle|python|android|ios|macos|swift|xcode|react|next|vite|astro|blender|chrome|postgres|sdk|agp|api|php|ruby|go|rust|wrangler)(?:\.js)? (?:version )?v?$/i;
const newer = (a, b) => { const [x, y] = [a, b].map((v) => v.split('.').map(Number)); for (let i = 0; i < Math.max(x.length, y.length); i++) if ((x[i] ?? 0) !== (y[i] ?? 0)) return (x[i] ?? 0) > (y[i] ?? 0); return false; };
const at = (l) => /version in the code[^:]*: v?(\d+(?:\.\d+)+)/i.exec(l.text)?.[1];
const DB = /\b(?:database|D1)\b[^.;:]{0,16}?[`" ]([a-z][a-z0-9]*[-_][\w-]+)|[`"]?\b([a-z][a-z0-9]*[-_][\w-]+)[`"]? (?:D1 )?database\b/gi;

/** lines: what the scan just read; notes: [{id, text, kind?}] by people and agents → [{a: the older note, b: the line of the scan}] */
export function outdated(lines, notes) {
  const push = lines.filter((l) => l.sec === 'now' && /\bBranch `/.test(l.text)), vers = lines.filter((l) => l.sec === 'live' && at(l)), dbs = lines.filter((l) => l.sec === 'data' && /Cloudflare D1 database \S+ \(as/.test(l.text)), out = [];
  const level = (l) => /every commit is on a remote/.test(l.text), names = dbs.map((l) => /Cloudflare D1 database (\S+)/.exec(l.text)[1].toLowerCase());
  for (const n of notes) {
    if (['rule', 'preference', 'story', 'dropped'].includes(n.kind)) continue;
    const u = UNPUSHED.exec(n.text);
    if (u && push.length && !CONDITION.test(n.text.slice(u.index + u[0].length))) {
      const named = [...n.text.matchAll(/\bbranch(?:es)? `?([\w./-]+)`?|`([\w./-]+)` branch\b/g)].map((m) => m[1] ?? m[2]).filter((x) => !/^(?:is|was|has|and|of|on|in|not|that|which)$/.test(x)), near = push.filter((l) => !named.length || named.some((b) => l.text.includes(`\`${b}\``)));
      const name = (l) => (/^([\w .-]+): Branch/.exec(l.text)?.[1] ?? '').toLowerCase().split(/[ ._-]+/).filter((w) => w && n.text.toLowerCase().includes(w)).length;
      near.sort((x, y) => name(y) - name(x));
      if (near.length && near.every(level)) { out.push({ a: n, b: near[0] }); continue; }
    }
    const said = STANDS.flatMap((re) => [...n.text.matchAll(re)]).filter((m) => !OTHERS.test(n.text.slice(0, m.index + m[0].indexOf(m[1])))).map((m) => m[1]);
    const now = said.length && vers.find((l) => said.every((v) => newer(at(l), v) && +at(l).split('.')[0] - +v.split('.')[0] <= 1));
    if (now && !vers.some((l) => said.includes(at(l)))) { out.push({ a: n, b: now }); continue; }
    const db = [...n.text.matchAll(DB)].map((m) => (m[1] ?? m[2]).toLowerCase()), i = db.length && !db.some((d) => names.includes(d)) ? names.findIndex((x) => db.some((d) => x !== d && x.split(/[-_]/)[0] === d.split(/[-_]/)[0])) : -1;
    if (i >= 0) out.push({ a: n, b: dbs[i] });
  }
  return out;
}
/** The words that stand before such a note. A version in the code need not be the one that is live. */
export const sayOutdated = (line) => `${/version in the code/i.test(line) ? 'MAY BE ' : ''}OUT OF DATE, the project itself says: "${line.length > 170 ? `${line.slice(0, 167)}...` : line}"`;

/* ---------- a plan that was carried out ---------- */

const has = (t, v) => new RegExp(`(?<![\\d.])${v.replace(/\./g, '\\.')}(?!\\.?\\d)`).test(t);
const NOTYET = /\b(?:not|never|until|unless|will|should|next|then|to be|waits?|before|once|if|when|needs?|only|failed|wants?|plans?)\b|n't\b/i;
const DOES = [
  { plan: /\b(?:put|install)\b/i, done: /\b(?:installed|put)\b.*\bon\b|\b(?:is|runs) (?:now )?on\b/i, on: (t) => [...t.matchAll(/\b(?=\w*\d)[a-z]+\d\w*\b|\b(?:iphone|ipad|mac|phone|watch|emulator)\b/gi)].map((m) => m[0].toLowerCase()), must: true },
  { plan: /\b(?:deploy|release|publish|ship|upload)\b/i, done: /\b(?:released|published|deployed|shipped|uploaded|went live|is live)\b/i, on: (t) => [...t.matchAll(/\b(?:play|app store|npm|web|site|website|android|ios|mac|windows|cloudflare|vercel|github|test|staging|friends?)\b/gi)].map((m) => m[0].toLowerCase().replace('website', 'site')) },
];
/** "Next: put 1.4 on the P30" beside a later "1.4 was installed on the P30". Both must name the same version and the same place. lines: [{id, text, at, plan}] → [{a: the plan, b: what says it is done}] */
export function carriedOut(lines) {
  const out = [];
  for (const a of lines) {
    if (!a.plan && !/^next\b/i.test(a.text)) continue;
    const c = a.text.split(/;|\.(?!\d)/)[0], v = [...c.matchAll(new RegExp(`(?<![\\w.])v?${V}(?!\\w)`, 'g'))].map((m) => m[1]), d = v.length === 1 && !/\b(?:done|finished|already|again)\b/i.test(c) && DOES.find((x) => x.plan.test(c)); if (!d) continue;
    const on = d.on(c); if (d.must && !on.length) continue;
    for (const b of lines) {
      if (b === a || b.plan || /^next\b/i.test(b.text) || !(b.at && a.at) || b.at < a.at) continue;
      const hit = b.text.split(/;|\.(?!\d)|, (?:but|and not) /).some((s) => { const w = d.on(s), first = new RegExp(`(?<![\\w.])v?${V}(?!\\w)`).exec(s)?.[1]; return first === v[0] && has(s, v[0]) && d.done.test(s) && !NOTYET.test(s) && (d.must ? on.every((x) => w.includes(x)) : on.length === w.length && on.every((x) => w.includes(x))); });
      if (hit) { out.push({ a, b }); break; }
    }
  }
  return out;
}
