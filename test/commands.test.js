// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const path = require('path');
const { spawnSync } = require('child_process');
const { blocked, filterHelp } = require('../lib/commands');
const { prepare } = require('../lib/wrapper');

const bin = path.join(__dirname, '..', 'bin', 'hushtab-cli.js');

test('every blocked command is rejected before program() runs', () => {
  for (const command of Object.keys(blocked)) {
    const r = prepare(['-s=x', command], {});
    assert.deepStrictEqual(r, { error: `hushtab-cli: '${command}' is not available: ${blocked[/** @type {keyof typeof blocked} */ (command)]}` });
  }
  const r = spawnSync(process.execPath, [bin, 'console'], { encoding: 'utf8', timeout: 10_000 });
  assert.strictEqual(r.status, 1);
  assert.match(r.stderr, /^hushtab-cli: 'console' is not available/);
  assert.strictEqual(r.stdout, '');
});

test('help lists no blocked command and no empty section', () => {
  const help = {
    global: 'Core:\n  open [url]  open\n  attach [name]  attach\n\nWebMCP:\n  webmcp-list  list\n  webmcp-call <name>  call\n\nInstall:\n  install  init\n  install-browser [browser]  install',
    commands: { open: {}, attach: {}, 'webmcp-list': {}, install: {}, 'install-browser': {} },
  };
  filterHelp(help);
  assert.strictEqual(help.global, 'Core:\n  open [url]  open\n\nInstall:\n  install-browser [browser]  install');
  assert.deepStrictEqual(Object.keys(help.commands), ['open', 'install-browser']);
});
