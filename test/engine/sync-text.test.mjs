// Text a person wrote between the memories travels too, and two computers come to rest.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fresh, src, bin, base } from './util.mjs';

const store = await import(src('store.mjs')), R = await import(src('remember.mjs')), md = await import(src('md.mjs')), { sync } = await import(src('sync.mjs')), { mask } = await import(src('text.mjs'));
let n = 0;
const remote = () => { const r = path.join(base, `r${++n}.git`); spawnSync('git', ['init', '-q', '--bare', r]); return r; };
const use = (h) => { process.env.MEMTRY_HOME = h; };
const file = (h, name = 'context.md') => path.join(h, 'repos/kite', name), text = (h, name) => fs.readFileSync(file(h, name), 'utf8');
const pair = async () => { const r = remote(), a = fresh(); store.open(); store.createRepo({ name: 'Kite' }); R.remember({ text: 'Tails are paper', repo: 'kite' }); R.remember({ text: 'Never fly at night', repo: 'kite' }); await sync(r); const b = fresh(); store.open(); await sync(r); return { r, a, b }; };
const gist = (h) => md.gist(md.parse(mask(text(h)), 'kite', 'm'));
/** Bring both in step, then three rounds in which nothing may move. */
const settle = async ({ r, a, b }) => {
  for (const h of [a, b, a]) { use(h); await sync(r); }
  for (let i = 0; i < 3; i++) for (const h of [b, a]) { use(h); const x = await sync(r); assert.deepEqual([x.in, x.clashes, x.sent, x.both], [0, 0, false, []], `round ${i + 1}`); }
  assert.equal(gist(a), gist(b));
};

test('paragraphs, headings, code and nested bullets reach the other computer', { timeout: 60_000 }, async () => {
  const p = await pair();
  fs.appendFileSync(file(p.a), '\nWritten on A,\nin two lines.\n\n## Ideas\n\n### Empty one\n\n```js\nconst a = 1;\n\nconst b = 2;\n```\n\n- outer thought\n  - inner one\n  - inner two\n');
  fs.appendFileSync(file(p.b), '\nWritten on B.\n\n1. first\n2. second\n');
  await settle(p);
  for (const h of [p.a, p.b]) { const t = text(h); for (const x of ['Written on A,\nin two lines.', 'Written on B.', '1. first\n2. second', '## Ideas', '### Empty one', 'const a = 1;\n\nconst b = 2;', '\n  - inner one\n  - inner two']) assert.ok(t.includes(x), x); }
  use(p.b); const it = store.repo('kite').context.flatMap((g) => g.items).find((m) => m.text.startsWith('outer')); R.change({ id: it.id, action: 'confirm' }); assert.match(text(p.b), /- outer thought <!--[^\n]*-->\n  - inner one\n  - inner two/, 'a change that leaves the words alone leaves the shape alone');
  await settle(p); assert.match(text(p.a), /\n  - inner two/);
});

test('a paragraph changed or taken out on one side changes there too; changed on both, both stay and the file is named', { timeout: 60_000 }, async () => {
  const p = await pair();
  fs.appendFileSync(file(p.a), '\nThe first plan.\n\nA line to remove.\n'); await settle(p);
  fs.writeFileSync(file(p.b), text(p.b).replace('The first plan.', 'The second plan.').replace('A line to remove.\n', '')); await settle(p);
  assert.match(text(p.a), /The second plan\./); assert.doesNotMatch(text(p.a), /first plan|to remove/);
  fs.writeFileSync(file(p.a), text(p.a).replace('The second plan.', 'Plan of A.')); fs.writeFileSync(file(p.b), text(p.b).replace('The second plan.', 'Plan of B.'));
  use(p.a); await sync(p.r); use(p.b); const x = await sync(p.r); assert.deepEqual(x.both, ['kite/context.md']); await settle(p);
  for (const h of [p.a, p.b]) { assert.match(text(h), /Plan of A\./); assert.match(text(h), /Plan of B\./); }
  fs.writeFileSync(file(p.a), text(p.a).replace('Plan of A.', 'Plan of A2.')); fs.writeFileSync(file(p.b), text(p.b).replace('Plan of A.', 'Plan of A3.'));
  use(p.a); await sync(p.r); use(p.b); const r = spawnSync(process.execPath, [bin, 'sync'], { encoding: 'utf8', env: process.env }); assert.match(r.stdout, /kite[\\/]context\.md: both computers changed it/, r.stderr);
});

