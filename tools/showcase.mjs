// Makes the pictures in docs/media again, from the real command line, the real hook and the real view, on an invented brain in a throwaway home folder.
//   PLAYWRIGHT=<folder of playwright-core> node tools/showcase.mjs [hero|onboarding|brain|recall|pages|social ...]
// Needs Google Chrome, and cwebp and webpmux (from libwebp) for the two moving pictures. Your own brain is never opened.
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { ANSWERS, PROJECTS, QUESTION, RULE } from './showcase-data.mjs';

const here = (p) => fileURLToPath(new URL(p, import.meta.url)), href = (p) => JSON.stringify(new URL(p, import.meta.url).href), OUT = here('../docs/media'), BIN = here('../bin/memtry.mjs');
if (!process.env.PLAYWRIGHT) { console.error('Set PLAYWRIGHT to a playwright-core folder.'); process.exit(1); }
// The throwaway home comes first: everything below sees only this one.
const tmp = fs.realpathSync(fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-show-'))), home = path.join(tmp, 'anaya'); fs.mkdirSync(home);
process.on('exit', () => fs.rmSync(tmp, { recursive: true, force: true })); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
const env = { PATH: process.env.PATH, HOME: home, USERPROFILE: home, MEMTRY_NO_VIEW: '1', MEMTRY_NO_AUTOSYNC: '1', MEMTRY_AGENTS_BY_FILES: '1', NO_COLOR: '1' };
const { chromium } = createRequire(import.meta.url)(path.resolve(process.env.PLAYWRIGHT)), wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
const browser = await chromium.launch({ channel: 'chrome', args: ['--use-angle=metal', '--enable-gpu'] });
const memtry = (brain, args, input) => execFileSync(process.execPath, [BIN, ...args], { env: { ...env, MEMTRY_HOME: brain }, input, encoding: 'utf8', cwd: home }).trim();

/* ---------- the invented brains ---------- */

/** full: many notes and a quiet day. busy: the same, and four agents at work. asked: fewer, and things only the person can settle. Written by the real engine. */
async function brain(name) {
  const dir = path.join(tmp, name); if (fs.existsSync(dir)) return dir;
  if (name === 'busy') {
    fs.cpSync(await brain('full'), dir, { recursive: true });
    const ask = (agent, slug, prompt) => memtry(dir, ['hook', 'prompt', `--${agent}`], JSON.stringify({ session_id: `show-${slug}`, cwd: `/Users/anaya/Work/${slug}`, prompt })), save = (agent, slug, text) => memtry(dir, ['remember', text, '--repo', slug, '--src', 'said', '--agent', agent]);
    ask('gemini', 'kirana-ledger', 'How small may the text in the ledger be?'); save('cursor', 'glaze-notebook', 'The tile photo is square.'); ask('codex', 'monsoon-almanac', 'May I add a forecast to the rain page?'); save('claude', 'mitti', RULE); ask('codex', 'mitti', QUESTION);
    return dir;
  }
  execFileSync(process.execPath, ['--input-type=module', '-e', `
    const { fake } = await import(${href('../test/web/fake.mjs')}), full = ${name === 'full'}, mods = fake({ target: full ? 503 : 0 }), seen = new Set();
    for (const r of mods.repos) for (const g of r.context) g.items = g.items.filter((m) => !/<img|Donaudampf/.test(m.text) && !seen.has(r.slug + m.text) && seen.add(r.slug + m.text) && !(full && m.disputed && Date.now() - Date.parse(m.at) < 10 * 864e5));
    if (full) { mods.remember.settleList = async () => ({ disputes: [], inbox: [] }); mods.repeated.repeated = async () => []; }
    await (await import(${href('../test/web/seed.mjs')})).seed(mods); process.exit();`], { env: { ...env, MEMTRY_HOME: dir }, stdio: 'inherit' });
  return dir;
}
/** The real server of the view, in a program of its own. */
async function view(dir) {
  const c = spawn(process.execPath, ['--input-type=module', '-e', `const s = await (await import(${href('../src/server.mjs')})).serve({ port: 0 }); console.log(s.url);`], { env: { ...env, MEMTRY_HOME: dir } });
  const url = await new Promise((ok, no) => { let t = ''; c.stdout.on('data', (d) => { t += d; if (t.includes('\n')) ok(t.trim()); }); c.stderr.on('data', (d) => no(new Error(String(d)))); c.on('exit', () => no(new Error('the view did not start'))); });
  return { url, close: () => c.kill() };
}
async function page(url, width, height, scale = 1, phone = false) {
  const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: scale, colorScheme: 'dark', isMobile: phone, hasTouch: phone }), p = await c.newPage();
  if (url) { await p.goto(url); await p.locator('.trail').first().waitFor(); await wait(3500); }
  return p;
}
/** What the browser paints, with the time of each picture. */
async function film(p) {
  const cdp = await p.context().newCDPSession(p), frames = [];
  cdp.on('Page.screencastFrame', (f) => { frames.push({ at: f.metadata.timestamp * 1000, data: f.data }); cdp.send('Page.screencastFrameAck', { sessionId: f.sessionId }).catch(() => {}); });
  await cdp.send('Page.startScreencast', { format: 'jpeg', quality: 95 });
  return { stop: () => cdp.send('Page.stopScreencast'), at: (t) => (frames.findLast((f) => f.at <= t) ?? frames[0]).data };
}

