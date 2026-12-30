// Finds which folders an agent worked in, from the tools it called. Contents are never kept.
import path from 'node:path';

const PATH_KEYS = /^(file_?path|absolute_?path|target_?file|path|dir(ectory)?(_?path)?|cwd|workdir|notebook_path|search_?path|search_?directory|filename)$/i;
const WRITES = /^(edit|multiedit|write|notebookedit|write_file|edit_file|write_to_file|replace|replace_file_content|multi_replace_file_content|apply_patch|patch|create_file|str_replace|str_replace_editor|fs_write)$/i;
const READS = /^(read|read_file|read_many_files|view_file|list_dir|list_directory|ls|glob|grep|grep_search|find_by_name|search_files|fs_read)$/i;
const ABS = /(?:"((?:\/|[A-Za-z]:\\)[^"\n]{2,300})"|'((?:\/|[A-Za-z]:\\)[^'\n]{2,300})'|(?<![\w.:~/-])((?:\/(?:Users|home|root|mnt|opt|srv|workspace|private|tmp|var|Volumes)\/|[A-Za-z]:\\)(?:\\ |[^\s"'`;|&<>(),*$])+))/g;
const TILDE = /(?<![\w/])~\/((?:\\ |[^\s"'`;|&<>(),*$])+)/g;

/** @returns {{path:string,w:number}[]} */
export function touchedBy(name, input, { cwd, home }) {
  const out = [];
  const add = (p, w) => {
    if (typeof p !== 'string' || !p || p.length > 500 || /[\n"'`]/.test(p) || /\\n?$/.test(p) && path.sep === '/') return;
    if (p.startsWith('~/')) p = path.join(home, p.slice(2));
    if (p.startsWith('file://')) { try { p = decodeURIComponent(p.slice(7)); } catch { return; } }
    if (!path.isAbsolute(p)) { if (!cwd) return; p = path.join(cwd, p); }
    out.push({ path: p, w });
  };
  if (typeof input === 'string') {
    try { input = JSON.parse(input); } catch { input = { command: input }; }
  }
  if (!input || typeof input !== 'object') return out;
  const w = WRITES.test(name) ? 4 : READS.test(name) ? 1 : 2;
  for (const [k, v] of Object.entries(input)) {
    if (typeof v === 'string' && PATH_KEYS.test(k)) add(v, /cwd|workdir/i.test(k) ? 1 : w);
    else if (/^(command|cmd|CommandLine|input|patch|prompt|script|code)$/i.test(k)) {
      const text = (Array.isArray(v) ? v.join(' ') : String(v ?? '')).slice(0, 20000);
      for (const m of text.matchAll(/^\*\*\* (?:Update|Add|Delete) File: (.+)$/gm)) add(m[1].trim(), 4);
      let n = 0;
      for (const m of text.matchAll(ABS)) { add((m[1] ?? m[2] ?? m[3]).replace(/\\ /g, ' '), 1); if (++n > 12) break; }
      for (const m of text.matchAll(TILDE)) { add('~/' + m[1].replace(/\\ /g, ' '), 1); if (++n > 20) break; }
    }
  }
  return out;
}
