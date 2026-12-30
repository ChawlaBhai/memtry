// Where each agent keeps its chats, and how to read them. Everything here only reads.
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { eachLine, parse } from './lines.mjs';
import { Chat, iso } from './chat.mjs';
import { touchedBy } from './touched.mjs';
import { openReadOnly, hasTable } from './sqlite.mjs';

const home = () => os.homedir();
const inHome = (...p) => path.join(home(), ...p);
const exists = (p) => fs.existsSync(p);
const sizeOf = (p) => { try { return fs.statSync(p).size; } catch { return 0; } };
const appData = (...p) =>
  process.platform === 'darwin' ? inHome('Library', 'Application Support', ...p)
    : process.platform === 'win32' ? path.join(process.env.APPDATA || inHome('AppData', 'Roaming'), ...p)
      : path.join(process.env.XDG_CONFIG_HOME || inHome('.config'), ...p);
const dataHome = (...p) => path.join(process.env.XDG_DATA_HOME || inHome('.local', 'share'), ...p);

/** Every file under dir that passes, without following links. */
export function walk(dir, keep, skipDir = () => false, depth = 8) {
  const out = [];
  let list;
  try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return out; }
  for (const e of list) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) { if (depth > 0 && !skipDir(e.name)) out.push(...walk(p, keep, skipDir, depth - 1)); }
    else if (e.isFile() && keep(e.name, p)) out.push(p);
  }
  return out;
}

const readJson = (f) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return null; } };
const textOf = (content) => typeof content === 'string' ? content
  : Array.isArray(content) ? content.map((c) => (typeof c === 'string' ? c : c?.text ?? '')).filter(Boolean).join('\n') : '';
const fromUri = (u) => {
  if (!u) return '';
  if (!u.startsWith('file://')) return u.includes('://') ? '' : u;
  try { u = decodeURIComponent(u.slice(7)); } catch { u = u.slice(7); }
  return /^\/[A-Za-z]:/.test(u) ? path.normalize(u.slice(1)) : u;
};

/* ---------- Claude Code ---------- */
const claudeDir = () => path.join(process.env.CLAUDE_CONFIG_DIR || inHome('.claude'), 'projects');
const claude = {
  id: 'claude', name: 'Claude Code',
  files: () => [
    ...walk(claudeDir(), (n) => n.endsWith('.jsonl') && !n.startsWith('agent-'), (d) => d === 'subagents' || d === 'tool-results', 2),
    ...[path.join(path.dirname(claudeDir()), 'history.jsonl')].filter(exists), // last: it still lists chats that were cleaned up after 30 days
  ],
  async prepare() { return { have: new Set() }; },
  async read(file, { emit, skip, onBytes, seen, have }) {
    if (path.dirname(file) === path.dirname(claudeDir())) {
      const old = new Map();
      await eachLine(file, (l) => {
        const o = parse(l);
        if (!o?.sessionId || typeof o.display !== 'string' || have.has(o.sessionId)) return;
        let c = old.get(o.sessionId);
        if (!c) old.set(o.sessionId, c = new Chat({ agent: 'claude', id: o.sessionId, file, cwd: o.project }));
        c.say(o.display, o.timestamp, { cwd: o.project });
      }, { onBytes });
      for (const c of old.values()) if (c.msgs.length) emit(c);
      return;
    }
    have.add(path.basename(file, '.jsonl'));
    const chat = new Chat({ agent: 'claude', id: path.basename(file, '.jsonl'), file });
    let byProgram = 0;
    await eachLine(file, (line) => {
      if (line.indexOf('"type":"user"') !== -1) {
        if (line.indexOf('"tool_use_id"') !== -1) return;
        const o = parse(line);
        if (o?.type !== 'user' || o.isMeta || o.isSidechain || o.isCompactSummary || o.sourceToolAssistantUUID) return;
        if (/^(sdk|system)$/.test(o.promptSource || '') || /^sdk/.test(o.entrypoint || '')) { byProgram++; return; }
        const from = typeof o.origin === 'object' ? o.origin?.kind : o.origin;
        if (from && from !== 'human') return;
        if (o.turnOrigin && o.turnOrigin !== 'human') return;
        if (!from && /^(local|harness)$/.test(o.rowSource || '')) return; // printed by a command, not typed
        if (o.uuid) { if (seen.has(o.uuid)) return; seen.add(o.uuid); } // a forked chat repeats its past
        chat.say(textOf(o.message?.content), o.timestamp, { cwd: o.cwd, ref: o.uuid });
      } else if (line.indexOf('"type":"tool_use"') !== -1) {
        const o = parse(line);
        if (o?.type !== 'assistant' || o.isSidechain || !Array.isArray(o.message?.content)) return;
        for (const c of o.message.content) if (c?.type === 'tool_use') chat.touch(touchedBy(c.name, c.input, { cwd: o.cwd, home: home() }));
      } else if (line.length < 4096 && line.indexOf('-title"') !== -1) {
        const o = parse(line);
        const t = o?.type === 'custom-title' ? o.customTitle : o?.type === 'ai-title' && !chat.named ? o.aiTitle : '';
        if (t) { chat.title = String(t).slice(0, 1500); chat.named = true; }
      }
    }, { onBytes });
    if (chat.msgs.length) emit(chat);
    else skip(file, byProgram ? 'started by a program, nobody typed in it' : 'no typed messages');
  },
};

