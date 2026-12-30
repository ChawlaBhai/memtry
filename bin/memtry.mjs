#!/usr/bin/env node
// Hooks run on every prompt, so they load only what they need.
const [cmd, ...rest] = process.argv.slice(2);
if (Number(process.versions.node.split('.')[0]) < 20) {
  if (cmd === 'hook') process.exit(0);
  console.error(`Memtry needs Node 20 or newer. This is ${process.version}. Get a new one at https://nodejs.org`);
  process.exit(1);
}
if (!process.env.MEMTRY_HOME) { // the copy inside a brain serves that brain, wherever it is
  const [{ fileURLToPath }, path, os] = await Promise.all([import('node:url'), import('node:path'), import('node:os')]);
  const app = path.dirname(path.dirname(fileURLToPath(import.meta.url))), brain = path.dirname(app);
  const plain = path.join(os.homedir(), '.memtry');
  if (path.basename(app) === 'app' && brain !== plain && (await import('node:fs')).existsSync(path.join(brain, 'brain.json'))) process.env.MEMTRY_HOME = brain;
}
var newerApp;
async function newerCopy() {
  try {
    const [{ default: fs }, os, path, { newer }] = await Promise.all([import('node:fs'), import('node:os'), import('node:path'), import('../src/origin.mjs')]);
    const app = path.join(process.env.MEMTRY_HOME || path.join(os.homedir(), '.memtry'), 'app'), v = (f) => JSON.parse(fs.readFileSync(f, 'utf8')).version;
    newerApp = path.join(app, 'bin', 'memtry.mjs');
    return fs.existsSync(newerApp) && newer(v(path.join(app, 'package.json')), v(new URL('../package.json', import.meta.url))) > 0;
  } catch { return false; }
}
process.stdout.on('error', () => process.exit(0)); // the reader went away
if (cmd === 'hook') {
  setTimeout(() => process.exit(0), 8000).unref(); // never hold an agent up
  try { await (await import('../src/hooks.mjs')).runHook(rest); } catch (e) {
    try { // even a broken install stays quiet, and leaves a line for memtry doctor
      const [fs, os, path] = await Promise.all([import('node:fs'), import('node:os'), import('node:path')]);
      const dir = path.join(process.env.MEMTRY_HOME || path.join(os.homedir(), '.memtry'), 'state');
      if (fs.existsSync(path.dirname(dir))) { fs.mkdirSync(dir, { recursive: true }); fs.appendFileSync(path.join(dir, 'hooks.log'), `${new Date().toISOString()} load: ${String(e?.message).slice(0, 200)}\n`); }
    } catch {}
  }
  process.exit(0);
} else if (cmd === 'mcp') {
  await (await import('../src/mcp.mjs')).serveStdio(rest);
} else if (cmd !== 'install-app' && await newerCopy()) { // npx may bring an old Memtry back from its cache; the one in the brain wins
  process.argv[1] = newerApp; await import((await import('node:url')).pathToFileURL(newerApp));
} else {
  const { main } = await import('../src/commands.mjs');
  process.exitCode = await main(process.argv.slice(2));
}
