import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { tempHome, put, snapshot } from './help.mjs';

const HOME = tempHome(), h = (...p) => path.join(HOME, ...p);
const C = await import('../../src/connect/index.mjs');
const { AGENTS } = await import('../../src/connect/agents.mjs');
put(h('.memtry/app/bin/memtry.mjs'), '// copy');
const mac = process.platform === 'darwin';
const clean = () => { for (const n of fs.readdirSync(HOME)) if (n !== '.memtry') fs.rmSync(h(n), { recursive: true, force: true }); fs.rmSync(h('.memtry/connect'), { recursive: true, force: true }); };
const all = AGENTS.map((a) => a.id);

function fill() {
  put(h('.claude.json'), '{"numStartups":5,"projects":{"/a b":{"x":[1,2]}},"mcpServers":{"rea":{"type":"stdio","command":"rea","args":[],"env":{}}}}', 0o600);
  put(h('.claude/settings.json'), '{\n  "model": "opus",\n  "hooks": {\n    "SessionStart": [\n      {\n        "hooks": [\n          {\n            "type": "command",\n            "command": "echo hi"\n          }\n        ]\n      }\n    ]\n  }\n}\n', 0o644);
  put(h('.claude/CLAUDE.md'), '# Mine\r\n\r\n- Be kind.\r\n');
  put(h('.codex/config.toml'), 'model = "x"\n\n[mcp_servers.a]\ncommand = "b"\n\n[projects."/x y"]\ntrust_level = "trusted"\n', 0o600);
  put(h('.codex/AGENTS.md'), '# Codex notes');
  put(h('.gemini/settings.json'), '{ "theme": "x" }'); put(h('.gemini/GEMINI.md'), 'Hi\n\n'); put(h('.gemini/config/mcp_config.json'), '');
  fs.mkdirSync(h('.gemini/antigravity'), { recursive: true });
  put(h('.config/opencode/opencode.jsonc'), '{\n  // my models\n  "model": "a/b", // best\n  "mcp": {\n    "x": { "type": "local", "command": ["y"] },\n  },\n}\n');
  put(h('.config/zed/settings.json'), '// Zed settings\n//\n{\n\t"theme": "One Dark",\n}\n');
  put(h('.cursor/mcp.json'), '\ufeff{\r\n  "mcpServers": {}\r\n}\r\n');
  put(h('.kiro/settings/mcp.json'), '{"mcpServers":{}}');
  put(h('.hermes/config.yaml'), 'model:\n  default: x # y\nhooks: {}\nlist:\n- a\n- b\n', 0o600);
  put(h('.copilot/config.json'), '{}'); put(h('.config/devin/config.json'), '{}');
  fs.mkdirSync(h('.cline/data/settings'), { recursive: true });
  put(h(mac ? 'Library/Application Support/Claude/claude_desktop_config.json' : '.config/Claude/claude_desktop_config.json'), '{\n    "globalShortcut": ""\n}');
}

test('every agent: connect, again, disconnect', () => {
  clean(); fill();
  const before = snapshot(HOME);
  for (const a of C.agents()) { assert.equal(a.installed, true, a.id); assert.equal(a.connected, false, a.id); }
  assert.deepEqual(snapshot(HOME), before, 'looking changes nothing');
  for (const id of all) { const p = C.plan(id); assert.ok(p.changes.length, id); }
  assert.deepEqual(snapshot(HOME), before, 'planning changes nothing');
  for (const id of all) { const r = C.connect(id); assert.ok(r.changed.length, id); assert.deepEqual(r.notes, [], id); }
  const after = snapshot(HOME);
  for (const a of C.agents()) { assert.equal(a.connected, true, a.id); for (const [k, v] of Object.entries(a.parts)) assert.notEqual(v, false, `${a.id} ${k}`); }
  for (const id of all) { const r = C.connect(id); assert.deepEqual(r.changed, [], id); assert.match(C.plan(id).text, /already/); }
  assert.deepEqual(snapshot(HOME), after, 'the second run changes nothing');
  assert.ok(C.check().every((c) => c.ok), JSON.stringify(C.check()));
  assert.match(after['.config/opencode/opencode.jsonc'], /my models[\s\S]*best/);
  assert.equal(after['.config/opencode/AGENTS.md'], undefined, 'must not hide CLAUDE.md');
  assert.equal((after['.gemini/GEMINI.md'].match(/memtry:start/g)).length, 1, 'shared file, one block');
  assert.ok(after['.claude/settings.json'].includes('echo hi'));
  for (const f of ['.claude.json', '.claude/settings.json', '.cursor/hooks.json', '.codex/hooks.json', '.gemini/config/hooks.json']) JSON.parse(after[f].replace(/^\d+ /, ''));
  for (const id of all) C.disconnect(id);
  assert.deepEqual(snapshot(HOME), before, 'everything is back, byte for byte');
  assert.deepEqual(fs.readdirSync(h('.memtry/connect/backups')), []);
});

