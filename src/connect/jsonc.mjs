// Changes one spot in a JSON file and leaves every other byte alone: comments, order, spacing, line endings.

/** Parses JSON with comments and trailing commas into nodes with positions. Throws on anything else. */
export function parse(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const fail = (why) => { const l = text.slice(0, i).split('\n'); throw new SyntaxError(`${why} at line ${l.length}, column ${l.at(-1).length + 1}`); };
  const skip = () => {
    for (;;) {
      const c = text[i];
      if (c === ' ' || c === '\t' || c === '\n' || c === '\r') i++;
      else if (c === '/' && text[i + 1] === '/') { while (i < text.length && text[i] !== '\n') i++; }
      else if (c === '/' && text[i + 1] === '*') { const e = text.indexOf('*/', i + 2); if (e < 0) fail('A comment never ends'); i = e + 2; }
      else return;
    }
  };
  const string = () => {
    const start = i++;
    while (text[i] !== '"') { if (i >= text.length || text[i] === '\n') fail('A text never ends'); i += text[i] === '\\' ? 2 : 1; }
    i++;
    try { return { type: 'value', start, end: i, value: JSON.parse(text.slice(start, i)) }; } catch { return fail('A text has a bad escape'); }
  };
  const list = (close, item) => {
    const items = []; i++;
    let comma = -1;
    for (;;) {
      skip();
      if (i >= text.length) fail(`"${close}" is missing`);
      if (text[i] === close) { i++; return { items, comma }; }
      if (items.length && comma < 0) fail('A comma is missing');
      items.push(item()); comma = -1; skip();
      if (text[i] === ',') { items.at(-1).comma = comma = i; i++; }
      else if (text[i] !== close) fail(`Expected "," or "${close}"`);
    }
  };
  const value = (depth = 0) => {
    if (depth > 200) fail('Too deeply nested');
    skip();
    const start = i, c = text[i];
    if (c === '{') {
      const { items, comma } = list('}', () => {
        if (text[i] !== '"') fail('Expected a name in quotes');
        const k = string(); skip(); if (text[i] !== ':') fail('Expected ":"'); i++;
        const v = value(depth + 1);
        return { key: k.value, start: k.start, end: v.end, value: v };
      });
      return { type: 'object', start, end: i, props: items, comma };
    }
    if (c === '[') { const { items, comma } = list(']', () => { const v = value(depth + 1); return { start: v.start, end: v.end, value: v }; }); return { type: 'array', start, end: i, items, comma }; }
    if (c === '"') return string();
    const m = /(?:-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?|true|false|null)(?![\w.])/y; m.lastIndex = i;
    const hit = m.exec(text); if (!hit) fail(i >= text.length ? 'The file ends too early' : 'Something that is not JSON');
    i += hit[0].length;
    return { type: 'value', start, end: i, value: JSON.parse(hit[0]) };
  };
  const root = value(); skip();
  if (i < text.length) fail('Extra text after the end');
  return root;
}

export function toJS(n) {
  if (n.type === 'object') { const o = Object.create(null); for (const p of n.props) o[p.key] = toJS(p.value); return o; }
  return n.type === 'array' ? n.items.map((x) => toJS(x.value)) : n.value;
}
export function at(root, path) {
  let n = root;
  for (const k of path) {
    if (n?.type === 'array' && Number.isInteger(k)) { n = n.items[k]?.value; continue; }
    if (n?.type !== 'object') return undefined;
    const same = n.props.filter((p) => p.key === k);
    if (same.length > 1) throw new SyntaxError(`"${k}" is there twice`);
    n = same[0]?.value;
  }
  return n;
}

const eolOf = (t) => (/\r\n/.test(t) ? '\r\n' : '\n');
const lineIndent = (t, pos) => { const s = t.lastIndexOf('\n', pos - 1) + 1; return /^[ \t]*/.exec(t.slice(s))[0]; };
function unitOf(t) { const m = /\n([ \t]+)\S/.exec(t); return m ? (m[1][0] === '\t' ? '\t' : ' '.repeat(Math.min(m[1].length, 8))) : '  '; }
const splice = (t, a, b, s) => t.slice(0, a) + s + t.slice(b);

function print(value, text, indent) {
  return JSON.stringify(value, null, unitOf(text)).split('\n').join(eolOf(text) + indent);
}

