// Opens someone else's SQLite file without changing a byte of it.
import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

let mod;
export async function sqlite() {
  if (mod !== undefined) return mod;
  const warn = process.emitWarning;
  process.emitWarning = (w, ...a) => (/SQLite/i.test(String(w?.message ?? w)) ? undefined : warn.call(process, w, ...a));
  try { mod = await import('node:sqlite'); } catch { mod = null; }
  process.emitWarning = warn;
  return mod;
}

/** Returns a read-only database, or throws an Error with a plain reason. */
export async function openReadOnly(file) {
  const m = await sqlite();
  if (!m) throw new Error(`needs Node 22.5 or newer to read this history (this is ${process.version})`);
  const size = (f) => { try { return fs.statSync(f).size; } catch { return -1; } };
  // With an unfinished write-ahead log SQLite needs its side files. Without one, "immutable" leaves no trace.
  const live = size(file + '-wal') > 0 && size(file + '-shm') >= 0;
  const url = pathToFileURL(file).href + (live ? '?mode=ro' : '?mode=ro&immutable=1');
  return new m.DatabaseSync(url, { readOnly: true });
}

export const hasTable = (db, name) =>
  !!db.prepare("select 1 from sqlite_master where type in ('table','view') and name = ?").get(name);
