// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { parseArgs } = require('../bin/hushtab');

const cli = path.join(__dirname, '..', 'bin', 'hushtab.js');

test('parseArgs joins the search words into the query, dashes included', () => {
  assert.deepStrictEqual(parseArgs(['search', 'best', 'hiking', 'trails']), { command: 'search', args: ['best hiking trails'], flags: new Set() });
  assert.deepStrictEqual(parseArgs(['search', 'python', '-django', 'npm', '--save-dev']), { command: 'search', args: ['python -django npm --save-dev'], flags: new Set() });
  for (const argv of [['search', '--help'], ['--help'], ['-h', 'open'], []])
    assert.deepStrictEqual(parseArgs(argv), { help: true }, argv.join(' '));
  assert.deepStrictEqual(parseArgs(['search', 'what', 'does', 'git', '-h', 'do']), { command: 'search', args: ['what does git -h do'], flags: new Set() });
});

test('parseArgs: flags per command, arity, rest of the line as text', () => {
  assert.deepStrictEqual(parseArgs(['fill', 'e5', 'Ada', 'Lovelace', '--submit']), { command: 'fill', args: ['e5', 'Ada Lovelace'], flags: new Set(['--submit']) });
  assert.deepStrictEqual(parseArgs(['snapshot', 'e3', '--full']), { command: 'snapshot', args: ['e3'], flags: new Set(['--full']) });
  assert.deepStrictEqual(parseArgs(['find', 'Sign', 'in']), { command: 'find', args: ['Sign in'], flags: new Set() });
  assert.deepStrictEqual(parseArgs(['fill', 'e5', '-5']), { command: 'fill', args: ['e5', '-5'], flags: new Set() });
  assert.deepStrictEqual(parseArgs(['fill', 'e5', '-Secret1', '--submit']), { command: 'fill', args: ['e5', '-Secret1'], flags: new Set(['--submit']) });
  assert.deepStrictEqual(parseArgs(['find', '-webkit']), { command: 'find', args: ['-webkit'], flags: new Set() });
  assert.deepStrictEqual(parseArgs(['run', 'b-item', 'red', 'shoes']), { command: 'run', args: ['b-item', 'red shoes'], flags: new Set() });
  assert.deepStrictEqual(parseArgs(['run', 'b-item']), { command: 'run', args: ['b-item'], flags: new Set() });
  assert.match(/** @type {any} */ (parseArgs(['open', 'x', '--full'])).error, /open takes no --full option/);
  assert.match(/** @type {any} */ (parseArgs(['open'])).error, /wrong number of arguments for open/);
  assert.match(/** @type {any} */ (parseArgs(['click', 'e1', 'e2'])).error, /wrong number/);
  assert.match(/** @type {any} */ (parseArgs(['eval', 'x'])).error, /unknown command eval/);
  assert.match(/** @type {any} */ (parseArgs(['--json', 'open', 'x'])).error, /unknown command --json/);
});

test('hushtab --help lists search; an empty search, an unknown site or command and a missing input exit 1', () => {
  assert.match(execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf-8' }), /^ {2}search <query> /m);
  // HUSHTAB_URL set: the empty query fails before any server is contacted.
  // A temporary home: site files in the real ~/.config/hushtab/sites would change the output.
  const env = { ...process.env, HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-cli-')), HUSHTAB_URL: 'http://127.0.0.1:9', HUSHTAB_TOKEN: 'x' };
  assert.throws(() => execFileSync(process.execPath, [cli, 'search', ' '], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /^hushtab: search needs a query\n$/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'run', 'nosuch', 'x'], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /no site file nosuch: `hushtab sites` lists them/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'run', 'ecosia', ' '], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /^hushtab: ecosia needs an input: hushtab run ecosia <input>\n$/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'eval', '1'], { stdio: 'pipe' }), /** @param {any} e */ e => e.status === 1 && /unknown command eval[\s\S]*Usage: hushtab/.test(e.stderr));
});

test('remote mode needs a token and reports an unreachable server in one line', () => {
  const run = (/** @type {NodeJS.ProcessEnv} */ env) => {
    try {
      execFileSync(process.execPath, [cli, 'open', 'https://example.com/'], { stdio: 'pipe', env: { ...process.env, HUSHTAB_TOKEN: '', ...env } });
    } catch (e) {
      return { status: e.status, stderr: String(e.stderr) };
    }
  };
  assert.deepStrictEqual(run({ HUSHTAB_URL: 'http://127.0.0.1:9' }), { status: 1, stderr: 'hushtab: HUSHTAB_URL is set, so HUSHTAB_TOKEN is needed too\n' });
  const unreachable = run({ HUSHTAB_URL: 'http://127.0.0.1:9', HUSHTAB_TOKEN: 'x' });
  assert.strictEqual(unreachable?.status, 1);
  assert.match(unreachable?.stderr ?? '', /^hushtab: cannot reach http:\/\/127\.0\.0\.1:9: [^\n]+\n$/);
});
