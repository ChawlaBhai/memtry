// Adds, replaces or removes one table in a TOML file as text. The rest is never rewritten.

/** Walks the file. Returns its table headers with positions, and top-level keys. Throws when it isn't sound TOML. */
export function outline(text) {
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;
  const heads = [], keys = [];
  let table = '';
  const fail = (why) => { throw new SyntaxError(`${why} at line ${text.slice(0, i).split('\n').length}`); };
  const str = () => {
    const q = text[i];
    if (text.startsWith(q.repeat(3), i)) {
      let e = i + 3;
      for (;;) { if (e >= text.length) fail('A text never ends'); if (q === '"' && text[e] === '\\') { e += 2; continue; } if (text.startsWith(q.repeat(3), e)) break; e++; }
      e += 3; while (text[e] === q) e++;
      i = e; return;
    }
    i++;
    while (text[i] !== q) { if (i >= text.length || text[i] === '\n') fail('A text never ends'); i += q === '"' && text[i] === '\\' ? 2 : 1; }
    i++;
  };
  const blank = () => { while (text[i] === ' ' || text[i] === '\t') i++; };
  const comment = () => { if (text[i] === '#') while (i < text.length && text[i] !== '\n') i++; };
  const key = () => {
    const parts = [];
    for (;;) {
      blank();
      const s = i;
      if (text[i] === '"' || text[i] === "'") { str(); parts.push(text.slice(s + 1, i - 1)); }
      else { while (/[A-Za-z0-9_-]/.test(text[i] ?? '')) i++; if (s === i) fail('Expected a name'); parts.push(text.slice(s, i)); }
      blank();
      if (text[i] !== '.') return parts;
      i++;
    }
  };
  const val = () => {
    blank();
    const open = [], start = i;
    for (;;) {
      const c = text[i];
      if (c === undefined || (!open.length && (c === '\n' || c === '#' || (c === '\r' && text[i + 1] === '\n')))) break;
      if (c === '"' || c === "'") { str(); continue; }
      if (c === '#') { comment(); continue; }
      if (c === '[' || c === '{') open.push(c === '[' ? ']' : '}');
      else if (c === ']' || c === '}') { if (open.pop() !== c) fail('Brackets do not match'); }
      i++;
    }
    if (open.length) fail(`"${open.at(-1)}" is missing`);
    const v = text.slice(start, i).trim();
    if (!v) fail('A value is missing');
    const sound = v[0] === '[' ? v.endsWith(']') : v[0] === '{' ? v.endsWith('}') : v[0] === '"' || v[0] === "'" ? v.length > 1 && v.endsWith(v[0]) : /^[\w+\-.:]+( \d\d:[\w:.+-]*)?$/.test(v);
    if (!sound) fail('A value is not sound');
  };
  while (i < text.length) {
    const start = i;
    blank();
    if (text[i] === '\r') i++;
    if (text[i] === '\n') { i++; continue; }
    if (i >= text.length) break;
    if (text[i] === '#') { comment(); continue; }
    if (text[i] === '[') {
      const many = text[i + 1] === '['; i += many ? 2 : 1;
      const k = key();
      if (!text.startsWith(many ? ']]' : ']', i)) fail('"]" is missing'); i += many ? 2 : 1;
      table = k.join('\0'); heads.push({ key: k, start, many });
    } else { const k = key(); if (text[i] !== '=') fail('Expected "="'); i++; const from = i; val(); keys.push({ key: [...(table ? table.split('\0') : []), ...k], start, value: text.slice(from, i).trim() }); }
    blank(); comment(); if (text[i] === '\r') i++;
    if (i < text.length && text[i] !== '\n') fail('Extra text');
    i++;
  }
  return { heads, keys };
}
const under = (k, t) => t.every((x, j) => k[j] === x);
const nlOf = (t) => (/\r\n/.test(t) ? '\r\n' : '\n');

/** Where a table and its sub-tables are: [start, end] or null. Comments above the next table belong to that one. */
export function range(text, table) {
  const { heads, keys } = outline(text);
  const first = heads.findIndex((h) => under(h.key, table));
  if (first < 0) {
    if (keys.some((k) => under(k.key, table) || (k.key.length < table.length && under(table, k.key)))) throw new SyntaxError(`"${table.join('.')}" is written in a way Memtry does not edit`);
    return null;
  }
  let last = first; while (heads[last + 1] && under(heads[last + 1].key, table)) last++;
  if (heads.slice(last + 1).some((h) => under(h.key, table))) throw new SyntaxError(`"${table.join('.')}" is spread over the file`);
  let end = heads[last + 1]?.start ?? text.length;
  const tail = /(?:(?:^|\n)[ \t]*(?:#[^\n]*)?(?=\n|$))+$/.exec(text.slice(heads[last].start, end).replace(/\n$/, ''));
  if (heads[last + 1] && tail) end = heads[last].start + tail.index + 1;
  return [heads[first].start, end];
}
export function setTable(text, table, body) {
  const nl = nlOf(text), block = body.trim().split('\n').join(nl) + nl;
  const r = range(text, table);
  if (r) return text.slice(r[0], r[1]).trimEnd() === block.trimEnd() ? text : text.slice(0, r[0]) + block + text.slice(r[1]);
  const lead = !text ? '' : text.endsWith('\n') ? (/\n\r?\n$/.test(text) ? '' : nl) : nl + nl;
  return text + lead + block;
}
export function removeTable(text, table) {
  const r = range(text, table);
  if (!r) return text;
  const after = text.slice(r[1]);
  return after.trim() ? text.slice(0, r[0]) + after.replace(/^(\r?\n)+/, '') : text.slice(0, r[0]).replace(/(\r?\n)(\r?\n)+$/, '$1') + after.trim();
}
