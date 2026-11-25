// @ts-check
'use strict';

// 10 s covers the 5 s Cloudflare check seen on Ecosia.
const TIMEOUT_MS = 10_000;
const INTERVAL_MS = 500;

/**
 * Runs `run` every `intervalMs` until its result is not pending or `timeoutMs` has passed since the start.
 * @template {{ pending?: boolean }} T
 * @param {{ run: () => Promise<T>, timeoutMs?: number, intervalMs?: number }} options
 * @returns {Promise<T>} the last result
 */
async function waitForParser({ run, timeoutMs = TIMEOUT_MS, intervalMs = INTERVAL_MS }) {
  const start = Date.now();
  let last;
  do {
    await new Promise(resolve => setTimeout(resolve, intervalMs));
    last = await run();
  } while (last.pending && Date.now() - start < timeoutMs);
  return last;
}

module.exports = { waitForParser, TIMEOUT_MS };
