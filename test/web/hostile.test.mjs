// Hostile text written through the real engine, then every page opened in a real browser. Needs MEMTRY_PLAYWRIGHT, like browser.test.mjs.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fake } from './fake.mjs';
import { png } from './png.mjs';

const where = process.env.MEMTRY_PLAYWRIGHT, wk = process.env.MEMTRY_BROWSER === 'webkit';
test('hostile text through the real engine stays text', { skip: !where && 'set MEMTRY_PLAYWRIGHT to run it' }, async () => {
  const pw = createRequire(import.meta.url)(where), b = await (wk ? pw.webkit.launch() : pw.chromium.launch({ channel: 'chrome' })); // before HOME moves
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-hostile-')); process.env.MEMTRY_HOME = path.join(tmp, 'brain'); process.env.HOME = process.env.USERPROFILE = tmp;
  const { serve } = await import('../../src/server.mjs'), { seed } = await import('./seed.mjs'), store = await import('../../src/store.mjs'), { install } = await import('../../src/share.mjs'), { inboxAdd } = await import('../../src/remember.mjs');
  const X = '<img src=x onerror=window.pwn=1>', L = '[tap](javascript:window.pwn=1)', S = '"><script>window.pwn=1</script>';
  let s;
  try {
    await seed(fake());
    const pics = [`${X}.png`, `a'"&#x3c;svg onload=window.pwn=1>.png`].map((n) => { const f = path.join(tmp, n); fs.writeFileSync(f, png(8, 8, () => [200, 90, 30])); return f; });
    store.write([
      { op: 'repo', slug: 'evil', patch: { name: `Evil ${X}`, kind: 'project', about: `${S} ${L}`, aliases: [X, S], paths: [path.join(tmp, X)] } },
      ...[X, L, S].flatMap((t, i) => [`Rules`, `How ${X}`].map((heading) => ({ op: 'add', repo: 'evil', memory: { text: `Number ${i} in ${heading.length}: ${t}`, heading, kind: 'fact', src: 'said', by: i ? 'codex' : X } }))),
      ...pics.map((p) => ({ op: 'file', repo: 'evil', file: { path: p, what: `Look ${S}`, when: `asked ${X}`, type: 'image' } })),
      { op: 'doc', repo: 'evil', name: 'notes.md', text: `# ${X}\n\n${L}\n\n${S}\n\n\`\`\`html\n${X}\n\`\`\`\n` },
    ], { by: X, why: `because ${S}` });
    install({ name: `Pack ${X}`, about: S, memories: [{ text: `Packed ${X} ${L}`, heading: 'Rules', kind: 'rule' }] }, `https://example.com/${X}`);
    inboxAdd([{ text: `Maybe ${X} ${L}`, repo: 'evil', by: X, link: 'javascript:window.pwn=1' }]);
    s = await serve({ port: 0, lan: { dir: path.join(tmp, 'lan'), port: 0, ifaces: () => [{ address: '127.0.0.1', netmask: '255.0.0.0', test: true }] } }); const O = new URL(s.url).origin;
    await s.lan.start(); s.lan.add(`Laptop ${X} ${L}`, 'use', X); s.lan.pair({ name: `${S} ${L}` }, X); // a device may call itself anything
    const p = await b.newPage(), errors = [], out = []; p.on('pageerror', (e) => errors.push(e.message)); p.on('request', (r) => { if (!r.url().startsWith(O) && !/^(blob|data):/.test(r.url())) out.push(r.url()); });
    await p.goto(s.url); await p.waitForTimeout(900);
    const slugs = store.repos().filter((r) => r.slug === 'evil' || r.borrowed).map((r) => r.slug); assert.ok(slugs.length >= 2);
    let seen = '', thumbs = 0;
    for (const to of ['', ...slugs.flatMap((x) => [`repo/${x}`, `repo/${x}/highlights`, `repo/${x}/changes`, `repo/${x}/doc%3Anotes.md`, `in/${x}`]), 'search?q=number+evil', 'settle', 'time', 'time/sessions', 'agents', 'work', 'devices']) {
      await p.goto(`${O}/#/${to}`); await p.waitForTimeout(500); await p.locator('.change').first().click({ timeout: 300 }).catch(() => {}); await p.waitForTimeout(150);
      seen += await p.evaluate(() => document.body.innerText); thumbs += await p.locator('canvas:not(#sky), figure, img').count();
      const odd = await p.evaluate(() => [...document.querySelectorAll('*')].flatMap((e) => [...e.attributes].filter((a) => /^on/i.test(a.name) || /^\s*(javascript|data):/i.test(a.value)).map((a) => `${e.localName} ${a.name}`).concat(['iframe', 'object', 'embed', 'base'].includes(e.localName) || e.getAttribute('src') === 'x' ? e.localName : [])));
      assert.deepEqual(odd, [], to); assert.equal(await p.evaluate(() => window.pwn), undefined, to);
    }
    assert.ok(seen.includes('onerror=window.pwn=1'), 'the text really was on the pages'); assert.ok(thumbs > 0, 'and so were the pictures'); assert.deepEqual(errors, []); assert.deepEqual(out, []);
  } finally { await b.close(); await s?.close(); fs.rmSync(tmp, { recursive: true, force: true }); }
});
