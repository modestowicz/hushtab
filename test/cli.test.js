// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');
const { parseArgs, saveFile } = require('../bin/hushtab');

const cli = path.join(__dirname, '..', 'bin', 'hushtab.js');

test('parseArgs joins the search words into the query, dashes included', () => {
  assert.deepStrictEqual(parseArgs(['search', 'best', 'hiking', 'trails']), { command: 'search', args: ['best hiking trails'], flags: new Set(), options: {} });
  assert.deepStrictEqual(parseArgs(['search', 'python', '-django', 'npm', '--save-dev']), { command: 'search', args: ['python -django npm --save-dev'], flags: new Set(), options: {} });
  for (const argv of [['search', '--help'], ['--help'], ['-h', 'open'], []])
    assert.deepStrictEqual(parseArgs(argv), { help: true }, argv.join(' '));
  assert.deepStrictEqual(parseArgs(['search', 'what', 'does', 'git', '-h', 'do']), { command: 'search', args: ['what does git -h do'], flags: new Set(), options: {} });
});

test('parseArgs: images joins the query words; -h alone is help', () => {
  assert.deepStrictEqual(parseArgs(['images', 'red', '-fox', '--x']), { command: 'images', args: ['red -fox --x'], flags: new Set(), options: {} });
  assert.deepStrictEqual(parseArgs(['images', '-h']), { help: true });
  assert.deepStrictEqual(parseArgs(['images', 'what', '-h', 'is']), { command: 'images', args: ['what -h is'], flags: new Set(), options: {} });
  assert.match(/** @type {any} */ (parseArgs(['images'])).error, /wrong number of arguments for images/);
});

test('parseArgs: flags per command, arity, rest of the line as text', () => {
  assert.deepStrictEqual(parseArgs(['fill', 'e5', 'Ada', 'Lovelace', '--submit']), { command: 'fill', args: ['e5', 'Ada Lovelace'], flags: new Set(['--submit']), options: {} });
  assert.deepStrictEqual(parseArgs(['snapshot', 'e3', '--full']), { command: 'snapshot', args: ['e3'], flags: new Set(['--full']), options: {} });
  assert.deepStrictEqual(parseArgs(['find', 'Sign', 'in']), { command: 'find', args: ['Sign in'], flags: new Set(), options: {} });
  assert.deepStrictEqual(parseArgs(['fill', 'e5', '-5']), { command: 'fill', args: ['e5', '-5'], flags: new Set(), options: {} });
  assert.deepStrictEqual(parseArgs(['fill', 'e5', '-Secret1', '--submit']), { command: 'fill', args: ['e5', '-Secret1'], flags: new Set(['--submit']), options: {} });
  assert.deepStrictEqual(parseArgs(['find', '-webkit']), { command: 'find', args: ['-webkit'], flags: new Set(), options: {} });
  assert.deepStrictEqual(parseArgs(['run', 'b-item', 'red', 'shoes']), { command: 'run', args: ['b-item', 'red shoes'], flags: new Set(), options: {} });
  assert.deepStrictEqual(parseArgs(['run', 'b-item']), { command: 'run', args: ['b-item'], flags: new Set(), options: {} });
  assert.match(/** @type {any} */ (parseArgs(['open', 'x', '--full'])).error, /open takes no --full option/);
  assert.match(/** @type {any} */ (parseArgs(['open'])).error, /wrong number of arguments for open/);
  assert.match(/** @type {any} */ (parseArgs(['click', 'e1', 'e2'])).error, /wrong number/);
  assert.match(/** @type {any} */ (parseArgs(['eval', 'x'])).error, /unknown command eval/);
  assert.match(/** @type {any} */ (parseArgs(['--json', 'open', 'x'])).error, /unknown command --json/);
  assert.match(/** @type {any} */ (parseArgs(['install-browser'])).error, /unknown command install-browser/);
});

