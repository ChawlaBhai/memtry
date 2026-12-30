// What a scan writes down about a folder. Every folder here is made up.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempHome, put, repo, git } from './help.mjs';

const HOME = tempHome(), at = (...p) => path.join(HOME, 'Projects', ...p);
const { draft, readme, liveLink, isSecretFile, SECRET_NOTE } = await import('../../src/scan/draft.mjs');
const { inspect, newest } = await import('../../src/scan/git.mjs');
const { factsOf, foldersOf } = await import('../../src/scan/apply.mjs');
const { Places } = await import('../../src/scan/places.mjs');
const make = (name, files) => { for (const [f, t] of Object.entries(files)) put(at(name, f), t); return at(name); };
const whats = (d) => Object.fromEntries([...d.files, ...d.media].map((f) => [path.basename(f.path), f.what]));

test('files with secrets are named as such and never opened or recommended', () => {
  for (const n of ['.env', '.env.local', '.env.rtf', 'credentials.json', 'google-credentials-prod.json', 'server.pem', 'deploy.key', 'service-account.json', 'my_service_account-1.json', 'id_ed25519']) assert.ok(isSecretFile(n), n);
  for (const n of ['environment.md', 'keyboard.json', 'monkey.png', 'credentials.md', 'package.json', '.envoy.yaml']) assert.ok(!isSecretFile(n), n);
  const d = draft([make('keys', { '.env': 'A=1', 'server.pem': 'x', '.env.example': 'A=', 'README.md': '# Keys\n\nA small app that opens doors.\n' })]);
  assert.deepEqual(d.files.filter((f) => /env|pem/.test(f.path)).map((f) => [path.basename(f.path), f.what, f.when]).sort(), [['.env', SECRET_NOTE.what, SECRET_NOTE.when], ['server.pem', SECRET_NOTE.what, SECRET_NOTE.when]]);
  assert.doesNotMatch(JSON.stringify(d), /Use it from here/);
});

test('a picture or a PDF is called something only when its name or folder says so', () => {
  const w = whats(draft([make('media', { 'video-covers/ep01-final.mp4': '', 'cover/monsoon-story.png': '', 'profile/Asha_Rao_Resume.pdf': '', 'out-files/Asha_Rao_Letter.pdf': '', 'pitchdeck/icon.svg': '', 'pitchdeck/Kite Pitch Deck.pdf': '', 'exam/nda-2026-maths.pdf': '', 'mocklinks/paper-list.pdf': '', 'pics/hero-night.png': '', 'screenshots/checkout.png': '', 'img/IMG_0042.JPG': '' })]));
  assert.equal(w['Asha_Rao_Resume.pdf'], 'CV (asha rao resume)'); assert.equal(w['Asha_Rao_Letter.pdf'], 'Document: asha rao letter'); assert.equal(w['Kite Pitch Deck.pdf'], 'Pitch deck (kite pitch deck)');
  assert.equal(w['icon.svg'], 'Icon (icon)'); assert.equal(w['monsoon-story.png'], 'Picture: monsoon story'); assert.match(w['hero-night.png'], /^Main banner/); assert.match(w['checkout.png'], /^Screenshot/);
  assert.equal(w['nda-2026-maths.pdf'], 'Document: nda 2026 maths'); assert.doesNotMatch(w['ep01-final.mp4'] ?? '', /banner/i); assert.equal(w['IMG_0042.JPG'], undefined);
  assert.doesNotMatch(JSON.stringify(w), /Photo of a person/);
});

test('what every template brings along is not worth a note', () => {
  const w = whats(draft([make('stock', { 'public/favicon.ico': '', 'public/favicon.svg': '', 'public/vite.svg': '', 'public/icons.svg': '', 'src/assets/react.svg': '', 'src/assets/hero.png': '', 'public/icon-192.png': '', 'fonts/inter.woff2': '', 'fonts/body.ttf': '', 'README.md': '# Stock\n\nCounts boxes in a small shop.\n', 'README.de.md': '# Stock\n', 'README.pt-BR.md': '# Stock\n', 'README.zh-TW.md': '# x', 'CODE_OF_CONDUCT.md': 'Be kind to each other.', 'requirements.txt': 'flask',
    'CLAUDE.md': '@AGENTS.md\n', 'AGENTS.md': '<!-- BEGIN:nextjs-agent-rules -->\n# This is not the framework you know, read the guide first\n<!-- END:nextjs-agent-rules -->\n' })]));
  assert.deepEqual(Object.keys(w), ['README.md']);
});

test('a row of link labels is not a description', () => {
  const r = readme('<p align="center"><a href="https://kite.example.org"><b>Open Kite</b></a> ·\n<a href="https://kite.example.org/s">Studio</a> ·\n<a href="https://x.example">the twin sister</a></p>\n\n**[See the site](https://kite.dev)** · **[Open the demo](https://kite.dev/?demo=1)**\n\nLive: https://kite.dev\n\n# Kite\n\nShows the whole price of a [hostel](https://h.example) bed before it asks for anything.\n');
  assert.deepEqual(r, { title: 'Kite', about: 'Shows the whole price of a hostel bed before it asks for anything.' });
});

test('the README of a part does not speak for the project', () => {
  const d = draft([make('shop', { 'package.json': '{"name":"shop","description":"Sells kites to small towns."}', 'widgets/README.md': '# Widgets\n\nPlain files, no build step at all here.\n' })], new Map(), ['shop']);
  assert.equal(d.about, 'Sells kites to small towns.'); assert.equal(whats(d)['README.md'], 'About its folder "widgets"');
});