/* ---------- Codex ---------- */
const codexDir = () => process.env.CODEX_HOME || inHome('.codex');
const codex = {
  id: 'codex', name: 'Codex',
  files: () => ['sessions', 'archived_sessions'].flatMap((d) => walk(path.join(codexDir(), d), (n) => n.endsWith('.jsonl'))),
  async prepare() {
    const titles = new Map();
    const f = path.join(codexDir(), 'session_index.jsonl');
    if (exists(f)) await eachLine(f, (l) => { const o = parse(l); if (o?.id && o.thread_name) titles.set(o.id, o.thread_name); });
    return { titles };
  },
  async read(file, { emit, skip, onBytes, titles }) {
    const chat = new Chat({ agent: 'codex', id: path.basename(file, '.jsonl').replace(/^rollout-[\dT-]{19}-/, ''), file });
    let cwd = '', helper = false, known = false;
    await eachLine(file, (line) => {
      if (helper) return;
      const start = line.subarray(0, 400).toString('latin1');
      const meta = start.includes('"session_meta"') || start.includes('"turn_context"');
      const said = start.includes('"role":"user"');
      const call = /"type":"(function_call|custom_tool_call|local_shell_call)"/.test(start);
      if (!meta && !said && !call) { if (start.includes('"timestamp"')) known = true; return; }
      const o = parse(line); if (!o) return;
      const p = o.payload ?? o;
      known = true;
      if (meta) {
        if (p.cwd) cwd = p.cwd;
        if (o.type === 'session_meta') {
          if (p.id) chat.id = p.id;
          if ((p.source && typeof p.source === 'object' && p.source.subagent) || p.thread_source === 'subagent') helper = true;
        }
      } else if (said && p.type === 'message') {
        const kinds = p.internal_chat_message_metadata_passthrough?.content_item_kinds;
        const parts = (Array.isArray(p.content) ? p.content : [{ text: p.content }])
          .filter((_, i) => !Array.isArray(kinds) || !kinds[i] || kinds[i] === 'user.text');
        // Each part is judged alone: tools put their notes beside the person's words.
        const m = parts.map((c) => c?.text || '').filter(Boolean);
        chat.say(m.length > 1 ? m.filter((t) => !/^\s*<\/?[a-z_]+[^>]*>\s*$/.test(t)).join('\n') : m[0], o.timestamp, { cwd, ref: p.id });
      } else if (call) {
        chat.touch(touchedBy(p.name || 'shell', p.arguments ?? p.input ?? p.action, { cwd, home: home() }));
      }
    }, { onBytes });
    if (titles.has(chat.id)) chat.title = titles.get(chat.id);
    if (helper) skip(file, 'a helper the agent started, nobody typed in it');
    else if (chat.msgs.length) emit(chat);
    else skip(file, known ? 'no typed messages' : 'unknown format');
  },
};

