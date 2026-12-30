// The playbook: read from a project's own files, kept beside what people wrote, handed over in one answer. All data invented.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { git, lines, put, repo, snapshot, tempHome } from './help.mjs';
const HOME = tempHome(); process.env.MEMTRY_NO_VIEW = '1'; process.env.MEMTRY_NO_AUTOSYNC = '1';
const store = await import('../../src/store.mjs'), play = await import('../../src/playbook.mjs'), file = await import('../../src/playfile.mjs'), { briefing, check, look, gaps, page } = await import('../../src/brief.mjs');
const { remember, change, mergeRepos, turned } = await import('../../src/remember.mjs'), { recall, repoAt } = await import('../../src/recall.mjs'), history = await import('../../src/history.mjs'), { did } = await import('../../src/ran.mjs'), { spawnSync } = await import('node:child_process'), { bin, findIn } = await import('../engine/util.mjs'), onboard = await import('../../src/onboard.mjs');
const who = ['-c', 'user.name=Asha', '-c', 'user.email=asha@example.org', '-c', 'commit.gpgsign=false'];

// Put together here so that no scanner of repositories takes them for real ones
const PLANTED = { remote: 'ghp_' + 'Q7rTz2LmXv9KcB4nWd8SfH3jPy6EaU1gZo5R', env: 'sk_live_' + '9fKq2LmZx7VbN4cRt8WyHd3P', wrangler: 'AKIA' + 'Q3ZT7LMX9KCB4NWD', readme: 'xoxb-' + '918273645546-918273645547-aZbYcXdWeVfUgThSiRjQkPlO', sample: 'whsec_' + 'k3J9dLq7ZxT2vBn8WmR4yHc6PfS1aGe5', gradle: 'hunter2-Kites-Fly-91', script: 'npm_' + 'a8Kd92LmQz7VxB3nRt6WyHc5PfJ1sGe4UoXi', plain: 'plain-word-in-dotenv-7781' };
const kite = path.join(HOME, 'Work', 'kite');
repo(kite, { remote: `https://asha:${PLANTED.remote}@github.com/asha/kite.git` });
put(path.join(kite, 'package.json'), JSON.stringify({ name: 'kite', version: '1.4.0', scripts: { build: 'node build.mjs', test: 'node --test', 'test:pay': 'node test/pay.mjs', deploy: `NPM_TOKEN=${PLANTED.script} wrangler deploy` }, dependencies: {} }));
put(path.join(kite, 'README.md'), `# Kite\n\nBooks kite lessons.\n\n## Test\n\n\`\`\`sh\nnpm test\nnpm run test:pay   # needs the pay server\n\`\`\`\n\n## Deploy\n\n\`\`\`sh\ncurl -H "Authorization: Bearer ${PLANTED.readme}" https://example.org\ncd server && npx wrangler deploy\n\`\`\`\n\nNever set \`PAY_FAKE\` in production. A new column goes into \`src/schema.js\`. \`node tools/backup.mjs\` copies the live database.\n\n## A refund\n\nAsha does it.\n`);
put(path.join(kite, 'app', 'src', 'main', 'java', 'example', 'kite', 'data', 'Store.kt'), 'class Helper(c: Context) : SQLiteOpenHelper(c, "kite.db", null, 3)\n');
put(path.join(kite, 'CLAUDE.md'), '# Rules\n\n- Never change prices without asking Asha.\n- Always run `npm test` before a deploy.\n');
put(path.join(kite, 'server', 'wrangler.toml'), `name = "kite-api"\nmain = "src/index.js"\nroutes = [{ pattern = "api.kite.example/*", zone_name = "kite.example" }]\n\n[vars]\nPAY_LIVE = "false"\nAWS_KEY = "${PLANTED.wrangler}"\n\n[[d1_databases]]\nbinding = "DB"\ndatabase_name = "kite-db"\ndatabase_id = "11111111-2222-4333-8444-555555555555"\n`);
put(path.join(kite, '.vercel', 'project.json'), JSON.stringify({ projectId: 'prj_abc', orgId: 'team_x', projectName: 'kite-site' }));
put(path.join(kite, 'migrations', '0001_start.sql'), 'create table a(b);'); put(path.join(kite, 'migrations', '0002_lessons.sql'), 'create table c(d);');
put(path.join(kite, 'src', 'config.ts'), `// Sell lessons for money.\nexport const PAY_ON = false;\nexport const MAX_LESSONS = 12;\nexport const API_SECRET = '${PLANTED.env}';\n`);
put(path.join(kite, '.env'), `STRIPE_KEY=${PLANTED.env}\nHIDDEN_WORD=${PLANTED.plain}\n`); put(path.join(kite, '.env.local'), `HIDDEN_WORD=${PLANTED.plain}\n`);
put(path.join(kite, '.env.example'), `STRIPE_KEY=\nSTRIPE_WEBHOOK_SECRET=${PLANTED.sample}\n`);
put(path.join(kite, 'app', 'build.gradle.kts'), `android {\n  defaultConfig {\n    applicationId = "example.kite"\n    versionCode = 14\n    versionName = "1.4.0"\n  }\n  signingConfigs { create("release") { storeFile = file("/keys/kite.jks"); storePassword = "${PLANTED.gradle}" } }\n}\n`);
put(path.join(kite, 'gradlew'), '#!/bin/sh\n', 0o755); put(path.join(kite, 'settings.gradle.kts'), 'include(":app")\n');
put(path.join(kite, 'SUPPORT.md'), '# Support\n\n## Refund a lesson\n\nOpen the pay page.\n');
git(kite, 'add', '-f', 'package.json', 'README.md', 'CLAUDE.md', 'src', 'migrations', 'server', 'app', 'gradlew', 'settings.gradle.kts', 'SUPPORT.md'); process.env.GIT_COMMITTER_DATE = '2026-12-01T10:00:00Z'; git(kite, ...who, 'commit', '-qm', 'Lessons can be booked'); delete process.env.GIT_COMMITTER_DATE;
git(kite, 'branch', '-M', 'main'); git(kite, 'update-ref', 'refs/remotes/origin/main', 'HEAD~1'); git(kite, 'branch', '--set-upstream-to=origin/main', 'main');
const tree = path.join(HOME, 'Work', 'kite-next'); git(kite, 'worktree', 'add', '-q', '-b', 'next', tree); fs.writeFileSync(path.join(tree, 'new.txt'), '1'); git(tree, 'add', '.'); git(tree, '-c', 'user.name=Asha', '-c', 'user.email=asha@example.org', 'commit', '-qm', 'A new sail');
store.write([{ op: 'repo', slug: 'kite', patch: { name: 'Kite', kind: 'project', about: 'Books kite lessons.', paths: [kite] } }, { op: 'repo', slug: 'lamp', patch: { name: 'Lamp', kind: 'project', about: 'A lamp shop.', paths: [] } }], { by: 'scan', why: 'first look' });

