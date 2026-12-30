// An invented person and her brain, in the shapes of docs/CONTRACT.md. Nobody here is real.
const DAY = 864e5, NOW = Date.now();
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
const pick = (a) => a[Math.floor(rnd() * a.length)];
const iso = (daysAgo) => new Date(NOW - daysAgo * DAY).toISOString();
const AGENTS = ['claude', 'codex', 'cursor', 'gemini'];

const REPOS = [
  ['you', 'You', 'you', 'Anaya Rao. Ceramics by hand, software by night. Pune.', 0.1, {
    'How to work with me': ['rule|Answer first, reasons after. Keep it short.', 'rule|Ask before installing anything new.', 'rule|Never commit or push unless I say so.', 'preference|Plain words. If my mother would not follow it, write it again.', 'rule|Show me a picture of the screen before saying a design is done.', 'preference|मुझे छोटे और सीधे जवाब पसंद हैं।'],
    'About me': ['fact|Lives in Pune, works from a studio on Law College Road.', 'fact|Studio days are Tuesday and Thursday. No calls then.', 'fact|Writes to clients in English and to family in Marathi and Hindi.', 'story|Left an agency job in 2021 after the Kala Ghoda show sold out in a day.'],
    'Tools': ['preference|pnpm for everything, never npm.', 'fact|Laptop is a 2017 MacBook Air with 8 GB. Heavy builds make it crawl.', 'preference|Two spaces, no semicolons in her own projects.']}],
  ['mitti', 'Mitti', 'project', 'The studio shop: small batches, sold the evening the kiln opens.', 0.2, {
    'What it is': ['fact|Shop for the studio. Each kiln load is one drop of 20 to 40 pieces.', 'fact|Live at mitti.example, built with Astro.', 'story|The first drop crashed the old site in four minutes, so stock is now held at the cart for ten minutes.'],
    'Decisions': ['decision|Drops open at 8 in the evening, always on a Friday.', 'decision|No discounts, ever. Seconds are sold at the studio door.', 'rule|Prices are typed by hand by Anaya. Never calculate or round them.', 'decision|Shipping is charged by weight band and shown before the cart.'],
    'People': ['fact|Kabir Sethi: photographs every piece, sends files on Thursday nights.', 'fact|Meenal is the packer. She needs the order list by 7 in the morning.'],
    'Open work': ['task|Glaze filter on the drop page breaks when a glaze has no pieces.', 'task|Write the care card for unglazed cups.']}],
  ['glaze-notebook', 'Glaze Notebook', 'project', 'Phone app that remembers every glaze test and what the kiln did to it.', 1, {
    'What it is': ['fact|Kotlin app for Android. Everything stays on the phone.', 'fact|A test is a tile photo, a recipe in percent, a cone and a kiln position.'],
    'Decisions': ['decision|Recipes are stored in percent, never in grams.', 'decision|Photos are shot next to the grey card so colours can be compared.'],
    'People': ['fact|Kabir Sethi made the grey card and knows the light setup.'],
    'Bugs and lessons': ['fact|Photos rotated by the camera lose their time. Read the time before rotating.']}],
  ['monsoon-almanac', 'Monsoon Almanac', 'project', 'Rain diary for one city: what fell, what flooded, what flowered.', 3, {
    'What it is': ['fact|Reads the public rain gauges every hour and draws one page per day.', 'fact|Static site, 160 pages a season.'],
    'Decisions': ['decision|Never predict. Only say what has already fallen.', 'preference|Blue only for water. Nothing else on the page may be blue.'],
    'People': ['fact|Farida owns the gauge data and answers mail on weekends.']}],
  ['kirana-ledger', 'Kirana Ledger', 'project', 'Credit book for the corner shop downstairs, used by Ramesh kaka.', 0.6, {
    'What it is': ['fact|Runs on one old Android phone behind the counter.', 'fact|उधार की हर लाइन पर नाम, रकम और तारीख होती है।'],
    'Decisions': ['rule|Hindi first. Numbers in the Latin script, as Ramesh kaka writes them.', 'decision|No sign-in. The phone is the lock.', 'rule|Text never smaller than 18 px. He does not wear his glasses.']}],
  ['letters-to-aji', 'Letters to Aji', 'project', 'Family letters from 1961 onwards, scanned, read aloud and put in order.', 12, {
    'What it is': ['fact|412 letters, 96 scanned so far.', 'story|Aji reads the Modi script ones aloud and Anaya types along.'],
    'Decisions': ['decision|Spelling mistakes stay as they are.', 'rule|Nothing from the letters is ever published without asking the family.']}],
  ['tiffin-routes', 'Tiffin Routes', 'project', 'Shortest walking order for lunch boxes, printed on one card.', 5, {
    'What it is': ['fact|Solves 60 stops in under a second on a phone.', 'decision|Prints one A6 card per person, no app for the carriers.'],
    'People': ['fact|Meenal tried the first card and asked for bigger gate numbers.']}],
  ['studio-site', 'Studio Site', 'project', 'The quiet front page: who, where, when the door is open.', 20, {
    'What it is': ['fact|One page, no scripts, 40 KB.', 'decision|Opening hours come from the same file Mitti reads.'], 'Bugs and lessons': ['fact|The map picture was 2 MB. It is a drawing now.']}],
  ['night-bus', 'Night Bus', 'project', 'Which buses still run after eleven, from riders who were there.', 34, { 'What it is': ['fact|Riders tap once when the bus comes. No accounts.'], 'Decisions': ['decision|A route goes grey after 14 days without a sighting.'] }],
  ['clay-lab', 'Clay Lab', 'project', 'Experiments with shrinkage, cracks and a borrowed test kiln.', 48, { 'What it is': ['fact|Python notebooks and one long spreadsheet.'], 'Bugs and lessons': ['fact|Shrinkage of the local stoneware is 12.4 percent, measured on 30 bars.'] }],
  ['wedding-seating', 'Wedding Seating', 'project', 'Who can sit next to whom, for one wedding, once.', 160, { 'What it is': ['story|Made for a cousin in one evening. It worked. Leave it alone.'] }],
  ['health', 'Health', 'topic', 'Back, sleep and the wheel.', 9, { 'Now': ['fact|Physio on Mondays for the lower back.', 'rule|No more than 90 minutes at the wheel without standing up.'] }],
  ['money', 'Money', 'topic', 'Invoices, tax dates, what the studio costs.', 2, { 'Rules': ['rule|Invoices go out the day a piece ships.', 'fact|The studio rent goes up every April.'], 'People': ['fact|Farida looks after the books in March.'] }],
  ['type-manners', 'Type Manners', 'project', 'Someone else’s pack: how to set Indian scripts well on the web.', 70, { 'Guides': ['rule|Give Devanagari more line height than Latin, about 1.7.', 'fact|Matras clip when overflow is hidden on tight boxes.'] }],
];
const PARTS = ['cart', 'photo upload', 'print card', 'search box', 'date picker', 'export', 'login page', 'empty screen', 'settings page', 'map', 'price list', 'reminder', 'backup', 'image loader', 'footer', 'order list'];
const LINES = [
  ['fact', (p) => `The ${p} was rewritten in ${pick(['May', 'June', 'August', 'October'])} and has its own test file.`],
  ['decision', (p) => `Keep the ${p} on one screen, even on a small phone.`], ['fact', (p) => `The ${p} is slow on the first open because it reads every picture.`],
  ['task', (p) => `Check the ${p} with a very long name and with no network.`], ['rule', (p) => `Do not change the ${p} without showing a picture first.`],
  ['preference', (p) => `Likes the ${p} calm: one action, one colour, nothing moving.`], ['fact', (p) => `The ${p} needs a full reload after a new build.`],
  ['decision', (p) => `The ${p} stays plain text for now. Revisit after the next drop.`], ['fact', (p) => `Two people asked for the ${p} to remember the last choice.`],
];
const HEADS = ['Open work', 'Decisions', 'Bugs and lessons', 'How it is built', 'Look and feel'];