/** Puts `body` in as the last entry of an object or array. */
function addLast(text, node, body, render) {
  const entries = node.props ?? node.items, close = node.end - 1;
  const last = entries.at(-1);
  const nl = eolOf(text);
  const oneLine = !text.slice(node.start, node.end).includes('\n');
  if (oneLine && last) { // {"a":1} stays on one line
    const flat = render ? render(null) : body;
    if (node.comma >= 0) return splice(text, node.comma + 1, node.comma + 1, ` ${flat}`);
    return splice(text, last.end, last.end, `, ${flat}`);
  }
  const outer = lineIndent(text, node.start);
  const inner = last && !oneLine && /^[ \t]*$/.test(text.slice(text.lastIndexOf('\n', last.start - 1) + 1, last.start)) ? lineIndent(text, last.start) : outer + unitOf(text);
  const entry = render(inner);
  if (!last) {
    const inside = text.slice(node.start + 1, close);
    if (!inside.trim()) return splice(text, node.start + 1, close, `${nl}${inner}${entry}${nl}${outer}`);
    const end = node.start + 1 + inside.replace(/\s+$/, '').length; // only comments inside
    return splice(text, end, close, `${nl}${inner}${entry}${nl}${outer}`);
  }
  const from = node.comma >= 0 ? node.comma + 1 : last.end;
  const gap = text.slice(from, close); // may hold comments; they stay with the entry above
  const put = from + gap.replace(/\s+$/, '').length;
  let out = splice(text, put, put, `${put === from && node.comma < 0 ? ',' : ''}${nl}${inner}${entry}${node.comma >= 0 ? ',' : ''}`);
  if (node.comma < 0 && put !== from) out = splice(out, from, from, ',');
  return out;
}

/** Sets a value at a path. Missing objects on the way are made. Returns the new text. */
export function set(text, path, value) {
  const root = parse(text);
  if (root.type !== 'object') throw new SyntaxError('The file does not hold an object');
  let depth = 0, node = root;
  while (depth < path.length) {
    const next = at(node, [path[depth]]);
    if (next === undefined) break;
    node = next; depth++;
    if (depth < path.length && node.type !== 'object' && !(node.type === 'array' && Number.isInteger(path[depth]))) throw new SyntaxError(`"${path.slice(0, depth).join('.')}" is not an object`);
  }
  if (depth === path.length) {
    if (JSON.stringify(toJS(node)) === JSON.stringify(value)) return text;
    return splice(text, node.start, node.end, print(value, text, lineIndent(text, node.start)));
  }
  let v = value;
  for (let i = path.length - 1; i > depth; i--) v = { [path[i]]: v };
  const key = JSON.stringify(path[depth]);
  return addLast(text, node, '', (ind) => `${key}: ${ind === null ? JSON.stringify(v) : print(v, text, ind)}`);
}

/** Puts raw text in place of the value at a path. */
export function setRaw(text, path, raw) { const n = at(parse(text), path); return n ? splice(text, n.start, n.end, raw) : text; }
export const rawAt = (text, path) => { const n = at(parse(text), path); return n ? text.slice(n.start, n.end) : undefined; };

/** Adds an item to the array at a path, making the array when it is missing. */
export function push(text, path, item) {
  const n = at(parse(text), path);
  if (n === undefined) return set(text, path, [item]);
  if (n.type !== 'array') throw new SyntaxError(`"${path.join('.')}" is not a list`);
  return addLast(text, n, '', (ind) => (ind === null ? JSON.stringify(item) : print(item, text, ind)));
}

function cut(text, node, entry) {
  const entries = node.props ?? node.items, i = entries.indexOf(entry);
  if (entries.length === 1) {
    const inside = text.slice(node.start + 1, entry.start) + text.slice((entry.comma ?? -1) >= 0 ? entry.comma + 1 : entry.end, node.end - 1);
    return inside.trim() ? splice(text, node.start + 1, node.end - 1, inside) : splice(text, node.start + 1, node.end - 1, '');
  }
  if (i === entries.length - 1) {
    const prev = entries[i - 1];
    const trailing = (entry.comma ?? -1) >= 0;
    // Keep any comment that sat between the entry above and this one.
    const between = text.slice(prev.comma + 1, entry.start).replace(/\s+$/, '');
    return text.slice(0, prev.comma) + (trailing ? ',' : '') + between + text.slice(trailing ? entry.comma + 1 : entry.end);
  }
  let end = entry.comma + 1; // take the rest of its own line with it
  const rest = /^[ \t]*\r?\n/.exec(text.slice(end));
  const lineStart = text.lastIndexOf('\n', entry.start - 1) + 1;
  if (rest && !text.slice(lineStart, entry.start).trim()) return splice(text, lineStart, end + rest[0].length, '');
  while (text[end] === ' ') end++;
  return splice(text, entry.start, end, '');
}
/** Removes a key. */
export function remove(text, path) {
  const parent = at(parse(text), path.slice(0, -1));
  const p = parent?.props?.find((x) => x.key === path.at(-1));
  return p ? cut(text, parent, p) : text;
}
/** Removes the list items that pass. */
export function pull(text, path, test) {
  for (;;) {
    const n = at(parse(text), path);
    const hit = n?.type === 'array' && n.items.find((x) => test(toJS(x.value)));
    if (!hit) return text;
    text = cut(text, n, hit);
  }
}
