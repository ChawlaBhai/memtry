// What an agent really ran: a deploy, a push, a migration, a version bump. Only from Claude Code's chat file, because only
// there every command stands beside its own result. A line is written when the command ended by itself, in the foreground and
// without an error, and nothing in it could have hidden one. When in doubt, nothing is written.
import path from 'node:path';
import * as store from './store.mjs';
import { repoAt } from './recall.mjs';
import { ran } from './playbook.mjs';
import { mask } from './text.mjs';

/** [{op, text}]: the pieces of a shell line and what stands before each. null when it can't be read for sure. */
function pieces(cmd) {
  const out = []; let q = '', cur = '', op = '';
  if (/<<|\$\(|`/.test(cmd.replace(/'[^']*'/g, ''))) return null; // a text inside a command, or a command inside a command
  const cut = (next) => { if (cur.trim()) out.push({ op, text: cur.trim() }); cur = ''; op = next; };
  cmd = cmd.replace(/\\\r?\n/g, ' ');
  for (let i = 0; i < cmd.length; i++) {
    const c = cmd[i], d = cmd[i + 1];
    if (q) { cur += c; if (c === '\\' && q === '"') cur += cmd[++i] ?? ''; else if (c === q) q = ''; continue; }
    if (c === '\\') { cur += c + (cmd[++i] ?? ''); continue; }
    if (c === '"' || c === "'") { q = c; cur += c; continue; }
    if (c === '#' && (!cur || /\s$/.test(cur))) { while (i + 1 < cmd.length && cmd[i + 1] !== '\n') i++; continue; }
    if (c === '&' && d === '&') { cut('&&'); i++; } else if (c === '|') { cut(d === '|' ? '||' : '|'); if (d === '|' || d === '&') i++; }
    else if (c === '&' && (cur.endsWith('>') || d === '>')) cur += c;
    else if (c === '&') { cut('&'); if (!cmd.slice(i + 1).trim()) out.push({ op: '&', text: '' }); }
    else if (c === ';' || c === '\n') cut(';');
    else if (c === '(' || c === '{' && /\s/.test(d ?? '')) return null;
    else cur += c;
  }
  if (q) return null;
  cut('');
  return out;
}
const WRAP = /^(?:[A-Za-z_][A-Za-z0-9_]*=(?:"[^"]*"|'[^']*'|\[hidden:[^\]]*\]|\S*)\s+|(?:time|nice|command|exec|env)\s+|\S*\/heavy\s+|heavy\s+)/;
const LEAD = /^(?:(?:npx|bunx|pnpx)\s+(?:(?:-y|--yes)\s+)?|(?:pnpm dlx|yarn dlx|npm exec)\s+(?:--\s+)?)/;
const IDLE = /(?:^|\s)(?:--dry-run|--dryrun|--help|-h|--local|--check|--delete|-d)(?=\s|=|$)/;
const KINDS = [
  ['push', 'now', 'Last push', /^git\s+(?:-C\s+\S+\s+)?push\b(?!.*\s:\S)(?!.*\s-n\b)/],
  ['migrate', 'now', 'Last migration', /^wrangler\s+d1\s+migrations\s+apply\b.*\s--remote\b|^prisma\s+migrate\s+deploy\b|^supabase\s+db\s+push\b|^drizzle-kit\s+(?:migrate|push)\b|^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:db[:_-])?migrat\w*(?:[:_-]\w+)*(?=\s|$)/],
  ['version', 'now', 'Version raised', /^(?:npm|pnpm|yarn)\s+version\s+(?!--)\S+/],
  ['deploy', 'live', 'Last deploy', /^vercel\b(?=.*\s--prod\b)|^wrangler\s+(?:pages\s+)?(?:deploy|publish)\b|^netlify\s+deploy\b(?=.*\s(?:--prod|-p)\b)|^firebase\s+deploy\b|^fly(?:ctl)?\s+deploy\b|^(?:npm|pnpm|yarn)\s+publish\b|^gh\s+release\s+create\b|^(?:npm|pnpm|yarn|bun)\s+(?:run\s+)?(?:deploy|release|publish)(?:[:_-][\w:-]+)?(?=\s|$)|^eas\s+(?:submit|update)\b/],
];
/** A quick look, before a row is read at all. */
export const WORTH = /push|deploy|publish|release|migrat|version|vercel/;
/** What a command that ended well did: [{sec, key, label, cmd, dir}] */
export function did(cmd, cwd) {
  const l = pieces(String(cmd ?? '')); if (!l?.length) return [];
  const strict = /^set\s+-\w*e/.test(l[0].text), piped = strict && /pipefail/.test(l[0].text), out = [];
  // The result speaks for the last chain of && only: what stood before a ; may have failed without anybody hearing of it
  let from = 0; if (!strict) l.forEach((p, i) => { if (p.op === ';') from = i; });
  let dir = cwd;
  for (const [i, p] of l.entries()) {
    const cd = /^cd\s+("[^"]+"|'[^']+'|\S+)$/.exec(p.text);
    if (cd) { const to = cd[1].replace(/^["']|["']$/g, ''); if (/\$|^-$/.test(to)) return []; dir = path.resolve(dir || '/', store.expand(to)); continue; }
    if (i < from) continue;
    if (['||', '&'].includes(p.op) || p.op === '|' && !piped) return [];
    let t = p.text.replace(/\s+(?:\d?>>?|&>)\s*(?:&\d|\S+)/g, ''); while (WRAP.test(t)) t = t.replace(WRAP, '');
    const shown = t; while (LEAD.test(t)) t = t.replace(LEAD, '');
    if (IDLE.test(t)) continue;
    const at = /^git\s+-C\s+("[^"]+"|'[^']+'|\S+)/.exec(t)?.[1]?.replace(/^["']|["']$/g, '') ?? /\s--(?:prefix|cwd)[= ](\S+)/.exec(t)?.[1];
    for (const [kind, sec, label, re] of KINDS) if (re.test(t)) { out.push({ sec, label, cmd: shown, key: kind === 'deploy' ? `deploy ${t.slice(0, 80)}` : kind, dir: at ? path.resolve(dir || '/', store.expand(at)) : dir }); break; }
  }
  return out;
}

const two = (n) => String(n).padStart(2, '0');
const stamp = (iso) => { const d = new Date(iso || Date.now()), x = Number.isNaN(+d) ? new Date() : d; return `${x.getFullYear()}-${two(x.getMonth() + 1)}-${two(x.getDate())} ${two(x.getHours())}:${two(x.getMinutes())}`; };
/** Follows the rows of one chat. open: commands still waiting for their result, kept from one look to the next. */
export function follow(open = {}) {
  const rows = [];
  return {
    open,
    row(r) {
      const c = r?.message?.content; if (!Array.isArray(c) || r.isSidechain) return;
      for (const x of c) {
        if (x?.type === 'tool_use' && x.name === 'Bash' && !x.input?.run_in_background && did(x.input?.command, r.cwd).length) open[x.id] = { c: mask(String(x.input.command)).slice(0, 2000), d: r.cwd };
        const u = x?.type === 'tool_result' && Object.hasOwn(open, x.tool_use_id) && open[x.tool_use_id]; if (!u) continue;
        delete open[x.tool_use_id];
        const t = r.toolUseResult;
        if (x.is_error || !t || typeof t !== 'object' || t.interrupted || t.backgroundTaskId || t.hiddenRunFailure || t.timedOutAfterMs || t.returnCodeInterpretation || t.exitMeaning) continue;
        for (const w of did(u.c, u.d)) rows.push({ ...w, at: r.timestamp });
      }
    },
    /** Put them into the playbooks they belong to. */
    keep(agent) {
      const by = new Map();
      for (const w of rows) { const slug = repoAt(w.dir); if (slug && slug !== 'you') (by.get(slug) ?? by.set(slug, []).get(slug)).push(w); }
      for (const [slug, l] of by) {
        const seen = new Map(l.map((w) => [w.key, w]));
        ran(slug, [...seen.values()].map((w) => ({ sec: w.sec, key: w.key, text: `${w.label}: \`${w.cmd.replace(/`/g, "'").slice(0, 300)}\`, ${stamp(w.at)}, in \`${w.dir.replace(process.env.HOME ?? '\0', '~')}\`. It ended without an error` })), agent);
      }
      return by.size;
    },
  };
}
