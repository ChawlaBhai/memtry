import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fresh, src, findIn } from './util.mjs';

const store = await import(src('store.mjs')), { remember, change, settleList } = await import(src('remember.mjs')), { sync } = await import(src('sync.mjs'));
const git = (...a) => { const r = spawnSync('git', a, { encoding: 'utf8' }); assert.equal(r.status, 0, r.stderr); return r.stdout; };
/** Two homes and one bare repo between them. */
function two() {
  const root = fresh(), bare = path.join(root, 'bare.git');
  git('init', '--quiet', '--bare', bare);
  const on = (n, fn) => { process.env.MEMTRY_HOME = path.join(root, n); store.open(); return fn(); };
  return { root, bare, on, a: (f) => on('a', f), b: (f) => on('b', f) };
}
const texts = (slug) => store.repo(slug).context.flatMap((g) => g.items.map((m) => m.text)).sort();
const find = (slug, t) => store.repo(slug).context.flatMap((g) => g.items).find((m) => m.text === t);

test('two computers end up with the same brain', async () => {
  const w = two();
  w.a(() => { store.createRepo({ name: 'Kite', about: 'A kite shop' }); remember({ text: 'Lines are cotton', repo: 'kite' }); remember({ text: 'Opens at nine', repo: 'kite' }); store.write({ op: 'doc', repo: 'kite', name: 'plan.md', text: '# Plan\n' }); });
  await w.a(() => sync(w.bare));
  w.b(() => { store.createRepo({ name: 'Boat' }); remember({ text: 'Painted green', repo: 'boat' }); });
  await w.b(() => sync(w.bare)); await w.a(() => sync());
  w.b(() => { assert.deepEqual(texts('kite'), ['Lines are cotton', 'Opens at nine']); assert.equal(store.rawFile('repos/kite/plan.md'), '# Plan\n'); });
  w.a(() => assert.deepEqual(texts('boat'), ['Painted green']));
  // a change here, a removal there, an addition on both sides
  w.a(() => { change({ id: find('kite', 'Lines are cotton').id, action: 'edit', text: 'Lines are waxed cotton' }); remember({ text: 'The mascot is a heron', repo: 'kite' }); });
  w.b(() => { change({ id: find('kite', 'Opens at nine').id, action: 'forget' }); remember({ text: 'Tails are paper', repo: 'kite' }); });
  await w.a(() => sync()); await w.b(() => sync()); await w.a(() => sync());
  const want = ['Lines are waxed cotton', 'Tails are paper', 'The mascot is a heron'];
  w.a(() => assert.deepEqual(texts('kite'), want)); w.b(() => assert.deepEqual(texts('kite'), want));
  const r = await w.b(() => sync()); assert.equal(r.in, 0); assert.equal(r.sent, false);
});

test('the same memory changed on both computers keeps both and asks', async () => {
  const w = two();
  w.a(() => { store.createRepo({ name: 'Kite' }); remember({ text: 'Lines are cotton', repo: 'kite' }); });
  await w.a(() => sync(w.bare)); await w.b(() => sync(w.bare));
  w.a(() => change({ id: find('kite', 'Lines are cotton').id, action: 'edit', text: 'Lines are silk' }));
  w.b(() => change({ id: find('kite', 'Lines are cotton').id, action: 'edit', text: 'Lines are nylon' }));
  await w.a(() => sync()); const r = await w.b(() => sync()); assert.equal(r.clashes, 1);
  for (let i = 0; i < 3; i++) { await w.a(() => sync()); await w.b(() => sync()); }
  for (const s of [w.a, w.b]) s(() => { assert.deepEqual(texts('kite'), ['Lines are nylon', 'Lines are silk']); assert.equal(settleList().disputes.length, 1); });
  w.a(() => change({ id: find('kite', 'Lines are silk').id, action: 'settle' }));
  await w.a(() => sync()); await w.b(() => sync()); await w.a(() => sync());
  for (const s of [w.a, w.b]) s(() => { assert.deepEqual(texts('kite'), ['Lines are silk']); assert.equal(settleList().disputes.length, 0); });
});

