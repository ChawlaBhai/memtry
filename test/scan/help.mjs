import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

/** A throwaway home. Call before importing anything from src. */
export function tempHome() {
  const base = fs.realpathSync(process.env.MEMTRY_TEST_DIR || os.tmpdir());
  const dir = fs.mkdtempSync(path.join(base, 'memtry-scan-'));
  Object.assign(process.env, { HOME: dir, USERPROFILE: dir, MEMTRY_HOME: path.join(dir, '.memtry'), MEMTRY_AGENTS_BY_FILES: '1', APPDATA: path.join(dir, 'AppData', 'Roaming'), LOCALAPPDATA: path.join(dir, 'AppData', 'Local'), GIT_CONFIG_NOSYSTEM: '1' });
  for (const k of ['CLAUDE_CONFIG_DIR', 'CODEX_HOME', 'XDG_CONFIG_HOME', 'XDG_DATA_HOME', 'HERMES_HOME', 'COPILOT_HOME', 'GEMINI_CLI_HOME', 'CLINE_DIR', 'CLINE_DATA_DIR', 'CLINE_MCP_SETTINGS_PATH', 'GIT_CONFIG_GLOBAL']) delete process.env[k];
  process.on('exit', () => fs.rmSync(dir, { recursive: true, force: true }));
  return dir;
}
export const put = (p, data, mode) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data, mode ? { mode } : {}); return p; };
export const lines = (...o) => o.map((x) => JSON.stringify(x)).join('\n') + '\n';
/** path → mode + bytes (or link target) of everything under dir */
export function snapshot(dir, skip = ['.memtry']) {
  const out = {};
  const go = (d) => { for (const e of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, e.name), r = path.relative(dir, p); if (skip.includes(r)) continue; if (e.isSymbolicLink()) out[r] = '-> ' + fs.readlinkSync(p); else if (e.isDirectory()) { out[r] = 'dir'; go(p); } else out[r] = `${(fs.statSync(p).mode & 0o777).toString(8)} ${fs.readFileSync(p).toString('latin1')}`; } };
  go(dir);
  return out;
}
export function git(dir, ...a) { return execFileSync('git', ['-C', dir, ...a], { env: { ...process.env, GIT_CONFIG_GLOBAL: path.join(process.env.HOME, '.gitconfig') }, stdio: ['ignore', 'pipe', 'ignore'] }).toString(); }
export function repo(dir, { remote, commits = 1, name = 'Asha', email = 'asha@example.org' } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  git(dir, 'init', '-q');
  if (remote) git(dir, 'remote', 'add', 'origin', remote);
  for (let i = 0; i < commits; i++) git(dir, '-c', `user.name=${name}`, '-c', `user.email=${email}`, '-c', 'commit.gpgsign=false', 'commit', '-q', '--allow-empty', '-m', `c${i}`);
  return dir;
}
