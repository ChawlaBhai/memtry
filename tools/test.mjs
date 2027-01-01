// npm test [words]: every *.test.mjs under test/, or only those with one of the words in their path. Node 20 can't look for them by pattern itself.
import { spawnSync } from 'node:child_process';
import { readdirSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const root = fileURLToPath(new URL('..', import.meta.url)), words = process.argv.slice(2);
const files = readdirSync(path.join(root, 'test'), { recursive: true }).filter((f) => f.endsWith('.test.mjs') && (!words.length || words.some((w) => f.includes(w)))).map((f) => path.join('test', f)).sort();
if (!files.length) { console.error('No test fits that.'); process.exit(1); }
process.exit(spawnSync(process.execPath, ['--test', '--test-force-exit', '--test-timeout=120000', ...files], { cwd: root, stdio: 'inherit' }).status ?? 1);