/* ---------- Gemini CLI ---------- */
const geminiDir = () => path.join(process.env.GEMINI_CLI_HOME || home(), '.gemini');
const gemini = {
  id: 'gemini', name: 'Gemini CLI',
  files: () => walk(path.join(geminiDir(), 'tmp'), (n, p) => /\.jsonl?$/.test(n) && path.basename(path.dirname(p)) === 'chats', () => false, 2),
  async prepare() {
    const folders = new Map(Object.entries(readJson(path.join(geminiDir(), 'projects.json'))?.projects || {}).map(([p, slug]) => [slug, p]));
    return { folders };
  },
  async read(file, { emit, skip, onBytes, folders }) {
    const slug = path.basename(path.dirname(path.dirname(file)));
    let cwd = folders.get(slug) || '';
    if (!cwd) try { cwd = fs.readFileSync(path.join(path.dirname(path.dirname(file)), '.project_root'), 'utf8').trim(); } catch { /* older versions */ }
    const chat = new Chat({ agent: 'gemini', id: path.basename(file).replace(/\.jsonl?$/, ''), file, cwd });
    const seen = new Set();
    let known = false, helper = false;
    const take = (o) => {
      if (!o || typeof o !== 'object') return;
      if (o.sessionId) { known = true; if (o.kind === 'subagent') helper = true; }
      if (Array.isArray(o.messages)) o.messages.forEach(take);
      if (Array.isArray(o.$set?.messages)) o.$set.messages.forEach(take);
      if (o.id) { if (seen.has(o.id)) return; seen.add(o.id); }
      if (o.type === 'user') chat.say(textOf(o.content), o.timestamp, { ref: o.id });
      else if (o.type === 'gemini') for (const c of o.toolCalls || []) chat.touch(touchedBy(c.name, c.args, { cwd, home: home() }));
    };
    if (file.endsWith('.json')) {
      if (sizeOf(file) > 64 << 20) return skip(file, 'one file over 64 MB, too large to open safely');
      onBytes?.(sizeOf(file)); take(readJson(file));
    } else await eachLine(file, (l) => take(parse(l)), { onBytes });
    if (helper) skip(file, 'a helper the agent started, nobody typed in it');
    else if (chat.msgs.length) emit(chat);
    else skip(file, known ? 'no typed messages' : 'unknown format');
  },
};

