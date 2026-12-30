// The numbers the PRD promises. Run quality.mjs, clash.mjs and planted-run.mjs with -v to see what missed.
import test from 'node:test';
import assert from 'node:assert/strict';
const share = (l) => l.filter((x) => x.ok).length / l.length;
test('the right memory is in the block 9 times in 10, and unrelated prompts get nothing', async () => {
  const { result: r } = await import('./quality.mjs');
  assert.ok(share([...r.tune, ...r.held]) >= 0.9); assert.ok(share(r.held) >= 0.85); assert.ok(share(r.second) >= 0.9);
  assert.ok(share([...r.quiet, ...r.quietHeld]) === 1); assert.ok(share(r.everyday) >= 0.9);
});
test('clashes: found, and quiet about look-alikes', async () => {
  const c = await import('./clash.mjs'), p = await import('./planted-run.mjs');
  assert.ok(c.missed.length <= 2); assert.ok(c.wrong.length <= 1); assert.equal(c.swallowed.length, 0); assert.ok(p.found >= 19); assert.ok(p.noisy.length <= 1);
});
test('the note a new one contradicts is among the few offered to the agent', async () => {
  const { missed, average } = await import('./close-run.mjs');
  assert.ok(missed.length <= 4); assert.ok(average < 130);
});