test('a removed repo goes away, unless the other computer changed it', async () => {
  const w = two();
  w.a(() => { for (const n of ['Kite', 'Boat']) { store.createRepo({ name: n }); remember({ text: `${n} is painted green`, repo: n.toLowerCase() }); } });
  await w.a(() => sync(w.bare)); await w.b(() => sync(w.bare));
  w.b(() => remember({ text: 'The boat has two masts', repo: 'boat' }));
  w.a(() => store.write([{ op: 'droprepo', slug: 'kite' }, { op: 'droprepo', slug: 'boat' }]));
  await w.a(() => sync()); await w.b(() => sync()); await w.a(() => sync());
  for (const s of [w.a, w.b]) s(() => { assert.equal(store.repo('kite'), null); assert.ok(texts('boat').includes('The boat has two masts')); });
});

test('vault, inbox, chats, home folder and hand-pasted secrets never leave', async () => {
  const w = two(), key = 'sk_live_' + 'Zq8Rt2Lm9Xw4Vb7Nc3Kd';
  w.a(() => {
    store.createRepo({ name: 'Kite' }); remember({ text: 'Maybe the shop moves', repo: 'kite', src: 'guess' });
    store.write([{ op: 'file', repo: 'kite', file: { path: path.join(process.env.HOME, 'secret-plans', 'x.txt'), what: 'plans' } }, { op: 'file', repo: 'kite', file: { path: 'chat:abc-123', what: 'an old talk', type: 'chat' } }]);
    fs.appendFileSync(path.join(store.home(), 'repos/kite/context.md'), `\n- the key is ${key}\n`);
    fs.writeFileSync(path.join(store.home(), 'vault.json'), '{"PRIVATE_NAME":{}}');
  });
  await w.a(() => sync(w.bare));
  const all = git('--git-dir', w.bare, 'log', '-p', '--all');
  for (const bad of [key, 'PRIVATE_NAME', 'Maybe the shop moves', 'chat:abc-123', process.env.HOME + '/']) assert.ok(!all.includes(bad), bad.slice(0, 12));
});

test('three computers that write at random agree in the end, and nothing written is lost', async () => {
  const w = two(), homes = ['a', 'b', 'c'], wrote = new Set(), names = ['Kite', 'Boat', 'Lamp'];
  let seed = 7; const rnd = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  for (const h of homes) await w.on(h, () => { for (const n of names) if (!store.repo(n.toLowerCase())) store.createRepo({ name: n }); return sync(w.bare); });
  for (let i = 0; i < 36; i++) {
    const h = homes[rnd(3)], slug = names[rnd(3)].toLowerCase(), t = `Note number ${i} about the ${slug} is ${'abcdefghij'[rnd(10)]}${i}`;
    w.on(h, () => {
      const l = store.repo(slug).context.flatMap((g) => g.items);
      if (rnd(4) === 0 && l.length) { const m = l[rnd(l.length)]; store.write({ op: 'edit', repo: slug, id: m.id, patch: { text: t } }); }
      else store.write({ op: 'add', repo: slug, memory: { text: t } });
      wrote.add(t);
    });
    if (rnd(3) === 0) await w.on(h, () => sync());
  }
  for (let i = 0; i < 3; i++) for (const h of homes) await w.on(h, () => sync());
  const all = homes.map((h) => w.on(h, () => names.map((n) => texts(n.toLowerCase()))));
  assert.deepEqual(all[0], all[1]); assert.deepEqual(all[1], all[2]);
  const seen = new Set(all[0].flat()), hist = await Promise.all([...wrote].filter((t) => !seen.has(t)).map(async (t) => [t, (await findIn(w.root, t)).length]));
  for (const [t, n] of hist) assert.ok(n > 0, t); // replaced by an edit: still in the history
  for (const h of homes) { const r = await w.on(h, () => sync()); assert.equal(r.sent, false); }
});

test('unsafe addresses are refused before anything runs', async () => {
  const w = two();
  for (const bad of ['--upload-pack=touch x', 'ext::sh -c id', 'https://me:pass@example.com/x.git', 'nonsense', '']) await assert.rejects(w.a(() => sync(bad)), (e) => e.expected === true);
  const other = path.join(w.root, 'other'); git('clone', '-q', w.bare, other); fs.writeFileSync(path.join(other, 'main.py'), 'x'); git('-C', other, 'add', '-A'); git('-C', other, '-c', 'user.name=x', '-c', 'user.email=x@x', 'commit', '-qm', 'x'); git('-C', other, 'push', '-q', 'origin', 'HEAD');
  await assert.rejects(w.a(() => sync(w.bare)), /something else/);
});