/* ---------- Antigravity ---------- */
const agyDirs = () => ['antigravity', 'antigravity-cli', 'antigravity-ide'].map((d) => path.join(geminiDir(), d)).filter(exists);
const antigravity = {
  id: 'antigravity', name: 'Antigravity',
  files: () => agyDirs().flatMap((d) => [
    ...walk(path.join(d, 'brain'), (n, p) => n === 'transcript.jsonl' && path.basename(path.dirname(p)) === 'logs', () => false, 3),
    ...[path.join(d, 'history.jsonl')].filter(exists),
  ]).sort((a, b) => (a.endsWith('history.jsonl') ? 1 : 0) - (b.endsWith('history.jsonl') ? 1 : 0)),
  async prepare({ note }) {
    const about = new Map();
    for (const d of agyDirs()) {
      const f = path.join(d, 'conversation_summaries.db');
      if (exists(f)) try {
        const db = await openReadOnly(f);
        try {
          for (const r of db.prepare('select conversation_id id, title, workspace_uris w, nesting_depth depth, parent_conversation_id parent from conversation_summaries').all()) {
            let w = []; try { w = JSON.parse(r.w); } catch { /* none */ }
            about.set(r.id, { title: r.title, cwd: fromUri(w[0]), helper: r.depth > 0 || !!r.parent });
          }
        } finally { db.close(); }
      } catch (e) { note(f, `titles and folders not read: ${e.message}`); }
      const h = path.join(d, 'history.jsonl');
      if (exists(h)) await eachLine(h, (l) => {
        const o = parse(l);
        if (o?.conversationId && o.workspace && !about.get(o.conversationId)?.cwd) about.set(o.conversationId, { ...about.get(o.conversationId), cwd: o.workspace });
      });
      // A conversation with no readable transcript is still worth counting out loud.
      const written = new Set(); try { fs.readdirSync(path.join(d, 'brain')).forEach((n) => written.add(n)); } catch { /* none */ }
      for (const c of walk(path.join(d, 'conversations'), (n) => /\.(db|pb)$/.test(n), () => false, 0)) {
        const id = path.basename(c).replace(/\.\w+$/, '');
        if (!exists(path.join(d, 'brain', id, '.system_generated', 'logs', 'transcript.jsonl'))) note(c, 'kept only in a private format, not readable');
      }
    }
    return { about, done: new Set() };
  },
  async read(file, { emit, skip, onBytes, about, done }) {
    if (file.endsWith('history.jsonl')) { // the terminal version logs each prompt here
      const chats = new Map();
      await eachLine(file, (l) => {
        const o = parse(l);
        if (!o || typeof o.display !== 'string' || !o.conversationId || done.has(o.conversationId)) return;
        let c = chats.get(o.conversationId);
        if (!c) chats.set(o.conversationId, c = new Chat({ agent: 'antigravity', id: o.conversationId, file, cwd: o.workspace, title: about.get(o.conversationId)?.title }));
        c.say(o.display, o.timestamp, { cwd: o.workspace });
      }, { onBytes });
      for (const c of chats.values()) if (c.msgs.length) emit(c);
      return;
    }
    const id = file.split(path.sep).at(-4);
    const info = about.get(id) || {};
    if (info.helper) { done.add(id); return skip(file, 'a helper the agent started, nobody typed in it'); }
    if (done.has(id)) return skip(file, 'the same chat was already read');
    const chat = new Chat({ agent: 'antigravity', id, file, cwd: info.cwd, title: info.title });
    let known = false;
    await eachLine(file, (line) => {
      const user = line.indexOf('"USER_INPUT"') !== -1;
      if (!user && line.indexOf('"tool_calls"') === -1) return;
      const o = parse(line); if (!o) return;
      known = true;
      if (user && o.type === 'USER_INPUT') chat.say(o.content, o.created_at, { ref: `step ${o.step_index}` });
      else for (const t of o.tool_calls || []) {
        const args = Object.fromEntries(Object.entries(t.args || {}).map(([k, v]) => [k, typeof v === 'string' ? v.replace(/^"(.*)"$/s, '$1') : v]));
        chat.touch(touchedBy(t.name, args, { cwd: args.Cwd || chat.cwd, home: home() }));
      }
    }, { onBytes });
    if (chat.msgs.length) { done.add(id); emit(chat); }
    else skip(file, known ? 'no typed messages' : 'unknown format');
  },
};

