// Every change, who made it, and the way back.
import { NAME as PLAYBOOK, revert } from './playfile.mjs';
import * as store from './store.mjs';
import { estimate } from './text.mjs';
import { allowAgain, backToInbox } from './remember.mjs';

const { fail } = store;
/** Newest first. `before` is a commit id: the page after it. */
export function log({ repo, before, limit = 50 } = {}) {
  store.noticeEdits();
  let l = [...store.commits()].reverse();
  if (before) { const i = l.findIndex((c) => c.id === before); l = i < 0 ? [] : l.slice(i + 1); }
  if (repo) l = l.filter((c) => c.repos?.includes(repo));
  return l.slice(0, limit).map((c) => ({ ...c, n: c.count ?? c.items?.length ?? 0 }));
}
function find(id) {
  const s = String(id ?? '').trim(), l = store.commits().filter((c) => c.id === s || (s.length >= 4 && c.id.startsWith(s)));
  if (l.length > 1) throw fail(`More than one change starts with ${s}. Use a few more letters.`);
  return l[0] ?? null;
}
/** {id, at, by, why, files:[{repo, name, before, after}]}, or null when there is no such change. */
export function diff(id) {
  const c = find(id);
  if (!c) return null;
  return { id: c.id, at: c.at, by: c.by, why: c.why, items: c.items, files: c.files.map((f) => ({ repo: f.path.split('/')[1], name: f.path.split('/')[2], before: f.before ? store.getObject(f.before) : null, after: f.after ? store.getObject(f.after) : null })) };
}

