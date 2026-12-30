import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import net from 'node:net';
import fs from 'node:fs';
import { fake } from './fake.mjs';
import os from 'node:os';
import path from 'node:path';
import { png } from './png.mjs';
import { serve, picture, lineDiff, threads } from '../../src/server.mjs';

const mods = fake(), s = await serve({ port: 0, mods }), at = new URL(s.url), O = at.origin;
test.after(() => s.close());
/** Raw request, so Host and Origin can be anything. */
const ask = (path, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
  const r = http.request({ host: '127.0.0.1', port: at.port, path, method, headers }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text: t, json: () => JSON.parse(t) })); });
  r.on('error', no); r.end(body);
});
let key = ''; const H = (h) => ({ 'x-memtry': key, ...h });
const post = (path, body, headers = {}) => ask(path, { method: 'POST', headers: H({ origin: O, 'content-type': 'application/json', ...headers }), body: typeof body === 'string' ? body : JSON.stringify(body) });
const ticketOf = (url) => new URL(url).hash.slice(3);
const enter = async (url) => (await (await fetch(new URL(url).origin + '/api/enter', { method: 'POST', headers: { origin: new URL(url).origin, 'content-type': 'application/json' }, body: JSON.stringify({ ticket: ticketOf(url) }) })).json()).key;

