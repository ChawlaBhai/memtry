// Versions made visible, and other devices on the same network: all on the real engine, in a folder of its own.
// The network is this computer alone: the test hands the server one address of its own and says where each request "came from".
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
const tmp = fs.mkdtempSync(path.join(process.env.MEMTRY_TEST_TMP || os.tmpdir(), 'memtry-lan-')); process.env.MEMTRY_HOME = path.join(tmp, 'brain'); process.env.HOME = process.env.USERPROFILE = tmp;
process.env.MEMTRY_NO_AUTOSYNC = process.env.MEMTRY_NO_VIEW = '1';
const { serve } = await import('../../src/server.mjs'), store = await import('../../src/store.mjs'), { recall } = await import('../../src/recall.mjs'), { remember, change } = await import('../../src/remember.mjs');
const { isPrivate, sameSubnet, selfSigned, fingerprintOf, pinOf, shareBlock } = await import('../../src/lan.mjs'), history = await import('../../src/history.mjs'), { qr } = await import('../../web/qr.js');
const { findIn } = await import('../engine/util.mjs');

store.open();
store.createRepo({ slug: 'kite', name: 'Kite', about: 'Paper kites, made to order.' });
const first = remember({ text: 'Tails are made of paper.', repo: 'kite', src: 'said', by: 'codex' }).memory;
change({ id: first.id, action: 'edit', text: 'Tails are made of silk.', by: 'claude' });

let came = '127.0.0.1'; // where the next request to the network door seems to come from
const dir = path.join(process.env.MEMTRY_HOME, 'state');
const s = await serve({ port: 0, lan: { dir, port: 0, ifaces: () => [{ address: '127.0.0.1', netmask: '255.255.255.0', test: true }], source: () => came } }), O = new URL(s.url).origin;
test.after(async () => { await s.close(); fs.rmSync(tmp, { recursive: true, force: true }); });
const key = (await (await fetch(O + '/api/enter', { method: 'POST', headers: { origin: O, 'content-type': 'application/json' }, body: JSON.stringify({ ticket: new URL(s.url).hash.slice(3) }) })).json()).key;
const own = async (p, b, want = 200) => { const r = await fetch(`${O}/api/${p}`, { ...(b && { method: 'POST', body: JSON.stringify(b) }), headers: { 'x-memtry': key, ...(b && { origin: O, 'content-type': 'application/json' }) } }), j = await r.json(); assert.equal(r.status, want, `${p}: ${j.error}`); return j; };
/** One request to the door for other devices. A page says where it is from; an agent does not. → {status, json, headers} */
const far = (p, { token, body, headers = {}, method } = {}) => new Promise((ok, no) => {
  const i = s.lan.info(), host = `127.0.0.1:${i.port}`, data = body === undefined ? null : JSON.stringify(body);
  const q = https.request({ host: '127.0.0.1', port: i.port, path: p, method: method || (data ? 'POST' : 'GET'), rejectUnauthorized: false, agent: false,
    headers: { host, ...(token && { 'x-memtry': token }), ...(data && { 'content-type': 'application/json', ...(p.startsWith('/api/') && { origin: `https://${host}` }) }), ...headers } }, (res) => { let t = ''; res.on('data', (d) => { t += d; }); res.on('end', () => { let json = {}; try { json = JSON.parse(t); } catch { /* a page, not JSON */ } ok({ status: res.statusCode, json, text: t, headers: res.headers, print: res.socket.getPeerCertificate?.().fingerprint256 }); }); });
  q.on('error', no); q.end(data ?? undefined);
});
/** A device asks, the owner says yes on the workstation, the device collects its token. */
let asked = 100;
const letIn = async (name, role) => {
  came = `127.0.0.${asked++}`; const a = await far('/api/pair', { body: { name } }); came = '127.0.0.1'; assert.equal(a.status, 200); assert.match(a.json.code, /^\d{6}$/);
  const st = await own('devices'), p = st.pending.find((x) => x.name === name); assert.equal(p.code, a.json.code);
  await own('device/' + p.id, { action: 'approve', role });
  const w = await far('/api/pair/wait', { body: { id: a.json.id } }); assert.equal(w.json.status, 'approved'); assert.equal(w.json.role, role);
  assert.equal((await far('/api/pair/wait', { body: { id: a.json.id } })).json.status, 'gone', 'the token is handed over once');
  return w.json.token;
};