test('disconnect in any order, and only what is no longer shared', () => {
  clean(); fill(); const before = snapshot(HOME);
  for (const id of all) C.connect(id);
  C.disconnect('gemini'); assert.match(fs.readFileSync(h('.gemini/GEMINI.md'), 'utf8'), /memtry:start/);
  for (const id of [...all].reverse()) C.disconnect(id);
  assert.deepEqual(snapshot(HOME), before);
});

test('changes made by others in between are kept', () => {
  clean(); fill();
  for (const id of ['claude', 'codex', 'zed', 'opencode', 'hermes']) C.connect(id);
  const edit = (f, fn) => fs.writeFileSync(h(f), fn(fs.readFileSync(h(f), 'utf8')));
  edit('.claude.json', (t) => t.replace('"numStartups":5', '"numStartups":6'));
  edit('.claude/CLAUDE.md', (t) => t + '- New rule.\r\n');
  edit('.codex/config.toml', (t) => t + '\n[new]\na = 1\n');
  edit('.config/zed/settings.json', (t) => t.replace('One Dark', 'Ayu'));
  edit('.hermes/config.yaml', (t) => t + 'extra: 1\n');
  for (const id of ['claude', 'codex', 'zed', 'opencode', 'hermes']) C.disconnect(id);
  const s = snapshot(HOME);
  assert.equal(s['.claude.json'], '600 {"numStartups":6,"projects":{"/a b":{"x":[1,2]}},"mcpServers":{"rea":{"type":"stdio","command":"rea","args":[],"env":{}}}}');
  assert.equal(s['.claude/CLAUDE.md'].slice(4), '# Mine\r\n\r\n- Be kind.\r\n- New rule.\r\n');
  assert.equal(s['.codex/config.toml'].slice(4), 'model = "x"\n\n[mcp_servers.a]\ncommand = "b"\n\n[projects."/x y"]\ntrust_level = "trusted"\n\n[new]\na = 1\n');
  assert.equal(s['.config/zed/settings.json'].slice(4), '// Zed settings\n//\n{\n\t"theme": "Ayu",\n}\n');
  assert.ok(!Object.entries(s).some(([k, v]) => /memtry/i.test(k + v)), 'no trace left');
});

test('broken files are left alone', () => {
  for (const [id, f, bad] of [['claude', '.claude.json', '{"a": '], ['codex', '.codex/config.toml', 'a = "x\n[b'], ['opencode', '.config/opencode/opencode.jsonc', '{ // x\n "a" 1 }'], ['hermes', '.hermes/config.yaml', 'a:\n\tb: 1\n'], ['zed', '.config/zed/settings.json', '<html>']]) {
    clean(); fill(); fs.writeFileSync(h(f), bad); const before = snapshot(HOME);
    assert.throws(() => C.connect(id), /safely|left it alone/, id);
    assert.deepEqual(snapshot(HOME), before, id);
    assert.equal(C.agents().find((a) => a.id === id).connected, false);
  }
  clean(); fill(); fs.writeFileSync(h('.claude/settings.json'), '{oops'); // hooks fail, the rest works, and it says so
  const r = C.connect('claude'); assert.equal(r.notes.length, 1); assert.equal(r.recall, 'instructions'); assert.equal(fs.readFileSync(h('.claude/settings.json'), 'utf8'), '{oops');
  clean(); fill(); fs.writeFileSync(h('.claude.json'), Buffer.from([0x7b, 0xff, 0xfe, 0x7d])); assert.throws(() => C.connect('claude'), /UTF-8/);
});

test('missing files are made and taken away again', () => {
  clean(); const before = snapshot(HOME);
  for (const id of all) C.connect(id);
  assert.ok(C.agents().every((a) => a.connected));
  for (const id of all) C.disconnect(id);
  assert.deepEqual(snapshot(HOME), before);
});

