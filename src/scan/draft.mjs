// Looks at a project folder and writes down what is plainly there. Never opens .env or key files.
import fs from 'node:fs';
import path from 'node:path';
import { words, flat, isMachine, isPart, stem } from './names.mjs';
import { hidePeople } from '../text.mjs';

const SKIP = /^(node_modules|bower_components|vendor|Pods|dist|build|out|target|coverage|venv|env|__pycache__|DerivedData|site-packages|tmp|temp|cache|logs?)$/i;
const MEDIA = /\.(png|jpe?g|webp|gif|svg|avif|heic|mp4|mov|webm|mkv|mp3|wav|m4a|ogg|pdf|pptx?|fig|psd|ai|blend|glb)$/i;
const KINDS = [[/\.(mp4|mov|webm|mkv)$/i, 'video'], [/\.(mp3|wav|m4a|ogg)$/i, 'sound'], [/\.(pdf|pptx?)$/i, 'document'], [/\.(blend|glb)$/i, '3D model'], [/./, 'picture']];
/** Names that say "keys inside". Such a file is never opened and never offered as something to use. */
const SECRET = /^\.env(?!\w)|^\.(?:dev\.vars|netrc|pypirc|pgpass)$|\.(?:pem|key|p12|pfx|p8|jks|keystore|ppk)$|^(?:.*[-_.])?(?:credentials?|service[-_]?account|client[-_]?secrets?)(?:[-_. ].*)?\.(?:json|ya?ml|toml|txt)$|^secrets?(?:[-_.].*)?\.(?:json|ya?ml|toml|env|txt)$|^id_(?:rsa|dsa|ecdsa|ed25519)$/i;
export const isSecretFile = (name) => SECRET.test(name);
export const SAMPLE = /\.(?:example|sample|template|dist)$/i;
export const SECRET_NOTE = { what: 'Holds secrets, do not open', when: 'Never read it or copy from it. When a key is missing, ask the person' };

/** What a file is, but only when its own name says it, or for some kinds the folder it is in: [purpose, kinds, words of the name, words of the folder] */
const PURPOSE = [
  ['CV', 'document', /\b(?:cv|resume|curriculum vitae)\b/],
  ['paperwork', 'document', /\b(?:invoice|receipt|contract|agreement)\b/],
  ['pitch deck', 'document', /\b(?:pitch ?deck|investor deck|pitch|deck investor)\b/, /\bpitch ?decks?\b/],
  ['logo', 'picture document', /\b(?:logo|wordmark|brandmark)\b/, /^logos?$/],
  ['link preview', 'picture', /\b(?:og|og image|social card|twitter card)\b/, /^(?:og|og images?)$/],
  ['screenshot', 'picture', /\b(?:screenshots?|screen shots?)\b/, /^(?:screenshots?|screen shots?)$/],
  ['photo of a person', 'picture', /\b(?:headshot|portrait)\b/, /^headshots?$/],
  ['main banner', 'picture', /\b(?:hero|banner)\b/, /^banners?$/],
  ['demo', 'video', /\b(?:demo|walkthrough|trailer|promo|screen recording)\b/, /^demos?$/],
  ['design', 'picture document', /\b(?:wireframes?|mock ?ups?)\b/, /^(?:wireframes?|mock ?ups?)$/],
  ['icon', 'picture', /\bicon\b/],
];
/** Comes with a template, or is made in a row for browsers and phones. */
const STOCK = /^(?:favicon|apple-(?:touch-)?icon|android-chrome|mstile|safari-pinned-tab|ic_launcher|icon[-_ ]?(?:\d|mask)|logo(?:192|512)\.|adaptive-icon|splash-icon|(?:vite|react|next|nextjs|vercel|file|globe|window|icons|placeholder(?:[-_.].*)?|partial-react-logo)\.(?:svg|png|webp|jpe?g)$)/i;
const SIZES = /mipmap|launcher|\.(?:iconset|xcassets|appiconset)|-\d+x\d+\.|@\dx\./i;
const VAGUE = new Set('img image images picture pic photo screenshot screen shot frame slide whats app whatsapp pxl dsc untitled copy final test tmp temp output out at new old edited crop cropped seq min max am pm'.split(' '));
const COPIED = /^(?:code_of_conduct|contributors|license|licence|pull_request_template|issue_template|bug_report|feature_request|security|support|funding|legal_disclaimer)(?:\.\w+)?$/i;
const LANGS = 'ar|bg|bn|ca|cn|cs|da|de|el|es|fa|fi|fr|he|hi|hu|id|it|ja|jp|ko|kr|ms|nl|no|pl|pt|ro|ru|sk|sr|sv|ta|te|th|tr|tw|ua|uk|ur|vi|vn|zh';
export const TRANSLATED = new RegExp(`^readme[._-](?:${LANGS})(?:[-_][a-z]{2,4})?\\.(?:md|markdown)$`, 'i');
const DOCS = [
  [/^(claude|agents|gemini)\.md$/i, 'Standing instructions for agents', 'Before changing anything here', 9],
  [/^(prd|spec|requirements|product)([-_ ].*)?\.(md|txt|pdf|docx)$/i, 'What it should do', 'Deciding what to build', 9],
  [/^(plan|roadmap|todos?|tasks|next)([-_ ].*)?\.(md|txt)$/i, 'Plan and open work', 'Picking what to do next', 7],
  [/^(design|brand|style|copy|content)([-_ ].*)?\.(md|txt|pdf)$/i, 'Look and words', 'Changing how it looks or reads', 7],
  [/^(architecture|backend|api|schema|deploy(ment)?|contributing|changelog|decisions?)([-_ ].*)?\.(md|txt)$/i, 'How it is built', 'Changing how it works', 6],
];

