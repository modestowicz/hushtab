// @ts-check
'use strict';

const fs = require('fs');
const path = require('path');
const { blockedError } = require('./commands');
const { snapshotToMarkdown } = require('./snapshot-md');

const clientDir = path.dirname(require.resolve('patchright-core/lib/tools/cli-client/program'));
const help = require(path.join(clientDir, 'help.json'));
const { minimist } = require(path.join(clientDir, 'minimist.js'));

const rejectedOpenFlags = ['browser', 'mobile', 'device'];

/**
 * Turns the user's argv and env into what the Playwright CLI client gets.
 * The client and its daemon read the browser settings from PLAYWRIGHT_MCP_* env vars,
 * which override a user's --config, so its other keys still work.
 * @param {string[]} argv arguments after the script name
 * @param {NodeJS.ProcessEnv} env
 * @returns {{ argv: string[], env: NodeJS.ProcessEnv, snapshotFile?: string, full?: boolean, wait?: boolean, session?: string, query?: string } | { error: string }}
 */
function prepare(argv, env) {
  // Checked before parsing: in front of the command, --headless would take the command as its value.
  if (argv.some(a => a === '--headless' || a.startsWith('--headless=')))
    return { error: 'hushtab-cli: --headless is not supported: Hushtab always runs headed Chrome, which is harder to detect' };
  // Same parse as program(), so value flags such as `-s x` do not shift the command.
  const args = minimist(argv, { boolean: [...help.booleanOptions, 'all', 'g', 'help', 'json', 'raw', 'version', 'full'], string: ['_'] });
  const [command, ...positional] = args._;
  if (command === 'search')
    return { ...parseSearch(argv), argv, env };
  const blocked = blockedError(command);
  if (blocked)
    return { error: blocked };

  if (command === 'open') {
    const flag = rejectedOpenFlags.find(f => f in args);
    if (flag)
      return { error: `hushtab-cli: --${flag} is not supported: Hushtab always runs Google Chrome without emulation` };
  }

  if (command === 'install-browser') {
    if (positional.some(b => b !== 'chrome'))
      return { error: 'hushtab-cli: install-browser installs only Google Chrome (chrome), the only browser Hushtab uses' };
    if (!positional.length)
      argv = [...argv, 'chrome'];
  }

  // `snapshot --full` skips the per-site compact views; the client does not know the flag.
  const full = command === 'snapshot' && !!args.full;
  if (command === 'snapshot')
    argv = argv.filter(a => a !== '--full' && !a.startsWith('--full='));

  env = { ...env };
  env.PLAYWRIGHT_MCP_BROWSER = 'chrome';
  env.PLAYWRIGHT_MCP_ISOLATED = 'false'; // persistent profile in the daemon's profiles dir
  env.PLAYWRIGHT_MCP_HEADLESS = 'false'; // headless Chrome is easier to detect; headed gets viewport: null from the daemon
  for (const name of ['DEVICE', 'MOBILE', 'USER_AGENT', 'VIEWPORT_SIZE', 'EXECUTABLE_PATH', 'CDP_ENDPOINT', 'EXTENSION'])
    delete env[`PLAYWRIGHT_MCP_${name}`];
  // The client points agents to the Playwright CLI skill when these are set.
  delete env.CLAUDECODE;
  delete env.COPILOT_CLI;
  // `snapshot --filename` saves to the user's file: it gets Markdown and stays.
  const snapshotFile = command === 'snapshot' && args.filename !== undefined ? String(args.filename) : undefined;
  // `open` and `goto` wait for a pending compact view (bin/hushtab-cli.js); the session flag goes on to its snapshots.
  const session = args.s ?? args.session;
  return { argv, env, snapshotFile, full, wait: command === 'open' || command === 'goto', session: session === undefined ? undefined : String(session) };
}

/**
 * `search` is Hushtab's own: bin/hushtab-cli.js runs it as `goto`/`open` child processes, passing on only the session.
 * Every word after `search` is part of the query, `-django` too, except the session flag and help.
 * With help, `query` is unset and the client prints the command's help.
 * @param {string[]} argv
 * @returns {{ query?: string, session?: string } | { error: string }}
 */
