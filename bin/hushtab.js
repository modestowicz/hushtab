#!/usr/bin/env node
// @ts-check
'use strict';

// The one Hushtab command. Browser actions go to a Hushtab server: HUSHTAB_URL (remote), or a local one started on demand.
// The server returns the page tree; rendering, site views and waiting happen here.

const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { snapshotToMarkdown, keepView, findElements, toNodes } = require('../lib/snapshot-md');
const { waitForParser, TIMEOUT_MS } = require('../lib/settle');
const { loadSites, siteFor, isElement, matchUrl } = require('../lib/sites');
const { findReject } = require('../lib/consent');
const { imageResults } = require('../lib/images');

const { stateFile } = require('../lib/server');

/**
 * The browser driver is an optional peer dependency: client-only installs leave it out, and a global
 * hushtab upgrade keeps the old one. Checked before a browser is needed, so no server starts without it.
 */
function checkDriver() {
  const pin = require('../package.json').peerDependencies['patchright-core'];
  let version;
  try {
    version = require('patchright-core/package.json').version;
  } catch {}
  if (version !== pin)
    throw new CliError(`${version ? `patchright-core ${version} is installed, but hushtab needs ${pin}` : 'patchright-core (the browser driver) is not installed'}. Install patchright-core@${pin} next to hushtab (\`npm i -g patchright-core@${pin}\` for a global install) to run the browser here, or set HUSHTAB_URL to use a Hushtab server.`);
}

const usage = `Usage: hushtab <command> [args]

  search <query>             search the web and print the results
  images <query>             search for images and print the first 10
  open <url>                 open a page (starts the browser if needed)
  snapshot [ref] [--full]    print the page, or the part at ref; --full prints the whole page, without site views
  find <text>                print only the page lines that contain the text
  click <ref>                click an element
  fill <ref> <text> [--submit]  type into a field; --submit presses Enter
  select <ref> <value>       pick an option
  press <key>                press a key, e.g. Enter, Escape, ArrowDown
  back                       go back; on a new tab without history, close it
  run <site> [input]         run a site file's steps, e.g. a search form, and print its view
  sites                      list the site files
  skill                      print the agent skill (SKILL.md)
  close                      close the browser
  serve                      run a Hushtab server (HUSHTAB_TOKEN, HUSHTAB_HOST, HUSHTAB_PORT)

Remote: set HUSHTAB_URL and HUSHTAB_TOKEN to use a Hushtab server instead of a local browser.`;

/** Positional arity [min, max] and allowed flags. `rest`: the index of the text argument that takes the rest of the line. */
const spec = /** @type {Record<string, { args: [number, number], flags?: string[], rest?: number }>} */ ({
  search: { args: [1, Infinity], rest: 0 },
  images: { args: [1, Infinity], rest: 0 },
  open: { args: [1, 1] },
  snapshot: { args: [0, 1], flags: ['--full'] },
  find: { args: [1, Infinity], rest: 0 },
  click: { args: [1, 1] },
  fill: { args: [2, Infinity], flags: ['--submit'], rest: 1 },
  select: { args: [2, 2] },
  press: { args: [1, 1] },
  back: { args: [0, 0] },
  run: { args: [1, Infinity], rest: 1 },
  sites: { args: [0, 0] },
  skill: { args: [0, 0] },
  close: { args: [0, 0] },
  serve: { args: [0, 0], flags: ['--local'] },
});

/**
 * @param {string[]} argv arguments after the script name
 * @returns {{ help: true } | { error: string } | { command: string, args: string[], flags: Set<string> }}
 */