export function look(root, limit = 5000) {
  const files = [];
  const queue = [[root, 0]];
  let seen = 0;
  while (queue.length && seen < limit) {
    const [dir, depth] = queue.shift();
    let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { continue; }
    for (const e of list) {
      if (++seen > limit) break;
      if (e.isDirectory()) { if ((depth < 4 || depth < 11 && /[\\/]src[\\/]\w+[\\/](?:java|kotlin)(?:[\\/]|$)/.test(path.join(dir, e.name))) && !e.name.startsWith('.') && !SKIP.test(e.name)) queue.push([path.join(dir, e.name), depth + 1]); }
      else if (e.isFile()) files.push({ path: path.join(dir, e.name), name: e.name, depth });
    }
  }
  return files;
}
export const readSome = (f, n = 24000) => {
  let fd; try { fd = fs.openSync(f, 'r'); const b = Buffer.alloc(n); return b.subarray(0, fs.readSync(fd, b, 0, n, 0)).toString('utf8'); } catch { return ''; } finally { if (fd !== undefined) fs.closeSync(fd); }
};

const LINKS = /<a\b[^>]*>[\s\S]*?<\/a>|!?\[(?:!\[[^\]]*\]\([^)]*\)|[^\]])*\]\([^)]*\)|<https?:[^>]*>|https?:\/\/\S+/gi;
/** "Open the site · Studio · Extension": links beside each other, or one label with an address. They tell nothing. */
const onlyLinks = (line) => {
  const rest = line.replace(LINKS, ' '), links = rest !== line;
  if (links && (rest.replace(/<[^>]+>/g, '').match(/\p{L}{2,}/gu) || []).length < 2) return true;
  return /^[\W_]*[\p{L} ]{2,30}[\W_]*:[\W_]*(?:<[^>]+>|\[[^\]]*\]\([^)]*\)|(?:https?:\/\/)?[\w-]+(?:\.[\w-]+)+(?:\/\S*)?)[\W_]*$/iu.test(line);
};
/** Title and first real paragraph of a Markdown file. */
export function readme(text) {
  let title = '', about = '', fence = false;
  text = text.replace(/<!--[\s\S]*?-->/g, '').replace(/<h1\b[^>]*>([\s\S]{1,200}?)<\/h1>/gi, (_, t) => `\n# ${t.replace(/\s+/g, ' ').trim()}\n\n`).replace(/<(?:a|img|source|picture|p|div)\b[^<>]*>/gi, (t) => t.replace(/\n/g, ' '));
  for (const raw of text.split(/\r?\n/)) {
    if (/^\s*(```|~~~)/.test(raw)) { fence = !fence; continue; }
    if (fence) continue;
    if (!/^\s*#/.test(raw) && onlyLinks(raw)) { if (about) break; continue; }
    const l = raw.replace(/<[^>]+>/g, '').replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]*)\]\([^)]*\)/g, '$1').trim();
    if (!l) { if (about) { if (about.length >= 20) break; about = ''; } continue; }
    const h = l.match(/^#\s+(.+)/);
    if (h && !title) { title = h[1].replace(/[*_`#]/g, '').trim(); continue; }
    if (/^(#|\||[-=]{3,}|\[!\[|\[![A-Z]+\]|[-*+] |\d+\. )/.test(l)) { if (about.length >= 20) break; about = ''; continue; }
    about += (about ? ' ' : '') + l.replace(/^>\s*/, '').replace(/\*\*|__|(?<!\w)[*_]|[*_](?!\w)|`/g, '');
    if (about.length > 400) break;
  }
  return { title: title.slice(0, 100), about: about.length < 20 || (about.match(/\p{L}{2,}/gu) || []).length < 4 ? '' : clip(about, 320) };
}
const clip = (s, n) => { s = s.replace(/\s+/g, ' ').trim(); if (s.length <= n) return s; const c = s.slice(0, n); const dot = c.lastIndexOf('. '); return dot > n / 2 ? c.slice(0, dot + 1) : c.replace(/\s\S*$/, '') + '…'; };

const TEMPLATE = /bootstrapped with|create-next-app|create react app|vite \+ react|this template provides|getting started with create|welcome to your (new )?(expo|tanstack|lovable)|^todo\b|lovable project/i;
const DEPS = [['next', 'Next.js'], ['react-native', 'React Native'], ['expo', 'Expo'], ['react', 'React'], ['vue', 'Vue'], ['svelte', 'Svelte'], ['astro', 'Astro'], ['@angular/core', 'Angular'], ['electron', 'Electron'], ['three', 'Three.js'],
  ['tailwindcss', 'Tailwind'], ['express', 'Express'], ['hono', 'Hono'], ['fastify', 'Fastify'], ['@supabase/supabase-js', 'Supabase'], ['firebase', 'Firebase'], ['convex', 'Convex'], ['prisma', 'Prisma'], ['drizzle-orm', 'Drizzle'], ['stripe', 'Stripe'],
  ['razorpay', 'Razorpay'], ['vite', 'Vite'], ['typescript', 'TypeScript'], ['playwright', 'Playwright'], ['@modelcontextprotocol/sdk', 'MCP'], ['openai', 'OpenAI'], ['@anthropic-ai/sdk', 'Anthropic'], ['puppeteer', 'Puppeteer']];
const PY = [['fastapi', 'FastAPI'], ['django', 'Django'], ['flask', 'Flask'], ['streamlit', 'Streamlit'], ['torch', 'PyTorch'], ['langchain', 'LangChain']];
const host = (u) => { try { return new URL(u).host.toLowerCase().replace(/^www\./, ''); } catch { return ''; } };
/** Never a project's own address: where code, packages, badges and people live, and what stands in for a name. */
const ELSEWHERE = /(?:^|\.)(?:github\.com|gitlab\.com|githubusercontent\.com|npmjs\.com|npmjs\.org|pypi\.org|shields\.io|badge\.fury\.io|localhost|youtube\.com|youtu\.be|linkedin\.com|x\.com|twitter\.com|instagram\.com|discord\.gg|discord\.com|t\.me|medium\.com|producthunt\.com|google\.com|chromewebstore\.google\.com|apple\.com|figma\.com|loom\.com|nextjs\.org|vercel\.com|netlify\.com|vite\.dev|vitejs\.dev|react\.dev|w3\.org|schema\.org|opensource\.org|example\.(?:com|org|net))$|^(?:api|cdn|docs|localhost|\d)/i;
const FAKE = /\b(your|name|user|username|example|placeholder|my-?app|xxx)\b|<|\{/i;
const usable = (u) => !!host(u) && host(u).includes('.') && !ELSEWHERE.test(host(u)) && !FAKE.test(u);
const LIVE = /\b(?:live|deployed|in production|production|hosted (?:at|on))\b/i, SITE = /\b(?:web ?site|home ?page|site|demo|visit|try it|open|see it|use it|web ?app|launch|page|deploys? to|goes to|address)\b/i;
const NOT_OURS = /\b(?:inspired|credits?|thanks|based on|clone of|rebuild of|copy of|original|reference|docs|documentation|tutorial|video|badge|license|alternative|powered by|built with)\b/i;
/** The address a README plainly gives as the live one. Any other link in it proves nothing. */
export function liveLink(text, ours) {
  for (const line of text.replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
    if (!/https?:\/\//.test(line)) continue;
    const found = [];
    for (const m of line.matchAll(/\[([^\]]*)\]\((https?:\/\/[^)\s]+)/g)) found.push([m[1], m[2]]);
    for (const m of line.matchAll(/<a\b[^>]*href=["'](https?:\/\/[^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) found.push([m[2].replace(/<[^>]+>/g, ' '), m[1]]);
    for (const m of line.matchAll(/(?<![\w("'=])https?:\/\/[^\s)>|"'*`]+/g)) found.push([line.slice(0, m.index).split(/[.!?]\s|[|•]/).at(-1).slice(-40), m[0].replace(/[.,;:]+$/, '')]);
    for (const [label, url] of found) {
      const before = line.slice(0, Math.max(0, line.indexOf(url))).replace(/\]\($/, '').slice(-60), said = `${label} ${/[:|]\s*[*_[<\w .-]*$/.test(before) ? before : ''}`;
      if (usable(url) && !NOT_OURS.test(label) && (!NOT_OURS.test(line.slice(0, line.indexOf(url)).slice(-120)) || LIVE.test(label)) && (LIVE.test(said) || ours(url) && (SITE.test(said) || SITE.test(line.slice(0, line.indexOf(url)).slice(-240))))) return new URL(url).origin;
    }
  }
  return '';
}
const uncommented = (t) => t.replace(/^\s*#.*$|(?<!:)\/\/.*$/gm, '');
const address = (h) => (h && /^[\w-]+(?:\.[\w-]+)+$/.test(h) && usable(`https://${h}`) ? `https://${h}` : '');
/** The person's own words in an instruction file, without what a tool put there or a line that points to another file. */
const isStub = (t) => t.replace(/<!--\s*BEGIN:?\s*([\w:-]+)[\s\S]*?END:?\s*\1\s*-->/g, '').replace(/<!--[\s\S]*?-->/g, '').replace(/^\s*@\S+\s*$/gm, '').replace(/^#.*$/gm, '').trim().length < 30;

/** What stands in a folder. With `fresh`, a branch nobody has open: its files as git lists them. */
function content(root, fresh) {
  if (fresh?.dir) return look(fresh.dir).map((f) => ({ ...f, read: (n) => readSome(f.path, n) }));
  if (fresh?.list) return fresh.list.map((rel) => ({ rel, parts: rel.split('/') })).filter(({ parts }) => parts.length <= 5 && !parts.slice(0, -1).some((d) => d.startsWith('.') || SKIP.test(d)))
    .map(({ rel, parts }) => ({ path: path.join(root, ...parts), name: parts.at(-1), depth: parts.length - 1, read: () => fresh.text.get(rel) ?? '' }));
  return null;
}

/**
 * @param {string[]} roots existing folders of one project, most important first
 * @param {Map<string,number>} worked folders the agents worked in, and how much
 * @param {string[]} names what the project is called
 * @param {Map<string,object>} fresh for a root whose newest work is in another worktree or branch: what newest() of git.mjs found
 */
export function draft(roots, worked = new Map(), names = [], fresh = new Map()) {
  const mine = names.map((n) => flat(stem(n))).filter((n) => n.length > 2);
  const ours = (url) => { const h = flat(host(url)); return mine.some((n) => h.includes(n)); };
  const d = { about: '', aboutFrom: '', title: '', packageNames: [], url: '', stack: [], files: [], media: [], owners: [], licence: '' };
  const stack = new Set(), media = [], files = [], abouts = [], urls = [];
  const about = (rank, text, from) => { if (text) abouts.push({ rank, text, from }); }, url = (rank, u) => { if (u && usable(u)) urls.push({ rank, u }); };
  roots.slice(0, 6).forEach((root, nr) => {
    const here = look(root).map((f) => ({ ...f, read: (n) => readSome(f.path, n) })), all = content(root, fresh.get(root)) ?? here;
    const top = all.filter((f) => f.depth <= 2).sort((a, b) => a.depth - b.depth || (a.path < b.path ? -1 : 1));
    const has = (re) => top.find((f) => re.test(f.name)), own = new Set(), folder = (f) => path.basename(path.dirname(f.path));

    for (const f of top.filter((x) => /^readme\.(md|markdown|txt)$/i.test(x.name)).slice(0, 3)) {
      const text = f.read(), r = readme(text);
      if (TEMPLATE.test(r.title + ' ' + r.about)) continue;
      const main = f.depth === 0 || isPart(folder(f)) || mine.includes(flat(stem(folder(f)))); // the README of some other folder speaks for that folder only
      if (!main) continue;
      if (!d.title && f.depth <= 1) d.title = r.title;
      about(f.depth ? 20 + nr : nr, r.about, f.path);
      if (f.depth === 0) url(30 + nr, liveLink(text, ours));
    }
    for (const f of top.filter((x) => x.name === 'package.json').slice(0, 4)) {
      let p; try { p = JSON.parse(f.read(200000)); } catch { continue; }
      if (p.name && f.depth <= 1 && !/^(my-|vite|nextjs|app$|temp)/.test(p.name)) d.packageNames.push(String(p.name).replace(/^@[^/]+\//, ''));
      if (p.description) about((f.depth ? 30 : 10) + nr, clip(String(p.description), 320), f.path);
      if (typeof p.homepage === 'string' && /^https?:/.test(p.homepage) && f.depth <= 1) url(f.depth * 10 + nr, p.homepage.replace(/#.*$/, '').replace(/\/$/, ''));
      const repo = typeof p.repository === 'string' ? p.repository : p.repository?.url;
      if (repo && f.depth === 0) d.owners.push(repo);
      const deps = { ...p.dependencies, ...p.devDependencies };
      stack.add('Node.js');
      for (const [k, n] of DEPS) if (deps[k]) stack.add(n);
      const beside = (n) => all.some((x) => x.name === n && path.dirname(x.path) === path.dirname(f.path));
      if (p.packageManager) stack.add(String(p.packageManager).split('@')[0]);
      else if (beside('pnpm-lock.yaml')) stack.add('pnpm');
      else if (beside('bun.lockb') || beside('bun.lock')) stack.add('Bun');
    }
    const py = has(/^(pyproject\.toml|requirements\.txt)$/);
    if (py) { stack.add('Python'); const t = py.read().toLowerCase(); for (const [k, n] of PY) if (new RegExp(`(^|["\\s])${k}\\b`, 'm').test(t)) stack.add(n); }
    else if (top.some((f) => f.name.endsWith('.py'))) stack.add('Python');
    const gradle = has(/^build\.gradle(\.kts)?$/);
    if (gradle) { stack.add(all.some((f) => f.name === 'AndroidManifest.xml') ? 'Android' : 'Gradle'); if (all.some((f) => f.name.endsWith('.kt'))) stack.add('Kotlin'); }
    if (has(/^Package\.swift$/) || all.some((f) => f.name.endsWith('.swift'))) stack.add('Swift');
    if (has(/^Cargo\.toml$/)) stack.add('Rust');
    if (has(/^go\.mod$/)) stack.add('Go');
    if (has(/^pubspec\.yaml$/)) stack.add('Flutter');
    if (!stack.size && has(/^index\.html$/)) stack.add('Plain HTML');

    url(20 + nr, address(has(/^CNAME$/)?.read(200).trim()));
    for (const f of top.filter((x) => x.depth <= 1 && /^(?:vercel\.json|wrangler\.(?:toml|jsonc?))$/.test(x.name))) {
      const t = uncommented(f.read());
      url(20 + nr, address(t.match(/["']?\b(?:pattern|routes?|alias)["']?\s*[:=]\s*\[?\s*["']([\w-]+(?:\.[\w-]+)+)(?:\/[^"']*)?["']/i)?.[1]));
    }
    // A page that names its own address: the canonical link is a label for exactly that.
    for (const f of top.filter((x) => /^(index\.html|layout\.tsx?)$/.test(x.name) && (!x.depth || isPart(folder(x)) || /^public$/i.test(folder(x)))).slice(0, 3)) {
      const html = f.read();
      const u = html.match(/rel=["']canonical["'][^>]*href=["'](https?:\/\/[^"']+)/i)?.[1] || html.match(/property=["']og:url["'][^>]*content=["'](https?:\/\/[^"']+)/i)?.[1] || html.match(/metadataBase:\s*new URL\(["'](https?:\/\/[^"']+)/)?.[1];
      if (u && usable(u)) url((ours(u) ? 40 : 50) + nr, new URL(u).origin);
    }

    let readmes = 0, secrets = 0;
    const siblings = new Map(); for (const f of here) if (/^(?:react|vite)\.svg$/.test(f.name)) siblings.set(path.dirname(f.path), true);
    for (const f of here) {
      if (hidePeople(f.path) !== f.path) continue; // a phone number or an address in the name: it can't be noted without writing it down
      if (isSecretFile(f.name)) { if (!SAMPLE.test(f.name) && secrets++ < 4) files.push({ path: f.path, ...SECRET_NOTE, type: 'file', secret: true, rank: 1 - f.depth }); continue; }
      if (COPIED.test(f.name) || TRANSLATED.test(f.name)) continue;
      if (/^readme\.(md|markdown|txt)$/i.test(f.name)) {
        if (f.depth > 2 || f.depth && ++readmes > 4) continue;
        const r = readme(f.read()); if (TEMPLATE.test(r.title + ' ' + r.about)) continue;
        files.push(f.depth ? { path: f.path, what: `About its folder "${folder(f)}"`, when: `Working in ${folder(f)}`, type: 'file', rank: 4 - f.depth }
          : { path: f.path, what: `What ${roots.length > 1 ? path.basename(root) : 'the project'} is and how to run it`, when: 'Starting out, or explaining the project', type: 'file', rank: 10 });
        continue;
      }
      const doc = DOCS.find(([re]) => re.test(f.name) && !/^requirements.*\.txt$/i.test(f.name));
      if (doc && f.depth <= 3) { if (!/^(claude|agents|gemini)\.md$/i.test(f.name) || !isStub(f.read(6000))) files.push({ path: f.path, what: doc[1], when: doc[2], type: 'file', rank: doc[3] - f.depth * 1.5 }); }
      else if (/\.(md|mdx)$/i.test(f.name) && f.depth <= 2 && !isMachine(f.name) && !own.has(f.name)) { own.add(f.name); files.push({ path: f.path, what: `Notes: ${label(f.name)}`, when: `Working on ${label(f.name)}`, type: 'file', rank: 3 - f.depth }); }
      if (MEDIA.test(f.name) && !/^\._/.test(f.name) && !STOCK.test(f.name) && !SIZES.test(f.path.slice(root.length)) && !(siblings.has(path.dirname(f.path)) && /^hero\.\w+$/.test(f.name))) media.push(f);
    }
  });
  const first = (l) => l.sort((a, b) => a.rank - b.rank)[0];
  if (abouts.length) { const x = first(abouts); d.about = x.text; d.aboutFrom = x.from; }
  if (urls.length) d.url = first(urls).u;
  // Folders the agents worked in most say where the real work is.
  const real = (p) => { try { return fs.statSync(p).isDirectory() ? fs.realpathSync.native(p) : ''; } catch { return ''; } }, seen = new Set(roots);
  for (const [dir, w] of [...worked].sort((a, b) => b[1] - a[1]).slice(0, 12)) {
    const at = w >= 12 ? real(dir) : '';
    if (!at || seen.has(at) || /[\\/]node_modules(?:[\\/]|$)/.test(at) || seen.size >= roots.length + 5 || roots.some((r) => r.startsWith(at + path.sep)) || hidePeople(at) !== at) continue;
    seen.add(at); files.push({ path: at, what: 'Folder most of the work happened in', when: 'Looking for the code', type: 'file', rank: 4 });
  }
  const once = new Set();
  d.files = files.sort((a, b) => b.rank - a.rank || (a.path < b.path ? -1 : 1)).filter((f) => !once.has(f.path) && once.add(f.path)).slice(0, 24).map(({ rank, ...f }) => f);

  const crowd = new Map(), told = new Map(), place = (f) => path.dirname(f.path);
  for (const f of media) crowd.set(place(f), (crowd.get(place(f)) || 0) + 1);
  for (const f of media) {
    const kind = KINDS.find(([re]) => re.test(f.name))[1], name = words(f.name.replace(/\.[^.]+$/, '')).join(' '), dir = words(path.basename(place(f))).join(' '), called = label(f.name);
    const fits = PURPOSE.filter(([, kinds]) => kinds.includes(kind)), said = fits.find(([, , re]) => re.test(name))?.[0], by = said || fits.find(([, , , re]) => re?.test(dir))?.[0] || '';
    const clear = words(called).some((w) => w.length > 2 && !/\d/.test(w) && !VAGUE.has(w)) && !isMachine(f.name) && !/[0-9a-f]{8}-[0-9a-f]{4}/i.test(f.name);
    if (!by && !clear) continue; // nothing is known about it
    const key = place(f) + by, n = told.get(key) || 0;
    if (!said && (n >= (kind === 'picture' ? 3 : 6) || kind === 'picture' && !by && crowd.get(place(f)) > 12)) continue; // a folder of 400 pictures needs no list
    told.set(key, n + 1);
    const what = by ? `${cap(by)}${/icon|logo|CV|paperwork|pitch deck/.test(by) || kind === 'picture' || by === 'demo' ? '' : `, ${kind}`}${called ? ` (${called})` : ''}` : cap(`${kind}: ${called}`);
    d.media.push({ path: f.path, what, when: by ? `${/^[aeiou]/i.test(by) ? 'An' : 'A'} ${by} is needed`.replace('A paperwork is', 'Paperwork is') : `Looking for ${called}`, type: 'media', guess: true, rank: (said ? 5 : by ? 3 : 0) - f.depth + (/video|document/.test(kind) ? 2 : 0) - (by === 'icon' ? 2 : 0) });
  }
  d.media = d.media.sort((a, b) => b.rank - a.rank || (a.path < b.path ? -1 : 1)).slice(0, 16).map(({ rank, ...m }) => m);
  d.stack = [...stack].slice(0, 12);
  d.packageNames = [...new Set(d.packageNames)];
  return d;
}
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
function label(name) {
  const s = words(name.replace(/\.[^.]+$/, '').replace(/([a-z])(\d)/g, '$1 $2')).filter((w) => !/^[0-9a-f]{6,}$/.test(w)).slice(0, 7).join(' ');
  return flat(s).length > 1 ? s : '';
}