test('the web address comes from a place that states it', () => {
  const ours = (u) => u.includes('kite');
  for (const t of ['A rebuild of https://other.example.net to learn from', 'See [the docs](https://docs.kite.dev)', '[Website](https://asha.dev)', 'Uses https://kite-map.dev for maps', '[![Live](https://img.shields.io/x)](https://github.com/asha/kite)']) assert.equal(liveLink(t, ours), '', t);
  for (const [t, u] of [['**Live:** https://paperbird.app/start', 'https://paperbird.app'], ['[See the site](https://kite.dev/x)', 'https://kite.dev'], ['<a href="https://kite.dev"><b>Open Kite</b></a>', 'https://kite.dev'], ['| Live | https://paperbird.app |', 'https://paperbird.app'], ['The site for Kite, plain files, no framework: https://kite.dev', 'https://kite.dev']]) assert.equal(liveLink(t, ours), u, t);
  const url = (name, files) => draft([make(name, files)], new Map(), [name]).url, readmeLink = '# K\n\nInspired by https://bird.example.net and live maps.\n';
  assert.equal(url('u1', { 'package.json': '{"homepage":"https://one.dev/"}', 'README.md': '[Live](https://two.dev)' }), 'https://one.dev');
  assert.equal(url('u2', { 'public/CNAME': 'kites.dev\n', 'README.md': readmeLink }), 'https://kites.dev');
  assert.equal(url('u3', { 'wrangler.jsonc': '{ // "routes": ["old.dev/*"]\n "routes": [{ "pattern": "pay.kites.dev", "custom_domain": true }] }' }), 'https://pay.kites.dev');
  assert.equal(url('u4', { 'vercel.json': '{"alias":["kites.app"]}' }), 'https://kites.app');
  assert.equal(url('u5', { 'README.md': readmeLink }), '');
});

test('a known code host is preferred to an odd remote', () => {
  const dir = repo(at('two-homes'), { remote: 'https://git.tool-mirror.example/a/b.git' }); assert.equal(inspect(dir).remote, 'https://git.tool-mirror.example/a/b');
  git(dir, 'remote', 'add', 'hub', 'git@github.com:asha/two-homes.git'); assert.equal(inspect(dir).remote, 'https://github.com/asha/two-homes');
});

const commit = (dir, when, msg) => { git(dir, 'add', '-A'); const d = `${when}T10:00:00Z`; process.env.GIT_COMMITTER_DATE = process.env.GIT_AUTHOR_DATE = d; git(dir, '-c', 'user.name=Asha', '-c', 'user.email=asha@example.org', '-c', 'commit.gpgsign=false', 'commit', '-q', '-m', msg); delete process.env.GIT_COMMITTER_DATE; delete process.env.GIT_AUTHOR_DATE; };
test('README and stack come from the newest worktree or branch', async () => {
  const dir = at('lamp'); fs.mkdirSync(dir, { recursive: true }); git(dir, 'init', '-q', '-b', 'main');
  put(path.join(dir, 'README.md'), '# Lamp\n\nThe old lamp made with plain pages.\n'); put(path.join(dir, 'package.json'), '{"dependencies":{"express":"1"}}'); commit(dir, '2026-01-01', 'a');
  assert.equal(await newest(dir, path.join(dir, '.git')), null, 'one branch: the folder is the newest');
  const wt = at('.wt', 'lamp-new'); git(dir, 'worktree', 'add', '-q', '-b', 'new', wt);
  put(path.join(wt, 'README.md'), '# Lamp\n\nThe new lamp dims by itself at night.\n'); put(path.join(wt, 'package.json'), '{"dependencies":{"svelte":"5"}}'); commit(wt, '2026-02-01', 'b');
  const read = async () => { const f = await newest(dir, path.join(dir, '.git')); return draft([dir], new Map(), ['lamp'], new Map(f ? [[dir, f]] : [])); };
  let d = await read(); assert.match(d.about, /dims by itself/); assert.ok(d.stack.includes('Svelte') && !d.stack.includes('Express'), d.stack.join());
  git(dir, 'worktree', 'remove', '--force', wt);
  d = await read(); assert.match(d.about, /dims by itself/, 'from a branch that is not checked out'); assert.ok(d.stack.includes('Svelte'));
  assert.equal(d.files.find((f) => f.path.endsWith('README.md')).path, path.join(dir, 'README.md'));
  put(path.join(dir, 'note.txt'), 'x'); commit(dir, '2026-03-01', 'c'); assert.equal(await newest(dir, path.join(dir, '.git')), null);
});

test('one folder under two names is one folder, and a dead one goes when a live one is known', () => {
  const real = make('tent', { 'a.txt': 'x' }), link = path.join(HOME, 'tent-link'); fs.symlinkSync(real, link);
  assert.deepEqual(foldersOf([link, real, at('nowhere')]), [real]); assert.deepEqual(foldersOf([at('nowhere')]), [at('nowhere')]);
  const d = draft([real], new Map([[link, 50], [at('nowhere'), 50], [path.join(real, 'a.txt'), 50]])); assert.ok(!d.files.some((f) => /Folder most/.test(f.what)));
  assert.equal(new Places(HOME).follow(at('tent', 'files')).lost, undefined, 'a folder that still stands is not called gone');
  assert.ok(factsOf({ name: 'Tent', paths: [real], gone: [], chats: [] }).every((f) => f.key !== 'gone'));
});