function parseArgs(argv) {
  // Help only as the first word or as the command's only argument: `search what does git -h do` is a query.
  const isHelp = (/** @type {string | undefined} */ a) => a === '--help' || a === '-h';
  if (!argv.length || isHelp(argv[0]) || (argv.length === 2 && isHelp(argv[1])))
    return { help: true };
  const [command, ...rest] = argv;
  const s = Object.hasOwn(spec, command) ? spec[command] : undefined;
  if (!s)
    return { error: `unknown command ${command}` };
  /** @type {Set<string>} */
  const flags = new Set();
  /** @type {string[]} */
  const args = [];
  for (const a of rest) {
    // Free text keeps its words as typed (`python -django`, a password `-Secret1`): only the command's own flags are flags.
    if (s.rest !== undefined ? s.flags?.includes(a) : /^--?[a-z]/i.test(a)) {
      if (!s.flags?.includes(a))
        return { error: `${command} takes no ${a} option` };
      flags.add(a);
    } else {
      args.push(a);
    }
  }
  if (args.length < s.args[0] || args.length > s.args[1])
    return { error: `wrong number of arguments for ${command}` };
  // The text argument takes every remaining word, so it needs no quotes.
  if (s.rest !== undefined && args.length > s.rest)
    args.splice(s.rest, Infinity, args.slice(s.rest).join(' '));
  return { command, args, flags };
}

/** An expected failure: printed as one line, without a stack. */
class CliError extends Error {}

/** @param {number} ms */
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

/** @param {string} base */
const healthy = base => fetch(new URL('/health', base), { redirect: 'error', signal: AbortSignal.timeout(2000) }).then(r => r.ok, () => false);

/**
 * The local server from its state file, only while its process lives: a stale file's port may now belong to
 * another service, which must not get the token or typed text.
 * @returns {{ base: string, token: string } | undefined}
 */
function readState() {
  try {
    const { port, token, pid } = JSON.parse(fs.readFileSync(stateFile, 'utf-8'));
    process.kill(pid, 0);
    return { base: `http://127.0.0.1:${port}`, token };
  } catch {}
}

/** Only one CLI starts the local server; the others wait for it. A lock older than the start timeout is stale. */
function takeStartLock() {
  const lock = stateFile + '.lock';
  fs.mkdirSync(path.dirname(lock), { recursive: true, mode: 0o700 });
  try {
    if (Date.now() - fs.statSync(lock).mtimeMs > 15_000)
      fs.rmSync(lock, { force: true });
  } catch {}
  try {
    fs.closeSync(fs.openSync(lock, 'wx'));
    return () => fs.rmSync(lock, { force: true });
  } catch {}
}

/**
 * The server to talk to: remote from the env, or the local one, started when `start` and it is not running.
 * @param {boolean} start
 * @returns {Promise<{ base: string, token: string, remote: boolean } | undefined>}
 */
async function connect(start) {
  const { HUSHTAB_URL, HUSHTAB_TOKEN } = process.env;
  if (HUSHTAB_URL) {
    if (!HUSHTAB_TOKEN)
      throw new CliError('HUSHTAB_URL is set, so HUSHTAB_TOKEN is needed too');
    return { base: HUSHTAB_URL, token: HUSHTAB_TOKEN, remote: true };
  }
  let state = readState();
  if (state && await healthy(state.base))
    return { ...state, remote: false };
  if (!start)
    return;
  checkDriver();
  const unlock = takeStartLock();
  try {
    if (unlock)
      spawn(process.execPath, [__filename, 'serve', '--local'], { detached: true, stdio: 'ignore' }).unref();
    const end = Date.now() + 10_000;
    while (Date.now() < end) {
      await sleep(200);
      state = readState();
      if (state && await healthy(state.base))
        return { ...state, remote: false };
    }
  } finally {
    unlock?.();
  }
  throw new CliError(`the local Hushtab server did not start in 10 s (state file ${stateFile})`);
}

/**
 * @param {{ base: string, token: string, remote: boolean }} server
 * @param {string} name @param {(string | boolean)[]} args
 * @returns {Promise<{ message?: string, url?: string, title?: string, tree?: any[] }>}
 */
