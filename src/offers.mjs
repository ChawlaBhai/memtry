// What the person clearly laid down in old chats, offered right after a scan: standing rules, decisions, fixed dates.
// Picked by pattern and few, so that every one is worth a yes. The rest is for the agent and /memtry-onboarding.
import { kindOf, sentences } from './scan/quotes.mjs';
import { similar, tokens } from './text.mjs';

const RULE = /\b(always|never|from now on|only use|use only|don'?t ever|do not ever|hamesha|kabhi (?:nahi|mat)|siempre|nunca|immer|niemals|toujours|jamais)\b|हमेशा|कभी नहीं/i;
const CHOICE = /\b(?:we|i)(?:'ve| have)? (?:decided (?:to|on|against)|agreed (?:to|on|that)|chose|settled on|switched to|moved (?:away )?from|dropped|scrapped)\b/i;
const DATE = /\b(?:launch|release|deadline|due date|go(?:es|ing)? live|demo|opening|submission|exam)\b.{0,40}\b(?:is|are|on|by|at|for)\b.{0,30}\b(?:\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\s+\d{1,2}|20\d\d-\d\d-\d\d)\b/i;
// About the work at hand, a question, a complaint or a quote from somewhere else: nothing to keep
const PASSING = /\?|^(?:why|yes|no|can (?:u|you)|could (?:u|you))\b|…|https?:|["“”`]|\b(?:this (?:time|one|error|bug|line|page|file|message)|for now|right now|today|tomorrow|yesterday|above|below|attached|as you (?:said|know)|it (?:always|never)|(?:you|they|he|she) (?:always|never)|(?:i|we) (?:always|never) (?:get|see|got|had|knew|thought)|if (?:you|i|we|it)|maybe|perhaps|not sure)\b/i;

// Said in anger or in passing: the same rule in calmer words is the better one to keep
const HEATED = /\b(?:again|please|pls|bro|you (?:ran|did|used|made|broke|forgot)|(?:i|we) (?:\w+ )?(?:told|said|asked)|why)\b/i;
const MINE = /\b(?:every|all|any)(?: of)?(?: my)? (?:projects?|agents?|repos?|apps?)\b|\beverywhere\b|\b(?:i am|i'm|my name|for me|with me|to me)\b/i;

// The same date again, later: "move the launch to Monday 12"
const EVENT = /\b(launch|release|deadline|due date|demo|opening|submission|exam)\b/i;
const DAY = /\b(?:(?:mon|tues|wednes|thurs|fri|satur|sun)day|(?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2}|\d{1,2}(?:st|nd|rd|th)?(?: of)? (?:jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*)\b/i;
const MOVED = /\b(?:move[ds]?|moving|push(?:ed)?|postponed?|shift(?:ed)?|delay(?:ed)?|now|instead|not|change[ds]?|make (?:it|that)|reschedul\w+)\b/i;
// How an agent should behave with this person, whatever the project
const MANNER = /\b(?:ask|check with|confirm with|warn|tell|show)(?: me)?\b.{0,24}\bbefore\b|\bbefore (?:you )?(?:delet|remov|commit|push|deploy|spend|send|publish)\w*\b.{0,24}\b(?:ask|check|confirm|tell|show|warn)\b|\b(?:reply|answer|talk|explain|write) (?:to me )?(?:in|with)\b/i;

function sort(text) {
  if (text.length > 170 || PASSING.test(text)) return '';
  const n = tokens(text).length;
  if (n < 3 || n > 24) return '';
  if (DATE.test(text)) return 'fact';
  if (CHOICE.test(text)) return 'decision';
  return RULE.test(text) && kindOf(text) === 'rule' ? 'rule' : '';
}

/**
 * @param {object} result from scan()
 * @param {string[]} slugs the repo of each project, in the order of result.projects
 * @returns {{text:string, kind:string, repo:string, at:string}[]} strongest projects first, two each at most
 */
export function offers(result, slugs, max = 5) {
  const out = [];
  // Only what was typed by hand and short. In a long message, or a paste, a rule may be somebody else's.
  const own = (x) => (result.short && x.ref ? result.short.has(x.ref) : (x.text ?? '').length <= 600);
  const from = (p, repo, limit) => {
    const seen = new Set(), all = [];
    for (const x of [...(p.quotes ?? []), ...(p.excerpts ?? [])].filter(own)) for (const text of sentences(x.text ?? '')) {
      const kind = seen.has(text) ? '' : sort(text);
      seen.add(text);
      if (repo === 'you' && !MINE.test(text)) continue; // the rest belongs to some project
      if (kind && !text.includes('[hidden')) all.push({ text, kind, repo, at: x.at || '', calm: !HEATED.test(text) });
    }
    const said = [...(p.quotes ?? []), ...(p.excerpts ?? [])].flatMap((x) => sentences(x.text ?? '').map((text) => ({ text, at: x.at || '', own: own(x) })));
    const late = (x) => { // a later word on the same date
      const what = EVENT.exec(x.text)?.[1].toLowerCase();
      return x.kind === 'fact' && what ? said.filter((y) => y.at > x.at && y.text !== x.text && DAY.test(y.text) && (y.text.toLowerCase().includes(what) || MOVED.test(y.text) && !EVENT.test(y.text))).sort((a, b) => (a.at < b.at ? 1 : -1))[0] : null;
    };
    for (const x of [...all]) {
      const y = late(x);
      if (!y) continue;
      all.splice(all.indexOf(x), 1);
      if (y.own && EVENT.test(y.text) && !y.text.includes('[hidden') && y.text.length <= 170 && !/\?/.test(y.text) && !all.some((a) => a.text === y.text)) all.push({ text: y.text, kind: 'fact', repo, at: y.at, calm: !HEATED.test(y.text) });
    }
    all.sort((a, b) => b.calm - a.calm || (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)); // then the newest wording
    let got = 0;
    const kinds = new Set();
    for (const first of [true, false]) for (const x of all) { // different kinds before two of one kind
      if (got >= limit || out.length >= max || (first && kinds.has(x.kind)) || out.some((o) => similar(o.text, x.text) > 0.45)) continue;
      kinds.add(x.kind); out.push({ text: x.text, kind: x.kind, repo: x.kind === 'rule' && MANNER.test(x.text) ? 'you' : x.repo, at: x.at }); got++;
    }
  };
  const many = result.projects.length > 1 ? 2 : max;
  result.projects.forEach((p, i) => { if (slugs[i]) from(p, slugs[i], many); });
  if (result.you) from(result.you, 'you', 2);
  return out;
}
