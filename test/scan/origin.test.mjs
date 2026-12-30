// npx keeps what it once got from an address, so an old Memtry can come back. The copy in the brain wins when it is newer.
import test from 'node:test'; import assert from 'node:assert/strict'; import fs from 'node:fs'; import os from 'node:os'; import path from 'node:path'; import { spawnSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
import { newer } from '../../src/origin.mjs';
const ROOT = fileURLToPath(new URL('../..', import.meta.url));
test('versions are compared as numbers', () => { assert.ok(newer('2.0.10', '2.0.9') > 0); assert.ok(newer('2.1.0', '2.0.99') > 0); assert.equal(newer('2.0.0', '2.0.0'), 0); assert.ok(newer('2.0.0', '3.0.0') < 0); });
test('an old copy hands over to the newer one in the brain, and only then', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'memtry-origin-')), app = path.join(home, '.memtry', 'app'); const env = { ...process.env, HOME: home, USERPROFILE: home, MEMTRY_HOME: '' };
  for (const p of ['bin', 'src', 'web', 'package.json']) fs.cpSync(path.join(ROOT, p), path.join(app, p), { recursive: true });
  const set = (v) => fs.writeFileSync(path.join(app, 'package.json'), JSON.stringify({ ...JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')), version: v }));
  const says = () => spawnSync(process.execPath, [path.join(ROOT, 'bin', 'memtry.mjs'), '--version'], { env, encoding: 'utf8' }).stdout.trim();
  const mine = JSON.parse(fs.readFileSync(path.join(ROOT, 'package.json'), 'utf8')).version;
  set('99.0.0'); assert.equal(says(), '99.0.0'); set('1.0.0'); assert.equal(says(), mine); fs.writeFileSync(path.join(app, 'package.json'), 'broken'); assert.equal(says(), mine);
  fs.rmSync(home, { recursive: true, force: true });
});
