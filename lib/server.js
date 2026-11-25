// @ts-check
'use strict';

const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { mapFileArgs } = require('./file-args');

const bodyLimit = 50 * 1024 * 1024;

/**
 * HTTP API that runs hushtab-cli in `workspace` for each `POST /run`.
 * @param {{ token: string, workspace: string, cli?: string, timeoutMs?: number }} options
 *   `cli` is the script run with node; tests replace it with a stub.
 */
function createServer({ token, workspace, cli = path.join(__dirname, '..', 'bin', 'hushtab-cli.js'), timeoutMs = 120_000 }) {
  if (!token)
    throw new Error('hushtab-server: HUSHTAB_TOKEN is required');
  const expected = crypto.createHash('sha256').update(`Bearer ${token}`).digest();
  fs.mkdirSync(workspace, { recursive: true });
  // One run at a time: returned files are found by comparing the workspace before and after a run.
  let queue = Promise.resolve();

  return http.createServer(async (req, res) => {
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
    if (req.method !== 'POST' || req.url !== '/run')
      return reply(404, 'not found');

    let request;
    try {
      request = JSON.parse(await readBody(req));
    } catch (e) {
      return reply(e === bodyLimit ? 413 : 400, e === bodyLimit ? 'body too large' : 'invalid JSON');
    }
    const { args, files = {} } = request ?? {};
    if (!Array.isArray(args) || !args.every(a => typeof a === 'string') || typeof files !== 'object' || files === null || Array.isArray(files))
      return reply(400, 'args must be an array of strings and files an object');
    for (const [name, data] of Object.entries(files)) {
      if (!name || name === '.' || name === '..' || name.includes('/') || name.includes('\\') || typeof data !== 'string')
        return reply(400, `invalid file name: ${name}`);
    }

    const run = queue.then(() => runCli(args, files));
    queue = run.then(() => {}, () => {});
    try {
      reply(200, await run);
    } catch (e) {
      reply(400, String(e.message));
    }
  });

  /**
   * @param {string[]} args
   * @param {Record<string, string>} files
   */
  async function runCli(args, files) {
    const inputDir = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-input-'));
    const started = Date.now();
    try {
      for (const [name, data] of Object.entries(files))
        fs.writeFileSync(path.join(inputDir, name), Buffer.from(data, 'base64'));
      const { argv, command } = mapFileArgs(args, name => {
        if (!Object.hasOwn(files, name))
          throw new Error(`input file not sent: ${name}`);
        return path.join(inputDir, name);
      });
      const before = listFiles(workspace);
      const result = await spawnCli(argv);
      /** @type {Record<string, string>} */
      const out = {};
      for (const [file, mtime] of listFiles(workspace)) {
        if (before.get(file) === mtime)
          continue;
        try {
          out[file] = fs.readFileSync(path.join(workspace, file)).toString('base64');
        } catch {} // removed after the listing, e.g. a temp file
      }
      // Never log args: they can hold secrets typed into forms.
      console.log(`${command ?? '-'} ${result.exitCode} ${Date.now() - started}ms`);
      return { ...result, files: out };
    } finally {
      fs.rmSync(inputDir, { recursive: true, force: true });
    }
  }

  /** @param {string[]} argv */
  function spawnCli(argv) {
    return new Promise(resolve => {
      const child = spawn(process.execPath, [cli, ...argv], { cwd: workspace, stdio: ['ignore', 'pipe', 'pipe'] });
      child.stdout.setEncoding('utf-8');
      child.stderr.setEncoding('utf-8');
      let stdout = '', stderr = '';
      child.stdout.on('data', d => stdout += d);
      child.stderr.on('data', d => stderr += d);
      // Reply without waiting for close: a grandchild holding the pipes would keep them open.
      const timer = setTimeout(() => {
        child.kill('SIGKILL');
        resolve({ exitCode: 124, stdout, stderr: stderr + `hushtab-server: command timed out after ${timeoutMs / 1000} s\n` });
      }, timeoutMs);
      child.on('close', code => {
        clearTimeout(timer);
        resolve({ exitCode: code ?? 1, stdout, stderr });
      });
    });
  }
}

/** @param {http.IncomingMessage} req */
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
      else {
        chunks.push(chunk);
      }
    });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf-8')));
    req.on('error', reject);
  });
}

/**
 * Regular files under `dir`, as relative `/`-separated path -> mtime.
 * Symlinks are skipped, also to directories: `readdirSync({ recursive })` follows those, so it is not used.
 * @param {string} dir
 * @param {string} [prefix]
 * @param {Map<string, number>} [files]
 */
function listFiles(dir, prefix = '', files = new Map()) {
  let entries;
  try {
    entries = fs.readdirSync(path.join(dir, prefix), { withFileTypes: true });
  } catch {
    return files;
  }
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory())
      listFiles(dir, relative, files);
    else if (entry.isFile()) {
      try {
        files.set(relative, fs.statSync(path.join(dir, relative)).mtimeMs);
      } catch {} // removed while listing
    }
  }
  return files;
}

module.exports = { createServer };
