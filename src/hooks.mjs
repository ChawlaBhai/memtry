// What agents call by themselves: memtry hook <event> --<agent>, the payload on stdin.
// One promise above all: a hook never breaks the agent. Any trouble means silence and one line in state/hooks.log.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { mask } from './text.mjs';
import { coreBlock, harmless, recall, repoAt, saveSession, sessionState } from './recall.mjs';
import { judge, ours, sayIt, turn, watch } from './after.mjs';
import { heard, on as nowOn, paused } from './now.mjs';

const EVENTS = { 'session-start': 'start', start: 'start', prompt: 'prompt', 'pre-compact': 'catch', stop: 'catch', 'session-end': 'catch' };
const first = (...l) => l.find((x) => typeof x === 'string' && x) ?? '';

/** A very long prompt is a paste with a question before or behind it. */
const ends = (s, n = 40_000) => (s.length > n * 2 ? `${s.slice(0, n)}\n${s.slice(-n)}` : s);
/** The same few facts, whatever the agent calls them. */
export function readPayload(p, env = process.env) {
  p = p && typeof p === 'object' ? p : {};
  const session = first(p.session_id, p.sessionId, p.conversation_id, p.conversationId, p.taskId);
  const cwd = first(p.cwd, p.workspace_roots?.[0], p.workspacePaths?.[0], p.workspaceRoots?.[0], env.DEVIN_PROJECT_DIR, env.CLAUDE_PROJECT_DIR) || process.cwd();
  const prompt = first(p.prompt, p.lastUserInput, p.extra?.user_message, p.userPromptSubmit?.prompt, p.initialPrompt, env.USER_PROMPT);
  return { session, cwd: cwd.replace(/^file:\/\//, ''), prompt: ends(prompt), transcript: first(p.transcript_path, p.transcriptPath), source: first(p.source, p.trigger) };
}

/** Wrap text the way each agent reads it. Empty text gives the quietest answer that agent accepts. */
export function shape(agent, event, text) {
  const J = JSON.stringify;
  if (event === 'catch') return ['codex', 'gemini', 'antigravity', 'cursor', 'copilot'].includes(agent) ? '{}' : agent === 'cline' ? '{"cancel":false}' : '';
  switch (agent) {
    case 'gemini': return J(text ? { hookSpecificOutput: { hookEventName: event === 'start' ? 'SessionStart' : 'BeforeAgent', additionalContext: text } } : {});
    case 'antigravity': return J(text ? { injectSteps: [{ systemMessage: { systemMessage: text } }] } : {});
    case 'cursor': return J(event === 'start' && text ? { additional_context: text } : {});
    case 'copilot': return J(event === 'start' && text ? { additionalContext: text } : {});
    case 'cline': return J({ cancel: false, contextModification: text, errorMessage: '' });
    case 'hermes': case 'opencode': return text ? J({ context: text }) : '';
    case 'kiro': return text;
    default: return text ? J({ hookSpecificOutput: { hookEventName: event === 'start' ? 'SessionStart' : 'UserPromptSubmit', additionalContext: text } }) : ''; // Claude Code, Codex, Devin
  }
}

/** True the first time a session sends this within a few seconds. Two agents may run the same hook at once. */
function firstTime(key) {
  const dir = path.join(store.home(), 'state', 'once'), f = path.join(dir, createHash('sha256').update(key).digest('hex').slice(0, 24));
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  if (Math.random() < 0.05) for (const n of fs.readdirSync(dir)) try { if (Date.now() - fs.statSync(path.join(dir, n)).mtimeMs > 60_000) fs.unlinkSync(path.join(dir, n)); } catch {}
  try { fs.writeFileSync(f, '', { flag: 'wx' }); return true; } catch (e) {
    if (e.code !== 'EEXIST') return true;
    try { if (Date.now() - fs.statSync(f).mtimeMs < 8000) return false; fs.utimesSync(f, new Date(), new Date()); } catch {}
    return true;
  }
}
const words = (s) => String(s).replace(/<(system-reminder|task-notification|ide_\w+|environment_context|context|attached_files)\b[^<>]*>[\s\S]*?(?:<\/\1>|$)/g, ' ').trim();

/** A brain nobody has taught yet: the first agent at work offers to do it. */
async function welcome(agent, text, source = '') {
  if (['compact', 'clear', 'resume'].includes(source)) return text;
  try { const line = (await import('./begin.mjs')).invite(); if (!line) return text; return text ? text.replace(/\n<\/memtry-notes>\s*$/, () => `\n${line}\n</memtry-notes>`) : `<memtry-notes>\nFrom Memtry, the memory all agents of this person share.\n${line}\n</memtry-notes>`; } catch (e) { logTrouble(`${agent} welcome`, e); return text; }
}
/** A prompt that the agent's own program sent: a finished background job, a message from another agent. Nobody asked anything. */
const MACHINE = /^\s*(?:\[SYSTEM NOTIFICATION\b|<(?:task-notification|agent-message|teammate-message|cross-session-message)\b|Another Claude session sent a message)/i;
/** What to print for this event. */
export async function hook(event, agent, payload) {
  const kind = EVENTS[event];
  if (!kind) throw new Error('an event Memtry does not know');
  if (!store.exists()) return shape(agent, kind, '');
  const p = readPayload(payload);
  if (kind === 'catch') {
    const say = await listen(agent, p, event === 'stop' ? payload : null); if (p.session) paused(p);
    return say ? sayIt(agent, say) : shape(agent, kind, '');
  }
  if (kind === 'start') {
    // A view that ran here and went without a goodbye (a restart, a crash) comes back when a session starts. One look at one file, and no waiting.
    if (!process.env.MEMTRY_NO_VIEW && fs.existsSync(path.join(store.home(), 'state', 'view.json'))) try { (await import('./view.mjs')).ensure(); } catch { /* the agent must not notice */ }
    if (p.session && !firstTime(`${p.session}|start|${p.source}`)) return shape(agent, kind, '');
    let { text } = coreBlock({ cwd: p.cwd, agent, session: p.session, again: ['compact', 'resume'].includes(p.source) });
    if (p.session) saveSession(p.session, { opened: true, last: '' });
    try { const more = text && !['compact', 'clear'].includes(p.source) ? await (await import('./newcomers.mjs')).line() : ''; if (more) text = text.replace(/\n<\/memtry-notes>\s*$/, () => `\n${harmless(more)}\n</memtry-notes>`); } catch (e) { logTrouble(`${agent} newcomers`, e); }
    text = await welcome(agent, text, p.source);
    if (p.prompt) { heard({ session: p.session, agent, cwd: p.cwd, prompt: p.prompt }); const more = recall({ prompt: words(p.prompt), cwd: p.cwd, agent, session: p.session, event: 'prompt' }).text; if (more) text = [text, more].filter(Boolean).join('\n'); } // Copilot: the first prompt comes along
    return shape(agent, kind, text);
  }
  if (MACHINE.test(p.prompt) || ours(p.prompt)) return shape(agent, kind, '');
  const prompt = words(p.prompt);
  const mark = createHash('sha256').update(prompt).digest('hex').slice(0, 16), state = sessionState(p.session);
  if (p.session) {
    if (agent === 'antigravity' && state.last === mark) return shape(agent, kind, ''); // it asks before every model call
    if (!firstTime(`${p.session}|${mark}`)) return shape(agent, kind, '');
  }
  const parts = [];
  if (['hermes', 'opencode'].includes(agent) && p.session && !state.opened) parts.push(await welcome(agent, coreBlock({ cwd: p.cwd, agent, session: p.session }).text));
  if (prompt) { const { first } = heard({ session: p.session, agent, cwd: p.cwd, prompt: p.prompt }); parts.push(recall({ prompt, cwd: p.cwd, agent, session: p.session, event: 'prompt', first }).text); }
  if (p.session && (agent === 'antigravity' || !state.opened)) saveSession(p.session, { agent, opened: true, last: mark });
  return shape(agent, kind, parts.filter(Boolean).join('\n'));
}

// ---------------------------------------------------------------- catching what nobody saved

const STRONG = [
  /\b(?:from now on|going forward|for all future|hard rule|the rule is)\b/i,
  /^(?:(?:and|so|also|please|ok|btw|but)[, ]+)*(?:always|never)\s+\w+/i,
  /\b(?:you|we) (?:should|must|need to|have to) (?:always|never)\b|\b(?:must|should) never\b/i,
  /^(?:(?:and|so|also|please|ok|btw)[, ]+)*(?:remember|keep in mind|note) (?:that|this|:)/i,
  /\b(?:we|i)(?:'ve| have)? (?:finally )?(?:decided|agreed|settled on)\b|\bfinal decision\b/i,
  /\bmy (?:name|email|company|birthday|time ?zone|phone|laptop|budget|deadline|brand|address|role|wife|husband|son|daughter|team)(?:'s name)? (?:is|are)\b/i,
  /\bi (?:always|never|prefer|can'?t stand|don'?t (?:ever )?like)\b(?! (?:forget|wonder|get|got|end|thought|think|know|knew|understood|understand|lose|struggle|confuse|mix|remember|find|found|have|had|seem|heard|tried|see|when|how|that|it when|knowing))/i,
  /\b(?:hamesha|yaad rakh\w*|aage se|ab se|kabhi (?:bhi )?(?:mat|nahi))\b/i,
  /हमेशा|कभी नहीं|याद रख|अब से|आगे से/,
];
// "No, use 200 MB not 500": the other way round from what the agent did
const CORRECTION = [
  /^(?:no|nope|nahi|nahin|actually|sorry|wrong|that'?s (?:wrong|not right|incorrect))\b[ ,.!:]*(?:(?:it|that|this|they|we|the [\w -]{2,30}?|[\w-]+) (?:is|are|was|has to be|should be|must be)|it'?s|use|make|keep|put|call|set|write|i (?:said|meant|want)|hara|[\p{L}]+ (?:rakho|karo|use karo))\b/iu,
  /^(?:(?:no|actually|please|use|make it|keep it|i (?:said|meant)|it'?s|it should be)[ ,.]+)*(?:the )?[\p{L}\p{N}₹$%.-]+(?: [\p{L}\p{N}%.-]+){0,4},? (?:not|instead of|rather than) (?!sure|now|yet|so|really|a |the best|too|that|working|here|there|only|even)[\p{L}\p{N}₹$]+(?: [\p{L}\p{N}%.-]+){0,2}[.!]?$/iu,
  /^not [\p{L}\p{N}₹$ -]{2,24},? (?:use|make it|but|it'?s|it should be) [\p{L}\p{N}₹$]/iu,
];
const CHATTER = /\b(?:that(?:'s| is) (?:all|it|fine)|never ?mind|no worries|not sure|let me|wait\b|didn'?t work|(?:is|does|did|do|has|have|will|would|can|could|am|are|was) ?(?:not|n'?t) (?:work|yet|help|tried|seen|sure|there|show|load|open)\w*)|\bstill\b.*\b(?:not|n'?t|fail\w*|broken)\b/i;
/** Sentences worth a question later: [{text}]. Careful: questions, code and stories about bugs are left out. */
export function signals(text, sentences) {
  return sentences(text.replace(/^(no|nope|nahi|actually|wrong)[.!] +(?=\S)/i, '$1, ')).filter((s) => s.length <= 260 && s.split(/\s+/).length >= 3 && !/\?\s*$|^(?:why|what|how|when|where|who|is|does|did|can|should)\b/i.test(s) && !/[{}<>;]|=>|\]\(/.test(s) && !CHATTER.test(s) && (CORRECTION.some((r) => r.test(s))
    || s.split(/\s+/).length >= 4 && !/\b(?:it|this|that|which|he|she|they) (?:always|never)\b/i.test(s) && !/\b(?:i|we) never (?:said|asked|told|got|received|saw)\b/i.test(s) && STRONG.some((r) => r.test(s))));
}
/** The person's own words in one row of a transcript, or ''. */
export function said(row) {
  if (!row || typeof row !== 'object' || row.isMeta || row.isSidechain || row.isCompactSummary || row.toolUseResult) return '';
  const origin = row.turnOrigin && (row.turnOrigin.kind ?? row.turnOrigin);
  if (typeof origin === 'string' && origin !== 'human') return '';
  const p = row.type === 'response_item' ? row.payload : row;
  const me = p?.role === 'user' || p?.message?.role === 'user' || ['user', 'USER_INPUT', 'user.message', 'Prompt'].includes(row.type ?? row.kind);
  if (!me) return '';
  const c = p.message?.content ?? p.content ?? p.data?.content ?? p.text ?? p.data?.text;
  if (typeof c === 'string') return c;
  if (!Array.isArray(c) || c.some((x) => x?.type === 'tool_result')) return '';
  return c.map((x) => (typeof x === 'string' ? x : x?.text ?? (x?.kind === 'text' ? x.data : '') ?? '')).filter((x) => typeof x === 'string').join('\n');
}
const NO_PROMPT_HOOK = ['cursor', 'copilot']; // what was asked comes from their chat file
async function listen(agent, p, stop) { // stop: the end of a turn, and what the agent said about it
  if (!p.transcript || !p.session) return;
  let st;
  try { st = fs.statSync(p.transcript); } catch { return; }
  if (!st.isFile()) return;
  const state = sessionState(p.session), from = state.read > st.size ? 0 : state.read ?? 0;
  if (from === st.size) return;
  const start = Math.max(from, st.size - 8_000_000); // a hook has a second or so; very long chats are read from their end
  const buf = Buffer.alloc(st.size - start), fd = fs.openSync(p.transcript, 'r');
  try { fs.readSync(fd, buf, 0, buf.length, start); } finally { fs.closeSync(fd); }
  const end = buf.lastIndexOf(10) + 1;
  if (!end) return;
  const [{ typed }, { sentences }, { inboxAdd }] = await Promise.all([import('./scan/typed.mjs'), import('./scan/quotes.mjs'), import('./remember.mjs')]);
  const found = [], { follow, WORTH } = agent === 'claude' && nowOn() ? await import('./ran.mjs') : {}, runs = follow?.(state.runs ?? {}); // only there a command stands beside its result
  const w = stop && (state.opened || state.read !== undefined) && watch(state.work, p.cwd) || null; // a chat that began before Memtry was here is not judged by its past
  let about = ''; // a correction needs what came before it
  for (const l of buf.subarray(0, end).toString('utf8').split('\n')) {
    w?.line(l);
    const run = runs && (l.includes('"tool_use"') ? WORTH.test(l) : l.includes('"tool_result"') && Object.keys(runs.open).length > 0);
    if (!run && !/user|prompt/i.test(l)) continue;
    let row;
    try { row = JSON.parse(l); } catch { continue; }
    if (run) runs.row(row);
    const own = said(row), text = ours(own) ? '' : typed(own);
    if (text) for (const s of signals(text, sentences)) w?.fix(), found.push({ text: s, src: 'said', weak: true, about, by: agent, cwd: row.cwd || p.cwd, at: row.timestamp, link: `${agent}:${p.session}`, session: p.session });
    if (text && NO_PROMPT_HOOK.includes(agent)) heard({ session: p.session, agent, cwd: row.cwd || p.cwd, prompt: text, at: row.timestamp, page: false });
    if (text) about = text.replace(/\s+/g, ' ').slice(0, 120);
  }
  if (found.length) inboxAdd(found.slice(-8));
  const more = {}; let say = '';
  if (w) {
    const r = turn({ agent, w, p: stop, state, since: state.turnAt }); say = r.text; Object.assign(more, { work: r.work, nudged: r.nudged, turnAt: store.nowIso() });
    try { const fresh = state.ids.filter((id) => !state.judged?.includes(id)); judge(fresh, w.words); more.judged = state.ids; } catch (e) { logTrouble(`${agent} worth`, e); }
    try { await papers(w.files.size ? w.files : new Set(state.work?.files ?? []), p.cwd); } catch (e) { logTrouble(`${agent} papers`, e); }
  }
  saveSession(p.session, { agent, ...more, read: start + end, ...(runs ? { runs: Object.fromEntries(Object.entries(runs.open).slice(-5)) } : {}) });
  runs?.keep(agent);
  return say;
}
/** Documents that were changed while working wait to be read again, if they were read before. */
async function papers(files, cwd) {
  const docs = [...files].filter((f) => /\.(?:mdx?|markdown|rst|adoc|org|txt)$/i.test(f)).map((f) => path.resolve(cwd, store.expand(f))); if (!docs.length) return;
  const { touched } = await import('./reading.mjs'), by = new Map(), again = [];
  for (const f of docs) { const s = repoAt(path.dirname(f)); if (s && s !== 'you') by.set(s, [...(by.get(s) ?? []), f]); }
  for (const [s, l] of by) if (touched(s, l).length) again.push(s);
  if (again.length) (await import('./onboard.mjs')).enqueue(again);
}

// ---------------------------------------------------------------- the entry the agent runs

function readStdin(ms = 2000) {
  return new Promise((ok) => {
    if (process.stdin.isTTY) return ok('');
    const parts = [];
    const t = setTimeout(() => { process.stdin.pause(); ok(Buffer.concat(parts).toString('utf8')); }, ms);
    const end = () => { clearTimeout(t); ok(Buffer.concat(parts).toString('utf8')); };
    process.stdin.on('data', (d) => parts.push(d)).on('end', end).on('error', end);
  });
}
export function logTrouble(where, e) {
  try {
    const f = path.join(store.home(), 'state', 'hooks.log');
    if (!store.exists()) return;
    fs.mkdirSync(path.dirname(f), { recursive: true, mode: 0o700 });
    try { if (fs.statSync(f).size > 500_000) fs.renameSync(f, f + '.old'); } catch {}
    fs.appendFileSync(f, `${store.nowIso()} ${where}: ${mask(String(e?.message ?? e)).replace(/\s+/g, ' ').slice(0, 300)}\n`, { mode: 0o600 });
  } catch {}
}
const SHAPED = /^[a-z]{2,14}$/;
/** args: ['<event>', '--<agent>'] in any order. Always ends with exit code 0. */
export async function runHook(args) {
  const event = args.find((a) => !a.startsWith('-') && EVENTS[a]) ?? args.find((a) => !a.startsWith('-')) ?? '';
  const agent = (args.find((a) => a.startsWith('--')) ?? '--claude').slice(2);
  let out = '';
  store.origin.wait = 700; // another writer is busy: what this hook wanted to keep can wait for the next one
  try {
    const raw = await readStdin();
    let payload = {};
    try { payload = raw.trim() ? JSON.parse(raw.replace(/^\ufeff/, '')) : {}; } catch { throw new Error(`the payload is not JSON (${raw.length} characters)`); }
    out = await hook(event, agent, payload);
  } catch (e) {
    if (e instanceof TypeError) try { fs.unlinkSync(path.join(store.home(), 'index.json')); } catch {} // it is only a copy: a damaged one is built again
    logTrouble(`${SHAPED.test(agent) ? agent : 'an agent'} ${EVENTS[event] ? event : '?'}`, e); // never what stood on the command line
    try { out = shape(agent, EVENTS[event] ?? 'catch', ''); } catch { out = ''; }
  }
  process.exitCode = 0;
  await new Promise((ok) => (out ? process.stdout.write(out, ok) : ok()));
}