test('parseArgs: --images on page commands, a flag in free text too, refused by search', () => {
  assert.deepStrictEqual(parseArgs(['open', 'https://a.b', '--images']), { command: 'open', args: ['https://a.b'], flags: new Set(['--images']), options: {} });
  assert.deepStrictEqual(parseArgs(['run', 'b-item', 'red', '--images', 'shoes']), { command: 'run', args: ['b-item', 'red shoes'], flags: new Set(['--images']), options: {} });
  assert.deepStrictEqual(parseArgs(['find', 'Sign', 'in', '--images']), { command: 'find', args: ['Sign in'], flags: new Set(['--images']), options: {} });
  assert.deepStrictEqual(parseArgs(['fill', 'e5', 'Ada', '--images', '--submit']), { command: 'fill', args: ['e5', 'Ada'], flags: new Set(['--images', '--submit']), options: {} });
  assert.deepStrictEqual(parseArgs(['search', 'cats', '--images']), { command: 'search', args: ['cats --images'], flags: new Set(), options: {} });
  assert.match(/** @type {any} */ (parseArgs(['sites', '--images'])).error, /sites takes no --images option/);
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

test('parseArgs: save takes URLs, --dir and --max with values', () => {
  assert.deepStrictEqual(parseArgs(['save', 'https://a.b/1.jpg', '--dir', '/tmp/x', 'https://a.b/2.jpg', '--max', '330']),
    { command: 'save', args: ['https://a.b/1.jpg', 'https://a.b/2.jpg'], flags: new Set(), options: { '--dir': '/tmp/x', '--max': '330' } });
  assert.deepStrictEqual(parseArgs(['save', 'u', '--dir', 'd']), { command: 'save', args: ['u'], flags: new Set(), options: { '--dir': 'd' } });
  for (const max of ['16', '4096'])
    assert.deepStrictEqual(/** @type {any} */ (parseArgs(['save', 'u', '--dir', 'd', '--max', max])).options, { '--dir': 'd', '--max': max });
  for (const argv of [['save', 'u', '--dir'], ['save', 'u', '--dir', '--max', '330'], ['save', 'u', '--dir', '']])
    assert.match(/** @type {any} */ (parseArgs(argv)).error, /^--dir needs a value$/, argv.join(' '));
  assert.match(/** @type {any} */ (parseArgs(['save', 'u', '--max', '330'])).error, /^save needs --dir <folder>$/);
  for (const max of ['15', '4097', '3.5', 'abc', '-1'])
    assert.match(/** @type {any} */ (parseArgs(['save', 'u', '--dir', 'd', '--max', max])).error, /--max must be a whole number from 16 to 4096/, max);
  assert.match(/** @type {any} */ (parseArgs(['save', '--dir', 'd'])).error, /wrong number of arguments for save/);
  assert.match(/** @type {any} */ (parseArgs(['save', ...Array.from({ length: 51 }, (_, i) => `u${i}`), '--dir', 'd'])).error, /wrong number of arguments for save/);
  assert.match(/** @type {any} */ (parseArgs(['open', 'u', '--dir', 'd'])).error, /open takes no --dir option/);
});

test('saveFile: names from the URL, inside the folder, never overwriting', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-save-'));
  const data = Buffer.from('x');
  try {
    assert.equal(saveFile(dir, 'https://a.b/media/shoe-1.jpg?w=400#x', 'image/jpeg', data), 'shoe-1.jpg');
    assert.equal(saveFile(dir, 'https://a.b/media/shoe-1.png', 'image/jpeg', data), 'shoe-1-2.jpg');
    assert.equal(saveFile(dir, 'https://a.b/shoe-1', 'image/jpeg', data), 'shoe-1-3.jpg');
    assert.equal(saveFile(dir, 'https://a.b/Trail%20shoe%C3%A9.webp', 'image/webp', data), 'Trail-shoe-.webp');
    assert.equal(saveFile(dir, 'https://a.b/a%2F..%2F..%2Fetc.png', 'image/png', data), 'a-..-..-etc.png');
    assert.equal(saveFile(dir, 'https://a.b/x/..', 'image/png', data), 'image.png');
    assert.equal(saveFile(dir, 'https://a.b/%2E%2E', 'image/svg+xml', data), 'image.svg');
    assert.equal(saveFile(dir, 'https://a.b/', 'image/x-icon', data), 'image.img');
    assert.equal(saveFile(dir, 'https://a.b/bad%E0.gif', 'image/gif', data), 'bad-E0.gif');
    assert.equal(saveFile(dir, `https://a.b/${'n'.repeat(100)}.avif`, 'image/avif', data), `${'n'.repeat(80)}.avif`);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['image.svg', 'Trail-shoe-.webp', 'a-..-..-etc.png', 'bad-E0.gif', 'image.img', 'image.png', `${'n'.repeat(80)}.avif`, 'shoe-1-2.jpg', 'shoe-1-3.jpg', 'shoe-1.jpg'].sort());
  } finally {
    fs.rmSync(dir, { recursive: true });
  }
});

