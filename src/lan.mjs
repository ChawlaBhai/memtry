// Other devices on the same network, by permission. Off until the person turns it on.
// It listens only on this computer's private addresses, turns away anything from outside that network,
// and a device gets in only after the person has approved it here. Tokens are kept as hashes, and never written to a log or an address.
import crypto from 'node:crypto';
import fs from 'node:fs';
import https from 'node:https';
import os from 'node:os';
import path from 'node:path';

const oops = (status, message) => Object.assign(new Error(message), { status });
const sha = (s) => crypto.createHash('sha256').update(String(s)).digest('hex');
const PAIR_MS = 5 * 60_000, WINDOW = 10 * 60_000, MAX_PENDING = 12, MAX_DEVICES = 40;

// ---------- addresses

const v4 = (a) => { const m = /^(?:::ffff:)?(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/i.exec(String(a ?? '')); return m && m.slice(1).every((x) => +x < 256) ? m.slice(1).map(Number) : null; };
/** 10.x, 172.16-31.x, 192.168.x and link-local 169.254.x: addresses that never cross the internet. */
export function isPrivate(a) {
  const p = v4(a);
  return !!p && (p[0] === 10 || (p[0] === 172 && p[1] >= 16 && p[1] <= 31) || (p[0] === 192 && p[1] === 168) || (p[0] === 169 && p[1] === 254));
}
/** Is `remote` on the network that `local` with this netmask is on? */
export function sameSubnet(remote, local, netmask) {
  const r = v4(remote), l = v4(local), m = v4(netmask);
  return !!r && !!l && !!m && m.some((x) => x) && r.every((x, i) => (x & m[i]) === (l[i] & m[i]));
}
/** This computer's own private addresses: [{address, netmask, name}] */
export function privateAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) for (const i of list ?? []) if (i.family === 'IPv4' && !i.internal && isPrivate(i.address)) out.push({ address: i.address, netmask: i.netmask, name });
  return out;
}

// ---------- a certificate of our own, written by hand: Node can sign but has nothing that makes one

const der = (tag, ...parts) => { const b = Buffer.concat(parts.map((p) => (Buffer.isBuffer(p) ? p : Buffer.from(p)))), n = b.length; return Buffer.concat([Buffer.from(n < 128 ? [tag, n] : n < 256 ? [tag, 0x81, n] : [tag, 0x82, n >> 8, n & 255]), b]); };
const seq = (...p) => der(0x30, ...p), oid = (...b) => der(0x06, Buffer.from(b));
const utc = (d) => der(0x17, Buffer.from(d.toISOString().replace(/[-:T]/g, '').slice(2, 14) + 'Z'));
const ECDSA_SHA256 = seq(oid(0x2a, 0x86, 0x48, 0xce, 0x3d, 0x04, 0x03, 0x02));
/** A self-signed certificate for these addresses. → {key, cert} as PEM */
export function selfSigned(addresses, { days = 800, now = new Date() } = {}) {
  const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
  const name = seq(der(0x31, seq(oid(0x55, 0x04, 0x03), der(0x0c, Buffer.from('Memtry on this network')))));
  const serial = crypto.randomBytes(9); serial[0] = (serial[0] & 0x7f) | 0x40;
  const names = [der(0x82, Buffer.from('memtry.local')), ...addresses.map(v4).filter(Boolean).map((p) => der(0x87, Buffer.from(p)))];
  const ext = der(0xa3, seq(
    seq(oid(0x55, 0x1d, 0x11), der(0x04, seq(...names))),
    seq(oid(0x55, 0x1d, 0x25), der(0x04, seq(oid(0x2b, 0x06, 0x01, 0x05, 0x05, 0x07, 0x03, 0x01))))));
  const tbs = seq(der(0xa0, der(0x02, Buffer.from([2]))), der(0x02, serial), ECDSA_SHA256, name, seq(utc(new Date(now - 864e5)), utc(new Date(+now + days * 864e5))), name, publicKey.export({ type: 'spki', format: 'der' }), ext);
  const sig = crypto.sign('sha256', tbs, privateKey);
  const cert = seq(tbs, ECDSA_SHA256, der(0x03, Buffer.from([0]), sig));
  return { key: privateKey.export({ type: 'pkcs8', format: 'pem' }), cert: `-----BEGIN CERTIFICATE-----\n${cert.toString('base64').match(/.{1,64}/g).join('\n')}\n-----END CERTIFICATE-----\n` };
}
/** The certificate's SHA-256, as hex without colons. */
export const fingerprintOf = (pem) => new crypto.X509Certificate(pem).fingerprint256.replaceAll(':', '').toLowerCase();
/** The first 80 bits of it, in groups: short enough to type, long enough that nobody can make a second certificate to match. */
export const pinOf = (print) => print.slice(0, 20).match(/.{5}/g).join('-');