/* ---------- OpenCode ---------- */
const openDb = () => [dataHome('opencode', 'opencode.db'), appData('opencode', 'opencode.db')].filter(exists);
const openOld = () => path.join(dataHome('opencode'), 'storage', 'session');
const opencode = {
  id: 'opencode', name: 'OpenCode',
  files: () => [...new Set([...openDb(), ...walk(openOld(), (n) => n.startsWith('ses_') && n.endsWith('.json'))])],
  async read(file, { emit, skip, onBytes, seen }) {
    onBytes?.(sizeOf(file));
    if (file.endsWith('.json')) { // before SQLite: one file per session, message and part
      const s = readJson(file);
      if (!s?.id) return skip(file, 'unknown format');
      if (s.parentID) return skip(file, 'a helper the agent started, nobody typed in it');
      if (seen.has(s.id)) return;
      const store = path.dirname(path.dirname(path.dirname(file)));
      const chat = new Chat({ agent: 'opencode', id: s.id, file, cwd: s.directory, title: s.title });
      for (const mf of walk(path.join(store, 'message', s.id), (n) => n.endsWith('.json')).sort()) {
        const m = readJson(mf); if (!m?.id) continue;
        for (const pf of walk(path.join(store, 'part', m.id), (n) => n.endsWith('.json')).sort()) openPart(chat, m, readJson(pf));
      }
      return chat.msgs.length ? emit(chat) : skip(file, 'no typed messages');
    }
    const db = await openReadOnly(file);
    const v2chats = new Map();
    try {
      const v1 = hasTable(db, 'session') && hasTable(db, 'part') && hasTable(db, 'message');
      const v2 = hasTable(db, 'session_v2') && hasTable(db, 'session_message');
      if (!v1 && !v2) return skip(file, 'unknown format');
      if (v2) {
        const rows = db.prepare("select id, time_created at, data from session_message where session_id = ? and type = 'user' order by seq");
        for (const s of db.prepare('select id, directory, title, parent_id parent from session_v2').all()) {
          if (s.parent) continue;
          const chat = new Chat({ agent: 'opencode', id: s.id, file, cwd: s.directory, title: s.title });
          for (const r of rows.iterate(s.id)) { try { chat.say(JSON.parse(r.data).text, r.at, { ref: r.id }); } catch { /* one bad row */ } }
          if (chat.msgs.length) v2chats.set(s.id, chat);
        }
      }
      if (!v1) { for (const [id, c] of v2chats) { seen.add(id); emit(c); } return; }
      const parts = db.prepare('select p.data part, m.data msg, m.id mid, m.time_created at from part p join message m on m.id = p.message_id where p.session_id = ? order by m.time_created, p.id');
      for (const s of db.prepare('select id, directory, title, parent_id parent from session').all()) {
        seen.add(s.id);
        if (s.parent) { skip(`${file}#${s.id}`, 'a helper the agent started, nobody typed in it'); continue; }
        const chat = new Chat({ agent: 'opencode', id: s.id, file, cwd: s.directory, title: s.title });
        for (const r of parts.iterate(s.id)) {
          if (r.part.length > 4 << 20) continue;
          try { openPart(chat, { ...JSON.parse(r.msg), id: r.mid, at: r.at }, JSON.parse(r.part)); } catch { /* one bad row */ }
        }
        const newer = v2chats.get(s.id); v2chats.delete(s.id);
        if (chat.msgs.length) emit(chat);
        else if (newer) emit(newer);
        else skip(`${file}#${s.id}`, 'no typed messages');
      }
      for (const [id, c] of v2chats) { seen.add(id); emit(c); }
    } finally { db.close(); }
  },
};
function openPart(chat, m, p) {
  if (!p) return;
  if (m.role === 'user' && p.type === 'text' && !p.synthetic && !p.ignored) chat.say(p.text, m.at ?? m.time?.created, { ref: m.id });
  else if (p.type === 'tool') chat.touch(touchedBy(p.tool, p.state?.input, { cwd: chat.cwd, home: home() }));
}

