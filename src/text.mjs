// Words, search, likeness, clashes and secrets. Pure: no Node imports, so the same file runs in a browser.

/** @typedef {{id:string,text:string,extra?:string}} Doc  `extra` counts for less (heading, tags) */

const STOP = new Set((
  'a an the this that these those there here it its i im ive id me my mine we us our ours you your yours he him his she her hers they them their ' +
  'is am are was were be been being do does did done doing have has had having will would shall should can could may might must ' +
  'and or but if then else so than as of in on at by for with from to into onto over under about above below up down out off through between per via ' +
  'not no nor never dont always ever just also too very really only even still again once any some all each every both either neither such own same other another ' +
  'what which who whom whose when where why how whats ok okay yes yeah please thanks thank hi hello hey let lets now get got go going gonna want wanna need needs like ' +
  'make made makes thing things stuff something anything everything one kind sort bit lot much many more most less few ' +
  'll ve re d s t m vs etc eg ie http https www com ' +
  // Hinglish
  'hai hain ho hun hoon hu tha thi the ka ki ke ko se mein mai main me par pe aur ya bhi hi to toh na nahi nahin mat kya kyu kyun kaise kaisa kaunsa kaunsi kaunse konsa konsi kab kahan kaha kaun kis kisi koi kuch ' +
  'ye yeh wo woh vo is us ab abhi phir fir bas haan han ji mera meri mere tera teri tum tu aap apna apni hum humne maine mujhe tujhe usko isko karo karna kar kiya karke wala wali wale raha rahi rahe ' +
  'kitna kitne kitni chahiye hota hoti gaya gayi bolo batao bata yaar bhai acha accha theek thik ' +
  // Hindi
  'है हैं हो हूँ हूं था थी थे का की के को से में पर और या भी ही तो ना न नहीं मत क्या क्यों कैसे कैसा कब कहाँ कहां कौन किस कोई कुछ यह ये वह वो इस उस अब अभी फिर बस हाँ जी मेरा मेरी मेरे ' +
  'तेरा तुम तू आप अपना अपनी अपने हम मैं मैंने मुझे कर करो करना किया करके वाला वाली वाले रहा रही रहे चाहिए होता होती गया गयी एक ने'
).split(' '));

// Words that mean the same thing for search. One line, one idea. English, Hinglish, Hindi.
const GROUPS = `
price pricing cost charge fee rate amount paisa paise kimat keemat daam kitne kitna rupees rupaye कीमत दाम पैसा पैसे कितना कितने
deploy deployment host hosting live ship release publish production
domain url address website site link
database db storage datastore
auth authentication login signin signup password otp
error bug issue crash broken fails failing problem dikkat gadbad समस्या
fix repair resolve solve patch theek
test tests testing spec
colour color shade palette rang रंग
font typeface typography
phone mobile handset smartphone samsung redmi pixel oneplus xiaomi फोन
laptop computer mac macbook machine workstation
folder directory path repo repository
picture image photo screenshot logo icon asset tasveer तस्वीर फोटो
video clip film reel recording
email mail inbox gmail
message chat whatsapp dm sms text
language bhasha भाषा hindi english hinglish
name called naam named title नाम
birthday born birth birthdate janmdin जन्मदिन
wife husband spouse partner patni पत्नी
mother mom mum maa mummy माँ मां
father dad papa पापा पिता
brother bhai sibling भाई
sister behen didi बहन
friend dost यार दोस्त
doctor hospital clinic dawai medicine medication tablet antibiotic antibiotics penicillin prescription prescribe डॉक्टर दवा दवाई
allergy allergic
food eat khana diet meal eating खाना
drink tea chai coffee पीना चाय
home house ghar flat apartment घर
live lives lived living based rehta rehti reside stay रहता रहते रहना
city town shehar शहर
work job office kaam employer काम
money finance budget kharcha spend spending expense expenses खर्च
revenue sales income mrr turnover kamai earnings
customer client user reader buyer grahak ग्राहक
investor funding fund raise vc angel
payment pay billing checkout gateway payout भुगतान
deadline due date launch launching launched tareekh तारीख
meeting call standup sync appointment
schedule time timing hours clock samay baje समय बजे
morning subah सुबह
night evening raat shaam रात शाम
server backend api service
frontend ui interface screen page design look
style tone voice writing copy wording
rule rules policy guideline niyam नियम
decision decided decide chose chosen choose pick picked faisla फैसला
reason because wajah why kyu
plan roadmap next milestone
task todo pending baaki remaining
package dependency library module npm
manager tooling
key secret token credential chaabi
error log logs logging logger
backup snapshot copies
notification push alert reminder
map maps mapping navigation route naksha नक्शा
bike motorcycle motorbike biker
car vehicle gaadi गाड़ी
trip travel journey yatra safar यात्रा
exam test paper mock pariksha परीक्षा
book reading kitaab किताब
music song gaana गाना
dog puppy kutta कुत्ता
exercise workout gym fitness running kasrat
sleep neend नींद
colleague teammate team member
hire hiring recruit employee staff
size width height dimension limit maximum max
fast speed performance slow quick latency tez
version release build
license licence licensing mit apache gpl opensource
internet offline online wifi network connection
big biggest large largest huge
small smallest tiny little
privacy private personal
framework stack tech technology built
android kotlin apk
ios iphone swift
teach learn study padhai course पढ़ाई
like likes love loves favourite favorite prefer prefers preferred preference pasand पसंद
hate dislike avoid
remove delete drop hatao
buy purchase order kharid
gift present tohfa
animation motion transition
theme dark light mode
branch git merge commit
cron job scheduled scheduler
cache caching cached redis
queue worker background
model llm ai
script tool command cli
security safe safety encryption encrypted
region country bharat india
sell selling sold sale
shop store dukaan dukan dukaandaar shopkeeper दुकान दुकानदार
week weekly hafta hafte sunday हफ्ता रविवार
month monthly mahina mahine महीना महीने
day daily roz din रोज दिन
report reports रिपोर्ट
owner malik मालिक
child kid kids bachcha bachche baby बच्चा बच्चे
daughter beti बेटी
son beta बेटा
water paani पानी
rent kiraya किराया
tax gst
invoice bill bills
owner founder founded boss
account accounts register registration signup sign login profile member
order orders ship shipping deliver delivery courier parcel dispatch
server host hosting machine vps cloud
font text type lettering heading headings
function functions method class module
api rest graphql endpoint endpoints rpc webhook
country countries india abroad europe international outside export
refund refunds return returns exchange cancel cancellation
discount discounts sale offer offers coupon
store shop outlet branch showroom
open opens opening close closes closed closing
holiday holidays leave vacation off
teacher tutor instructor coach mentor
student students pupil learner
contract agreement terms legal sign signed
salary wage wages pay income
office workplace remote coworking
team staff people employees crew
packaging box packed packing wrap
material fabric cotton steel wood metal plastic leather
size sizes small medium large
flavour taste spicy sweet salty
weight kg gram grams heavy light
length long short minutes hours duration last lasts takes
frequency daily weekly monthly yearly every once
responsible charge handles manages owns runs lead leads
stored storage kept saved keep keeps
allowed allow permitted forbidden banned
vertical horizontal portrait landscape orientation
draft final published
currency inr usd dollar rupee
`.trim().split('\n').map((l) => l.split(' '));

const DEV = { 'अ':'a','आ':'aa','इ':'i','ई':'i','उ':'u','ऊ':'u','ऋ':'ri','ए':'e','ऐ':'ai','ओ':'o','औ':'au','क':'k','ख':'kh','ग':'g','घ':'gh','ङ':'n','च':'ch','छ':'chh','ज':'j','झ':'jh','ञ':'n','ट':'t','ठ':'th','ड':'d','ढ':'dh','ण':'n','त':'t','थ':'th','द':'d','ध':'dh','न':'n','प':'p','फ':'f','ब':'b','भ':'bh','म':'m','य':'y','र':'r','ल':'l','व':'v','श':'sh','ष':'sh','स':'s','ह':'h','ा':'aa','ि':'i','ी':'i','ु':'u','ू':'u','ृ':'ri','े':'e','ै':'ai','ो':'o','ौ':'au','ं':'n','ँ':'n','ः':'','ॉ':'o','ऑ':'o' };
const isCons = (c) => c >= 'क' && c <= 'ह';

/** Rough Latin spelling of a Devanagari word, the way people type it. */
export function latin(word) {
  let out = '';
  const w = [...word];
  for (let i = 0; i < w.length; i++) {
    const c = w[i], n = w[i + 1];
    if (c === '्') continue;
    out += DEV[c] ?? '';
    if (isCons(c) && n !== undefined && (isCons(n) || n === 'ं' || n === 'ँ')) out += 'a';
  }
  return out;
}

const VOWEL = /[aeiouy]/;
/** Light stemming, same treatment for index and query. */
export function stem(w) {
  if (/^[\u0900-\u097f]/.test(w)) return w.length > 3 ? w.replace(/(ियों|ियाँ|ियां|ाओं|ाएं|ों|ें|ीं|ाँ|ां)$/, '').replace(/[ाीेो]$/, '') || w : w;
  if (w.length <= 3 || !/^[a-z]+$/.test(w)) return w;
  if (w.endsWith('ies') && w.length > 4) w = w.slice(0, -3) + 'y';
  else if (/(ss|x|ch|sh|zz)es$/.test(w)) w = w.slice(0, -2);
  else if (w.endsWith('s') && !/(ss|us|is)$/.test(w)) w = w.slice(0, -1);
  if (w.length <= 3) return w;
  for (const suf of ['ing', 'ed', 'ly']) {
    if (!w.endsWith(suf)) continue;
    const base = w.slice(0, -suf.length);
    if (base.length < 3 || !VOWEL.test(base) || (suf === 'ed' && base.endsWith('e'))) break;
    w = base;
    if (suf !== 'ly' && /([bdfgmnprt])\1$/.test(w)) w = w.slice(0, -1);
    break;
  }
  if (w.length > 7 && w.endsWith('ment')) w = w.slice(0, -4);
  if (w.length > 3 && w.endsWith('e')) w = w.slice(0, -1);
  return w;
}

const WORD = /\d[\d,]*(?:\.\d+)*\p{L}*|[\p{L}\p{M}][\p{L}\p{M}\p{N}]*/gu;
const CJK = /[\u3040-\u30ff\u3400-\u9fff\u0e00-\u0e7f]/;

