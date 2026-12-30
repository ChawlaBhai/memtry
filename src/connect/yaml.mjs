// Just enough YAML to add one entry under a top-level key and take it out again (Hermes). Unsure means: don't touch.

const nlOf = (t) => (/\r\n/.test(t) ? '\r\n' : '\n');
/** Top-level keys with the lines they own. Throws when the layout is not plain block YAML. */
export function outline(text) {
  const lines = text.split(/(?<=\n)/), keys = [];
  let block = -1, docs = 0;
  lines.forEach((raw, n) => {
    const l = raw.replace(/\r?\n$/, '');
    if (block >= 0) { if (!l.trim() || /^\s/.test(l)) return; block = -1; }
    if (/^---\s*$/.test(l)) { if (++docs > 1 || keys.length) throw new SyntaxError('it holds more than one document'); return; }
    if (!l.trim() || /^\s*#/.test(l)) return;
    if (/^ *\t/.test(l)) throw new SyntaxError(`line ${n + 1} is indented with a tab`);
    if (/^\s/.test(l) || /^- /.test(l) || l === '-') { if (!keys.length) throw new SyntaxError(`line ${n + 1} belongs to nothing`); return; }
    const m = /^(?:"([^"]+)"|'([^']+)'|([^\s#:&*!|>%@`{[\]}][^:#]*?))\s*:(?:\s+(.*))?$/.exec(l);
    if (!m) throw new SyntaxError(`line ${n + 1} is not "name: value"`);
    const key = m[1] ?? m[2] ?? m[3], value = (m[4] ?? '').replace(/(^|\s)#.*$/, '').trim();
    if (keys.some((k) => k.key === key)) throw new SyntaxError(`"${key}" is there twice`);
    if (/^[|>][+-]?\d*$/.test(value)) block = n;
    keys.push({ key, value, line: n });
  });
  keys.forEach((k, i) => { let end = keys[i + 1]?.line ?? lines.length; while (end > k.line + 1 && (!lines[end - 1].trim() || /^#/.test(lines[end - 1]))) end--; k.end = end; });
  return { lines, keys };
}
/** Child `name` under top-level `key`: {start,end,indent} in lines, or null. */
export function child(text, key, name) {
  const { lines, keys } = outline(text);
  const k = keys.find((x) => x.key === key);
  if (!k) return null;
  const first = lines.slice(k.line + 1, k.end).find((l) => l.trim() && !/^\s*#/.test(l));
  const indent = first ? /^ */.exec(first)[0] : '  ';
  const has = (l) => { const m = l.startsWith(indent) && /^(?:"([^"]+)"|'([^']+)'|([^\s#:][^:#]*?))\s*:(\s|$)/.exec(l.slice(indent.length)); return m && (m[1] ?? m[2] ?? m[3]) === name; };
  for (let i = k.line + 1; i < k.end; i++) if (has(lines[i])) {
    let end = i + 1; while (end < k.end && (!lines[end].trim() || lines[end].length > indent.length && lines[end].startsWith(indent + ' ') || lines[end].startsWith(indent + '-'))) end++;
    while (end > i + 1 && !lines[end - 1].trim()) end--;
    return { start: i, end, indent };
  }
  return { start: -1, end: -1, indent, value: k.value, empty: !first };
}
/** Sets key.name to the given lines (first line is "name:", written with two-space steps). */
export function setChild(text, key, name, body) {
  const nl = nlOf(text), { lines, keys } = outline(text);
  const k = keys.find((x) => x.key === key), c = child(text, key, name);
  const made = (ind) => body.map((l) => ind + l + nl);
  if (!k) { const lead = !text ? '' : text.endsWith('\n') ? '' : nl; return text + lead + `${key}:${nl}` + made('  ').join(''); }
  if (c.start >= 0) { const now = lines.slice(c.start, c.end).join(''), next = made(c.indent).join(''); return now.trimEnd() === next.trimEnd() ? text : [...lines.slice(0, c.start), next, ...lines.slice(c.end)].join(''); }
  if (k.value && !/^(\{\s*\}|null|~)$/.test(k.value)) throw new SyntaxError(`"${key}" is written on one line`);
  const head = k.value ? lines[k.line].replace(/:\s+(\{\s*\}|null|~)/, ':') : lines[k.line];
  const before = [...lines.slice(0, k.line), head, ...lines.slice(k.line + 1, k.end)];
  if (!before.at(-1).endsWith('\n')) before[before.length - 1] += nl;
  return [...before, ...made(c.indent), ...lines.slice(k.end)].join('');
}
/** Takes key.name out. `dropKey`: also the key itself when nothing is left under it. */
export function removeChild(text, key, name, dropKey) {
  const c = child(text, key, name);
  if (!c || c.start < 0) return text;
  const { lines } = outline(text);
  const out = [...lines.slice(0, c.start), ...lines.slice(c.end)].join('');
  const left = child(out, key, name);
  if (!dropKey || !left.empty) return out;
  const { lines: l2, keys } = outline(out), k = keys.find((x) => x.key === key);
  return [...l2.slice(0, k.line), ...l2.slice(k.line + 1)].join('');
}