async function call(server, name, args) {
  let response;
  try {
    response = await fetch(new URL('/cmd', server.base), {
      method: 'POST',
      headers: { 'authorization': `Bearer ${server.token}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name, args }),
      // The server never redirects; following one would send the token elsewhere.
      redirect: 'error',
    });
  } catch (e) {
    const reason = e.cause?.message ?? e.message;
    if (/redirect/.test(reason))
      throw new CliError(`${server.base} replied with a redirect: not following it, it would resend the token`);
    throw new CliError(`cannot reach ${server.base}: ${reason}`);
  }
  if (!response.ok)
    throw new CliError(`server replied ${response.status}: ${(await response.text()).split('\n')[0]}`);
  let result;
  try {
    result = await response.json();
  } catch {
    throw new CliError(`server reply is not JSON: is ${server.base} a Hushtab server?`);
  }
  if (!result.ok) {
    if (!server.remote && /Chromium distribution 'chrome' is not found/.test(result.error ?? ''))
      throw new CliError('Google Chrome is not installed here. Install it from https://www.google.com/chrome/ (on Linux, Google\'s .deb or .rpm), or set HUSHTAB_URL to use a Hushtab server.');
    throw new CliError(result.error ?? 'unknown server error');
  }
  return result;
}

/** @param {any[]} nodes @param {string} ref @returns {any} */
function findRef(nodes, ref) {
  for (const n of nodes ?? []) {
    if (typeof n !== 'object')
      continue;
    if (n.ref === ref)
      return n;
    const inner = findRef(n.children, ref);
    if (inner)
      return inner;
  }
}

/** The ref of the first element in page order that matches. @param {any[] | undefined} tree @param {import('../lib/sites').Element} element */
const findElement = (tree, element) => findElements(toNodes(tree ?? []), n => !!n.ref && isElement(element, n))[0]?.ref;

/**
 * Clicks the cookie banner's reject button. One click at most, so a misdetected banner cannot loop;
 * a failed click keeps the page as it was, since the action itself already ran.
 * @param {{ base: string, token: string, remote: boolean }} server
 * @param {{ message?: string, url?: string, title?: string, tree?: any[] }} result
 * @param {string} [clicked] the ref just clicked: a banner holding it is left alone
 */
async function rejectCookies(server, result, clicked) {
  const reject = findReject(result.tree ?? [], clicked);
  const rejected = reject && await call(server, 'click', [reject.ref]).catch(() => undefined);
  return reject && rejected ? { ...rejected, message: [result.message, `(cookie banner rejected: ${JSON.stringify(reject.name)})`, rejected.message].filter(Boolean).join('\n') } : result;
}

/**
 * Runs a site file's steps. Elements resolve to refs in the latest tree, so only ref commands reach the server.
 * @param {{ base: string, token: string, remote: boolean }} server
 * @param {import('../lib/sites').Site} site @param {string} input
 * @returns {Promise<{ message?: string, url?: string, title?: string, tree?: any[], failed?: boolean }>} the last page; `failed` when an element was missing
 */
async function runSite(server, site, input) {
  if (!site.steps.length)
    throw new CliError(`${site.name} has no ## Steps: open a page it matches instead`);
  if (!input.trim() && site.steps.some(s => s.arg?.includes('{input}')))
    throw new CliError(`${site.name} needs an input: hushtab run ${site.name} <input>`);
  /** @type {{ message?: string, url?: string, title?: string, tree?: any[] } | undefined} */
  let result;
  /** @type {string[]} */
  const messages = [];
  for (const [i, step] of site.steps.entries()) {
    // A function, so `$&` and `$$` in the input stay as typed.
    const arg = step.arg?.replaceAll('{input}', () => step.op === 'open' ? encodeURIComponent(input) : input) ?? '';
    let ref;
    if (step.element) {
      const element = step.element;
      result ??= await call(server, 'snapshot', []);
      ref = findElement(result.tree, element);
      if (!ref && step.op === 'wait') {
        result = await waitForParser({ run: async () => { const r = await call(server, 'snapshot', []); return { ...r, pending: !findElement(r.tree, element) }; } });
        ref = findElement(result.tree, element);
      }
      if (!ref)
        return { ...result, message: [...messages, `step ${i + 1}: ${element.text} not found`].join('\n'), failed: true };
    }
    if (step.op !== 'wait')
      result = await call(server, step.op, step.op === 'open' || step.op === 'press' ? [arg] : step.op === 'click' ? [/** @type {string} */ (ref)] : step.op === 'fill' ? [/** @type {string} */ (ref), arg, false] : [/** @type {string} */ (ref), arg]);
    if (step.op === 'open' || step.op === 'click')
      result = await rejectCookies(server, /** @type {NonNullable<typeof result>} */ (result), ref);
    if (result?.message) {
      messages.push(result.message);
      result = { ...result, message: undefined };
    }
  }
  return { ...result, message: messages.join('\n') || undefined };
}

/**
 * Renders a page result. A site view that matched but found none of its Keep elements yet is polled until it does.
 * @param {{ base: string, token: string, remote: boolean }} server
 * @param {{ message?: string, url?: string, title?: string, tree?: any[] }} result
 * @param {{ full?: boolean, ref?: string, sites?: import('../lib/sites').Site[], site?: import('../lib/sites').Site }} options
 * `site` is the view after `run`; otherwise the first of `sites` that matches the URL
 */
async function render(server, result, { full = false, ref, sites = [], site } = {}) {
  /** @param {typeof result} r */
  const view = r => {
    if (ref) {
      const node = findRef(r.tree ?? [], ref);
      if (!node)
        throw new CliError(`ref ${ref} not found: run snapshot for current refs`);
      return { page: snapshotToMarkdown([node]) || `(ref ${ref} has no visible content)`, pending: false };
    }
    // The run's view, unless the steps ended on a page its match does not cover (a login or error page).
    const s = full ? undefined : site && (!site.match || (r.url && matchUrl(site.match, r.url))) ? site : siteFor(sites, r.url);
    const kept = s && keepView(r.tree ?? [], s);
    return { page: kept ?? snapshotToMarkdown(r.tree ?? [], { main: !full }), pending: !!s && !kept };
  };
  let last = { ...result, ...view(result) };
  // The action already ran: a failed poll keeps the last good page, marked as not finished, so the agent does not repeat it.
  if (last.pending)
    last = await waitForParser({ run: async () => { const r = await call(server, 'snapshot', []); return { ...r, ...view(r) }; } }).catch(() => last);
  const note = last.pending ? `\n(page did not finish loading in ${TIMEOUT_MS / 1000} s)` : '';
  return { header: `${result.message ? result.message + '\n' : ''}### Page\n- URL: ${last.url}\n- Title: ${last.title}\n`, page: last.page + note };
}

/** @param {ReturnType<typeof parseArgs>} parsed */
async function main(parsed) {
  if ('help' in parsed)
    return console.log(usage);
  if ('error' in parsed)
    throw new CliError(`${parsed.error}\n\n${usage}`);
  const { command, args, flags } = parsed;

  if (command === 'serve')
    return serve(flags.has('--local'));
  if (command === 'skill')
    return console.log(fs.readFileSync(path.join(__dirname, '../skills/hushtab/SKILL.md'), 'utf-8').trimEnd());

  const { sites, errors } = loadSites();
  for (const e of errors)
    console.error(`hushtab: ${e} (file skipped)`);
  if (command === 'sites')
    return console.log(sites.map(s => `${s.name}  ${s.match ?? '(no match)'}  ${s.steps.length ? 'steps' : 'no steps'}  ${s.file}`).join('\n'));
  if ((command === 'search' || command === 'images') && !args[0].trim())
    throw new CliError(`${command} needs a query`);
  // `search` and `images` are the built-in Ecosia recipes, or user files that override them.
  const siteName = command === 'search' ? 'ecosia' : command === 'images' ? 'ecosia-images' : command === 'run' ? args[0] : undefined;
  const site = siteName ? sites.find(s => s.name === siteName) : undefined;
  if (siteName && !site)
    throw new CliError(`no site file ${siteName}: \`hushtab sites\` lists them`);

  // `close` does not start a local server only to close it.
  const server = await connect(command !== 'close');
  if (!server)
    return console.log('browser closed');
  if (command === 'close')
    return console.log((await call(server, 'close', [])).message);

  let result;
  if (site) {
    result = await runSite(server, site, command === 'run' ? args[1] ?? '' : args[0]);
  } else {
    /** @type {[string, (string | boolean)[]]} */
    const [name, callArgs] =
      command === 'find' || command === 'snapshot' ? ['snapshot', []] :
      command === 'fill' ? ['fill', [args[0], args[1], flags.has('--submit')]] :
      [command, args];
    result = await call(server, name, callArgs);
    if (command === 'open' || command === 'click')
      result = await rejectCookies(server, result, command === 'click' ? args[0] : undefined);
  }
  // After a failed step, the page is printed as it is, without the site's view.
  const failed = 'failed' in result && result.failed;
  const { header, page } = await render(server, result, {
    full: flags.has('--full') || command === 'find', ref: command === 'snapshot' ? args[0] : undefined, sites: failed ? [] : sites, site: failed ? undefined : site,
  });
  if (failed)
    process.exitCode = 1;
  if (command === 'images' && !failed) {
    // An older server has no `thumbs` (400): the results print without thumbnails. Other failures say so on stderr.
    const { thumbs } = /** @type {{ thumbs?: Record<string, string> }} */ (await call(server, 'thumbs', []).catch(e => {
      if (!/^server replied 400:/.test(e.message))
        console.error(`hushtab: thumbnails left out: ${e.message}`);
      return {};
    }));
    const results = imageResults(result.tree, thumbs);
    // No results (changed markup, a user file for another site): the page as it is, so the agent can go on.
    if (results)
      return console.log(header + '### Page content\n' + results);
  }
  if (command === 'find') {
    const text = args[0].toLowerCase();
    const lines = page.split('\n').filter(l => l.toLowerCase().includes(text));
    return console.log(header + '### Page content\n' + (lines.length ? lines.join('\n') : `(no line contains "${args[0]}")`));
  }
  console.log(header + '### Page content\n' + page);
}

/** @param {boolean} local */
function serve(local) {
  const { createServer, startLocal } = require('../lib/server');
  if (local) {
    // Exit even if the browser driver keeps handles open.
    return startLocal().then(server => server.on('close', () => process.exit(0)));
  }
  const { HUSHTAB_TOKEN, HUSHTAB_PORT = '8931', HUSHTAB_HOST = '127.0.0.1' } = process.env;
  if (!HUSHTAB_TOKEN)
    throw new CliError('HUSHTAB_TOKEN is required');
  checkDriver();
  const server = createServer({ token: HUSHTAB_TOKEN });
  // `docker stop` sends SIGTERM.
  const stop = () => server.closeBrowser().finally(() => process.exit(0));
  process.once('SIGINT', stop).once('SIGTERM', stop);
  server.on('error', e => {
    console.error(`hushtab: ${e.message}`);
    process.exitCode = 1;
  });
  server.listen(Number(HUSHTAB_PORT), HUSHTAB_HOST, () => console.log(`hushtab serve listening on ${HUSHTAB_HOST}:${HUSHTAB_PORT}`));
}

if (require.main === module) {
  main(parseArgs(process.argv.slice(2))).catch(e => {
    console.error(`hushtab: ${e instanceof CliError ? e.message : e?.message ?? e}`);
    process.exitCode = 1;
  });
}

module.exports = { parseArgs };
