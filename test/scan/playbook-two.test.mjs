// What a blind test of 2.4.0 found wrong with playbooks. Each of these failed before 2.4.1. All data invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { git, put, repo, snapshot, tempHome } from './help.mjs';
const HOME = tempHome(); process.env.MEMTRY_NO_VIEW = '1'; process.env.MEMTRY_NO_AUTOSYNC = '1';
const store = await import('../../src/store.mjs'), play = await import('../../src/playbook.mjs'), { briefing, check, look } = await import('../../src/brief.mjs');
const { change, remember, settleList } = await import('../../src/remember.mjs'), { recall } = await import('../../src/recall.mjs'), { bin, findIn } = await import('../engine/util.mjs');

const work = (n) => path.join(HOME, 'Work', n);
const commit = (d, day, msg = 'work') => { process.env.GIT_COMMITTER_DATE = `${day}T10:00:00Z`; git(d, 'add', '-A'); git(d, '-c', 'user.name=Asha', '-c', 'user.email=asha@example.org', '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', msg); delete process.env.GIT_COMMITTER_DATE; };
const level = (d) => { git(d, 'branch', '-M', 'main'); git(d, 'update-ref', 'refs/remotes/origin/main', 'main'); git(d, 'branch', '--set-upstream-to=origin/main', 'main'); };
/** A git project with these files. */
const make = (name, files, { remote = `https://github.com/asha/${name}.git`, day = '2026-12-10', dir = work(name) } = {}) => { fs.mkdirSync(dir, { recursive: true }); git(dir, 'init', '-q'); if (remote) git(dir, 'remote', 'add', 'origin', remote); for (const [f, t] of Object.entries(files)) put(path.join(dir, f), t); commit(dir, day); level(dir); return dir; };
const know = (slug, patch) => store.write({ op: 'repo', slug, patch: { name: slug[0].toUpperCase() + slug.slice(1), kind: 'project', about: '', ...patch } }, { by: 'scan', why: 'first look' });
const note = (slug, text, o = {}) => { store.write({ op: 'add', repo: slug, memory: { text, kind: 'fact', src: 'seen', by: 'codex', at: '2026-12-02', ...o } }, { by: 'codex', why: 'test' }); return store.repo(slug).context.flatMap((g) => g.items).find((m) => m.text === text); };
const again = (slug) => play.refresh(slug, { force: true });
const said = async (slug, key) => (await look(slug)).sections.find((s) => s.key === key).lines.map((l) => l.text).join('\n');
const cli = (args, env = {}) => { const e = { ...process.env, NO_COLOR: '1' }; for (const k of Object.keys(e)) if (/^(?:CLAUDE|CODEX_|CURSOR_|GEMINI_|OPENCODE|AGENT$)/.test(k)) delete e[k]; return spawnSync(process.execPath, [bin, ...args], { env: { ...e, ...env }, cwd: HOME, encoding: 'utf8' }); };

/* ---------- 1: the main folder decides ---------- */

const harbor = make('harbor', { 'package.json': JSON.stringify({ name: 'harbor', version: '3.1.0', scripts: { build: 'node build.mjs', test: 'node --test', deploy: 'wrangler deploy' } }), 'README.md': '# Harbor\n\n## Deploy\n\n```sh\nnpm run deploy\n```\n' });
const old = path.join(HOME, 'Downloads', 'Harbor Old'); put(path.join(old, 'package.json'), JSON.stringify({ name: 'harbor-old', version: '0.2.0', scripts: { build: 'gulp', start: 'python app.py' } }));
know('harbor', { paths: [old, harbor], remote: 'https://github.com/asha/harbor' });

