#!/usr/bin/env node
// @ts-check
'use strict';

const path = require('path');
const { clientDir, prepare, convertOutput, brandHelp } = require('../lib/wrapper');
const { filterHelp } = require('../lib/commands');
const { waitForParser, TIMEOUT_MS } = require('../lib/settle');
const { search } = require('../lib/search');

const prepared = prepare(process.argv.slice(2), process.env);
if ('error' in prepared) {
  console.error(prepared.error);
  process.exit(1);
}
if (prepared.query !== undefined)
  runSearch(prepared.query, prepared.session);
else
  main();

/**
 * `search <query>`: runs `goto`/`open` as child processes of this file, so the output and the wait are theirs.
 * @param {string} query @param {string | undefined} session
 */
function runSearch(query, session) {
  if (!query.trim()) {
    console.error('hushtab-cli: search needs a query');
    process.exit(1);
  }
  const { spawn } = require('child_process');
  const run = (/** @type {string[]} */ argv) => new Promise(/** @returns {void} */ (resolve, reject) => {
    const child = spawn(process.execPath, [__filename, ...(session === undefined ? [] : [`-s=${session}`]), ...argv], { stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '', stderr = '';
    child.stdout.setEncoding('utf-8').on('data', d => stdout += d);
    child.stderr.setEncoding('utf-8').on('data', d => stderr += d);
    child.on('error', reject);
    child.on('close', code => resolve({ stdout, stderr, code: code ?? 1 }));
  });
  search(query, { run }).then(({ stdout, stderr, code }) => {
    process.stdout.write(stdout);
    process.stderr.write(stderr);
    process.exitCode = code;
  }, e => {
    console.error(e.message);
    process.exitCode = 1;
  });
}

function main() {
  process.argv = [...process.argv.slice(0, 2), ...prepared.argv];
  process.env = prepared.env;

  // program() requires this same file, so the cached object it gets is the rebranded one.
  const help = require(path.join(clientDir, 'help.json'));
  filterHelp(help);
  brandHelp(help);
  // shortcut: also rebrands "playwright-cli" in page text that `find`, `eval` and the like print; narrow it if that matters.
  /** @type {{ cwd: string, snapshotFile?: string, full?: boolean, page?: string, pending?: boolean }} */
  let options = { cwd: process.cwd(), snapshotFile: prepared.snapshotFile, full: prepared.full };
  // `open` and `goto` buffer their output: it is printed once the page's compact view is ready.
  /** @type {any[][] | undefined} */
  let buffer = prepared.wait ? [] : undefined;
  const log = console.log;
  for (const method of /** @type {const} */ (['log', 'error'])) {
    const original = console[method];
    console[method] = (...args) => {
      const converted = args.map(a => typeof a === 'string' ? convertOutput(a, options) : a);
      if (method === 'log' && buffer)
        buffer.push(converted);
      else
        original(...converted);
    };
  }

  // The client exits on its own after some errors (unknown option, browser not open): print the held output first.
  // `held` is the first output while the snapshots run.
  /** @type {any[][] | undefined} */
  let held;
  process.on('exit', () => {
    const out = held ?? buffer;
    held = buffer = undefined;
    for (const args of out ?? [])
      log(...args);
  });

  const { program } = require(path.join(clientDir, 'program.js'));
  const embedder = { embedderVersion: require('../package.json').version };

  /** Runs `snapshot` in this process, through the same conversion. */
  async function snapshot() {
    options = { cwd: process.cwd() };
    buffer = [];
    process.argv = [...process.argv.slice(0, 2), ...(prepared.session === undefined ? [] : [`-s=${prepared.session}`]), 'snapshot'];
    // An exit inside the snapshot (browser closed meanwhile) ends the wait instead, keeping the first output and its exit code.
    const exit = process.exit;
    process.exit = () => { throw new Error('snapshot exited'); };
    try {
      await program(embedder);
    } finally {
      process.exit = exit;
    }
    const text = buffer.map(args => args[0]).join('\n');
    return { page: options.page, pending: !!options.pending, header: text.slice(text.indexOf('### Page\n'), text.indexOf('### Page content\n')) };
  }

  /**
   * Prints the buffered output. When the page's site parser could not render it yet and `wait`,
   * waits and puts the last snapshot's `### Page` header and page content in place of the first ones.
   */
  async function flush(wait = true) {
    if (!buffer)
      return;
    const first = held = buffer, firstPage = options.page;
    if (wait && options.pending && firstPage !== undefined) {
      const exitCode = process.exitCode;
      const last = await waitForParser({ run: snapshot }).catch(() => undefined);
      process.exitCode = exitCode;
      if (last?.page !== undefined) {
        const note = last.pending ? `\n(page did not finish loading in ${TIMEOUT_MS / 1000} s)` : '';
        const section = '### Page content\n' + firstPage;
        for (const args of first) {
          const i = typeof args[0] === 'string' ? args[0].lastIndexOf(section) : -1;
          if (i < 0)
            continue;
          // The header has no page text, so its last `### Page` line before the section is the daemon's.
          const h = args[0].lastIndexOf('### Page\n', i);
          const start = h >= 0 && last.header.startsWith('### Page\n') ? h : i;
          args[0] = args[0].slice(0, start) + (start === h ? last.header : '') + '### Page content\n' + last.page + note + args[0].slice(i + section.length);
        }
      }
    }
    held = buffer = undefined;
    for (const args of first)
      log(...args);
  }

  program(embedder).then(flush).then(() => {
    // The client can leave a handle open (`list` sometimes waited 30 s after printing). Exit once stdout is flushed.
    process.stdout.write('', () => process.exit());
  }, async e => {
    await flush(false);
    console.error(e.message);
    process.exit(1);
  });
}
