// A marked block inside a text file the person also writes in.
export const START = '<!-- memtry:start -->', END = '<!-- memtry:end -->';
const nlOf = (t) => (/\r\n/.test(t) ? '\r\n' : '\n');

export function find(text) {
  const a = text.indexOf(START), b = text.indexOf(END);
  if (a < 0 && b < 0) return null;
  if (a < 0 || b < a || text.indexOf(START, a + 1) >= 0 || text.indexOf(END, b + 1) >= 0) throw new SyntaxError('the Memtry block in it is damaged. Remove the lines between "memtry:start" and "memtry:end" by hand and try again');
  return [a, b + END.length];
}
export function setBlock(text, body) {
  const nl = nlOf(text), block = [START, ...body.trim().split('\n'), END].join(nl), r = find(text);
  if (r) return text.slice(0, r[0]) + block + text.slice(r[1]);
  const lead = !text ? '' : text.endsWith('\n') ? nl : nl + nl;
  return text + lead + block + nl;
}
export function removeBlock(text) {
  const r = find(text);
  if (!r) return text;
  const before = text.slice(0, r[0]), after = text.slice(r[1]).replace(/^\r?\n/, '');
  // The empty line above the block was ours.
  return before.replace(/(\r?\n)\r?\n$/, '$1') + after;
}
