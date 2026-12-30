// A project an agent names belongs to the folder it works in, so that the next agent there finds it. Through the real server.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fresh, src, bin, base } from './util.mjs';

const store = await import(src('store.mjs')), { coreBlock } = await import(src('recall.mjs')), now = await import(src('now.mjs'));
let n = 0;
const folder = (name, git = true, home = path.join(base, `h${++n}`)) => { const d = path.join(home, name); fs.mkdirSync(git ? path.join(d, '.git') : d, { recursive: true }); return d; };
/** Tool calls of one agent in a folder; `home` is the person's home folder. → the answers' texts */
function agent(cwd, calls, { home = path.join(base, 'home'), name = 'claude-code' } = {}) {
  fs.mkdirSync(home, { recursive: true });
  const msgs = [{ method: 'initialize', params: { protocolVersion: '2025-06-18', capabilities: {}, clientInfo: { name, version: '1' } } }, ...calls.map(([tool, args]) => ({ method: 'tools/call', params: { name: tool, arguments: args } }))].map((m, id) => JSON.stringify({ jsonrpc: '2.0', id, ...m }));
  const { CLAUDE_PROJECT_DIR, ...env } = process.env, r = spawnSync(process.execPath, [bin, 'mcp'], { cwd, input: `${msgs.join('\n')}\n`, encoding: 'utf8', env: { ...env, HOME: home, USERPROFILE: home } });
  return r.stdout.trim().split('\n').map((l) => JSON.parse(l)).filter((m) => m.id > 0).map((m) => m.result.content[0].text);
}
const real = (l) => l.map((p) => fs.realpathSync(store.expand(p)));

test('a new project named by an agent is tied to its folder, and the next agent there gets its rules and its baton', () => {
  fresh(); store.open(); const d = folder('reed');
  now.said({ cwd: d, text: 'The parser is half done', by: 'codex' }); // before the brain knew the project
  now.heard({ session: 's1', agent: 'codex', cwd: d, prompt: 'Build the parser for reed files' });
  const [a, b] = agent(d, [['remember', { text: 'Reed files are always UTF-8', kind: 'rule', src: 'said', repo: 'reed' }], ['remember', { text: 'Lexer is done, parser is next', kind: 'state', src: 'seen', repo: 'reed' }]]);
  assert.match(a, /Saved in reed/); assert.match(b, /Noted how far reed/);
  assert.deepEqual(real(store.repo('reed').paths), [fs.realpathSync(d)]);
  const t = coreBlock({ cwd: d, agent: 'cursor', session: 'x', quiet: true }).text;
  for (const x of [/always UTF-8/, /Lexer is done/, /Build the parser/]) assert.match(t, x);
  assert.equal(JSON.parse(fs.readFileSync(path.join(store.home(), 'state/now/reed/said.json'), 'utf8')).length, 2, 'what was said before is still there');
  assert.deepEqual(fs.readdirSync(path.join(store.home(), 'state/now')).filter((k) => k[0] === '+'), []);
});

test('a project that has no folder yet gets one, also from a subfolder, by a state note, or without git', () => {
  fresh(); store.open(); store.createRepo({ name: 'Reed App' }); const d = folder('reed-app'), sub = path.join(d, 'src'); fs.mkdirSync(sub);
  agent(sub, [['remember', { text: 'Halfway there', kind: 'state', src: 'seen', repo: 'Reed App' }]]);
  assert.deepEqual(real(store.repo('reed-app').paths), [fs.realpathSync(d)]); assert.match(coreBlock({ cwd: d, quiet: true }).text, /Halfway there/);
  const p = folder('lantern', false); agent(p, [['remember', { text: 'Lamps are paper', src: 'said', repo: 'lantern' }]]);
  assert.match(coreBlock({ cwd: p, quiet: true }).text, /Lamps are paper/);
  const other = folder('reed-app'); agent(other, [['remember', { text: 'Tabs are spaces', src: 'said', repo: 'reed-app' }]]);
  assert.equal(store.repo('reed-app').paths.length, 1, 'a second folder of that name changes nothing');
});

test('never tied to another name, the home folder, a folder of projects, or a folder that has a project', () => {
  fresh(); store.open();
  const d = folder('kite'); agent(d, [['remember', { text: 'Reeds are green', src: 'said', repo: 'reed' }]]); assert.deepEqual(store.repo('reed').paths, []);
  const home = path.join(base, 'mira'); fs.mkdirSync(path.join(home, '.git'), { recursive: true });
  agent(home, [['remember', { text: 'Mira likes tea', src: 'said', repo: 'mira' }]], { home }); assert.deepEqual(store.repo('mira').paths, []);
  const many = folder('work'); for (const x of ['a', 'b']) fs.mkdirSync(path.join(many, x, '.git'), { recursive: true });
  agent(many, [['remember', { text: 'Work is fun', src: 'said', repo: 'work' }]]); assert.deepEqual(store.repo('work').paths, []);
  const own = folder('tide'); store.createRepo({ name: 'Ocean', paths: [own] }); agent(own, [['remember', { text: 'Tides turn twice', src: 'said', repo: 'tide' }]]); assert.deepEqual(store.repo('tide').paths, []);
});