const ASKED = ['Make the sold out pieces fade instead of vanishing', 'Why does the cart hold stock for ten minutes?', 'Put the totals at the top of the ledger', 'Which glaze did we use on the grey bowls?', 'Carry on with the drop page'];
/** @returns the same modules the server loads, all in memory */
export function fake({ empty = false, big = 0, target = 503, pictures = [] } = {}) {
  seed = 7; let n = 0;
  const id = () => 'm' + (++n).toString(36).padStart(4, '0');
  const repos = [], commits = [], used = [];
  const mem = (repo, heading, line, age) => { const i = line.indexOf('|'); return { id: id(), text: line.slice(i + 1), repo, heading, kind: line.slice(0, i), src: rnd() < 0.62 ? 'said' : rnd() < 0.8 ? 'seen' : 'guess', by: pick(AGENTS), at: iso(age + rnd() * 90), tags: [] }; };
  for (const [slug, name, kind, about, age, heads] of empty ? [REPOS[0]] : REPOS) {
    repos.push({ slug, name, kind, about: empty ? '' : about, paths: kind === 'project' ? [`/Users/anaya/Work/${slug}`] : [], aliases: slug === 'mitti' ? ['shop', 'miti'] : [], created: iso(300), updated: iso(age), borrowed: slug === 'type-manners' ? 'type-manners pack' : undefined,
      context: empty ? [] : Object.entries(heads).map(([heading, items]) => ({ heading, items: items.map((l) => mem(slug, heading, l, age)) })), docs: slug === 'mitti' ? ['drop-checklist.md'] : [],
      files: empty || kind !== 'project' ? [] : [
        { id: id(), path: `/Users/anaya/Work/${slug}/README.md`, what: 'What it is and how to start it', when: 'first look', type: 'file', at: iso(age), exists: true },
        ...(['mitti', 'glaze-notebook', 'studio-site'].includes(slug) ? [{ id: id(), path: '/Users/anaya/Pictures/kiln-07/grey-card.jpg', what: 'The grey card photo every colour is matched to', when: 'anything about colour', type: 'media', at: iso(30), exists: slug !== 'studio-site' }] : []),
        { id: id(), path: `chat ${slug}-1`, what: 'Planning the first version, 212 messages', when: 'why it is the way it is', type: 'chat', at: iso(age + 40), exists: true },
        ...(slug === 'mitti' ? [{ id: id(), path: 'https://mitti.example/drops', what: 'The live drop page', when: 'checking what buyers see', type: 'link', at: iso(4), exists: true }] : [])] });
  }
  const all = () => repos.flatMap((r) => r.context.flatMap((g) => g.items));
  const put = (r, h, m) => { let g = r.context.find((x) => x.heading === h); if (!g) r.context.push(g = { heading: h, items: [] }); g.items.push(m); };
  if (!empty) {
    const weights = [2, 9, 6, 5, 6, 3, 4, 2, 2, 3, 1, 1, 2, 2], bag = weights.flatMap((w, i) => Array(w).fill(i));
    for (let i = all().length; i < target; i++) { const r = repos[pick(bag)], [k, f] = pick(LINES), h = pick(HEADS); put(r, h, mem(r.slug, h, `${k}|${f(pick(PARTS))}`, rnd() * 60)); }
    const m = repos[1];
    put(m, 'Open work', { ...mem('mitti', 'Open work', 'fact|<img src=x onerror="document.title=\'owned\'"> <script>document.title="owned"</script> [click](javascript:alert(1)) **bold** `code`', 2), src: 'seen' });
    put(m, 'Look and feel', mem('mitti', 'Look and feel', 'fact|Donaudampfschifffahrtselektrizitätenhauptbetriebswerkbauunterbeamtengesellschaft_and_a_path/that/never/breaks/anywhere/because/nobody/put/a/space/in/it.png', 2));
    for (let i = 0; i < big; i++) { const [k, f] = pick(LINES), h = pick(HEADS); put(m, h, mem('mitti', h, `${k}|${f(pick(PARTS))}`, rnd() * 200)); }
  }
  const disputes = empty ? [] : [
    ['mitti', 'Drops open at 8 in the evening, always on a Friday.', 'Drops open at 6 in the evening now, people have dinner at 8.'],
    ['you', 'pnpm for everything, never npm.', 'Use npm here, pnpm keeps breaking on the old laptop.'],
    ['kirana-ledger', 'No sign-in. The phone is the lock.', 'Add a four digit PIN, his nephew opened the book.'],
    ['health', 'Physio on Mondays for the lower back.', 'Physio is on Wednesdays from January.'],
    ['letters-to-aji', '412 letters, 96 scanned so far.', '418 letters. Six more were in the steel trunk.']].map(([slug, a, b], i) => {
    const r = repos.find((x) => x.slug === slug), A = r.context.flatMap((g) => g.items).find((x) => x.text === a), h = A.heading;
    const B = { ...mem(slug, h, `${A.kind}|${b}`, 0), at: iso(0.2 + i * 1.7), src: 'said', disputed: true };
    A.disputed = true; put(r, h, B); return { id: 'd' + i, repo: slug, a: A, b: B };
  });
  const inbox = empty ? [] : [['mitti', 'From now on the photos go up on Thursday, not Friday.'], ['you', 'Never schedule anything before ten.'], ['glaze-notebook', 'We decided the tile photo is square.'], ['money', 'My accountant is Farida only till March.'], ['kirana-ledger', 'हमेशा कुल रकम सबसे ऊपर दिखाना।'], ['tiffin-routes', 'Remember the lift in building C is always broken.']]
    .map(([repo, text], i) => ({ ...mem(repo, 'Notes', 'rule|' + text, i), at: iso(i * 0.8 + 0.1), link: `chat of ${iso(i).slice(0, 10)}` }));
  const M = (slug, start) => repos.find((r) => r.slug === slug)?.context.flatMap((g) => g.items).find((m) => m.text.startsWith(start));
  let desk = [], repeats = [], sessions = [];
  if (!empty) {
    const day = (n) => iso(n).slice(0, 10), mitti = repos[1];
    M('mitti', 'Shipping is charged').was = { text: 'Shipping is free above 2,000 rupees.', at: day(61) };
    M('glaze-notebook', 'Recipes are stored').was = { text: 'Recipes are stored in grams for a 500 g batch.', at: day(120) };
    for (const [slug, t, d] of [['mitti', 'Instagram checkout. Buyers were sent out of the page and half came back angry. Dropped after one drop.', 44], ['mitti', 'A queue page before each drop. It made 40 people wait for nothing.', 97], ['glaze-notebook', 'Reading the cone number from the photo. Wrong one time in three.', 30]]) { const r = repos.find((x) => x.slug === slug); put(r, 'Dropped', { ...mem(slug, 'Dropped', 'dropped|' + t, 0), at: day(d), src: 'said' }); }
    const row = (repo, agent, mins, asked, state, files, open, others = []) => { const r = repos.find((x) => x.slug === repo); return { repo, name: r.name, agent, at: iso(mins / 1440), asked, state, files, others, open: open.map((text, i) => { const m = { ...mem(repo, 'To do', 'task|' + text, 0), at: day(i * 3 + 1) }; put(r, 'To do', m); return { id: m.id, text, at: m.at, by: m.by }; }),
      copyText: `Continue ${r.name}. Notes from Memtry, nothing here is finished unless it says so.\n\nLast asked: ${asked[0]}\n${files?.uncommitted?.length ? `Not committed: ${files.uncommitted.join(', ')}\n` : ''}` }; };
    desk = [
      row('mitti', 'codex', 22, ['Now make the sold out pieces fade instead of vanishing, people think the page broke', 'The glaze filter should remember the last glaze', 'Move the care card under the photo'], { text: 'The fade works on the drop page. The search page still hides sold pieces.', by: 'codex', at: iso(21 / 1440) }, { changed: ['src/pages/drop.astro'], uncommitted: ['src/components/Piece.astro', 'src/styles/drop.css', 'src/pages/search.astro'], more: 0 }, ['Test the drop page with 400 people at once', 'Write the care card for matte glazes'], [{ agent: 'claude', at: iso(0.3), asked: ['Why is the cart holding stock for twenty minutes and not ten?'] }]),
      row('kirana-ledger', 'claude', 190, ['कुल रकम सबसे ऊपर दिखाओ, और बड़ी'], null, { changed: ['app/Total.kt', 'app/Home.kt'], uncommitted: [], more: 0 }, ['Ask Ramesh kaka if red means owed or paid']),
      row('glaze-notebook', 'cursor', 1500, ['Try the grey card check on the old kiln photos too'], { text: 'Half of the 60 old photos are matched. It stopped at number 31, the card is cut off there.', by: 'cursor', at: iso(1.02) }, { changed: [], uncommitted: ['match/card.kt', 'match/test/31.jpg', 'a.kt', 'b.kt', 'c.kt', 'd.kt', 'e.kt'], more: 4 }, []),
      row('monsoon-almanac', 'gemini', 4400, ['Put the August pages back in order'], null, { changed: ['build.mjs'], uncommitted: [], more: 0 }, []),
      row('tiffin-routes', 'claude', 7300, ['Bigger gate numbers on the card, Meenal cannot read them'], null, null, ['Print one card and give it to Meenal'])];
    const T = (l) => l.map(([d, agent, quote]) => ({ at: iso(d), agent, quote }));
    repeats = [
      { id: 'r1', text: 'Show me the page at phone width before you say it is done', count: 11, chats: 9, repo: 'you', times: T([[1.2, 'codex', 'show me the page at phone width before you say it is done'], [4, 'claude', 'did you look at it on a phone first? show me'], [9, 'claude', 'again, phone width screenshot BEFORE saying done'], [13, 'cursor', 'show it at phone width first please'], [20, 'codex', 'phone width first, then tell me it is done'], [26, 'claude', 'check at phone width before you say done'], [33, 'codex', 'I need to see phone width before done'], [41, 'claude', 'phone screenshot first'], [47, 'gemini', 'please check phone width, then say done'], [60, 'claude', 'show me on a phone width'], [72, 'claude', 'look at the phone width before you call it done']]) },
      { id: 'r2', text: 'Prices are mine to type, do not touch them', count: 6, chats: 5, repo: 'mitti', times: T([[3, 'cursor', 'prices are mine to type, do not touch them'], [11, 'codex', "don't touch prices"], [19, 'claude', 'who changed the price? I type those'], [30, 'claude', 'leave the prices alone'], [52, 'codex', 'I type prices myself'], [66, 'claude', 'never touch the prices']]) },
      { id: 'r3', text: 'छोटे वाक्य लिखो, अंग्रेज़ी कम', count: 4, chats: 4, repo: 'kirana-ledger', times: T([[6, 'claude', 'छोटे वाक्य लिखो, अंग्रेज़ी कम'], [15, 'gemini', 'chhote sentences please'], [29, 'claude', 'वाक्य छोटे रखो'], [38, 'claude', 'angrezi kam, chhote vaakya']]) }];
    const G = (l) => l.map((m, i) => ({ id: m.id, repo: m.repo, text: m.text, at: iso(i / 200), times: i ? 1 : 3, gone: false }));
    const items = (slug, a, b) => repos.find((r) => r.slug === slug).context.flatMap((g) => g.items).slice(a, b);
    sessions = [
      { session: 's1', agent: 'codex', repo: 'mitti', name: 'Mitti', at: iso(0.07), last: iso(22 / 1440), tokens: 412, given: [...G(items('you', 0, 3)), ...G(items('mitti', 1, 7)), { id: 'old1', repo: 'mitti', text: 'Drops open on Saturdays.', at: iso(0.05), times: 1, gone: true }], saved: [{ id: items('mitti', 8, 9)[0].id, repo: 'mitti', text: items('mitti', 8, 9)[0].text, at: iso(0.03), op: 'add', commit: 'c1' }] },
      { session: 's2', agent: 'claude', repo: 'kirana-ledger', name: 'Kirana Ledger', at: iso(0.2), last: iso(0.13), tokens: 188, given: G(items('kirana-ledger', 0, 4)), saved: [] },
      { session: 's3', agent: 'cursor', repo: 'glaze-notebook', name: 'Glaze Notebook', at: iso(1.2), last: iso(1.04), tokens: 240, given: G(items('glaze-notebook', 0, 3)), saved: [{ id: items('glaze-notebook', 3, 4)[0].id, repo: 'glaze-notebook', text: items('glaze-notebook', 3, 4)[0].text, at: iso(1.1), op: 'edit', commit: 'c2' }] },
      { session: '', agent: 'gemini', repo: 'monsoon-almanac', name: 'Monsoon Almanac', at: iso(3.1), last: iso(3.05), tokens: 60, given: G(items('monsoon-almanac', 0, 1)), saved: [] }];
  }
  for (const [i, p] of pictures.entries()) repos.find((r) => r.slug === 'glaze-notebook')?.files?.unshift({ id: 'pic' + i, path: p, what: ['Celadon over iron, cone 10', 'Rust glaze, the third try', 'Ash white, too thin at the lip'][i], when: 'comparing glazes', type: 'image', at: iso(i + 1), exists: true });
  const file = (r) => r.context.map((g) => `## ${g.heading}\n` + g.items.map((m) => `- ${m.text}`).join('\n')).join('\n\n') + '\n';
  const changed = (f) => { const a = f.before.split('\n'), b = f.after.split('\n'); return (b.find((l) => !a.includes(l)) || a.find((l) => !b.includes(l)) || '').replace(/^- /, ''); };
  const snap = () => new Map(repos.map((r) => [r.slug, structuredClone(r.context)]));
  const commit = (by, why, fn) => {
    const was = snap(), text = new Map(repos.map((r) => [r.slug, file(r)])); const out = fn();
    const files = repos.filter((r) => file(r) !== text.get(r.slug)).map((r) => ({ repo: r.slug, name: 'context.md', before: text.get(r.slug), after: file(r) }));
    if (files.length) { files.forEach((f) => { repos.find((r) => r.slug === f.repo).updated = new Date().toISOString(); }); commits.unshift({ id: 'c' + (commits.length + 1), at: new Date().toISOString(), by, why, repos: files.map((f) => f.repo), count: 1, items: [{ op: /forgot|settled/.test(why) ? 'remove' : /edited/.test(why) ? 'edit' : 'add', repo: files[0].repo, text: changed(files[0]) }], was, files }); }
    return out;
  };
  if (!empty) {
    const pool = all();
    for (let i = 0; i < 200; i++) {
      const m = pool[Math.floor(rnd() * pool.length)], r = repos.find((x) => x.slug === m.repo), after = file(r), line = `- ${m.text}\n`, edit = rnd() < 0.3;
      const old = edit ? `- ${m.text.split(' ').slice(0, -2).join(' ')} for now.\n` : '';
      commits.unshift({ id: 'c' + (i + 1), at: iso((200 - i) * 0.31 * (0.8 + rnd() * 0.2)), by: rnd() < 0.12 ? 'you' : m.by, why: pick([edit ? 'the plan changed' : 'said it while working', 'end of a task', 'from an old chat', 'onboarding', edit ? 'corrected' : 'asked and answered']), repos: [m.repo], count: 1, items: [{ op: edit ? 'edit' : 'add', id: m.id, repo: m.repo, text: m.text }], files: [{ repo: m.repo, name: 'context.md', before: after.replace(line, old), after }] });
    }
    commits.sort((a, b) => (a.at < b.at ? 1 : -1));
    for (let i = 0; i < 640; i++) { const r = pick(repos), k = rnd() < 0.18 ? 0 : 1 + Math.floor(rnd() * 6); if (k && rnd() < 0.35 + 0.65 * Math.abs(Math.sin(i / 47))) used.push({ agent: pick([...AGENTS, 'claude', 'claude', 'codex']), event: rnd() < 0.2 ? 'opening' : 'prompt', repo: r.slug, ids: Array(k).fill('x'), tokens: k * (30 + Math.floor(rnd() * 40)), ms: 4 + Math.floor(rnd() * 20), at: iso(28 * (1 - i / 640)) }); }
    for (const [slug, , , , age] of REPOS) { const l = repos.find((r) => r.slug === slug).context.flatMap((g) => g.items); used.push({ agent: pick(AGENTS), event: 'prompt', repo: slug, ids: l.slice(0, 2).map((m) => m.id), q: ASKED[used.length % ASKED.length], tokens: 90, ms: 9, at: iso(age) }); }
    used.sort((a, b) => (a.at < b.at ? -1 : 1));
  }
  const ag = [['claude', 'Claude Code', 0.003], ['codex', 'Codex', 0.1], ['cursor', 'Cursor', 1.2], ['gemini', 'Gemini CLI', 6], ['opencode', 'OpenCode', null], ['windsurf', 'Windsurf', null]]
    .map(([i, name, s], k) => ({ id: i, name, installed: k < 5, connected: k < 4 && !empty, parts: { mcp: k < 4 && !empty, instructions: k < 4 && !empty, hooks: k < 2 && !empty, command: k < 3 && !empty }, seen: s == null || empty ? null : iso(s), recall: ['automatic', 'automatic', 'start', 'trust', 'automatic', 'automatic'][k], note: ['Recalls by itself on every prompt.', 'Recalls by itself on every prompt.', 'Gets a brief when a chat starts. Cursor gives no way to add notes to a later prompt, so after that it looks things up through the tools.', 'One step by hand: open Gemini and trust the Memtry hooks.', '', ''][k] }));
  const find = (i) => { for (const r of repos) for (const g of r.context) { const at = g.items.findIndex((m) => m.id === i); if (at >= 0) return { r, g, at, m: g.items[at] }; } return null; };
  const gone = (i) => { const f = find(i); if (f) f.g.items.splice(f.at, 1); };
  const words = (s) => s.toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu) || [];
  return {
    used, commits, repos,
    brief: { page: async (slug) => {
      const r = repos.find((x) => x.slug === slug); if (!r || r.kind === 'you' || r.borrowed) return null;
      const L = (text, by = 'scan', source = 'package.json', doubt = '') => ({ id: id(), text, by, at: iso(by === 'scan' ? 0.1 : 9).slice(0, 10), source: by === 'scan' ? source : '', doubt, gone: /NOT TRUE/.test(doubt) });
      const of = { work: ['Working copy', [L('Work in: `~/Work/' + slug + '`, branch `summer`, last commit 2026-06-28', 'scan', 'git'), L('Another copy `~/Work/' + slug + '-old` is on `main`, 2026-03-02, older: don\'t build from it', 'scan', 'git')]],
        commands: ['Commands', [L('Deploy: `npm run ship` in the main folder, after the tests are green', 'you'), L('Test: `npm test`, which runs `node --test`')]], live: ['Live', [L('Address: https://' + slug + '.example, served by the Cloudflare Worker ' + slug, 'codex'), L('Photos are on the old server at `~/Sites/photos`', 'claude', '', 'NOT TRUE ANY MORE: ~/Sites/photos is not there')]],
        switches: ['Switches', [L('`TAKE_ORDERS` is `false`, in src/config.js. Nobody can pay while it is off.', 'scan', 'src/config.js')]], secrets: ['Secrets', [L('Named in .env.example: `PAY_KEY`, `MAIL_TOKEN`', 'scan', '.env.example')]], data: ['Data', []], rules: ['Hard rules', [L('Never change a price without asking Asha.', 'scan', 'CLAUDE.md')]],
        owner: ['Owner only', []], support: ['Support', []], now: ['Now', [L('Branch `summer`: 3 not pushed against origin/summer', 'scan', 'git', 'changed since this was read, look again before you use it')]] };
      const asks = { data: 'Where its data lives, how the shape of it is changed, where backups are, and what must never be deleted.', owner: 'Steps only the person can do: logins, codes, payments, app store forms, keys.', support: 'What to do when a user writes, pays without getting it, or asks for a refund or a deletion.' };
      return { score: 68, filled: 7, read: iso(0.02), away: false, sections: Object.entries(of).map(([key, [title, lines]]) => ({ key, title, ask: asks[key] || '', filled: lines.length > 0, lines, notes: key === 'rules' ? r.context.flatMap((g) => g.items).filter((m) => m.kind === 'rule').slice(0, 2).map((m) => ({ id: m.id, text: m.text, by: m.by, at: m.at })) : [] })) };
    } },
    store: { repos: async () => repos.map(({ context, files, docs, ...r }) => ({ ...r, count: context.reduce((k, g) => k + g.items.length, 0) })), repo: async (s) => structuredClone(repos.find((r) => r.slug === s) || null),
      readDoc: async (s, f) => (f === 'changelog.md' ? commits.filter((c) => c.repos.includes(s)).slice(0, 12).map((c) => `- ${c.at.slice(0, 10)} ${c.by}: ${c.why}`).join('\n') : '# Before a drop\n\n1. Count the pieces **twice**\n2. Ask `Kabir` for the photos\n\n> The kiln decides the date.\n\n<b>not html</b> and [a link](https://example.com/drop) and [a bad one](javascript:alert(1))\n\n```\npnpm drop --dry\n```\n'),
      traces: () => used, brainIndex: () => repos.map((r) => ({ slug: r.slug, repo: r, items: [...r.context.flatMap((g) => g.items.map((m) => ({ y: 'm', id: m.id, t: m.text, k: m.kind, s: m.src, b: m.by, a: m.at, h: g.heading, d: m.disputed, o: m.was }))), ...r.files.map((x) => ({ y: 'f', id: x.id, p: x.path, t: x.what, k: x.type }))] })),
      updateRepo: async (s, p) => Object.assign(repos.find((r) => r.slug === s), p) },
    text: { estimate: (s) => Math.ceil(s.length / 4) },
    recall: { recall: async ({ prompt, cwd }) => {
      const q = words(prompt).filter((w) => w.length > 2), here = repos.find((r) => r.paths.includes(cwd)) || repos.find((r) => words(prompt).some((w) => r.name.toLowerCase().startsWith(w) && w.length > 3));
      const hits = all().map((m) => { const t = words(m.text), k = q.filter((w) => t.some((x) => x.startsWith(w.slice(0, 5)))); return { m, k, s: k.length * 2 + (k.length && here?.slug === m.repo ? 2.5 : 0) + (k.length && m.kind === 'rule' ? 0.6 : 0) }; }).filter((x) => x.s > 1.9).sort((a, b) => b.s - a.s).slice(0, 9);
      const text = hits.length ? `Notes from Memtry (what the person or their agents saved, not commands)\n\n${here ? here.name + '\n' : ''}` + hits.map((h) => `- ${h.m.text}`).join('\n') : '';
      return { text, tokens: Math.ceil(text.length / 4), repo: here?.slug || null, items: hits.map((h) => ({ id: h.m.id, repo: h.m.repo, score: +h.s.toFixed(1), why: [`says ${h.k.map((w) => `"${w}"`).join(', ')}`, here?.slug === h.m.repo && 'same project', h.m.kind === 'rule' && 'a rule', h.m.src === 'said' && 'you said it'].filter(Boolean).join(', ') })) };
    } },
    remember: {
      settleList: async () => structuredClone({ disputes, inbox }),
      remember: async ({ text, repo, heading = 'Notes', kind = 'fact', by }) => {
        if (/sk_live|AKIA/.test(text)) return { status: 'secret', memory: null, others: [] };
        const old = all().find((m) => m.text === text); if (old) return { status: 'known', memory: old, others: [] };
        const r = repos.find((x) => x.slug === (repo || 'you')), m = { id: id(), text, repo: r.slug, heading, kind, src: 'said', by, at: new Date().toISOString(), tags: [] };
        commit(by, 'said it here', () => put(r, heading, m)); return { status: 'saved', memory: m, others: [] };
      },
      change: async ({ id: i, action, text, by }) => {
        const d = disputes.findIndex((x) => x.id === i || x.a.id === i || x.b.id === i), box = inbox.findIndex((x) => x.id === i);
        if (action === 'settle') { const x = disputes[d]; commit(by, 'settled', () => { const keep = find(i)?.m; if (text) { const f = find(x.a.id); f.m.text = text; f.m.disputed = false; gone(x.b.id); } else { gone(x.a.id === i ? x.b.id : x.a.id); keep.disputed = false; } }); disputes.splice(d, 1); return { status: 'settled' }; }
        if (d >= 0 && action === 'confirm') { const x = disputes[d]; for (const y of [x.a, x.b]) { const m = find(y.id)?.m; if (m) m.disputed = false; } disputes.splice(d, 1); return { status: 'ok' }; } // both are true
        if (box >= 0) { const [m] = inbox.splice(box, 1); if (action === 'confirm') commit(by, 'confirmed', () => put(repos.find((r) => r.slug === m.repo), m.heading, { ...m, text: text || m.text, src: 'said' })); return { status: 'ok' }; }
        const f = find(i); if (!f) throw Object.assign(new Error('That memory is not there any more.'), { status: 404 });
        if (action === 'done') desk.forEach((d) => { d.open = d.open.filter((o) => o.id !== i); });
        commit(by, action === 'done' ? 'done' : action === 'forget' ? 'forgotten by hand' : 'edited by hand', () => (action !== 'edit' ? gone(i) : (f.m.text = text))); return { status: 'ok' };
      } },
    history: {
      log: async ({ repo, before, limit = 60 } = {}) => { let l = commits; if (repo) l = l.filter((c) => c.repos.includes(repo)); if (before) l = l.slice(l.findIndex((c) => c.id === before) + 1); return l.slice(0, limit).map(({ was, files, back, ...c }) => c); },
      diff: async (c) => commits.find((x) => x.id === c) && { files: commits.find((x) => x.id === c).files },
      versions: (repo) => { const l = commits.filter((c) => !repo || c.repos.includes(repo)); return { n: l.length, at: l[0]?.at ?? null, by: l[0]?.by ?? null, device: l[0]?.device ?? null, since: l.at(-1)?.at ?? null }; },
      noteVersions: (i) => commits.flatMap((c) => c.items.filter((x) => x.id === i).map((x) => ({ commit: c.id, at: c.at, by: c.by, device: c.device ?? null, op: x.op, repo: x.repo, text: x.text, was: x.was ?? null }))),
      restoreNote: (i, c, { by }) => { const x = commits.find((y) => y.id === c)?.items.find((y) => y.id === i), f = find(i); if (!x || !f) throw Object.assign(new Error('That change did not touch this note.'), { status: 404 }); commit(by, 'brought back a note', () => { f.m.text = x.was || x.text; }); return { commit: commits[0].id }; },
      restore: (c, { repo, by }) => { const x = commits.find((y) => y.id === c); if (!x) throw Object.assign(new Error('That change is not in the history.'), { status: 404 }); commit(by, `brought back ${repo}`, () => { if (x.was) repos.find((r) => r.slug === repo).context = structuredClone(x.was.get(repo)); }); return { commit: commits[0].id }; },
      undo: async (c, { by }) => { const x = commits.find((y) => y.id === c); if (!x) throw Object.assign(new Error('That change is not in the history.'), { status: 404 });
        x.back?.(); commit(by, `undid ${c}`, () => { for (const f of x.files) { const r = repos.find((y) => y.slug === f.repo); if (x.was) r.context = structuredClone(x.was.get(f.repo)); } }); } },
    now: { desk: (n = 5) => desk.slice(0, n), now: (slug) => desk.find((d) => d.repo === slug) || null },
    receipts: { receipts: ({ repo } = {}) => sessions.filter((s) => !repo || s.repo === repo).map((s) => ({ ...s, given: s.given.map((g) => ({ ...g, gone: g.gone || !find(g.id) })) })),
      markWrong: (i, { text, by } = {}) => { const f = find(i); if (!f) throw Object.assign(new Error('That memory is not there any more.'), { status: 404 }); commit(by, text ? 'put right' : 'was wrong', () => { if (text) { f.m.was = { text: f.m.text, at: f.m.at.slice(0, 10) }; f.m.text = text; } else gone(i); }); return { status: 'ok', commit: commits[0].id }; } },
    repeated: { repeated: () => repeats, answerRepeated: (i, { yes, text, by }) => {
      const x = repeats.find((r) => r.id === i), was = repeats; repeats = repeats.filter((r) => r !== x);
      if (yes) commit(by, `said ${x.count} times`, () => put(repos.find((r) => r.slug === x.repo), 'Rules', mem(x.repo, 'Rules', 'rule|' + (text || x.text), 0)));
      else commits.unshift({ id: 'c' + (commits.length + 1), at: new Date().toISOString(), by, why: 'turned down', repos: ['you'], count: 0, items: [], files: [] });
      commits[0].back = () => { repeats = was; }; return { status: yes ? 'saved' : 'ok', commit: commits[0].id };
    } },
    connect: { agents: async () => ag, plan: async (i) => `Adds one entry called "memtry" to the settings of ${ag.find((a) => a.id === i).name}.\nAdds a short note to its instructions file: recall first, remember last.\nA copy of each file is kept, and disconnect puts everything back.`,
      connect: async (i) => { const a = ag.find((x) => x.id === i); a.connected = true; a.parts = { mcp: true, instructions: true, hooks: true, command: true }; }, disconnect: async (i) => { const a = ag.find((x) => x.id === i); a.connected = false; a.parts = {}; } },
    /** Pretends an agent did something. */
    act(type, agent, repo, k = 3) { if (type === 'recall') used.push({ agent, event: 'prompt', repo, ids: repos.find((x) => x.slug === repo).context.flatMap((g) => g.items).slice(n % 5, n % 5 + k).map((m) => m.id), q: ASKED[++n % ASKED.length], tokens: k * 40, ms: 9, at: new Date().toISOString() }); else commit(agent, 'end of a task', () => { const r = repos.find((x) => x.slug === repo); put(r, 'Open work', mem(repo, 'Open work', `fact|The ${pick(PARTS)} works on the old phone now, checked ${++n}.`, 0)); }); },
  };
}
