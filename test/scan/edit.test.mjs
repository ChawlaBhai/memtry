import test from 'node:test';
import assert from 'node:assert/strict';
import * as J from '../../src/connect/jsonc.mjs';
import * as T from '../../src/connect/toml.mjs';
import * as Y from '../../src/connect/yaml.mjs';
import * as B from '../../src/connect/block.mjs';

const V = { command: 'node', args: ['a b', 'mcp'] };
const js = (t) => JSON.parse(JSON.stringify(J.toJS(J.parse(t))));

test('json: comments, order, CRLF, tabs and BOM survive', () => {
  for (const [name, t] of Object.entries({
    plain: '{\n  "a": 1\n}\n', oneline: '{"a":1,"mcpServers":{"x":{"command":"y"}}}', empty: '{}', spaced: '{\n}\n', bom: '\ufeff{\n\t"a": 1\n}',
    crlf: '{\r\n    "a": 1,\r\n    "mcpServers": {\r\n        "x": {}\r\n    }\r\n}\r\n',
    comments: '// top\n{\n  // about a\n  "a": 1, // one\n  "mcpServers": {\n    "x": { "command": "y" } // keep me\n    /* and me */\n  }\n  // end\n}\n',
    trailing: '{\n  "mcpServers": {\n    "x": {},\n  },\n}\n', onlyComments: '{\n  // nothing yet\n}\n', strings: '{ "a": "// not a comment, }", "b": "\\"{" }',
  })) {
    const out = J.set(t, ['mcpServers', 'memtry'], V);
    assert.deepEqual(js(out).mcpServers.memtry, V, name);
    for (const c of t.match(/\/\/ [a-z ]+|\/\* .*? \*\//g) ?? []) assert.ok(out.includes(c), `${name}: ${c}`);
    if (t.includes('\r\n')) assert.ok(!/[^\r]\n/.test(out), name);
    assert.equal(J.set(out, ['mcpServers', 'memtry'], V), out, `${name} twice`);
    const back = J.remove(out, ['mcpServers', 'memtry']);
    const want = js(t), got = js(back); want.mcpServers ??= {};
    assert.deepEqual(got, want, name);
  }
});

test('json: refuses what it cannot read', () => {
  for (const bad of ['', '{', '{"a":}', '{"a" 1}', '{"a":1 "b":2}', '{} x', "{'a':1}", '{"a":1,,}', '[1', '{"a":01}', '{"a":tru}', '/* x', '{"a":"x\ny"}']) assert.throws(() => J.parse(bad), SyntaxError, bad);
  assert.throws(() => J.set('[]', ['a'], 1), SyntaxError);
  assert.throws(() => J.set('{"mcpServers":[]}', ['mcpServers', 'memtry'], 1), SyntaxError);
  assert.throws(() => J.set('{"mcpServers":{},"mcpServers":{}}', ['mcpServers', 'memtry'], 1), SyntaxError);
});

test('json: 3000 random files, in and out again', () => {
  let seed = 7; const r = (n) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
  const ws = () => ['', ' ', '\n', '\n  ', ' // c\n', ' /* c */ ', '\r\n\t'][r(7)];
  const val = (d) => { const k = r(d > 3 ? 3 : 5); if (k === 0) return String(r(99)); if (k === 1) return '"s,}] \\" //"'; if (k === 2) return ['true', 'null', '-1.5e3'][r(3)];
    const n = r(4), open = k === 3 ? '{}' : '[]', items = Array.from({ length: n }, (_, i) => `${ws()}${k === 3 ? `"k${i}"${ws()}:${ws()}` : ''}${val(d + 1)}${ws()}`);
    return `${open[0]}${items.join(',')}${n && !r(4) ? ',' + ws() : n ? '' : ws()}${open[1]}`; };
  for (let i = 0; i < 3000; i++) {
    let t; do t = val(0); while (t[0] !== '{');
    t = ws() + t + ws();
    const before = js(t), count = (s) => (s.match(/\/\/ c|\/\* c \*\//g) ?? []).length;
    const out = J.push(J.set(t, ['zz', 'memtry'], V), ['hooks', 'P'], { memtry: 1 });
    const mid = js(out);
    assert.deepEqual(mid.zz.memtry, V); assert.deepEqual(mid.hooks.P, [{ memtry: 1 }]);
    delete mid.zz; delete mid.hooks; assert.deepEqual(mid, before);
    const back = J.remove(J.remove(out, ['hooks']), ['zz']);
    assert.deepEqual(js(back), before); assert.equal(count(back), count(t), JSON.stringify([t, out, back]));
    const keys = Object.keys(before);
    if (keys.length) { const k = keys[r(keys.length)], cut = js(J.remove(t, [k])); delete before[k]; assert.deepEqual(cut, before); }
  }
});

test('toml: adds, replaces and removes one table, nothing else', () => {
  const t = '# mine\nmodel = "x" # why\nnotify = [\n  "a", # c\n  "b",\n]\ntext = """\n[not.a.table]\n"""\n\n[mcp_servers.other]\ncommand = "y"\n\n# about projects\n[projects."/Users/a b/c:d"]\ntrust = "yes"\n';
  const body = '[mcp_servers.memtry]\ncommand = "n"\nargs = ["a"]\n\n[mcp_servers.memtry.env]\nA = "1"';
  const out = T.setTable(t, ['mcp_servers', 'memtry'], body);
  assert.ok(out.startsWith(t)); assert.equal(T.setTable(out, ['mcp_servers', 'memtry'], body), out);
  assert.equal(T.removeTable(out, ['mcp_servers', 'memtry']), t);
  const mid = t.replace('# about projects', '[mcp_servers.memtry]\ncommand = "old"\n[mcp_servers.memtry.env]\nX = "1"\n\n# about projects');
  const swapped = T.setTable(mid, ['mcp_servers', 'memtry'], body);
  assert.ok(!swapped.includes('"old"') && swapped.includes('# about projects\n[projects.'));
  assert.equal(T.removeTable(mid, ['mcp_servers', 'memtry']), t);
  const crlf = T.setTable(t.replace(/\n/g, '\r\n'), ['mcp_servers', 'memtry'], body); assert.ok(!/[^\r]\n/.test(crlf));
  for (const bad of ['a = ', 'a = "x', '[a', 'a = [1', 'a = 1 [b]', 'just words', 'x = """a']) assert.throws(() => T.outline(bad), SyntaxError, bad);
  for (const odd of ['mcp_servers = { memtry = {} }', '[mcp_servers]\nmemtry = { command = "x" }', 'mcp_servers.memtry.command = "x"']) assert.throws(() => T.setTable(odd, ['mcp_servers', 'memtry'], body), SyntaxError, odd);
});

test('yaml: one entry in, the same entry out', () => {
  const body = ['memtry:', '  command: "n"', '  args: ["a"]'];
  for (const t of ['# top\nmodel: x\nmcp_servers:\n    other:\n        command: y\n    # note\n\n# next\nagent:\n  a: |\n    mcp_servers:\n  b: 1\n', 'model: x\n', '', 'a: 1\r\nmcp_servers:\r\n  o:\r\n    command: z\r\n']) {
    const out = Y.setChild(t, 'mcp_servers', 'memtry', body);
    assert.ok(/memtry:/.test(out)); assert.equal(Y.setChild(out, 'mcp_servers', 'memtry', body), out);
    if (t.includes('\r\n')) assert.ok(!/[^\r]\n/.test(out));
    assert.equal(Y.removeChild(out, 'mcp_servers', 'memtry', !t.includes('mcp_servers:')), t);
  }
  assert.match(Y.setChild('mcp_servers: {}\nb: 1\n', 'mcp_servers', 'memtry', body), /^mcp_servers:\n {2}memtry:/);
  for (const bad of ['mcp_servers: {a: 1}\n', 'mcp_servers:\n\ta: 1\n', '  a: 1\n', 'a: 1\n---\nb: 2\n', 'a: 1\na: 2\n', 'words only\n']) assert.throws(() => Y.setChild(bad, 'mcp_servers', 'memtry', body), SyntaxError, bad);
});

test('block: goes in once and comes out clean', () => {
  for (const t of ['', 'hello', 'hello\n', 'a\r\nb\r\n', 'a\n\n']) {
    const out = B.setBlock(t, 'x\ny'); assert.equal(B.setBlock(out, 'x\ny'), out);
    assert.equal(B.removeBlock(out).trimEnd(), t.trimEnd());
    assert.equal(B.removeBlock(out + 'after\n').includes('after'), true);
  }
  assert.throws(() => B.setBlock('<!-- memtry:start -->\nx', 'y'), SyntaxError);
});
