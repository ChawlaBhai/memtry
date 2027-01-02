// What a person types. Every command ends with one clear next step, or none.
import { INSTALL, RUN, fromSite, exact, latest, newer } from './origin.mjs';
import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import * as store from './store.mjs';
import * as ui from './ui.mjs';
import { mask, findSecrets } from './text.mjs';

const { fail } = store;
const { say, dim, bold, blue, green, amber, red, n, cut, plain, flat } = ui;
const tell = (t) => say(ui.commands(t)); // our own words, with commands the person can type
const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const tilde = (p) => (String(p).startsWith(os.homedir()) ? '~' + String(p).slice(os.homedir().length) : String(p));
const size = (b) => (b < 1e6 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1e6).toFixed(1)} MB`);
const version = () => JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;

/** Splits arguments into words and options. `flags` take no value. */
export function args(list, flags = []) {
  const o = { _: [], rest: [] };
  for (let i = 0; i < list.length; i++) {
    const a = list[i];
    if (a === '--') { o.rest = list.slice(i + 1); break; }
    const m = /^--([a-z][\w-]*)(?:=(.*))?$/s.exec(a);
    if (a === '-y') o.yes = true;
    else if (!m) o._.push(a);
    else if (m[2] !== undefined) put(o, m[1], m[2]);
    else if (['yes', 'all', 'help', ...flags].includes(m[1]) || i + 1 >= list.length) put(o, m[1], true);
    else put(o, m[1], list[++i]);
  }
  return o;
}
const put = (o, k, v) => { o[k] = k in o ? [].concat(o[k], v) : v; };

/** Copies this Memtry into the brain folder, so agents start a local copy that works offline. */
export function installApp() {
  const to = path.join(store.home(), 'app');
  let here = ROOT, there = to;
  try { here = fs.realpathSync(ROOT); there = fs.realpathSync(to); } catch {}
  if (here === there) return { path: to, changed: false };
  const parts = ['bin', 'src', 'web', 'package.json'].filter((p) => fs.existsSync(path.join(ROOT, p)));
  const list = (root) => parts.flatMap((p) => { const f = path.join(root, p); return fs.existsSync(f) ? (fs.statSync(f).isDirectory() ? fs.readdirSync(f, { recursive: true }).map((x) => path.join(p, String(x))) : [p]) : []; }).filter((x) => fs.statSync(path.join(root, x)).isFile()).sort();
  const same = () => { const a = list(ROOT), b = list(to); return a.join() === b.join() && a.every((f) => fs.readFileSync(path.join(ROOT, f)).equals(fs.readFileSync(path.join(to, f)))); };
  return store.withLock(() => {
    if (same()) return { path: to, changed: false };
    const fresh = `${to}.new`, old = `${to}.old`;
    fs.rmSync(fresh, { recursive: true, force: true }); fs.rmSync(old, { recursive: true, force: true });
    for (const p of parts) fs.cpSync(path.join(ROOT, p), path.join(fresh, p), { recursive: true });
    if (fs.existsSync(to)) fs.renameSync(to, old);
    try { fs.renameSync(fresh, to); } catch (e) { if (fs.existsSync(old)) fs.renameSync(old, to); throw e; }
    fs.rmSync(old, { recursive: true, force: true });
    return { path: to, changed: true };
  });
}

const connects = () => import('./connect/index.mjs');
const memories = () => store.repos().reduce((t, r) => t + r.count, 0);
/** The agent in whose shell this runs, by the mark it leaves there. '' for a person in a terminal. */
const shellAgent = (e = process.env) => Object.entries({ claude: ['CLAUDECODE'], codex: ['CODEX_SANDBOX', 'CODEX_THREAD_ID', 'CODEX_CI'], gemini: ['GEMINI_CLI'], cursor: ['CURSOR_AGENT'], opencode: ['OPENCODE'], antigravity: ['ANTIGRAVITY_AGENT'], copilot: ['COPILOT_CLI'], cline: ['CLINE_ACTIVE'] }).find(([, l]) => l.some((k) => e[k]))?.[0] ?? '';
/** The repo somebody means, or an answer that helps: the nearest names. */
async function slugFor(name, more = '') {
  try { return (await import('./mcp.mjs')).slugOf(name); } catch (e) {
    if (e.status !== 404) throw e;
    const near = (await import('./mcp.mjs')).nearTo(name, true);
    throw fail(`There is no repo called "${flat(name)}".${near.length ? ` Did you mean ${near.join(' or ')}?` : ' memtry repos lists them.'}${more}`, 404);
  }
}
const count = (v, preset) => { if (v === undefined) return preset; const x = Number(v); if (!Number.isInteger(x) || x < 1) throw fail(`"${flat(v)}" is not a number.`); return x; };
const needWords = (o, what) => { const t = o._.join(' ').trim(); if (!t) throw fail(what); return t; };
function outcome(r) {
  const m = r.memory;
  const line = { saved: green('Saved.'), changed: green('Changed.'), state: green('Noted.'), known: 'Known already.', clash: amber('Saved, but it disagrees with something.'), secret: amber('Saved without the secret in it.'), waiting: 'It waits in the inbox.', playbook: green(`Written into the playbook, under ${r.section}.`) }[r.status] ?? 'Done.';
  say(`${line}${m ? ` ${dim(`${flat(m.repo ?? '')} [${m.id}]`)}` : ''}`);
  if (r.status === 'state') say(dim(`  ${r.note}`));
  if (r.status === 'changed' && m.was) say(`  ${dim(`before, ${m.was.at}`)} ${cut(m.was.text)}`);
  for (const x of r.closed ?? []) say(`  ${dim('closes the open item')} ${cut(x.text)}`);
  const open = r.close?.filter((x) => x.open) ?? [];
  const like = r.close?.filter((x) => x.alike) ?? [];
  for (const x of open) say(`  ${dim('still open')} ${cut(x.text)} ${dim(`[${x.id}]`)}`);
  if (open.length) ui.next(`memtry done ${open[0].id}`, 'if this finishes it');
  if (like.length && r.status !== 'clash') { for (const x of like) say(`  ${amber('Can both be true?')} earlier: ${cut(x.text, ui.width() - 40)} ${dim(`[${x.id}]`)}`); ui.next(`memtry remember "..." --replaces ${like[0].id}`, 'if only the new one is right'); }
  if (r.status === 'clash') { for (const o of r.others) say(`  ${dim('earlier')} ${cut(o.text)} ${dim(`[${o.id}]`)}`); say(`  ${dim('now')}     ${cut(m.text)} ${dim(`[${m.id}]`)}`); ui.next('memtry inbox', 'say which one is right'); }
  if (r.status === 'secret') ui.next('memtry vault add NAME', 'if you want the secret kept safely');
}

// ---------------------------------------------------------------- setup

/** Opens the browser. The address holds a key that works once, and others on this computer can read a program's arguments, so on a Mac it goes in through a pipe. */
async function browse(url) {
  if (process.platform === 'darwin') {
    const r = spawnSync('osascript', ['-'], { input: `open location "${url}"`, stdio: ['pipe', 'ignore', 'ignore'], timeout: 10_000 });
    if (r.status === 0) return;
  }
  const [cmd, a] = process.platform === 'darwin' ? ['open', [url]] : process.platform === 'win32' ? ['rundll32', ['url.dll,FileProtocolHandler', url]] : ['xdg-open', [url]];
  await new Promise((ok) => { try { const c = spawn(cmd, a, { stdio: 'ignore', detached: true }); c.on('error', ok); c.on('spawn', ok); c.unref(); } catch { ok(); } }); // the address is printed anyway
}

const progress = { done: [] }; // what this run has finished, for when it is stopped halfway
const kept = () => { const i = progress.done.findIndex((x) => /saved$/.test(x)), was = i < 0 ? 0 : parseInt(progress.done[i], 10); progress.done[i < 0 ? progress.done.length : i] = `${was + 1} ${was ? 'things' : 'thing'} you said saved`; };
const soFar = () => (progress.done.length ? `Stopped. Done so far: ${progress.done.join(', ')}. Run ${ui.command()} again for the rest.` : `Stopped. Nothing was changed. Run ${ui.command()} again when it suits you.`);

async function connectAll(o) {
  const c = await connects(), here = c.agents().filter((a) => a.installed);
  let open = here.filter((a) => !a.connected);
  if (!here.length) { tell('No AI agents were found on this computer. When you install one, run: memtry connect'); return []; }
  say(`Found ${n(here.length, 'agent')}: ${here.map((a) => a.name).join(', ')}.`);
  const ready = here.filter((a) => a.connected);
  if (ready.length) say(dim(`Connected already: ${ready.map((a) => a.name).join(', ')}.`));
  if (typeof o.agents === 'string') {
    const want = o.agents.split(',').map((x) => x.trim()).filter(Boolean);
    for (const id of want) if (!here.some((a) => a.id === id)) throw fail(`"${flat(id)}" is not an agent on this computer. Here are: ${here.map((a) => a.id).join(', ')}.`);
    open = open.filter((a) => want.includes(a.id));
  }
  if (!open.length) return ready;
  say('\nThis is what connecting changes. Each file is backed up first, and one command puts it all back.\n');
  const good = [];
  for (const a of open) {
    try { const text = plain(c.plan(a.id).text); good.push(a); say(text.split('\n').filter((l) => !/^Each file is backed up/.test(l)).map((l, i) => (i ? `     ${l}` : bold(open.length > 1 ? `  ${good.length}  ${l}` : `  ${l}`))).join('\n')); } catch (e) { say(`     ${bold(a.name)}\n     ${red('Left alone.')} ${plain(e.message)}`); }
  }
  if (!good.length) return ready;
  const picked = ui.interactive() ? await ui.pick(`\nConnect ${good.length === 1 ? good[0].name : `these ${good.length}`}?`, good.length) : o.yes ? good.map((_, i) => i) : [];
  if (!picked.length) { tell('No agent was connected now. memtry connect does it later.'); return ready; }
  const done = [];
  for (const i of picked) {
    const a = good[i];
    try { const r = c.connect(a.id); done.push(a); progress.done.push(`${a.name} is connected`); say(`${green('✓')} ${plain(r.text)}`); } catch (e) { say(`${red('✗')} ${a.name}: ${plain(e.message)}`); }
  }
  const left = good.filter((_, i) => !picked.includes(i));
  (await import('./newcomers.mjs')).told(left.map((a) => a.id), 'asked');
  if (done.length && ui.interactive() && store.open().settings.future === undefined) store.updateSettings({ future: await ui.yes('When you install another agent later, connect it by itself too?', { preset: false, fallback: false }) });
  if (left.length) tell(dim(`Not connected: ${left.map((a) => a.name).join(', ')}. Any time: memtry connect ${left[0].id}`));
  return [...ready, ...done];
}

async function doScan(o) {
  const s = await import('./scan/index.mjs'), B = await import('./begin.mjs'), chats = s.sources().filter((x) => x.found), dirs = o.sources ? [] : B.homes().map((f) => ({ id: f.path, name: f.path, folder: true, chats: f.projects, unseen: f.unseen }));
  const found = [...chats, ...(chats.length || dirs.some((d) => d.chats) ? dirs : [])];
  if (!found.length) { say('No past chats and no projects were found on this computer. Your brain grows as you work.'); return null; }
  say('Memtry can look through this computer to find your projects: what your old chats say, and in your project folders the documents, the code and git. It only reads, and it sends nothing anywhere.');
  say(dim(`${B.NEVER}\n`));
  found.forEach((x, i) => say(`  ${found.length > 1 ? `${i + 1}  ` : ''}${bold(x.name.padEnd(20))} ${x.folder ? (x.unseen ? dim('not looked at yet; your Mac may ask first') : n(x.chats, 'project')) : n(x.chats, 'chat')}${x.bytes > 1e6 ? dim(`, ${Math.round(x.bytes / 1e6)} MB`) : ''}`));
  say();
  let pick = found;
  if (typeof o.sources === 'string') { const want = o.sources.split(',').map((x) => x.trim()); for (const id of want) if (!chats.some((x) => x.id === id)) throw fail(`No chats of "${flat(id)}" were found. Here are: ${found.map((x) => x.id).join(', ')}.`); pick = found.filter((x) => want.includes(x.id)); }
  else if (ui.interactive()) {
    pick = (await ui.pick(found.length === 1 ? `Read ${found[0].folder ? '' : 'the chats of '}${found[0].name}?` : `Read all ${found.length}?`, found.length)).map((i) => found[i]);
  } else if (!o.yes) { tell('Run memtry scan in a terminal, or add --yes to say yes to all of them.'); return null; }
  if (!pick.length) { say('Nothing was read.'); return null; }
  const first = ui.interactive() && !B.saved().agreed ? await firstQuestions(B) : {}, all = { folders: dirs.map((d) => ({ path: d.id })), chats: chats.map((c) => ({ id: c.id, name: c.name })) };
  if (first === null) { say('Nothing was read.'); return null; }
  const out = B.strike([...found.filter((x) => !pick.includes(x)).map((x) => (x.folder ? x.id : x.name)), ...String(first.private ?? '').split(/[,\n]|\band\b/).filter((x) => !B.NOTHING.test(x))], all), was = B.saved(), allowed = { yes: 'in the terminal', agreed: store.nowIso(), folders: pick.filter((x) => x.folder).map((x) => x.id), out: { folders: [...new Set([...(was.out?.folders ?? []).filter((f) => !pick.some((x) => x.id === f)), ...out.folders])], agents: out.agents, words: [...new Set([...(was.out?.words ?? []), ...out.words])] }, answers: Object.keys(first).length ? { ...first, private: undefined } : was.answers };
  if (!o.sources) B.keep(allowed); // --sources reads some old chats again and changes nothing else
  const shut = B.shutOf(allowed), hush = B.hushed(allowed);
  const bar = ui.progress(), started = Date.now();
  let result;
  try { result = await s.scan({ sources: pick.filter((x) => !x.folder).map((x) => x.id), folders: allowed.folders.map(store.expand), skip: shut, hush, onProgress: (p) => bar.show(p.step === 'reading' ? `Reading ${p.source}: ${p.total ? Math.round((100 * p.bytes) / p.total) : 0}%, ${p.chats} chats` : `${p.step[0].toUpperCase()}${p.step.slice(1)}...`) }); } finally { bar.done(); }
  result.projects = result.projects.filter((p) => !hush(p.name) && !(p.paths.length && p.paths.every(shut)));
  const list = result.projects;
  say(`Read ${n(result.chats, 'chat')} in ${Math.max(1, Math.round((Date.now() - started) / 1000))} s and found ${n(list.length, 'project')}.\n`);
  const skipped = (result.agents ?? []).flatMap((a) => a.skipped.map((x) => `${x.count} of ${a.name}: ${x.why}`));
  if (skipped.length) say(dim(`Skipped chats: ${plain(skipped.slice(0, 6).join('; '))}${skipped.length > 6 ? ' and more' : ''}.\n`));
  for (const p of list.slice(0, 40)) say(`  ${bold(cut(p.name, 28).padEnd(28))} ${dim(cut([p.days && n(p.days, 'day'), p.chats?.length && n(p.chats.length, 'chat'), p.about].filter(Boolean).join(', '), ui.width() - 34))}`);
  if (list.length > 40) say(dim(`  and ${list.length - 40} more`));
  if (result.left_out?.length) {
    say(dim(`\nLeft out ${n(result.left_out.length, 'folder')} that ${result.left_out.length === 1 ? 'doesn\'t' : 'don\'t'} look like yours.${o['left-out'] ? '' : ui.commands(' See them with: memtry scan --left-out')}`));
    if (o['left-out']) for (const l of result.left_out) say(dim(`  ${cut(`${tilde(l.path)}: ${l.why}`)}`));
  }
  if (!list.length) return result;
  say();
  if (!(await ui.yes(`Put ${list.length === 1 ? 'it' : 'these'} in your brain? You can rename or remove any of them later.`, { fallback: !!o.yes }))) { say('Nothing was saved.'); return null; }
  const keep = o.keep === true || await ui.yes('Also keep a private copy of your own messages, so old chats stay searchable? Some agents delete chats after 30 days.', { fallback: false });
  const done = await s.apply(result, { keep });
  store.updateSettings({ scanned: store.nowIso() });
  if (!o.sources) B.keep({ chats: keep, scan: { done: store.nowIso(), projects: done.repos.length, chats: result.chats } });
  progress.done.push(`${n(done.repos.length, 'project')} from your chats`);
  say(`${green('✓')} ${n(done.repos.length, 'project')}, ${n(done.memories, 'memory', 'memories')} and ${n(done.files, 'file')} noted.${done.kept ? ` ${n(done.kept, 'chat')} kept.` : ''}`);
  await offer(result, done);
  return done;
}
/** The five questions before anything is read. null when the person closes the terminal. */
async function firstQuestions(B) {
  say(`\n${bold('Five short questions first.')} ${dim('They help Memtry read the right things. Enter skips one.')}`);
  const a = {};
  for (const [key, q] of B.FIRST) { const t = await ui.ask(`\n  ${q}\n  >`); if (t === null) return null; if (t) a[key] = t; }
  const k = await B.answered(a, 'you'); if (k) progress.done.push(`${k} ${k === 1 ? 'answer' : 'answers'} of yours saved`);
  say();
  return a;
}
/** What the person kept repeating or clearly laid down in old chats: one yes each. What isn't answered waits in the inbox. */
async function offer(result, done) {
  const { offers } = await import('./offers.mjs'), { inboxAdd } = await import('./remember.mjs'), { repeated } = await import('./repeated.mjs'), { similar } = await import('./text.mjs');
  const again = repeated(), said = offers(result, done.repos).filter((x) => !again.some((r) => similar(r.text, x.text) > 0.45 || r.times.some((t) => similar(t.quote, x.text) > 0.9)));
  const added = inboxAdd(said.map((x) => ({ ...x, src: 'said', by: 'scan' })));
  if (!again.length && !added.length) return;
  if (!ui.interactive()) { const w = again.length + added.length; tell(`${n(w, 'thing')} you laid down in old chats ${w === 1 ? 'waits' : 'wait'} for your yes: memtry inbox`); return; }
  if (!(await askRepeated(again)) || !added.length) return;
  say(`\n${bold('You also said this. Should every agent know it?')}`);
  for (const x of added) if (!(await askHeard(x))) return;
}
const YN = { y: ['yes', 'haan', 'ha', 'si', 'oui', 'ja'], n: ['no', 'nahi', 'non', 'nein'], w: [] };
/** false when there is nobody to answer any more */
async function askRepeated(l) {
  if (!l.length) return true;
  const { answerRepeated } = await import('./repeated.mjs');
  say(`\n${bold('Things you kept telling your agents')}\nSay yes and none of them has to hear it again.`);
  for (const r of l) {
    say(`\n  "${cut(r.text)}" ${dim(`[${r.id}]`)}\n  ${dim(`${n(r.count, 'time')} in ${n(r.chats, 'chat')}, last on ${flat(r.times[0].at).slice(0, 10)}${r.repo === 'you' ? '' : `, always in ${flat(store.repo(r.repo).name)}`}`)}`);
    if (!ui.interactive()) continue;
    const a = await ui.choose(dim('  Keep it as a rule? y, n, w to write it better. Enter for later:'), YN);
    if (a === null) return false;
    const text = a === 'w' ? await ui.ownWords('  Your words:') : undefined;
    if (!a || text === null) continue;
    answerRepeated(r.id, { yes: a !== 'n', text });
    if (a !== 'n') kept();
  }
  return true;
}
async function askHeard(x) {
  const { change } = await import('./remember.mjs');
  say(`\n  ${cut(x.text, 400)} ${dim(`[${x.id}] ${flat(x.repo)}, ${flat(x.by)}, ${flat(x.at).slice(0, 10)}`)}`);
  if (!ui.interactive()) return true;
  const a = await ui.choose(dim('  Save it? y, n, w to write it better. Enter for later:'), YN);
  if (a === null) return false;
  const text = a === 'w' ? await ui.ownWords('  Your words:') : undefined;
  if (!a || text === null) return true;
  change({ id: x.id, action: a === 'n' ? 'forget' : 'confirm', ...(text ? { text } : {}) });
  say(green(a === 'n' ? '  Left out.' : '  Saved.'));
  if (a !== 'n') kept();
  return true;
}

/** What setting up has not done yet: agents that are here but not connected, and the look through old chats. */
async function undone() {
  const agents = (await connects()).agents().filter((a) => a.installed && !a.connected);
  let chats = 0;
  if (!store.open().settings.scanned) try { chats = (await import('./scan/index.mjs')).sources().reduce((t, x) => t + (x.found ? x.chats : 0), 0); } catch {}
  return [agents.length && `connect ${agents.map((a) => a.name).join(', ')}`, chats && `find your projects in ${n(chats, 'old chat')}`].filter(Boolean).join(', and ');
}

async function setup(o) {
  ui.title('Memtry');
  say('One brain on this computer that all your AI agents share.');
  say(dim(`It lives in ${tilde(store.home())} as plain text files. No account, nothing is sent anywhere.\n`));
  if (!ui.interactive() && !o.yes) { say(`Run ${RUN} in a terminal to set it up, or add --yes to agree to everything.`); return 1; }
  ui.onStop(soFar);
  const stop = () => { say(`\n${soFar()}`); process.exit(130); };
  process.once('SIGINT', stop); // also while the scan reads
  store.open();
  installApp();
  const agents = await connectAll(o);
  say();
  const before = store.open().settings.scanned;
  if (before && !o.sources && !o.keep) tell(dim(`Your old chats were read on ${flat(before).slice(0, 10)}. memtry scan reads them again.`));
  else await doScan(o);
  process.off('SIGINT', stop);
  const packets = (await import('./onboard.mjs')).tally().waiting + store.repos().filter((r) => r.kind === 'project' && r.paths.length).length;
  store.updateSettings({ ready: true });
  say(`\n${amber('●')} ${bold(`Your brain has ${n(store.repos().length - 1, 'project')} and ${n(memories(), 'memory', 'memories')}.`)}`);
  if (agents.length && packets) {
    const one = agents.find((a) => a.parts?.command !== null) ?? agents[0];
    say(`\nThat was the quick part. ${bold('Your agent does the rest:')} open ${one.name} and type ${blue('/memtry-onboarding')}.\nIt reads every document of your projects and the best of your old chats, and writes down the decisions, the reasons and how you like things. It tells you first how much there is to read, and you choose. Until then the brain only knows plain facts.`);
  }
  if (ui.command() !== 'memtry') say(dim(`\nTo type just memtry from now on: ${INSTALL}`));
  ui.next('memtry open', agents.length ? `see your brain. ${agents[0].name} uses it from its next session` : 'see your brain');
  return 0;
}

async function status(o = {}, bare = false) {
  const { settleList } = await import('./remember.mjs'), { log, numbers } = await import('./history.mjs');
  const s = settleList(), c = (await connects()).agents().filter((a) => a.connected), last = log({ limit: 1 })[0], u = numbers();
  ui.title('Memtry');
  say(`  ${bold(n(u.memories, 'memory', 'memories'))} in ${n(u.repos, 'repo')}`);
  say(`  Connected: ${c.length ? c.map((a) => a.name).join(', ') : 'no agents yet'}`);
  if (u.given) say(`  Agents were helped ${n(u.given, 'time')} since ${u.since.slice(0, 10)}, with ${n(u.tokens, 'token')} in all`);
  { const l = (await import('./onboard.mjs')).progressLine(); if (l) say(`  ${amber('●')} ${plain(ui.commands(l))}`); }
  if (last) say(dim(`  Last change: ${cut(`${flat(last.by)}, ${ago(last.at)}: ${last.items?.[0]?.text ?? last.why}`, ui.width() - 16)}`));
  const H = await import('./health.mjs'), safe = H.safety();
  if (u.memories) tell(safe.ok ? dim(`  ${plain(safe.text)}`) : `  ${amber('!')} ${plain(safe.text)}`);
  const ver = H.version(version(), newer);
  tell(ver.ok ? dim(`  ${ver.text}`) : `  ${amber('!')} ${ver.text}`);
  if (!store.canWrite()) tell(`  ${amber('!')} ${store.TOO_NEW}`);
  for (const d of H.damage()) tell(`  ${amber('!')} ${plain(d)}`);
  try { tell(dim(`  ${(await import('./view.mjs')).line().text}`)); const r = (await import('./remote.mjs')).remote(); if (r) tell(`  ${amber('!')} Agents on this computer use the brain on ${r.host}, not this one. memtry use off goes back`); } catch { /* the rest still stands */ }
  const w = s.disputes.length + s.inbox.length + (await import('./repeated.mjs')).repeated().length, left = bare ? await undone() : '';
  if (left) {
    say(`\n  ${amber('Not done yet:')} ${plain(left)}.`);
    if (o.yes || await ui.yes('  Do it now?', { preset: false, fallback: false })) { say(); return setup(o); }
    if (!w) { ui.next('memtry setup', 'the rest, whenever you like'); return 0; }
  }
  if (w) ui.next('memtry inbox', `${n(w, 'thing')} to settle`); else if (!c.length) ui.next('memtry connect', 'connect your agents'); else ui.next('memtry open', 'see your brain');
  return 0;
}
const ago = (iso) => { iso = flat(iso); const m = (Date.now() - Date.parse(iso)) / 6e4; return m < 1 ? 'just now' : m < 60 ? `${Math.round(m)} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : iso.slice(0, 10); };

