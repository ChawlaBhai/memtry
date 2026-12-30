// This computer's agents using the brain on another computer of the same person, on the same network: memtry use <address> <code>.
// The other computer's certificate is checked against the code before a single byte is sent, and against the saved copy every time after.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { isPrivate } from './lan.mjs';

const { fail } = store;
const file = () => path.join(store.home(), 'state', 'remote.json');
/** The brain this computer's agents use instead of its own: {host, port, cert, fingerprint, token, name, at}, or null. */
export const remote = () => { try { const r = JSON.parse(fs.readFileSync(file(), 'utf8')); return r?.host && r.port && r.token && r.cert ? r : null; } catch { return null; } };
export const forget = () => { const had = fs.existsSync(file()); fs.rmSync(file(), { force: true }); return had; };

/** The certificate the other computer shows, without sending it anything. */
async function certOf(host, port) {
  const tls = await import('node:tls');
  return new Promise((ok, no) => {
    const s = tls.connect({ host, port, rejectUnauthorized: false, timeout: 8000 }, () => { const c = s.getPeerCertificate(); s.destroy(); c?.raw ? ok(c.raw) : no(fail('The other computer showed no certificate.')); });
    s.on('timeout', () => { s.destroy(); no(fail(`${host}:${port} did not answer. Is Memtry open to the network there, and are both computers on the same network?`)); });
    s.on('error', () => no(fail(`${host}:${port} did not answer. Is Memtry open to the network there, and are both computers on the same network?`)));
  });
}
/** One request to the other computer. It only goes out if the certificate is the saved one. → {status, headers, text} */
export async function send(r, pathname, body, headers = {}) {
  const https = await import('node:https');
  return new Promise((ok, no) => {
    const data = Buffer.from(JSON.stringify(body));
    const q = https.request({ host: r.host, port: r.port, path: pathname, method: 'POST', ca: r.cert, checkServerIdentity: () => undefined, timeout: 30_000,
      headers: { 'content-type': 'application/json', 'content-length': data.length, ...headers } }, (res) => { const parts = []; res.on('data', (d) => parts.push(d)); res.on('end', () => ok({ status: res.statusCode, headers: res.headers, text: Buffer.concat(parts).toString('utf8') })); });
    q.on('timeout', () => q.destroy(new Error('timeout')));
    q.on('error', (e) => no(fail(/certificate|self.signed|CERT_|verify/i.test(String(e.code) + e.message) ? `The computer at ${r.host} is not showing the certificate it had when you connected. Nothing was sent. If you turned sharing off and on again there, run memtry use again.` : `The brain on ${r.host} did not answer. Is that computer awake, on the same network, and is Memtry still open to it?`)));
    q.end(data);
  });
}

/**
 * Asks the other computer to let this one in, and waits for its owner's yes.
 * @param {(code:string)=>void} show called with the code that both screens must show
 */
export async function use(address, code, { name, show = () => {}, waitMs = 5 * 60_000 } = {}) {
  const m = /^(?:https?:\/\/)?(\d{1,3}(?:\.\d{1,3}){3})(?::(\d{1,5}))?\/?$/.exec(String(address ?? '').trim());
  if (!m) throw fail('Give the address the other computer showed, for example: memtry use 192.168.1.20:4518 a1b2c-3d4e5-f6a7b-8c9d0');
  const host = m[1], port = Number(m[2] || 4518), pin = String(code ?? '').replace(/[^0-9a-f]/gi, '').toLowerCase();
  if (!isPrivate(host)) throw fail(`${host} is not an address on a home or office network. Memtry only connects to a computer on the same private network.`);
  if (pin.length < 20) throw fail('Give the code the other computer showed after the address: four groups of five letters and numbers.');
  const raw = await certOf(host, port), print = crypto.createHash('sha256').update(raw).digest('hex');
  if (!print.startsWith(pin)) throw fail(`The computer at ${host} is not the one that code belongs to: its certificate starts ${print.slice(0, 20).match(/.{5}/g).join('-')}. Nothing was sent. Check the address and the code on the other screen.`);
  const cert = `-----BEGIN CERTIFICATE-----\n${raw.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n`;
  const r = { host, port, cert, fingerprint: print }, origin = { origin: `https://${host}:${port}` }, read = (a) => { try { return JSON.parse(a.text); } catch { return {}; } };
  const first = await send(r, '/api/pair', { name: String(name || 'A computer').slice(0, 40) }, origin), j = read(first);
  if (first.status !== 200) throw fail(j.error || 'The other computer did not take the request.');
  show(j.code);
  for (const end = Date.now() + waitMs; Date.now() < end;) {
    await new Promise((ok) => { setTimeout(ok, 1500); });
    const w = read(await send(r, '/api/pair/wait', { id: j.id }, origin));
    if (w.status === 'waiting') continue;
    if (w.status === 'denied') throw fail('The owner said no on the other computer.');
    if (w.status !== 'approved') break;
    if (w.role !== 'use') throw fail('This computer was let in to look only, so its agents cannot use the brain. On the other computer, remove it under Other devices, then run this again and choose "look and use".');
    store.open();
    fs.mkdirSync(path.dirname(file()), { recursive: true, mode: 0o700 });
    fs.writeFileSync(file(), JSON.stringify({ ...r, token: w.token, name: w.name, at: store.nowIso() }), { mode: 0o600 });
    return { host, port, name: w.name };
  }
  throw fail('Nobody answered on the other computer in time. Run it again when you are at its screen.');
}

/** `memtry mcp` on a computer that uses another one's brain: every message goes there, and the answer comes back. */
export async function proxyStdio(r, args = []) {
  const write = (m) => process.stdout.write(`${typeof m === 'string' ? m : JSON.stringify(m)}\n`);
  const i = args.indexOf('--agent'), agent = i >= 0 ? String(args[i + 1] ?? '') : '';
  let session = '', queue = Promise.resolve(), rest = '';
  const one = async (line) => {
    let m; try { m = JSON.parse(line); } catch { return write({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'That line is not JSON.' } }); }
    const ids = (Array.isArray(m) ? m : [m]).map((x) => x?.id).filter((x) => x !== undefined && x !== null);
    try {
      const a = await send(r, '/mcp', m, { authorization: `Bearer ${r.token}`, ...(session ? { 'mcp-session-id': session } : {}), ...(agent ? { 'x-memtry-agent': agent } : {}) });
      if (a.headers['mcp-session-id']) session = String(a.headers['mcp-session-id']);
      if (a.status === 200 && a.text.trim()) return write(a.text.trim());
      if (a.status === 202 || a.status === 200) return;
      let why = ''; try { why = JSON.parse(a.text).error; } catch { /* no words came with it */ }
      for (const id of ids) write({ jsonrpc: '2.0', id, error: { code: -32000, message: a.status === 401 ? `This computer is no longer let in to the brain on ${r.host}. Run memtry use again, or memtry use off to go back to this computer's own brain.` : why || `The brain on ${r.host} refused that.` } });
    } catch (e) { for (const id of ids) write({ jsonrpc: '2.0', id, error: { code: -32000, message: e.message } }); }
  };
  process.stdin.setEncoding('utf8');
  process.stdin.on('data', (d) => { const l = (rest + d).split('\n'); rest = l.pop(); for (const s of l) if (s.trim()) queue = queue.then(() => one(s.trim())); });
  await new Promise((ok) => process.stdin.on('end', ok).on('error', ok));
  if (rest.trim()) queue = queue.then(() => one(rest.trim()));
  await queue;
}