test('nothing private is served without the key', async () => {
  for (const p of ['/', '/app.js', '/index.html']) { const r = await ask(p); assert.equal(r.status, 200, p); assert.ok(!r.text.includes('Mitti') && !r.text.includes(ticketOf(s.url))); }
  for (const p of ['map', 'events', 'repo/mitti', 'thumb/mitti/x', 'desk', 'nothing', 'enter']) { const r = await ask('/api/' + p); assert.equal(r.status, 401, p); assert.ok(!r.text.includes('Mitti')); }
  assert.equal((await post('/api/remember', { text: 'x' })).status, 401);
});
test('the link works once, and only for our own page', async () => {
  const ticket = ticketOf(s.url), go = (b, h) => post('/api/enter', b, h); assert.ok(ticket.length > 40); assert.equal(at.search, '', 'nothing secret where a server log could see it');
  for (const b of [{}, { ticket: '' }, { ticket: null }, { ticket: 'wrong' }, { ticket: [ticket + 'x'] }]) assert.equal((await go(b)).status, 401);
  assert.equal((await go({ ticket }, { origin: 'http://127.0.0.1:4896' })).status, 403);
  const r = await go({ ticket }); assert.equal(r.status, 200); assert.equal(r.headers['set-cookie'], undefined); key = r.json().key; assert.ok(key.length > 40 && key !== ticket);
  assert.equal((await go({ ticket })).status, 401); assert.equal((await ask('/api/map', { headers: H() })).status, 200);
  assert.equal((await ask('/api/map', { headers: { 'x-memtry': key.slice(0, -2) + 'xx' } })).status, 401);
  for (const headers of [{ cookie: `memtry_${at.port}=${key}` }, { authorization: key }]) assert.equal((await ask('/api/map', { headers })).status, 401, 'the key counts only in its own header');
  assert.equal((await ask('/api/map?key=' + key)).status, 401);
});
test('no answer sets a cookie or lets another port read it', async () => {
  // Cookies ignore ports: whatever we set, the browser would hand to every other server on this computer.
  for (const [p, o] of [['/', {}], ['/app.js', {}], ['/api/map', {}], ['/api/map', { method: 'OPTIONS', headers: { origin: 'http://127.0.0.1:4896', 'access-control-request-headers': 'x-memtry' } }], ['/api/map', { headers: H({ origin: 'http://127.0.0.1:4896' }) }]]) {
    const r = await ask(p, { headers: H(), ...o }); assert.equal(r.headers['set-cookie'], undefined, p); assert.ok(!Object.keys(r.headers).some((h) => h.startsWith('access-control')), p);
    if (o.method || o.headers) assert.ok(r.status >= 400);
  }
});
test('it closes by itself, but never while somebody has it open', async () => {
  const w = await serve({ port: 0, mods: fake(), idle: 400 }), o = new URL(w.url).origin, k = await enter(w.url); let done = ''; w.closed.then((x) => { done = x; });
  const c = new AbortController(), r = await fetch(o + '/api/events', { headers: { 'x-memtry': k }, signal: c.signal }); assert.equal(r.status, 200); await new Promise((ok) => setTimeout(ok, 1100)); assert.equal(done, '', 'open pages keep it going');
  c.abort(); assert.equal(await Promise.race([w.closed, new Promise((ok) => setTimeout(() => ok('still open'), 2500))]), 'idle'); await assert.rejects(fetch(o + '/'));
  const v = await serve({ port: 0, mods: fake() }), e = await fetch(new URL(v.url).origin + '/api/events', { headers: { 'x-memtry': await enter(v.url) } }); v.close(); let t = ''; for await (const x of e.body) t += Buffer.from(x); assert.match(t, /"bye"/); assert.equal(await v.closed, 'closed');
});
test('another name for this computer is turned away', async () => {
  for (const host of ['evil.example', `evil.example:${at.port}`, `127.0.0.1.evil.example:${at.port}`, '127.0.0.1', `0.0.0.0:${at.port}`, `[::1]:${at.port}`]) assert.equal((await ask('/api/map', { headers: H({ host }) })).status, 421, host);
  assert.equal((await ask('/api/map', { headers: H({ host: `localhost:${at.port}` }) })).status, 200);
});
test('other pages cannot read or write', async () => {
  for (const origin of ['http://evil.example', 'null', `http://127.0.0.1:1`, `https://127.0.0.1:${at.port}`]) { assert.equal((await ask('/api/map', { headers: H({ origin }) })).status, 403); assert.equal((await post('/api/remember', { text: 'x' }, { origin })).status, 403); }
  assert.equal((await ask('/api/map', { headers: H({ 'sec-fetch-site': 'cross-site' }) })).status, 403);
  assert.equal((await ask('/api/remember', { method: 'POST', headers: H({ 'content-type': 'application/json' }), body: '{"text":"x"}' })).status, 403, 'a write must say where it is from');
  assert.equal((await post('/api/remember', '{"text":"x"}', { 'content-type': 'text/plain' })).status, 415);
  assert.equal((await ask('/api/map', { method: 'DELETE', headers: H() })).status, 405);
});
test('it listens on this computer only', async () => {
  const { networkInterfaces } = await import('node:os'), ip = Object.values(networkInterfaces()).flat().find((a) => a.family === 'IPv4' && !a.internal)?.address;
  if (!ip) return;
  await assert.rejects(new Promise((ok, no) => { const c = net.connect(at.port, ip, ok); c.setTimeout(1500, () => { c.destroy(); no(new Error('timeout')); }); c.on('error', no); }));
});
test('strict headers on every answer', async () => {
  for (const p of ['/', '/app.js', '/api/map', '/nope']) {
    const h = (await ask(p, { headers: H() })).headers, csp = h['content-security-policy'];
    assert.match(csp, /default-src 'none'/); assert.match(csp, /script-src 'self'(;|$)/); assert.match(csp, /require-trusted-types-for 'script'/); assert.match(csp, /frame-ancestors 'none'/); assert.ok(!/unsafe|https?:|\*/.test(csp));
    assert.equal(h['x-content-type-options'], 'nosniff'); assert.equal(h['cache-control'], 'no-store');
  }
});
test('only the web folder is served, and nothing opens a file', async () => {
  for (const p of ['/../src/server.mjs', '/%2e%2e/src/server.mjs', '/..%2fpackage.json', '//etc/passwd', '/api/doc/mitti/..%2f..%2fbrain.json', '/api/doc/mitti/repo.json', '/api/open/x', '/api/file/x', '/api/__proto__', '/api/constructor']) { const r = await ask(p, { headers: H() }); assert.ok([400, 404].includes(r.status), p + r.status); }
  assert.equal((await post('/api/open', { path: '/etc/passwd' })).status, 404);
});
test('bad input gets a plain answer', async () => {
  assert.equal((await post('/api/remember', '{oops')).status, 400); assert.equal((await post('/api/remember', '[]')).status, 400); assert.equal((await post('/api/remember', { text: '  ' })).status, 400);
  assert.equal((await post('/api/remember', { text: 'x'.repeat(9000) })).status, 413); assert.equal((await post('/api/remember', { text: 'x'.repeat(70000) })).status, 413);
  assert.equal((await post('/api/memory/m0001', { action: 'explode' })).status, 400); assert.equal((await post('/api/agent/nobody', { action: 'connect' })).status, 404);
  assert.equal((await ask('/api/repo/nope', { headers: H() })).status, 404); assert.equal((await ask('/api/repo/%E0%A4%A', { headers: H() })).status, 400);
});
test('save, edit, forget and undo', async () => {
  const a = (await post('/api/remember', { text: 'The kiln door squeaks.', repo: 'mitti' })).json(); assert.equal(a.status, 'saved'); assert.ok(a.commit);
  assert.equal((await post('/api/remember', { text: 'The kiln door squeaks.', repo: 'mitti' })).json().status, 'known');
  assert.ok((await post('/api/memory/' + a.memory.id, { action: 'edit', text: 'The kiln door is oiled.' })).json().commit);
  const f = (await post('/api/memory/' + a.memory.id, { action: 'forget' })).json(), has = async (t) => (await ask('/api/repo/mitti', { headers: H() })).text.includes(t);
  assert.equal(await has('oiled'), false); await post('/api/undo/' + f.commit, {}); assert.equal(await has('oiled'), true);
});
test('settle and the inbox', async () => {
  const q = async () => (await ask('/api/settle', { headers: H() })).json(); let x = await q(); assert.equal(x.disputes.length, 5); assert.equal(x.inbox.length, 6);
  await post('/api/memory/' + x.disputes[0].a.id, { action: 'settle' }); await post('/api/memory/' + x.disputes[1].b.id, { action: 'settle', text: 'npm at work, pnpm at home.' }); await post('/api/memory/' + x.inbox[0].id, { action: 'confirm' }); await post('/api/memory/' + x.inbox[1].id, { action: 'forget' });
  x = await q(); assert.equal(x.disputes.length, 3); assert.equal(x.inbox.length, 4);
});
test('events arrive live', async () => {
  const got = new Promise((ok, no) => { const r = http.get({ host: '127.0.0.1', port: at.port, path: '/api/events', headers: H() }, (res) => { let t = ''; res.on('data', (d) => { t += d; if (/"type":"recall"/.test(t) && /"type":"write"/.test(t)) { r.destroy(); ok(t); } }); }); r.on('error', (e) => e.code !== 'ECONNRESET' && no(e)); });
  setTimeout(() => { mods.act('recall', 'codex', 'mitti', 3); mods.act('write', 'cursor', 'health'); }, 300);
  const t = await got; assert.match(t, /"agent":"codex","repo":"mitti","n":3/); assert.match(t, /"agent":"cursor","repo":"health"/);
});
test('pictures: only what a note names, only real pictures, never by path', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-pic-')), good = png(8, 6), f = (n, b) => { const p = path.join(dir, n); fs.writeFileSync(p, b); return p; };
  try {
    fs.mkdirSync(path.join(dir, 'folder.png')); const text = f('secret.txt', 'private words'), big = path.join(dir, 'big.png'); fs.writeFileSync(big, good); fs.truncateSync(big, 16 * 1024 * 1024);
    const bomb = Buffer.from(good); bomb.writeUInt32BE(60000, 16); bomb.writeUInt32BE(60000, 20); fs.symlinkSync(text, path.join(dir, 'link.png')); fs.symlinkSync(f('ok.png', good), path.join(dir, 'fine.png'));
    const notes = { ok: path.join(dir, 'ok.png'), fine: path.join(dir, 'fine.png'), svg: f('a.svg', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), fake: f('b.png', '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script></svg>'), html: f('c.jpg', '<html><script>alert(1)</script>'), text, link: path.join(dir, 'link.png'), folder: path.join(dir, 'folder.png'), big, bomb: f('bomb.png', bomb), relative: '../../ok.png', gone: path.join(dir, 'gone.png'), empty: f('e.png', ''), net: '//host/share/x.png', web: 'https://example.com/x.png', none: null };
    const m = fake(), was = m.store.repo; m.store.repo = (slug) => { const r = was(slug); return r && { ...r, borrowed: slug === 'kirana-ledger', files: Object.entries(notes).map(([id, p]) => ({ id, path: p })) }; };
    const t = await serve({ port: 0, mods: m }), a = new URL(t.url).origin, c = await enter(t.url), get = (p, h = { 'x-memtry': c }) => fetch(a + p, { headers: h });
    try {
      for (const id of ['ok', 'fine']) { const r = await get('/api/thumb/mitti/' + id); assert.equal(r.status, 200, id); assert.equal(r.headers.get('content-type'), 'image/png'); assert.equal(r.headers.get('x-content-type-options'), 'nosniff'); assert.match(r.headers.get('content-security-policy'), /default-src 'none'; sandbox/); assert.deepEqual(Buffer.from(await r.arrayBuffer()), good); }
      const said = new Set(); for (const id of [...Object.keys(notes).filter((k) => !['ok', 'fine'].includes(k)), 'unknown', '__proto__']) { const r = await get('/api/thumb/mitti/' + id); assert.equal(r.status, 404, id); said.add(await r.text()); }
      assert.equal(said.size, 1, 'every refusal reads the same');
      for (const p of [encodeURIComponent(notes.ok), '..%2f..%2fok.png', '%2e%2e']) assert.ok((await get('/api/thumb/mitti/' + p)).status >= 400, p);
      assert.equal((await get('/api/thumb/kirana-ledger/ok')).status, 404, 'borrowed notes point at nothing here'); assert.equal((await get('/api/thumb/mitti/ok', {})).status, 401);
    } finally { await t.close(); }
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
  assert.deepEqual(picture(Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 4, 1, 2, 0xff, 0xc0, 0, 11, 8, 0, 20, 0, 30]), Buffer.alloc(9)])), { type: 'image/jpeg', w: 30, h: 20 });
  assert.equal(picture(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0xff])), null); assert.equal(picture(Buffer.alloc(0)), null);
});
test('the desk, what was said again and again, and receipts', async () => {
  const g = async (p) => (await ask('/api/' + p, { headers: H() })).json(), d = (await g('desk')).desk; assert.equal(d.length, 5); assert.equal(d[0].repo, 'mitti'); assert.ok(d[0].copyText);
  assert.equal((await g('now/mitti')).now.agent, 'codex'); assert.equal((await g('now/money')).now, null);
  const o = d[0].open[0]; assert.equal((await post('/api/memory/' + o.id, { action: 'done' })).status, 200); assert.ok(!(await g('desk')).desk[0].open.some((x) => x.id === o.id));
  const rep = (await g('settle')).repeated; assert.equal((await post('/api/repeated/' + rep[0].id, { yes: true })).status, 200); assert.equal((await post('/api/repeated/' + rep[1].id, { yes: 'yes' })).status, 200);
  assert.equal((await g('settle')).repeated.length, rep.length - 2); assert.ok(JSON.stringify(await g('repo/you')).includes(rep[0].text)); assert.ok(!(await g('repo/mitti')).context.some((x) => x.heading === 'Rules' && x.items.some((i) => i.text === rep[1].text)), 'only a true yes makes a rule');
  const s1 = (await g('receipts?repo=mitti')).sessions[0], [a, b] = s1.given.filter((x) => !x.gone && x.repo === 'mitti');
  assert.ok((await post('/api/wrong/' + a.id, {})).json().commit); await post('/api/wrong/' + b.id, { text: 'This is right.' });
  const now = (await g('repo/mitti')).context.flatMap((x) => x.items); assert.ok(!now.some((m) => m.id === a.id)); assert.deepEqual([now.find((m) => m.id === b.id).text, now.find((m) => m.id === b.id).was.text], ['This is right.', b.text]);
  assert.equal((await post('/api/wrong/' + b.id, { text: 'x' }, { origin: 'http://evil.example' })).status, 403);
});
test('diff and threads', () => {
  assert.deepEqual(lineDiff('a\nb\nc\n', 'a\nx\nc\n'), [[' ', 'a'], ['-', 'b'], ['+', 'x'], [' ', 'c']]); assert.deepEqual(lineDiff('', 'a\n'), [['+', 'a']]);
  const r = (slug, items, files = []) => ({ slug, name: slug, kind: 'project', context: [{ heading: 'People', items: items.map((text) => ({ text })) }], files });
  assert.deepEqual(threads([r('aaaa', ['Asha Rao: paints']), r('bbbb', ['Ask Asha Rao first'])]), [{ a: 'aaaa', b: 'bbbb', why: ['Asha Rao'] }]);
});
test('the page keeps its promises', () => {
  const dir = new URL('../../web/', import.meta.url); let bytes = 0;
  for (const f of fs.readdirSync(dir)) {
    if (!/woff2$|OFL/.test(f)) bytes += fs.statSync(new URL(f, dir)).size;
    if (/\.(js|html)$/.test(f)) { const t = fs.readFileSync(new URL(f, dir), 'utf8'); assert.ok(!/innerHTML|outerHTML|insertAdjacentHTML|document\.write|\beval\(|new Function/.test(t), f); assert.ok(!/<script(?![^>]*src=)|\son\w+="/.test(t), f); }
    if (/\.css$/.test(f)) assert.ok(!/url\((?!onest)/.test(fs.readFileSync(new URL(f, dir), 'utf8')));
  }
  assert.ok(bytes < 172 * 1024, `${bytes} bytes`); // was 128 before the trail, the way back in History, other devices and the QR code; a phone on the same network loads it once
});