test('links are followed, dead links and read-only files refused', { skip: process.platform === 'win32' || process.getuid?.() === 0 }, () => {
  clean(); fill();
  fs.renameSync(h('.claude/CLAUDE.md'), h('shared.md')); fs.symlinkSync(h('shared.md'), h('.claude/CLAUDE.md')); fs.rmSync(h('.codex/AGENTS.md')); fs.symlinkSync('../shared.md', h('.codex/AGENTS.md'));
  const before = snapshot(HOME);
  C.connect('claude'); C.connect('codex');
  assert.ok(fs.lstatSync(h('.claude/CLAUDE.md')).isSymbolicLink()); assert.equal(fs.readFileSync(h('shared.md'), 'utf8').match(/memtry:start/g).length, 1);
  C.disconnect('claude'); assert.match(fs.readFileSync(h('shared.md'), 'utf8'), /memtry:start/); C.disconnect('codex');
  assert.deepEqual(snapshot(HOME), before);
  clean(); fill(); fs.rmSync(h('.claude.json')); fs.symlinkSync(h('nowhere.json'), h('.claude.json')); assert.throws(() => C.connect('claude'), /link to a file/);
  clean(); fill(); fs.chmodSync(h('.claude.json'), 0o444); assert.throws(() => C.connect('claude'), /read-only/);
});

test('an old Memtry entry is replaced only after telling, and comes back', () => {
  clean(); fill();
  put(h('.claude.json'), '{\n  "mcpServers": {\n    "memtry": { "command": "npx", "args": ["memtry-cli"] },\n    "memtry-proxy": { "command": "old" }\n  }\n}\n');
  put(h('.codex/config.toml'), '[mcp_servers.memtry-cli]\ncommand = "old"\n\n[x]\na = 1\n');
  const before = snapshot(HOME);
  assert.throws(() => C.connect('claude'), (e) => e.code === 'OLD_MEMTRY' && /Nothing was changed/.test(e.message)); assert.deepEqual(snapshot(HOME), before);
  const p = C.plan('claude'); assert.equal(p.replaces.length, 2);
  C.connect('claude'); C.connect('codex', { replace: true });
  assert.deepEqual(Object.keys(JSON.parse(fs.readFileSync(h('.claude.json'), 'utf8')).mcpServers), ['memtry']);
  assert.ok(!fs.readFileSync(h('.codex/config.toml'), 'utf8').includes('memtry-cli'));
  C.connect('claude');
  fs.appendFileSync(h('.claude.json'), '\n'); // changed since, so undo goes entry by entry
  C.disconnect('claude'); C.disconnect('codex');
  assert.deepEqual(JSON.parse(fs.readFileSync(h('.claude.json'), 'utf8')), { mcpServers: { memtry: { command: 'npx', args: ['memtry-cli'] }, 'memtry-proxy': { command: 'old' } } });
  assert.equal(snapshot(HOME)['.codex/config.toml'], before['.codex/config.toml']);
});

test('traps: override file, hooks in config.toml, own hook files', () => {
  clean(); fill();
  put(h('.codex/AGENTS.override.md'), 'Only this.\n'); fs.appendFileSync(h('.codex/config.toml'), '\n[hooks]\n');
  const r = C.connect('codex');
  assert.match(fs.readFileSync(h('.codex/AGENTS.override.md'), 'utf8'), /memtry:start/); assert.equal(fs.existsSync(h('.codex/hooks.json')), false); assert.match(r.text, /config\.toml/);
  put(h('.cline/hooks/UserPromptSubmit'), '#!/bin/sh\necho mine\n');
  if (process.platform !== 'win32') { const c = C.connect('cline'); assert.equal(c.notes.length, 1); assert.match(fs.readFileSync(h('.cline/hooks/UserPromptSubmit'), 'utf8'), /echo mine/); }
});

test('the record is lost: disconnect still finds its own entries', () => {
  clean(); fill();
  for (const id of ['claude', 'codex', 'hermes', 'cursor']) C.connect(id);
  fs.rmSync(h('.memtry/connect'), { recursive: true });
  for (const id of ['claude', 'codex', 'hermes', 'cursor']) C.disconnect(id);
  const left = Object.entries(snapshot(HOME)).filter(([, v]) => /memtry/i.test(v)); assert.deepEqual(left.map(([k]) => k), []);
});

