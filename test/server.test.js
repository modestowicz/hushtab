// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { createServer, startLocal } = require('../lib/server');

// Stub browser: records calls, `press hang` never ends, `press fail` throws a multi-line error.
function stubBrowser() {
  const calls = [];
  let launches = 0, closed = 0;
  /** @param {string} name */
  const action = name => async (/** @type {any[]} */ ...args) => {
    calls.push([name, ...args]);
    if (args[0] === 'hang')
      return new Promise(() => {});
    if (args[0] === 'slow')
      await new Promise(resolve => setTimeout(resolve, 200));
    if (args[0] === 'fail')
      throw new Error('ref e5 not found: run snapshot for current refs\nCall log: secret');
    return { url: 'https://example.com/', title: 'Example', tree: [{ role: 'heading', name: name }] };
  };
  const browser = Object.fromEntries(['open', 'click', 'fill', 'select', 'press', 'back', 'snapshot'].map(n => [n, action(n)]));
  browser.thumbs = async () => (calls.push(['thumbs']), { thumbs: { 'https://example.com/a.jpg': 'https://example.com/a-small.jpg' } });
  browser.imageinfo = async (...refs) => (calls.push(['imageinfo', ...refs]), { images: { e1: { url: 'https://example.com/a.jpg', width: 10, height: 5 } } });
  browser.save = async (...args) => (calls.push(['save', ...args]), { data: 'AA==', type: 'image/png', width: 1, height: 1 });
  let dead = false;
  browser.close = async () => { closed++; };
  browser.closed = () => dead;
  browser.die = () => dead = true;
  return { calls, browser, launch: async () => { launches++; dead = false; return browser; }, stats: () => ({ launches, closed }) };
}

/** @param {import('http').Server} server */
function client(server) {
  const url = `http://127.0.0.1:${/** @type {import('net').AddressInfo} */ (server.address()).port}`;
  /** @param {any} body @param {string} [token] */
  const post = async (body, token = 'secret') => {
    const res = await fetch(`${url}/cmd`, { method: 'POST', headers: { authorization: `Bearer ${token}` }, body: typeof body === 'string' ? body : JSON.stringify(body) });
    return { status: res.status, body: res.headers.get('content-type') === 'application/json' ? await res.json() : await res.text() };
  };
  return { url, post };
}

async function start(t, { timeoutMs = 10_000 } = {}) {
  const stub = stubBrowser();
  const server = createServer({ token: 'secret', launch: stub.launch, timeoutMs });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  t.after(() => server.close());
  return { ...stub, ...client(server), server };
}

test('health needs no token, commands need it', async t => {
  const { url, post } = await start(t);
  assert.strictEqual(await (await fetch(`${url}/health`)).text(), 'ok');
  assert.strictEqual((await post({ name: 'snapshot' }, 'wrong')).status, 401);
  assert.strictEqual((await fetch(`${url}/cmd`, { method: 'POST', body: '{}' })).status, 401);
  assert.strictEqual((await fetch(`${url}/run`, { method: 'POST', headers: { authorization: 'Bearer secret' } })).status, 404);
});

test('refuses to start without a token', () => {
  assert.throws(() => createServer({ token: '' }), /HUSHTAB_TOKEN/);
});

test('runs a command and returns the page', async t => {
  const { post, calls, stats } = await start(t);
  const { status, body } = await post({ name: 'fill', args: ['e1', '$(id)', true] });
  assert.strictEqual(status, 200);
  assert.deepStrictEqual(body, { ok: true, url: 'https://example.com/', title: 'Example', tree: [{ role: 'heading', name: 'fill' }] });
  assert.deepStrictEqual(calls, [['fill', 'e1', '$(id)', true]]);
  await post({ name: 'snapshot' });
  assert.deepStrictEqual(stats(), { launches: 1, closed: 0 }, 'the browser starts once');
});

test('errors are one line', async t => {
  const { post } = await start(t);
  assert.deepStrictEqual((await post({ name: 'click', args: ['fail'] })).body, { ok: false, error: 'ref e5 not found: run snapshot for current refs' });
});

test('bad bodies are refused', async t => {
  const { post, calls } = await start(t);
  for (const body of ['not json', 'null', { name: 'eval', args: [] }, { name: 'constructor' }, { name: 'open', args: 'x' }, { name: 'open', args: [{}] }])
    assert.strictEqual((await post(body)).status, 400, JSON.stringify(body));
  assert.strictEqual((await post({ name: 'open', args: ['x'.repeat(1024 * 1024)] })).status, 413);
  assert.deepStrictEqual(calls, []);
});

test('thumbs returns the image map and takes no arguments', async t => {
  const { post, calls } = await start(t);
  assert.strictEqual((await post({ name: 'thumbs', args: ['x'] })).status, 400);
  assert.deepStrictEqual(calls, [], 'a refused request never reaches the browser');
  assert.deepStrictEqual((await post({ name: 'thumbs' })).body, { ok: true, thumbs: { 'https://example.com/a.jpg': 'https://example.com/a-small.jpg' } });
  assert.deepStrictEqual(calls, [['thumbs']]);
});