/* ---------- putting pictures together ---------- */

const font = fs.readFileSync(here('../web/onest.woff2')).toString('base64');
const MARK = '<svg class="m" viewBox="0 0 100 100"><path d="M19 56V28a15.5 15.5 0 0 1 31 0V88M50 28a15.5 15.5 0 0 1 31 0V38" fill="none" stroke="currentColor" stroke-width="12.5" stroke-linecap="round" stroke-linejoin="round"/><circle cx="81" cy="63" r="11" fill="#ffaa00"/></svg>';
const esc = (s) => String(s).replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]);
const CSS = `@font-face{font-family:Onest;src:url(data:font/woff2;base64,${font}) format('woff2');font-weight:300 700}
*{box-sizing:border-box;margin:0}body{background:#170d06;color:#f7ecda;font-family:Onest,sans-serif;overflow:hidden;-webkit-font-smoothing:antialiased}.m{width:1.1em;height:1.1em;vertical-align:-.16em}
.win{position:absolute;background:#1f140b;border:1px solid #3a2a1c;border-radius:20px;overflow:hidden}.win img{display:block;width:100%;height:100%;object-fit:cover}`;
/** Every frame is stored whole. Storing only what changed is smaller, but leaves ghosts on a dark ground. */
async function animate(name, p, seconds, fps, draw, quality = 78) {
  const dir = fs.mkdtempSync(path.join(tmp, 'frames-')), list = []; let last = null;
  for (let i = 0; i < Math.round(seconds * fps); i++) {
    await draw(i / fps); const b = await p.screenshot();
    if (last && b.equals(last)) { list.at(-1).n++; continue; } // nothing moved
    const f = path.join(dir, `${i}.webp`); execFileSync('cwebp', ['-quiet', '-q', String(quality), '-m', '6', '-sharp_yuv', '-o', f, '--', '-'], { input: b }); list.push({ f, n: 1 }); last = b;
  }
  execFileSync('webpmux', [...list.flatMap((x) => ['-frame', x.f, `+${Math.round((x.n * 1000) / fps)}+0+0+0-b`]), '-loop', '0', '-bgcolor', '255,23,13,6', '-o', path.join(OUT, name)], { stdio: 'ignore' });
  fs.rmSync(dir, { recursive: true }); size(name);
}
const size = (name) => console.log(`${name}  ${Math.round(fs.statSync(path.join(OUT, name)).size / 1024)} KB`);
const shot = async (p, name) => { await p.screenshot({ path: path.join(OUT, name), ...(name.endsWith('.jpg') ? { type: 'jpeg', quality: 88 } : {}) }); size(name); };

/* ---------- the pictures ---------- */

