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

test('parseArgs: images joins the query words; -h alone is help', () => {
  assert.deepStrictEqual(parseArgs(['images', 'red', '-fox', '--x']), { command: 'images', args: ['red -fox --x'], flags: new Set() });
  assert.deepStrictEqual(parseArgs(['images', '-h']), { help: true });
  assert.deepStrictEqual(parseArgs(['images', 'what', '-h', 'is']), { command: 'images', args: ['what -h is'], flags: new Set() });
  assert.match(/** @type {any} */ (parseArgs(['images'])).error, /wrong number of arguments for images/);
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
  assert.match(/** @type {any} */ (parseArgs(['install-browser'])).error, /unknown command install-browser/);
});

test('hushtab --help lists search; an empty search, an unknown site or command and a missing input exit 1', () => {
  assert.match(execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf-8' }), /^ {2}search <query> /m);
  // HUSHTAB_URL set: the empty query fails before any server is contacted.
  // A temporary home: site files in the real ~/.config/hushtab/sites would change the output.
  const env = { ...process.env, HOME: fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-cli-')), HUSHTAB_URL: 'http://127.0.0.1:9', HUSHTAB_TOKEN: 'x' };
  assert.throws(() => execFileSync(process.execPath, [cli, 'search', ' '], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /^hushtab: search needs a query\n$/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'images', ' '], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /^hushtab: images needs a query\n$/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'run', 'nosuch', 'x'], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /no site file nosuch: `hushtab sites` lists them/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'run', 'ecosia', ' '], { stdio: 'pipe', env }), /** @param {any} e */ e => e.status === 1 && /^hushtab: ecosia needs an input: hushtab run ecosia <input>\n$/.test(e.stderr));
  assert.throws(() => execFileSync(process.execPath, [cli, 'eval', '1'], { stdio: 'pipe' }), /** @param {any} e */ e => e.status === 1 && /unknown command eval[\s\S]*Usage: hushtab/.test(e.stderr));
});

test('hushtab skill prints SKILL.md without a server or the browser driver', () => {
  const env = { ...process.env, HUSHTAB_URL: '', HUSHTAB_TOKEN: '', FAKE_DRIVER: 'missing' };
  const out = execFileSync(process.execPath, ['-r', path.join(__dirname, 'fixtures', 'fake-driver.js'), cli, 'skill'], { encoding: 'utf-8', env });
  assert.match(out, /^---\nname: hushtab\n/);
  assert.equal(out, fs.readFileSync(path.join(__dirname, '../skills/hushtab/SKILL.md'), 'utf-8'));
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

test('a local server without Chrome gives an install hint; a remote one passes the error on', async () => {
  const { execFile } = require('child_process');
  const http = require('http');
  const stub = http.createServer((req, res) => {
    res.writeHead(200, { 'content-type': 'application/json' });
    res.end(req.url === '/health' ? 'ok' : JSON.stringify({ ok: false, error: "browserType.launchPersistentContext: Chromium distribution 'chrome' is not found at /opt/google/chrome/chrome" }));
  });
  await new Promise(resolve => stub.listen(0, '127.0.0.1', () => resolve(undefined)));
  const port = /** @type {import('net').AddressInfo} */ (stub.address()).port;
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-cli-'));
  fs.mkdirSync(path.join(home, '.cache', 'hushtab'), { recursive: true });
  // This process's pid keeps the state file live for the CLI.
  fs.writeFileSync(path.join(home, '.cache', 'hushtab', 'server.json'), JSON.stringify({ port, token: 't', pid: process.pid }));
  /** @param {Record<string, string>} env @returns {Promise<string>} */
  const stderr = env => new Promise(resolve => execFile(process.execPath, [cli, 'open', 'https://example.com/'], { env: { ...process.env, HOME: home, HUSHTAB_URL: '', HUSHTAB_TOKEN: '', ...env } }, (_, __, err) => resolve(err)));
  try {
    assert.match(await stderr({}), /^hushtab: Google Chrome is not installed here\. Install it from https:\/\/www\.google\.com\/chrome\//);
    assert.match(await stderr({ HUSHTAB_URL: `http://127.0.0.1:${port}`, HUSHTAB_TOKEN: 't' }), /^hushtab: browserType\.launchPersistentContext: Chromium distribution/);
  } finally {
    stub.close();
    fs.rmSync(home, { recursive: true });
  }
});

test('a missing or other patchright-core stops local mode and serve before a server starts; remote mode needs none', () => {
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-cli-'));
  /** @param {string[]} args @param {Record<string, string>} env */
  const run = (args, env) => {
    try {
      execFileSync(process.execPath, ['-r', path.join(__dirname, 'fixtures', 'fake-driver.js'), cli, ...args], { stdio: 'pipe', encoding: 'utf-8', env: { ...process.env, HOME: home, HUSHTAB_URL: '', HUSHTAB_TOKEN: '', ...env } });
    } catch (e) {
      return e.stderr;
    }
  };
  try {
    for (const args of [['open', 'https://example.com/'], ['serve']])
      assert.match(run(args, { FAKE_DRIVER: 'missing', HUSHTAB_TOKEN: args[0] === 'serve' ? 't' : '' }), /^hushtab: patchright-core \(the browser driver\) is not installed\. Install patchright-core@1\.64\.3 next to hushtab \(`npm i -g patchright-core@1\.64\.3` for a global install\)/, args[0]);
    assert.match(run(['open', 'https://example.com/'], { FAKE_DRIVER: 'old' }), /^hushtab: patchright-core 1\.0\.0 is installed, but hushtab needs 1\.64\.3\./);
    assert.ok(!fs.existsSync(path.join(home, '.cache', 'hushtab', 'server.json')), 'no local server started');
    assert.match(run(['open', 'https://example.com/'], { FAKE_DRIVER: 'missing', HUSHTAB_URL: 'http://127.0.0.1:9', HUSHTAB_TOKEN: 't' }), /^hushtab: cannot reach/);
  } finally {
    fs.rmSync(home, { recursive: true });
  }
});
