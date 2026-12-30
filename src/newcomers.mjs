// An agent that came onto this computer after Memtry: said once in the view and once to the agent at work. Connecting it stays
// the person's choice, unless they said "yes, also future ones".
import fs from 'node:fs';
import path from 'node:path';
import * as store from './store.mjs';
import { commands } from './ui.mjs';

const file = () => path.join(store.home(), 'state', 'newcomers.json');
const read = () => { try { return JSON.parse(fs.readFileSync(file(), 'utf8')) ?? {}; } catch { return {}; } };
/** Notes for whom it was said. where: 'agent' | 'view' | 'asked' (the person saw it in the terminal and said no) */
export function told(ids, where) { if (ids.length) try { store.withLock(() => { const j = read(); for (const id of ids) j[id] = { ...j[id], [where]: store.nowIso() }; store.writeAtomic(file(), JSON.stringify(j)); }); } catch { /* said once more, then */ } }
export const future = () => store.open().settings.future === true;
/** Agents that are here, not connected, and not yet spoken of in this place. */
export async function newcomers(where) {
  const all = (await import('./connect/index.mjs')).agents(); if (!all.some((a) => a.connected)) return []; // nothing is connected: that is for setting up
  const j = read(); return all.filter((a) => a.installed && !a.connected && !a.known && !j[a.id]?.[where] && !j[a.id]?.asked);
}
/** One line for the agent at work, the first time. '' when there is nothing new. */
export async function line() {
  if (future()) { const l = await welcome(); return l.length ? `Memtry connected ${l.join(' and ')} by itself, because the person said yes to future agents. Tell them in one line.` : ''; }
  const l = await newcomers('agent'); if (!l.length) return '';
  told(l.map((a) => a.id), 'agent');
  return `New on this computer and not connected to Memtry: ${l.map((a) => a.name).join(', ')}. Tell the person once, in one line: \`${commands(`memtry connect ${l[0].id}`)}\` connects ${l.length === 1 ? 'it' : 'one'}. Don't run it without their yes.`;
}
/** With "also future ones": connects what is new. → names */
export async function welcome() {
  if (!future()) return [];
  const c = await import('./connect/index.mjs'), done = [];
  for (const a of await newcomers('auto')) try { c.connect(a.id); done.push(a.name); } catch { /* its files need a person */ } finally { told([a.id], 'auto'); }
  return done;
}