test('every change is a version: who, when, before and after', async () => {
  const log = await own('log?repo=kite'); assert.equal(log.versions.n, 3); assert.equal(log.versions.by, 'claude'); assert.ok(Date.parse(log.versions.at) <= Date.now()); assert.ok(log.versions.since <= log.versions.at);
  assert.deepEqual(log.commits.map((c) => c.by), ['claude', 'codex', 'you']);
  const d = await own('diff/' + log.commits[0].id); assert.ok(d.files[0].lines.some((l) => l[0] === '-' && /paper/.test(l[1]))); assert.ok(d.files[0].lines.some((l) => l[0] === '+' && /silk/.test(l[1])));
  const r = await own('repo/kite'); assert.equal(r.versions.n, 3); assert.equal(r.versions.by, 'claude');
  const all = await own('log'); assert.ok(all.versions.n >= log.versions.n, 'the whole brain counts every repo');
  const v = (await own('note/' + first.id)).versions; assert.deepEqual(v.map((x) => [x.by, x.op, x.text]), [['claude', 'edit', 'Tails are made of silk.'], ['codex', 'add', 'Tails are made of paper.']]); assert.equal(v[0].was, 'Tails are made of paper.');
});
test('a note goes back to an earlier version only after a yes, by the same code the terminal uses', async () => {
  const [now, was] = (await own('note/' + first.id)).versions;
  await own('restore/' + was.commit, { note: first.id }, 400); assert.match(store.memory(first.id).text, /silk/, 'no yes, no change');
  const r = await own('restore/' + was.commit, { note: first.id, sure: true }); assert.match(store.memory(first.id).text, /paper/);
  const c = history.log({ limit: 1 })[0]; assert.equal(c.id, r.commit); assert.equal(c.restores, was.commit); assert.match(c.why, /brought back a note/);
  assert.equal((await own('note/' + first.id)).versions.length, 3);
  await own('restore/' + was.commit, { note: first.id, sure: true }, 400); // it reads that way already
  assert.match(history.restoreNote(first.id, now.commit).commit, /^\w+$/); assert.match(store.memory(first.id).text, /silk/, 'the terminal and the view share one way back');
  await own('restore/' + now.commit, { note: 'nope', sure: true }, 404);
  const extra = remember({ text: 'Frames are bamboo.', repo: 'kite', src: 'said', by: 'codex' }).memory;
  await own('restore/' + now.commit, { repo: 'kite', sure: true }); assert.ok(!store.memory(extra.id), 'the whole repo as it was then'); assert.match(store.memory(first.id).text, /silk/);
  await own('undo/' + history.log({ limit: 1 })[0].id, {}); assert.ok(store.memory(extra.id), 'and bringing back can be undone too');
});
test('the trail says what went in and what came out, with the words', async () => {
  recall({ prompt: 'what are the tails of the kite made of', agent: 'cursor', event: 'recall' });
  const t = await own('trail'), out = t.events.find((e) => e.type === 'out'), inn = t.events.find((e) => e.type === 'in');
  assert.equal(out.agent, 'cursor'); assert.equal(out.q, 'what are the tails of the kite made of'); assert.ok(out.n >= 1); assert.match(out.text, /Tails|Frames|Paper kites/);
  assert.ok(inn.text && inn.agent && inn.commit); assert.ok(t.today.given >= 1 && t.today.learnt + t.today.changed >= 2); assert.ok(t.today.agents.includes('cursor'));
  assert.ok(t.events.every((e, i) => !i || t.events[i - 1].at >= e.at), 'newest first');
  assert.ok((await own('trail?repo=you')).events.every((e) => e.repo === 'you'));
});

