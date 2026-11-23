// @ts-check
'use strict';

// Server plus real hushtab-cli: hushtab-remote-cli opens a page and takes a screenshot.
// Run: HUSHTAB_E2E=1 node --test test/e2e/remote.test.js (same needs as commands.test.js).
// Against a running server, such as the Docker image: also set HUSHTAB_E2E_URL and HUSHTAB_TOKEN.

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { createServer } = require('../../lib/server');

const remoteCli = path.join(__dirname, '..', '..', 'bin', 'hushtab-remote-cli.js');

test('remote CLI drives Chrome through the server', { skip: !process.env.HUSHTAB_E2E, timeout: 120_000 }, async t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-remote-e2e-'));
  const cwd = path.join(dir, 'client');
  fs.mkdirSync(cwd);
  const external = process.env.HUSHTAB_E2E_URL;
  if (external && !process.env.HUSHTAB_TOKEN)
    throw new Error('HUSHTAB_E2E_URL needs HUSHTAB_TOKEN');
  const token = external ? String(process.env.HUSHTAB_TOKEN) : 'secret';
  const server = external ? undefined : createServer({ token, workspace: path.join(dir, 'workspace') });
  if (server)
    await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const url = external ?? `http://127.0.0.1:${/** @type {import('net').AddressInfo} */ (server?.address()).port}`;
  /** @param {string[]} args @returns {Promise<{ code: any, out: string }>} */
  const run = (...args) => new Promise(resolve => {
    execFile(process.execPath, [remoteCli, '-s=remote-e2e', ...args], { cwd, env: { ...process.env, HUSHTAB_URL: url, HUSHTAB_TOKEN: token } }, (error, stdout, stderr) => {
      resolve({ code: error ? error.code : 0, out: stdout + stderr });
    });
  });
  const headless = process.env.HUSHTAB_E2E_HEADLESS ? ['--headless'] : [];
  try {
    const open = await run('open', ...headless, 'data:text/html,<title>Remote</title><h1>Remote fixture</h1>');
    assert.strictEqual(open.code, 0, open.out);
    assert.match(open.out, /### Page content\n# Remote fixture e\d+/);
    const shot = await run('screenshot', '--filename', 'shots/remote.png');
    assert.strictEqual(shot.code, 0, shot.out);
    const png = fs.readFileSync(path.join(cwd, 'shots', 'remote.png'));
    assert.strictEqual(png.subarray(1, 4).toString(), 'PNG');
  } finally {
    await run('close');
    server?.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
