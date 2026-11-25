// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const http = require('http');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { createServer } = require('../lib/server');
const { mapFileArgs } = require('../lib/file-args');

const remoteCli = path.join(__dirname, '..', 'bin', 'hushtab-remote-cli.js');

// Stub hushtab-cli: prints its argv and the input files it got, writes `out/<name>` for `write <name>`, hangs on `hang`.
const stub = `
const fs = require('fs');
const args = process.argv.slice(2);
console.log(JSON.stringify(args));
for (const a of args)
  if (a.includes('hushtab-input-')) console.log('content:' + fs.readFileSync(a.replace(/^--\\w+=/, ''), 'utf-8'));
if (args[0] === 'write') { fs.mkdirSync('out', { recursive: true }); fs.writeFileSync('out/' + args[1], 'png'); }
if (args[0] === 'touch') { fs.mkdirSync(require('path').dirname(args[1]), { recursive: true }); fs.writeFileSync(args[1], 'x'); }
if (args[0] === 'hang') setTimeout(() => {}, 60_000);
process.exitCode = args[0] === 'fail' ? 3 : 0;
`;

async function start(t, { timeoutMs = 10_000 } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-server-test-'));
  const cli = path.join(dir, 'stub.js');
  fs.writeFileSync(cli, stub);
  const workspace = path.join(dir, 'workspace');
  const server = createServer({ token: 'secret', workspace, cli, timeoutMs });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => {
    server.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });
  const url = `http://127.0.0.1:${/** @type {import('net').AddressInfo} */ (server.address()).port}`;
  /** @param {any} body @param {string} [token] */
  const post = async (body, token = 'secret') => {
    const res = await fetch(`${url}/run`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: JSON.stringify(body) });
    return { status: res.status, body: res.headers.get('content-type') === 'application/json' ? await res.json() : await res.text() };
  };
  return { url, dir, workspace, post };
}

test('health needs no token, run needs it', async t => {
  const { url, post } = await start(t);
  assert.strictEqual(await (await fetch(`${url}/health`)).text(), 'ok');
  assert.strictEqual((await post({ args: ['open'] }, 'wrong')).status, 401);
  assert.strictEqual((await fetch(`${url}/run`, { method: 'POST', body: '{}' })).status, 401);
});

test('refuses to start without a token', () => {
  assert.throws(() => createServer({ token: '', workspace: os.tmpdir() }), /HUSHTAB_TOKEN/);
});

test('argv is passed without a shell', async t => {
  const { post } = await start(t);
  const args = ['fill', 'e1', '$(touch pwned); `id` | cat > x', '--submit'];
  const { status, body } = await post({ args });
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(JSON.parse(body.stdout.split('\n')[0]), args);
  assert.strictEqual(body.exitCode, 0);
  assert.deepStrictEqual(body.files, {});
  assert.strictEqual((await post({ args: ['fail'] })).body.exitCode, 3);
});

test('uploaded files go to a temp dir and file names are sanitized', async t => {
  const { post } = await start(t);
  const files = { 'a.txt': Buffer.from('hello').toString('base64') };
  const { body } = await post({ args: ['upload', 'a.txt'], files });
  const [file] = JSON.parse(body.stdout.split('\n')[0]).slice(1);
  assert.ok(path.isAbsolute(file) && file.endsWith(`${path.sep}a.txt`));
  assert.match(body.stdout, /content:hello/);
  assert.ok(!fs.existsSync(file), 'input dir removed after the run');

  const dropped = await post({ args: ['drop', 'e1', '--path=a.txt'], files });
  assert.match(dropped.body.stdout, /content:hello/);

  for (const name of ['../a.txt', 'x/a.txt', '..', 'a\\b'])
    assert.strictEqual((await post({ args: ['upload', name], files: { [name]: '' } })).status, 400, name);
  assert.strictEqual((await post({ args: ['upload', 'missing.txt'] })).status, 400);
  assert.strictEqual((await post({ args: [], files: null })).status, 400);
  assert.match((await post({ args: ['upload', 'a..v2.txt'], files: { 'a..v2.txt': '' } })).body.stdout, /a\.\.v2\.txt/);
});

test('files created in the workspace are returned', async t => {
  const { post } = await start(t);
  const { body } = await post({ args: ['write', 'a.png'] });
  assert.deepStrictEqual(Object.keys(body.files), ['out/a.png']);
  assert.strictEqual(Buffer.from(body.files['out/a.png'], 'base64').toString(), 'png');
  // Unchanged files are not sent again.
  assert.deepStrictEqual(Object.keys((await post({ args: ['write', 'b.png'] })).body.files), ['out/b.png']);
});

test('files behind a symlinked folder in the workspace are not returned', async t => {
  const { dir, workspace, post } = await start(t);
  const outside = path.join(dir, 'outside');
  fs.mkdirSync(outside);
  fs.symlinkSync(outside, path.join(workspace, 'linked'));
  const { body } = await post({ args: ['touch', path.join(outside, 'secret.txt')] });
  assert.deepStrictEqual(body.files, {});
});