test('closed until the person opens it, and then only on its own address', async () => {
  let st = await own('devices'); assert.equal(st.available, true); assert.equal(st.lan.on, false); assert.equal(st.lan.listening, false); assert.equal(st.share, null);
  st = await own('lan', { on: true }); assert.equal(st.lan.on, true); assert.deepEqual(st.lan.addresses, ['127.0.0.1']); assert.match(st.share.link, /^https:\/\/127\.0\.0\.1:\d+\/$/); assert.match(st.share.use, /use 127\.0\.0\.1:\d+ [0-9a-f]{5}(-[0-9a-f]{5}){3}$/);
  assert.equal(JSON.parse(fs.readFileSync(path.join(dir, 'lan.json'), 'utf8')).on, true); assert.equal(fs.statSync(path.join(dir, 'lan.json')).mode & 0o077, 0, 'the key is the person\'s alone');
  const page = await far('/'); assert.equal(page.status, 200); assert.match(page.text, /data-lan="yes"/); assert.ok(!page.text.includes('Kite'));
  assert.equal(page.print.replaceAll(':', '').toLowerCase(), st.lan.fingerprint, 'the certificate is the one whose fingerprint is shown'); assert.ok(st.lan.fingerprint.startsWith(st.lan.pin.replaceAll('-', '')));
  assert.match(page.headers['content-security-policy'], /default-src 'none'/); assert.equal(page.headers['set-cookie'], undefined);
  assert.equal((await far('/api/map', { headers: { host: 'evil.example' } })).status, 421, 'another name for this computer is turned away');
  assert.equal((await far('/api/pair', { body: { name: 'x' }, headers: { origin: 'https://evil.example' } })).status, 403);
});
test('a request from another network is refused, whatever it asks', async () => {
  for (const ip of ['10.9.9.9', '127.0.1.5', '8.8.8.8', '::1', '']) {
    came = ip;
    for (const [p, o] of [['/', {}], ['/api/map', {}], ['/api/pair', { body: { name: 'far away' } }], ['/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'ping' } }], ['/cert.pem', {}]]) assert.equal((await far(p, o)).status, 403, `${ip} ${p}`);
  }
  came = '127.0.0.9'; assert.equal((await far('/')).status, 200, 'the same network is let through to the door');
  came = '127.0.0.1'; assert.equal((await own('devices')).pending.length, 0, 'and nothing from outside reached the list');
  assert.ok(isPrivate('192.168.1.4') && isPrivate('10.0.0.1') && isPrivate('172.31.255.1') && isPrivate('169.254.3.3') && isPrivate('::ffff:192.168.0.2'));
  assert.ok(!isPrivate('172.32.0.1') && !isPrivate('8.8.8.8') && !isPrivate('127.0.0.1') && !isPrivate('fe80::1') && !isPrivate('192.168.1') && !isPrivate('999.1.1.1'));
  assert.ok(sameSubnet('192.168.1.77', '192.168.1.2', '255.255.255.0') && !sameSubnet('192.168.2.77', '192.168.1.2', '255.255.255.0') && !sameSubnet('192.168.1.77', '192.168.1.2', '0.0.0.0') && !sameSubnet('evil', '192.168.1.2', '255.255.255.0'));
});
test('a device that was not approved gets nothing', async () => {
  for (const token of [undefined, 'x', crypto.randomBytes(32).toString('base64url'), key]) {
    for (const p of ['map', 'repo/kite', 'trail', 'events', 'devices', 'log', 'search?q=tails']) { const r = await far('/api/' + p, { token }); assert.equal(r.status, 401, p); assert.ok(!/silk|paper|Kite/.test(r.text)); }
    assert.equal((await far('/api/remember', { token, body: { text: 'x' } })).status, 401);
    assert.equal((await far('/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: token ? { authorization: `Bearer ${token}` } : {} })).status, 401);
  }
  assert.equal((await far('/api/enter', { body: { ticket: 'x' } })).status, 401, 'an opening link is for this computer only');
  const asked = await far('/api/pair', { body: { name: 'Not yet <b>' } }); assert.equal(asked.status, 200);
  assert.equal((await far('/api/pair/wait', { body: { id: asked.json.id } })).json.status, 'waiting'); assert.equal((await far('/api/pair/wait', { body: { id: 'guess' } })).json.status, 'gone');
  const st = await own('devices'), p = st.pending.find((x) => x.name === 'Not yet b'); assert.ok(p, 'the name is shown as plain text'); assert.equal(p.code, asked.json.code); assert.ok(!JSON.stringify(st).includes(asked.json.id), 'the owner never sees the device\'s secret');
  await own('device/' + p.id, { action: 'deny' }); assert.equal((await far('/api/pair/wait', { body: { id: asked.json.id } })).json.status, 'denied'); assert.equal((await own('devices')).devices.length, 0);
});
test('a device let in to look can read and cannot write', async () => {
  const t = await letIn('Asha’s phone', 'view');
  const m = await far('/api/map', { token: t }); assert.equal(m.status, 200); assert.deepEqual(m.json.me, { role: 'view', device: 'Asha’s phone' }); assert.ok(m.json.repos.some((r) => r.slug === 'kite'));
  for (const p of ['repo/kite', 'trail', 'log', 'note/' + first.id, 'search?q=tails', 'stats']) assert.equal((await far('/api/' + p, { token: t })).status, 200, p);
  const before = history.log({ limit: 1 })[0].id;
  for (const [p, b] of [['remember', { text: 'Written from a phone.', repo: 'kite' }], ['memory/' + first.id, { action: 'forget' }], ['undo/' + before, {}], ['restore/' + before, { repo: 'kite', sure: true }], ['repo/kite', { name: 'Mine now' }], ['lan', { on: false }], ['devices', { name: 'another', role: 'use' }], ['device/x', { action: 'approve', role: 'use' }], ['agent/claude', { action: 'connect' }]]) {
    const r = await far('/api/' + p, { token: t, body: b }); assert.equal(r.status, 403, p);
  }
  for (const p of ['devices', 'plan/claude', 'thumb/kite/x', 'vault', 'vault/OPENAI']) assert.equal((await far('/api/' + p, { token: t })).status, 403, p);
  assert.equal((await far('/mcp', { body: { jsonrpc: '2.0', id: 1, method: 'tools/list' }, headers: { authorization: `Bearer ${t}` } })).status, 403, 'looking is not using');
  assert.equal(history.log({ limit: 1 })[0].id, before, 'nothing was written'); assert.equal(store.repo('kite').name, 'Kite');
  assert.equal((await fetch(O + '/api/map', { headers: { 'x-memtry': t } })).status, 401, 'a device\'s token is no key to the workstation\'s own door');
});
test('a device reads the playbook as it reads notes, and starts no look at the disk', async () => {
  const work = path.join(tmp, 'Work', 'kite'); fs.mkdirSync(work, { recursive: true }); fs.writeFileSync(path.join(work, 'package.json'), '{"name":"kite","scripts":{"build":"node build.mjs"}}'); store.write({ op: 'repo', slug: 'kite', patch: { paths: [work] } }, { by: 'you', why: 'folder' });
  const t = await letIn('Asha’s tablet', 'view'), u = await letIn('Ravi’s laptop', 'use'); assert.equal(remember({ text: 'Address: https://kite.example', repo: 'kite', section: 'live', by: 'you' }).status, 'playbook');
  const a = await far('/api/repo/kite', { token: t }); assert.equal(a.status, 200); const live = (b) => b.playbook.sections.find((x) => x.key === 'live').lines.map((l) => l.text), cmds = (b) => b.playbook.sections.find((x) => x.key === 'commands').lines.length;
  assert.deepEqual(live(a.json), ['Address: https://kite.example']); assert.equal(cmds(a.json), 0, 'a phone does not make this computer read a project');
  const mcp = async (name, args) => (await far('/mcp', { headers: { authorization: `Bearer ${u}` }, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name, arguments: args } } })).json.result.content[0].text;
  const b = await mcp('brain', { show: 'brief', name: 'Kite' }); assert.match(b, /https:\/\/kite\.example/); assert.ok(!b.includes('npm run build')); assert.equal(store.readDoc('kite', 'playbook.md').includes('npm run build'), false);
  assert.ok(cmds(await own('repo/kite')) > 0); assert.ok(cmds((await far('/api/repo/kite', { token: t })).json) > 0, 'and sees it once it is written');
  assert.equal((await far('/api/remember', { token: t, body: { text: 'Deploy: x', repo: 'kite', section: 'commands' } })).status, 403); assert.equal((await far('/api/repo/kite', {})).status, 401);
  await mcp('remember', { text: 'Undo: `wrangler rollback`', src: 'seen', repo: 'kite', section: 'live' }); assert.equal(history.log({ limit: 1 })[0].device, 'Ravi’s laptop');
});
test('a device let in to use writes under its own name, and agents on it speak MCP', async () => {
  const t = await letIn('Kabir’s laptop', 'use'), auth = { authorization: `Bearer ${t}` };
  const a = await far('/api/remember', { token: t, body: { text: 'Spools are wound by hand.', repo: 'kite' } }); assert.equal(a.status, 200); assert.equal(a.json.status, 'saved');
  assert.equal(history.log({ limit: 1 })[0].device, 'Kabir’s laptop'); assert.equal((await own('log')).commits[0].device, 'Kabir’s laptop');
  for (const [p, b] of [['repo/kite', { private: true }], ['lan', { on: false }], ['devices', { action: 'revoke-all' }], ['agent/claude', { action: 'connect' }]]) assert.equal((await far('/api/' + p, { token: t, body: b })).status, 403, p);
  const init = await far('/mcp', { headers: auth, body: { jsonrpc: '2.0', id: 1, method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: { roots: {} }, clientInfo: { name: 'codex-cli', version: '1' } } } });
  assert.equal(init.status, 200); assert.equal(init.json.result.serverInfo.name, 'memtry'); const sid = init.headers['mcp-session-id']; assert.ok(sid.length > 20);
  const say = async (m) => far('/mcp', { headers: { ...auth, 'mcp-session-id': sid }, body: m });
  assert.equal((await say({ jsonrpc: '2.0', method: 'notifications/initialized' })).status, 202);
  const tools = (await say({ jsonrpc: '2.0', id: 2, method: 'tools/list' })).json.result.tools.map((x) => x.name); assert.deepEqual(tools, ['recall', 'remember', 'brain', 'change'], 'old chats on the workstation are not for other devices');
  const saved = (await say({ jsonrpc: '2.0', id: 3, method: 'tools/call', params: { name: 'remember', arguments: { text: 'The reel is made of walnut.', repo: 'kite', src: 'said' } } })).json.result; assert.match(saved.content[0].text, /^Saved in kite/);
  const c = history.log({ limit: 1 })[0]; assert.equal(c.by, 'codex'); assert.equal(c.device, 'Kabir’s laptop', 'the history says which agent and which device');
  assert.equal((await say({ jsonrpc: '2.0', id: 4, method: 'tools/call', params: { name: 'onboard', arguments: { action: 'start' } } })).json.result.isError, true);
  const got = (await say([{ jsonrpc: '2.0', id: 5, method: 'tools/call', params: { name: 'recall', arguments: { query: 'what is the reel of the kite made of', deep: true } } }, { jsonrpc: '2.0', id: 6, method: 'ping' }])).json; assert.equal(got.length, 2); assert.match(got[0].result.content[0].text, /walnut/);
  assert.equal(store.traces('recalls').at(-1).device, 'Kabir’s laptop');
  assert.equal((await far('/mcp', { headers: { ...auth, origin: 'https://evil.example' }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 403, 'a web page cannot speak for an agent');
  assert.equal((await far('/mcp', { headers: auth, method: 'GET' })).status, 405);
});
test('another computer checks the certificate before it sends anything', async () => {
  const { send, use } = await import('../../src/remote.mjs'), t = await letIn('A second computer', 'use'), ping = { jsonrpc: '2.0', id: 1, method: 'ping' }, auth = { authorization: `Bearer ${t}` };
  const r = { host: '127.0.0.1', port: s.lan.info().port, cert: s.lan.cert, token: t };
  assert.equal((await send(r, '/mcp', ping, auth)).status, 200, 'the saved certificate is the only one it trusts');
  await assert.rejects(send({ ...r, cert: selfSigned(['127.0.0.1']).cert }, '/mcp', ping, auth), /not showing the certificate/, 'somebody in between is noticed, and gets nothing');
  await assert.rejects(use('8.8.8.8:4518', 'aaaaa-bbbbb-ccccc-ddddd'), /same private network/); await assert.rejects(use('192.168.1.20', 'abc'), /code the other computer showed/); await assert.rejects(use('memtry.example', 'x'), /Give the address/);
});
test('taking a device out ends it at once; closing ends them all', async () => {
  const a = await letIn('One', 'use'), b = await letIn('Two', 'view'); let st = await own('devices');
  assert.ok(st.devices.every((d) => !('hash' in d) && !('token' in d))); assert.ok(st.devices.find((d) => d.name === 'Kabir’s laptop').seen, 'when it was last here is shown');
  st = await own('device/' + st.devices.find((d) => d.name === 'One').id, { action: 'revoke' }); assert.equal(st.removed, 1);
  assert.equal((await far('/api/map', { token: a })).status, 401); assert.equal((await far('/mcp', { headers: { authorization: `Bearer ${a}` }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 401);
  assert.equal((await far('/api/map', { token: b })).status, 200, 'the others stay');
  const made = await own('devices', { name: 'A computer without Memtry', role: 'use' }), entry = made.made.entries.find((e) => e.agent === 'Cursor'), tok = /Bearer ([\w-]+)/.exec(entry.text)[1];
  assert.equal(made.made.entries.length, 6); assert.ok(made.made.entries.every((e) => e.text.includes(tok) && e.text.includes('/mcp'))); assert.equal((await far('/mcp', { headers: { authorization: `Bearer ${tok}` }, body: { jsonrpc: '2.0', id: 1, method: 'ping' } })).status, 200);
  assert.ok(!JSON.stringify(await own('devices')).includes(tok), 'a made key is shown once and not again');
  const port = s.lan.info().port; st = await own('lan', { on: false }); assert.equal(st.lan.on, false); assert.equal(st.devices.length, 0);
  await assert.rejects(far('/'), 'nobody listens any more'); await new Promise((ok) => { const c = net.connect(port, '127.0.0.1'); c.on('error', ok); c.on('connect', () => assert.fail('the port is still open')); });
  st = await own('lan', { on: true }); assert.equal((await far('/api/map', { token: b })).status, 401, 'opening it again lets nobody back in without a new yes'); assert.equal(st.devices.length, 0);
});
test('asking again and again is slowed down', async () => {
  let n = 0, last; came = '127.0.0.44';
  for (let i = 0; i < 8; i++) { last = await far('/api/pair', { body: { name: `Try ${i}` } }); if (last.status === 200) n++; }
  assert.equal(n, 5); assert.equal(last.status, 429); assert.match(last.json.error, /Wait ten minutes/);
  came = '127.0.0.45'; assert.equal((await far('/api/pair', { body: { name: 'Someone else' } })).status, 200, 'another device is not held up by it');
  for (let i = 0; i < 31; i++) await far('/api/map', { token: crypto.randomBytes(32).toString('base64url') });
  assert.equal((await far('/api/map', { token: crypto.randomBytes(32).toString('base64url') })).status, 429, 'guessing tokens is slowed down too');
  came = '127.0.0.1';
});
test('no token is written anywhere: not in a file, not in an address', async () => {
  const t = await letIn('The last one', 'use'); await far('/api/remember', { token: t, body: { text: 'Bridles are tied twice.', repo: 'kite' } });
  await far('/mcp', { headers: { authorization: `Bearer ${t}` }, body: { jsonrpc: '2.0', id: 1, method: 'tools/call', params: { name: 'brain', arguments: {} } } });
  const made = await own('devices', { name: 'Made by hand', role: 'view' }), tok = /Bearer ([\w-]+)/.exec(made.made.entries[0].text)[1];
  await s.lan.close(); // what it knows is on the disk now
  for (const secret of [t, tok, key]) assert.deepEqual(await findIn(tmp, secret), [], 'a token or key lies in a file');
  const d = JSON.parse(fs.readFileSync(path.join(dir, 'devices.json'), 'utf8')).devices; assert.ok(d.some((x) => x.name === 'The last one' && x.hash === crypto.createHash('sha256').update(t).digest('hex')), 'only its hash is kept');
  assert.equal(fs.statSync(path.join(dir, 'devices.json')).mode & 0o077, 0);
  const b = shareBlock({ addresses: ['192.168.1.20'], port: 4518, links: ['https://192.168.1.20:4518/'], pin: 'aaaaa-bbbbb-ccccc-ddddd', fingerprint: 'ab'.repeat(32) });
  assert.ok(!/[?#]/.test(b.link) && !b.link.includes('token')); assert.equal(b.use, 'memtry use 192.168.1.20:4518 aaaaa-bbbbb-ccccc-ddddd'); assert.ok(b.entries.every((e) => e.text.includes('TOKEN') && !/\?|token=/.test(e.text.replace('TOKEN', ''))), 'the token travels in a header');
});
test('the certificate and the QR code are made here, with nothing from outside', () => {
  const c = selfSigned(['192.168.1.20']), x = new crypto.X509Certificate(c.cert);
  assert.match(x.subjectAltName, /IP Address:192\.168\.1\.20/); assert.ok(x.verify(x.publicKey)); assert.ok(Date.parse(x.validTo) > Date.now() + 700 * 864e5);
  assert.match(pinOf(fingerprintOf(c.cert)), /^[0-9a-f]{5}(-[0-9a-f]{5}){3}$/); assert.notEqual(fingerprintOf(selfSigned(['192.168.1.20']).cert), fingerprintOf(c.cert));
  const q = qr('https://192.168.1.20:4518/'); assert.equal(q.size, 25);
  for (const [x0, y0] of [[0, 0], [q.size - 7, 0], [0, q.size - 7]]) for (let i = 0; i < 7; i++) assert.ok(q.dark(x0 + i, y0) && q.dark(x0, y0 + i) && q.dark(x0 + 3, y0 + 3), 'three corner eyes');
  const cells = (z) => { let o = ''; for (let y = 0; y < z.size; y++) for (let k = 0; k < z.size; k++) o += z.dark(k, y) ? '1' : '0'; return o; };
  assert.equal(cells(qr('HELLO')), cells(qr('HELLO'))); assert.notEqual(cells(qr('HELLO')), cells(qr('HELLP'))); assert.equal(qr('x'.repeat(107)), null); assert.equal(qr('HELLO').size, 21);
});