// ---------- the door for other devices

/**
 * @param {{dir:string, listener:(req,res)=>void, port?:number, ifaces?:()=>{address:string,netmask:string}[], source?:(req)=>string, changed?:()=>void}} o
 * dir: where lan.json and devices.json live. ifaces and source are replaced by tests.
 */
export function makeLan({ dir, listener, port = 4518, ifaces = privateAddresses, source = (req) => req.socket.remoteAddress, changed = () => {} }) {
  const file = (n) => path.join(dir, n);
  const read = (n) => { try { return JSON.parse(fs.readFileSync(file(n), 'utf8')); } catch { return null; } };
  const write = (n, v) => { fs.mkdirSync(dir, { recursive: true, mode: 0o700 }); const t = `${file(n)}.${process.pid}.tmp`; fs.writeFileSync(t, JSON.stringify(v, null, 1), { mode: 0o600 }); fs.renameSync(t, file(n)); };
  let conf = read('lan.json') || {}, devices = (read('devices.json')?.devices || []).filter((d) => d && d.id && d.hash);
  let servers = [], bound = [], at = 0, look = null, dirty = false;
  const pending = new Map(), tries = new Map(), misses = new Map();
  const saveDevices = () => { write('devices.json', { devices }); dirty = false; };
  const flush = setInterval(() => { if (dirty) try { saveDevices(); } catch { /* next time */ } }, 60_000); flush.unref();
  const print = () => (conf.cert ? fingerprintOf(conf.cert) : '');
  const sweep = () => { const now = Date.now(); for (const [k, p] of pending) if (now - p.at > PAIR_MS) pending.delete(k); for (const m of [tries, misses]) for (const [k, l] of m) { const keep = l.filter((t) => now - t < WINDOW); if (keep.length) m.set(k, keep); else m.delete(k); } };
  const limit = (map, ip, max, say) => { sweep(); const l = map.get(ip) || []; if (l.length >= max) throw oops(429, say); l.push(Date.now()); map.set(ip, l); };

  async function listen() {
    const want = ifaces(), key = want.map((i) => i.address).sort().join();
    if (servers.length && key === bound.map((i) => i.address).sort().join()) return;
    await shut();
    if (!want.length) return;
    if (!conf.cert || !conf.key || Date.parse(new crypto.X509Certificate(conf.cert).validTo) - Date.now() < 30 * 864e5) Object.assign(conf, selfSigned(want.map((i) => i.address)));
    let n = at || conf.port || port;
    for (const i of want) {
      const s = https.createServer({ key: conf.key, cert: conf.cert, minVersion: 'TLSv1.2' }, listener);
      s.requestTimeout = 15_000;
      const go = (p) => new Promise((ok, no) => { s.once('error', no); s.listen(p, i.address, () => { s.off('error', no); ok(); }); });
      try { await go(n); } catch (e) { if (servers.length || !['EADDRINUSE', 'EACCES'].includes(e.code)) continue; try { await go(0); } catch { continue; } }
      n = s.address().port; servers.push(s); bound.push(i);
    }
    at = servers.length ? n : 0;
    if (at) { conf.port = at; write('lan.json', conf); }
  }
  const shut = async () => { const l = servers; servers = []; bound = []; await Promise.all(l.map((s) => new Promise((ok) => { s.close(ok); s.closeAllConnections?.(); }))); };

  const shown = (d) => ({ id: d.id, name: d.name, role: d.role, added: d.added, seen: d.seen || null, ip: d.ip || null });
  const api = {
    get on() { return !!conf.on; },
    get cert() { return conf.cert || ''; },
    /** What the person needs to hand to another device. */
    info() {
      const p = print();
      return { on: !!conf.on, port: at, addresses: bound.map((i) => i.address), links: bound.map((i) => `https://${i.address}:${at}/`), fingerprint: p, pin: p ? pinOf(p) : '', listening: servers.length > 0 };
    },
    async start() {
      conf.on = true; write('lan.json', conf); await listen();
      clearInterval(look); look = setInterval(() => { listen().then(changed, () => {}); }, 60_000); look.unref();
      return api.info();
    },
    /** Closes the door. forget: every device has to be approved again next time. */
    async stop({ forget = true } = {}) {
      clearInterval(look); look = null; conf.on = false; write('lan.json', conf); pending.clear();
      if (forget) { devices = []; saveDevices(); }
      await shut(); at = 0;
    },
    async close() { clearInterval(look); clearInterval(flush); if (dirty) try { saveDevices(); } catch { /* it was only the last-seen time */ } await shut(); },
    /** Every request from the network passes here first. → {hosts, ip}, or it is turned away. */
    door(req) {
      const ip = String(source(req) ?? '').replace(/^::ffff:/i, ''), mine = bound.find((i) => i.address === String(req.socket.localAddress ?? '').replace(/^::ffff:/i, '')) || (bound.length === 1 ? bound[0] : null);
      // `test` marks an address a test put there, so the same rules can be tried on this computer alone.
      const near = !!mine && (mine.test || (isPrivate(mine.address) && isPrivate(ip))) && sameSubnet(ip, mine.address, mine.netmask);
      if (!conf.on || !near) throw oops(403, 'Memtry only answers devices on the same private network.');
      return { ip, hosts: [`${mine.address}:${at}`], origin: `https://${mine.address}:${at}` };
    },
    /** A device asks to be let in. It gets a code to show and a secret to ask again with. */
    pair({ name } = {}, ip = '') {
      limit(tries, ip, 5, 'Too many tries from this device. Wait ten minutes and try again.');
      if (pending.size >= MAX_PENDING) throw oops(429, 'Too many devices are waiting. Ask the owner to answer them first.');
      const clean = String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40) || 'A device';
      const id = crypto.randomBytes(32).toString('base64url'), code = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
      pending.set(sha(id), { pid: crypto.randomBytes(6).toString('hex'), name: clean, code, ip, at: Date.now(), status: 'waiting' });
      changed();
      return { id, code, fingerprint: print(), minutes: PAIR_MS / 60_000 };
    },
    /** The device asks whether the person said yes. The token is handed over exactly once. */
    wait({ id } = {}) {
      sweep();
      const k = sha(id), p = typeof id === 'string' && pending.get(k);
      if (!p) return { status: 'gone' };
      if (p.status === 'waiting') return { status: 'waiting' };
      pending.delete(k);
      return p.status === 'approved' ? { status: 'approved', token: p.token, role: p.role, name: p.name } : { status: 'denied' };
    },
    pending() { sweep(); return [...pending.values()].filter((p) => p.status === 'waiting').map(({ pid, name, code, ip, at: t }) => ({ id: pid, name, code, ip, at: new Date(t).toISOString() })); },
    approve(pid, role) {
      if (!['view', 'use'].includes(role)) throw oops(400, 'Choose view only, or view and use.');
      const p = [...pending.values()].find((x) => x.pid === pid && x.status === 'waiting');
      if (!p) throw oops(404, 'That request is gone. Ask the device to try again.');
      const made = api.add(p.name, role, p.ip);
      Object.assign(p, { status: 'approved', token: made.token, role, at: Date.now() });
      return made.device;
    },
    deny(pid) { const p = [...pending.values()].find((x) => x.pid === pid); if (p) { p.status = 'denied'; p.at = Date.now(); } changed(); },
    /** A new device with its own token. The token leaves this function once and is never kept. */
    add(name, role = 'use', ip = '') {
      if (!['view', 'use'].includes(role)) throw oops(400, 'Choose view only, or view and use.');
      if (devices.length >= MAX_DEVICES) throw oops(409, 'That is a lot of devices. Remove one you no longer use first.');
      const clean = String(name ?? '').replace(/[\u0000-\u001f\u007f-\u009f<>]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40);
      if (!clean) throw oops(400, 'Give the device a name, so you know later which one it is.');
      const token = crypto.randomBytes(32).toString('base64url'), d = { id: crypto.randomBytes(6).toString('hex'), name: clean, role, hash: sha(token), added: new Date().toISOString(), seen: null, ip };
      devices.push(d); saveDevices(); changed();
      return { token, device: shown(d) };
    },
    devices: () => devices.map(shown),
    /** Takes one device out, or all of them with 'all'. → how many */
    revoke(id) {
      const n = devices.length; devices = id === 'all' ? [] : devices.filter((d) => d.id !== id && d.name.toLowerCase() !== String(id).toLowerCase());
      if (devices.length !== n) { saveDevices(); changed(); }
      return n - devices.length;
    },
    /** The device a token belongs to, or null. Wrong guesses from one address are counted. */
    auth(token, ip = '') {
      if (typeof token !== 'string' || token.length < 20) return null;
      if ((misses.get(ip) || []).length >= 30) { sweep(); if ((misses.get(ip) || []).length >= 30) throw oops(429, 'Too many wrong tries from this device. Wait ten minutes.'); }
      const h = Buffer.from(sha(token), 'hex'), d = devices.find((x) => { const o = Buffer.from(x.hash, 'hex'); return o.length === h.length && crypto.timingSafeEqual(o, h); });
      if (!d) { const l = misses.get(ip) || []; l.push(Date.now()); misses.set(ip, l); return null; }
      const now = Date.now(); if (!d.seen || now - Date.parse(d.seen) > 30_000) { d.seen = new Date(now).toISOString(); d.ip = ip || d.ip; dirty = true; }
      return shown(d);
    },
  };
  return api;
}

