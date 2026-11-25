// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { waitForParser } = require('../lib/settle');

/** A fake `run` that is pending `times` times, then ready (or never, with Infinity). @param {number} times */
function fake(times) {
  const calls = { n: 0 };
  const run = async () => ({ n: ++calls.n, pending: calls.n <= times });
  return { calls, run };
}

test('waitForParser polls until the page is ready', async () => {
  const { calls, run } = fake(2);
  assert.deepStrictEqual(await waitForParser({ run, intervalMs: 1 }), { n: 3, pending: false });
  assert.strictEqual(calls.n, 3);
});

test('waitForParser stops at the timeout and returns the last pending result', async () => {
  const { calls, run } = fake(Infinity);
  const start = Date.now();
  const last = await waitForParser({ run, timeoutMs: 50, intervalMs: 10 });
  assert.ok(last.pending);
  assert.strictEqual(last.n, calls.n);
  assert.ok(Date.now() - start >= 50 && Date.now() - start < 1000);
});

test('waitForParser runs once when the first snapshot is ready', async () => {
  const { calls, run } = fake(0);
  assert.deepStrictEqual(await waitForParser({ run, intervalMs: 1 }), { n: 1, pending: false });
  assert.strictEqual(calls.n, 1);
});