test('imageinfo returns the image map and takes 1 to 200 refs', async t => {
  const { post, calls } = await start(t);
  for (const args of [[], Array(201).fill('e1'), ['e1', true]])
    assert.strictEqual((await post({ name: 'imageinfo', args })).status, 400, `${args.length} args`);
  assert.deepStrictEqual(calls, [], 'a refused request never reaches the browser');
  assert.deepStrictEqual((await post({ name: 'imageinfo', args: ['e1', 'e2'] })).body, { ok: true, images: { e1: { url: 'https://example.com/a.jpg', width: 10, height: 5 } } });
  assert.deepStrictEqual(calls, [['imageinfo', 'e1', 'e2']]);
});

test('save takes a URL and a max size, as strings', async t => {
  const { post, calls } = await start(t);
  for (const args of [[], ['https://example.com/a.png'], ['https://example.com/a.png', '', ''], ['https://example.com/a.png', true]])
    assert.strictEqual((await post({ name: 'save', args })).status, 400, JSON.stringify(args));
  assert.deepStrictEqual(calls, [], 'a refused request never reaches the browser');
  assert.deepStrictEqual((await post({ name: 'save', args: ['https://example.com/a.png', '50'] })).body, { ok: true, data: 'AA==', type: 'image/png', width: 1, height: 1 });
  assert.deepStrictEqual(calls, [['save', 'https://example.com/a.png', '50']]);
});

test('commands run one at a time', async t => {
  const { post, calls } = await start(t);
  const order = [];
  await Promise.all([
    post({ name: 'press', args: ['slow'] }).then(() => order.push('slow')),
    post({ name: 'press', args: ['quick'] }).then(() => order.push('quick')),
  ]);
  assert.deepStrictEqual(order, ['slow', 'quick']);
  assert.strictEqual(calls.length, 2);
});

test('a command over the time limit returns an error and drops the browser', async t => {
  const { post, stats } = await start(t, { timeoutMs: 300 });
  assert.deepStrictEqual((await post({ name: 'press', args: ['hang'] })).body, { ok: false, error: 'command timed out after 0.3 s' });
  assert.strictEqual((await post({ name: 'snapshot' })).body.ok, true, 'the next command still runs');
  assert.deepStrictEqual(stats(), { launches: 2, closed: 1 });
});

test('a browser closed outside hushtab is started again', async t => {
  const { post, browser, stats } = await start(t);
  await post({ name: 'snapshot' });
  browser.die();
  assert.strictEqual((await post({ name: 'snapshot' })).body.ok, true);
  assert.deepStrictEqual(stats(), { launches: 2, closed: 0 });
});

test('close closes the browser, and the next command starts it again', async t => {
  const { post, stats } = await start(t);
  assert.strictEqual((await post({ name: 'close' })).body.ok, true, 'close without a browser');
  assert.deepStrictEqual(stats(), { launches: 0, closed: 0 });
  await post({ name: 'open', args: ['https://example.com/'] });
  await post({ name: 'close' });
  await post({ name: 'snapshot' });
  assert.deepStrictEqual(stats(), { launches: 2, closed: 1 });
});

test('closeBrowser closes the browser after the queued commands', async t => {
  const { post, stats, server } = await start(t);
  await post({ name: 'open', args: ['https://example.com/'] });
  assert.strictEqual((await server.closeBrowser()).ok, true);
  assert.deepStrictEqual(stats(), { launches: 1, closed: 1 });
});

test('local mode writes its state file and removes it on close', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-server-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stateFile = path.join(dir, 'cache', 'server.json');
  const server = await startLocal({ stateFile, launch: stubBrowser().launch });
  const state = JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
  assert.strictEqual(fs.statSync(stateFile).mode & 0o777, 0o600);
  assert.strictEqual(state.pid, process.pid);
  assert.match(state.token, /^[0-9a-f]{64}$/);
  assert.strictEqual(/** @type {import('net').AddressInfo} */ (server.address()).address, '127.0.0.1');
  assert.strictEqual(/** @type {import('net').AddressInfo} */ (server.address()).port, state.port);
  const { post } = client(server);
  assert.strictEqual((await post({ name: 'snapshot' }, state.token)).body.ok, true);
  const closed = new Promise(resolve => server.on('close', resolve));
  assert.strictEqual((await post({ name: 'close' }, state.token)).body.ok, true);
  await closed;
  assert.ok(!fs.existsSync(stateFile));
});

test('local mode leaves a state file that another server wrote', async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-server-test-'));
  t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const stateFile = path.join(dir, 'server.json');
  const first = await startLocal({ stateFile, launch: stubBrowser().launch });
  const token = JSON.parse(fs.readFileSync(stateFile, 'utf-8')).token;
  const second = await startLocal({ stateFile, launch: stubBrowser().launch });
  t.after(() => second.close());
  const kept = fs.readFileSync(stateFile, 'utf-8');
  const closed = new Promise(resolve => first.on('close', resolve));
  await client(first).post({ name: 'close' }, token);
  await closed;
  assert.strictEqual(fs.readFileSync(stateFile, 'utf-8'), kept);
});
