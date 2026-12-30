// What a person should hear without asking: when the brain last left this computer, what was damaged, how old this Memtry is.
// Everything here is read from files on this computer. Nothing goes online.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import * as store from './store.mjs';

const tilde = (p) => (String(p).startsWith(os.homedir() + path.sep) ? '~' + String(p).slice(os.homedir().length) : String(p));
const json = (...p) => { try { return JSON.parse(fs.readFileSync(path.join(store.home(), ...p), 'utf8')); } catch { return null; } };
/** 'today', 'yesterday', '12 days ago'. */
export function when(iso) {
  const d = Math.floor((Date.now() - Date.parse(iso)) / 864e5);
  return Number.isNaN(d) ? 'at a time nobody wrote down' : d <= 0 ? 'today' : d === 1 ? 'yesterday' : `${d} days ago`;
}
const count = (x, one, many = `${one}s`) => `${x} ${x === 1 ? one : many}`;

/** When the brain last left this computer. → {ok, broken, text}: not ok is worth a look, broken is a fault. */
export function safety() {
  const s = json('state', 'sync.json'), b = json('state', 'backup.json'), e = json('state', 'sync-error.json');
  const synced = typeof s?.address === 'string' && s.address ? s : null, backed = typeof b?.at === 'string' ? b : null;
  const lastOut = [synced?.at, backed?.at].filter((x) => typeof x === 'string').sort().pop();
  if (!lastOut) return { ok: false, broken: false, text: synced ? 'A sync address is set, but nothing has gone there yet: a dead disk loses everything. Run memtry sync' : 'Never synced, never backed up: a dead disk loses everything. Run memtry backup or memtry sync' };
  const since = store.commits().filter((c) => c.by !== 'sync' && c.at > lastOut).length;
  const parts = [];
  if (synced?.at) parts.push(`Last synced ${when(synced.at)}`);
  if (backed) parts.push(`${parts.length ? 'last' : 'Last'} backed up ${when(backed.at)} (${tilde(backed.file ?? '')})`);
  let text = parts.join(', '), ok = true, broken = false;
  if (synced && e?.at) { ok = false; broken = true; text += `. Syncing by itself has failed ${count(e.times || 1, 'time')} since ${String(e.at).slice(0, 10)}: ${String(e.message ?? '').replace(/\.$/, '')}. Run memtry sync to see it`; }
  else if (since && Date.now() - Date.parse(lastOut) > 7 * 864e5) { ok = false; text += `. ${count(since, 'change')} since then ${since === 1 ? 'is' : 'are'} only on this disk: run ${synced ? 'memtry sync' : 'memtry backup'}`; }
  else if (since && synced?.manual) text += `, ${count(since, 'change')} not sent yet`;
  return { ok, broken, text };
}

/** Notes that left a file outside Memtry, and a settings file that could not be read. → [text] */
export function damage() {
  const out = [], segs = new Map(store.brainIndex().map((x) => [x.slug, x])), log = store.commits();
  for (const d of store.damages()) {
    const day = String(d.at ?? '').slice(0, 10), age = Date.now() - Date.parse(d.at);
    if (d.kind === 'settings') {
      if (d.path && fs.existsSync(d.path)) out.push(`The settings file was unreadable on ${day}; the broken copy is kept at ${tilde(d.path)}. Your settings are back to how a new brain has them. Delete the copy once you have looked`);
      else if (!d.path && age < 14 * 864e5) out.push(`The settings file was missing on ${day}, so your settings are back to how a new brain has them`);
      continue;
    }
    if (d.kind !== 'notes' || !(age < 30 * 864e5) || !Array.isArray(d.ids)) continue;
    const seg = segs.get(d.repo), here = new Set((seg?.items ?? []).map((x) => x.id)), still = d.ids.filter((id) => !here.has(id)).length;
    if (still * 2 < d.ids.length) continue; // they are back
    const later = log.findLast((c) => c.repos?.includes(d.repo))?.id !== d.commit; // work went on after it: bring back only what left
    out.push(`${count(d.n, 'note')} left ${seg?.repo?.name ?? d.repo} outside Memtry on ${day}: ${d.before && !later ? `memtry restore ${d.before}` : `memtry undo ${d.commit}`} brings ${d.n === 1 ? 'it' : 'them'} back. If you removed ${d.n === 1 ? 'it' : 'them'} yourself, leave it`);
  }
  return out;
}

const updateFile = () => path.join(store.home(), 'state', 'update.json');
/** `memtry update` looked, and this is what it heard. */
export function checked(newest) { try { if (store.exists()) store.writeAtomic(updateFile(), JSON.stringify({ at: store.nowIso(), newest })); } catch {} }
/** Which Memtry this is, and when the person last looked for a newer one. Never looks by itself. → {ok, text} */
export function version(mine, newer) {
  const u = json('state', 'update.json'), young = Date.now() - Date.parse(store.open().created) < 30 * 864e5;
  if (u?.newest && newer(u.newest, mine) > 0) return { ok: false, text: `Memtry ${u.newest} is out and this is ${mine}: run memtry update` };
  if (typeof u?.at !== 'string') return { ok: young, text: `Memtry ${mine}, never looked for a newer one${young ? '' : ': run memtry update'}` };
  const days = Math.floor((Date.now() - Date.parse(u.at)) / 864e5);
  return days > 30 ? { ok: false, text: `Memtry ${mine}, checked ${days} days ago: run memtry update` } : { ok: true, text: `Memtry ${mine}, checked for a newer one ${when(u.at)}` };
}
