// Chats of an invented person: what may be written down from them, and in which project.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempHome, put, lines, repo } from './help.mjs';

const HOME = tempHome(), p = (...x) => path.join(HOME, 'Projects', ...x);
const { scan, apply } = await import('../../src/scan/index.mjs');
const { offers } = await import('../../src/offers.mjs');
const { count } = await import('../../src/repeated.mjs');
const { isOrdinary, isJoined } = await import('../../src/scan/names.mjs');
const store = await import('../../src/store.mjs');
const O = await import('../../src/onboard.mjs');

const at = (d, m = 0) => new Date(Date.UTC(2026, 5, d, 10, m)).toISOString();
fs.writeFileSync(path.join(HOME, '.gitconfig'), '[user]\n\tname = Asha\n\temail = asha@example.org\n');
for (const n of ['paperbird', 'lantern', 'of-us', 'jobsniper', 'desk']) { repo(p(n), { commits: 4, remote: `https://github.com/asha/${n}.git` }); put(p(n, 'README.md'), `# ${n}\n\nThe folder of ${n}, made for a test run.\n`); }
put(p('paperbird', '.env'), 'X=1'); put(p('paperbird', 'service-account.json'), '{}');
let n = 0;
const chat = (name, cwd, said, title) => put(path.join(HOME, '.claude/projects/-x', `${name}.jsonl`), lines(...(title ? [{ type: 'custom-title', customTitle: title }] : []), ...said.map(([text, d, m]) => ({ type: 'user', uuid: `u${n++}`, cwd, timestamp: at(d, m ?? n % 50), message: { role: 'user', content: text } }))));
const post = 'I saw this post and liked how it is written, read it and tell me what you think of the way it is built up. ' + 'We learned a lot in our first year of selling lamps to small towns and it was not easy. '.repeat(8) + 'Always bet on people who never gave up. Never hire a person who has not failed at something.';
chat('one', p('paperbird'), [
  ['Paperbird should always show the whole price first', 1], ['My number is +91 98765 00000 and my mail is asha.rao@kite.dev, put them on the Paperbird contact page', 2],
  ['For Paperbird this password u change to Mango@4821 because the old one was shared', 3], ['The staging login for Paperbird is on paper, the password:\nLantana#77q\nand never use it on the live one', 4], [post, 5], ['Never use a carousel on the Paperbird home page', 6],
], 'Contact page for +91 98765 00000 and asha.rao@kite.dev');
chat('two', p('paperbird'), [['all of us want the list of birds to be shorter because it scrolls too long', 7], ['some of us are on old phones, so keep the pictures of paperbird small', 20]]);
chat('three', p('of-us'), [['make the first screen calm, we only want two buttons on it', 3], ['the second button is too loud, make it grey please', 4], ['and the letters should be bigger for my mother', 5]]);
chat('five', p('jobsniper'), [['send this mail to the design office in Goa, I like it like this. ' + 'I have worked for six years on small products that people use every day and I would love to do the same with you. '.repeat(7) + 'One of them is Paperbird. The salary I ask for is on the last page.', 9]]);
chat('four', p('desk'), [
  ['For jobsniper apply to the three design jobs in Pune because they pay well, and never tell my boss', 8, 1], ['lantern needs a warmer yellow because the blue one looked cold', 8, 2], ['paperbird needs a map of the hostels on the first page because people ask for it', 8, 3],
  ['jobsniper must always use the short resume for small companies', 8, 4], ['write down what this desk folder is for, so that I remember it later on', 8, 5]]);
const used = (cwd, file, d, m) => ({ type: 'assistant', uuid: `a${n++}`, cwd, timestamp: at(d, m), message: { content: [{ type: 'tool_use', name: 'Edit', input: { file_path: file } }] } });
fs.appendFileSync(path.join(HOME, '.claude/projects/-x/four.jsonl'), lines(used(p('desk'), p('desk', 'a.md'), 8, 6), ...[7, 8, 9].map((m) => used(p('desk'), p('desk', 'b', 'c.md'), 8, m))));

let r;
const of = (name) => r.projects.find((x) => path.basename(x.paths[0]) === name);
const text = (x) => JSON.stringify([x.quotes, x.excerpts]);

test('no phone number, email address or loosely worded password in anything a scan writes', async () => {
  r = await scan({ now: Date.UTC(2026, 6, 1) });
  const all = JSON.stringify(r); for (const v of ['98765', 'asha.rao', 'Mango@4821', 'Lantana#77q']) assert.ok(!all.includes(v), v);
  const bird = of('paperbird'); assert.match(bird.chats.find((c) => c.id === 'one').title, /^Contact page for \[hidden: phone\] and \[hidden: email\]$/); assert.match(text(bird), /\[hidden: phone\]/);
  assert.ok(!JSON.stringify(r.said.map((c) => c.title)).includes('98765'));
  await apply(r); const brain = JSON.stringify([store.repos(), ...store.repos().map((x) => store.repo(x.slug)), store.jsonl('queue.jsonl').read()]);
  for (const v of ['98765', 'asha.rao', 'Mango@4821', 'Lantana#77q']) assert.ok(!brain.includes(v), v);
});

