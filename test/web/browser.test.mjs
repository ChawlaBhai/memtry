// The same promises in a real browser. Memtry has no dependencies, so this only runs when it is told where playwright-core is:
// MEMTRY_PLAYWRIGHT=/some/project/node_modules/playwright-core node --test cli/test/web/browser.test.mjs   (MEMTRY_BROWSER=webkit for Safari's engine)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { createRequire } from 'node:module';
import { fake } from './fake.mjs';
import { serve } from '../../src/server.mjs';

const where = process.env.MEMTRY_PLAYWRIGHT, wk = process.env.MEMTRY_BROWSER === 'webkit';
if (!where) test('in a real browser', { skip: 'set MEMTRY_PLAYWRIGHT to run it' }, () => {});
else {
  const pw = createRequire(import.meta.url)(where), b = await (wk ? pw.webkit.launch() : pw.chromium.launch({ channel: 'chrome' }));
  test.after(() => b.close());
  const wait = (n) => new Promise((ok) => setTimeout(ok, n));
  const start = async (o = {}, mods = fake()) => { const s = await serve({ port: 0, mods, ...o }), c = await b.newContext({ viewport: { width: 1280, height: 800 } }), p = await c.newPage(); p.setDefaultTimeout(8000); const errors = []; p.on('pageerror', (e) => errors.push(e.message)); return { s, c, p, errors, O: new URL(s.url).origin, end: async () => { await c.close(); await s.close(); } }; };

  test('another server on this computer gets nothing', async () => {
    const { s, c, p, O, end } = await start(), got = [], evil = http.createServer((q, r) => { got.push(JSON.stringify(q.headers)); r.setHeader('content-type', 'text/html'); r.end('<h1>hello</h1>'); });
    await new Promise((ok) => evil.listen(0, '127.0.0.1', ok));
    try {
      await p.goto(s.url); await p.locator('.trail .today').waitFor(); const key = await p.evaluate(() => localStorage.getItem('memtry-key')), ticket = s.url.split('#t=')[1]; assert.ok(key.length > 40);
      assert.ok(!p.url().includes('t='), p.url()); assert.deepEqual(await c.cookies(), []);
      await p.reload(); await p.locator('.trail .today').waitFor(); // reload still works
      const q = await c.newPage(); await q.goto(O + '/#/repo/mitti'); await q.locator('.mem').first().waitFor(); // and so does a second tab
      const e = await c.newPage(); await e.goto(`http://127.0.0.1:${evil.address().port}/`);
      assert.equal(await e.evaluate(() => localStorage.length + document.cookie.length), 0);
      const tries = await e.evaluate(async (O) => { const o = []; for (const i of [{}, { credentials: 'include' }, { headers: { 'x-memtry': 'x' } }, { method: 'POST', mode: 'no-cors', credentials: 'include', body: '{"text":"mine"}' }]) try { const r = await fetch(O + (i.method ? '/api/remember' : '/api/map'), i); o.push(r.type === 'opaque' ? 'opaque' : r.status); } catch { o.push('blocked'); } return o; }, O);
      assert.ok(tries.every((x) => x === 'blocked' || x === 'opaque'), String(tries)); assert.ok(got.length); assert.ok(!got.join().includes(key) && !got.join().includes(ticket) && !/"cookie"/.test(got.join()));
      assert.equal(await e.evaluate((O) => new Promise((ok) => { const f = document.createElement('iframe'); f.src = O; f.onload = () => { try { ok(f.contentWindow.localStorage.length); } catch { ok('closed'); } }; document.body.append(f); }), O), 'closed');
      const other = await b.newContext(), n = await other.newPage(); await n.goto(s.url); assert.match(await n.locator('h1').textContent(), /Open your brain from the terminal/); await other.close();
      // Back never lands on an address with the ticket in it.
      await p.goto(O + '/#/time'); for (let i = 0; i < 3; i++) { await p.goBack().catch(() => {}); assert.ok(!p.url().includes('t='), p.url()); }
    } finally { evil.close(); await end(); }
  });

  test('typed words survive one Esc', async () => {
    const { s, p, end } = await start();
    try {
      await p.goto(s.url); await p.locator('.trail .today').waitFor(); await p.keyboard.press('Control+k'); await p.keyboard.type('add a mem'); await p.keyboard.press('Enter');
      const t = p.locator('dialog textarea'); await t.fill('The kiln is loud'); await p.keyboard.press('Escape'); assert.equal(await t.inputValue(), 'The kiln is loud'); assert.match(await p.locator('dialog[open]').textContent(), /Not saved yet/);
      await p.mouse.click(5, 400); await wait(150); assert.equal(await p.locator('dialog[open]').count(), 0, 'the second one means it');
      await p.keyboard.press('Control+k'); await p.keyboard.type('x'); await p.keyboard.press('Escape'); await wait(150); assert.equal(await p.locator('dialog[open]').count(), 0, 'the finder just closes');
    } finally { await end(); }
  });

  test('a closed dashboard says so and keeps the page; a new link brings it back', async () => {
    const { s, c, p, O, end } = await start({ idle: 1200 }); let again;
    try {
      await p.goto(s.url); await p.locator('.trail .today').waitFor(); await wait(2500); assert.equal(await p.locator('dialog[open]').count(), 0, 'open means open');
      await p.goto(O + '/#/repo/mitti'); await p.locator('.mem').first().hover(); await p.locator('.mem').first().getByText('Edit').click(); await p.locator('.mem textarea').fill('Half a thought');
      await s.close(); await p.locator('dialog').waitFor(); assert.match(await p.locator('dialog').textContent(), /memtry\S* open/); assert.equal(await p.locator('.mem textarea').inputValue(), 'Half a thought');
      again = await serve({ port: +new URL(O).port, mods: fake() }); assert.equal(new URL(again.url).origin, O); const q = await c.newPage(); await q.goto(again.url); await q.locator('.trail .today').waitFor();
      await p.locator('dialog').waitFor({ state: 'detached', timeout: 25000 });
    } finally { await again?.close(); await end(); }
  });

  test('no, yes, both are true: each can be taken back, and search still works', async () => {
    const { s, p, O, errors, end } = await start(); const undo = async () => { await p.locator('#toast button').click(); await wait(500); };
    try {
      await p.goto(s.url); await p.locator('.trail .today').waitFor(); await p.goto(O + '/#/settle'); const again = p.locator('.again'); await again.first().waitFor(); const n = await again.count();
      await again.first().getByRole('button', { name: 'No' }).click(); await wait(400); assert.equal(await again.count(), n - 1); await undo(); assert.equal(await again.count(), n);
      await again.first().getByRole('button', { name: /^Yes/ }).click(); await wait(400); assert.equal(await again.count(), n - 1); await undo(); assert.equal(await again.count(), n);
      await p.getByRole('button', { name: 'Both are true' }).first().click(); await wait(400); await p.goto(O + '/#/search?q=drops'); await p.locator('.why li').first().waitFor(); assert.deepEqual(errors, []);
    } finally { await end(); }
  });

  test('hostile text in every field stays text', async () => {
    const bad = ['<img src=x onerror="window.pwn=1">', '"><script>window.pwn=1</script>', "'><svg onload=window.pwn=1>", '[a](javascript:window.pwn=1) [b](data:text/html,<script>window.pwn=1</script>) [c](JaVaScRiPt:window.pwn=1) ![d](x) <javascript:window.pwn=1>', '\u202Egnp.exe\u0000{{pwn}}${window.pwn=1}'];
    const KEEP = new Set(['slug', 'id', 'repo', 'kind', 'a', 'b', 'you', 'at', 'updated', 'used', 'seen', 'last', 'since', 'commit', 'status', 'src', 'op', 'recall', 'path', 'repos']);
    await Promise.all([false, true].flatMap((all) => bad.map(async (x, i) => {
      const { s, p, O, errors, end } = await start(), out = [], spoil = (v, k) => typeof v === 'string' ? (!all && KEEP.has(k) ? v : k === 'path' ? `${v}${x}.png` : v + x) : Array.isArray(v) ? v.map((y) => spoil(y, k)) : v && typeof v === 'object' ? Object.fromEntries(Object.entries(v).map(([n, y]) => [n, spoil(y, n)])) : v;
      try {
        p.on('request', (r) => { if (!r.url().startsWith(O) && !/^(blob|data):/.test(r.url())) out.push(r.url()); });
        await p.route('**/api/**', async (r) => { const u = r.request().url(); if (/api\/(enter|events)/.test(u)) return r.continue(); const a = await r.fetch(); let j; try { j = await a.json(); } catch { return r.fulfill({ response: a }); } return r.fulfill({ response: a, json: spoil(j) }); });
        await p.goto(s.url); await wait(700); const odd = [];
        for (const to of ['', 'repo/mitti', 'repo/mitti/highlights', 'repo/mitti/chats', 'repo/mitti/changes', 'repo/mitti/doc%3Adrop-checklist.md', 'in/mitti', 'search?q=' + encodeURIComponent('glaze ' + x), 'settle', 'time', 'time/sessions', 'agents', 'work', 'devices', 'history', 'repo/' + encodeURIComponent(x), 'in/' + encodeURIComponent(x), encodeURIComponent(x)]) {
          await p.goto(`${O}/#/${to}`); await wait(to.startsWith('in/') ? 500 : 200);
          for (const sel of ['.change', '.sess summary', '.wrong', '.pill', '.back2 .btn:last-child']) await p.locator(sel).first().click({ timeout: 300 }).catch(() => {});
          if (to === 'agents') await p.getByText('Connect', { exact: true }).first().click({ timeout: 300 }).catch(() => {});
          if (to === 'time') await p.keyboard.press('Control+k');
          await wait(120); odd.push(...await p.evaluate((to) => [...document.querySelectorAll('*')].flatMap((e) => { const w = [], tag = e.localName; if (['img', 'iframe', 'object', 'embed', 'base', 'style', 'foreignobject'].includes(tag) || (tag === 'script' && !e.src.startsWith(location.origin))) w.push(tag); for (const a of e.attributes) if (/^on/i.test(a.name) || (/^(href|src|action|formaction|xlink:href)$/i.test(a.name) && !/^(https?:\/\/|#|\/|[\w-]+\.(js|css|svg|woff2)$)/.test(a.value))) w.push(`${tag} ${a.name}=${a.value}`); return w.map((y) => `${to}: ${y}`); }), to));
          await p.keyboard.press('Escape');
        }
        assert.equal(await p.evaluate(() => window.pwn), undefined, `payload ${i}`); assert.deepEqual([...new Set(odd)], [], `payload ${i}`); assert.deepEqual(out, []); assert.deepEqual(errors, [], `payload ${i}, ${all ? 'every field' : 'shown fields'}`);
      } finally { await end(); }
    })));
  });

  test('the playbook stands at the top of a project, on a phone and on a wide screen', async () => {
    const { s, p, O, end } = await start();
    try {
      await p.goto(s.url); await p.locator('.trail .today').waitFor(); assert.equal(await p.locator('.book').count(), 0, 'the home screen is as it was');
      for (const width of [360, 1280]) {
        await p.setViewportSize({ width, height: 800 }); await p.goto(O + '/#/'); await p.goto(O + '/#/repo/mitti'); await p.locator('.book').waitFor();
        assert.equal(await p.locator('.book details').count(), 7); assert.equal(await p.locator('.book .gap').count(), 3); assert.equal(await p.locator('.cover .on').count(), 7); assert.match(await p.locator('.book .bhead').innerText(), /7 of 10 sections filled/);
        await p.locator('.book summary', { hasText: 'Live' }).click(); assert.ok(await p.getByText('Not true any more').isVisible());
        assert.ok(await p.evaluate(() => document.querySelector('.book').getBoundingClientRect().top < document.querySelector('.mem').getBoundingClientRect().top)); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `wider than ${width}`);
      }
    } finally { await end(); }
  });

  test('onboarding shows as it happens, and a project lists its documents', async () => {
    const f = fake(), name = 'Mitti <b>x</b>', it = { slug: 'mitti', name }; let told = null;
    f.onboard = { progress: () => ({ stage: 'read', scan: null, projects: [{ ...it, files: 12, read: 5, skipped: 1, words: 900, changed: 0, saved: 7, open: true }], now: [{ ...it, by: 'claude', what: 'papers' }], packets: { waiting: 2, taken: 1 }, files: 12, read: 6, saved: 7 }) };
    f.reading = { coverage: () => ({ files: 2, read: 1, skipped: 0, waiting: 1, changed: 1, wordsRead: 10, at: '', list: [{ rel: 'docs/<i>plan</i>.md', state: 'waiting', changed: true, words: 4 }, { rel: 'README.md', state: 'read', at: new Date().toISOString(), by: 'claude', words: 6 }], left: [{ path: 'third_party', n: 3, why: 'code of others' }] }) };
    f.newcomers = { newcomers: () => (told ? [] : [{ id: 'zed', name: 'Zed' }]), told: (ids) => { told = ids; } };
    const { s, p, O, end, errors } = await start({}, f), bad = []; p.on('console', (m) => { if (m.type() === 'error') bad.push(m.text()); });
    try {
      await p.goto(s.url); await p.getByText('Zed is new on this computer').waitFor(); assert.deepEqual(told, ['zed']);
      for (const width of [1280, 360]) {
        await p.setViewportSize({ width, height: 800 }); await p.goto(O + '/#/'); await p.locator('.reading .rnote').waitFor(); await wait(900);
        assert.match(await p.locator('.reading').innerText(), /Reading Mitti <b>x<\/b>: 6 of 12 documents[\s\S]*7 notes written/);
        const half = await p.evaluate(() => document.querySelector('.rbar i').getBoundingClientRect().width / document.querySelector('.rbar').getBoundingClientRect().width); assert.ok(Math.abs(half - 0.5) < 0.05, String(half));
        assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        await p.goto(O + '/#/repo/mitti'); await p.locator('.papers summary').click(); const t = await p.locator('.papers').innerText();
        assert.match(t, /1 of 2 documents read, 1 changed since/); assert.match(t, /docs\/<i>plan<\/i>\.md/); assert.match(t, /third_party \(3\)[\s\S]*left out: code of others/); assert.ok(await p.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
      }
      assert.deepEqual(errors, []); assert.deepEqual(bad, []);
    } finally { await end(); }
  });
}