const SHOTS = {
  /** One agent is told a rule, the note arrives in the brain, another agent is handed it. All three come from one real run. */
  async hero() {
    const dir = await brain('full'), v = await view(dir), p = await page(v.url, 940, 520, 1.2), f = await film(p); await wait(1000);
    const args = ['remember', RULE, '--repo', 'mitti', '--src', 'said', '--agent', 'claude'], t0 = Date.now(), saved = memtry(dir, args); await wait(4500);
    const handed = JSON.parse(memtry(dir, ['hook', 'prompt', '--codex'], JSON.stringify({ session_id: 'show', cwd: '/Users/anaya/Work/mitti', prompt: QUESTION }))).hookSpecificOutput.additionalContext;
    await f.stop(); await p.context().close(); v.close();
    const lines = handed.split('\n').filter((l) => l.startsWith('- ')); if (!lines[0].includes(RULE)) throw new Error(`The rule did not come first:\n${handed}`);
    const cmd = `memtry remember "${RULE}" --repo mitti --src said --agent claude`, c = await page(null, 1200, 750);
    await c.setContent(`<style>${CSS}
.steps{position:absolute;left:40px;right:40px;top:26px;height:56px;display:flex;align-items:center;gap:20px;font-size:30px;color:#8d7b66}.steps b{font-weight:600}.steps i{flex:1;height:2px;background:#3a2a1c;position:relative}.steps u{position:absolute;inset:0 auto 0 0;background:#fa0;width:0}
.win{left:36px;top:104px;width:1128px;height:624px;background:#150d07}.pane{position:absolute;inset:0;opacity:0}.term{padding:34px 42px;font:30px/1.42 ui-monospace,SFMono-Regular,Menlo,monospace}.lab{font:500 25px/1.3 Onest;color:#c4b299;margin-bottom:14px}.say{margin-bottom:44px;min-height:86px}.say:before{content:'> ';color:#fa0}.cmd{color:#e6d5bb}.cmd:before{content:'$ ';color:#fa0}.out{white-space:pre-wrap;color:#ffc14d;margin-top:14px}
.note{padding:14px 18px;margin:0 -18px 14px;border-radius:12px;background:#33220f;color:#ffd585}.more{color:#8d7b66;font-size:23px;line-height:1.55;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}</style>
<div class="steps"><b id="s0">You tell Claude Code</b><i><u id="l0"></u></i><b id="s1">Memtry keeps it</b><i><u id="l1"></u></i><b id="s2">Codex knows</b></div>
<div class="win"><div class="pane term" id="p0"><div class="lab">You, in Claude Code</div><div class="say" id="say0"></div><div id="a0"><div class="lab">Claude Code saves it</div><div class="cmd" id="cmd"></div><div class="out" id="out">${esc(saved.split('\n\n')[0])}</div></div></div>
<div class="pane" id="p1"><img id="brain"></div>
<div class="pane term" id="p2"><div class="lab">You, later, in a new Codex chat</div><div class="say" id="say1" style="min-height:42px"></div><div id="a1"><div class="lab">What Codex is handed with your question</div><div class="note">${esc(lines[0])}</div>${lines.slice(1, 4).map((l) => `<div class="more">${esc(l)}</div>`).join('')}</div></div></div>`);
    await animate('hero.webp', c, 12, 15, (t) => c.evaluate(async ({ t, said, cmd, asked, shot }) => {
      const $ = (i) => document.getElementById(i), k = (a, b) => Math.min(1, Math.max(0, (t - a) / (b - a))), type = (s, a, b) => s.slice(0, Math.round(s.length * k(a, b))), over = t > 11.75;
      $('p0').style.opacity = over ? k(11.75, 12) : 1 - k(3.45, 3.6); $('p1').style.opacity = k(3.6, 3.8) * (1 - k(8, 8.15)); $('p2').style.opacity = k(8.15, 8.3) * (1 - k(11.55, 11.75));
      $('say0').textContent = over ? '' : type(said, 0.15, 1.1); $('a0').style.opacity = over ? 0 : k(1.25, 1.35); $('cmd').textContent = type(cmd, 1.35, 2.2); $('out').style.opacity = k(2.35, 2.45);
      $('say1').textContent = type(asked, 8.35, 8.95); $('a1').style.opacity = k(9.1, 9.3);
      const on = over || t < 3.6 ? 0 : t < 8.15 ? 1 : 2; for (const i of [0, 1, 2]) $('s' + i).style.color = i === on ? '#ffaa00' : i < on ? '#f7ecda' : '';
      $('l0').style.width = over ? 0 : `${100 * k(2.8, 3.6)}%`; $('l1').style.width = over ? 0 : `${100 * k(7.3, 8.15)}%`;
      if (shot) { $('brain').src = `data:image/jpeg;base64,${shot}`; await $('brain').decode(); }
    }, { t, said: RULE, cmd, asked: QUESTION, shot: t > 3.5 && t < 8.2 ? f.at(t0 + (t - 3.6) * 1000) : null }));
    await c.context().close();
  },

  /** An agent reads five folders. The view is filmed while a script makes the calls an agent makes. */
  async onboarding() {
    const { brain: at, steps } = await onboard(path.join(tmp, 'new')), v = await view(at), p = await page(v.url, 1040, 650, 1.1538), f = await film(p), work = steps(700); await wait(1500); const t0 = Date.now(); await work; await wait(1800); const t1 = Date.now(); await f.stop(); await p.context().close(); v.close();
    const c = await page(null, 1200, 750), s = 11, hold = 1.2, rate = (t1 - t0) / (s - hold); await c.setContent(`<style>${CSS}img{width:1200px;height:750px;display:block}</style><img id="i">`);
    await animate('onboarding.webp', c, s, 12, (t) => c.evaluate(async (d) => { const i = document.getElementById('i'); i.src = `data:image/jpeg;base64,${d}`; await i.decode(); }, f.at(Math.min(t1, t0 + t * rate))));
    console.log(`  ${((t1 - t0) / 1000).toFixed(1)} s are shown in ${s - hold} s`); await c.context().close();
  },

  /** The view on a computer and on a phone. */
  async brain() {
    const dir = await brain('busy'), take = async (...o) => { const v = await view(dir), p = await page(v.url, ...o), b = (await p.screenshot()).toString('base64'); await p.context().close(); v.close(); return b; };
    const desk = await take(1280, 800, 1.5), phone = await take(412, 840, 2, true), c = await page(null, 1600, 840);
    await c.setContent(`<style>${CSS}body{background:radial-gradient(900px 600px at 55% 45%,#3a2108,#170d06 78%)}.win{background:#150d07}.d{left:44px;top:72px;width:1114px;height:696px}.p{left:1196px;top:60px;width:360px;height:720px;border-radius:40px;border:7px solid #33241a}</style><div class="win d"><img src="data:image/png;base64,${desk}"></div><div class="win p"><img src="data:image/png;base64,${phone}"></div>`);
    await wait(300); await shot(c, 'brain.jpg'); await c.context().close();
  },

  /** The same question in the view: what an agent would be handed, and why. */
  async recall() {
    const dir = await brain('full'); if (!memtry(dir, ['recall', QUESTION]).includes(RULE)) memtry(dir, ['remember', RULE, '--repo', 'mitti', '--src', 'said', '--agent', 'claude']);
    const v = await view(dir), p = await page(v.url, 1100, 720, 1.4545); await p.evaluate(() => { location.hash = '#/search'; }); await p.locator('main select').first().selectOption({ label: 'Mitti' }); await p.locator('main input, main textarea').first().fill(QUESTION); await wait(1800);
    await shot(p, 'recall.jpg'); await p.context().close(); v.close();
  },

  /** A project after onboarding, the history, what only the person can settle, and the page about the person. */
  async pages() {
    const { brain: at, steps } = await onboard(path.join(tmp, 'read')); await steps(0);
    for (const [name, hash, dir] of [['playbook.jpg', '#/repo/mitti', at], ['history.jpg', '#/time', at], ['settle.jpg', '#/settle', await brain('asked')], ['you.jpg', '#/you', await brain('busy')]]) {
      const v = await view(dir), p = await page(v.url, name === 'you.jpg' ? 1180 : 1000, 720, name === 'you.jpg' ? 1.3559 : 1.6); await p.evaluate((h) => { location.hash = h; }, hash); await wait(1500); await shot(p, name); await p.context().close(); v.close();
    }
  },

  /** For the preview of a link. */
  async social() {
    const v = await view(await brain('full')), d = await page(v.url, 1280, 800, 1.5), desk = (await d.screenshot({ clip: { x: 490, y: 130, width: 740, height: 520 } })).toString('base64'); await d.context().close(); v.close();
    const c = await page(null, 1280, 640);
    await c.setContent(`<style>${CSS}.b{position:absolute;right:-64px;top:60px;width:740px;-webkit-mask:radial-gradient(closest-side,#000 82%,#0000)}.t{position:absolute;left:72px;top:84px;width:620px}.n{font-size:44px;font-weight:600;letter-spacing:-.02em}h1{font-size:78px;line-height:1.03;letter-spacing:-.045em;font-weight:600;margin:76px 0 30px}p{font-size:31px;line-height:1.35;color:#d3c1a6;width:500px}</style><img class="b" src="data:image/png;base64,${desk}"><div class="t"><div class="n">${MARK} Memtry</div><h1>Tell one agent.<br>They all know.</h1><p>One memory on your own computer, shared by all your coding agents.</p></div>`);
    await wait(300); await shot(c, 'social.png'); await c.context().close();
  },
};