// ---------------------------------------------------------------- commands

const HELP = [
  ['Every day'], ['memtry', 'set up, or see how things stand'], ['memtry open', 'your brain, in the browser'], ['memtry now [repo]', 'where the work stands, to carry on in any agent'], ['memtry brief <repo>', 'how to work on it: folders, commands, what is live, rules, what is open'], ['memtry remember "..."', 'save something (--repo name; agents add --src said, seen or guess)'], ['memtry recall "..."', 'what an agent would be told (--repo name, --deep for old chats)'], ['memtry inbox', 'confirm what was heard, settle what disagrees'], ['memtry copy [repo]', 'a brief for ChatGPT or any web AI, on the clipboard'],
  ['Looking around'], ['memtry repos', 'all repos'], ['memtry show <repo>', 'one repo in full'], ['memtry check [repo]', 'how much an agent would know about each project, and what is missing'], ['memtry log [repo]', 'every change'], ['memtry diff <change>', 'what a change did'], ['memtry undo <change>', 'take a change back'], ['memtry restore <change> [repo]', 'a repo as it was then'], ['memtry done <id>', 'close an open item'], ['memtry private <repo>', 'only in its own folder, or when you name it (--no: open again)'], ['memtry merge <repo> <into>', 'two projects that are really one'],
  ['memtry forget <id>', 'remove one memory'], ['memtry now --clear [repo]', 'forget what was asked last (--off: never note it)'],
  ['Filling it'], ['memtry scan', 'find your projects in past chats and your folders'], ['memtry onboarding [repo]', 'how far your agent is with reading, and what was left out and why'], ['memtry import <file>', 'a ChatGPT or Claude export, CLAUDE.md, any Markdown'],
  ['Agents'], ['memtry connect [agent]', 'let an agent use the brain'], ['memtry connect --future', 'also connect agents you install later, by themselves (--off takes it back)'], ['memtry disconnect [agent]', 'take it out again, exactly'], ['memtry nudge on|off', 'whether an agent that saved nothing after real work is reminded once (on unless you say off)'], ['memtry doctor', 'find and explain problems'], ['memtry update', 'get the newest Memtry, after checking its SHA-256'], ['memtry uninstall', 'take Memtry out of every agent and off this computer (--keep leaves the brain where it is)'],
  ['Secrets'], ['memtry vault add <NAME>', 'keep a secret in your keychain (vault list, vault remove)'], ['memtry run --with <NAME> -- <command>', 'use it without showing it'],
  ['Keeping it safe'], ['memtry backup [file]', 'the whole brain in one file, no git needed (--no-chats)'], ['memtry restore-backup <file>', 'bring a backup back, here or on a new computer'],
  ['The view'], ['memtry stop', 'close the view (it comes back with the next agent session)'], ['memtry view on|off', 'whether it starts by itself when agents work (on unless you say off)'],
  ['Other devices'], ['memtry lan', 'open the view to phones and computers on the same network; each one waits for your yes (memtry lan off closes it)'], ['memtry devices', 'who is let in and who is asking (approve <code>, deny <code>, remove <name>, add <name>; --view for looking only)'], ['memtry use <address> <code>', 'on another computer: its agents use the brain that lives here (memtry use off undoes it)'],
  ['Sharing'], ['memtry share <repo>', 'one file for somebody else, private parts removed'], ['memtry add <file|address|owner/repo>', 'borrow somebody\'s pack'], ['memtry sync [git address]', 'the same notes on your other computers, then by itself after changes (--manual, --auto). The history, inbox and vault stay here: memtry backup'],
];

