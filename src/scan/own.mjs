// Tells the person's own words from what was pasted beside them: logs, code, posts, forms, mails, briefs written by another AI.
// It goes by the shape of the text. When in doubt a line stays, because a lost message is worse than a stray one.

const CUT = '[…]';
const bare = (s) => s.replace(/\[([^\[\]]*)\]\((?:https?:)[^)\s]*\)/g, '$1').replace(/https?:\/\/\S+|\/(?:[\w.@+~-]|\\ )+(?:\/(?:[\w.@+~-]|\\ )+)+/g, ' ');

/* ---------- one line ---------- */

const MACHINE = [
  /^\s*(\[?\d{4}-\d\d-\d\d[T ])?\d\d:\d\d:\d\d([.,]\d+)?\b/,                       // log with a time
  /^\s*at .*[:(]\d+|^\s*File ".*", line \d+|^\s*Traceback \(/,                     // stack trace
  /^\s*(⨯ |✗ |× )?(\w+ )?\w*(Error|Exception|Warning)\b( \[?\w+\]?)?:/,
  /^\s*(npm|pnpm|yarn|error|warn|warning|fatal|remote|hint|info|debug|usage|stdout|stderr)\s?(:|!|ERR|WARN)/i,
  /^\s*(\(\S+\) )?[\w.-]+@[\w.-]+ .{0,80}[%$#](\s|$)/,                              // shell prompt
  /^\s*[$❯➜]\s+\S|^\s*> [\w@.-]+/,
  /^\s*(sh|zsh|bash|node|python3?|git): |^file:\/\/|command not found|^\s*\[?exit(ed)? (with )?code/i,
  /[│┃┼├└┌┐┘─━═║╔╚]{1}/,
  /^\s*\|.*\|\s*$/,
  /^\s*>?\s*\d+ \| /,
  /^\s*<\/?[a-z][\w-]*(\s[^>]*)?\/?>?\s*$|^\s*<[a-z][\w-]*(\s+[\w:-]+=)/i,
  /^\s*(\.{0,2}\/)?[\w./()-]+\.(m?[jt]sx?|py|html?|css|json|go|rs|java|kt|swift|rb|php|c|cpp|sh)(\?[^:\s]*)?:\d+/i,
  /^\s*(\d+ \d+ obj|endobj|xref|stream|endstream|<<|>>|%PDF)/,
  /^\s*[}\])]+[;,]?\s*$|^\s*[{[(]\s*$/,
  /^\s*(import|export|const|let|var|function|class|def|return|async)\s.*[;{(=]\s*$/,
  /^\s*"[\w$ -]+"\s*:\s*\S/,
];
const symbols = (s) => (s.match(/[{}<>;=|\\$[\]()"`_~^&*+#@%]/g) || []).length;
const printed = (line) => MACHINE.some((r) => r.test(line));
function machine(line) {
  if (printed(line)) return true;
  const b = bare(line).trim();
  return b.length > 14 && symbols(b) / b.length > 0.14;
}

const WEB = [ // what comes along when a page, a post or a mail is copied
  /^\s*•?\s*(1st|2nd|3rd\+?|Following|Follow|Connect|Message|You)\s*•?\s*$/,
  /^\s*(.{0,40}• )?\d+\s?(m|h|d|w|mo|yr|hours?|days?|weeks?)\s*•/,
  /^\s*\d+\s?(m|h|d|w|mo|yr)\s*$/,
  /^\s*View .{2,60}(profile|link|website|newsletter|services|post|blog)\s*$/,
  /hashtag#/i,
  /^\s*[\d,.]+[KM]?\+? (followers|reactions?|comments?|reposts?|likes?|views|connections)\b/i,
  /^\s*\d+ ?\/ ?\d{3,}\s*$/,
  /^\s*(to me|Inbox|Reply|Reply all|Forward|Show more|See more|…more|Sign in|Skip to .*content|Apply now|Apply for this job)\s*$/i,
  /\((\d+|an?) (hours?|minutes?|days?|weeks?) ago\)/,
  /^\s*(best|warm|kind|warmest)?\s*regards\s*,?\s*$/i,
  /^\s*(Dear|Hi|Hello|Hey) [\p{Lu}][\p{L}. ]{1,30},\s*$/u,
  /JavaScript isn.t enabled|unsubscribe|All rights reserved/i,
  /^\s*@\w{3,}\s*$/,
];
const web = (line) => WEB.some((r) => r.test(line));

const ROLE = /\b(You are|Act as|You're) (now )?(an? |the |helping me|working (in|on|inside)|my )/;
const caps = (s) => { const w = s.match(/\p{L}{2,}/gu) || []; return w.length > 0 && w.every((x) => x === x.toUpperCase() && x !== x.toLowerCase()); };
/** Written as a document: headings, labels, tidy bullets. */
function formal(line) {
  const t = line.trim();
  return /^#{1,6}\s/.test(t) || /^[=\-_*━~•]{3,}/.test(t) || /^\*\*[^*]+\*\*:?$/.test(t) || (caps(t) && t.length > 6 && /\s/.test(t) && !/[!?]$/.test(t))
    || /^([-*•●▪◦→✅🔹👉]|\p{Extended_Pictographic})\s*[\p{Lu}"“`*]/u.test(t) || /^\d+(\.\d+)*[.)]?\s+\p{Lu}[^.!?]{0,70}[:?*]?$/u.test(t)
    || /^\p{Lu}[^.!?]{1,48}:$/u.test(t) || (/^\p{Lu}[^.!?,]{2,44}$/u.test(t) && !/\b(I|you|it|this|please|me)\b/.test(t));
}

const LOOSE = /(^|\s)(u|ur|bro|bhai|yaar|pls|plz|rn|idk|ig|btw|toh|thats|dont|cant|wont|didnt|doesnt|isnt|wasnt|havent|im|ive|ill|lets|whats|wanna|gonna|kinda|nhi|nahi|karo|karna|wala|bas|matlab|i)(?=\s|[.,!?]|$)/;
const ME = /\b(I|I'm|I’m|I've|I’ve|I'll|I’ll|I'd|I’d|my|me|mine)\b/;
const ASKS = /\b(please|can you|could you|would you|will you|you (can|should|have|did|said|told|gave|made|are|need)|want (you|it|this|to)|i need|make (it|sure|this|that|the)|give me|check (it|this|the|out)|fix|let me|let's|let’s|help me|tell me|show me|do it|don't|don’t|go ahead|continue|instead)\b/i;
const ORDER = /(^|[-(:,.–]\s*)(correct|add|remove|change|update|bring|use|create|build|rewrite|replace|move|keep|put|delete|merge) (it|this|that|these|those|the|a|an|my|our|all|back|in|as)\b/; // lower case only: a tidy list starts with a capital
const MIND = /\b(I|i) (\w+ly |just |also |still )*(want|need|feel|felt|think|thought|like|liked|love|loved|hate|guess|told|asked|said|mean|see|can|can't|don't|was|did|have|had|am|'m|will)\b/;
const FOR_ME = /\b(give me|for me|my( \w+)? (voice|resume|cv|way|style)|use my|make it|help me|tell me|u|all answers)\b/i;
/** 2: surely written to an agent by the person. 1: sounds like it. 0: can't tell. */
function voice(line) {
  const b = bare(line), t = b.trim();
  if (!t || (t.match(/\p{L}+/gu) || []).length < 3) return 0;
  if (LOOSE.test(t) || /^(Bro|Bhai|Yaar|Ok|Okay|Alright|All right)\b/.test(t)) return 2;
  if (MIND.test(t) && (ASKS.test(t) || t.length > 90)) return 2;
  if (/^\p{Ll}/u.test(t) && ASKS.test(t)) return 2;
  if (ORDER.test(t)) return 1;
  if (/^\p{Ll}[\p{L}'’]*[ ,]+\p{Ll}+/u.test(t) || (ME.test(t) && ASKS.test(t)) || MIND.test(t)) return 1;
  return ASKS.test(t) && (t.length < 160 || t.length > 400) ? 1 : 0;
}

/* ---------- a stretch of text ---------- */

function label(lines) {
  return lines.map((l) => {
    if (!l.trim()) return '';
    const v = voice(l);
    if (web(l)) return 'w';
    if (v < 2 ? machine(l) : printed(l) && !LOOSE.test(bare(l))) return 'm';
    if (v === 2) return 'V';
    if (formal(l)) return 'f';
    return v ? 'v' : 'n';
  });
}
/** Is a pasted piece really speech that was dictated elsewhere and pasted in? */
function spoken(text) {
  const lines = text.split('\n').filter((l) => l.trim()), tags = label(lines);
  let all = 0, mine = 0, odd = 0;
  lines.forEach((l, i) => { all += l.length; if (tags[i] === 'V' || (tags[i] === 'v' && (ME.test(l) || l.length > 150))) mine += l.length; else if (tags[i] === 'v') mine += l.length / 3; if (/[mwf]/.test(tags[i])) odd++; });
  // Long paragraphs with hardly any layout are speech even where few lines say "I".
  const prose = lines.map((l) => l.length).sort((a, b) => a - b)[lines.length >> 1] > 110 && !tags.includes('w') && mine / all >= 0.2;
  return (mine / all >= 0.4 || prose) && odd / lines.length <= 0.34 && !ROLE.test(text.slice(0, 160));
}

/** "still failing with { … }": the words in front of what was printed. */
function before(line) {
  const at = line.search(/\s*[[({<"'`]*\s*([│┃┌◇{<|]|\[\W| {3})/), head = at > 0 ? line.slice(0, at).trim() : '';
  return /^\p{L}/u.test(head) && !printed(head) && (head.match(/\p{L}{2,}/gu) || []).length >= 3 ? `${head} ${CUT}` : '';
}
/** "──────╯ --- why is this so small": the words behind what was printed. */
function behind(line) {
  const x = line.match(/^.*[│┃┼├└┌┐┘─━═║╔╚╯╰╮╭]{2,}[.\s-]*(.+)$/)?.[1] || '';
  return x.length > 20 && voice(x) && !machine(x) ? x : '';
}
/** A long line that is mostly code with words around it. */
function around(line) {
  if (line.length < 500 || symbols(bare(line)) / line.length < 0.05) return line;
  const from = line.search(/[{<[]\s*["'\w/{[]/), to = Math.max(line.lastIndexOf('}'), line.lastIndexOf('>'), line.lastIndexOf(']'));
  if (from < 0 || to - from < 300 || symbols(line.slice(from, to)) / (to - from) < 0.05) return line;
  return `${line.slice(0, from).trim()} ${CUT} ${line.slice(to + 1).replace(/^["'`\s)}\]]+/, '')}`.trim();
}
/** Of the last line of a paste, only what was added behind it. */
function tail(line) {
  const all = line.split(/(?<=[.!?)}\]*])\s+|\s{3,}|\s-{2,}\s|(?<=https?:\/\/\S+)\s+/), i = all.findIndex((x) => LOOSE.test(bare(x)) || FOR_ME.test(x));
  return i > 0 ? all.slice(i).join(' ') : line;
}

/** Drops the foreign stretches of a message. `pasted`: the text is known to be a paste. */
function lines(text, note, pasted) {
  const list = text.split('\n').map((l) => { const x = behind(l) || around(l); if (x !== l) note('output'); return x; }), tag = label(list), full = tag.map((t, i) => (t ? i : -1)).filter((i) => i >= 0);
  if (!full.length) return '';
  const has = (s, from = 0, to = full.length) => { let n = 0; for (let k = Math.max(0, from); k < Math.min(to, full.length); k++) if (s.includes(tag[full[k]])) n++; return n; };
  if (!pasted && full.length === 1 && !web(list[full[0]]) && !printed(list[full[0]]) && !ROLE.test(list[full[0]])) return list[full[0]];
  if (!pasted && full.length <= 3 && !has('mw') && !ROLE.test(text)) return text;
  const keep = new Array(list.length).fill(true);
  const lead = list[full[0]].trim(), led = !pasted && !/[mwf]/.test(tag[full[0]]) && (/^\p{Ll}/u.test(lead) || voice(lead) > 0); // the person's own line above a paste
  let state = pasted ? 'page' : 'own', begun = 0, lastV = -1;
  for (let k = 0; k < full.length; k++) {
    const i = full[k], t = tag[i];
    if (state === 'own') {
      if (t === 'm') { note('output'); const said = before(list[i]); if (said) { list[i] = said; lastV = k; } else keep[i] = false; if (has('m', k, k + 4) >= 2) { state = 'output'; begun = k; } continue; }
      if (t === 'w') { state = 'page'; begun = k; note('page'); keep[i] = false; back(k, 'fn', 4); continue; }
      const role = ROLE.test(list[i]) && text.length > 700 && /\b(task|goal|role|expert|engineer|designer|strategist|director|existing|build)\b/i.test(list.slice(i, i + 4).join(' '));
      const doc = t === 'f' && has('f', k, k + 9) >= 4 && has('V', k, k + 9) <= 1;
      const sheet = t !== 'V' && full.length - k >= 12 && has('Vv', k) / (full.length - k) < 0.12;
      if (role || doc || sheet) { state = 'page'; begun = k; note(role ? 'brief' : 'document'); keep[i] = false; if (doc) back(k, 'fn', 6); if (!k && led && !role) keep[i] = true; continue; }
      if (/v/i.test(t)) lastV = k;
    } else {
      // Back to the person: loose words, or after program output anything that is said to somebody.
      const own = t === 'V' && (state === 'output' || LOOSE.test(bare(list[i])) || (!pasted && k >= full.length - 2 && FOR_ME.test(list[i]))) && !(state === 'page' && has('fw', k + 1, k + 7) >= 4);
      const last = !pasted && k === full.length - 1 && t !== 'w' && t !== 'm' && voice(list[i]) && (FOR_ME.test(list[i]) || ORDER.test(list[i]) || (/^\p{Ll}/u.test(list[i]) && /\?\s*$/.test(list[i])));
      if (own || last || (state === 'output' && t === 'v' && !has('m', k + 1, k + 4))) {
        if (state === 'page' && k === full.length - 1) list[i] = tail(list[i]);
        state = 'own'; lastV = k;
      } else keep[i] = false;
    }
  }
  /** What led straight into a paste belongs to it, unless the person was speaking. */
  function back(k, kinds, max) { for (let j = k - 1; j >= 0 && k - j <= max && j > lastV && kinds.includes(tag[full[j]]); j--) if (j || !led) keep[full[j]] = false; }
  const out = [];
  let gap = false;
  list.forEach((l, i) => { if (keep[i]) { if (gap && l.trim()) { out.push(CUT); gap = false; } out.push(l); } else gap = true; });
  if (gap && out.some((l) => l.trim())) out.push(CUT);
  return out.join('\n');
}

/** Where a paste starts in the middle of a line, begin a new one. */
const STARTS = / (?=\d\d:\d\d:\d\d\.\d{2,}|View \p{Lu}[^\n]{2,50}(?:profile|link)[ ]*(?:\n|$)|You are (?:an? |the |helping me|working (?:in|on|inside))[^\n]{12}|#{1,3} \p{Lu}|\*\*\p{Lu}[^*\n]{2,60}\*\*|[\w.-]+@[\w.-]+ [~\w/]{1,60} [%$] )/gu;
const apart = (s) => s.split('\n').map((l) => (l.length < 20 || MACHINE[0].test(l) ? l : l.replace(STARTS, (m, at) => (at >= 5 ? '\n' : m)))).join('\n');

/**
 * @param {string} text
 * @returns {{text:string, left:string[]}} the person's words, and the kinds of text that were left out
 */
export function own(text) {
  const left = new Set(), note = (k) => left.add(k);
  let s = apart(text);
  // Pieces somebody marked as pasted or quoted. Dictation often arrives this way too, so each is judged.
  s = s.replace(/<pasted_content\b[^>]*>\n?([\s\S]*?)(?:<\/pasted_content[^>]*>|$)/g, (_, x) => {
    if (spoken(x)) return `\n${lines(x, note, false)}\n`;
    note('pasted');
    const some = x.split('\n').length > 3 ? lines(x, note, true).replaceAll(CUT, '').trim() : '';
    return `\n${CUT}\n${some}\n`;
  });
  s = s.replace(/("""|\{\{\{|“““)([\s\S]*?)("""|\}\}\}|”””|$)/g, (all, a, x) => {
    if (x.length < 240 && !x.split('\n').some(machine)) return all;
    if (spoken(x)) return lines(x, note, false);
    note('quoted'); return ` ${CUT} `;
  });
  s = lines(s, note, false);
  s = s.replace(/(\s*\[…\]\s*)+/g, (m) => (m.includes('\n') ? `\n${CUT}\n` : ` ${CUT} `)).replace(/\n{3,}/g, '\n\n').trim();
  if (left.size && !/\p{L}{2,}/u.test(s.replaceAll(CUT, ''))) s = '';
  return { text: s, left: [...left] };
}