/* ---------- Cursor ---------- */
const cursorUser = () => appData('Cursor', 'User');
const cursor = {
  id: 'cursor', name: 'Cursor',
  files: () => [
    ...[path.join(cursorUser(), 'globalStorage', 'state.vscdb')].filter(exists),
    ...walk(inHome('.cursor', 'projects'), (n, p) => n.endsWith('.jsonl') && p.includes('agent-transcripts'), (d) => d === 'subagents', 5),
  ],
  async prepare() {
    // Which folder a chat belongs to is written in each window's own small database.
    const folders = new Map();
    for (const w of walk(path.join(cursorUser(), 'workspaceStorage'), (n) => n === 'workspace.json', () => false, 1)) {
      const folder = fromUri(readJson(w)?.folder);
      const dbf = path.join(path.dirname(w), 'state.vscdb');
      if (!folder || !exists(dbf)) continue;
      try {
        const db = await openReadOnly(dbf);
        try {
          const v = db.prepare("select value from ItemTable where key = 'composer.composerData'").get()?.value;
          for (const c of JSON.parse(asText(v) || '{}').allComposers || []) folders.set(c.composerId, folder);
        } finally { db.close(); }
      } catch { /* an old window */ }
    }
    return { folders };
  },
  async read(file, { emit, skip, onBytes, folders }) {
    if (file.endsWith('.jsonl')) {
      const id = path.basename(file, '.jsonl');
      const chat = new Chat({ agent: 'cursor', id, file, cwd: folders.get(id) || '' });
      const at = fs.statSync(file).mtime.toISOString();
      await eachLine(file, (l) => {
        const o = parse(l);
        if (o?.role === 'user') chat.say(textOf(o.message?.content ?? o.content).replace(/<\/?user_query>/g, ''), o.timestamp ?? at);
        else for (const c of Array.isArray(o?.message?.content) ? o.message.content : []) if (c?.type === 'tool_use') chat.touch(touchedBy(c.name, c.input, { cwd: chat.cwd, home: home() }));
      }, { onBytes });
      return chat.msgs.length ? emit(chat) : skip(file, 'no typed messages');
    }
    onBytes?.(sizeOf(file));
    const db = await openReadOnly(file);
    try {
      if (!hasTable(db, 'cursorDiskKV')) return skip(file, 'an old format without chats in it');
      const bubble = db.prepare('select value from cursorDiskKV where key = ?');
      for (const r of db.prepare("select key, value from cursorDiskKV where key >= 'composerData:' and key < 'composerData;'").iterate()) {
        let c; try { c = JSON.parse(asText(r.value)); } catch { continue; }
        if (!c?.composerId) continue;
        const chat = new Chat({ agent: 'cursor', id: c.composerId, file, cwd: folders.get(c.composerId) || '', title: c.name });
        for (const h of c.fullConversationHeadersOnly || c.conversation || []) {
          let b = h;
          if (!('text' in h)) {
            if (h.type !== 1) continue;
            try { b = JSON.parse(asText(bubble.get(`bubbleId:${c.composerId}:${h.bubbleId}`)?.value)); } catch { continue; }
          }
          if (b?.type === 1) chat.say(b.text, b.createdAt ?? c.createdAt, { ref: b.bubbleId });
        }
        if (chat.msgs.length) emit(chat);
      }
    } finally { db.close(); }
  },
};
const asText = (v) => (typeof v === 'string' ? v : v ? Buffer.from(v).toString('utf8') : '');

/* ---------- Kiro ---------- */
const kiroDb = () => [appData('kiro-cli', 'data.sqlite3'), dataHome('kiro-cli', 'data.sqlite3')].filter(exists);
const kiro = {
  id: 'kiro', name: 'Kiro',
  files: () => [...walk(inHome('.kiro', 'sessions'), (n) => n.endsWith('.jsonl')), ...new Set(kiroDb())],
  async read(file, { emit, skip, onBytes }) {
    if (file.endsWith('.jsonl')) {
      const info = readJson(file.replace(/\.jsonl$/, '.json')) || {};
      const chat = new Chat({ agent: 'kiro', id: info.session_id || path.basename(file, '.jsonl'), file, cwd: info.cwd, title: info.title });
      let known = false;
      await eachLine(file, (l) => {
        const o = parse(l); if (!o?.kind || !o.data) return;
        known = true;
        const parts = Array.isArray(o.data.content) ? o.data.content : [];
        if (o.kind === 'Prompt') chat.say(parts.filter((c) => c.kind === 'text').map((c) => c.data).join('\n'), o.data.meta?.timestamp ?? info.created_at, { ref: o.data.message_id });
        else for (const c of parts) if (/tool.?use/i.test(c.kind)) chat.touch(touchedBy(c.data?.name || '', c.data?.input, { cwd: chat.cwd, home: home() }));
      }, { onBytes });
      return chat.msgs.length ? emit(chat) : skip(file, known ? 'no typed messages' : 'unknown format');
    }
    const db = await openReadOnly(file);
    try {
      if (!hasTable(db, 'conversations_v2')) return skip(file, 'an old format');
      for (const r of db.prepare('select key, conversation_id id, value, created_at at from conversations_v2').iterate()) {
        let v; try { v = JSON.parse(r.value); } catch { continue; }
        const chat = new Chat({ agent: 'kiro', id: r.id, file, cwd: r.key });
        for (const h of v.history || []) {
          const u = h.user ?? h[0];
          chat.say(u?.content?.Prompt?.prompt, u?.timestamp ?? r.at);
        }
        chat.msgs.length ? emit(chat) : skip(`${file}#${r.id}`, 'no typed messages');
      }
    } finally { db.close(); }
  },
};