/** Puts the five folders into a new home and walks the real onboarding up to the reading. steps() does the reading, packet by packet. */
async function onboard(dir) {
  for (const [slug, x] of Object.entries(PROJECTS)) {
    const d = path.join(dir, 'Work', slug), git = (...a) => execFileSync('git', ['-c', 'user.name=Anaya Rao', '-c', 'user.email=anaya@mitti.example', ...a], { cwd: d, env: { ...env, HOME: dir }, stdio: 'ignore' });
    for (const [f, text] of Object.entries({ ...x.files, 'package.json': JSON.stringify(x.pkg ?? { name: slug }, null, 2) })) { const to = path.join(d, f); fs.mkdirSync(path.dirname(to), { recursive: true }); fs.writeFileSync(to, text); }
    if (x.pkg?.scripts?.ship) fs.writeFileSync(path.join(d, 'pnpm-lock.yaml'), "lockfileVersion: '9.0'\n");
    git('init', '-q', '-b', 'main'); git('add', '-A'); git('commit', '-qm', 'First version');
  }
  const brain = path.join(dir, '.memtry'), c = spawn(process.execPath, [BIN, 'mcp', '--claude'], { cwd: dir, env: { ...env, HOME: dir, USERPROFILE: dir, MEMTRY_HOME: brain, MEMTRY_SCAN_HERE: '1' }, stdio: ['pipe', 'pipe', 'inherit'] });
  let id = 0, buf = ''; const open = new Map();
  c.stdout.on('data', (d) => { buf += d; let i; while ((i = buf.indexOf('\n')) >= 0) { const m = JSON.parse(buf.slice(0, i)); buf = buf.slice(i + 1); open.get(m.id)?.(m); } });
  const rpc = (method, params) => new Promise((ok) => { open.set(++id, ok); c.stdin.write(`${JSON.stringify({ jsonrpc: '2.0', id, method, params })}\n`); });
  const call = async (name, a) => { const r = await rpc('tools/call', { name, arguments: a }), t = r.result.content[0].text; if (process.env.SHOW) console.log(name, JSON.stringify(a).slice(0, 160), '\n  ', t.slice(0, 300)); return t; };
  await rpc('initialize', { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name: 'claude-code', version: '1' } });
  await call('onboard', { action: 'start' }); await call('onboard', { action: 'allow', yes: 'yes, go ahead', answers: ANSWERS }); await call('onboard', { action: 'pick', repos: 'all' });
  return { brain, steps: async (pause) => {
    for (let k = 0; k < 20; k++) {
      const t = await call('onboard', { action: 'next' }), p = /packet (p-\w+)/.exec(t)?.[1], repo = /Repo "([\w-]+)"/.exec(t)?.[1]; if (!p) break; await wait(pause);
      if (/second look/.test(t)) { for (let j = 0; j < 2; j++) await call('onboard', { action: 'done', id: p, summary: 'Nothing more is written down.' }); continue; }
      for (let j = 0; j < 5; j++) if (!/"action":"read"/.test(await call('onboard', { action: 'read', id: p }))) break;
      for (const [kind, text, from] of PROJECTS[repo]?.notes ?? []) { await call('remember', { text, repo, kind, src: 'seen', from: path.join(dir, 'Work', repo, from) }); await wait(pause); }
      await call('onboard', { action: 'done', id: p, summary: `Read the papers of ${repo}.` });
    }
    c.kill();
  } };
}

fs.mkdirSync(OUT, { recursive: true });
const want = process.argv.slice(2), bad = want.find((w) => !SHOTS[w]); if (bad) { console.error(`There is no picture "${bad}". There are: ${Object.keys(SHOTS).join(', ')}`); process.exit(1); }
for (const name of want.length ? want : Object.keys(SHOTS)) await SHOTS[name]();
await browser.close(); process.exit();