test('odd files come to rest as well', { timeout: 80_000 }, async () => {
  const p = await pair();
  fs.writeFileSync(file(p.a), `---\ntags: a\n---\n\n${text(p.a).replace(/\n/g, '\r\n')}\r\nCR LF text.\r\n`);
  fs.writeFileSync(file(p.b), `${text(p.b)}\n<!-- a note\n\nto myself -->\n\nlazy\n\n\`\`\`\nnever closed\n`);
  fs.writeFileSync(path.join(p.a, 'repos/kite/plan.md'), '# Plan\n\nA\n'); fs.writeFileSync(path.join(p.b, 'repos/kite/plan.md'), '# Plan\n\nB\n');
  await settle(p); for (const h of [p.a, p.b]) for (const x of ['tags: a', 'CR LF text.', '<!-- a note', 'never closed', 'Tails are paper', 'Never fly at night']) assert.ok(text(h).includes(x), x);
  use(p.a); assert.equal(store.repo('kite').docs.length, 2); R.remember({ text: 'Frames are bamboo', repo: 'kite' }); await settle(p); use(p.b); assert.ok(store.repo('kite').context.flatMap((g) => g.items).some((m) => m.text === 'Frames are bamboo'));
});

test('a secret typed by hand stays on its computer, and that does not keep the two busy', { timeout: 60_000 }, async () => {
  const p = await pair(), k = ['ghp', 'a8Kd72Ls0qPz5Vn3Xc9Bm1Rt6Yw4Ue8Io2Hg'].join('_');
  fs.appendFileSync(file(p.a), `\nThe key is ${k} here.\n`); fs.appendFileSync(file(p.b), '\nOther words.\n'); await settle(p);
  assert.ok(text(p.a).includes(k)); assert.ok(!text(p.b).includes(k)); assert.match(text(p.b), /hidden/); assert.match(text(p.a), /Other words/);
});

test('random editing on both sides always settles and loses no line that nobody removed', { timeout: 90_000 }, async () => {
  let s = 7; const rnd = (k) => (s = (s * 1103515245 + 12345) & 0x7fffffff) % k, p = await pair(), alive = new Set(); let c = 0;
  for (let round = 0; round < 6; round++) {
    const removed = new Set(), before = [p.a, p.b].map((h) => text(h));
    [p.a, p.b].forEach((h, side) => {
      let t = text(h);
      for (let i = 0; i < 3; i++) {
        const w = `w${++c}q`, blocks = t.split('\n\n'), at = 1 + rnd(blocks.length), kind = rnd(6);
        if (kind === 5) { const k = blocks.findIndex((x) => /^w\d+q para$/.test(x.trim())); if (k > 0) { removed.add(blocks[k].trim()); blocks.splice(k, 1); } } else { blocks.splice(at, 0, [`${w} para`, `## ${w} head`, `- ${w} bullet`, `- ${w} top\n  - ${w} sub`, `${w} para`][kind]); alive.add(w); }
        t = blocks.join('\n\n');
      }
      fs.writeFileSync(file(h), t.endsWith('\n') ? t : `${t}\n`); assert.ok(side < 2 && before.length);
    });
    for (const x of removed) alive.delete(x.split(' ')[0]);
    await settle(p); const t = text(p.a); for (const w of alive) assert.ok(t.includes(w), `round ${round}: ${w}`);
  }
});

test('file notes, note files and gutted text count as a loss too', { timeout: 60_000 }, async () => {
  const p = await pair(); use(p.a);
  for (let i = 0; i < 4; i++) { R.remember({ file: `/tmp/kite-${i}.png`, text: `Picture ${i}`, repo: 'kite' }); fs.writeFileSync(path.join(p.a, `repos/kite/note${i}.md`), `# Note ${i}\n\n${'Long words about kites. '.repeat(40)}\n`); }
  await settle(p);
  const tryAll = async (break_, want) => { fs.cpSync(path.join(p.b, 'repos'), path.join(p.b, 'keep'), { recursive: true }); break_(); use(p.b); await assert.rejects(sync(p.r), (e) => e.code === 'mass' && want.test(e.message), String(want)); fs.rmSync(path.join(p.b, 'repos'), { recursive: true }); fs.renameSync(path.join(p.b, 'keep'), path.join(p.b, 'repos')); };
  await tryAll(() => fs.writeFileSync(file(p.b, 'highlights.md'), '# Where things are\n'), /file notes/);
  await tryAll(() => { for (let i = 0; i < 4; i++) fs.rmSync(file(p.b, `note${i}.md`)); }, /4 of the 4 notes/);
  await tryAll(() => { for (let i = 0; i < 4; i++) fs.writeFileSync(file(p.b, `note${i}.md`), '# N\n'); }, /notes/);
  await settle(p);
});
