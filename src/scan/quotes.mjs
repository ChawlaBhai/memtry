// Picks out sentences where the person set a rule, took a decision or said what they like. No AI, only patterns.

const RULE = [
  /\b(always|never|from now on|going forward|every ?time|at all times|under no circumstances|make sure (you|to|that|it)|do ?n[o']?t ever|must (not|always|never|be|have)|should (never|always|not)|remember (that|to|this)|keep in mind|hard rule|the rule is|no matter what)\b/i,
  /^(please )?(do not|don'?t|stop|avoid|only use|use only|no more)\b/i,
  /\b(hamesha|kabhi (nahi|mat|bhi nahi)|mat (karo|karna|kar|likho|use)|zaroor|yaad rakh\w*|dhyan rakh\w*|aage se|ab se)\b/i,
  /(हमेशा|कभी नहीं|मत कर|याद रख|अब से)/,
  /\b(siempre|nunca|a partir de ahora|toujours|jamais|désormais|immer|niemals|ab jetzt|sempre|mai più)\b/i,
];
const DECISION = [
  /\b(we|i)('ve| have)? (decided|agreed|chose|picked|settled on|finali[sz]ed|dropped|scrapped|switched to|moved (away )?from)\b/i,
  /\b(let'?s|we('ll| will| are going to| should)?) (go with|stick (with|to)|drop|use|switch to|keep it|call it|not (use|do))\b/i,
  /\b(instead of|rather than|the reason (is|was)|that'?s why|because we)\b/i,
  /\b(final(ly)? (decision|name|price|version)|is final|rejected|not going (with|to use)|is (dead|parked|on hold|coming soon))\b/i,
];
const LIKING = [
  /\bi (really |actually |just |kind of |also )?(want|need|prefer|like|love|hate|don'?t (like|want|need)|dislike|expect)\b/i,
  /\b(my (name|email|company|goal|budget|deadline|brand|style|setup|phone|laptop|team|client|audience|user)s? (is|are))\b/i,
  /\b(too (generic|boring|slow|corporate|loud|much|small|big)|looks (bad|cheap|generic|like ai)|not what i)\b/i,
];

const CORRECTION = [
  /\b(i|we) (already |just |clearly |literally )?(told|said|asked|mentioned|explained)( to)? (you|u|it|this|that|before|earlier|for)\b/i,
  /\b(that'?s|this is|it'?s|its|you'?re|u r|you are|totally|completely|still|got it|all) (just |so |also |all )?(wrong|incorrect|not (right|correct|working|what|how|like))\b/i,
  /\b(not (at all )?(what|how|like) (i|we)|why (did|are|do|would|the hell) (you|u|did)|again and again|worse than|scrap (this|that|it|everything)|undo (this|that|it)|instead,? (i|it|make|do|use))\b/i,
  /^(no|nope|nah|nahi|wrong)\b[ ,.!]+\S+ \S+/i,
];
const REASON = /\b(because|bcz|coz|cuz|so that|the reason|that'?s why|otherwise|since (it|we|i|people|they|the)|kyunki|kyuki|taaki|isliye)\b/i;
const WEAK = /^(so |and |now |okay |ok |also |bro |please |pls |but )*(i (just )?(want|need) (you|u) to|can (you|u)|could you|give me|show me|check|continue)\b/i; // asked for once, not standing

/** @returns {'rule'|'correction'|'decision'|'preference'|''} */
export function kindOf(s) {
  if (RULE.some((r) => r.test(s))) return 'rule';
  if (CORRECTION.some((r) => r.test(s))) return 'correction';
  if (DECISION.some((r) => r.test(s))) return 'decision';
  if (LIKING.some((r) => r.test(s))) return 'preference';
  return '';
}
/** How much a sentence teaches the next agent. 0: nothing that lasts. */
export function weigh(s, kind = kindOf(s)) {
  const reason = REASON.test(s);
  if (!kind) return reason ? 1.5 : 0;
  return { rule: 4, correction: 3.5, decision: 3.5, preference: 1.5 }[kind] + (reason ? 1.5 : 0) - (WEAK.test(s) ? (kind === 'preference' ? 1.2 : 1.5) : 0);
}

export function sentences(text) {
  return text.split(/(?<=[.!?।])\s+|\n+/).map((s) => s.replace(/^[\s>*•\-\d.)]+/, '').replace(/\s+/g, ' ').trim()).filter((s) => s.length >= 12);
}

const codeish = (s) => (s.match(/[{}<>;=|\\$]/g) || []).length > s.length * 0.02 + 1 || /^(at |error|warn|npm |\/|import |const |function )/i.test(s);

/** @returns {{text:string, kind:string, w:number}[]} at most `max` per message */
export function quotesIn(text, max = 6) {
  const out = [];
  for (let s of sentences(text)) {
    if (codeish(s)) continue;
    if (s.length > 320) { // dictated, no full stops: keep the part around the signal
      const all = [...RULE, ...CORRECTION, ...DECISION, ...LIKING];
      const at = Math.min(...all.map((r) => { const i = s.search(r); return i < 0 ? 1e9 : i; }));
      if (at === 1e9) continue;
      const from = Math.max(0, at - 80);
      s = (from ? '…' + s.slice(from).replace(/^\S*\s/, '') : s).slice(0, 320).replace(/\s\S*$/, '') + '…';
    }
    const kind = kindOf(s);
    if (kind) out.push({ text: s, kind, w: weigh(s, kind) });
  }
  return out.sort((a, b) => b.w - a.w).slice(0, max);
}