test('a run over the timeout is killed with exit code 124', async t => {
  const { post } = await start(t, { timeoutMs: 500 });
  const { body } = await post({ args: ['hang'] });
  assert.strictEqual(body.exitCode, 124);
  assert.match(body.stderr, /timed out/);
});

test('remote CLI sends input files and writes returned files', async t => {
  const { url, dir } = await start(t);
  const cwd = fs.mkdtempSync(path.join(dir, 'client-'));
  fs.writeFileSync(path.join(cwd, 'in.txt'), 'local');
  /** @param {string[]} args @param {NodeJS.ProcessEnv} [env] */
  const run = (args, env = { HUSHTAB_URL: url, HUSHTAB_TOKEN: 'secret' }) => new Promise(resolve => {
    execFile(process.execPath, [remoteCli, ...args], { cwd, env: { PATH: process.env.PATH, ...env } }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, stdout, stderr });
    });
  });
  const upload = await run(['upload', path.join(cwd, 'in.txt')]);
  assert.strictEqual(upload.code, 0, upload.stderr);
  assert.match(upload.stdout, /content:local/);
  const write = await run(['write', 'shot.png']);
  assert.strictEqual(fs.readFileSync(path.join(cwd, 'out', 'shot.png'), 'utf-8'), 'png');
  assert.strictEqual(write.code, 0);
  assert.strictEqual((await run(['fail'])).code, 3);
  // Returned files are not written through a symlink that leaves the current directory.
  const outside = fs.mkdtempSync(path.join(dir, 'outside-'));
  fs.rmSync(path.join(cwd, 'out'), { recursive: true });
  fs.symlinkSync(outside, path.join(cwd, 'out'));
  const linked = await run(['write', 'evil.png']);
  assert.strictEqual(linked.code, 1);
  assert.match(linked.stderr, /symlink/);
  assert.deepStrictEqual(fs.readdirSync(outside), []);
  assert.match(linked.stdout, /evil\.png/, 'the command output is still printed');
  // A dangling symlink on the path is refused, not a crash.
  fs.symlinkSync(path.join(dir, 'missing'), path.join(cwd, 'dangling'));
  const dangling = await run(['touch', 'dangling/x.txt']);
  assert.strictEqual(dangling.code, 1);
  assert.match(dangling.stderr, /not writing dangling\/x\.txt/);
  // Names that only start with `..` stay inside.
  assert.strictEqual((await run(['touch', '..cache/x.txt'])).code, 0);
  assert.strictEqual(fs.readFileSync(path.join(cwd, '..cache', 'x.txt'), 'utf-8'), 'x');
  // Redirects are not followed: they would send the token elsewhere.
  const redirector = http.createServer((req, res) => res.writeHead(307, { location: `${url}/run` }).end());
  await new Promise(resolve => redirector.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => redirector.close());
  const redirected = await run(['write', 'r.png'], { HUSHTAB_URL: `http://127.0.0.1:${/** @type {import('net').AddressInfo} */ (redirector.address()).port}`, HUSHTAB_TOKEN: 'secret' });
  assert.strictEqual(redirected.code, 1);
  assert.match(redirected.stderr, /redirect/);
  const missing = await run(['open'], {});
  assert.strictEqual(missing.code, 1);
  assert.match(missing.stderr, /HUSHTAB_URL/);
});

test('mapFileArgs finds input files only', () => {
  const map = (/** @type {string[]} */ argv) => mapFileArgs(argv, f => `<${f}>`);
  assert.deepStrictEqual(map(['-s', 'x', 'upload', 'a', 'b']), { argv: ['-s', 'x', 'upload', '<a>', '<b>'], command: 'upload' });
  assert.deepStrictEqual(map(['state-load', 'a', 'b']).argv, ['state-load', '<a>', 'b']);
  assert.deepStrictEqual(map(['drop', 'e1', '--path', 'a', '--path=b', '--data', 'text/plain=x']).argv,
      ['drop', 'e1', '--path', '<a>', '--path=<b>', '--data', 'text/plain=x']);
  assert.deepStrictEqual(map(['run-code', '--filename', 'a.js']).argv, ['run-code', '--filename', '<a.js>']);
  // eval --filename and screenshot --filename are outputs.
  assert.deepStrictEqual(map(['eval', 'f', '--filename', 'a']).argv, ['eval', 'f', '--filename', 'a']);
  assert.deepStrictEqual(map(['--session=upload', 'click', 'e1']).command, 'click');
  // --full is boolean: it does not take the command as its value.
  assert.deepStrictEqual(map(['--full', 'snapshot', 'e1']), { argv: ['--full', 'snapshot', 'e1'], command: 'snapshot' });
  // search has no input files: its query passes unchanged.
  assert.deepStrictEqual(map(['-s', 'x', 'search', 'upload', 'a.js']), { argv: ['-s', 'x', 'search', 'upload', 'a.js'], command: 'search' });
});
