import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fresh, src } from './util.mjs';
import * as store from '../../src/store.mjs';
import * as history from '../../src/history.mjs';
import { parse, print, items } from '../../src/md.mjs';

const all = (slug) => store.repo(slug).context.flatMap((g) => g.items);
const ctx = (h, slug) => path.join(h, 'repos', slug, 'context.md');
const node = (code, env = {}) => new Promise((ok) => { const c = spawn(process.execPath, ['--input-type=module', '-e', code], { env: { ...process.env, ...env } }); let err = ''; c.stderr.on('data', (d) => (err += d)); c.on('close', (status, signal) => ok({ status, signal, err })); });

test('a file nobody changed comes back byte for byte', () => {
  for (const t of ['', '\n', '# T\r\n\r\n- a\r\n- b\n  more\r\n', '---\ntitle: x\n---\n- one\n\n```\n- not a memory\n```\n* two\n+ three\n---\nlast', '\ufeff# x\n- [ ] milk\n1. first\n\t- odd\n', 'no newline at all', '- \n-\n- x <!-- m:abc -->'])
    assert.equal(print(parse(t, 's')), t);
  const l = items(parse('- a\n\n```\n- no\n```\n- [ ] milk\n- b <!-- a note --> c\n', 's')).map((m) => m.text);
  assert.deepEqual(l, ['a', '[ ] milk', 'b <!-- a note --> c']);
});

test('hand edits between writes are kept, get ids, and land in the history', () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'Boat' });
  const c = [{ op: 'add', repo: 'boat', memory: { text: 'Hull is steel' } }]; store.write(c);
  fs.appendFileSync(ctx(h, 'boat'), '- typed by hand\r\n\nA paragraph of prose.\n- no newline at the end');
  const ids = all('boat').map((m) => m.id);
  store.write({ op: 'add', repo: 'boat', memory: { text: 'Mast is wood' } }, { by: 'codex' });
  assert.deepEqual(all('boat').map((m) => m.text).sort(), ['Hull is steel', 'Mast is wood', 'no newline at the end', 'typed by hand'].sort());
  for (const id of ids) assert.ok(all('boat').some((m) => m.id === id), 'ids stay the same when they are written down');
  const text = fs.readFileSync(ctx(h, 'boat'), 'utf8');
  assert.match(text, /typed by hand <!-- m:h\w+ [^>]*-->\r\n/); assert.match(text, /A paragraph of prose\./);
  assert.ok(history.log({ repo: 'boat' }).some((x) => x.why === 'edited by hand' && x.by === 'you'));
  store.write({ op: 'edit', id: c[0].id, patch: { text: 'Hull is aluminium' } });
  assert.match(fs.readFileSync(ctx(h, 'boat'), 'utf8'), /A paragraph of prose\./);
});

test('CRLF files stay CRLF', () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'Win' });
  fs.writeFileSync(ctx(h, 'win'), '# Win\r\n\r\n## Rules\r\n\r\n- One\r\n- Two\r\n\r\n## Facts\r\n\r\n- Three\r\n');
  store.write([{ op: 'add', repo: 'win', memory: { text: 'Four', kind: 'rule' } }, { op: 'add', repo: 'win', memory: { text: 'Five', kind: 'story' } }]);
  const t = fs.readFileSync(ctx(h, 'win'), 'utf8');
  assert.equal(t.replace(/\r\n/g, '').includes('\n'), false);
  assert.equal(all('win').length, 5); assert.equal(all('win').find((m) => m.text === 'Four').heading, 'Rules');
  assert.equal(all('win').find((m) => m.text === 'One').kind, 'rule');
});

test('a bullet copied by hand becomes its own memory', () => {
  const h = fresh(); store.open(); const c = [{ op: 'add', repo: 'you', memory: { text: 'Likes figs' } }]; store.write(c);
  const line = fs.readFileSync(ctx(h, 'you'), 'utf8').split('\n').find((l) => l.includes('figs'));
  fs.appendFileSync(ctx(h, 'you'), line.replace('figs', 'dates') + '\n');
  const m = all('you'); assert.equal(m.length, 2); assert.notEqual(m[0].id, m[1].id);
  store.write({ op: 'remove', id: c[0].id }); assert.deepEqual(all('you').map((x) => x.text), ['Likes dates']);
});

