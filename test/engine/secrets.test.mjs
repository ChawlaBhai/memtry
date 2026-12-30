// Secrets go in through every door, and the whole brain folder is searched for them afterwards.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fresh, src, bin, findIn, base } from './util.mjs';

const store = await import(src('store.mjs')), R = await import(src('remember.mjs')), H = await import(src('history.mjs')), { call } = await import(src('mcp.mjs')), { recall } = await import(src('recall.mjs')), { importFile } = await import(src('import.mjs'));
// Invented, and glued together so that no scanner takes this file for a leak
const j = (...l) => l.join('');
const KEYS = [j('sk', '-ant-api03-', 'Qw8Zr5Ty2Uv9Xb4Nc7Md1Kf6Gh3Jp0Ls'), j('ghp', '_', 'a8Kd72Ls0qPz5Vn3Xc9Bm1Rt6Yw4Ue8Io2Hg'), j('AKIA', 'Q7ZR5TY2UV9XB4NC'), j('xoxb', '-2847561930-', 'Zk8Lm2Np5Qr9St3Vw'), j('hunter', 'Zebra', '!77x')];
// The last one is a made-up password: it is only known as a secret next to a word such as "password". Bare, it looks like any word, and Memtry can't tell.
const phrase = (k, i) => (i === 4 ? `the admin password is ${k}` : `the deploy key is ${k} for the kite shop`);

test('no secret reaches the disk, whichever way it comes', async () => {
  const home = fresh(), dir = path.join(base, 'kitework'); fs.mkdirSync(dir, { recursive: true });
  store.open(); store.createRepo({ name: 'Kite', paths: [dir] });
  for (const [i, k] of KEYS.entries()) {
    const t = phrase(k, i);
    const r = R.remember({ text: t, repo: 'kite' }); assert.equal(r.status, 'secret', String(i));
    R.remember({ text: t, repo: 'kite', src: 'guess' }); R.remember({ text: t, repo: 'kite', file: `/tmp/${k}.txt`, when: t });
    await call('remember', { text: `Also ${t}`, repo: 'kite', src: 'said' }, { agent: i === 4 ? 'codex' : `codex ${k}` });
    R.inboxAdd([{ text: `From now on ${t}`, by: 'codex', cwd: dir }]);
    const m = R.remember({ text: `Plain note number ${i} on tails`, repo: 'kite' }).memory;
    R.change({ id: m.id, action: 'edit', text: t }); H.undo(H.log({ limit: 1 })[0].id);
    store.write({ op: 'doc', repo: 'kite', name: 'plan.md', text: `# Plan\n\n${t}\n` }); store.createRepo({ name: `Box ${i}`, about: t });
    recall({ prompt: `which box? ${t}`, cwd: dir, agent: 'claude', session: `s${i}`, event: 'prompt' });
    const tr = path.join(dir, `t${i}.jsonl`); fs.writeFileSync(tr, JSON.stringify({ type: 'user', cwd: dir, message: { role: 'user', content: `From now on ${t}.` } }) + '\n');
    for (const [e, p] of [['prompt', { prompt: t }], ['stop', { transcript_path: tr }], ['prompt', `broken ${t}`]]) spawnSync(process.execPath, [bin, 'hook', e, '--claude'], { input: typeof p === 'string' ? p : JSON.stringify({ session_id: `h${i}`, cwd: dir, ...p }), env: process.env });
    const md = path.join(dir, `n${i}.md`); fs.writeFileSync(md, `# Notes\n\n- ${t}\n`); await importFile(md, { repo: 'kite' });
    const c = spawnSync(process.execPath, [bin, 'remember', t, '--repo', 'kite'], { encoding: 'utf8', env: process.env }); assert.ok(!(c.stdout + c.stderr).includes(k));
  }
  for (const k of KEYS) assert.deepEqual((await findIn(home, k)).map((p) => path.relative(home, p)), []);
});

test('a secret typed into a file by hand is never shown, indexed or put in the history', async () => {
  const home = fresh(); store.open(); store.createRepo({ name: 'Kite' });
  const f = path.join(home, 'repos/kite/context.md'); fs.appendFileSync(f, `\n- the deploy key is ${KEYS[1]} for tails\n`);
  assert.ok(!JSON.stringify(store.repo('kite')).includes(KEYS[1])); assert.ok(!recall({ prompt: 'deploy key for tails', repo: 'kite' }).text.includes(KEYS[1]));
  R.remember({ text: 'Tails are paper', repo: 'kite' }); store.noticeEdits();
  const left = (await findIn(home, KEYS[1])).map((p) => path.relative(home, p)); assert.ok(left.every((p) => p === path.join('repos', 'kite', 'context.md')), left.join());
});

test('ordinary words are not taken for secrets', async () => {
  const { findSecrets } = await import(src('text.mjs'));
  for (const t of ['The password page needs a redesign', 'Commit 8f14e45fceea167a5a36dedd4bea2543 broke the build', 'The api key is kept in 1Password', 'Token budget is 600', 'Order id is 550e8400-e29b-41d4-a716-446655440000', 'Password must be at least 12 characters']) assert.deepEqual(findSecrets(t), [], t);
});

test('secrets are found however they are written, and look-alikes are left alone', async () => {
  const { caught, clean, count } = await import('./secret-shapes.mjs');
  assert.equal(count(caught), caught.length); assert.equal(count(clean), clean.length);
});

test('a memory that ends in a word like "password" keeps its own mark in the file', () => {
  fresh(); store.open(); store.createRepo({ name: 'Kite' });
  for (const w of ['password', 'API key', 'key', 'token', 'the secret', 'pass', 'pin']) for (let i = 0; i < 12; i++) store.write({ op: 'add', repo: 'kite', memory: { text: `Note ${w} ${i} ends with ${w}`, by: 'codex' } });
  const raw = store.rawFile('repos/kite/context.md'); assert.equal(store.repo('kite').count, 84); assert.doesNotMatch(raw, /hidden/);
  for (const c of store.commits()) for (const f of c.files) if (f.after) assert.doesNotMatch(store.getObject(f.after), /hidden/);
});
