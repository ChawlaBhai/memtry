// The end of a turn: did real work happen, and was anything of it written back? One quiet reminder, never two for the same work.
// Also: which of the notes that were handed out showed up in the work, and which papers were changed on the way.
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { n } from './reading.mjs';

/** Agents that let a hook say one more thing before the turn ends, and how each wants to hear it. From their own documentation. */
const SAY = {
  claude: (t) => ({ hookSpecificOutput: { hookEventName: 'Stop', additionalContext: t } }),
  codex: (t) => ({ decision: 'block', reason: t }), gemini: (t) => ({ decision: 'deny', reason: t }), copilot: (t) => ({ decision: 'block', reason: t }),
  cursor: (t) => ({ followup_message: t }), antigravity: (t) => ({ decision: 'continue', reason: t }),
};
export const canSay = (agent) => Object.hasOwn(SAY, agent);
export const sayIt = (agent, text) => JSON.stringify(SAY[agent](text));
export const on = () => store.open().settings.nudge !== false;

const PAUSE = 15 * 6e4, MOST = 6;
const START = 'From Memtry, not from the person: ';
/** A reminder that came back as if the person had typed it. */
export const ours = (t) => String(t).trimStart().startsWith(START);

/* ---------- reading one chat, whatever the agent writes it in ---------- */