const C = {
  async setup(o) { return setup(o); },
  async status(o) { return status(o); },
  help(o) {
    ui.title('Memtry');
    const more = o._[0] === 'more', from = HELP.findIndex((x, i) => i && x.length === 1);
    for (const [a, b] of more ? HELP.slice(from) : HELP.slice(1, from)) say(b === undefined ? `\n${bold(a)}` : `  ${blue(a.padEnd(40))} ${dim(b)}`);
    if (ui.command() !== 'memtry') say(dim(`\nmemtry stands for ${RUN} here. To type just memtry: ${INSTALL}`));
    if (!more) ui.next('memtry help more', 'everything else');
    return 0;
  },
  async now(o) {
    store.open();
    const { clear, desk, keyOf, now, nowText, on } = await import('./now.mjs'), { repoAt } = await import('./recall.mjs');
    const here = o._.length ? await slugFor(o._.join(' ')) : repoAt(process.cwd()), slug = here === 'you' ? null : here;
    if (o.off || o.on) {
      if (o.off && o.on) throw fail('Give one of --off and --on.');
      store.updateSettings({ now: !!o.on });
      if (o.off) clear();
      say(o.on ? 'On. Agents see again where the work stands.' : 'Off. Nothing is noted about where the work stands any more, and what was noted is gone. memtry now --on turns it on again.');
      return 0;
    }
    if (o.clear) {
      const key = slug ?? keyOf(process.cwd()), k = clear(key || undefined);
      say(!k ? 'Nothing was noted.' : key ? `Cleared for ${plain(slug ? store.repo(slug).name : path.basename(process.cwd()))}. The memories stay.` : `Cleared for ${n(k, 'project')}. The memories stay.`);
      return 0;
    }
    if (!on()) { say('This is turned off. memtry now --on turns it on.'); return 0; }
    const text = slug ? nowText(slug) : desk(3).map((r) => nowText(r.repo) || `# Now: ${r.name}\n\n- Last touched on ${r.at.slice(0, 10)}\n`).join('\n');
    say(text ? plain(text.trimEnd()) : 'Nothing yet. It fills by itself once a connected agent works in a project.');
    if (slug && now(slug)) ui.next(`memtry copy ${slug}`, 'the whole brief, for an agent that is not connected');
    return 0;
  },
  async onboarding(o) {
    store.open();
    const { progress: at, progressLine } = await import('./onboard.mjs'), { coverage, lookedAt } = await import('./reading.mjs');
    if (o._.length) {
      const slug = await slugFor(o._.join(' ')), c = coverage(slug); if (!c) { say(`The documents of ${plain(store.repo(slug)?.name ?? slug)} were not read yet.`); ui.next('/memtry-onboarding', 'in any connected agent'); return 0; }
      say(`${bold(plain(store.repo(slug).name))}: ${c.read} of ${n(c.files, 'document')} read, ${n(c.wordsRead, 'word')}${c.skipped ? `, ${c.skipped} skipped` : ''}${c.waiting ? `, ${c.waiting} waiting` : ''}${c.later ? `, ${c.later} for another day: tell your agent to read ${plain(store.repo(slug).name)} in full` : ''}.\n`);
      for (const f of c.list) say(`  ${f.state === 'read' ? green('✓') : f.state === 'skipped' ? dim('-') : amber('·')} ${cut(f.rel, 60).padEnd(60)} ${dim(cut(f.state === 'waiting' ? (f.changed ? 'changed since it was read' : 'not read yet') : f.state === 'later' ? 'for another day' : `${f.why || flat(f.at).slice(0, 10)}${f.by ? `, ${flat(f.by)}` : ''}`, 60))}`);
      if (c.left.length) { say(dim('\nLeft out:')); for (const l of c.left) say(dim(`  ${cut(`${l.path}${l.n > 1 ? ` (${l.n})` : ''}: ${l.why}`)}`)); }
      return 0;
    }
    const p = at(); if (!p) { say('Onboarding has not begun. Any connected agent leads you through it: it asks first, and reads nothing without your yes.'); ui.next('/memtry-onboarding', 'typed into your agent'); return 0; }
    say(progressLine() || 'Onboarding is done.'); if (p.projects.length) say();
    for (const x of p.projects) say(`  ${bold(cut(x.name, 28).padEnd(28))} ${dim(`${x.read} of ${n(x.files, 'document')} read${x.skipped ? `, ${x.skipped} skipped` : ''}${x.changed ? `, ${x.changed} changed since` : ''}${x.later ? `, ${x.later} for another day` : ''}, ${n(x.saved, 'memory', 'memories')}`)}`);
    const more = lookedAt()[0]; if (more) ui.next(`memtry onboarding ${more}`, 'every document of one project, and why some were left out');
    return 0;
  },
  async done(o) { const { change } = await import('./remember.mjs'); if (!o._[0]) throw fail('Give the id of the open item, the short code in [brackets].'); const r = change({ id: o._[0], action: 'done' }); say(`${green('Done')}: ${cut(r.others[0].text)}`); await undoHint(); return 0; },
  version() { say(version()); return 0; },

  async connect(o) {
    store.open(); installApp();
    if (o.future) { store.updateSettings({ future: !o.off }); say(o.off ? 'Off. A new agent is only named, and connected when you say so.' : 'On. An agent you install later is connected by itself, each file backed up first. memtry connect --future --off takes this back.'); if (!o.off) { const l = await (await import('./newcomers.mjs')).welcome(); if (l.length) say(`${green('✓')} Connected now: ${l.join(', ')}`); } return 0; }
    if (!o._.length) { const l = await connectAll(o); if (l.length) ui.next('memtry open', 'see your brain'); return 0; }
    const c = await connects();
    for (const id of o._) {
      const p = c.plan(id);
      if (!p.changes.length) { say(plain(p.text)); continue; }
      say(plain(p.text));
      if (!(await ui.yes('\nGo ahead?', { fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was changed.' : 'Nothing was changed. Add --yes to agree.'); return 1; }
      say(`${green('✓')} ${plain(c.connect(id).text)}`);
    }
    return 0;
  },
  async disconnect(o) {
    const c = await connects(), on = c.agents().filter((a) => a.connected || a.known).map((a) => a.id), ids = o._.length ? o._ : on;
    if (!ids.length) { say('No agent is connected.'); return 0; }
    if (!o._.length && !(await ui.yes(`Disconnect ${ids.join(', ')}? Your brain stays.`, { fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was changed.' : 'Nothing was changed. Name an agent, or add --yes for all.'); return 1; }
    for (const id of ids) say(plain(c.disconnect(id).text));
    say(dim(`\nYour brain is still in ${tilde(store.home())}.`));
    return 0;
  },
  async uninstall(o) {
    const c = await connects(), v = await import('./vault.mjs'), { today } = await import('./md.mjs'), h = store.home(), there = fs.existsSync(h);
    const on = c.agents().filter((a) => a.connected || a.known), kept = store.exists() ? v.list().filter((x) => x.kept) : [], box = v.keychain() ?? 'keychain';
    const line = 'npm uninstall -g memtry-cli memtry'; // the second name is what the package from our site was called
    if (!on.length && !there) { tell(`Memtry is not set up on this computer, so there is nothing to take out. If you installed the command: ${line}`); return 0; }
    ui.title('Uninstall Memtry');
    say(on.length ? `  Disconnect ${on.map((a) => a.name).join(', ')}, and put their settings back as they were.` : '  No agent is connected.');
    if (kept.length) say(`  Ask about the ${n(kept.length, 'secret')} in your ${box}: ${kept.map((x) => x.name).join(', ')}.`);
    if (there) say(`  ${o.keep ? 'Leave' : 'Set aside'} your brain in ${tilde(h)}${store.exists() ? `, with ${n(memories(), 'memory', 'memories')}` : ''}. It is never deleted unless you type the word.`);
    if (!(await ui.yes('\nGo on?', { preset: false, fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was changed.' : 'Nothing was changed. Add --yes to agree. Your brain is then set aside, not deleted.'); return 1; }
    let stuck = 0;
    if (there) try { const V = await import('./view.mjs'); if (await V.stop()) say(`${green('✓')} The view is closed.`); } catch { /* it closes by itself when the brain is gone */ }
    for (const a of on) { try { const r = c.disconnect(a.id); if (r.notes.some((x) => /could not be cleaned/.test(x))) stuck++; say(`${r.notes.length ? amber('!') : green('✓')} ${plain(r.text)}`); } catch (e) { stuck++; say(`${red('✗')} ${a.name}: ${plain(e.message)}`); } }
    if (stuck) { tell(`\n${n(stuck, 'agent')} could not be cleaned, so your brain stays where it is and nothing else was removed. Fix what is named above, then run memtry uninstall again.`); return 1; }
    if (kept.length) {
      if (o.vault || await ui.yes(`Remove ${kept.length === 1 ? kept[0].name : `these ${kept.length} secrets`} from your ${box}? ${kept.length === 1 ? 'Its value is' : 'Their values are'} gone for good then.`, { preset: false, fallback: false })) {
        for (const x of kept) try { v.remove(x.name); say(`${green('✓')} ${x.name} is out of your ${box}.`); } catch (e) { say(`${amber('!')} ${plain(e.message)}`); }
      } else say(`${kept.map((x) => x.name).join(', ')} ${kept.length === 1 ? 'stays' : 'stay'} in your ${box}, under "memtry".${ui.interactive() ? '' : ' Add --vault to remove them too.'}`);
    }
    if (there) {
      let fate = o.keep ? 'keep' : 'aside';
      if (!o.keep && ui.interactive()) for (;;) {
        const a = await ui.ask(`Your brain in ${tilde(h)}: Enter sets it aside, k keeps it where it is. To delete it for good, type delete:`);
        if (a === null) { fate = 'keep'; break; }
        if (!a || /^(s|aside)$/i.test(a)) break;
        if (/^(k|keep)$/i.test(a)) { fate = 'keep'; break; }
        if (a === 'delete') { fate = 'delete'; break; }
        say(dim('Press Enter, or type k, or the whole word delete.'));
      }
      if (fate === 'keep') { for (const x of ['app', 'index.json']) fs.rmSync(path.join(h, x), { recursive: true, force: true }); say(`Your brain stays in ${tilde(h)}. It is plain text; any editor opens it.`); }
      else if (fate === 'delete') { fs.rmSync(h, { recursive: true, force: true }); say(`${tilde(h)} is deleted.`); }
      else {
        let to; for (let i = 1; ; i++) { to = `${h}.removed-${today()}${i > 1 ? `-${i}` : ''}`; if (!fs.existsSync(to)) break; }
        fs.renameSync(h, to);
        say(`Your brain is set aside at ${tilde(to)}. Nothing uses it any more.\n${dim(`To delete it for good: rm -rf ${tilde(to)}`)}`);
      }
    }
    say(`\n${green('Memtry is out of your agents.')} Close and reopen any agent that is running now.`);
    say(`${dim('Last step, if you installed the command:')} ${blue(line)}`);
    return 0;
  },
  async scan(o) { store.open(); if (o.agreed) { await (await import('./begin.mjs')).runScan(); return 0; } ui.onStop(soFar); const r = await doScan(o); if (r?.queued) ui.next('/memtry-onboarding', 'in any connected agent: it writes down the decisions and reasons'); else if (r?.repos) ui.next('memtry open'); return 0; },
  async open(o) {
    store.open();
    const port = o.port === undefined ? undefined : Number(o.port);
    if (port !== undefined && !(Number.isInteger(port) && port >= 1 && port <= 65535)) throw fail(`"${flat(o.port)}" is not a port. Use a number from 1 to 65535, for example: memtry open --port 4600`);
    const V = await import('./view.mjs');
    if (!port && V.on() && !process.env.MEMTRY_NO_VIEW) { // the view that is always there: this only points the browser at it
      const { url } = await V.steer({ do: 'ticket' });
      if (!o['no-browser']) await browse(url);
      say(`Your brain is open at ${blue(url)}`);
      tell(dim('Only this computer can see it. It stays there while you work; memtry stop closes it, and memtry view off keeps it closed.'));
      return 0;
    }
    const { serve } = await import('./server.mjs');
    const s = await serve({ ...(port ? { port } : {}), open: false });
    if (!o['no-browser']) await browse(s.url);
    say(`Your brain is open at ${blue(s.url)}`);
    say(dim('Only this computer can see it. Press Ctrl+C to close it.'));
    const why = await Promise.race([s.closed ?? new Promise(() => {}), new Promise((ok) => { process.once('SIGINT', ok); process.once('SIGTERM', ok); })]);
    await s.close();
    if (why === 'idle') tell('Nobody had it open for a while, so it closed. Open it again with: memtry open');
    return 0;
  },
  async recall(o) {
    const q = needWords(o, 'Say what to look for: memtry recall "which port does the site use"');
    const { recall } = await import('./recall.mjs');
    const r = recall({ prompt: q, cwd: process.cwd(), repo: o.repo ? await slugFor(o.repo) : undefined, deep: !!o.deep, event: o.repo || o.deep ? 'recall' : 'preview', quiet: true });
    if (!r.text) { say('Nothing in the brain fits that, so an agent would be told nothing.'); return 0; }
    say(plain(r.text)); say(dim(`\nAbout ${n(r.tokens, 'token')}.`));
    return 0;
  },
  async remember(o) {
    const text = o._.length ? o._.join(' ') : !process.stdin.isTTY ? await ui.secret('') : needWords(o, 'Say what to remember: memtry remember "Ships with pnpm, never npm"');
    if ((text.match(/[\p{L}\p{N}]/gu) ?? []).length < (/[\p{sc=Han}\p{sc=Hira}\p{sc=Kana}\p{sc=Hang}]/u.test(text) ? 2 : 4)) throw fail(`"${cut(text, 40)}" says too little to remember. Write one sentence that makes sense on its own.`);
    const repo = o.repo === undefined ? undefined : o.new ? o.repo : await slugFor(o.repo, ' To make a new one, add --new.');
    const agent = o.agent ? store.slugify(String(o.agent)).slice(0, 30) : shellAgent(), src = o.src ?? (agent ? 'seen' : 'said');
    if (!['said', 'seen', 'guess'].includes(src)) throw fail('--src is one of: said (the person said it), seen (you read or ran it), guess (your own idea, it waits for a yes).');
    const { remember } = await import('./remember.mjs');
    outcome(remember({ text, repo, cwd: process.cwd(), kind: o.kind, section: o.section, src, by: agent || 'you', file: o.file, when: o.when, replaces: o.replaces }));
    return 0;
  },
  async forget(o) { const { change } = await import('./remember.mjs'); if (!o._[0]) throw fail('Give the id, the short code in [brackets].'); const r = change({ id: o._[0], action: 'forget' }); say(`Forgotten${r.others[0] ? `: ${cut(r.others[0].text)}` : ''}.`); await undoHint(); return 0; },
  repos() {
    store.open();
    const l = store.repos().sort((a, b) => (a.kind === 'you' ? -1 : b.kind === 'you' ? 1 : b.count - a.count));
    for (const r of l) say(`  ${bold(cut(r.name, 28).padEnd(28))} ${String(r.count).padStart(4)}  ${dim(cut(`${r.borrowed ? `borrowed${r.recall ? '' : ', not used by agents'}. ` : ''}${r.about}`, ui.width() - 38))}`);
    return 0;
  },
  async show(o) {
    const { aboutOf } = await import('./recall.mjs');
    const r = store.repo(await slugFor(needWords(o, 'Say which repo: memtry show <repo>')));
    say(`\n${bold(flat(r.name))}${r.about ? `\n${plain(aboutOf(r, 400))}` : ''}${r.paths.length ? `\n${dim(r.paths.map(tilde).join(', '))}` : ''}`);
    for (const g of r.context) { say(`\n${amber(plain(g.heading || 'Notes'))}`); for (const m of g.items) say(`  ${plain(m.text)} ${dim(`[${flat(m.id)}] ${flat(m.by)}, ${flat(m.at)}${m.src === 'guess' ? ', a guess' : ''}`)}${m.disputed ? amber(' disputed') : ''}`); }
    if (r.files.length) { say(`\n${amber('Where things are')}`); for (const f of r.files) say(`  ${plain(tilde(f.path))} ${dim(plain(f.what))}${f.exists ? '' : red(' not there any more')}`); }
    if (r.docs.length) say(`\n${amber('Notes')}\n  ${r.docs.map(plain).join(', ')}`);
    say(dim(`\nEdit it in any editor: ${tilde(path.join(store.home(), 'repos', r.slug, 'context.md'))}`));
    return 0;
  },
  async log(o) {
    const { log } = await import('./history.mjs');
    const l = log({ repo: o._[0] ? await slugFor(o._[0]) : undefined, limit: count(o.limit, 20) });
    for (const c of l) say(`  ${blue(c.id)} ${dim(ago(c.at).padEnd(11))} ${flat(c.by).padEnd(9)} ${cut(`${c.items?.[0] ? `${{ add: '+', edit: '~', remove: '-' }[c.items[0].op]} ${c.items[0].text}` : c.why}${c.n > 1 ? ` and ${c.n - 1} more` : ''}`, ui.width() - 40)}`);
    if (!l.length) say('No changes yet.'); else ui.next(`memtry undo ${l[0].id}`, 'take the newest change back');
    return 0;
  },
  async diff(o) {
    if (!o._[0]) throw fail('Say which change: memtry diff <change>. memtry log shows them.');
    const [{ diff }, { lineDiff }] = await Promise.all([import('./history.mjs'), import('./server.mjs')]), d = diff(o._[0]);
    if (!d) throw fail('That change is not in the history. memtry log shows them.');
    say(`${bold(d.id)} ${flat(d.by)}, ${flat(d.at).slice(0, 16).replace('T', ' ')} ${dim(plain(d.why))}`);
    for (const f of d.files) { say(`\n${amber(`${f.repo}/${f.name}`)}`); for (const [k, t] of lineDiff(f.before ?? '', f.after ?? '')) say((k === '+' ? green : k === '-' ? red : dim)(`${k} ${plain(t)}`)); }
    if (!d.files.length) for (const i of d.items ?? []) say(`  ${i.op} ${plain(i.text)}`);
    return 0;
  },
  async undo(o) {
    const h = await import('./history.mjs');
    let id = o._[0];
    if (!id) {
      const c = h.log({ limit: 1 })[0];
      if (!c) { say('There is nothing to undo.'); return 0; }
      say(`The newest change: ${flat(c.by)}, ${ago(c.at)}: ${cut(c.items?.[0]?.text ?? c.why)}${c.n > 1 ? ` and ${c.n - 1} more` : ''}`);
      if (!(await ui.yes('Take it back?', { fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was changed.' : ui.commands(`Nothing was changed. Run: memtry undo ${c.id}`)); return ui.interactive() ? 0 : 1; }
      id = c.id;
    }
    const r = h.undo(id);
    say(green('Taken back.')); for (const s of r.skipped) say(dim(`  Left as it is: ${plain(s)}`));
    return 0;
  },
  async restore(o) { const h = await import('./history.mjs'); if (!o._[0]) throw fail('Say which change: memtry restore <change> <repo>. memtry log shows them.'); const r = h.restore(o._[0], { repo: o._[1] ? await slugFor(o._[1]).catch(() => o._[1]) : undefined }); say(r.commit ? green('Brought back.') : 'It is the same as now, so nothing was changed.'); if (r.commit) await undoHint(); return 0; },
  async inbox(o) {
    const { settleList, change } = await import('./remember.mjs'), R = await import('./repeated.mjs'), s = settleList(), again = R.repeated(), [act, id] = o._;
    if (act) {
      const how = { yes: 'confirm', no: 'forget', right: 'settle' }[act];
      if (!how || !id) throw fail('Use: memtry inbox yes <id>, memtry inbox no <id>, or memtry inbox right <id> for the one that is right.');
      if (act !== 'right' && again.some((r) => r.id === id)) R.answerRepeated(id, { yes: act === 'yes' });
      else if (act === 'no' && !s.inbox.some((x) => x.id === id)) throw fail(`Nothing in the inbox has the id ${flat(id)}. To remove a saved memory: memtry forget <id>`);
      else change({ id, action: how });
      say('Done.'); return 0;
    }
    if (!s.disputes.length && !s.inbox.length && !again.length) { say('Nothing is waiting for you.'); return 0; }
    ui.onStop(() => 'Stopped. Your answers so far are saved, the rest still waits.');
    for (const d of s.disputes) {
      const row = (k, m) => `  ${bold(k)} ${plain(m.text)} ${dim(`[${flat(m.id)}] ${flat(m.by)}, ${flat(m.at)}`)}`;
      say(`\n${amber(d.maybe ? 'Can both be true?' : 'Which is right?')} ${dim(flat(d.a.repo))}\n${row('1', d.a)}\n${row('2', d.b)}`);
      if (!ui.interactive()) continue;
      const a = await ui.choose(dim('1, 2, b (both are fine), w (write my own). Enter to skip:'), { 1: [], 2: [], b: ['both'], w: [] });
      if (a === null) return 0;
      const text = a === 'w' ? await ui.ownWords('What is right:') : undefined;
      if (!a || text === null) { say(dim('Both stay as they are.')); continue; }
      change(a === 'b' ? { id: d.a.id, action: 'confirm' } : { id: a === '1' ? d.a.id : d.b.id, action: 'settle', ...(text ? { text } : {}) });
      say(green({ 1: 'Settled. The first one is right.', 2: 'Settled. The second one is right.', b: 'Settled. Both stay.', w: 'Settled with your words.' }[a]));
    }
    if (!(await askRepeated(again))) return 0;
    if (s.inbox.length) say(`\n${amber('Heard, but not saved yet')}`);
    for (const x of s.inbox) if (!(await askHeard(x))) return 0;
    if (!ui.interactive()) ui.next('memtry inbox yes <id>', 'or no <id>, or right <id>');
    return 0;
  },
  async brief(o) {
    const { repoAt } = await import('./recall.mjs'), { briefing } = await import('./brief.mjs');
    const here = o._.length ? await slugFor(o._.join(' ')) : repoAt(process.cwd());
    if (!here || here === 'you') throw fail('Say which repo: memtry brief <repo>. memtry repos lists them.');
    const b = await briefing(here, { cwd: process.cwd(), ...(o.budget ? { max: count(o.budget, 7500) } : {}) });
    if (!b) throw fail('That is somebody else\'s pack. memtry show reads it.');
    say(plain(b.text));
    return 0;
  },
  async check(o) {
    store.open();
    const { check } = await import('./brief.mjs'), one = o._.length ? await slugFor(o._.join(' ')) : undefined, l = await check(one);
    if (o.json) { say(JSON.stringify(l, null, 2)); return 0; }
    if (!l.length) { say(one ? 'Only a project of your own can be checked.' : 'There is no project in the brain yet.'); return 0; }
    const bar = (x) => `${'█'.repeat(Math.round(x / 10))}${'·'.repeat(10 - Math.round(x / 10))}`, tint = (x) => (x >= 80 ? green : x >= 50 ? amber : red);
    if (!one) {
      for (const r of l) { const miss = [...r.asks, ...r.sections.filter((s) => !s.filled).map((s) => s.title.toLowerCase())]; say(`  ${bold(cut(r.name, 26).padEnd(26))} ${tint(r.score)(`${bar(r.score)} ${String(r.score).padStart(3)}`)}  ${dim(cut([r.away && 'not on this computer', miss.length > 7 ? 'almost nothing known' : miss.length ? `not known: ${miss.join(', ')}` : 'nothing missing that Memtry can see'].filter(Boolean).join('. '), ui.width() - 48))}`); }
      say(dim(`\n${n(l.length, 'project')}, ${Math.round(l.reduce((t, r) => t + r.score, 0) / l.length)} of 100 on average. It counts what is known, not a promise that it works: 60 points for the ten sections (filled, checked in the last month, pointing at things that are there), and 10 each for knowing how to test, how to release, the files that git leaves out, and for notes that agree.`));
      ui.next(`memtry check ${l.find((r) => r.score < 100)?.slug ?? l[0].slug}`, 'one project, with what to fill in');
      return 0;
    }
    const r = l[0];
    say(`${bold(plain(r.name))} ${tint(r.score)(`${bar(r.score)} ${r.score} of 100 known`)}${r.away ? dim(' (its folders are not on this computer)') : ''}\n`);
    for (const s of r.sections) {
      say(`  ${(s.filled ? green : red)(s.filled ? '✓' : '✗')} ${s.title.padEnd(13)} ${String(s.score).padStart(2)}  ${dim(s.filled ? [s.lines && n(s.lines, 'line'), s.notes && n(s.notes, 'note'), !s.checked && 'not checked for a month', !s.whole && 'points to something that is gone'].filter(Boolean).join(', ') : cut(s.ask, ui.width() - 24))}`);
      for (const g of s.gone) say(`      ${red('gone')} ${cut(plain(g.why), 60)} ${dim(`[${g.id}] ${cut(plain(g.text), 80)}`)}`);
    }
    for (const b of r.beaten.slice(0, 5)) say(`\n  ${amber('The files say something else')} ${cut(plain(b.text), 160)}\n  ${dim('written by hand')}             ${cut(plain(b.by), 160)}`);
    if (r.asks.length) say(`\n  ${amber('An agent would still have to ask')}\n${r.asks.map((a) => `    ${plain(a)}`).join('\n')}`);
    say(dim(`\n  This counts what is written down. It is not a promise: nobody tried the commands${r.asks.length ? '' : ', and a task can need more than this'}.`));
    const miss = r.sections.find((s) => !s.filled);
    if (miss) ui.next(`memtry remember "..." --repo ${r.slug} --section ${miss.key}`, 'fill in what is missing'); else ui.next(`memtry brief ${r.slug}`, 'what an agent gets');
    return 0;
  },
  async copy(o) {
    const { brief } = await import('./recall.mjs'), { repoAt } = await import('./recall.mjs');
    const text = brief({ repo: o._.length || o.repo ? await slugFor(o._.join(' ') || o.repo) : repoAt(process.cwd()) ?? undefined, ...(o.budget ? { budget: count(o.budget, 3000) } : {}) });
    const tool = process.platform === 'darwin' ? ['pbcopy'] : process.platform === 'win32' ? ['clip'] : process.env.WAYLAND_DISPLAY ? ['wl-copy'] : ['xclip', '-selection', 'clipboard'];
    if (!process.stdout.isTTY || o.print || spawnSync(tool[0], tool.slice(1), { input: process.platform === 'win32' ? Buffer.from('\ufeff' + text, 'utf16le') : text }).status !== 0) { process.stdout.write(text); return 0; }
    const { estimate } = await import('./text.mjs');
    say(`Copied, about ${n(estimate(text), 'token')}. Paste it as your first message.`);
    return 0;
  },
  async import(o) {
    if (!o._[0]) throw fail('Say which file: memtry import <chatgpt-export.zip, CLAUDE.md, notes.md>');
    store.open();
    const r = await (await import('./import.mjs')).importFile(path.resolve(o._[0]), { repo: o.repo ? await slugFor(o.repo) : undefined });
    tell(plain(r.text)); if (r.queued) ui.next('/memtry-onboarding', 'in any connected agent: it turns them into memories');
    return 0;
  },
  async vault(o) {
    const v = await import('./vault.mjs'), [act = 'list', name] = o._;
    if (act === 'add') {
      if (!name) throw fail('Give it a name: memtry vault add STRIPE_KEY');
      if (o._.length > 2 || o.value) throw fail('Don\'t put the secret in the command; it would stay in your shell history. Run memtry vault add ' + name + ' and type it when asked.');
      const about = typeof o.about === 'string' ? o.about : '';
      if (typeof o.where === 'string') v.add(name, { where: o.where, about });
      else {
        if (!v.keychain()) v.add(name, { value: '' }); // explains what to do instead
        v.add(name, { value: await ui.secret(`Type or paste ${name} (it won't show):`), about });
      }
      say(`${green('Kept.')} ${name} is ${o.where ? `noted: ${plain(o.where)}` : `in your ${v.keychain()}`}. Agents can see its name, never its value.`);
      if (!o.where) ui.next(`memtry run --with ${name} -- <command>`, 'use it');
    } else if (act === 'remove') { v.remove(name); say(`${name} is gone from the vault.`); }
    else if (act === 'list') { const l = v.list(); for (const x of l) say(`  ${bold(x.name.padEnd(28))} ${dim(plain([x.where, x.about, x.added].filter(Boolean).join(', ')))}`); if (!l.length) tell('The vault is empty. Add something with: memtry vault add STRIPE_KEY'); }
    else throw fail('Use: memtry vault add <NAME>, vault list or vault remove <NAME>');
    return 0;
  },
  async run(o) { const { run } = await import('./vault.mjs'); return run([].concat(o.with ?? []).filter((x) => typeof x === 'string').flatMap((x) => x.split(',')), o.rest.length ? o.rest : o._); },
  async share(o) {
    const s = await import('./share.mjs'), p = s.pack(await slugFor(needWords(o, 'Say which repo: memtry share <repo>')));
    const file = path.resolve(typeof o.out === 'string' ? o.out : `${p.slug}.memtry.md`);
    say(plain(p.text));
    if (p.removed.length) { say(amber(`Left out ${n(p.removed.length, 'thing')}:`)); for (const r of p.removed.slice(0, 30)) say(dim(`  ${cut(mask(r.text), 60)} (${r.why})`)); if (p.removed.length > 30) say(dim(`  and ${p.removed.length - 30} more`)); }
    if (!p.kept) { say('\nThere is nothing left to share.'); return 1; }
    say(bold('\nRead it once more. Memtry can\'t know every name or detail you would rather keep.'));
    if (!(await ui.yes(`Write it to ${tilde(file)}?`, { preset: false, fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was written.' : 'Nothing was written. Add --yes to write it.'); return ui.interactive() ? 0 : 1; }
    fs.writeFileSync(file, p.text);
    say(`${green('Written.')} Send the file to anyone, or put it in a GitHub repo as memtry.md, and they can run: ${RUN} add owner/repo`);
    return 0;
  },
  async add(o) {
    const s = await import('./share.mjs'), src = needWords(o, 'Say what to add: memtry add <file, https address or owner/repo>');
    const got = await s.fetchPack(src), p = s.readPack(got.text, got.name);
    say(`\n${bold(plain(p.name))}${p.about ? `\n${plain(p.about)}` : ''}\n`);
    for (const m of p.memories.slice(0, 12)) say(`  ${cut(m.text)}`);
    if (p.memories.length > 12) say(dim(`  and ${p.memories.length - 12} more`));
    if (!(await ui.yes(`\nBorrow these ${n(p.memories.length, 'note')}? They stay separate and read-only.`, { fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was added.' : 'Nothing was added. Add --yes to agree.'); return ui.interactive() ? 0 : 1; }
    const r = s.install(p, got.from);
    say(`${green('Borrowed')} as ${bold(flat(r.name))}${store.slugify(r.name) === r.slug ? '' : ` (${r.slug})`}.`);
    if (r.asksAgain) say(amber('It has changed since you allowed it, so your agents need your yes again.'));
    if (o.allow || await ui.yes('May your agents use it by themselves? Only say yes if you trust who wrote it.', { preset: false, fallback: false })) { s.allow(r.slug); say('Your agents will see it, marked as somebody else\'s.'); } else tell(dim(`Agents only see it when they ask for it by name. Allow it later with: memtry allow ${r.slug}`));
    return 0;
  },
  async private(o) {
    const slug = await slugFor(needWords(o, 'Say which project: memtry private <repo>')), r = store.repo(slug);
    if (r.kind === 'you') throw fail('What is about you goes to every agent, that is what it is for. Take out a single note with: memtry forget <id>');
    store.updateRepo(slug, { private: !o.no }, { why: o.no ? `${r.name} is no longer private` : `${r.name} is private` });
    say(o.no ? `${plain(r.name)} is open to all your agents again.` : `${plain(r.name)} is private. It only comes up in its own folder, or when you name it.`); return 0;
  },
  async merge(o) {
    if (o._.length !== 2) throw fail('Say which two: memtry merge <this one> <into that one>');
    const [from, to] = [await slugFor(o._[0]), await slugFor(o._[1])], a = store.repo(from), b = store.repo(to);
    if (from === to || a.kind === 'you' || a.borrowed || b.borrowed) throw fail('Merging needs two different projects of your own.');
    if (!(await ui.yes(`Move ${n(a.count, 'memory', 'memories')} from ${plain(a.name)} into ${plain(b.name)}, and take ${plain(a.name)} away?`, { fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was changed.' : 'Nothing was changed. Add --yes to agree.'); return ui.interactive() ? 0 : 1; }
    const { mergeRepos } = await import('./remember.mjs'); mergeRepos(from, to);
    say(`${green('Merged.')} ${plain(b.name)} now holds ${n(store.repo(to).count, 'memory', 'memories')}.`); await undoHint(); return 0;
  },
  async allow(o) { const s = await import('./share.mjs'), r = s.allow(await slugFor(needWords(o, 'Say which borrowed pack: memtry allow <repo>')), !o.no); say(r.recall ? `Your agents may use ${plain(r.name)}.` : `Your agents no longer use ${plain(r.name)}.`); return 0; },
  async sync(o) {
    const { sync, setAuto, last } = await import('./sync.mjs');
    if (o.auto || o.manual) {
      if (o.auto && o.manual) throw fail('Give one of --auto and --manual.');
      setAuto(!!o.auto);
      tell(o.auto ? 'Your brain syncs by itself again, a little after each change.' : 'Your brain now syncs only when you run memtry sync. memtry sync --auto turns it back.');
      return 0;
    }
    const first = !last();
    if (o._[0] && !(await ui.yes('Your notes will be stored in that git repo, readable by whoever can open it. The vault, the inbox, old chats, file contents and the history of changes never go there. Go on?', { fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was sent.' : 'Nothing was sent. Add --yes to agree.'); return 1; }
    const r = await sync(o._[0], { remove: !!o.remove, bringBack: !!o['bring-back'] });
    say(`${green('In step.')} ${r.in ? `${n(r.in, 'change')} came in` : 'Nothing new came in'}, ${r.sent ? 'and yours went out' : 'nothing new to send'}.`);
    for (const f of r.both ?? []) say(`${amber('Look at')} ${plain(tilde(path.join(store.home(), 'repos', f)))}: both computers changed it. Both versions are kept, delete the one you don't want.`);
    if (first) tell(dim('From now on it syncs by itself, a little after each change. To sync only by hand: memtry sync --manual'));
    if (r.clashes) ui.next('memtry inbox', `${n(r.clashes, 'memory', 'memories')} changed on both computers`);
    return 0;
  },
  async backup(o) {
    if (o._.length > 1) throw fail('Give one file name: memtry backup [file]');
    const B = await import('./backup.mjs'), to = o._[0] ? path.resolve(o._[0]) : B.defaultName();
    if (o._[0] && fs.existsSync(to) && fs.statSync(to).isFile() && !(await ui.yes(`${tilde(to)} is there already. Write over it?`, { preset: false, fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was written.' : 'Nothing was written. Give another name, or add --yes to write over it.'); return 1; }
    const r = B.backup(to, { chats: !o['no-chats'] });
    say(`${green('Backed up.')} ${n(r.memories, 'memory', 'memories')} in ${n(r.repos, 'repo')}, ${n(r.changes, 'change')} of history${r.chats ? ` and ${n(r.chats, 'kept chat')}` : ''}: ${tilde(r.file)} ${dim(`(${size(r.bytes)})`)}`);
    say(dim(`Not in it: the values of secrets in your keychain${r.secrets ? ` (${n(r.secrets, 'name')} of them ${r.secrets === 1 ? 'is' : 'are'})` : ''}, and which agents are connected.`));
    tell('Keep the file somewhere other than this disk. It all comes back with: memtry restore-backup <file>');
    return 0;
  },
  async 'restore-backup'(o) {
    if (o._.length !== 1) throw fail('Say which file: memtry restore-backup <file>');
    const B = await import('./backup.mjs'), file = path.resolve(o._[0]), b = B.read(file), had = store.exists(), day = flat(b.made).slice(0, 10);
    if (had && !(await ui.yes(`There is a brain here already, with ${n(memories(), 'memory', 'memories')}. Put the backup from ${day} (${n(b.memories, 'memory', 'memories')}) in its place? The one here is kept beside it.`, { preset: false, fallback: !!o.yes }))) { say(ui.interactive() ? 'Nothing was changed.' : 'Nothing was changed. Add --yes to put the backup in the place of the brain that is here.'); return 1; }
    const r = B.restore(file, { replace: had });
    store.open(); installApp();
    say(`${green('Brought back.')} ${n(memories(), 'memory', 'memories')} in ${n(store.repos().length, 'repo')}, with their history, as they were on ${day}.`);
    if (r.aside) say(dim(`The brain that was here is kept at ${tilde(r.aside)}.`));
    const kept = (await import('./vault.mjs')).list().filter((x) => x.kept);
    if (kept.length) tell(dim(`A backup never holds the values of secrets. If this is another computer, add them again: memtry vault add ${kept[0].name}`));
    if ((await connects()).agents().some((a) => a.connected)) ui.next('memtry open', 'see your brain'); else ui.next('memtry connect', 'let your agents use it');
    return 0;
  },
  /** Started by Memtry itself when agents begin to work: the view in the background. Says nothing. */
  async 'view-serve'() { try { return await (await import('./view.mjs')).serveForever(); } catch { return 1; } },
  async stop() {
    const was = await (await import('./view.mjs')).stop();
    tell(was ? 'The view is closed. It comes back with the next agent session or with memtry open. To keep it closed: memtry view off' : 'The view was not running.');
    return 0;
  },
  async nudge(o) {
    store.open(); const a = o.on ? 'on' : o.off ? 'off' : o._[0];
    if (a && !['on', 'off'].includes(a)) throw fail('Type memtry nudge on, or memtry nudge off.');
    if (a) store.updateSettings({ nudge: a === 'on' });
    const is = store.open().settings.nudge !== false;
    say(is ? 'On. When an agent did real work and saved nothing of it, it is reminded once, quietly, before it ends its turn.' : 'Off. Agents are not reminded to write back what they learned.');
    ui.next(`memtry nudge ${is ? 'off' : 'on'}`, is ? 'if you would rather not' : 'to have it back');
    return 0;
  },
  async view(o) {
    store.open();
    const V = await import('./view.mjs'), want = o._[0] ?? (o.on ? 'on' : o.off ? 'off' : '');
    if (want === 'off') { V.setOn(false); await V.stop(); tell('The view stays closed from now on. memtry view on brings it back.'); return 0; }
    if (want === 'on') { V.setOn(true); V.ensure(); tell('The view is on: it starts by itself when your agents work. memtry open shows it.'); return 0; }
    if (want) throw fail('Say on or off: memtry view on');
    tell(V.line().text); return 0;
  },
  /** Opens the view to other devices on the same private network, and says what to hand them. */
  async lan(o) {
    store.open();
    const V = await import('./view.mjs'), want = o._[0] ?? (o.off ? 'off' : 'on');
    if (!['on', 'off'].includes(want)) throw fail('Say on or off: memtry lan on');
    if (want === 'off') {
      if (!V.running()) { const f = path.join(store.home(), 'state'); for (const n of ['lan.json', 'devices.json']) try { const j = JSON.parse(fs.readFileSync(path.join(f, n), 'utf8')); fs.writeFileSync(path.join(f, n), JSON.stringify(n === 'lan.json' ? { ...j, on: false } : { devices: [] }), { mode: 0o600 }); } catch { /* it was never opened */ } }
      else await V.steer({ do: 'lan', on: false }, { start: false });
      say('Closed. Only this computer can see the brain, and every device has to ask again next time.'); return 0;
    }
    const s = await V.steer({ do: 'lan', on: true });
    if (!s.share) { say('It is switched on, but this computer is on no home or office network right now (no Wi-Fi or cable), so no device can reach it yet. It opens by itself once it is.'); return 0; }
    ui.title('Open to this network');
    say(`  ${bold('To look, on a phone or another computer:')} ${blue(s.share.link)}`);
    try { const { qr } = await import('../web/qr.js'), q = qr(s.share.link); if (q && process.stdout.isTTY) { say(); for (let y = -2; y < q.size + 2; y += 2) { let l = '  '; for (let x = -2; x < q.size + 2; x++) { const a = q.dark(x, y), b = q.dark(x, y + 1); l += a && b ? ' ' : a ? '▄' : b ? '▀' : '█'; } say(l); } say(); } } catch { /* the address is enough */ }
    say(dim(`  The browser warns once that it does not know this computer's certificate. Its SHA-256 starts ${s.share.pin}`));
    say(`\n  ${bold('So agents on another computer use this brain,')} type this there:`);
    say(`  ${blue(ui.commands(s.share.use))}`);
    tell(dim('  No Memtry on that computer? memtry devices add "its name" makes a key and shows the entry for each agent.'));
    say(`\n  Every device waits for your yes: here in the view, or with ${blue(ui.commands('memtry devices'))}.`);
    tell(dim('  For networks you trust, such as home or office. memtry lan off closes it and takes every device out.'));
    return 0;
  },
  /** Who is let in, who is asking, and the yes or no. */
  async devices(o) {
    store.open();
    const V = await import('./view.mjs'), [act, ...more] = o._, name = more.join(' ').trim();
    const show = (s) => {
      if (!s.lan?.on) { tell('The brain is closed to other devices. memtry lan opens it to this network.'); return; }
      for (const p of s.pending) say(`  ${amber('?')} ${bold(plain(p.name))} wants access. Its code: ${bold(p.code.replace(/(\d{3})(?=\d)/, '$1 '))}  ${dim(`from ${plain(p.ip)}`)}`);
      if (s.pending.length) tell(dim(`    memtry devices approve ${s.pending[0].code} lets it look and use. Add --view for looking only. memtry devices deny ${s.pending[0].code} turns it away.`));
      if (!s.devices.length && !s.pending.length) say('  No device is let in, and none is asking.');
      for (const d of s.devices) say(`  ${green('✓')} ${bold(plain(d.name))}  ${d.role === 'use' ? 'may look, and its agents may use the brain' : 'may look only'}  ${dim(d.seen ? `last here ${ago(d.seen)}${d.ip ? ` from ${plain(d.ip)}` : ''}` : 'not used yet')}`);
      if (s.devices.length) tell(dim('    memtry devices remove "name" takes one out, memtry devices remove --all takes all out.'));
    };
    if (!act) { show(V.running() ? await V.steer({ do: 'state' }, { start: false }) : { lan: { on: false }, devices: [], pending: [] }); return 0; }
    if (act === 'approve' || act === 'deny') {
      if (!name) throw fail(`Say which one, by the code it shows: memtry devices ${act} 481205`);
      const s = await V.steer(act === 'approve' ? { do: 'approve', id: name, role: o.view ? 'view' : 'use' } : { do: 'deny', id: name }, { start: false });
      say(act === 'approve' ? `${green('Let in.')} ${plain(s.approved?.name ?? 'It')} ${o.view ? 'may look.' : 'may look, and agents on it may use the brain.'}` : 'Turned away.'); return 0;
    }
    if (act === 'remove' || act === 'revoke') {
      if (!name && !o.all) throw fail('Say which one: memtry devices remove "name", or --all for every device.');
      const s = await V.steer({ do: 'revoke', id: o.all ? 'all' : name }, { start: false });
      say(s.removed ? `${n(s.removed, 'device')} taken out. ${s.removed === 1 ? 'Its key no longer works.' : 'Their keys no longer work.'}` : `No device is called "${plain(name)}". memtry devices lists them.`); return s.removed ? 0 : 1;
    }
    if (act === 'add') {
      if (!name) throw fail('Give it a name you will know later: memtry devices add "Asha\'s laptop"');
      const s = await V.steer({ do: 'add', name, role: o.view ? 'view' : 'use' }, { start: false });
      say(`${green('Made a key for')} ${plain(s.made.device.name)}. It is shown once, here. Paste the entry that fits the agent on that computer:\n`);
      for (const e of s.made.entries) say(`${bold(e.agent)} ${dim(`· ${e.where}`)}\n${e.text}\n`);
      tell(dim(s.share?.note ?? '')); return 0;
    }
    throw fail('memtry devices knows: approve <code>, deny <code>, remove <name>, add <name>.');
  },
  /** On the other computer: use the brain that lives on the workstation. */
  async use(o) {
    const R = await import('./remote.mjs');
    if (o._[0] === 'off') { tell(R.forget() ? 'This computer\'s agents use its own brain again, from their next session.' : 'This computer was using its own brain already.'); return 0; }
    if (!o._[0]) { const r = R.remote(); tell(r ? `Agents on this computer use the brain on ${r.host}, as "${plain(r.name)}", since ${r.at.slice(0, 10)}. memtry use off goes back to this computer's own brain.` : 'Agents on this computer use its own brain. To use the one on another computer, run memtry lan there and type here what it shows.'); return 0; }
    const os2 = (await import('node:os')).hostname().replace(/\.local$/, '');
    say('Checking the other computer\'s certificate...');
    const r = await R.use(o._[0], o._[1], { name: typeof o.name === 'string' ? o.name : os2, show: (code) => say(`It is the right computer. Now go to its screen: Memtry shows that ${bold(plain(typeof o.name === 'string' ? o.name : os2))} wants access, with the code ${bold(String(code).replace(/(\d{3})(?=\d)/, '$1 '))}.\nChoose "Let it look and use" there. Waiting...`) });
    installApp();
    say(`${green('Connected.')} Agents on this computer now use the brain on ${r.host}. It stays there; nothing is copied here.`);
    tell(dim('What you type here (memtry recall, memtry open) still works on this computer\'s own brain. memtry use off undoes this.'));
    if (!(await connects()).agents().some((a) => a.connected)) ui.next('memtry connect', 'let the agents on this computer use it'); else say(dim('Close and reopen any agent that is running now.'));
    return 0;
  },
  /** Started by Memtry itself after a change, when a sync address is set. Says nothing. */
  async 'sync-soon'() { try { await (await import('./sync.mjs')).syncSoon(); } catch {} return 0; },
  async doctor() {
    const bad = [], good = [], warn = [], moved = [], h = store.home();
    const check = async (label, fn) => { try { const r = await fn(); if (r) bad.push(...[].concat(r)); else good.push(label); } catch (e) { bad.push(`${label}: ${e.message}`); } };
    if (!store.exists()) { say('There is no brain on this computer yet.'); ui.next(RUN, 'set it up'); return 1; }
    await check('The brain can be read and written', () => { store.open(); store.withLock(() => 1, { wait: 3000 }); return store.canWrite() ? null : store.TOO_NEW; });
    await check('Files are private to you', () => { if (process.platform !== 'win32' && fs.statSync(h).mode & 0o077) { fs.chmodSync(h, 0o700); return null; } });
    await check('Every repo is readable', () => store.repos().map((r) => { try { JSON.parse(fs.readFileSync(path.join(h, 'repos', r.slug, 'repo.json'), 'utf8')); return null; } catch { return `${r.slug}/repo.json can't be read. Bring it back with: memtry log ${r.slug}`; } }).filter(Boolean).concat([]).reduce((a, x) => (a ?? []).concat(x), null));
    await check('Nothing is left over from a stopped program', () => { const k = store.sweep(); if (k) good.push(`${n(k, 'leftover file')} cleared`); });
    await check('The search index is right', () => { fs.rmSync(path.join(h, 'index.json'), { force: true }); store.brainIndex(); });
    await check('No known kind of secret seen in your notes', () => { const l = []; for (const r of store.repos()) for (const f of ['context.md', 'highlights.md', ...store.repo(r.slug).docs]) { const t = store.rawFile(`repos/${r.slug}/${f}`); if (t && findSecrets(t).length) l.push(`${r.slug}/${f} seems to hold a secret. Agents only see it hidden, but take it out: ${tilde(path.join(h, 'repos', r.slug, f))}`); } return l.length ? l : null; });
    await check('Every file in the brain is readable text', () => { const l = store.notText(); return l.length ? l.map((f) => `${f} is not UTF-8 text, so Memtry won't write to it. Save it as UTF-8 in your editor.`) : null; });
    await check('Noted files are where they were', async () => { const { follow } = await import('./follow.mjs'); for (const r of store.repos()) if (!r.borrowed) moved.push(...follow(r.slug, { ms: 3000 })); const m = store.repos().map((r) => [r, store.repo(r.slug).files.filter((f) => !f.exists && f.type !== 'chat').length]).filter(([, c]) => c); return m.length ? `${n(m.reduce((a, [, c]) => a + c, 0), 'noted file')} gone, in ${m.slice(0, 6).map(([r]) => plain(r.name)).join(', ')}. memtry scan looks again.` : null; });
    await check('The local copy is in place', () => { if (!fs.existsSync(path.join(h, 'app', 'bin', 'memtry.mjs'))) { installApp(); } });
    const H = await import('./health.mjs'), safe = H.safety(), ver = H.version(version(), newer);
    (safe.ok ? good : safe.broken ? bad : warn).push(safe.text);
    (ver.ok ? good : warn).push(ver.text);
    warn.push(...H.damage());
    try { good.push((await import('./view.mjs')).line().text); const r = (await import('./remote.mjs')).remote(); if (r) warn.push(`Agents on this computer use the brain on ${r.host}, not this one. memtry use off goes back`); } catch { /* the rest still stands */ }
    if (moved.length) good.push(`${n(moved.length, 'file')} had moved, and the notes point to the new place now`);
    const rows = await connects().then((c) => c.check()).catch((e) => [{ name: 'Agents', ok: false, problems: [e.message] }]);
    for (const a of rows) { if (a.ok) good.push(`${a.name} is connected`); else bad.push(...a.problems); if (a.older) warn.push(a.older); }
    const log = path.join(h, 'state', 'hooks.log');
    const recent = fs.existsSync(log) ? fs.readFileSync(log, 'utf8').trim().split('\n').filter((l) => Date.now() - Date.parse(l.split(' ')[0]) < 3 * 864e5) : [];
    if (recent.length) bad.push(`${n(recent.length, 'hiccup')} in the last 3 days. The newest: ${cut(recent.at(-1), 160)}`);
    say(); for (const g of good) say(`  ${green('✓')} ${g}`); for (const b of [...warn, ...bad]) tell(`  ${amber('!')} ${plain(b)}`);
    for (const a of rows) if (a.reminder) say(dim(`  ${plain(a.reminder)}`));
    say(bad.length ? '' : warn.length ? '\nNothing is broken. The lines marked ! are worth a look.' : '\nAll is well.');
    return bad.length ? 1 : 0;
  },
  async update() {
    const l = await latest(), v = l?.version;
    if (!v) throw fail('No answer about new versions, so nothing was changed. Try again later.');
    (await import('./health.mjs')).checked(v);
    if (newer(v, version()) <= 0) { const r = installApp(); say(`You have the newest Memtry, ${version()}.${r.changed ? ' Your agents now use it too.' : ''}`); return 0; }
    say(`Getting Memtry ${v}...`);
    let what = exact(v), tmp = null;
    if (fromSite()) { // from the site: the file must be the one the site names, before anything of it runs. npm checks its own.
      if (!l.sha256) throw fail(`The site names no SHA-256 for Memtry ${v}, so nothing was installed. Try again later.`);
      let file = null;
      try { const r = await fetch(what, { signal: AbortSignal.timeout(120_000) }); if (r.ok) file = Buffer.from(await r.arrayBuffer()); } catch {}
      if (!file) throw fail(`Memtry ${v} could not be downloaded, so nothing was changed. Try again later.`);
      const { createHash } = await import('node:crypto'), got = createHash('sha256').update(file).digest('hex');
      if (got !== l.sha256) throw fail(`The file for Memtry ${v} is not the one the site names: its SHA-256 is ${got}, and it should be ${l.sha256}. Nothing was installed. Try again later, and if it stays that way, tell us.`);
      tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-update-')); what = path.join(tmp, `memtry-${v}.tgz`); fs.writeFileSync(what, file);
      say(dim(`The file is the one the site names (SHA-256 ${got.slice(0, 16)}...).`));
    }
    try {
      // a file on this disk is named as the package to take memtry from; npx would otherwise try to run the file itself
      const r = spawnSync(process.platform === 'win32' ? 'npx.cmd' : 'npx', ['--yes', ...(tmp ? [`--package=${what}`, 'memtry'] : [what]), 'install-app'], { stdio: 'inherit', shell: process.platform === 'win32' });
      if (r.status !== 0) throw fail('The update did not go through. Your agents keep using the version they have.');
    } finally { if (tmp) fs.rmSync(tmp, { recursive: true, force: true }); }
    return 0;
  },
  async 'install-app'() { store.open(); installApp(); try { const V = await import('./view.mjs'); if (V.running()) V.ensure(); } catch { /* the next agent session brings the new view */ } say(`${green('Memtry is up to date')}, version ${version()}. Agents use it from their next session.`);
    try { const l = (await import('./connect/index.mjs')).check().filter((a) => !a.ok).map((a) => a.id); if (l.length) say(`This version can do more in ${n(l.length, 'agent')} once connected again: ${l.map((x) => blue(`memtry connect ${x}`)).join(', ')}`); } catch { /* memtry doctor says it too */ }
    return 0; },
};
async function undoHint() { const { log } = await import('./history.mjs'); const c = log({ limit: 1 })[0]; if (c) ui.next(`memtry undo ${c.id}`, 'if that was a mistake'); }
/** The options each command knows. Anything else is a typo, and a typo must not change what happens. */
const FLAGS = ['agreed', 'future', 'view', 'vault', 'auto', 'manual', 'no-chats', 'clear', 'on', 'off', 'deep', 'print', 'no-browser', 'left-out', 'keep', 'allow', 'no', 'new', 'remove', 'bring-back', 'json'];
const SCAN = ['sources', 'left-out', 'keep'];
const OPTIONS = { setup: ['agents', ...SCAN], private: ['no'], scan: SCAN, connect: ['agents', 'future', 'off'], nudge: ['on', 'off'], open: ['port', 'no-browser'], recall: ['repo', 'deep'], brief: ['budget'], check: ['json'], remember: ['repo', 'new', 'kind', 'file', 'when', 'replaces', 'section', 'src', 'agent'], log: ['limit'], copy: ['repo', 'budget', 'print'], now: ['clear', 'on', 'off'], import: ['repo'], vault: ['about', 'where', 'value'], run: ['with'], share: ['out'], add: ['allow'], allow: ['no'], sync: ['remove', 'bring-back', 'auto', 'manual'], backup: ['no-chats'], uninstall: ['keep', 'vault'], view: ['on', 'off'], lan: ['off'], devices: ['view'], use: ['name'] };
async function checkOptions(cmd, o) {
  const { distance } = await import('./text.mjs'), known = OPTIONS[cmd] ?? [];
  for (const [k, v] of Object.entries(o)) {
    if (['_', 'rest', 'yes', 'help'].includes(k) || k === 'agreed' && cmd === 'scan') continue;
    if (!known.includes(k)) {
      const near = [...known, 'yes', 'help'].map((x) => [distance(k, x, 3), x]).sort((a, b) => a[0] - b[0])[0];
      throw fail(`"memtry ${cmd}" has no option --${flat(k)}.${near[0] <= 2 ? ` Did you mean --${near[1]}?` : known.length ? ` It knows: ${known.map((x) => `--${x}`).join(', ')}.` : ''} Nothing was changed.`);
    }
    if (v === true && !FLAGS.includes(k)) throw fail(`--${k} needs something after it, for example: --${k} ${{ repo: 'kite', port: '4600', limit: '50', out: 'kite.md' }[k] ?? '...'}`);
    if (Array.isArray(v) && k !== 'with') throw fail(`--${k} is there twice. Give it once.`);
  }
}
const ALIAS = { '-h': 'help', '--help': 'help', '-v': 'version', '--version': 'version', list: 'repos', search: 'recall', save: 'remember', rm: 'forget', settle: 'inbox', install: 'setup', init: 'setup', ui: 'open', dashboard: 'open', 'share-lan': 'lan', network: 'lan', device: 'devices' };

export async function main(argv) {
  let [cmd, ...rest] = argv;
  let bare = false;
  if (cmd === undefined || /^(-y|--(?!(?:help|version)$).*)$/.test(cmd)) { rest = argv; bare = true; cmd = store.exists() && store.open().settings.ready && !rest.some((x) => /^--(agents|sources)/.test(x)) ? 'status' : 'setup'; }
  cmd = ALIAS[cmd] ?? cmd;
  if (!Object.hasOwn(C, cmd)) {
    const { distance } = await import('./text.mjs');
    const close = Object.keys(C).map((c) => [distance(cmd, c, 3), c]).sort((a, b) => a[0] - b[0])[0];
    process.stderr.write(`There is no command "${plain(cmd)}".${close[0] <= 2 ? ` Did you mean: memtry ${close[1]}?` : ' memtry help lists them.'}\n`.replaceAll('memtry', ui.command()));
    return 2;
  }
  const o = args(rest, FLAGS);
  if (o.help && cmd !== 'help') { for (const [a, b] of HELP) if (b && a.split(' ')[1] === cmd) say(`  ${blue(ui.commands(a))}  ${dim(b)}`); return 0; }
  try { await checkOptions(cmd, o); return (await (bare && cmd === 'status' ? status(o, true) : C[cmd](o))) ?? 0; } catch (e) {
    process.stderr.write(`${red('That did not work.')} ${ui.commands(plain(mask(e.message)))}\n`);
    if (!e.expected && process.env.MEMTRY_DEBUG) process.stderr.write(`${e.stack}\n`);
    return 1;
  }
}
