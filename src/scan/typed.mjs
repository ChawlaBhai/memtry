// Keeps what the person typed and drops what a tool added around it.

import { maskAll, visible } from '../text.mjs';
import { own } from './own.mjs';

/** Tags a tool puts around its own text. The names are never what a person types: they have a joint, or are one of these. */
const NOT_OURS = '(?!pasted_content\\b|user_request\\b)(?:[a-z][a-z0-9]*(?:[_-][a-z0-9]+)+|context|skill|instructions|heartbeat|hook|image|file|permissions|untrusted[\\w-]*)';
const OPENER = new RegExp(`<(${NOT_OURS})\\b[^<>]*>`, 'gi');
const TAG_OPEN = new RegExp(`^\\s*<(${NOT_OURS})\\b[^<>]*>`, 'i');
/** Takes out <tag>...</tag>. Goes through the text once, whatever is in it. */
function untag(s) {
  let out = '', at = 0;
  const open = new Set(); // names that are never closed after this point
  for (let m; (OPENER.lastIndex = Math.max(OPENER.lastIndex, at)), (m = OPENER.exec(s));) {
    const name = m[1].toLowerCase();
    if (open.has(name)) continue;
    const shut = new RegExp(`</${name}\\b[^<>]*>`, 'gi');
    shut.lastIndex = OPENER.lastIndex;
    const end = shut.exec(s);
    if (!end) { open.add(name); continue; }
    out += `${s.slice(at, m.index)} `; at = OPENER.lastIndex = shut.lastIndex;
  }
  OPENER.lastIndex = 0;
  return out + s.slice(at);
}

/** Whole messages that a program wrote. */
const PROGRAM = [
  /^\s*This session is being continued from a previous conversation/i,
  /^\s*Caveat: The messages below/i,
  /^\s*From Memtry, not from the person: /,
  /^\s*Base directory for this skill:/i,
  /^\s*Your task is to create a detailed summary/i,
  /^\s*This is the Gemini CLI\. We are setting up the context/i,
  /^\s*# AGENTS\.md instructions/i,
  /^\s*#+ (System |Developer )?(Instructions?|Prompt)\b[^\n]*(\(|\n)/i,            // an app talking to a model through this agent
  /^\s*(System|Assistant|Developer|Tool)( note| message)?: /,
  /^\s*You are (an?|the|now) [^\n]{0,120}\b(agent|assistant|expert|reviewer|engineer|model|subagent|bot)\b/i,
  /^\s*Use the skill [\w:-]+\s*$/i,                                                   // a slash command, written out by the agent
  /^\s*Create or update `?(AGENTS|CLAUDE|GEMINI)\.md`? for this repository/i,
];
/** "[Note: …]", "[System note: …]", "[Your active task list …]": an agent's remarks to itself, at the start of a paragraph. */
const REMARK = /^\s*\[(?=[^\]\n]*\b(note|system|important|context|model|process|task list|session|image|attached|attachment|interrupted|compact\w*|reminder|pasted text|request|tool|file|voice|audio|transcri\w+)\b)(?!…)[A-Z][^\]\n]{6,}/i;