test('files with secrets are noted as closed and stay out of the packets', () => {
  const slug = store.repos().find((x) => x.paths.includes(p('paperbird'))).slug, f = store.repo(slug).files.filter((x) => /\.env$|service-account/.test(x.path));
  assert.equal(f.length, 2); assert.ok(f.every((x) => x.what === 'Holds secrets, do not open'));
  assert.ok(store.jsonl('queue.jsonl').read().every((q) => !q.files.some((x) => /\.env|service-account/.test(x.path))));
});

test('a rule is offered from a short typed message, not from a long or pasted one', () => {
  const o = offers(r, r.projects.map((x) => x.slug), 20).map((x) => x.text).join('\n');
  assert.match(o, /carousel/); assert.doesNotMatch(o, /never gave up|not failed/);
  const said = [1, 2, 3].map((i) => ({ agent: 'claude', id: `c${i}`, lines: [{ at: at(i), text: 'Always bet on people who never gave up', repo: null, short: false }] })); assert.equal(count(said).length, 0);
  assert.equal(count(said.map((c) => ({ ...c, lines: c.lines.map((l) => ({ ...l, short: true })) }))).length, 1);
});

test('a project with an everyday name is matched by its folder only', () => {
  for (const x of ['Of us', 'of-us', 'My work', 'the app']) assert.ok(isOrdinary(x), x);
  for (const x of ['Paperbird', 'job hunt', 'Kite', 'ofus', 'FindMyFace']) assert.ok(!isOrdinary(x), x); assert.ok(isJoined('FindMyFace') && !isJoined('Paperbird'));
  const us = of('of-us'); assert.deepEqual(us.chats.map((c) => c.id), ['three']); assert.equal(us.messages, 3);
});

test('in a shared folder, a message that names another project goes there', () => {
  assert.match(text(of('jobsniper')), /design jobs in Pune/); for (const x of ['desk', 'paperbird', 'lantern']) if (of(x)) assert.doesNotMatch(text(of(x)), /design jobs|short resume/, x);
  assert.match(text(of('jobsniper')), /design office in Goa/, 'one mention far down in a long mail does not move it'); assert.doesNotMatch(text(of('paperbird')), /design office/);
  assert.match(text(of('lantern')), /warmer yellow/); assert.match(text(of('desk')), /desk folder/);
});

test('a second scan puts right what an older one got wrong', async () => {
  const mine = store.repos().find((x) => x.paths.includes(p('paperbird'))), env = store.repo(mine.slug).files.find((x) => x.path.endsWith('.env'));
  const link = path.join(HOME, 'bird'); fs.symlinkSync(p('paperbird'), link);
  store.write([{ op: 'file', repo: mine.slug, file: { ...env, what: 'Settings and keys. The values were not read', when: 'Something needs a key. Use it from here, never copy it out' } },
    { op: 'file', repo: mine.slug, file: { path: p('paperbird', 'x.png'), what: 'Main banner (x) (guessed from its name)', when: 'x', type: 'media' } }, { op: 'repo', slug: mine.slug, patch: { paths: [link, p('gone-bird'), p('paperbird')] } }], { by: 'scan', why: 'as before' });
  await apply(await scan({ now: Date.UTC(2026, 6, 1) }));
  const now = store.repo(mine.slug); assert.deepEqual(now.paths, [p('paperbird')]); assert.equal(now.files.find((x) => x.path === env.path).what, 'Holds secrets, do not open'); assert.ok(!now.files.some((x) => /guessed/.test(x.what)));
  assert.equal((await apply(await scan({ now: Date.UTC(2026, 6, 1) }))).commit, null);
});

test('two projects an older scan had put together come apart again', async () => {
  const mine = store.repos().find((x) => x.paths.includes(p('paperbird'))), other = store.repos().find((x) => x.paths.includes(p('lantern')));
  store.write([{ op: 'repo', slug: other.slug, patch: { paths: [], remote: '' } }, { op: 'repo', slug: mine.slug, patch: { paths: [p('paperbird'), p('lantern')] } }], { by: 'scan', why: 'as before' });
  await apply(await scan({ now: Date.UTC(2026, 6, 1) }));
  const holding = (name) => store.repos().filter((x) => x.paths.includes(p(name)));
  assert.equal(holding('paperbird').length, 1); assert.equal(holding('lantern').length, 1);
  assert.notEqual(holding('paperbird')[0].slug, holding('lantern')[0].slug);
});
