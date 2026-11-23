#!/usr/bin/env node
// @ts-check
'use strict';

const path = require('path');
const { clientDir, prepare, convertOutput, brandHelp } = require('../lib/wrapper');
const { filterHelp } = require('../lib/commands');

const prepared = prepare(process.argv.slice(2), process.env);
if ('error' in prepared) {
  console.error(prepared.error);
  process.exit(1);
}
process.argv = [...process.argv.slice(0, 2), ...prepared.argv];
process.env = prepared.env;

// program() requires this same file, so the cached object it gets is the rebranded one.
const help = require(path.join(clientDir, 'help.json'));
filterHelp(help);
brandHelp(help);
// shortcut: also rebrands "playwright-cli" in page text that `find`, `eval` and the like print; narrow it if that matters.
const options = { cwd: process.cwd(), snapshotFile: prepared.snapshotFile };
for (const method of /** @type {const} */ (['log', 'error'])) {
  const original = console[method];
  console[method] = (...args) => original(...args.map(a => typeof a === 'string' ? convertOutput(a, options) : a));
}

const { program } = require(path.join(clientDir, 'program.js'));
program({ embedderVersion: require('../package.json').version }).then(() => {
  // The client can leave a handle open (`list` sometimes waited 30 s after printing). Exit once stdout is flushed.
  process.stdout.write('', () => process.exit());
}, e => {
  console.error(e.message);
  process.exit(1);
});