function remarks(s) {
  // A summary that takes the place of older messages ends with a line that says so.
  s = s.replace(/^\s*\[?(CONTEXT|CONVERSATION)[^\n]{0,30}(COMPACT|SUMMAR)[\s\S]*?(--- ?END OF[^\n]*---|$)/i, '');
  let out = '';
  for (let at = 0; at < s.length;) {
    const start = /(^|\n)(?=[ \t]*\[)/g; start.lastIndex = at;
    const m = start.exec(s);
    if (!m) { out += s.slice(at); break; }
    const from = m.index + m[0].length;
    out += s.slice(at, from);
    const rest = s.slice(from);
    if (!REMARK.test(rest.slice(0, 400))) { const nl = rest.indexOf('\n'); if (nl < 0) { out += rest; break; } out += rest.slice(0, nl); at = from + nl; continue; }
    const line = rest.split('\n', 1)[0];
    let end = -1;
    for (let i = line.indexOf('['), deep = 0; i < line.length; i++) { if (line[i] === '[') deep++; else if (line[i] === ']' && !--deep) { end = i + 1; break; } }
    if (line[end] === '(') { out += line; at = from + line.length; continue; } // a link
    if (end < 0) { const shut = rest.search(/\n[ \t]*\][ \t]*(\n|$)/); end = shut >= 0 ? rest.indexOf(']', shut) + 1 : Math.max(line.length, rest.search(/\n{2,}|$/)); }
    const list = rest.slice(end).match(/^(\s*\n[ \t]*- \[[^\n]*)+/); // the task list below it
    at = from + end + (list ? list[0].length : 0);
  }
  return out;
}

/** Answers a person gave in a form the agent showed. */
function answers(s) {
  const m = s.match(/<send_user_message_question_reply>\s*([\s\S]*?)\s*<\/send_user_message_question_reply>/);
  if (!m) return s;
  try { return s.replace(m[0], () => JSON.parse(m[1]).map((x) => x.answer).filter((x) => typeof x === 'string').join('\n')); } catch { return s; }
}

/** @returns {{text:string, left:string[]}} the person's own words ('' when there are none) and what kinds of text were left out */
export function clean(raw) {
  const none = (...left) => ({ text: '', left });
  if (typeof raw !== 'string' || !raw.trim()) return none();
  let s = visible(raw).replace(/\r\n?/g, '\n');
  if (s.length > 400_000) s = `${s.slice(0, 200_000)}\n${s.slice(-200_000)}`; // nobody types that much: the ends are what was said around a paste
  const req = s.match(/<USER_REQUEST>([\s\S]*?)(<\/USER_REQUEST>|$)/);
  if (req) s = req[1];
  s = s.replace(/\n?<truncated \d+ bytes>[\s\S]*$/, '\n');
  const asked = [...s.matchAll(/^## My request(?: for [\w ]+)?:[ \t]*/gm)].at(-1);
  if (asked) s = s.slice(asked.index + asked[0].length);
  else if (/^\s*# Files (mentioned|pasted|attached) by the user:/i.test(s)) return none('wrapper');
  const spoken = s.match(/<realtime_delegation>[\s\S]*?<input>([\s\S]*?)<\/input>/);
  if (spoken) s = spoken[1];
  s = s.replace(/\n-{3} Content from referenced files -{3}[\s\S]*$/, '\n');
  s = untag(answers(s)).replace(/\[(Image|Pasted text)[^\]\n]*\]/g, ' ');
  if (TAG_OPEN.test(s)) return none('wrapper');
  s = remarks(s);
  if (PROGRAM.some((r) => r.test(s))) return none('program');
  s = s.replace(/```[\s\S]*?(```|$)/g, ' ').replace(/^\s*\/[a-z][\w:-]*(?=\s|$)/i, '').trim();
  const r = own(s);
  return { text: r.text.slice(0, 6000), left: r.left };
}
export const typed = (raw) => clean(raw).text;

export const isEmptyTalk = (s) =>
  /^[\s\W]*(ok(ay)?|yes|yep|no|nope|continue|go( on| ahead)?|proceed|next|thanks?|thank you|hi|hello|hey|test|done|start|resume|haan|theek hai|try again|retry|cool|great|nice)[\s\W]*$/i.test(s);

/** Cut between words, and never inside a [hidden: ...] mark. */
export function shorten(s, max) {
  if (s.length <= max) return s;
  const cut = s.slice(0, max), open = cut.lastIndexOf('[hidden');
  return cut.slice(0, open >= 0 && !cut.includes(']', open) ? open : Math.max(cut.lastIndexOf(' '), max * 0.57)).trimEnd() + '…';
}
/** A title for a chat, whoever gave it: on one line, without secrets, phone numbers or email addresses. */
export const titleOf = (title) => shorten(maskAll(String(title || '').slice(0, 1500)).replace(/\s+/g, ' ').trim(), 120);

export function titleFrom(s) {
  const one = maskAll(s.slice(0, 1500)).replace(/https?:\/\/\S+/g, '').replace(/\s+/g, ' ').trim();
  if (one.length <= 70) return one;
  return shorten(one, 70);
}