test('a leftover folder never replaces or shrinks a playbook; without the main folder its lines stay, with their date', async () => {
  const a = await play.refresh('harbor', { force: true }), texts = (o) => o.lines.map((x) => `${x.id} ${x.text}`).sort();
  assert.ok(!a.lines.some((x) => /gulp|0\.2\.0/.test(x.text)));
  store.withLock(() => store.write({ op: 'doc', repo: 'harbor', name: 'playbook.md', text: store.readDoc('harbor', 'playbook.md').replace(/ t:\d{4}-\d\d-\d\d /g, ' t:2026-12-20 ') }, { by: 'scan', why: 'ten days ago' }));
  fs.renameSync(harbor, `${harbor}-away`);
  try {
    const b = await play.refresh('harbor', { force: true });
    assert.deepEqual(texts(b), texts(a)); assert.ok(b.lines.every((x) => x.at === '2026-12-20'), 'the dates stay');
    const t = (await briefing('harbor')).text; assert.match(t, /~\/Work\/harbor` is not here/); assert.match(t, /2026-12-20/); assert.ok(!/NOT TRUE ANY MORE/.test(t), t); assert.ok(!/just now/.test(t));
    assert.equal(recall({ prompt: 'how do I deploy harbor' }).items.length > 0, true);
  } finally { fs.renameSync(`${harbor}-away`, harbor); }
  const c = await play.refresh('harbor', { force: true }); assert.ok(c.lines.every((x) => x.at !== '2026-12-20'));
});
test('an old clone of the same repository adds nothing, and one that moved is followed', async () => {
  const clone = make('harbor', { 'package.json': JSON.stringify({ name: 'harbor', version: '1.0.0', scripts: { test: 'mocha' } }) }, { dir: path.join(HOME, 'Old', 'harbor'), day: '2026-01-02' });
  store.write({ op: 'repo', slug: 'harbor', patch: { paths: [clone, harbor] } }, { by: 'scan', why: 'x' });
  await again('harbor'); assert.ok(!(await said('harbor', 'commands')).includes('mocha')); assert.match(await said('harbor', 'work'), /Old\/harbor` is another clone.*older/);
  const there = work('harbor-moved'); fs.renameSync(harbor, there); store.write({ op: 'repo', slug: 'harbor', patch: { paths: [there] } }, { by: 'scan', why: 'x' });
  const b = await play.refresh('harbor', { force: true }); assert.ok(b.lines.every((x) => !x.text.includes('`~/Work/harbor`'))); assert.match(b.lines.map((x) => x.text).join('\n'), /harbor-moved/);
  fs.renameSync(there, harbor); store.write({ op: 'repo', slug: 'harbor', patch: { paths: [harbor] } }, { by: 'scan', why: 'x' }); await play.refresh('harbor', { force: true });
});
test('a branch that is behind its remote says so where the work begins', async () => {
  const d = make('buoy', { 'a.txt': 'x' }); know('buoy', { paths: [d] }); commit(d, '2026-12-11'); git(d, 'update-ref', 'refs/remotes/origin/main', 'main'); git(d, 'reset', '-q', '--hard', 'HEAD~1');
  assert.match(await said('buoy', 'work'), /1 behind origin\/main: pull first/);
});
test('one of two repositories gone: its lines stay, the other is read', async () => {
  const app = make('ferry', { 'package.json': JSON.stringify({ name: 'ferry', scripts: { test: 'node a.mjs' } }) }), site = make('ferry-site', { 'package.json': JSON.stringify({ name: 'ferry-site', scripts: { test: 'node b.mjs' } }) });
  know('ferry', { paths: [app, site] }); await play.refresh('ferry', { force: true });
  fs.renameSync(app, `${app}-x`); put(path.join(site, 'package.json'), JSON.stringify({ name: 'ferry-site', scripts: { test: 'node c.mjs' } }));
  try { await again('ferry'); const c = await said('ferry', 'commands'); assert.match(c, /a\.mjs/); assert.match(c, /c\.mjs/); assert.ok(!c.includes('b.mjs')); } finally { fs.renameSync(`${app}-x`, app); }
});

/* ---------- 8: unreadable is not missing ---------- */

test('a folder that may not be opened marks nothing untrue and changes nothing', { skip: process.getuid?.() === 0 || process.platform === 'win32' }, async () => {
  const n = note('harbor', 'The deploy notes are in ~/Work/harbor/README.md'), before = store.readDoc('harbor', 'playbook.md');
  fs.chmodSync(harbor, 0o000);
  try {
    assert.deepEqual(play.missing('see ~/Work/harbor/README.md'), []);
    const t = (await briefing('harbor')).text; assert.ok(!/NOT TRUE ANY MORE|is not on this computer/.test(t), t); assert.match(t, /can't be opened/); assert.ok(!/another computer/.test(t));
    assert.equal(store.readDoc('harbor', 'playbook.md'), before);
    assert.ok(recall({ prompt: 'how do I deploy harbor' }).text.includes('npm run deploy'));
  } finally { fs.chmodSync(harbor, 0o755); }
  change({ id: n.id, action: 'forget' });
});

/* ---------- 3: contradictions ---------- */

test('an older note about state loses against the project, and is offered for settling', async () => {
  const a = note('harbor', 'The code of Harbor is not pushed yet: ask before the first push'), b = note('harbor', 'Harbor 2.9.0 is live for everybody'), c = note('harbor', 'Harbor 3.1.0 is live since the weekend');
  store.write({ op: 'doc', repo: 'harbor', name: 'playbook.md', text: null }, { by: 'scan', why: 'as if never read' });
  const one = (await check()).find((r) => r.slug === 'harbor'), two = (await check('harbor'))[0]; assert.equal(one.score, two.score, 'the first look counts what the second does'); assert.ok(two.asks.some((x) => /which is right/.test(x)));
  const t = (await briefing('harbor')).text, line = (m) => t.split('\n').find((l) => l.includes(`[${m.id}`));
  assert.match(line(a), /OUT OF DATE/); assert.match(line(a), /on a remote/); assert.match(line(b), /3\.1\.0/); assert.match(line(b), /OUT OF DATE/); assert.ok(!/OUT OF DATE/.test(line(c)));
  const d = settleList().disputes.filter((x) => [a.id, b.id].includes(x.a.id)); assert.equal(d.length, 2); assert.match(d[0].b.id, /^p/);
  assert.match(recall({ prompt: 'is harbor pushed yet, the code of harbor' }).text, /OUT OF DATE/);
  change({ id: d.find((x) => x.a.id === a.id).b.id, action: 'settle' }); assert.equal(store.memory(a.id), null);
  change({ id: b.id, action: 'settle' }); assert.ok(store.memory(b.id));
  await briefing('harbor'); assert.equal(settleList().disputes.length, 0, 'answered once is answered');
  assert.ok(!/OUT OF DATE/.test((await briefing('harbor')).text));
  change({ id: b.id, action: 'forget' }); change({ id: c.id, action: 'forget' });
});
test('a version read from the code wins over an older line by hand', async () => {
  play.add({ repo: 'harbor', section: 'live', text: 'Version in the code: 2.0.0', by: 'codex' });
  assert.match(await said('harbor', 'live'), /3\.1\.0/); const t = (await briefing('harbor')).text; assert.match(t.split('\n').find((l) => l.includes('2.0.0')), /OUT OF DATE/);
  play.fix((await look('harbor')).book.lines.find((x) => x.text.includes('2.0.0')).id, 'forget');
});

/* ---------- 4 and the extra readings ---------- */

const SECRET = 'planted-word-' + 'not-to-be-seen-77';
const jetty = make('jetty', {
  '.gitignore': 'server/.shore-address\nstatic/jetty.apk\nnode_modules/\n*.log\nold.txt\n', 'package.json': JSON.stringify({ name: 'jetty-site', private: true, scripts: { build: 'node build.mjs' } }),
  'server/tools/go.sh': '#!/bin/bash\n# Puts this folder on the real address.\n# The database id and address stand in .shore-address (not in git).\n. ./.shore-address\nnpx wrangler deploy\n',
  'server/wrangler.toml': 'name = "jetty"\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "jetty"\ndatabase_id = "put-the-id-here"\nmigrations_dir = "migrations"\n[[r2_buckets]]\nbinding = "PICS"\nbucket_name = "jetty-pics"\n',
  'build.mjs': "// Builds the site into dist.\nif (!note) throw Error(`data/words.json has no words for version ${v}: say what is new`);\nif (!apk) throw Error('static/jetty.apk is missing: run \"npm run sync\"');\n",
  'tools/check.py': '#!/usr/bin/env python3\n"""Checks one text against its sources. Usage: python3 tools/check.py ID"""\n', 'mocks/make.py': '# Makes a mock paper from a plan file.\n', 'mocks/tools/verify.py': '"""\npython3 mocks/tools/verify.py <id> : the gate.\nSolves every question again.\n"""\n', 'mocks/one.py': 'x = 1\n',
  'app/build.gradle.kts': 'val keyFile = File(System.getProperty("user.home"), ".config/jetty/keystore.properties")\nandroid { defaultConfig { applicationId = "example.jetty"\n versionCode = 7\n versionName = "1.4" } }\n', 'gradlew': '#!/bin/sh\n',
  'README.md': '# Jetty\n\nA jetty site.\n\n## Putting it online\n\n1. Make a D1 database and a bucket; put the id into `server/wrangler.toml`.\n2. In `server/`: `npx wrangler secret put LINK_SECRET`.\n3. `npm run build && npx wrangler deploy`, then point the name at it.\n\n## Every day\n\n```sh\nnpm run build\n```\n\n## Accounts\n\n```sh\nnpx wrangler d1 create jetty   # prints the id\nopenssl rand -base64 48 | npx wrangler secret put ME_SECRET\n```\n',
});
put(path.join(jetty, 'server', '.shore-address'), `N=jetty-real\nD=${SECRET}\n`); put(path.join(jetty, 'static', 'jetty.apk'), SECRET); put(path.join(jetty, 'noise.log'), 'x'); put(path.join(jetty, 'old.txt'), SECRET); put(path.join(HOME, '.config', 'jetty', 'keystore.properties'), `storePassword=${SECRET}\n`);
know('jetty', { paths: [jetty] });

test('files that scripts need and git leaves out are named, never what is in them', async () => {
  const before = snapshot(jetty), w = await said('jetty', 'work'); assert.deepEqual(snapshot(jetty), before);
  assert.match(w, /`server\/\.shore-address`[^\n]*not in git[^\n]*go\.sh/i); assert.match(w, /database id and address stand in/); assert.match(await said('jetty', 'commands'), /static\/jetty\.apk` is not in git/); assert.ok(!/noise\.log|old\.txt/.test(w));
  assert.match(await said('jetty', 'secrets'), /`~\/\.config\/jetty\/keystore\.properties`[^\n]*only on the computer this was read on/);
  assert.deepEqual(await findIn(process.env.MEMTRY_HOME, SECRET), []); assert.ok(!(await briefing('jetty')).text.includes(SECRET)); assert.ok(!(await briefing('jetty')).text.includes('jetty-real'));
});
test('a file that a script needs and that is nowhere is said to be missing', async () => {
  fs.renameSync(path.join(jetty, 'server', '.shore-address'), path.join(HOME, 'kept'));
  try { await again('jetty'); assert.match(await said('jetty', 'work'), /\.shore-address`[^\n]*not on this computer/); assert.ok((await check('jetty'))[0].asks.some((a) => /\.shore-address/.test(a))); assert.ok(!(await check('jetty'))[0].asks.some((a) => /jetty\.apk/.test(a))); } finally { fs.renameSync(path.join(HOME, 'kept'), path.join(jetty, 'server', '.shore-address')); await again('jetty'); }
});
test('on another computer a file that was only on the first one is asked for', async () => {
  fs.renameSync(jetty, `${jetty}-x`); try { const r = (await check('jetty'))[0]; assert.equal(r.away, true); assert.ok(r.asks.some((a) => /\.shore-address.*keystore/.test(a)), r.asks.join()); const t = (await briefing('jetty')).text; assert.ok(!/NOT TRUE|can't be looked/.test(t)); } finally { fs.renameSync(`${jetty}-x`, jetty); }
});
test('setting up once and stand-ins in config are told apart from everyday work', async () => {
  const c = await said('jetty', 'commands'); assert.ok(!/secret put|d1 create|Make a D1/.test(c), c); assert.match(c, /npm run build/); assert.ok(!/step 3/.test(c));
  assert.match(await said('jetty', 'work'), /Set up once[^\n]*Putting it online/);
  const d = await said('jetty', 'data'); assert.match(d, /stand-in/); assert.ok(!/migrations apply/.test(d)); assert.match(d.split('\n').find((l) => l.includes('jetty-pics')), /make sure/); assert.match(await said('jetty', 'secrets'), /LINK_SECRET/);
});
test('read from the files: where the version is raised, what stops a build, and scripts with their first line', async () => {
  assert.match(await said('jetty', 'live'), /Version in the code: 1\.4 \(code 7\)[^\n]*raise it in app\/build\.gradle\.kts/i);
  const c = await said('jetty', 'commands'); assert.match(c, /stops when[^\n]*data\/words\.json has no words for version/); assert.match(c, /python3 tools\/check\.py[^\n]*Checks one text against its sources/); assert.match(c, /python3 mocks\/make\.py[^\n]*Makes a mock paper/); assert.match(c, /python3 mocks\/tools\/verify\.py[^\n]*the gate\. Solves every question again/); assert.ok(!c.includes('mocks/one.py')); assert.match(c, /go\.sh[^\n]*Puts this folder on the real address/);
});

/* ---------- 2: check ---------- */

test('check says what an agent would still have to ask, and never 100 while it would', async () => {
  const all = { work: 'Work in the main folder', live: 'Live at https://pier.example', switches: 'None', secrets: 'None', data: 'None', rules: 'Never touch prices', owner: 'None', support: 'Mail to Asha', now: 'Nothing open' };
  know('pier', { paths: [] }); for (const [section, text] of Object.entries(all)) play.add({ repo: 'pier', section, text }); play.add({ repo: 'pier', section: 'commands', text: 'Start: `npm start`' });
  const a = (await check('pier'))[0]; assert.ok(a.score < 90, a.score); assert.ok(a.asks.some((x) => /test/.test(x))); assert.ok(a.asks.some((x) => /put online|released/.test(x)));
  play.add({ repo: 'pier', section: 'commands', text: 'Test: `npm test`' }); play.add({ repo: 'pier', section: 'commands', text: 'Deploy: `npm run deploy`' });
  const b = (await check('pier'))[0]; assert.equal(b.score, 100); assert.deepEqual(b.asks, []);
  note('pier', 'Version 1.2 is live'); play.add({ repo: 'pier', section: 'live', text: 'Version in the code: 1.3' });
  assert.deepEqual((await check('pier'))[0], (await check('pier'))[0]);
  const out = cli(['check', 'pier']).stdout; assert.match(out, /known/i); assert.match(out, /not (?:a promise|tried)/i); assert.match((await briefing('pier')).text, /What is known: \d+ of 100/);
});

/* ---------- 6 and 7: rules ---------- */

test('rules that guard an action come with its commands, and nothing of rules, owner and support is dropped', async () => {
  note('harbor', 'Never run vercel --prod from the harbor folder', { kind: 'rule' }); note('you', 'Ask Asha before anything goes to production', { kind: 'rule' }); note('you', 'Use short sentences', { kind: 'rule' });
  play.add({ repo: 'harbor', section: 'owner', text: 'The database is deleted by Asha only' });
  for (const p of ['how do I deploy harbor', 'push and deploy harbor to production']) { const t = recall({ prompt: p }).text; assert.match(t, /npm run deploy/, p); assert.match(t, /Never run vercel --prod/, p); assert.match(t, /before anything goes to production/, p); }
  assert.ok(!recall({ prompt: 'how do I test harbor' }).text.includes('vercel --prod'));
  for (let i = 0; i < 40; i++) { play.add({ repo: 'harbor', section: 'support', text: `When case ${i} comes up, answer with letter number ${i} and add the long friendly closing that the team agreed on` }); note('harbor', `Never paint boat ${i} without the written yes of its owner, not even for a test`, { kind: 'rule' }); }
  const t = (await briefing('harbor', { max: 150 })).text; for (let i = 0; i < 40; i++) { assert.ok(t.includes(`When case ${i} `)); assert.ok(t.includes(`paint boat ${i} `)); }
  assert.match(t, /before anything goes to production/); assert.ok(!t.includes('Use short sentences')); assert.ok(t.indexOf('## Hard rules') < t.indexOf('## Commands'), 'rules stand before the commands they guard');
  assert.match(t, /memtry brief harbor --budget/);
});

/* ---------- 9: near names ---------- */

test('a word from the folder, the address or another name of a project is enough for a hint', () => {
  make('asha-yard', { 'a.txt': 'x' }); know('asha-lol', { name: 'Asha.lol', paths: [work('asha-yard')], remote: 'https://github.com/asha/asha-yard' });
  const r = cli(['brief', 'yard']); assert.notEqual(r.status, 0); assert.match(r.stderr, /Did you mean asha-lol/);
  assert.match(cli(['check', 'zzzz']).stderr, /repos lists them/);
});

/* ---------- who said it ---------- */

test('an agent that types memtry remember is not the person', () => {
  const by = (text) => store.repos().flatMap((r) => store.repo(r.slug).context.flatMap((g) => g.items)).find((m) => m.text === text), go = (text, more, env) => { const r = cli(['remember', text, '--repo', 'harbor', ...more], env); assert.equal(r.status, 0, r.stderr); return by(text); };
  let m = go('Boats are washed on Mondays', []); assert.deepEqual([m.by, m.src], ['you', 'said']);
  m = go('Ropes are kept in the blue shed', [], { CLAUDECODE: '1' }); assert.deepEqual([m.by, m.src], ['claude', 'seen']);
  m = go('Lamps are lit at six in winter', ['--src', 'said'], { CLAUDECODE: '1' }); assert.deepEqual([m.by, m.src], ['claude', 'said']);
  m = go('Oars are painted white and red', ['--agent', 'codex']); assert.deepEqual([m.by, m.src], ['codex', 'seen']);
  assert.notEqual(cli(['remember', 'Nets are mended by hand', '--repo', 'harbor', '--src', 'heard']).status, 0);
  cli(['remember', 'Signs: `node signs.mjs`', '--repo', 'harbor', '--section', 'commands'], { CLAUDECODE: '1' }); assert.equal(play.read('harbor').lines.find((x) => x.text.startsWith('Signs:')).by, 'claude');
  cli(['remember', 'Flags: `node flags.mjs`', '--repo', 'harbor', '--section', 'commands']); assert.equal(play.read('harbor').lines.find((x) => x.text.startsWith('Flags:')).by, 'you');
});

/* ---------- what a third blind test found, before 2.4.2 ---------- */

const quay = make('quay', {
  '.gitignore': 'papers/raw/*\n!papers/raw/keep/\n.vercel\nweb/gen/\nweb/list.gen.mjs\nweb/pages.json\ncontent/tools/cook_*\nstatic/\ncontent/raw/\nstore/\n', 'papers/raw/keep/a.txt': 'x', 'README.md': '# Quay\n\nThe notes in `content/tools/cook_list.tsv` tell more.\n',
  'package.json': JSON.stringify({ name: 'quay', private: true, scripts: { build: 'node web/pages.mjs', test: 'node --test' } }),
  'web/pages.mjs': "// Writes the pages.\nimport fs from 'node:fs';\nfs.mkdirSync('web/gen', { recursive: true }); fs.writeFileSync('web/list.gen.mjs', '1'); fs.writeFileSync('web/pages.json', '{}');\nconst l = fs.readdirSync('web/gen'), p = JSON.parse(fs.readFileSync('web/pages.json'));\n",
  'mocks/tools/publish.py': '"""Builds the folder that goes online."""\nimport os, glob, json\nR = os.getcwd(); RAW = f\'{R}/papers/raw/\'\nfor f in glob.glob(RAW + \'*.json\'): print(json.load(open(f)))\n',
  'mocks/tools/verify.py': '"""The gate for one mock."""\nimport sys\nprint(open(f\'papers/raw/{sys.argv[1]}.json\').read())\n',
  'tools/check.py': '"""Checks one text."""\nimport os\nT = os.path.join(\'content\', \'texts\')\nprint(os.listdir(T))\n', 'content/texts/a.json': '{}', 'tools/release.py': '"""Sends the store online."""\nimport os\nprint(os.listdir(\'store\'))\n',
  'app/build.gradle.kts': 'android { compileSdk = 36\n defaultConfig { applicationId = "example.quay"\n minSdk = 26\n versionCode = 1\n versionName = "1.4" }\n compileOptions { sourceCompatibility = JavaVersion.VERSION_17 } }\n', 'gradlew': '#!/bin/sh\n',
});
for (let i = 0; i < 5; i++) put(path.join(quay, 'papers', 'raw', `m${i}.json`), 'y'.repeat(1000)); for (let i = 0; i < 3; i++) put(path.join(quay, 'papers', 'raw', 'deep', `${i}.txt`), 'y'.repeat(1000)); put(path.join(quay, 'papers', 'raw', '.DS_Store'), 'x');
put(path.join(quay, 'store', 'a.bin'), 'z'); put(path.join(quay, 'web', 'gen', 'a.html'), 'x'); put(path.join(quay, 'web', 'list.gen.mjs'), '1'); put(path.join(quay, 'web', 'pages.json'), '{}'); put(path.join(quay, 'content', 'tools', 'cook_list.tsv'), 'x'); put(path.join(quay, 'content', 'tools', 'cook_build.py'), '"""Cooks."""\nopen("content/tools/cook_list.tsv").read()\nopen("content/raw/a").read()\n'); put(path.join(quay, 'content', 'raw', 'a'), 'x');
const IDS = ['prj_Planted' + 'Quay99', 'team_Planted' + 'Quay98']; put(path.join(quay, '.vercel', 'project.json'), JSON.stringify({ projectId: IDS[0], orgId: IDS[1], projectName: 'getquay' })); put(path.join(quay, 'static', '.vercel', 'project.json'), JSON.stringify({ projectId: IDS[0], projectName: 'quay-content' }));
put(path.join(HOME, '.local', 'bin', 'slowly'), '#!/usr/bin/env python3\n"""slowly <command...> : runs one big job at a time. More words."""\n', 0o755); put(path.join(HOME, '.local', 'bin', 'bigtool'), 'x'.repeat(10), 0o755);
know('quay', { paths: [quay] });

test('a folder that git leaves out and a release script reads is named, with its count and size', async () => {
  const w = await said('quay', 'work'), l = w.split('\n').find((x) => x.includes('`papers/raw`'));
  assert.match(l, /not in git/); assert.match(l, /publish\.py/); assert.match(l, /verify\.py/); assert.match(l, /8 files, 8 KB/); assert.ok(!/keep/.test(l)); assert.match(w, /`store`/);
});
test('what a build writes itself, or only odd scripts and papers name, is not asked for', async () => {
  const all = (await look('quay')).book.lines.map((x) => x.text).join('\n'); assert.ok(!/web\/gen|list\.gen|pages\.json|cook_|`content`|content\/raw/.test(all), all);
});
test('a needed folder that is not here lowers the check', async () => {
  const a = (await check('quay'))[0]; assert.ok(!a.asks.some((x) => /papers\/raw|store/.test(x)));
  fs.renameSync(path.join(quay, 'store'), path.join(HOME, 'store-kept'));
  try { await again('quay'); const b = (await check('quay'))[0]; assert.ok(b.asks.some((x) => /`store`/.test(x)), b.asks.join()); assert.ok(b.score < a.score); } finally { fs.renameSync(path.join(HOME, 'store-kept'), path.join(quay, 'store')); await again('quay'); }
  fs.renameSync(quay, `${quay}-x`); try { assert.ok((await check('quay'))[0].asks.some((x) => /papers\/raw/.test(x)), 'on another computer it is asked for'); } finally { fs.renameSync(`${quay}-x`, quay); }
});
test('the hosting link is named, never its ids, and a deploy line says that a fresh clone is linked first', async () => {
  const n = note('quay', "Quay is deployed with 'vercel deploy --prod --yes' after a push"), live = await said('quay', 'live');
  assert.match(live, /Vercel project getquay[^\n]*`vercel link --project getquay`/); assert.match(live, /quay-content/); for (const id of IDS) assert.deepEqual(await findIn(process.env.MEMTRY_HOME, id), []);
  const at = (t) => t.split('\n').find((l) => l.includes(n.id)); assert.match(at((await briefing('quay')).text), /fresh clone[^\n]*vercel link --project getquay/); assert.match(at(recall({ prompt: 'how do I deploy quay' }).text), /vercel link --project getquay/);
});
test('a program that only this computer has gets a remark, also when it is read elsewhere', async () => {
  const n = note('quay', "Quay's checks run with 'slowly npm test'"); await again('quay');
  let t = (await briefing('quay')).text; assert.match(t, /`slowly`[^\n]*only on[^\n]*runs one big job at a time/); assert.ok(!/bigtool/.test(t)); assert.match(t.split('\n').find((l) => l.includes(n.id)), /leave out `slowly`/);
  fs.renameSync(path.join(HOME, '.local', 'bin', 'slowly'), path.join(HOME, 'slowly-kept')); try { await again('quay'); t = (await briefing('quay')).text; assert.match(t, /`slowly`[^\n]*runs one big job/); } finally { fs.renameSync(path.join(HOME, 'slowly-kept'), path.join(HOME, '.local', 'bin', 'slowly')); }
});
test('a plan that a newer line says is done is asked about, others are not', async () => {
  const today = new Date(Date.now() - new Date().getTimezoneOffset() * 6e4).toISOString().slice(0, 10);
  const plan = play.add({ repo: 'quay', section: 'now', text: "Next: put 1.4 on Asha's own P30 by cable", by: 'codex' }).line, done = note('quay', "Quay 1.4 (own build) was installed over 1.0 on Asha's P30; not opened yet", { at: today });
  const other = play.add({ repo: 'quay', section: 'now', text: 'Then put 1.5 on the P30', by: 'codex' }).line, no = note('quay', 'Quay 1.5 is not installed on the P30 yet', { at: today }), old = note('quay', 'Next: release Quay 1.3 for everybody', { kind: 'task', at: today }), before = note('quay', 'Quay 1.3 was released for everybody on the site', { at: '2026-12-01' });
  await again('quay'); const t = (await briefing('quay')).text, line = (id) => t.split('\n').find((l) => l.includes(`[${id}`)); assert.match(line(plan.id), new RegExp(`may not fit with ${done.id}`)); for (const x of [other, old]) assert.ok(!/may not fit/.test(line(x.id)), line(x.id));
  const d = settleList().disputes.filter((x) => [x.a.id, x.b.id].includes(plan.id)); assert.equal(d.length, 1); change({ id: done.id, action: 'settle' }); assert.ok(!play.read('quay').lines.some((x) => x.id === plan.id)); assert.ok(store.memory(done.id));
  for (const x of [no, old, before]) change({ id: x.id, action: 'forget' });
});
test('"the name is not in the files" gives way when one note names it', async () => {
  const d = make('mole', { 'static/vercel.json': '{}' }); know('mole', { paths: [d] }); assert.match(await said('mole', 'live'), /name is not in the files/);
  note('mole', 'To put Mole live: vercel link --project mole-yard, then vercel deploy --prod'); await again('mole'); const l = await said('mole', 'live'); assert.match(l, /mole-yard/); assert.ok(!/name is not in the files/.test(l));
  note('mole', 'The old one was the Vercel project mole-old'); await again('mole'); assert.match(await said('mole', 'live'), /name is not in the files/);
});
test('recall: where a thing is added, who owns the work, and what a build needs', async () => {
  const add = (section, text) => play.add({ repo: 'quay', section, text }).line, where = add('data', "Models are in db/seed/list.sql, loaded with npm run seed. Ask Asha before anything goes live."), own = add('owner', "Pushing or deploying the gateway needs Asha's yes first; ask before changing it."), rule = note('quay', 'One job has one owner across the threads. Read who-does-what.md before any Quay work and message the owner', { kind: 'rule' });
  for (let i = 0; i < 9; i++) add('commands', `Gateway step ${i}: \`cd gateway && npm run step${i}\` starts the gateway with the model mock-${i}, the gateway model of the gateway for a try on this computer only`);
  const ids = (p) => recall({ prompt: p, repo: 'quay' }).items.map((x) => x.id); assert.ok(ids('add a model to the gateway').slice(0, 3).includes(where.id)); const who = ids('who owns gateway work'); assert.ok(who.slice(0, 4).includes(own.id)); assert.ok(who.slice(0, 5).includes(rule.id));
  const mine = note('you', "Asha decides alone what goes live in Quay, ask Asha first", { kind: 'rule' }), other = note('you', 'Asha decides alone what goes live in Mole, ask Asha first', { kind: 'rule' }), now = ids('who owns gateway work'); assert.ok(now.slice(0, 6).includes(mine.id)); assert.ok(!now.slice(0, 6).includes(other.id));
  const sdk = recall({ prompt: 'java and android sdk', repo: 'quay' }).text; assert.match(sdk, /Android SDK 36/); assert.match(sdk, /JDK 17/);
});
test('a program that is there, written with what it is told, is not called missing', async () => {
  const n = note('quay', 'Run big jobs as `~/.local/bin/slowly npm run build`'), m = note('quay', 'The old notes stood in `~/Work/no such folder`');
  const l = (id) => recall({ prompt: 'quay big jobs, old notes', repo: 'quay' }).text.split('\n').find((x) => x.includes(id)) ?? '';
  assert.ok(l(n.id)); assert.doesNotMatch(l(n.id), /is not on this computer/); assert.match(l(m.id), /is not on this computer/);
});
