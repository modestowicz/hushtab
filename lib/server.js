// @ts-check
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');

const bodyLimit = 1024 * 1024;
const commands = new Set(['open', 'click', 'fill', 'select', 'press', 'back', 'snapshot', 'thumbs', 'imageinfo', 'save', 'close']);
const cacheDir = path.join(os.homedir(), '.cache', 'hushtab');
// The local server's `{ port, token, pid }`, read by bin/hushtab.js.
const stateFile = path.join(cacheDir, 'server.json');
const defaultLaunch = () => require('./browser').launch(path.join(cacheDir, 'profile'));

/**
 * HTTP API that runs one browser command per `POST /cmd` with `{ name, args }`.
 * @param {{ token: string, launch?: () => Promise<any>, timeoutMs?: number, onClose?: () => void }} options
 *   `launch` starts the browser (tests pass a stub); `onClose` runs after a `close` reply.
 *   The returned server's `closeBrowser()` closes the browser after the queued commands, for a clean shutdown.
 */
function createServer({ token, launch = defaultLaunch, timeoutMs = 120_000, onClose }) {
  if (!token)
    throw new Error('hushtab serve: HUSHTAB_TOKEN is required');
  const expected = crypto.createHash('sha256').update(`Bearer ${token}`).digest();
  /** @type {Promise<any> | undefined} */
  let browser;
  // One command at a time: they all act on the same tab.
  let queue = Promise.resolve();

  const server = http.createServer(async (req, res) => {
    /** @param {number} status @param {any} body */
    const reply = (status, body) => {
      res.writeHead(status, { 'content-type': typeof body === 'string' ? 'text/plain' : 'application/json' });
      res.end(typeof body === 'string' ? body : JSON.stringify(body));
    };
    if (req.method === 'GET' && req.url === '/health')
      return reply(200, 'ok');
    // Hashing both sides gives equal lengths, which timingSafeEqual needs.
    const auth = crypto.createHash('sha256').update(req.headers.authorization ?? '').digest();
    if (!crypto.timingSafeEqual(auth, expected))
      return reply(401, 'unauthorized');
    if (req.method !== 'POST' || req.url !== '/cmd')
      return reply(404, 'not found');

    let request;
    try {
      request = JSON.parse(await readBody(req));
    } catch (e) {
      return reply(e === bodyLimit ? 413 : 400, e === bodyLimit ? 'body too large' : 'invalid JSON');
    }
    const { name, args = [] } = request ?? {};
    if (!commands.has(name) || !Array.isArray(args) || !args.every(a => typeof a === 'string' || typeof a === 'boolean'))
      return reply(400, `name must be one of ${[...commands].join(', ')} and args an array of strings or booleans`);
    if (name === 'thumbs' && args.length)
      return reply(400, 'thumbs takes no arguments');
    if (name === 'imageinfo' && (!args.length || args.length > 200 || !args.every(a => typeof a === 'string')))
      return reply(400, 'imageinfo takes 1 to 200 refs');
    if (name === 'save' && (args.length !== 2 || !args.every(a => typeof a === 'string')))
      return reply(400, 'save takes a URL and a max size');

    const run = queue.then(() => withTimeout(name, args));
    queue = run.then(() => {}, () => {});
    const result = await run;
    reply(200, result);
    if (name === 'close' && result.ok)
      onClose?.();
  });
  // Chrome left running on a signal can lose recent cookies and leave a profile lock behind.
  return Object.assign(server, { closeBrowser: () => queue.then(() => withTimeout('close', [])) });

  /**
   * A command over the limit gives up on the browser, so the queue moves on: the next command starts a new one.
   * @param {string} name @param {(string | boolean)[]} args
   */
  async function withTimeout(name, args) {
    let timer;
    const timeout = new Promise(resolve => timer = setTimeout(() => {
      const stuck = browser;
      browser = undefined;
      stuck?.then(b => b.close()).catch(() => {});
      resolve({ ok: false, error: `command timed out after ${timeoutMs / 1000} s` });
    }, timeoutMs));
    const result = await Promise.race([runCommand(name, args), timeout]);
    clearTimeout(timer);
    return result;
  }

  /** @param {string} name @param {(string | boolean)[]} args */
  async function runCommand(name, args) {
    const started = Date.now();
    let result;
    try {
      if (name === 'close') {
        const closing = browser;
        browser = undefined;
        if (closing)
          await (await closing).close();
        result = { ok: true, message: 'browser closed' };
      } else {
        // A failed launch is not kept, and a browser the user closed is started again.
        let b = await (browser ??= launch()).catch(() => undefined);
        if (!b || b.closed?.())
          b = await (browser = launch()).catch(e => { browser = undefined; throw e; });
        result = { ok: true, ...await b[name](...args) };
      }
    } catch (e) {
      // Playwright errors carry a call log after the first line.
      result = { ok: false, error: String(e?.message ?? e).split('\n')[0] };
    }
    // Never log args: they can hold secrets typed into forms.
    console.log(`${name} ${result.ok ? 'ok' : 'error'} ${Date.now() - started}ms`);
    return result;
  }
}

/** @param {http.IncomingMessage} req @returns {Promise<string>} */
function readBody(req) {
  return new Promise((resolve, reject) => {
    /** @type {Buffer[]} */
    const chunks = [];
    let size = 0;
    req.on('data', chunk => {
      size += chunk.length;
      // Keep reading (and dropping) the rest, so the 413 reply reaches the client.
      if (size > bodyLimit)
        reject(bodyLimit);
      else
        chunks.push(chunk);
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

/**
 * Local mode for the CLI's auto-start: a random token on 127.0.0.1 and a free port, written to `stateFile`.
 * `close` removes the file and stops the server.
 * @param {{ stateFile?: string, launch?: () => Promise<any> }} [options]
 * @returns {Promise<http.Server>}
 */
function startLocal({ stateFile: file = stateFile, launch } = {}) {
  const token = crypto.randomBytes(32).toString('hex');
  // Only our own file: a second local server may have replaced it.
  const removeState = () => {
    try {
      if (JSON.parse(fs.readFileSync(file, 'utf-8')).token === token)
        fs.rmSync(file);
    } catch {}
  };
  const onSignal = () => {
    removeState();
    server.closeBrowser().finally(() => process.exit(0));
  };
  const server = createServer({
    token, launch, onClose: () => {
      removeState();
      process.off('SIGINT', onSignal).off('SIGTERM', onSignal);
      server.close();
      server.closeAllConnections();
    },
  });
  process.once('SIGINT', onSignal).once('SIGTERM', onSignal);
  return new Promise((resolve, reject) => {
    server.once('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const { port } = /** @type {import('net').AddressInfo} */ (server.address());
      fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
      // Removed first: the mode applies only to a new file.
      fs.rmSync(file, { force: true });
      fs.writeFileSync(file, JSON.stringify({ port, token, pid: process.pid }), { mode: 0o600 });
      resolve(server);
    });
  });
}

module.exports = { createServer, startLocal, stateFile };