/** Take one change back, leaving everything that came after it alone. → {commit, skipped:[why]} */
export function undo(id, { by = 'you' } = {}) {
  return store.withLock(() => {
    store.noticeEdits();
    const c = find(id);
    if (!c) throw fail('That change is not in the history.', 404);
    const ops = [], skipped = [];
    const going = new Set(c.files.filter((f) => !f.before).map((f) => f.path));
    for (const f of c.files) {
      const [, slug, name] = f.path.split('/');
      const before = f.before ? store.getObject(f.before) : null, after = f.after ? store.getObject(f.after) : null;
      if ((f.before && before === null) || (f.after && after === null)) { skipped.push(`the old version of ${slug}/${name} is missing`); continue; }
      const now = store.rawFile(f.path);
      if (name === 'repo.json' && before === null && !going.has(`repos/${slug}/context.md`) && store.rawFile(`repos/${slug}/context.md`) !== null) { skipped.push(`${slug} holds memories now, so the repo stays`); continue; }
      if (now === after) { ops.push({ op: 'raw', path: f.path, text: before }); continue; }
      if (name === 'context.md' || name === 'highlights.md') {
        const cur = new Map(store.diffItems(f.path, '', now ?? '').map((x) => [x.id, x.item]));
        for (const x of store.diffItems(f.path, before ?? '', after ?? '')) {
          const here = cur.get(x.id), same = here && JSON.stringify(here) === JSON.stringify(x.item), file = x.what === 'f';
          if (x.op === 'add') {
            if (!here) continue;
            if (!same) skipped.push(`"${short(x.text)}" was changed again later`);
            else ops.push(file ? { op: 'unfile', repo: slug, id: x.id } : { op: 'remove', repo: slug, id: x.id });
          } else if (x.op === 'remove') {
            if (!here) ops.push(file ? { op: 'file', repo: slug, file: x.old } : { op: 'add', repo: slug, memory: x.old });
          } else if (!same) skipped.push(`"${short(x.text)}" was changed again later`);
          else ops.push(file ? { op: 'file', repo: slug, file: x.old } : { op: 'edit', repo: slug, id: x.id, patch: { disputed: undefined, supersedes: undefined, link: undefined, n: undefined, was: undefined, ...x.old, repo: slug } });
        }
      } else if (name === PLAYBOOK && now !== null) {
        const r = revert(now, before, after, slug, store.repo(slug)?.name ?? slug);
        for (const t of r.skipped) skipped.push(`"${short(t)}" was changed again later`);
        if (r.text !== now) ops.push({ op: 'raw', path: f.path, text: r.text });
      } else if (name === 'repo.json' && now) {
        try {
          const a = JSON.parse(before ?? '{}'), b = JSON.parse(after ?? '{}'), n = JSON.parse(now), patch = {};
          for (const k of new Set([...Object.keys(a), ...Object.keys(b)])) if (k !== 'updated' && JSON.stringify(a[k]) !== JSON.stringify(b[k]) && JSON.stringify(n[k]) === JSON.stringify(b[k]) && a[k] !== undefined) patch[k] = a[k];
          if (Object.keys(patch).length) ops.push({ op: 'repo', slug, patch });
        } catch { skipped.push(`${slug}/${name} can't be read`); }
      } else skipped.push(`${slug}/${name} was changed again later`);
    }
    const commit = ops.length ? store.write(ops, { by, why: `undo: ${c.why || c.items?.[0]?.text || c.id}`, more: { undoes: c.id }, asIs: true }) : null;
    if (c.refused && allowAgain(c.refused)) return { commit: store.record({ by, why: `undo: ${c.why}`, repos: c.repos, items: c.items.map((i) => ({ ...i, op: 'add' })), undoes: c.id }), skipped };
    for (const x of c.aside ?? []) backToInbox(x);
    if (c.inbox) {
      const back = backToInbox(c.inbox);
      if (!commit && back) return { commit: store.record({ by, why: `undo: ${c.why}`, repos: c.repos, items: [{ op: 'add', id: c.inbox.id, repo: c.inbox.repo, text: c.inbox.text }], undoes: c.id }), skipped };
    }
    if (!commit) throw fail(skipped.length ? `Nothing could be taken back: ${skipped.join('; ')}.` : 'That change is already undone.');
    return { commit, skipped };
  });
}
/** Put one repo back to how it was right after a change. */
export function restore(id, { repo, by = 'you' } = {}) {
  return store.withLock(() => {
    store.noticeEdits();
    const c = find(id);
    if (!c) throw fail('That change is not in the history.', 404);
    repo ??= c.repos.length === 1 ? c.repos[0] : null;
    if (!repo) throw fail(`That change touched ${c.repos.join(', ')}. Say which one to bring back.`);
    const then = new Map(), now = new Set();
    let past = false;
    for (const x of store.commits()) {
      for (const f of x.files) if (f.path.split('/')[1] === repo) { now.add(f.path); if (!past) then.set(f.path, f.after); }
      if (x.id === c.id) past = true;
    }
    if (!now.size) throw fail(`There is no repo called "${repo}".`, 404);
    const ops = [...now].map((p) => { const text = then.get(p) ? store.getObject(then.get(p)) : null; if (then.get(p) && text === null) throw fail(`The old version of ${p} is missing, so nothing was changed.`); return { op: 'raw', path: p, text }; });
    return { commit: store.write(ops, { by, why: `brought back ${repo} from ${c.at.slice(0, 16).replace('T', ' ')}`, more: { restores: c.id } }) };
  });
}
/** How many versions there are, of one repo or of the whole brain, and who made the last one. */
export function versions(repo) {
  const l = store.commits().filter((c) => !repo || c.repos?.includes(repo)), last = l.at(-1);
  return { n: l.length, at: last?.at ?? null, by: last?.by ?? null, device: last?.device ?? null, since: l[0]?.at ?? null };
}
/** Every wording one note has had, newest first: [{commit, at, by, device, op, text, was}] */
export function noteVersions(id) {
  const out = [];
  for (const c of store.commits()) for (const i of c.items ?? []) if (i.id === id) out.push({ commit: c.id, at: c.at, by: c.by, device: c.device ?? null, op: i.op, repo: i.repo, text: i.text, was: i.was ?? null });
  return out.reverse();
}
/** Put one note back to how it was right after a change, leaving every other note alone. */
export function restoreNote(id, commit, { by = 'you' } = {}) {
  return store.withLock(() => {
    store.noticeEdits();
    const c = find(commit);
    if (!c) throw fail('That change is not in the history.', 404);
    for (const f of c.files) {
      const [, slug, name] = f.path.split('/');
      if (name !== 'context.md' && name !== 'highlights.md') continue;
      const before = f.before ? store.getObject(f.before) : null, after = f.after ? store.getObject(f.after) : null;
      if ((f.before && before === null) || (f.after && after === null)) throw fail(`The old version of ${slug}/${name} is missing, so nothing was changed.`);
      const x = store.diffItems(f.path, before ?? '', after ?? '').find((d) => d.id === id);
      if (!x) continue;
      if (x.op === 'remove') throw fail('That change took the note out. Pick an earlier version of it.');
      const here = store.diffItems(f.path, '', store.rawFile(f.path) ?? '').find((d) => d.id === id)?.item, file = x.what === 'f';
      if (here && JSON.stringify(here) === JSON.stringify(x.item)) throw fail('The note already reads that way.');
      const op = file ? { op: 'file', repo: slug, file: x.item } : here ? { op: 'edit', repo: slug, id, patch: { disputed: undefined, supersedes: undefined, link: undefined, n: undefined, was: undefined, ...x.item, repo: slug } } : { op: 'add', repo: slug, memory: x.item };
      return { commit: store.write([op], { by, why: `brought back a note from ${c.at.slice(0, 16).replace('T', ' ')}`, more: { restores: c.id }, asIs: true }) };
    }
    throw fail('That change did not touch this note.', 404);
  });
}
const short = (s) => (s.length > 60 ? s.slice(0, 57) + '...' : s);
/** Measured numbers only. */
export function numbers() {
  const segs = store.brainIndex(), r = store.traces('recalls');
  const mem = segs.flatMap((s) => s.items.filter((x) => x.y === 'm'));
  return { repos: segs.length, memories: mem.length, size: mem.reduce((n, x) => n + estimate(x.t), 0), recalls: r.length, given: r.filter((x) => x.ids?.length).length, tokens: r.reduce((n, x) => n + (x.tokens || 0), 0), since: r[0]?.at ?? null };
}