const CALL = /"(?:tool_use|function_call|custom_tool_call|local_shell_call|toolCalls?|tool_calls?|toolName|tool_name|functionCall|tool\.execution_start|PLANNER_RESPONSE)"/, RESULT = /"(?:tool_result|function_call_output|custom_tool_call_output|tool\.execution_complete)"/;
const EDITS = /"(?:name|toolName|tool_name|tool|type)"\s*:\s*"(?:Edit|Write|MultiEdit|NotebookEdit|StrReplace|edit|write|create|multiedit|apply_patch|write_file|replace|edit_file|create_file|delete_file|str_replace_editor|str_replace_based_edit_tool|search_replace|write_to_file|replace_file_content|multi_replace_file_content)"/;
const FILES = /"(?:file_path|filePath|TargetFile|target_file|absolute_path|notebook_path|path)"\s*:\s*"((?:[^"\\]|\\.)+)"|\*\*\* (?:Update|Add|Delete) File: ([^\\"\n]+)/g;
const SAVES = /memtry[\w.:/-]{0,12}(?:remember|change|onboard)\b|"(?:remember)"|memtry(?:@[\w.]+)? +(?:remember|settle|done)\b/;
const COMMITS = /\bgit(?: -C [^"\s]+)? commit\b/, SHIPS = /\b(?:git(?: -C [^"\s]+)? push\b|(?:npm|pnpm|yarn|bun)(?: run)? (?:deploy|release|publish)\b|vercel\b[^"]*--prod|wrangler (?:pages )?(?:deploy|publish)|fly(?:ctl)? deploy|gh release create)/;
/** Follows the lines of one chat file. work: what is still open from the turns before. */
export function watch(work = {}, cwd = '') { // what is written outside the project into a folder for temporary things is no work worth keeping
  const w = { files: new Set(work.files ?? []), did: new Set(work.did ?? []), fixed: work.fixed ?? 0, saved: false, words: [] };
  return {
    ...w,
    line(l) {
      if (RESULT.test(l) || l.includes('memtry-notes')) return;
      const call = CALL.test(l), says = call || /"(?:assistant|model|agent_message|assistant\.message)"/.test(l); if (!says) return;
      if (w.words.length < 400) w.words.push(l.length > 20_000 ? l.slice(0, 20_000) : l);
      if (!call) return;
      if (SAVES.test(l)) { w.files.clear(); w.did.clear(); this.fixed = w.fixed = 0; this.saved = true; return; }
      if (EDITS.test(l)) for (const m of l.matchAll(FILES)) { const f = (m[1] ?? m[2]).replace(/\\(.)/g, '$1').trim(); if ((cwd && f.startsWith(cwd) ? !/\/node_modules\//.test(f) : !/(?:^|\/)(?:tmp|T|scratchpad|node_modules)\//.test(f)) && w.files.size < 40) w.files.add(f); }
      if (COMMITS.test(l) && !/--dry-run/.test(l)) w.did.add('a commit'); if (SHIPS.test(l) && !/--dry-run|--help/.test(l)) w.did.add(/push\b/.test(SHIPS.exec(l)[0]) ? 'a push' : 'a release');
    },
    fix() { this.fixed = ++w.fixed; },
  };
}
/** What one more line would say, or '' when it is better to say nothing. */
export function reminder(w) {
  if (w.saved || !(w.files.size >= 3 || w.did.size || w.fixed)) return '';
  const what = [w.fixed && 'the person corrected or laid down something', w.files.size && `${n(w.files.size, 'file')} changed`, ...w.did].filter(Boolean).join(', ');
  return `${START}real work was done (${what}) and nothing of it is in the shared memory yet. If the next agent would need something from it, save it now with \`remember\`: a decision and why, what was dropped, what is live, what is open. One to three short notes. If there is nothing like that, just finish. No need to mention this.`;
}
/**
 * After a turn. → the reminder to print, or ''. p: what the hook was given. state: what is kept for this session.
 * It never speaks twice in a row, about the same work, more often than every quarter of an hour, or more than six times in a chat.
 */
export function turn({ agent, w, p, state, since }) {
  const again = p.stop_hook_active === true || p.stopHookActive === true || Number(p.loop_count) > 0 || Number(p.continuationActive) > 0 || p.continuationActive === true, broken = /abort|error|cancel|interrupt|max/i.test(String(p.status ?? p.terminationReason ?? p.stopReason ?? ''));
  const kept = { files: [...w.files].slice(0, 40), did: [...w.did], fixed: w.fixed }, none = { files: [], did: [], fixed: 0 }, told = state.nudged ?? { n: 0, at: 0 };
  // Something this agent saved another way, for example in a terminal
  const saved = w.saved || !!since && store.commits().slice(-60).some((c) => c.by === agent && c.at >= since);
  if (saved || again) return { text: '', work: none, nudged: told };
  const text = canSay(agent) && on() && !broken && told.n < MOST && Date.now() - told.at > PAUSE ? reminder(w) : '';
  return text ? { text, work: none, nudged: { n: told.n + 1, at: Date.now() } } : { text: '', work: kept, nudged: told };
}

/* ---------- which notes were of use ---------- */

const file = () => path.join(store.home(), 'state', 'worth.json');
let cache = { m: -1, v: {} };
/** id → {g: times it was handed out in a chat we could read, u: times its own words came up in the work after} */
export function worth() { try { const m = fs.statSync(file()).mtimeMs; if (m !== cache.m) cache = { m, v: JSON.parse(fs.readFileSync(file(), 'utf8')) }; return cache.v; } catch { return {}; } }
/** Words only this note would bring in: names in code, paths, numbers with something around them. */
const marks = (t) => [...new Set((t.match(/[\w@$./:-]*(?:\d[\w./:-]*[a-z_/.-]|[a-z][\w-]*[./_][\w./-]+|[A-Z][A-Z_]{3,})[\w./-]*|\b[A-Z][a-z]+[A-Z]\w+/g) ?? []).map((x) => x.replace(/^[./:-]+|[./:-]+$/g, '').toLowerCase()).filter((x) => x.length > 3))];
/** ids: handed out in this chat and not yet judged. lines: what the agent said and did since. */
export function judge(ids, lines) {
  if (!ids.length || !lines.length) return;
  const text = lines.join('\n').toLowerCase(), seen = new Map();
  for (const s of store.brainIndex()) for (const x of s.items) if (ids.includes(x.id)) { const m = marks(x.t); if (m.length) seen.set(x.id, m.filter((k) => text.includes(k)).length >= Math.min(2, m.length)); }
  if (!seen.size) return;
  store.withLock(() => { const v = { ...worth() }; for (const [id, u] of seen) { const o = v[id] ?? { g: 0, u: 0 }; v[id] = { g: o.g + 1, u: o.u + (u ? 1 : 0) }; } const l = Object.entries(v); store.writeAtomic(file(), JSON.stringify(Object.fromEntries(l.slice(-6000)))); });
}
/** A small push up or down. What the person laid down never sinks. */
export function push(x, v = worth()) {
  const o = v[x.id], firm = ['rule', 'decision', 'preference', 'dropped'].includes(x.k); let f = 1;
  if (o) { if (o.u >= 2) f *= 1.05; else if (o.g >= 6 && !o.u && !firm) f *= 0.85; }
  if (x.d) f *= 0.95; else if (x.o && Date.now() - Date.parse(x.a) < 60 * 864e5) f *= 1.05; // corrected: this is the version that holds
  return f;
}