test('eight processes writing at once lose nothing', { timeout: 110_000 }, async () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'Busy' });
  const code = (k) => `const s=await import(${JSON.stringify(src('store.mjs'))});const r=await import(${JSON.stringify(src('remember.mjs'))});for(let i=0;i<15;i++){ if(i%3) s.write({op:'add',repo:'busy',memory:{text:'worker ${k} note '+i}},{by:'w${k}'}); else r.remember({text:'worker ${k} note '+i,repo:'busy',by:'w${k}'}); }`;
  const done = await Promise.all(Array.from({ length: 8 }, (_, k) => node(code(String.fromCharCode(97 + k).repeat(4)))));
  assert.deepEqual(done.map((d) => [d.status, d.err]), done.map(() => [0, '']));
  const texts = all('busy').map((m) => m.text);
  assert.equal(new Set(texts).size, 120); assert.equal(texts.length, 120);
  assert.equal(new Set(all('busy').map((m) => m.id)).size, 120);
  assert.equal(store.commits().filter((c) => c.repos.includes('busy')).length, 121);
  assert.deepEqual(fs.readdirSync(h).filter((n) => n.includes('lock')), []);
});

test('killed in the middle: the next write finishes or drops it, never half', async () => {
  for (const crash of ['journal', 'half']) {
    fresh(); store.open(); store.createRepo({ name: 'One' }); store.createRepo({ name: 'Two' });
    const r = await node(`const s=await import(${JSON.stringify(src('store.mjs'))});s.write([{op:'add',repo:'one',memory:{text:'in one'}},{op:'add',repo:'two',memory:{text:'in two'}}],{by:'x'})`, { MEMTRY_TEST_CRASH: crash });
    assert.equal(r.signal, 'SIGKILL');
    store.write({ op: 'add', repo: 'one', memory: { text: 'after' } }, { by: 'y' });
    assert.deepEqual(all('one').map((m) => m.text).sort(), ['after', 'in one']); assert.deepEqual(all('two').map((m) => m.text), ['in two']);
    assert.equal(history.log().filter((c) => c.by === 'x').length, 1);
  }
});

test('killed in the middle, then edited by hand: the person\'s version stays', async () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'One' });
  store.write({ op: 'add', repo: 'one', memory: { text: 'first' } });
  await node(`const s=await import(${JSON.stringify(src('store.mjs'))});s.write([{op:'add',repo:'one',memory:{text:'lost'}}],{by:'x'})`, { MEMTRY_TEST_CRASH: 'journal' });
  fs.appendFileSync(ctx(h, 'one'), '- by hand\n');
  store.write({ op: 'add', repo: 'one', memory: { text: 'after' } });
  assert.deepEqual(all('one').map((m) => m.text).sort(), ['after', 'by hand', 'first']);
});

test('killed at random moments, many times: every acknowledged write survives and files stay readable', { timeout: 100_000 }, async () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'Storm' });
  const said = new Set();
  await Promise.all(Array.from({ length: 4 }, async (_, k) => {
    for (let i = 0; i < 5; i++) await new Promise((ok) => {
      const c = spawn(process.execPath, ['--input-type=module', '-e', `const s=await import(${JSON.stringify(src('store.mjs'))});for(let n=0;;n++){const t='p${k} r${i} n'+n;s.write({op:'add',repo:'storm',memory:{text:t}});process.stdout.write(t+'\\n')}`], { env: process.env });
      let out = ''; c.stdout.on('data', (d) => (out += d)); c.stdout.once('data', () => setTimeout(() => c.kill('SIGKILL'), Math.random() * 500)); // the clock starts with the first write, however slow the computer is
      c.on('close', () => { out.split('\n').slice(0, -1).forEach((t) => said.add(t)); ok(); });
    });
  }));
  store.write({ op: 'add', repo: 'storm', memory: { text: 'end' } });
  const have = new Set(all('storm').map((m) => m.text));
  assert.ok(said.size > 10); for (const t of said) assert.ok(have.has(t), `lost ${t}`);
  assert.deepEqual(fs.readdirSync(path.join(h, 'repos', 'storm')).filter((n) => n.endsWith('.tmp') && Date.now() - fs.statSync(path.join(h, 'repos', 'storm', n)).mtimeMs > 600_000), []);
  for (const c of store.commits()) for (const f of c.files) if (f.after) assert.notEqual(store.getObject(f.after), null);
});

test('a dead process\'s lock is taken over; a live one is respected', () => {
  const h = fresh(); store.open();
  const dead = spawnSync(process.execPath, ['-e', '']).pid;
  fs.writeFileSync(path.join(h, '.lock'), JSON.stringify({ pid: dead, host: (awaitHost()), token: 'x' }));
  store.write({ op: 'add', repo: 'you', memory: { text: 'fine' } }); assert.equal(all('you').length, 1);
  fs.writeFileSync(path.join(h, '.lock'), JSON.stringify({ pid: process.pid, host: awaitHost(), token: 'x' }));
  assert.throws(() => store.withLock(() => 1, { wait: 200 }), /still writing/); fs.unlinkSync(path.join(h, '.lock'));
});
import os from 'node:os';
function awaitHost() { return os.hostname(); }