// ---------- what the person hands to another device

/**
 * The link for a browser, the one command for a computer that has Memtry, and the entry for agents on a computer that does not.
 * Without a token the entries hold the word TOKEN: a real one is made per computer and shown once.
 * @returns {{link:string, links:string[], use:string, pin:string, fingerprint:string, entries:{agent:string, where:string, text:string}[], note:string}}
 */
export function shareBlock(info, { run = 'memtry', token = '' } = {}) {
  const host = `${info.addresses[0]}:${info.port}`, url = `https://${host}/mcp`, t = token || 'TOKEN', auth = `Bearer ${t}`, j = (o) => JSON.stringify(o, null, 2);
  return {
    link: info.links[0], links: info.links, pin: info.pin, fingerprint: info.fingerprint,
    use: `${run} use ${host} ${info.pin}`,
    entries: [
      { agent: 'Claude Code', where: 'run this in a terminal', text: `claude mcp add --transport http memtry ${url} --header "Authorization: ${auth}"` },
      { agent: 'Cursor', where: '~/.cursor/mcp.json', text: j({ mcpServers: { memtry: { url, headers: { Authorization: auth } } } }) },
      { agent: 'VS Code and GitHub Copilot', where: '.vscode/mcp.json', text: j({ servers: { memtry: { type: 'http', url, headers: { Authorization: auth } } } }) },
      { agent: 'Gemini CLI', where: '~/.gemini/settings.json', text: j({ mcpServers: { memtry: { httpUrl: url, headers: { Authorization: auth } } } }) },
      { agent: 'Codex', where: '~/.codex/config.toml', text: `[mcp_servers.memtry]\nurl = "${url}"\nhttp_headers = { "Authorization" = "${auth}" }` },
      { agent: 'OpenCode', where: 'opencode.json', text: j({ mcp: { memtry: { type: 'remote', url, headers: { Authorization: auth } } } }) },
    ],
    note: `The connection is encrypted with a certificate this computer made for itself, so a browser warns once and an agent has to be told to trust it: save https://${host}/cert.pem and point the agent at it (for agents built on Node: NODE_EXTRA_CA_CERTS=/path/to/cert.pem). Its SHA-256 starts ${info.pin}. "${run} use" checks that by itself, so it is the easier way.`,
  };
}