function parseSearch(argv) {
  /** @type {string | undefined} */
  let session;
  /** @type {string[]} */
  const words = [];
  let command = false, help = false;
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    const flag = token.match(/^(?:-s|--session)(?:=(.*))?$/);
    if (flag) {
      session = flag[1] ?? argv[++i];
    } else if (token === '-h' || token === '--help') {
      help = true;
    } else if (command) {
      words.push(token);
    } else if (token === 'search') {
      command = true;
    } else {
      return { error: `hushtab-cli: search takes no ${token} option, only -s/--session` };
    }
  }
  return { session, query: help ? undefined : words.join(' ') };
}

/**
 * @param {string} text
 */
function brand(text) {
  // Skip paths such as .playwright-cli/page.yml: that directory keeps its name.
  return text.replace(/(?<![\w./\\-])playwright-cli\b/g, 'hushtab-cli');
}

/**
 * Replaces the YAML snapshot section of a command's output with `### Page content` and Markdown,
 * and rebrands the rest. `--json` and `--raw` output has no such section and only gets rebranded.
 * Page text (console messages, response bodies, file names) can imitate the section, so only the last one counts,
 * and only the daemon's temp file or the user's `--filename` is read, rewritten or deleted.
 * The `- Page URL:` line selects a per-site compact view, unless `full`.
 * Sets `options.page` to the inserted Markdown, and `options.pending` when a site parser matched the URL but could not render the page yet.
 * @param {string} text
 * @param {{ cwd: string, snapshotFile?: string, full?: boolean, page?: string, pending?: boolean }} options
 */
function convertOutput(text, options) {
  const { cwd, snapshotFile, full } = options;
  const onSite = (/** @type {boolean} */ matched, /** @type {boolean} */ rendered) => { options.pending = matched && !rendered; };
  const m = [...text.matchAll(/^### Snapshot\n(?:- \[Snapshot\]\((.+)\)|```yaml\n([\s\S]*?)\n?```)$/gm)].at(-1);
  if (!m || m.index === undefined)
    return brand(text);
  const [section, link, inline] = m;
  // Like the snapshot section, only the last `### Page` header before it counts, so earlier page text cannot pick the parser.
  const url = full ? undefined : [...text.slice(0, m.index).matchAll(/^### Page\n- Page URL: (\S+)$/gm)].at(-1)?.[1];
  let page;
  if (link) {
    const file = path.resolve(cwd, link);
    const temp = path.dirname(file) === path.resolve(cwd, '.playwright-cli') && /^page-[\w-]+\.yml$/.test(path.basename(file));
    if (snapshotFile !== undefined ? file !== path.resolve(cwd, snapshotFile) : !temp)
      return brand(text);
    let yaml;
    try {
      yaml = fs.readFileSync(file, 'utf-8');
    } catch {
      return brand(text);
    }
    page = snapshotToMarkdown(yaml, { url, onSite });
    if (snapshotFile !== undefined) {
      fs.writeFileSync(file, page);
      return brand(text);
    }
    fs.rmSync(file, { force: true });
  } else {
    page = snapshotToMarkdown(inline, { url, onSite });
  }
  options.page = page;
  // Page content is not rebranded.
  return brand(text.slice(0, m.index)) + '### Page content\n' + page + brand(text.slice(m.index + section.length));
}

/**
 * Rebrands the loaded help data in place.
 * @param {any} help contents of the client's help.json
 */
function brandHelp(help) {
  help.global = brand(help.global);
  for (const command of Object.values(help.commands))
    command.help = brand(command.help);
  help.global = help.global.replace(/^( {2}goto <url> .*\n)/m, '$1  search <query>              search the web and print the results\n');
  help.commands.search = { help: 'hushtab-cli search <query>\n\nSearches the web and prints the results page. Opens the browser if it is not open.\n\nArguments:\n  <query>                     the search query; several words need no quotes', flags: {}, args: ['query'] };
  const open = help.commands.open;
  open.help = open.help.split('\n')
      .filter(line => ![...rejectedOpenFlags, 'headed'].some(flag => line.startsWith(`  --${flag} `)))
      .join('\n');
}

module.exports = { clientDir, prepare, brand, brandHelp, convertOutput };