test('broken or missing helper files heal', () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'A' }); store.write({ op: 'add', repo: 'a', memory: { text: 'x y z' } });
  fs.writeFileSync(path.join(h, 'index.json'), '{broken'); fs.unlinkSync(path.join(h, 'history/head.json')); fs.appendFileSync(path.join(h, 'history/log.jsonl'), '{"half'); fs.writeFileSync(path.join(h, 'brain.json'), 'zzz');
  store.open(); store.write({ op: 'add', repo: 'a', memory: { text: 'second' } });
  assert.equal(all('a').length, 2); assert.equal(store.repos().find((r) => r.slug === 'a').count, 2); assert.equal(history.log({ repo: 'a' })[0].items[0].text, 'second');
  fs.writeFileSync(path.join(h, 'repos/a/repo.json'), '{"name": oops'); assert.equal(store.repo('a').name, 'a');
  fs.mkdirSync(path.join(h, 'repos/handmade')); fs.writeFileSync(path.join(h, 'repos/handmade/context.md'), '- made by hand\n'); assert.equal(store.repo('handmade').count, 1);
});

test('nothing outside the brain can be reached', () => {
  fresh(); store.open(); store.createRepo({ name: 'P' });
  assert.throws(() => store.readDoc('p', '../../brain.json')); assert.throws(() => store.readDoc('../x', 'a.md')); assert.throws(() => store.readDoc('p', '../a.md'));
  assert.throws(() => store.write({ op: 'doc', repo: 'p', name: '../../x.md', text: 'a' })); assert.throws(() => store.write({ op: 'raw', path: 'repos/../x', text: 'a' })); assert.throws(() => store.write({ op: 'repo', slug: '..', patch: {} }));
  assert.equal(store.repo('..'), null); assert.throws(() => store.jsonl('../a.jsonl'));
});

test('odd words are safe: newlines, comments, very long, any script', () => {
  fresh(); store.open();
  for (const t of ['a\n- b\n## c', 'x <!-- m:zzz --> y', 'end -->', '`code` | pipe', 'हिन्दी में लिखा', '日本語のメモ', '- - dashes', '# hash first']) store.write({ op: 'add', repo: 'you', memory: { text: t } });
  assert.equal(all('you').length, 8); assert.ok(all('you').some((m) => m.text === 'a - b ## c'));
  assert.throws(() => store.write({ op: 'add', repo: 'you', memory: { text: 'x'.repeat(5000) } }), /characters/); assert.throws(() => store.write({ op: 'add', repo: 'you', memory: { text: ' \n ' } }));
  assert.equal(all('you').length, 8);
});

test('a huge file still works', { timeout: 60_000 }, () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'Huge' });
  fs.writeFileSync(ctx(h, 'huge'), '# Huge\n\n## Facts\n\n' + Array.from({ length: 40_000 }, (_, i) => `- fact number ${i} about thing ${i % 977}`).join('\n') + '\n');
  store.write({ op: 'add', repo: 'huge', memory: { text: 'the needle' } });
  assert.equal(all('huge').length, 40_001);
  const t = performance.now(); store.write({ op: 'add', repo: 'huge', memory: { text: 'another needle' } }); assert.ok(performance.now() - t < 8000);
});

test('undo, undo of undo, undo below later changes, restore', () => {
  const h = fresh(); store.open(); store.createRepo({ name: 'U' });
  const a = [{ op: 'add', repo: 'u', memory: { text: 'alpha' } }], b = [{ op: 'add', repo: 'u', memory: { text: 'beta' } }];
  const ca = store.write(a), cb = store.write(b), ce = store.write({ op: 'edit', id: a[0].id, patch: { text: 'alpha two' } }), cr = store.write({ op: 'remove', id: b[0].id });
  history.undo(ce); assert.deepEqual(all('u').map((m) => m.text), ['alpha']);
  history.undo(cr); assert.deepEqual(all('u').map((m) => m.text).sort(), ['alpha', 'beta']); assert.ok(all('u').some((m) => m.id === b[0].id));
  const u = history.undo(cb).commit; assert.deepEqual(all('u').map((m) => m.text), ['alpha']);
  history.undo(u); assert.equal(all('u').length, 2);
  assert.throws(() => history.undo('nope'), /not in the history/);
  fs.writeFileSync(ctx(h, 'u'), ''); // emptied by accident in an editor
  assert.equal(history.log({ limit: 1 })[0].why, 'edited by hand'); history.undo(history.log({ limit: 1 })[0].id); assert.equal(all('u').length, 2);
  history.restore(ca, { repo: 'u' }); assert.deepEqual(all('u').map((m) => m.text), ['alpha']);
  store.write({ op: 'droprepo', slug: 'u' }); assert.equal(store.repo('u'), null); history.undo(history.log({ limit: 1 })[0].id); assert.equal(store.repo('u').name, 'U'); assert.equal(all('u').length, 1);
  const d = history.diff(ca); assert.equal(d.files[0].name, 'context.md'); assert.match(d.files[0].after, /alpha/);
});