test('what a person adds to Memtry\'s own parts survives reconnecting and disconnecting', () => {
  const read = (f) => fs.readFileSync(h(f), 'utf8'), json = (f, fn) => { const v = JSON.parse(read(f)); fn(v); fs.writeFileSync(h(f), JSON.stringify(v, null, 2)); };
  for (const stale of [false, true]) { // stale: our own command is an old one, so reconnecting has to change it
    clean(); fill();
    for (const id of ['claude', 'antigravity', 'codex', 'hermes', 'kiro', 'cline']) C.connect(id);
    const age = (t) => (stale ? t.replaceAll(process.execPath, '/old/node').replaceAll(JSON.stringify(process.execPath).slice(1, -1), '/old/node') : t);
    json('.claude/settings.json', (v) => v.hooks.UserPromptSubmit[0].hooks.push({ type: 'command', command: 'my-own-linter' }));
    json('.claude.json', (v) => { v.mcpServers.memtry.alwaysLoad = true; });
    json('.gemini/config/hooks.json', (v) => v.memtry.Stop.push({ type: 'command', command: 'my-own-bell' }));
    fs.appendFileSync(h('.codex/config.toml'), '\n[mcp_servers.memtry.tools.recall]\napproval_mode = "approve"\n');
    fs.writeFileSync(h('.hermes/config.yaml'), read('.hermes/config.yaml').replace(/(pre_llm_call:\n(?: {4}.*\n)+)/, '$1    - command: my-own-check\n'));
    fs.appendFileSync(h('.kiro/steering/memtry.md'), '\nMY OWN LINE\n');
    for (const f of ['.claude/settings.json', '.claude.json', '.gemini/config/hooks.json', '.codex/config.toml', '.hermes/config.yaml']) fs.writeFileSync(h(f), age(read(f)));
    const mine = [['.claude/settings.json', 'my-own-linter'], ['.claude.json', 'alwaysLoad'], ['.gemini/config/hooks.json', 'my-own-bell'], ['.codex/config.toml', 'approval_mode'], ['.hermes/config.yaml', 'my-own-check'], ['.kiro/steering/memtry.md', 'MY OWN LINE']];
    for (const id of ['claude', 'antigravity', 'codex', 'hermes']) { C.connect(id, { replace: true }); assert.deepEqual(C.connect(id).changed, [], id); }
    assert.match(C.connect('kiro').text, /You changed .*memtry\.md, so it stays/);
    for (const [f, w] of mine) { assert.ok(read(f).includes(w), `${f} after reconnect`); assert.ok(!read(f).includes('/old/node'), f); }
    assert.equal(JSON.parse(read('.claude/settings.json')).hooks.UserPromptSubmit.length, 1);
    assert.ok(C.check().every((c) => c.ok), JSON.stringify(C.check()));
    const said = ['claude', 'antigravity', 'codex', 'hermes', 'kiro', 'cline'].map((id) => C.disconnect(id).text).join('\n');
    for (const [f, w] of [mine[0], mine[2], mine[4], mine[5]]) assert.ok(read(f).includes(w), `${f} after disconnect`);
    for (const f of ['.claude/settings.json', '.claude.json', '.gemini/config/hooks.json', '.codex/config.toml', '.hermes/config.yaml']) assert.ok(!fs.existsSync(h(f)) || !read(f).includes('app/bin/memtry'), f);
    // Settings inside our own entry go with it, so a copy is kept and named.
    const kept = fs.readdirSync(h('.memtry/connect/kept')).map((f) => fs.readFileSync(h('.memtry/connect/kept', f), 'utf8')).join('\n');
    assert.match(kept, /alwaysLoad/); assert.match(kept, /approval_mode/); assert.match(said, /is kept at/);
    assert.ok(!fs.existsSync(h('.cline/rules/memtry.md')), 'an untouched file of ours goes');
  }
});

test('a changed file of ours stays even when the record is lost', () => {
  clean(); fill(); C.connect('kiro'); fs.appendFileSync(h('.kiro/steering/memtry.md'), 'MINE\n'); fs.rmSync(h('.memtry/connect'), { recursive: true });
  C.connect('kiro'); assert.match(fs.readFileSync(h('.kiro/steering/memtry.md'), 'utf8'), /MINE/);
  fs.rmSync(h('.memtry/connect'), { recursive: true }); assert.match(C.disconnect('kiro').text, /was edited since, so it stays/); assert.match(fs.readFileSync(h('.kiro/steering/memtry.md'), 'utf8'), /MINE/);
});