/* ---------- Hermes ---------- */
const hermes = {
  id: 'hermes', name: 'Hermes',
  files: () => [path.join(process.env.HERMES_HOME || inHome('.hermes'), 'state.db')].filter(exists),
  async read(file, { emit, skip, onBytes }) {
    onBytes?.(sizeOf(file));
    const db = await openReadOnly(file);
    try {
      if (!hasTable(db, 'sessions') || !hasTable(db, 'messages')) return skip(file, 'unknown format');
      const rows = db.prepare("select id, role, content, tool_calls calls, timestamp at from messages where session_id = ? and role in ('user','assistant') order by id");
      const cols = new Set(db.prepare('pragma table_info(sessions)').all().map((c) => c.name));
      for (const s of db.prepare(`select id, title, source, parent_session_id parent${cols.has('cwd') ? ', cwd' : ''} from sessions`).all()) {
        const chat = new Chat({ agent: 'hermes', id: s.id, file, title: s.title || '', cwd: s.cwd || '' });
        if (s.source === 'cron') { skip(`${file}#${s.id}`, 'started by a timer, nobody typed in it'); continue; }
        for (const m of rows.iterate(s.id)) {
          if (m.role === 'user') chat.say(m.content, m.at, { ref: String(m.id) });
          else if (m.calls) try {
            for (const c of JSON.parse(m.calls)) chat.touch(touchedBy(c.function?.name || '', c.function?.arguments, { cwd: chat.cwd, home: home() }));
          } catch { /* one bad row */ }
        }
        chat.msgs.length ? emit(chat) : skip(`${file}#${s.id}`, 'no typed messages');
      }
    } finally { db.close(); }
  },
};

export const ALL = [claude, codex, gemini, antigravity, opencode, cursor, kiro, hermes];

/** What is on this machine, without opening a single chat. */
export function listSources() {
  return ALL.map((s) => {
    let files = [];
    try { files = s.files(); } catch { /* unreadable folder */ }
    return { id: s.id, name: s.name, found: files.length > 0, chats: files.length, bytes: files.reduce((n, f) => n + sizeOf(f), 0) };
  });
}

/** Reads every chat of one source. Problems become reasons, never a crash. */
export async function readSource(id, { emit, onBytes }) {
  const s = ALL.find((x) => x.id === id);
  if (!s) throw new Error(`There is no source called "${id}". Known: ${ALL.map((x) => x.id).join(', ')}.`);
  const skipped = [];
  const skip = (file, why) => { skipped.push({ path: file, why }); };
  let files = [], extra = {};
  try { files = s.files(); extra = (await s.prepare?.({ note: skip })) || {}; } catch (e) { skip(id, `not read: ${e.message}`); }
  const seen = new Set();
  for (const f of files) {
    try { await s.read(f, { emit, skip, onBytes, seen, ...extra }); }
    catch (e) { skip(f, `not read: ${e.code === 'EACCES' || e.code === 'EPERM' ? 'no permission' : e.message}`); }
  }
  return { files: files.length, skipped };
}
export { iso };
