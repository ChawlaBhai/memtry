// Opens the view on the invented brain: node cli/test/web/dev.mjs [--empty|--big] [--real] [--quiet] [--port=n] [--lan]
// --lan opens it to this network with one invented device let in and one asking, to look at the devices page.
// --real writes the invented brain with the real engine into MEMTRY_HOME, which has to be set to an empty folder.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fake } from './fake.mjs';
import { pots } from './png.mjs';
import { serve } from '../../src/server.mjs';
const has = (f) => process.argv.includes(f), port = +(process.argv.find((a) => a.startsWith('--port='))?.slice(7) || 0);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-dev-')); process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true })); for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => process.exit());
const pictures = pots.map((b, i) => { const p = path.join(dir, `test-tile-${i + 1}.png`); fs.writeFileSync(p, b); return p; });
const mods = fake({ pictures, empty: has('--empty'), big: has('--big') ? 1500 : 0 });
if (has('--real')) await (await import('./seed.mjs')).seed(mods);
const s = await serve({ port, control: process.env.MEMTRY_DEV_CONTROL || '', mods: has('--real') ? undefined : mods, ...(has('--lan') ? { lan: { dir: path.join(dir, 'state'), port: 0 } } : {}) }), { url } = s;
if (has('--lan')) { await s.lan.start(); s.lan.add('Kabir’s laptop', 'use', '192.168.1.31'); s.lan.add('The studio iPad', 'view', '192.168.1.40'); s.lan.pair({ name: 'Asha’s phone' }, '192.168.1.23'); }
console.log(url);
if (!has('--quiet') && !has('--empty') && !has('--real')) { const A = ['codex', 'claude', 'cursor', 'gemini'], R = mods.repos.map((r) => r.slug); let i = 0; setInterval(() => { i++; mods.act(i % 3 ? 'recall' : 'write', A[i % 4], R[(i * 5) % R.length], 1 + (i % 4)); }, 3500); }
