#!/usr/bin/env node
// @ts-check
'use strict';

// hushtab-cli over the API of a Hushtab server (hushtab-server, the Docker image).
const fs = require('fs');
const path = require('path');
const { mapFileArgs } = require('../lib/file-args');

/** @param {string} message */
function fail(message) {
  console.error(`hushtab-remote-cli: ${message}`);
  process.exit(1);
}

(async () => {
  const { HUSHTAB_URL, HUSHTAB_TOKEN } = process.env;
  if (!HUSHTAB_URL || !HUSHTAB_TOKEN)
    fail('set HUSHTAB_URL (e.g. http://hushtab:8931) and HUSHTAB_TOKEN');

  /** @type {Record<string, string>} */
  const files = {};
  /** @type {Record<string, string>} */
  const sources = {};
  const { argv: args } = mapFileArgs(process.argv.slice(2), file => {
    const name = path.basename(file);
    if (sources[name] !== undefined && sources[name] !== path.resolve(file))
      fail(`two input files are named ${name}: rename one`);
    try {
      files[name] = fs.readFileSync(file).toString('base64');
    } catch (e) {
      fail(`cannot read ${file}: ${e.message}`);
    }
    sources[name] = path.resolve(file);
    return name;
  });

  let response;
  try {
    response = await fetch(new URL('/run', HUSHTAB_URL), {
      method: 'POST',
      headers: { 'authorization': `Bearer ${HUSHTAB_TOKEN}`, 'content-type': 'application/json' },
      body: JSON.stringify({ args, files }),
      // The server never redirects; following one would send the token and files elsewhere.
      redirect: 'error',
    });
  } catch (e) {
    const reason = e.cause?.message ?? e.message;
    if (/redirect/.test(reason))
      fail(`${HUSHTAB_URL} replied with a redirect: not following it, it would resend the token`);
    fail(`cannot reach ${HUSHTAB_URL}: ${reason}`);
  }
  if (!response.ok)
    fail(`server replied ${response.status}: ${await response.text()}`);
  let result;
  try {
    result = await response.json();
  } catch {
    fail(`server reply is not JSON: is ${HUSHTAB_URL} a Hushtab server?`);
  }

  // The server's paths are relative to its workspace; the files land at the same paths here.
  const cwd = fs.realpathSync(process.cwd());
  /** @param {string} p @param {boolean} [orCwd] */
  const inside = (p, orCwd = false) => {
    const relative = path.relative(cwd, p);
    return (orCwd || relative !== '') && relative !== '..' && !relative.startsWith(`..${path.sep}`) && !path.isAbsolute(relative);
  };
  let skipped = false;
  for (const [file, data] of Object.entries(result.files ?? {})) {
    const target = path.resolve(cwd, file);
    try {
      if (!inside(target))
        throw new Error('it is outside the current directory');
      // A symlink in the current directory would redirect the write outside it: check the deepest existing folder.
      let existing = path.dirname(target);
      while (!fs.lstatSync(existing, { throwIfNoEntry: false }))
        existing = path.dirname(existing);
      if (!inside(fs.realpathSync(existing), true) || fs.lstatSync(target, { throwIfNoEntry: false })?.isSymbolicLink())
        throw new Error('it is a symlink, or a symlink on its path leaves the current directory');
      fs.mkdirSync(path.dirname(target), { recursive: true });
      fs.writeFileSync(target, Buffer.from(data, 'base64'));
    } catch (e) {
      console.error(`hushtab-remote-cli: not writing ${file}: ${e.message}`);
      skipped = true;
    }
  }
  process.stdout.write(result.stdout ?? '');
  process.stderr.write(result.stderr ?? '');
  process.exitCode = skipped ? 1 : result.exitCode ?? 1;
})();