test('hushtab save writes each image, prints a line per URL and exits 1 when one fails', async () => {
  const { execFile } = require('child_process');
  const http = require('http');
  /** @type {any[]} */
  const calls = [];
  const stub = http.createServer((req, res) => {
    let body = '';
    req.on('data', c => body += c).on('end', () => {
      res.writeHead(200, { 'content-type': 'application/json' });
      if (req.url !== '/cmd')
        return res.end('ok');
      const { name, args } = JSON.parse(body);
      calls.push([name, ...args]);
      res.end(JSON.stringify(args[0].endsWith('/missing.jpg') ? { ok: false, error: 'HTTP 404' } : { ok: true, data: Buffer.from('JPEGDATA').toString('base64'), type: 'image/jpeg', width: 330, height: 220, ...args[0].endsWith('a.jpg') ? { date: '2024-06-12' } : {} }));
    });
  });
  await new Promise(resolve => stub.listen(0, '127.0.0.1', () => resolve(undefined)));
  const port = /** @type {import('net').AddressInfo} */ (stub.address()).port;
  const dir = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-save-')), 'new');
  try {
    const urls = ['https://s.example/m/a.jpg', 'https://s.example/m/missing.jpg', 'https://s.example/n/a.png'];
    /** @type {{ code: number, stdout: string }} */
    const out = await new Promise(resolve => execFile(process.execPath, [cli, 'save', ...urls, '--dir', dir, '--max', '330'], { env: { ...process.env, HUSHTAB_URL: `http://127.0.0.1:${port}`, HUSHTAB_TOKEN: 't' } }, (e, stdout) => resolve({ code: /** @type {any} */ (e)?.code ?? 0, stdout })));
    assert.equal(out.stdout, [
      'a.jpg 330x220 date:2024-06-12 src:https://s.example/m/a.jpg',
      'error: HTTP 404 src:https://s.example/m/missing.jpg',
      'a-2.jpg 330x220 src:https://s.example/n/a.png',
      '',
    ].join('\n'));
    assert.equal(out.code, 1);
    assert.deepStrictEqual(calls, urls.map(u => ['save', u, '330']));
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), ['a-2.jpg', 'a.jpg']);
    assert.equal(fs.readFileSync(path.join(dir, 'a.jpg'), 'utf-8'), 'JPEGDATA');
    // Without --max the server gets an empty size.
    calls.length = 0;
    await new Promise(resolve => execFile(process.execPath, [cli, 'save', urls[0], '--dir', dir], { env: { ...process.env, HUSHTAB_URL: `http://127.0.0.1:${port}`, HUSHTAB_TOKEN: 't' } }, resolve));
    assert.deepStrictEqual(calls, [['save', urls[0], '']]);
    assert.ok(fs.existsSync(path.join(dir, 'a-3.jpg')));
  } finally {
    stub.close();
    fs.rmSync(path.dirname(dir), { recursive: true });
  }
});