const text = () => store.readDoc('kite', 'playbook.md'), sec = async (k) => (await look('kite')).sections.find((s) => s.key === k), said = async (k) => (await sec(k)).lines.map((l) => l.text).join('\n');

test('the scan fills every section that files can fill, and changes nothing in the project', async () => {
  const before = snapshot(path.join(HOME, 'Work')), b = await play.refresh('kite');
  assert.deepEqual(snapshot(path.join(HOME, 'Work')), before);
  assert.ok(b.lines.length > 15);
  const work = await said('work'); assert.match(work, /kite-next/); assert.match(work, /`next`/); assert.match(work, /`main`/); assert.match(work, /github\.com\/asha\/kite/); assert.match(work, /1 not pushed against origin\/main/); assert.match(await said('now'), /2 commits are on no remote/);
  const cmds = await said('commands'); for (const c of ['npm test', 'npm run test:pay', 'npm run build', 'npm run deploy', 'wrangler deploy', 'gradlew']) assert.ok(cmds.includes(c), `${c}\n${cmds}`);
  const live = await said('live'); assert.match(live, /kite-api/); assert.match(live, /kite-site/); assert.match(live, /1\.4\.0/);
  const sw = await said('switches'); assert.match(sw, /PAY_ON/); assert.match(sw, /PAY_LIVE/); assert.match(sw, /false/);
  const data = await said('data'); assert.match(data, /0002_lessons/); assert.match(data, /kite-db/); assert.match(data, /kite\.db/); assert.match(data, /tools\/backup\.mjs/); assert.match(await said('rules'), /Never set `PAY_FAKE`/); assert.match(await said('rules'), /new column goes into `src\/schema\.js`/); assert.match(await said('support'), /README\.md explains: A refund/);
  assert.match(await said('secrets'), /API_SECRET/); assert.match(await said('secrets'), /~\/Work\/kite\/\.env/); assert.match(await said('rules'), /Never change prices/); assert.match(await said('support'), /Refund a lesson/);
});
test('planted secrets are nowhere: not in the playbook, the brief, the history or any other file of the brain', async () => {
  const all = [text(), (await briefing('kite')).text, JSON.stringify(await check('kite')), JSON.stringify(await page('kite', { fresh: true }))].join('\n');
  for (const [k, v] of Object.entries(PLANTED)) { assert.ok(!all.includes(v), `${k} is in an answer`); assert.deepEqual(await findIn(process.env.MEMTRY_HOME, v), [], k); }
  assert.ok(!all.includes('HIDDEN_WORD'), 'a .env file was opened');
});
test('a .env file is never opened', async () => {
  const opened = [], orig = { readFileSync: fs.readFileSync, openSync: fs.openSync };
  for (const f of Object.keys(orig)) fs[f] = (p, ...a) => { opened.push(String(p)); return orig[f](p, ...a); };
  const { syncBuiltinESMExports } = await import('node:module'); syncBuiltinESMExports();
  try { await play.refresh('kite', { force: true }); } finally { Object.assign(fs, orig); syncBuiltinESMExports(); }
  assert.ok(opened.some((p) => p.endsWith('package.json')), 'the watch works'); assert.deepEqual(opened.filter((p) => /\.env(\.local)?$/.test(p)), []);
});
test('plain Markdown with ten fixed sections, and the same after reading it back', () => {
  const t = text(); assert.deepEqual([...t.matchAll(/^## (.+)$/gm)].map((m) => m[1]), file.SECTIONS.map((s) => s.title));
  assert.match(t, /^- .+ <!-- p:p[a-f0-9]{7} t:\d{4}-\d\d-\d\d by:scan .*from:\S+ -->$/m); assert.equal(file.print(file.parse(t, 'kite'), 'Kite'), t);
});
test('a line by hand wins over the scan, and stays', async () => {
  const r = remember({ repo: 'kite', section: 'commands', text: 'Deploy: `./ship.sh` in the main folder, never wrangler by hand', src: 'said', by: 'you' });
  assert.equal(r.status, 'playbook'); await play.refresh('kite', { force: true });
  const l = (await sec('commands')).lines; assert.equal(l[0].text, r.memory.text); assert.equal(l[0].by, 'you');
  const again = remember({ repo: 'kite', section: 'commands', text: 'Deploy: `./ship.sh --all` in the main folder', src: 'said', by: 'codex' });
  assert.equal(again.others[0].id, r.memory.id); assert.ok(!text().includes('never wrangler by hand'));
});
test('a line changed in an editor belongs to the person from then on', async () => {
  const p = path.join(process.env.MEMTRY_HOME, 'repos', 'kite', 'playbook.md'), l = (await sec('live')).lines.find((x) => /kite-site/.test(x.text));
  fs.writeFileSync(p, fs.readFileSync(p, 'utf8').replace(l.text, 'Vercel project: `kite-shop`, moved in May')); store.brainIndex(); await play.refresh('kite', { force: true });
  const now = (await sec('live')).lines; assert.ok(now.some((x) => x.text.includes('kite-shop') && x.by === 'you')); assert.ok(!now.some((x) => x.text.includes('kite-site')));
});
test('a scan line that was taken out stays out, and undo brings it back', async () => {
  const l = (await sec('support')).lines.find((x) => x.by === 'scan'), r = change({ id: l.id, action: 'forget', by: 'you' }); assert.equal(r.status, 'ok');
  await play.refresh('kite', { force: true }); assert.ok(!text().includes(`p:${l.id} `));
  const log = await history.log({ repo: 'kite' }); await history.undo(log.find((c) => /taken out/.test(c.why)).id); assert.ok(text().includes(`p:${l.id} `));
});
test('a line whose folder or branch is gone is marked, one whose project moved on is read again', async () => {
  const a = remember({ repo: 'kite', section: 'data', text: `Backups: in ~/Backups/kite`, src: 'said', by: 'you' }).memory, b = remember({ repo: 'kite', section: 'now', text: 'Payment work is on branch `pay-v2`', src: 'said', by: 'you' }).memory;
  const t = (await briefing('kite')).text; for (const x of [a, b]) assert.ok(new RegExp(`NOT TRUE ANY MORE: [^\\n]*${x.id}`).test(t), x.text);
  const c = (await check('kite'))[0]; assert.equal(c.sections.find((s) => s.key === 'data').whole, false);
  for (const x of [a, b]) change({ id: x.id, action: 'forget', by: 'you' });
  put(path.join(kite, 'package.json'), JSON.stringify({ name: 'kite', version: '1.5.0', scripts: { build: 'node build.mjs', deploy: 'x' } })); fs.utimesSync(path.join(kite, 'package.json'), new Date(Date.now() + 5000), new Date(Date.now() + 5000));
  const from = `${kite.replace(HOME, '~')}/package.json`; assert.deepEqual(play.doubt({ by: 'scan', sec: 'live', text: 'Version 1.4.0', from, at: '2099-01-01' }, { read: new Date().toISOString(), heads: {} }, [kite]), { moved: true });
  put(path.join(tree, 'package.json'), JSON.stringify({ name: 'kite', version: '1.6.0', scripts: { fly: 'node fly.mjs' } })); git(tree, 'add', '.'); git(tree, ...who, 'commit', '-qm', 'Fly');
  assert.match(await said('commands'), /npm run NAME`: fly/); assert.ok(!(await said('commands')).includes('test:pay` in `' + kite));
});
test('one brief holds the lot, says what is missing, and a session only gets a pointer', async () => {
  remember({ repo: 'kite', text: 'Kite never sells lessons to children alone.', kind: 'rule', src: 'said', by: 'you' }); remember({ repo: 'kite', text: 'We decided Kite keeps no card numbers, because Asha wants no audits.', kind: 'decision', src: 'said', by: 'you' }); remember({ repo: 'kite', text: 'Add a wind forecast to Kite', kind: 'task', src: 'said', by: 'you' });
  const b = await briefing('kite'); for (const x of ['## Working copy', '## Commands', 'children alone', 'no card numbers', 'wind forecast', 'What is known']) assert.ok(b.text.includes(x), x);
  assert.ok(b.tokens < 8000); const empty = await briefing('lamp'); assert.match(empty.text, /Nothing is known yet about: working copy, commands/);
  const open = spawnSync(process.execPath, [bin, 'hook', 'session-start', '--claude'], { input: JSON.stringify({ session_id: 'open', cwd: kite }), encoding: 'utf8', env: process.env }).stdout; assert.match(open, /show:\\?"brief/); assert.ok(!open.includes('npm run build')); assert.ok(open.length < 6000);
});
test('check gives the same number twice, and more when a gap is filled', async () => {
  const a = (await check('lamp'))[0], b = (await check('lamp'))[0]; assert.deepEqual(a, b); assert.equal(a.score, 0);
  remember({ repo: 'lamp', section: 'owner', text: 'None: nothing needs the owner', src: 'said', by: 'you' }); assert.equal((await check('lamp'))[0].score, 6); assert.equal((await check()).length, 2);
});
test('how do I ...: the commands come first, from the project that was named', () => {
  remember({ repo: 'lamp', section: 'commands', text: 'Build: `make lamp`', src: 'said', by: 'you' });
  const a = recall({ prompt: 'how do I deploy kite?', event: 'recall', quiet: true }); assert.match(a.text, /ship\.sh --all/); assert.ok(!a.text.includes('make lamp'));
  assert.match(recall({ prompt: 'how do I build Lamp', event: 'recall', quiet: true }).text, /make lamp/);
});
test('notes that name a folder that is gone do not crowd out the rest', () => {
  for (let i = 0; i < 4; i++) remember({ repo: 'lamp', text: `The lamp shade drawings number ${i} are in ~/Gone/shade-${i}.`, src: 'seen', by: 'codex' });
  remember({ repo: 'lamp', text: 'Lamp shade drawings are kept in the blue binder.', src: 'said', by: 'you' });
  const t = recall({ prompt: 'where are the lamp shade drawings', repo: 'lamp', event: 'recall', quiet: true }).text; assert.match(t, /blue binder/); assert.ok(!/Gone\/shade-\d+(?![^\n]*not (?:there|on this computer))/.test(t), t);
});
test('a decision filed elsewhere that ends a rule is noticed and asked about', () => {
  const rule = remember({ repo: 'lamp', text: 'Lamp has no internet permission.', kind: 'rule', src: 'said', by: 'you' }).memory;
  const r = remember({ repo: 'you', text: 'Lamp gets the internet permission, only to fetch its own updates.', kind: 'decision', src: 'said', by: 'you' });
  assert.ok([r.memory?.id, ...(r.close ?? []).map((x) => x.id), ...(r.others ?? []).map((x) => x.id)].length > 1, JSON.stringify(r)); assert.match(JSON.stringify(r), new RegExp(rule.id)); assert.ok(store.memory(rule.id), 'the rule is still there');
  const quiet = remember({ repo: 'kite', text: 'We decided Kite prints its tickets on yellow paper.', kind: 'decision', src: 'said', by: 'you' }); assert.equal(quiet.status, 'saved'); assert.ok(!quiet.ask);
  assert.ok(turned('no internet permission', 'the internet permission is used for updates')); assert.ok(!turned('the shop is open late', 'the shop has open shelves'));
});
test('two projects made one: lines by hand come along', () => {
  store.write([{ op: 'repo', slug: 'lamp-two', patch: { name: 'Lamp two', kind: 'project', paths: [] } }], { by: 'you', why: 'x' }); remember({ repo: 'lamp-two', section: 'support', text: 'Refunds: Asha answers them herself', src: 'said', by: 'you' });
  mergeRepos('lamp-two', 'lamp'); assert.match(store.readDoc('lamp', 'playbook.md'), /Asha answers them herself/);
});
test('sync: two computers, a line each, both stay', () => {
  const base = file.print(file.parse('', 'x'), 'X'), one = (t, id) => { const o = file.parse(base, 'x'); o.lines.push({ id, sec: 'live', text: t, by: 'you', at: '2026-12-30', from: '' }); return file.print(o, 'X'); };
  const m = file.merge(base, one('Here', 'paaaaaa'), one('There', 'pbbbbbb'), 'x', 'X'); assert.match(m, /Here/); assert.match(m, /There/);
});
test('a brain without playbooks keeps every note when they are made', async () => {
  const c = () => fs.readFileSync(path.join(process.env.MEMTRY_HOME, 'repos', 'lamp', 'context.md'), 'utf8'), before = c(); await look('lamp'); await check(); assert.equal(c(), before);
  assert.equal(JSON.parse(fs.readFileSync(path.join(process.env.MEMTRY_HOME, 'repos', 'lamp', 'repo.json'), 'utf8')).name, 'Lamp');
});

/* ---------- what was really run ---------- */
test('did: only what surely ended well', () => {
  const k = (c) => did(c, kite).map((x) => x.label);
  assert.deepEqual(k('npm test && git push origin main'), ['Last push']); assert.deepEqual(k('~/.local/bin/heavy npx vercel deploy --prod --yes 2>&1'), ['Last deploy']); assert.deepEqual(k('cd server && npx wrangler d1 migrations apply kite-db --remote'), ['Last migration']); assert.deepEqual(k('npm version patch'), ['Version raised']);
  for (const c of ['git push | tail -2', 'git push || true', 'git push & ', 'git push; echo ok', 'git push --dry-run', 'git push origin --delete old', 'npx wrangler d1 migrations apply kite-db --local', 'echo "git push"', 'cat <<X\ngit push\nX', 'vercel deploy', 'wrangler deploy --dry-run', 'grep deploy README.md']) assert.deepEqual(k(c), [], c);
  assert.deepEqual(k('set -euo pipefail; git push | tail -1; echo ok'), ['Last push']); assert.equal(did(`cd ${tree} && git push`, '/')[0].dir, tree);
});
const ask = (id, command, more = {}) => ({ type: 'assistant', cwd: kite, timestamp: '2026-12-30T10:00:00Z', message: { role: 'assistant', content: [{ type: 'tool_use', id, name: 'Bash', input: { command, ...more } }] } });
const answer = (id, o = {}) => ({ type: 'user', cwd: kite, timestamp: '2026-12-30T10:01:00Z', message: { role: 'user', content: [{ type: 'tool_result', tool_use_id: id, content: 'x', is_error: !!o.is_error }] }, toolUseResult: o.is_error ? 'Error: Exit code 1' : { stdout: 'x', stderr: '', interrupted: false, ...o } });
test('session end: a deploy that was run is written down, one that failed is not', async () => {
  const chat = path.join(HOME, '.claude', 'projects', 'k', 's1.jsonl');
  put(chat, lines(ask('a', 'git push origin main'), answer('a'), ask('b', 'vercel --prod'), answer('b', { is_error: true }), ask('c', `CLOUDFLARE_API_TOKEN=${PLANTED.script} npx wrangler deploy`), answer('c'), ask('d', 'npm publish', { run_in_background: true }), answer('d', { backgroundTaskId: 'x' })));
  const r = spawnSync(process.execPath, [bin, 'hook', 'session-end', '--claude'], { input: JSON.stringify({ session_id: 's1', transcript_path: chat, cwd: kite }), encoding: 'utf8', env: process.env }); assert.equal(r.status, 0);
  const t = text(); assert.match(t, /Last push: `git push origin main`/); assert.match(t, /Last deploy: `npx wrangler deploy`/); assert.ok(!t.includes('vercel --prod`') && !t.includes('npm publish')); assert.ok(!t.includes(PLANTED.script));
  const n = t.split('Last push').length; await play.refresh('kite', { force: true }); assert.equal(text().split('Last push').length, n); assert.equal(repoAt(tree), 'kite');
});

test('onboarding asks for the empty sections', async () => {
  assert.ok(gaps('lamp').some((s) => s.key === 'live')); await onboard.fill([{ repo: 'lamp', key: 'lamp', name: 'Lamp', score: 5, paths: [], gone: [], facts: [], files: [], chats: [], quotes: [], excerpts: [] }]);
  const p = (await onboard.next({ by: 'codex' })); assert.match(p.text, /\(live\) What is live right now/); assert.ok(!p.text.includes('(owner) '));
  const d = (await onboard.done({ id: p.id, by: 'codex', summary: 'A shop.' })); assert.match(d.text, /How does a new version of Lamp go out[\s\S]*section "commands"/);
});
test('the terminal: brief, check, remember --section', async () => {
  const run = (...a) => spawnSync(process.execPath, [bin, ...a], { encoding: 'utf8', env: process.env, cwd: tree });
  assert.match(run('brief').stdout, /^# Kite/); assert.match(run('brief', 'lamp').stdout, /# Lamp/); assert.match(run('check').stdout, /Kite/); assert.match(run('check', 'lamp').stdout, /of 100/); assert.equal(JSON.parse(run('check', '--json').stdout).length, 2);
  assert.match(run('remember', 'Undo: `git revert`', '--repo', 'lamp', '--section', 'live').stdout, /playbook, under Live/); assert.notEqual(run('remember', 'x y z', '--repo', 'lamp', '--section', 'nonsense').status, 0);
});
test('MCP: one answer for a project, and a line saved into a section', async () => {
  const { connection } = await import('../../src/mcp.mjs'), out = [], c = connection({ send: (m) => out.push(m), cwd: kite, agent: 'codex' }), call = async (name, args) => { await c({ jsonrpc: '2.0', id: out.length + 1, method: 'tools/call', params: { name, arguments: args } }); return out.at(-1).result.content[0].text; };
  assert.match(await call('brain', { show: 'brief' }), /# Kite[\s\S]*## Commands/); assert.match(await call('brain', { show: 'brief', name: 'Lamp' }), /# Lamp/); assert.match(await call('remember', { text: 'Rollback: `wrangler rollback`', src: 'seen', repo: 'Kite', section: 'live' }), /playbook of kite, under Live/);
});
