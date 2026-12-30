// Writes the invented brain with the real engine. Refuses to touch anything but an empty MEMTRY_HOME.
import fs from 'node:fs';
export async function seed(mods) {
  const dir = process.env.MEMTRY_HOME;
  if (!dir || (fs.existsSync(dir) && fs.readdirSync(dir).length)) throw new Error('Set MEMTRY_HOME to an empty folder first.');
  const store = await import('../../src/store.mjs'), { remember, change, inboxAdd } = await import('../../src/remember.mjs');
  store.open();
  const ops = [], pairs = (await mods.remember.settleList()).disputes, late = new Set(pairs.map((p) => p.b.id));
  for (const r of mods.repos) {
    if (r.kind !== 'you') ops.push({ op: 'repo', slug: r.slug, patch: { name: r.name, kind: r.kind, about: r.about, paths: r.paths, aliases: r.aliases, ...(r.borrowed ? { borrowed: { from: 'https://example.com/pack', at: '2026-01-05', mark: 'seed' } } : {}) } });
    for (const g of r.context) for (const m of g.items) if (!late.has(m.id)) ops.push({ op: 'add', repo: r.slug, memory: { text: m.text, heading: g.heading, kind: m.kind, src: m.src, by: m.by, at: m.at.slice(0, 10) } });
    for (const f of r.files) ops.push({ op: 'file', repo: r.slug, file: { path: f.path, what: f.what, when: f.when, type: f.type } });
  }
  store.write(ops, { by: 'scan', why: 'first look' });
  for (const p of pairs) {
    const now = remember({ text: p.b.text, repo: p.repo, by: p.b.by, src: 'said' }), old = store.repo(p.repo).context.flatMap((g) => g.items).find((m) => m.text === p.a.text);
    if (now.status !== 'clash' && old && now.memory) change({ ids: [now.memory.id, old.id], action: 'clash', by: p.b.by });
  }
  inboxAdd((await mods.remember.settleList()).inbox.map(({ text, repo, by, link }) => ({ text, repo, by, link })));
  const { heard, said } = await import('../../src/now.mjs');
  for (const d of (await mods.now.desk()).reverse()) {
    const cwd = mods.repos.find((r) => r.slug === d.repo).paths[0];
    for (const text of [...d.asked].reverse()) heard({ session: 'seed-' + d.repo, agent: d.agent, cwd, prompt: text, at: d.at });
    if (d.state) said({ repo: d.repo, text: d.state.text, by: d.state.by });
  }
  store.writeAtomic(`${dir}/state/repeated.json`, JSON.stringify((await mods.repeated.repeated())));
}