/** Lower-cased words in order, nothing dropped. */
export function words(s) {
  s = String(s ?? '').normalize('NFKC').replace(/[\u200b-\u200d\ufeff\u093c]/g, '')
    .replace(/n['’]t\b/gi, ' not').replace(/(\p{Ll})(\p{Lu}\p{Ll})/gu, '$1 $2').toLowerCase();
  if (/[\u00c0-\u024f]/.test(s)) s = s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').normalize('NFC');
  const out = [];
  for (let m of s.match(WORD) ?? []) {
    if (/^\d/.test(m)) {
      const [, num, unit] = /^([\d,.]*\d)(.*)$/.exec(m);
      const n = num.replace(/,/g, '');
      if (unit === 'k') out.push(String(Math.round(parseFloat(n) * 1000)));
      else if (!unit || /^(st|nd|rd|th)$/.test(unit)) out.push(n);
      else if (unit.length > 1) out.push(n, unit);
      else out.push(n + unit);
    } else if (CJK.test(m) && m.length > 2) {
      for (let i = 0; i < m.length - 1; i++) out.push(m.slice(i, i + 2));
    } else out.push(m);
  }
  return out;
}

/** Search tokens: stemmed, filler words dropped. Devanagari words also give their Latin spelling. */
export function tokens(s) {
  const out = [];
  for (const w of words(s)) {
    if (STOP.has(w) || (w.length === 1 && !/\d/.test(w) && w < '\u0900')) continue;
    const t = stem(w);
    out.push(t);
    if (w >= '\u0900' && w <= '\u097f') { const l = latin(w); if (l.length > 2) out.push(stem(l)); }
  }
  return out;
}

// Request words. They count, but only a little: "add", "use" and "show" say how, never what
export const SOFT = new Set('use uses using used add set put show tell give check find create write update change help explain look see say said know think try work works working able possible right best good new old current currently first last today tomorrow yesterday time way want wants please maybe actually basically really should project app code user users screen page file files word words text line lines build built function variable comment comments output import imports list start run fix repair refactor debug rename test bug error issue finish explain done'.split(' ').map(stem));

const ALIKE = new Map();
for (const g of GROUPS) {
  const set = [...new Set(g.flatMap((w) => [stem(w)]))];
  for (const w of set) ALIKE.set(w, [...new Set([...(ALIKE.get(w) ?? []), ...set])]);
}

/** Rough token count, on the high side. */
export function estimate(s) {
  s = String(s ?? '');
  let ascii = 0, other = 0;
  for (let i = 0; i < s.length; i++) s.charCodeAt(i) < 128 ? ascii++ : other++;
  return Math.ceil(ascii / 3.8 + other / 1.6);
}

// ---------------------------------------------------------------- search

// Questions ask for a kind of answer: "how much", "when". Texts that hold one get a quiet mark.
const MONEY = /[₹$€£]\s?\d|\d\s?(?:rs|rupees?|usd|inr|dollars?|euros?|lakhs?|crores?)\b/i;
const WHEN = /\b(?:mon|tues|wednes|thurs|fri|satur|sun)day|\b(?:january|february|march|april|june|july|august|september|october|november|december)\b|\d\s?(?:am|pm|baje)\b|\b\d{1,2}(?:st|nd|rd|th)\b|\b20\d\d\b|\b(?:every|within) (?:\w+ )?(?:day|night|week|month|hour|minutes?)|रविवार|सोमवार|बजे|हर /i;
const ASKS_MONEY = /\b(?:how much|price|pricing|cost|costs|charge|fees?|kitne ka|kitne ki|kitna paisa|kimat)\b|कितने का|कीमत/i;
const ASKS_WHEN = /\b(?:when|what time|which day|what date|which date|kab|kitne baje|deadline)\b|कब|कितने बजे/i;
const WHY = /\b(?:because|since|reason|came from|comes from|named after|so that|kyunki|isliye|due to|after losing|too (?:slow|expensive|hard))\b|क्योंकि/i;
const ASKS_WHY = /\b(?:why|reason|kyu|kyun|kyon|how come)\b|क्यों/i;
// "Which package manager?" is answered by a note that only says pnpm
const ASKS_ONE = Object.entries({ packages: 'package manager', database: 'database|db', payments: 'payments?(?: gateway| provider| method)?', host: 'host(?:ing)?', framework: 'framework', colour: 'colou?rs?', language: 'language', css: 'css(?: framework)?' })
  .map(([c, w]) => [c, new RegExp(`\\b(?:which|what|konsa|kaunsa|konsi|kaunsi)\\s+(?!is\\b|are\\b)(?:\\w+\\s+)?(?:${w})\\b|\\b(?:which|what)\\b.{2,30}\\bus(?:e|ing) (?:for|as) (?:the |our |a )?(?:${w})\\b|\\b(?:${w}) (?:konsa|kaunsa|konsi|kaunsi)\\b`, 'i')]);
const marks = (s) => [WHY.test(s) && '#why', MONEY.test(s) && '#money', WHEN.test(s) && '#when', ...new Set(words(s).map((w) => VALUE_OF.get(stem(w))).filter((c) => CAT_SUBJECT[c] || c === 'css').map((c) => `#is-${c}`))].filter(Boolean);
/** Question words for search(): tokens plus what kind of answer is asked for. */
export const asks = (s) => [...tokens(s), ...[ASKS_MONEY.test(s) && '#money', ASKS_WHEN.test(s) && '#when', ASKS_WHY.test(s) && '#why', ...ASKS_ONE.filter(([, r]) => r.test(s)).map(([c]) => `#is-${c}`)].filter(Boolean)];

/** @param {Doc[]} docs */
export function buildIndex(docs) {
  const ids = [], lens = [], terms = Object.create(null);
  let total = 0;
  docs.forEach((d, i) => {
    const tf = new Map();
    for (const t of tokens(d.text)) tf.set(t, (tf.get(t) ?? 0) + 1);
    let len = 0;
    for (const n of tf.values()) len += n;
    if (d.extra) for (const t of tokens(d.extra)) if (!tf.has(t)) tf.set(t, 0.5);
    for (const t of marks(d.text)) tf.set(t, 1);
    for (const [t, n] of tf) (terms[t] ??= []).push(i, n);
    ids.push(d.id); lens.push(len); total += len;
  });
  return { ids, lens, terms, total };
}

/** Edit distance with swaps, giving up above `max`. */
export function distance(a, b, max = 2) {
  if (a === b) return 0;
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let p2 = [], p = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const c = [i];
    let low = i;
    for (let j = 1; j <= b.length; j++) {
      c[j] = Math.min(p[j] + 1, c[j - 1] + 1, p[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) c[j] = Math.min(c[j], p2[j - 2] + 1);
      if (c[j] < low) low = c[j];
    }
    if (low > max) return max + 1;
    p2 = p; p = c;
  }
  return p[b.length];
}

/** How alike two words sound or look: 1 same, 0 unrelated. Made for typos and dictation. */
export function near(a, b) {
  if (a === b) return 1;
  const min = Math.min(a.length, b.length);
  if (min < 4 || /\d/.test(a + b)) return 0;
  const d = distance(a, b, 2);
  if (d === 1 && (min >= 5 || a[0] === b[0])) return 0.8;
  if (d === 2 && min >= 7 && a[0] === b[0]) return 0.65;
  if (min >= 5 && Math.abs(a.length - b.length) <= 3 && (a.startsWith(b) || b.startsWith(a))) return 0.6;
  return 0;
}

const letters = (w) => { let b = 0; for (let i = 0; i < w.length; i++) b |= 1 << (w.charCodeAt(i) & 31); return b; };
const count = (x) => { let n = 0; while (x) { x &= x - 1; n++; } return n; };
const own = (o, k) => (Object.prototype.hasOwnProperty.call(o, k) ? o[k] : undefined);

/**
 * BM25 over one index or several (one per project).
 * Returns [{id, index, i, score, coverage, hits}] best first. `coverage` is how much of the question's
 * weight this text answers (0..1), `known` the same without words no text here has; `hits` are the words it answers.
 * opts: limit, fuzzy (true), weight(indexNumber, i) → multiplier (0 skips), drop: words to leave out.
 */
export function search(index, q, opts = {}) {
  const parts = Array.isArray(index) ? index : [index];
  let n = 0, total = 0;
  for (const p of parts) { n += p.ids.length; total += p.total; }
  if (!n) return [];
  const avg = total / n || 1;
  const list = (Array.isArray(q) ? q : asks(q));
  const qs = [...new Set(list)].filter((t) => !opts.drop?.has(t)).slice(0, 80);
  const df = (t) => { let c = 0; for (const p of parts) c += (own(p.terms, t)?.length ?? 0) / 2; return c; };
  const idf = (c) => Math.log(1 + (n - c + 0.5) / (c + 0.5));
  let vocab = null;
  const plan = [];
  for (let k = 0; k < qs.length; k++) {
    const t = qs[k], alts = new Map();
    if (t.startsWith('#is-') && !df(t)) continue; // no note holds one: nothing to expect
    if (df(t)) alts.set(t, 1);
    for (const a of ALIKE.get(t) ?? []) if (a !== t && df(a)) alts.set(a, 0.6);
    if (!alts.has(t) && opts.fuzzy !== false && t.length >= 4 && !/^\d/.test(t)) {
      if (!vocab) { vocab = []; for (const p of parts) for (const v of Object.keys(p.terms)) if (v.length > 3 && !/\d/.test(v)) (vocab[v.length] ??= []).push(v); }
      const close = [], bits = letters(t), met = new Set();
      for (let n = t.length - 3; n <= t.length + 3; n++) for (const v of vocab[n] ?? []) {
        if (count(bits ^ letters(v)) > (v[0] === t[0] && t.length > 6 ? 4 : 2) && !v.startsWith(t) && !t.startsWith(v) || met.has(v)) continue; // too different to be a slip
        met.add(v);
        const s = near(t, v);
        if (s) close.push([v, s]);
      }
      close.sort((a, b) => b[1] - a[1]);
      for (const [v, s] of close.slice(0, 5)) alts.set(v, Math.max(alts.get(v) ?? 0, s * 0.85));
    }
    for (const j of [k - 1, k + 1]) { // "school bus" finds "schoolbus"
      if (!qs[j] || (qs[j] + t).includes('#')) continue;
      const joined = j < k ? qs[j] + t : t + qs[j];
      if (df(joined)) alts.set(joined, 1);
    }
    const c = [...alts.keys()].reduce((s, a) => s + df(a), 0);
    const exact = df(t);
    plan.push({ t, alts, idf: idf(alts.size ? Math.min(n, exact || c) : 0) * (SOFT.has(t) ? 0.35 : t[0] === '#' ? 0.6 : 1) });
  }
  const all = plan.reduce((s, p) => s + p.idf, 0) || 1, met = plan.reduce((s, p) => s + (p.alts.size ? p.idf : 0), 0) || 1;
  const hits = new Map();
  parts.forEach((p, pi) => {
    for (const term of plan) {
      const best = new Map();
      for (const [a, w] of term.alts) {
        const post = own(p.terms, a);
        if (!post) continue;
        for (let x = 0; x < post.length; x += 2) {
          const i = post[x], tf = post[x + 1];
          const s = w * (tf * 2.2) / (tf + 1.2 * (0.6 + 0.4 * p.lens[i] / avg));
          const old = best.get(i);
          if (!old || s > old[0]) best.set(i, [s, w * Math.min(1, tf)]);
        }
      }
      for (const [i, [s, w]] of best) {
        const key = pi * 1e7 + i;
        let h = hits.get(key);
        if (!h) hits.set(key, (h = { index: pi, i, score: 0, got: 0, hits: [] }));
        h.score += s * term.idf; h.got += w * term.idf; h.hits.push(term.t);
      }
    }
  });
  const out = [];
  for (const h of hits.values()) {
    const w = opts.weight ? opts.weight(h.index, h.i) : 1;
    if (!w) continue;
    out.push({ id: parts[h.index].ids[h.i], index: h.index, i: h.i, score: h.score * w * (0.6 + 0.4 * h.got / all), coverage: h.got / all, known: h.got / met, got: h.got, hits: h.hits });
  }
  out.sort((a, b) => b.score - a.score || (a.id < b.id ? -1 : 1));
  return opts.limit ? out.slice(0, opts.limit) : out;
}

// ---------------------------------------------------------------- likeness and clashes

// Things a person has one of at a time. A different value from the same line is worth a question.
const ONE_OF = Object.entries({
  packages: 'npm pnpm yarn bun', host: 'vercel netlify render railway heroku hetzner aws gcp azure flyio digitalocean firebase cloudflare oracle',
  database: 'postgres postgresql mysql mongodb mongo sqlite supabase dynamodb mariadb firestore planetscale neon',
  payments: 'stripe razorpay dodo paypal paddle lemonsqueezy cashfree payu', framework: 'react vue svelte angular nextjs nuxt remix astro solid flutter',
  colour: 'red blue green amber orange yellow purple violet pink black white grey gray teal cyan brown gold beige maroon navy',
  day: 'monday tuesday wednesday thursday friday saturday sunday', month: 'january february march april may june july august september october november december jan feb mar apr jun jul aug sept sep oct nov dec',
  money: 'free paid', light: 'dark light', open: 'public private', on: 'enabled disabled', way: 'vertical horizontal portrait landscape', hand: 'manual automatic automatically manually',
  food: 'vegetarian vegan nonveg', tabs: 'tabs spaces', part: 'morning afternoon evening night', case: 'lowercase uppercase', repo: 'monorepo polyrepo', css: 'tailwind bootstrap',
  language: 'go golang rust python ruby java kotlin swift typescript javascript php elixir', often: 'daily weekly fortnightly monthly quarterly yearly',
}).flatMap(([k, v]) => v.split(' ').map((w) => [stem(w), k]));
const VALUE_OF = new Map(ONE_OF);
const SAME = { postgresql: 'postgres', mongo: 'mongodb', grey: 'gray', jan: 'january', feb: 'february', mar: 'march', apr: 'april', jun: 'june', jul: 'july', aug: 'august', sept: 'september', sep: 'september', oct: 'october', nov: 'november', dec: 'december', automatically: 'automatic', manually: 'manual', portrait: 'vertical', landscape: 'horizontal' };
const SAME_AS = new Map(Object.entries(SAME).map(([a, b]) => [stem(a), stem(b)]));
const CAT_SUBJECT = { packages: 'package manager', host: 'host deploy', database: 'database db data store', payments: 'payment', framework: 'framework ui built', colour: 'colour color', language: 'language written' };

const NEGATE = new Set('not no never dont cannot without avoid avoids hate hates dislike dislikes nahi nahin mat नहीं मत neither nor against refuse refuses isnt'.split(' '));
const UNNEGATE = new Set('but instead always aur lekin लेकिन par rather'.split(' '));
const FEEL = new Set('like likes love loves enjoy enjoys prefer prefers preferred favourite favorite want wants pasand पसंद use uses used using run runs keep keeps please should must rule prefer always currently actually changed switched moved new newly updated really set sets work works working person says said wants'.split(' '));
const SCOPE = new Set('test tests testing staging dev prod production local locally preview beta backup web website android ios mobile desktop app admin internal old legacy first second other secondary weekend weekday india global globally abroad annual annually except unless'.split(' ').map(stem));
// "X is Y" subjects that have one answer
const ONE_ANSWER = new Set('name colour color address email birthday deadline date owner host domain database manager language framework price cost city role version default primary favourite favorite main title number port size age wife husband spouse boss currency timezone person contact supplier vendor lead mascot font theme naam sister brother mother father mentor landlord doctor capital headline tagline launch slug branch time'.split(' ').map(stem));
const ONE_VERB = new Set('live lives lived based born married deploy deploys deployed hosted launch launches launching ships ship starts start ends end costs charge charges wakes sleeps'.split(' ').map(stem));

// Truly the same word, unlike the wider search groups (tea and coffee are related, never equal)
const EQUAL = new Map(`price pricing cost costs charge charges fee kimat daam
deploy deploys deployed deployment host hosts hosted hosting
colour color colours rang
database db
repo repository
phone mobile handset
folder directory
email mail
picture image photo
birthday janmdin birthdate
wife patni
name naam called named
home house ghar
live lives lived rehta rehti reside resides
launch launches launching launched
error bug
login signin
website site webpage
city shehar
customer client
deadline due
start starts begin begins`.split('\n').flatMap((l) => { const g = l.split(' ').map(stem); return g.map((w) => [w, g[0]]); }));
const canon = (t) => SAME_AS.get(t) ?? EQUAL.get(t) ?? t;

let last = ['', null];
function read(s) { return last[0] === s ? last[1] : readFresh(s); }
/** Keep one text ready, for comparing it with many. */
export const hold = (s) => { last = ['', null]; last = [s, readFresh(s)]; };
function readFresh(s) {
  // the old value named in an update ("from 3000 to 4100", "instead of npm") is not a claim about today
  const text = String(s).replace(/\bfrom\s+\S+(\s+\S+)?\s+(?=to\b)/gi, ' ').replace(/\b(instead of|rather than|no longer on|was|used to be)\s+[^\s,.;]+/gi, ' ');
  const sign = new Map(), nums = [], cats = new Map(), content = new Set();
  let neg = false, sincePunct = 0;
  for (const piece of text.split(/([,;.!?](?=\s|$)|\s[-–(]\s?|\n)/)) {
    if (/^([,;.!?]|\s?[-–(]\s?|\n)$/.test(piece)) { neg = false; sincePunct = 0; continue; }
    for (const w of words(piece.replace(/\b(?:stop|stopped|quit)\s+(?=\w+ing\b)/gi, 'not '))) {
      sincePunct++;
      if (NEGATE.has(w)) { neg = true; if (/^(nahi|nahin|mat|नहीं|मत)$/.test(w)) for (const k of [...content].slice(-2)) sign.set(k, -1); continue; }
      if (UNNEGATE.has(w)) { neg = false; continue; }
      if (STOP.has(w) || FEEL.has(w)) continue;
      const t = stem(w);
      if (/^\d/.test(w)) { nums.push(w); continue; }
      const cat = VALUE_OF.get(t);
      const c = cat ? (SAME_AS.get(t) ?? t) : canon(t);
      if (cat) (cats.get(cat) ?? cats.set(cat, new Set()).get(cat)).add(c);
      content.add(c);
      sign.set(c, neg ? -1 : 1);
    }
  }
  return { sign, nums, cats, content };
}

/** 0..1, how much two notes say the same thing. */
export function similar(a, b) {
  const A = read(a), B = read(b);
  const x = new Set([...A.content, ...A.nums]), y = new Set([...B.content, ...B.nums]);
  if (!x.size || !y.size) return String(a).trim().toLowerCase() === String(b).trim().toLowerCase() ? 1 : 0;
  let both = 0;
  for (const t of x) if (y.has(t)) both++;
  let s = (2 * both) / (x.size + y.size);
  for (const [t, v] of A.sign) if (B.sign.has(t) && B.sign.get(t) !== v) return Math.min(s, 0.5);
  if (A.nums.join() !== B.nums.join() && A.nums.length + B.nums.length) s = Math.min(s, 0.8);
  return s;
}

/** Does the text itself say that something changed? */
export const isUpdate = (s) => /\b(now|no longer|not any ?more|changed?|switched|moved|migrated|instead of|updated?|renamed|replaced|bumped|raised to|from \S+ to|ab se)\b|अब/i.test(String(s));

const diff = (a, b) => [...a].filter((t) => !b.has(t));

/**
 * Could these two not both be true? Returns null, or {type:'sense'|'value', about, why}.
 * Careful by design: silence when the subjects differ ("site on port 3000", "api on port 4000").
 */
export function clash(a, b) {
  const A = read(a), B = read(b);
  if (!A.content.size && !A.nums.length || !B.content.size && !B.nums.length) return null;
  const shared = [...A.content].filter((t) => B.content.has(t));
  const small = Math.min(A.content.size, B.content.size);

  // opposite sense about the same thing
  const opposed = shared.filter((t) => A.sign.get(t) !== B.sign.get(t));
  const scoped = [...diff(A.content, B.content), ...diff(B.content, A.content)].some((t) => SCOPE.has(t));
  if (opposed.length && !scoped && !(diff(A.content, B.content).length && diff(B.content, A.content).length)) {
    const enough = shared.length / small;
    const big = Math.max(A.content.size, B.content.size);
    if (enough >= 0.6 && (shared.length >= 2 || big <= 3)) return { type: 'sense', about: opposed[0], why: 'one says yes, the other says no' };
  }

  // "Fixed the crash on 12 May", "Fixed the crash on 3 June": two things that happened, both true
  if (event(a) && event(b)) return null;

  const frame = (P) => new Set([...P.content].filter((t) => !VALUE_OF.has(t)));
  const fa = frame(A), fb = frame(B);
  const la = diff(fa, fb), lb = diff(fb, fa), common = [...fa].filter((t) => fb.has(t));
  const generic = (t, cat) => cat && CAT_SUBJECT[cat]?.split(' ').some((w) => canon(stem(w)) === t);

  // same line, another number
  if (A.nums.length && B.nums.length && common.length && !scoped) {
    const na = A.nums.filter((x) => !B.nums.includes(x)), nb = B.nums.filter((x) => !A.nums.includes(x));
    const sameMoney = money(a) === money(b);
    // Months belong to the value ("7 December", "3 January"). Any other word that differs on both sides makes them
    // two subjects: "monthly plan" and "yearly plan", "web" and "app".
    const rest = (P, Q) => [...P.content].some((t) => !Q.content.has(t) && VALUE_OF.get(t) !== 'month');
    if (!(rest(A, B) && rest(B, A)) && na.length && nb.length && sameMoney && !(la.length && lb.length) && Math.max(la.length, lb.length) <= 3 ) {
      return { type: 'value', about: common.join(' '), why: `${na[0]} or ${nb[0]}` };
    }
  }
  // same line, another value of a thing there is one of
  for (const [cat, va] of A.cats) {
    const vb = B.cats.get(cat);
    if (!vb || scoped) continue;
    const pa = [...va].filter((t) => A.sign.get(t) > 0), pb = [...vb].filter((t) => B.sign.get(t) > 0);
    if (!pa.length || !pb.length || pa.some((t) => pb.includes(t))) continue;
    const ra = la.filter((t) => !generic(t, cat)), rb = lb.filter((t) => !generic(t, cat));
    if (ra.length && rb.length) continue;
    if (Math.max(ra.length, rb.length) > (common.length ? 2 : 1)) continue;
    if (!common.length && !CAT_SUBJECT[cat]) continue;
    // Only an answer counts, and answers come last: "the app is free", not "the free plan has ads"
    if (!pa.some((t) => lastWord(a, t)) || !pb.some((t) => lastWord(b, t))) continue;
    return { type: 'value', about: common.join(' ') || cat, why: `${pa[0]} or ${pb[0]}` };
  }
  // "X is Y" where X has one answer
  const ia = isLine(a), ib = isLine(b);
  if (ia && ib && !scoped && money(a) === money(b) && ia.key && ia.key === ib.key && ia.one && ia.val.length && ib.val.length && ia.val.length <= 4 && ib.val.length <= 4 &&
      !ia.val.some((t) => ib.val.includes(t))) return { type: 'value', about: ia.key, why: 'two different answers' };
  // "packed by Meena" / "packed by Ravi"
  const ba = byWhom(a), bb = byWhom(b);
  if (ba && bb && !scoped && ba.key === bb.key && ba.who !== bb.who) return { type: 'value', about: ba.key, why: `${ba.who} or ${bb.who}` };
  // "The office is in Pune" / "The office is in Goa"
  if (ia && ib && !scoped && ia.key && ia.key === ib.key && ia.place && ib.place && !ia.val.some((t) => ib.val.includes(t))) return { type: 'value', about: ia.key, why: 'two different places' };
  // "lives in Delhi" / "lives in Mumbai"
  if (common.length && !scoped && common.some((t) => ONE_VERB_C.has(t)) && common.every((t) => ONE_VERB_C.has(t) || fa.size > 2) && la.length === 1 && lb.length === 1 && !A.nums.length && !B.nums.length
      && fa.size <= 3 && fb.size <= 3 && lastWord(a, la[0]) && lastWord(b, lb[0])) return { type: 'value', about: common.join(' '), why: 'two different answers' };
  return null;
}
// A thing that was done, with the day it was done on. "Launch moved to 3 June" is no event: it changes a plan.
const DATED = /\b(?:on|in|at|since|by)\s+(?:the\s+)?(?:\d|(?:mon|tues|wednes|thurs|fri|satur|sun)day|jan|feb|mar|apr|may\b|jun|jul|aug|sep|oct|nov|dec)/i;
const PAST = '(?!(?:mov|chang|renam|rais|updat|schedul|postpon|reschedul|need|bas|nam|call)ed\\b)(?:\\w{2,}ed|met|sent|paid|went|bought|sold|got|gave|made|wrote|built|ran|spoke|told|had|held|won|lost|saw|took|came|left|flew|found|broke|shipped)';
const EVENT = new RegExp(`^(?:(?:i|we|he|she|they|you)\\s+)?${PAST}\\b|^.{2,60}?\\b(?:was|were|got)\\s+${PAST}\\b`, 'i');
const event = (s) => DATED.test(s) && EVENT.test(String(s).trim());
const ONE_VERB_C = new Set([...ONE_VERB].map(canon));
const money = (s) => (/[₹]|\b(inr|rs|rupees?)\b/i.test(s) ? 'inr' : /\$|\busd\b/i.test(s) ? 'usd' : /€/.test(s) ? 'eur' : '');
function byWhom(s) {
  const m = /^(.{4,80}?)\s+(?:by|via|through)\s+(\S+(?:\s\S+)?)[.!]?$/iu.exec(String(s).trim());
  const key = m && [...new Set(tokens(m[1]).map(canon))].sort().join(' ');
  return key ? { key, who: words(m[2]).join(' ') } : null;
}
const lastWord = (s, t) => { const w = words(s).filter((x) => !STOP.has(x)).map(stem).map((x) => (VALUE_OF.has(x) ? x : canon(x))); return w[w.length - 1] === t || w[w.length - 1] === canon(t) || canon(w[w.length - 1] ?? '') === t; };
function isLine(s) {
  const m = /^(.{2,60}?)(?:\s+(?:is|are|hai|means|will be)\s+|\s*[:=]\s+)(.+)$/iu.exec(String(s).trim());
  if (!m) return null;
  if (/^\S+(?:ed|ing|en)\b/i.test(m[2])) return null; // "is backed up" describes, it doesn't name
  const raw = tokens(m[1]);
  return { place: /^(?:in|at|on|near)\s+\S+(?:\s+\S+)?$/i.test(m[2]), key: [...new Set(raw.map(canon))].sort().join(' '), one: raw.some((t) => ONE_ANSWER.has(t)), val: (tokens(m[2]).length ? tokens(m[2]) : words(m[2])).filter((t) => !FEEL.has(t)) };
}

const LINK = new Set('a an the is are am was were be been it its this that these those our my your we i you he she they their his her please should must shall will do does always'.split(' '));
const ADDS = /\b(?:also|too|another|both|either|like|likes|love|loves|hate|hates|enjoys?|bhi)\b/i;
/**
 * The same sentence with one spot filled differently: "Asha approves deploys", "Ravi approves deploys". They may not both be true.
 * No list of opposites: it looks at the shape. Two bans ("never X", "never Y") and two settings (web, app) live side by side.
 */
export function oneSlot(a, b) {
  if (ADDS.test(a) || ADDS.test(b)) return false;
  const A = words(a).filter((w) => !LINK.has(w)), B = words(b).filter((w) => !LINK.has(w));
  let i = 0, j = 0;
  while (i < A.length && i < B.length && A[i] === B[i]) i++;
  while (j < A.length - i && j < B.length - i && A.at(-1 - j) === B.at(-1 - j)) j++;
  const x = A.slice(i, A.length - j), y = B.slice(i, B.length - j), frame = [...A.slice(0, i), ...(j ? A.slice(-j) : [])];
  if (!x.length || !y.length || x.length > 2 || y.length > 2 || frame.length < Math.min(x.length, y.length)) return false;
  const all = [...x, ...y];
  if (all.some((w) => /^\d/.test(w) || SCOPE.has(stem(w)) || NEGATE.has(w)) || frame.some((w) => NEGATE.has(w))) return false;
  if (x.map((w) => canon(stem(w))).join() === y.map((w) => canon(stem(w))).join()) return false;
  if (frame.some((w) => !STOP.has(w) && !FEEL.has(w))) return true;
  const kind = (l) => l.map((w) => VALUE_OF.get(stem(w))).find(Boolean), akin = x.some((w) => (ALIKE.get(stem(w)) ?? []).some((t) => y.some((v) => stem(v) === t)));
  return frame.length > 0 && (akin || !!kind(x) && kind(x) === kind(y)); // "Use tabs", "Use spaces": two of a kind
}
/** How much of what `a` says is in `b`, 0..1. */
export function covered(a, b) {
  const A = [...new Set(tokens(a))].filter((t) => !SOFT.has(t)), B = new Set(tokens(b));
  return A.length ? A.filter((t) => B.has(t)).length / A.length : 0;
}

/**
 * Notes on the same subject, for a reader to judge: made to miss little, not to be sure.
 * list: [{id, text}] → the same rows with `score`, best first.
 */
export function closest(text, list, limit = 4) {
  const parts = list.map((x) => new Set(words(x.text).map(stem))), df = new Map();
  for (const p of parts) for (const t of p) df.set(t, (df.get(t) ?? 0) + 1);
  const size = list.length + 1, raw = new Set(words(text).map(stem));
  const stop = new Set(words(text).filter((w) => STOP.has(w)).map(stem));
  const weight = (t) => Math.log(1 + size / ((df.get(t) ?? 0) + 0.5)) * (stop.has(t) || STOP.has(t) ? 0.2 : SOFT.has(t) ? 0.6 : /^\d/.test(t) ? 0.5 : 1);
  const mine = [...raw].map((t) => [t, weight(t)]), len = Math.sqrt(mine.reduce((n, [, w]) => n + w * w, 0)) || 1;
  const kinds = new Set(mine.map(([t]) => VALUE_OF.get(t)).filter(Boolean));
  return list.map((x, i) => {
    const p = parts[i];
    let sum = 0, self = 0;
    for (const t of p) { const w = weight(t); self += w * w; }
    for (const [t, w] of mine) {
      if (p.has(t)) sum += w * w;
      else if (!STOP.has(t)) {
        let best = 0;
        for (const a of ALIKE.get(t) ?? []) if (a !== t && p.has(a)) best = Math.max(best, 0.5 * w * weight(a));
        if (!best) for (const u of p) if (near(t, u)) best = Math.max(best, 0.5 * w * weight(u));
        sum += best;
      }
    }
    for (const t of p) if (!raw.has(t) && kinds.has(VALUE_OF.get(t))) sum += 0.4 * weight(t) ** 2;
    return { ...x, score: sum / (len * (Math.sqrt(self) || 1)) };
  }).sort((a, b) => b.score - a.score).filter((x) => x.score >= 0.06).slice(0, limit);
}

// ---------------------------------------------------------------- secrets

// Characters nobody sees: tag letters, direction marks, zero widths. They can carry orders to an agent or split a key in two.
// The joiners stay between Indic letters and emoji, where they mean something.
const UNSEEN = /[\u00ad\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u206f\ufff9-\ufffb\u{e0000}-\u{e0fff}]|(?!^)\ufeff|(?<=[!-~])[\u200c\u200d]+(?=[!-~])/gu;
/** The text without characters that nobody can see. */
export const visible = (s) => String(s ?? '').replace(UNSEEN, '');
/** The text without <!-- comments -->. One walk from front to back, however many of them never close. */
export function uncommented(s) {
  let out = '', at = 0;
  for (;;) {
    const a = s.indexOf('<!--', at), b = a < 0 ? -1 : s.indexOf('-->', a + 4);
    if (b < 0) return out + s.slice(at);
    out += s.slice(at, a); at = b + 3;
  }
}

const digitAndLetter = (v) => /\d/.test(v) && /\p{L}/u.test(v);
const strong = (v) => digitAndLetter(v) && /[^\p{L}\p{M}\p{N}\-_./:]/u.test(v) && !/^(?:\/|#[0-9a-f]{3,8}$)/i.test(v); // Monsoon!2025
/** Words strung together, not something a machine made. */
const wordy = (v) => v.split(/[-_./+]/).every((w) => /^(?:[a-z]{0,24}\d{0,8}|\d+[a-z]{0,2}|[a-z]+\d{0,4})$/i.test(w) && !/^[0-9a-f]{12,}$/i.test(w));
const few = (v, most) => { const w = v.toLowerCase().split(/[^a-z]+/).filter(Boolean); return w.filter((x) => STOP.has(x)).length <= most && new Set(w).size > w.length * 0.7; };
/** A made-up stand-in, or a piece of code, where a secret would be. */
const STANDS = /^(?:change-?_?(?:me|this|it)|replace-?_?me|placeholder|to-?do|tbd|(?:your|insert|enter|replace|example|sample|dummy|put|change)(?:[-_](?:your|my|the|a|an|api|key|here|token|secret|password|goes|this|with|me|access|client|id|app|real|own|value|it|in|string|random|strong|long|new|one))+)$/i;
const CODE = /^(?:await$|(?:req|request|res|response|this|self|props|state|config|cfg|ctx|context|event|body|params|data|user|form|input|options|opts|args|settings|window|document|module|app|creds|credentials|secrets|env|os|process|import)(?:\.[A-Za-z_$][\w$]*)+(?:[([].*)?$)/;
const standsIn = (v) => STANDS.test(v) || CODE.test(v);
/** The check in every IBAN: it can't be a chance. */
const iban = (v) => { const s = v.replace(/ /g, ''); if (s.length < 15 || s.length > 34) return false; let r = 0; for (const c of s.slice(4) + s.slice(0, 4)) for (const d of String(parseInt(c, 36))) r = (r * 10 + +d) % 97; return r === 1; };
const calm = (gap) => !/\b(?:sha\d*|commit|hash|md5|checksum|digest|etag|tx|txn|transaction|block|uuid)\b/i.test(gap);

/** The banks and apps behind the @ of a UPI ID. An email has a dot after it, these have not. */
const UPI = 'ok(?:axis|sbi|icici|hdfcbank)|ybl|ibl|axl|paytm|upi|apl|yapl|rapl|pt(?:axis|hdfc|sbi|yes)|wa(?:axis|hdfcbank|icici|sbi)|(?:jupiter|navi|tap|kotak|idfc|good)axis|axis(?:bank|b|go)?|hdfcbank(?:jd)?|icici|sbi|kotak|kmbl|idfc(?:bank|first)?|freecharge|ikwik|airtel|postbank|pingpay|superyes|yes(?:bank|pay|g)|barodampay|cnrb|unionbank(?:ofindia)?|pnb|idbi|rbl|dbs|federal|indus|jio|fam|slice|naviaxis|amazonpay|bhim';

// kind, pattern, which group holds the secret, a last look at (value, whole match)
const S = (kind, re, group = 0, ok) => ({ kind, re, group, ok });
const SECRETS = [
  S('private key', /-----BEGIN [A-Z ]*PRIVATE KEY(?: BLOCK)?-----[\s\S]*?(?:-----END [A-Z ]*PRIVATE KEY(?: BLOCK)?-----|$)/g),
  S('Stripe key', /\b(?:sk|rk|pk)_(?:live|test)_[A-Za-z0-9]{10,}/g),
  S('webhook secret', /\bwhsec_[A-Za-z0-9+/=]{12,}/g),
  S('Anthropic key', /\bsk-ant-[A-Za-z0-9_-]{16,}/g),
  S('API key', /\bsk-[A-Za-z0-9_-]{20,}/g),
  S('GitHub token', /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,})/g),
  S('GitLab token', /\b(?:glpat-[A-Za-z0-9_-]{16,}|gl[a-z]{1,6}-[A-Za-z0-9_-]{18,})/g, 0, (v) => v.startsWith('glpat-') || /\d/.test(v) && !wordy(v)),
  S('AWS key', /\b(?:AKIA|ASIA)[A-Z0-9]{16}\b/g),
  S('Google key', /\bAIza[A-Za-z0-9_-]{30,}/g),
  S('Google token', /\bya29\.[A-Za-z0-9_-]{20,}/g),
  S('Google secret', /\bGOCSPX-[A-Za-z0-9_-]{20,}/g),
  S('Google code', /(?<![\w/])4\/0A[\w-]{20,}/g),
  S('Slack token', /\bxox[abeoprs]-[A-Za-z0-9-]{10,}/g),
  S('Slack webhook', /https:\/\/hooks\.slack\.com\/services\/[A-Za-z0-9/]+/g),
  S('Discord webhook', /https:\/\/(?:\w+\.)?discord(?:app)?\.com\/api\/webhooks\/[\w/-]+/g),
  S('Discord token', /(?<![\w.-])[MNO][\w-]{22,28}\.[\w-]{6}\.[\w-]{27,}/g),
  S('Razorpay key', /\brzp_(?:live|test)_[A-Za-z0-9]{10,}/g),
  S('npm token', /\bnpm_[A-Za-z0-9]{30,}/g),
  S('SendGrid key', /\bSG\.[A-Za-z0-9_-]{16,}\.[A-Za-z0-9_-]{16,}/g),
  S('Hugging Face token', /\bhf_[A-Za-z0-9]{24,}/g),
  S('Resend key', /\bre_[A-Za-z0-9]{8,}_[A-Za-z0-9]{10,}/g),
  S('Supabase key', /\bsb[ps]?_(?:secret|publishable)?_?[A-Za-z0-9_]{24,}/g),
  S('Vercel token', /\bvc[pkra]_[A-Za-z0-9]{20,}/g),
  S('Airtable token', /\bpat[A-Za-z0-9]{14}\.[0-9a-f]{40,}/g),
  S('Twilio key', /\bSK[0-9a-f]{32}\b/g),
  S('API key', /\b(?:gsk_|xai-|pplx-|r8_|dop_v1_|doo_v1_|shp(?:at|ca|pa|ss)_|lin_(?:api|oauth)_|ntn_|secret_|figd_|dckr_pat_|nvapi-|tvly-|gl(?:sa|c)_|ATATT|ATCTT|EAA[A-Z]|pypi-|sntry[su]_|xapp-|csk-|rpa_|nfp_|bkua_|NRAK-|NRJS-|dt0[cs]\d\d\.|lsv2_[a-z]{2}_|rubygems_|PMAK-|dp\.[a-z]{2}\.|hvs\.|ops_|LTAI|AGE-SECRET-KEY-)[A-Za-z0-9_.=-]{18,}/g),
  S('API key', /\b(?:key-|sk_|dapi)[0-9a-f]{32,}(?:-\d)?\b/g),
  S('API key', /\bfc-[0-9a-f]{32}\b/g),
  S('API key', /\boy2[a-z0-9]{43}\b/g),
  S('API key', /\b\d\/\d{12,20}(?:\/\d{12,20})?:[0-9a-f]{32}\b/g),
  S('token', /\baccess_token\$[a-z]+\$[a-z0-9]+\$[0-9a-f]{32}\b/g),
  S('key', /(?<![\w~.-])[\w~.-]{3}\dQ~[\w~.-]{31,34}/g),
  S('Teams webhook', /https:\/\/[\w.-]+\.webhook\.office\.com\/[^\s"'<>)]+/g),
  S('password hash', /\$(?:apr1|2[abxy]|[156y]|argon2(?:id?|d))\$[^\s:"'<>]{20,}/g),
  S('password', /\bsshpass\s+-p\s*["']?([^\s"']{3,})/g, 1),
  S('password', /\b(?:mysql\w*|mariadb[\w-]*|mycli)\b[^\n|;]{0,200}?\s-p["']?([^\s"'|;]{3,})/g, 1),
  S('password', /\bredis-cli\b[^\n|;]{0,200}?\s(?:-a|--pass)[ =]["']?([^\s"']{3,})/g, 1),
  S('password', /\b(?:docker|podman|helm|skopeo|buildah|oras|crane|az|oc|cf)\b[^\n|;]{0,60}?\blogin\b[^\n|;]{0,200}?\s(?:-p|--password)[ =]["']?([^\s"']{3,})/g, 1),
  S('password', /\bmongo\w*\b[^\n|;]{0,200}?\s-p[ =]["']?([^\s"'|;]{3,})/g, 1),
  S('password', /\bldap\w+\b[^\n|;]{0,200}?\s-w ["']?([^\s"'|;]{3,})/g, 1),
  S('Telegram bot token', /(?<!\d)\d{8,10}:[A-Za-z0-9_-]{33,}/g),
  S('token', /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}(?:\.[A-Za-z0-9_-]*)?/g),
  S('password', /(?<![a-z0-9+.-])[a-z][a-z0-9+.-]{0,20}:\/\/[^\s:/@]{0,100}:([^\s/"'<>]{3,300})@(?=[\w.[-])/gi, 1, (v) => !/^(?:pass(?:word|wd)?|pwd|secret)$/i.test(v)),
  S('key', /:\/\/([\w-]{20,100})(?::[0-9a-f]{20,64})?@/g, 1, (v) => /^[0-9a-f]{32}$/.test(v) || random(v, 20)),
  S('password', /\b(?:curl|wget|https?)\b[^\n]{0,200}?\s(?:-u|--user)[ =]["']?[^\s:"']{1,60}:([^\s"']{3,200})/gi, 1),
  S('token', /\b(?:bearer|basic)\s+([A-Za-z0-9._~+/=-]{16,})/gi, 1, (v) => !/^[a-z]+(?:[-_.][a-z]+)*$/i.test(v) || (!/[-_.]/.test(v) && entropy(v) > 3.6 && /\p{Lu}/u.test(v.slice(1)))),
  S('token', /[?&](?:access_token|token|key|api_key|apikey|sig|signature|secret|auth|password)=([^&\s"'<>)]{6,})/gi, 1),
  S('token', /[?&](?:code|id_token|refresh_token|client_secret|assertion|state)=([^&\s"'<>)#]{16,})/gi, 1, (v) => random(v, 16) || entropy(v) > 4),
  S('cookie', /(?<![\w.-])[\w.-]{0,30}(?:sess(?:ion)?(?:_?id)?|sid|auth|[cx]srf|jwt|remember)[\w.-]{0,20}=([^\s;,"'&<>]{16,})/gi, 1, digitAndLetter),
  S('key', /\b(?:Account|SharedAccess|Primary|Secondary)Key\s*=\s*([A-Za-z0-9+/=%]{20,})/gi, 1),
  S('key', /\b(?:auth|token|secret|creds?|credentials?|twilio|mailgun)\b([^\n]{0,24}?)\b[0-9a-f]{32,64}\b/gi, -1, (v, gap) => calm(gap)),
  S('private key', /\b(?:private|wallet|deployer|signer|secret|key)\b([^\n]{0,40}?)\b0x[0-9a-f]{64}\b/gi, -1, (v, gap) => calm(gap)),
  S('key', /(?<![A-Za-z0-9/+=._~-])[A-Za-z0-9/+]{40}(?![A-Za-z0-9/+=._-])/g, 0, (v) => /[/+]/.test(v) && /[a-z]/.test(v) && /[A-Z]/.test(v) && /\d/.test(v) && !wordy(v) && entropy(v) > 4.2),
  S('seed phrase', /\b(?:seed|recovery|mnemonic|wallet|metamask|ledger|phantom)\b[^\n.;]{0,24}?((?:[a-z]{3,8}[ ,]+){11,23}[a-z]{3,8})\b/gi, 1, (v) => few(v, 3)),
  S('password', /(?:[\w.+-]{1,60}@[\w-]{1,60}(?:\.[\w-]{1,20}){1,4}|\b(?:log ?in|sign ?in|creds?|credentials|user(?:name)?|account|smtp|imap|ftp|root|admin)\b[^\n/|]{0,40}?)\s{0,3}[/|]\s{1,3}([^\s"'<>()]{6,64})/gi, 1, strong),
  S('password', /\b(?:log ?in|creds?|credentials|basic auth)\b[^\n]{0,24}?\b[\w.@+-]{2,40}:([^\s"'<>()/][^\s"'<>()]{5,64})/gi, 1, strong),
  S('Aadhaar number', /\baadhaa?r\D{0,20}(\d{4}[ -]?\d{4}[ -]?\d{4})\b/gi, 1),
  S('IBAN', /\b[A-Z]{2}\d{2}(?: ?[A-Z0-9]{4}){2,7}(?: ?[A-Z0-9]{1,3})?\b/g, 0, iban),
  S('bank account', /(?<!\b(?:aws|amazon|gcp|google) )\b(?:a\/c|acc?t|(?:bank )?account)\s*(?:no|numbers?|num|#)(?![a-z])[^\n\d]{0,20}(\d{9,18})(?!\d)/gi, 1),
  S('SSN', /\b(?:ssn|social security)\b[^\n\d]{0,20}(\d{3}[- ]?\d{2}[- ]?\d{4})\b/gi, 1),
  S('passport number', /\bpassport\b[^\n]{0,20}?\b([A-Z]{1,2}\d{6,8})\b/gi, 1, (v) => v === v.toUpperCase()),
  S('code', /\b(?:door|gate|lock|locker|safe|alarm|garage|entry|luggage|suitcase)(?: lock)? (?:code|combination|combo)\b([^\n\d.]{0,24}?)(\d{3,8})\b(?![\d.]| ?(?:px|ms|digits?|chars))/gi, 2, (v, gap) => !(/\b(?:in|since|on|from|until|till)\s*$/i.test(gap) && /^(?:19|20)\d\d$/.test(v))),
  S('code', /\bcode (?:for|of|to) (?:the |my |our )?(?:[a-z]+ ){0,2}(?:door|gate|lock|locker|safe|alarm|garage)\b([^\n\d.]{0,16}?)(\d{3,8})\b/gi, 2),
  S('PIN', /\b(?:atm|upi|credit|debit|card|sim|bank|net ?banking)(?: card)? m?pin\b(?! ?code)[^\n]{0,24}?\b(\d{3,8})\b(?! ?(?:digits?|tries|times))/gi, 1),
  S('codes', /\b(?:backup|recovery|scratch) codes?\b\s{0,3}(?:are|is|[:=-])?\s{0,3}((?:[a-z0-9]{4,8}-[a-z0-9]{4,8}[\s,]{0,3}){1,16})/gi, 1, (v) => /\d/.test(v)),
  S('key', /\bsalt\b[^\n]{0,20}?\b([A-Za-z0-9]{16,64})\b/gi, 1, (v) => random(v, 16)),
  S('UPI ID', new RegExp(`(?<![\\w.@/-])[\\w][\\w.-]{1,80}@(?:${UPI})(?![\\w-]|\\.[a-z0-9])`, 'gi')),
  S('UPI ID', /\b(?:upi|vpa|gpay|google pay|phonepe|bhim)\b[^\n]{0,30}?(?<![\w.@/-])(\w[\w.-]{1,80}@[a-z]{2,20})(?![\w-]|\.[a-z0-9])/gi, 1),
  S('PAN', /\bpan\b[^\n]{0,30}?\b([A-Z]{5}\d{4}[A-Z])\b/gi, 1, (v) => v === v.toUpperCase()),
];
const PASSISH = 'pass ?words?|passwd|pass ?phrase|pass ?code|pwd|p(?:s|as)?wd?(?![a-z])|(?:wi-?fi|db|database|admin|root|router|login|e?mail|server|guest|user)[ _-]pass(?![a-z])|पासवर्ड|contrase[nñ]a|mot de passe|passwort|kennwort|senha|wachtwoord|has[łl]o|парол[ья]|密码|密碼|パスワード|비밀번호';
const LABEL = `(?:[A-Z0-9_]{0,40}(?:PASSWORD|PASSWD|SECRET|TOKEN|API_?KEY|PRIVATE_?KEY|ACCESS_?KEY)[A-Z0-9_]{0,40}|[A-Z0-9_]{1,40}_(?:PASS|PWD|AUTH|CREDS?)(?![A-Z0-9_])|${PASSISH}|(?:api|access|secret|private|auth|licen[cs]e|encryption|service|anon|account)[ _-]?keys?|(?:client[ _-]?)?secret|(?:access|auth|bot|api|refresh)?[ _-]?token|pin(?: code| number)?|otp|cvv)`;
// "the password for the staging site is"
const ABOUT = `(?:\\s+(?:for|of|to|on|del?|du|vom|von|für|para|pour|ka|ki)(?:\\s+[\\p{L}\\p{N}@._-]{1,40}){1,5}?(?=\\s+(?:is|hai)\\b|\\s*[:=]))?`;
// Between a label and its value people put anything short: a colon, a dash, an arrow, a new line, quotes, "(prod)", "is", "hai"
const JOIN = `(?:s\\b)?\\s*(?:\\([^()\\n]{1,24}\\))?[^\\p{L}\\p{N}$%{}[\\]<!*~/.]{0,12}(?:(?<!\\p{L})(?:is|are|was|es|est|ist|é|(?:ye |yeh )?hai)(?!\\p{L})|है|是)?[^\\p{L}\\p{N}$%{}[\\]<!*~/.]{0,6}(?:now\\s+|set to\\s+|also\\s+)?["'\`]?`;
// "the gmail password changed to X", "the password there is X", "reset the router password to X"
const VAL = '["\'`]?([^\\s"\'`<>()]{4,200})', TURNED = '(?:changed|reset|updated|set|switched|rotated)';
const CHANGED = [
  new RegExp(`(?<![\\p{L}\\p{N}])(?:${PASSISH})[^\\n.:;=]{0,40}?\\s(?:${TURNED}\\s+(?:it\\s+)?(?:to|as)|(?:there|here)\\s+(?:is|was))\\s+${VAL}`, 'giu'),
  new RegExp(`(?<![\\p{L}\\p{N}])${TURNED}\\s[^\\n.:;=]{0,40}?(?:${PASSISH})\\s+to\\s+${VAL}`, 'giu'),
];
// Looser still: "this password u change to X", "password now is X", "make the password as X", "use X as password"
const WORDED = new RegExp(`(?<![\\p{L}\\p{N}])(${PASSISH}|(?<=(?:my|new|old|your|ur|login|admin|wi-?fi)\\s)pass|(?<=(?:^|[\\n.,;:!?])[ \\t]*)pass)((?:\\s+[\\p{L}'’]{1,14}){0,6}?\\s+(to|as|is|be|was|hai))\\s+(?:now\\s+)?["'\`]?([^\\s"'\`<>()]{4,200})`, 'giu');
const TURN = new RegExp(`(?<![\\p{L}\\p{N}])(?:change|reset|update|set|switch|make|keep|${TURNED.slice(3, -1)})((?:\\s+[\\p{L}'’]{1,14}){0,4}?\\s+(?:${PASSISH}|pass)(?:\\s+[\\p{L}'’]{1,14}){0,2}?)\\s+(?:to|as)\\s+["'\`]?([^\\s"'\`<>()]{4,200})`, 'giu');
const NEARBY = new RegExp(`(?<![\\p{L}\\p{N}])(?:${PASSISH})(?:\\s+[\\p{L}'’]{1,14}){0,4}?\\s+["'\`]?([^\\s"'\`<>()]{6,200})`, 'giu');
const BEFORE = new RegExp(`(?<![^\\s"'\`(])([^\\s"'\`<>()]{6,60})["'\`]?\\s+(?:as|is|was)\\s+(?:(?:the|my|your|ur|its|a|our|their|new|old|login|admin|wi-?fi)\\s+){0,3}(?:${PASSISH})(?!\\p{L}|\\s+(?:hash|field|page|policy|format|reset|manager))`, 'giu');
const TURNS = /\b(?:change|reset|update|set|switch|make|made|keep|kept|rotate|now)/i, SPOKEN = /pass|pswd|\bpw|पास|contrase|kennwort|senha|wachtwoord|has[łl]o|парол|密[码碼]|パスワード|비밀번호/i;
const LONGEST = 400; // of a value in one look; what is longer is followed to its end afterwards
const LABELLED = new RegExp(`(?<![\\p{L}\\p{N}])(${LABEL}|keys?|pass)(${ABOUT}${JOIN})([^\\s"'\`<>()]{1,${LONGEST}})`, 'giu');
const PASS = new RegExp(`pass|pwd|${PASSISH}`, 'iu');
const PHRASE = new RegExp(`(?<![\\p{L}\\p{N}])(pass ?phrase|pass ?words?|passwd)${ABOUT}\\s{0,3}(?:is|hai|[:=]|->)\\s{0,3}((?:[a-z]{3,12}[ -]){2,7}[a-z]{3,12})\\b`, 'giu');
/** Looks made by a machine: letters and digits mixed, and not words, names or dates strung together. */
const random = (v, min = 12) => v.length >= min && /\d/.test(v) && /[a-z]/i.test(v) && !wordy(v) && entropy(v) > 2.8;
const PLAIN = new Set('required optional stored saved kept hidden hashed encrypted wrong invalid valid expired missing empty needed rotated changed reset shared safe secure managed manager managers protected authentication auth login field fields based free only never always the in on at for from with via and or not none null undefined true false string number using inside through lives live auto generated same different too long short here there where stored/loaded read loaded passed sent given written been being leaked public private count counts limit limits budget usage bucket refresh per price pricing cost process.env passkey passkeys passwordless magic oauth biometric biometrics default something anything mandatory unique necessary correct incorrect ready fine plain visible blank current email username phrase strongest longer shorter bigger smaller another numbers digits characters letters symbols minimum maximum tests checks everything lint eslint build validation'.split(' '));
/** A plain word that can only be the password itself: nothing that is said about one. */
const plainWord = (v) => /^[\p{L}][\p{L}_-]{4,}$/u.test(v) && !PLAIN.has(v.toLowerCase()) && !STOP.has(v.toLowerCase()) && !DESCRIBES.test(v);
/** "iPhone15", "SHA256", "page2", "10:30am": a name with a number, not a password. */
const named = (v) => /^(?:\p{L}+\d{1,4}|\d+\p{L}+)$/u.test(v) || /^[\w.+-]+@[\w-]+(?:\.[\w-]+)+$/.test(v) || /^(?:https?:|\/|~|\.{1,2}\/|[$%{[#*]|v?\d+(?:\.\d+)+)/i.test(v) || /^\d+[+%:-]/.test(v);
const DESCRIBES = /^(?:[a-z]+(?:ed|ing|en)|easy|hard|weak|strong|good|bad|ask|see|must|needs?|has|have|goes|comes|same|very|about|case)$/i;

const HINT = /pass|pwd|pswd|\bpw\b|पास|contrase|kennwort|senha|wachtwoord|has[łl]o|парол|密[码碼]|パスワード|비밀번호|code|combo|combination|salt|ssn|social sec|a\/c|acc?t|iban|mysql|mariadb|mycli|redis|docker|podman|login|mongo|ldap|root|admin|\$\w+\$|[a-z]{2}\d{2} \w{4} |secret|token|key|pin|otp|cvv|auth|bearer|basic|cred|log ?in|sign ?in|user|account|smtp|imap|ftp|seed|recovery|mnemonic|wallet|metamask|ledger|phantom|twilio|mailgun|private|deployer|signer|aadh|pan\b|curl|wget|http|:\/\/|[=@]|[\w+\/.~-]{16,}|(?:\d[ -]?){13}/i;
/** Where secrets are, without saying what they are: [{kind,start,end}], in order, never overlapping. */
export function findSecrets(s) {
  s = String(s ?? '');
  if (!HINT.test(s)) return []; // most sentences hold no word and no shape that any rule below starts from
  const spans = [];
  const add = (kind, start, end) => { if (end > start) spans.push({ kind, start, end }); };
  for (const { kind, re, group, ok } of SECRETS) {
    for (const m of s.matchAll(re)) {
      if (group < 0) { // the gap is in group 1, the secret is what follows it
        const v = /(?:0x)?[0-9a-f]+$/i.exec(m[0])[0];
        if (ok(v, m[1])) add(kind, m.index + m[0].length - v.length, m.index + m[0].length);
        continue;
      }
      const v = m[group];
      if (!v || v.startsWith('[') || /^(\$\{|\$(?!\w{1,8}\$)|<|x{4,}|\*{3,}|\.{3})/i.test(v) || standsIn(v) || ok && !ok(v, m[1])) continue;
      const at = m.index + (group ? m[0].lastIndexOf(v) : 0);
      add(kind, at, at + v.length);
    }
  }
  for (const m of s.matchAll(PHRASE)) {
    const all = m[2], phrase = /phrase/i.test(m[1]), at = m.index + m[0].length - all.length;
    if (all !== all.toLowerCase()) continue;
    for (let v = all; ; v = v.replace(/[ -][a-z]+$/, '')) { // the sentence may go on after it
      const w = v.split(/[ -]/);
      if (w.length < (phrase ? 3 : 4) || PLAIN.has(w[0]) || STOP.has(w[0]) || DESCRIBES.test(w[0])) break;
      if (few(v, phrase ? 1 : 0) && (phrase || !w.some((x) => PLAIN.has(x) || DESCRIBES.test(x)))) { add('password', at, at + v.length); break; }
    }
  }
  for (const re of CHANGED) for (const m of s.matchAll(re)) {
    const v = m[1].replace(/[.,;?:]+$/, ''), at = m.index + m[0].length - m[1].length;
    if (v.length >= 5 && !standsIn(v) && !/^(?:\/|https?:|[$%{[])/.test(v) && (digitAndLetter(v) || /[^\p{L}\p{M}\p{N}\-_./',]/u.test(v.slice(0, -1)) || /\p{Ll}\p{Lu}/u.test(v))) add('password', at, at + v.length);
  }
  if (SPOKEN.test(s)) {
    const trim = (v) => v.replace(/[.,;?:!]+$/, (e) => (/^!+$/.test(e) ? e : ''));
    const ends = (at) => /^\s*(?:[.!?,;)"'`]|$|\n|(?:and|aur|for|please|pls|plz|ok|okay|bro|bhai|so|but|then|now)\b)/i.test(s.slice(at, at + 40));
    const put = (m, raw, ok) => { const v = trim(raw), at = m.index + m[0].length - raw.length; if (v.length >= 4 && !standsIn(v) && !named(v) && !/^\[hidden/.test(v) && ok(v, at + v.length)) add('password', at, at + v.length); };
    const made = (v) => v.length >= 5 && (digitAndLetter(v) || /\p{L}[^\p{L}\p{M}\p{N}\-_./',]+\p{L}/u.test(v) || /\p{Ll}\p{Lu}/u.test(v));
    const numbered = (v) => /^\p{L}{3,}\d{1,4}$/u.test(v);
    for (const re of [WORDED, TURN]) for (const m of s.matchAll(re)) {
      const raw = m.at(-1), v = trim(raw), at = m.index + m[0].length - raw.length, turned = re === TURN || (/^(?:to|as)$/i.test(m[3]) && TURNS.test(m[2])) || !/^(?:to|as)$/i.test(m[3]);
      if (turned && numbered(v) && ends(at + v.length)) add('password', at, at + v.length); // after "is" or "changed to", mango22 is no product name
      else put(m, raw, (x, end) => made(x) || turned && plainWord(x) && ends(end));
    }
    for (const m of s.matchAll(NEARBY)) put(m, m[1], (v) => strong(v) || digitAndLetter(v) && /\p{Ll}/u.test(v) && /\p{Lu}/u.test(v) && !wordy(v));
    for (const m of s.matchAll(BEFORE)) { const v = m[1].replace(/^["'`]/, ''), at = m.index + m[0].indexOf(v); if (!named(v) && !standsIn(v) && (strong(v) || digitAndLetter(v) && !wordy(v))) add('password', at, at + v.length); }
    for (const m of s.matchAll(/(?<![\p{L}\p{N}])(?:pass|pw)\s{0,2}[:=]\s{0,3}["'`]?([^\s"'`<>()]{4,200})/giu)) put(m, m[1], (v, end) => plainWord(v) && ends(end) || /^\d{4,12}$/.test(v) && !/\b(?:tests?|checks?|cases|fail\w*|total)\b/i.test(s.slice(Math.max(0, m.index - 40), m.index)));
    for (const m of s.matchAll(new RegExp(`(?:${PASSISH})\\s+(?:ko|mein|me)\\s+["'\`]?([^\\s"'\`<>()]{5,200})(?=["'\`]?\\s+(?:kar|rakh|bana|set|se)\\p{L}{0,4})`, 'giu'))) put(m, m[1], made);
  }
  for (const m of s.matchAll(/[\w.+-]{1,60}@[\w-]{1,60}(?:\.[a-z]{2,20}){1,3}\s{0,2}(?:and|with|&|,|-|:|aur)\s{1,3}([^\s"'<>()@]{1,60}[^\s"'<>()]{5,60})/gi)) if (strong(m[1]) && !named(m[1])) add('password', m.index + m[0].length - m[1].length, m.index + m[0].length);
  LABELLED.lastIndex = 0;
  for (let m; (m = LABELLED.exec(s));) {
    const [whole, label, join] = m, at = m.index + whole.length - m[3].length;
    LABELLED.lastIndex = m.index + label.length; // "secret key - ...": the second word may be the label that counts
    const passish = PASS.test(label), quote = /["'`]$/.exec(join)?.[0];
    let v = m[3];
    if (v.length === LONGEST) v += /^[^\s"'`<>()]*/.exec(s.slice(at + LONGEST))[0];
    const shut = quote ? s.slice(at, at + 200).indexOf(quote) : -1, inside = shut > 0 ? s.slice(at, at + shut) : '';
    if (inside.includes(' ') && !inside.includes('\n')) { // DB_PASS="three plain words 9"
      if ((passish || /^[A-Z0-9_]+$/.test(label)) && /\d/.test(inside) && !/\b(?:must|at least|characters?|chars|enter|your|minimum|use|try)\b/i.test(inside)) add('password', at, at + inside.length);
      continue;
    }
    if (!passish) v = v.split(/[,;]/)[0]; else v = v.split(/;(?=\s*[A-Za-z][\w ]{1,30}=)/)[0]; // a password may hold them, "Password=x;Encrypt=True" goes on
    v = v.replace(/[.,;!?:]+$/, (end) => (passish && /^!+$/.test(end) ? end : ''));
    if (v.length < 3 || /^(\[|\$|%|\{|\*{3}|x{4,}|process\.|import\.|os\.|env\.)/i.test(v) || PLAIN.has(v.toLowerCase()) || standsIn(v)) continue;
    if (/^(\/|~|\.{1,2}\/|https?:|[A-Z]:\\)/.test(v) || /\.(env|json|md|txt|pem|key|ya?ml|ts|js)$/i.test(v)) continue;
    const named = join.replace(new RegExp(`^${ABOUT}`, 'iu'), '');
    const loose = !/[:=]|->|=>/.test(named) && /[^\s"'`]|\n/.test(named.replace(/\b(?:is|are|was|es|est|ist|hai)\b|है|é|是/gi, '')); // a dash or a new line may also start another thought
    const bare = /^keys?$/i.test(label), pass = /^pass$/i.test(label), house = /[ _-]pass$/i.test(label);
    const said = /[:=]|->|=>/.test(named) || /\b(is|are|was|es|est|ist|hai)\b|है|é|是/i.test(named);
    if (join === '@') continue; // user:pass@host
    const digit = /\d/.test(v), letter = /\p{L}/u.test(v), odd = /[^\p{L}\p{M}\p{N}\-_./]/u.test(v), mixed = /\p{Ll}/u.test(v) && /\p{Lu}/u.test(v.slice(1));
    const numeric = /^(pin|otp|cvv|pass ?code)/i.test(label);
    const last = /^\s*(?:[.!,;)"'`]|$|\n|(?:and|aur|for|please|pls|plz|ok|okay|bro|bhai)\b)/i.test(s.slice(at + v.length, at + v.length + 40));
    const envStyle = /^[A-Z0-9_]+$/.test(label) && /[:=]/.test(named) && (/=\s*["'`]?$|:["'`]?$/.test(join) || last || !/^\p{Ll}+$/u.test(v)) && !(/\s$/.test(join) && DESCRIBES.test(v)); // "LINK_SECRET on the server: changing it ..." is a sentence
    const setting = /_(?:HEADER|NAME|FIELD|PREFIX|SUFFIX|LENGTH|LIMIT|TTL|EXPIRY|URL|URI|PATH|FILE|TYPE|COUNT|BUDGET|ID)$/i.test(label); // says something about a key, not the key
    const looks = bare ? random(v, 16) && (mixed || v.length >= 24)
      : random(v, 16) ? true
      : setting ? false
      : pass ? v.length >= 6 && digit && letter && (odd || mixed || /[:=]/.test(named))
      : loose && !said ? !numeric && v.length >= 6 && digit && letter && (passish ? odd || mixed : random(v))
      : numeric ? /^\d{3,8}$/.test(v) && !(/^pin/i.test(label) && v.length === 6 && named !== join) // "the pin code for Jaipur" is on every letter
      : /^\d+$/.test(v) ? said && passish && v.length >= 4
      : v.length >= 6 && digit && letter ? (said || mixed || odd || passish || /secret/i.test(label))
      : envStyle ? v.length >= 6
      : said && v.length >= 4 && (odd && letter || mixed && v.length >= 8 || (passish && last && !(house && !/[:=]/.test(named)) && !DESCRIBES.test(v)));
    if (/(?<!\p{L})(?:es|est|ist|é)(?!\p{L})/iu.test(named) && !digit && !odd && !mixed) continue; // "es obligatoria"
    if (!looks || /^(v?\d+(\.\d+)+|\d+[a-z]{1,3})$/i.test(v)) continue;
    add(passish ? 'password' : /pin/i.test(label) ? 'PIN' : /otp/i.test(label) ? 'OTP' : /cvv/i.test(label) ? 'CVV' : 'key', at, at + v.length);
    LABELLED.lastIndex = Math.max(LABELLED.lastIndex, at + v.length);
  }
  for (const m of s.matchAll(/(?<![\w.-]|\d )\d(?:[ -]?\d){12,18}(?![\w-]| \d)/g)) if (card(m[0]) && (/[ -]/.test(m[0]) || /card|visa|amex|rupay|debit|credit/i.test(s.slice(Math.max(0, m.index - 30), m.index)))) add('card number', m.index, m.index + m[0].length);
  for (const m of s.matchAll(/(?<![\w/+.\-])[A-Za-z0-9_+-]{32,}={0,2}(?![\w/+-])/g)) { // long random string
    const v = m[0];
    if (/^(?:sha\d{3}-|0x[0-9a-fA-F]{40}$|Qm[1-9A-HJ-NP-Za-km-z]{44}$)/.test(v)) continue; // a checksum in a lockfile, the address of a public file
    if (!/[a-z]/.test(v) || !/[A-Z]/.test(v) || (v.match(/\d/g) ?? []).length < 3 || /^[0-9a-f-]+$/i.test(v)) continue;
    if (v.split(/[-_]/).every((w) => /^([A-Z]?[a-z]+|[A-Z]+|\d+)$/.test(w)) || /^[A-Za-z\d]+$/.test(v) && (v.match(/[A-Z]?[a-z]{3,}/g) ?? []).join('').length > v.length * 0.6 || entropy(v) < 4) continue;
    add('key', m.index, m.index + v.length);
  }
  spans.sort((a, b) => a.start - b.start || b.end - a.end);
  const found = [];
  for (const x of spans) { const l = found.at(-1); if (l && x.start < l.end) l.end = Math.max(l.end, x.end); else found.push(x); }
  return found;
}
/** A number a card can have: how it starts, how long it is, how it is grouped, and the check digit. */
const CARD = /^(?:4\d{12}(?:\d{3}){0,2}|5[1-5]\d{14}|2(?:2[2-9]|[3-6]\d|7[01])\d{13}|3[47]\d{13}|3(?:0[0-5]|[68]\d)\d{11}|35\d{14}|6(?:0|2|4[4-9]|5)\d{13,14}|(?:508|81|82)\d{13,14}|(?:5018|5020|5038|6304|67\d\d)\d{8,15})$/;
const card = (t) => { const d = t.replace(/\D/g, ''); return CARD.test(d) && t.split(/[ -]/).every((g, i, l) => l.length === 1 || g.length >= 3) && luhn(d); };
function luhn(d) {
  let sum = 0;
  for (let i = 0; i < d.length; i++) { let n = +d[d.length - 1 - i]; if (i % 2) { n *= 2; if (n > 9) n -= 9; } sum += n; }
  return sum % 10 === 0 && !/^(\d)\1+$/.test(d);
}
function entropy(s) {
  const c = {};
  for (const x of s) c[x] = (c[x] ?? 0) + 1;
  return -Object.values(c).reduce((t, n) => t + (n / s.length) * Math.log2(n / s.length), 0);
}

/** The same text with every secret replaced by a label, and nothing unseen in it. Safe to run twice. */
export function mask(s) {
  s = visible(s);
  const f = findSecrets(s);
  if (!f.length) return s;
  let out = '', at = 0;
  for (const { kind, start, end } of f) { out += s.slice(at, start) + `[hidden: ${kind}]`; at = end; }
  return out + s.slice(at);
}

// ---------------------------------------------------------------- people
// Phone numbers and email addresses are no secrets, and a person may save one on purpose. Only what a scan or an import
// writes by itself goes through here.

const ROLE = /^(?:no-?reply|do-?not-?reply|git|support|info|hello|contact|help|sales|press|team|admin|security|privacy|billing|feedback|abuse|postmaster|webmaster|example|you|your|user|name|someone|test)(?:\+.*)?@/i;
const EMAIL = /(?<![\w.+/-])[\p{L}\p{N}_][\p{L}\p{N}_.+-]{0,80}@(?:[\p{L}\p{N}-]{1,60}\.){1,4}\p{L}{2,20}(?![\p{L}\p{N}-])/giu;
const SPELT = /(?<![\w.])[\w.+-]{2,60}\s*[[(]?\s?\b(?:at|@)\b\s?[\])]?\s*(?:g ?mail|yahoo|hotmail|outlook|icloud|proton ?mail|proton)\s*[[(]?\s?(?:dot|\.)\s?[\])]?\s*(?:com|in|co|me)\b/gi;
const FILE_END = /\.(?:png|jpe?g|webp|gif|svg|avif|ico|css|m?[jt]sx?|json|tgz|zip|md)$/i;
const NO_PHONE_BEFORE = '(?<![\\w/@#]|\\d[ .:-])', NO_PHONE_AFTER = '(?![\\w/@]|[.:-]\\d| \\d)';
const PHONES = [
  /(?<![\w+])\+\s?\d{1,3}[ .-]?(?:\(\d{1,5}\)[ .-]?)?\d{1,5}(?:[ .-]?\d{2,6}){1,5}(?!\d)/g, // +91 98765 43210
  new RegExp(`${NO_PHONE_BEFORE}(?:(?:00|0)?91[ -]?|0)?[6-9](?:\\d{9}|\\d{4}[ -]\\d{5}|\\d{2}[ -]\\d{3}[ -]\\d{4}|\\d{3}[ -]\\d{3}[ -]\\d{3}|\\d(?:[ -]\\d\\d){4})${NO_PHONE_AFTER}`, 'g'),
  new RegExp(`${NO_PHONE_BEFORE}(?:1[ .-])?(?:\\([2-9]\\d\\d\\) ?|[2-9]\\d\\d[ .-])[2-9]\\d\\d[ .-]\\d{4}${NO_PHONE_AFTER}`, 'g'),
  /(?<=(?:wa\.me\/|tel:|[?&]phone=)\+?)\d{8,15}(?!\d)/gi,
  /(?<=\b(?:phone|mobile|mob|cell|telephone|tel|whats ?app|call me|call him|call her|reach me|ph|number)\b\.?(?:\s(?:no|number|num|is|on|at|hai))*\s{0,2}[:=-]?\s{0,2})\d(?:[ .()-]{0,2}\d){7,14}(?![\w/]|[.:-]\d)/gi,
];
const isDate = (v) => /^(?:19|20)\d\d[-./ ]?(?:0\d|1[0-2])[-./ ]?[0-3]\d/.test(v);
/** The text without the phone numbers and email addresses of people. Addresses of an office (support@) stay. */
export function hidePeople(s) {
  s = String(s ?? '');
  if (/@|\bat\b/i.test(s)) s = s.replace(EMAIL, (v) => (ROLE.test(v) || FILE_END.test(v) ? v : '[hidden: email]')).replace(SPELT, '[hidden: email]');
  if (/\d\D{0,3}\d/.test(s)) for (const re of PHONES) s = s.replace(re, (v) => { const n = v.replace(/\D/g, '').length; return n < (/^[+(]/.test(v) ? 8 : 9) || n > 15 || isDate(v) ? v : '[hidden: phone]'; });
  return s;
}
/** mask() and hidePeople() together: for everything the scan and the import write by themselves. */
export const maskAll = (s) => hidePeople(mask(s));
/** A piece of a longer text, hidden by what the whole text gives away: "the password:\nX" cut in two still hides X. */
export function maskPiece(whole, piece, values = secretsIn(whole)) {
  piece = visible(piece);
  for (const v of values) piece = piece.replaceAll(v, '[hidden: secret]');
  return maskAll(piece);
}
/** The secrets of a text themselves, longest first. Only to take them out of its pieces. */
export const secretsIn = (s) => { s = visible(s); return [...new Set(findSecrets(s).map((x) => s.slice(x.start, x.end)).filter((v) => v.length > 3))].sort((a, b) => b.length - a.length); };
