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
 * @returns {{ argv: string[], env: NodeJS.ProcessEnv, snapshotFile?: string } | { error: string }}
 */
function prepare(argv, env) {
  // The client does not know --headless: remove it before parsing, or it would take the next token as its value.
  const headless = argv.includes('--headless');
  argv = argv.filter(a => a !== '--headless');
  // Same parse as program(), so value flags such as `-s x` do not shift the command.
  const args = minimist(argv, { boolean: [...help.booleanOptions, 'all', 'g', 'help', 'json', 'raw', 'version'], string: ['_'] });
  const [command, ...positional] = args._;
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

  env = { ...env };
  env.PLAYWRIGHT_MCP_BROWSER = 'chrome';
  env.PLAYWRIGHT_MCP_ISOLATED = 'false'; // persistent profile in the daemon's profiles dir
  env.PLAYWRIGHT_MCP_HEADLESS = String(command === 'open' && headless); // headed gets viewport: null from the daemon
  for (const name of ['DEVICE', 'MOBILE', 'USER_AGENT', 'VIEWPORT_SIZE', 'EXECUTABLE_PATH', 'CDP_ENDPOINT', 'EXTENSION'])
    delete env[`PLAYWRIGHT_MCP_${name}`];
  // The client points agents to the Playwright CLI skill when these are set.
  delete env.CLAUDECODE;
  delete env.COPILOT_CLI;
  // `snapshot --filename` saves to the user's file: it gets Markdown and stays.
  return { argv, env, snapshotFile: command === 'snapshot' && args.filename !== undefined ? String(args.filename) : undefined };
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
 * @param {string} text
 * @param {{ cwd: string, snapshotFile?: string }} options
 */
function convertOutput(text, { cwd, snapshotFile }) {
  const m = [...text.matchAll(/^### Snapshot\n(?:- \[Snapshot\]\((.+)\)|```yaml\n([\s\S]*?)\n?```)$/gm)].at(-1);
  if (!m || m.index === undefined)
    return brand(text);
  const [section, link, inline] = m;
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
    page = snapshotToMarkdown(yaml);
    if (snapshotFile !== undefined) {
      fs.writeFileSync(file, page);
      return brand(text);
    }
    fs.rmSync(file, { force: true });
  } else {
    page = snapshotToMarkdown(inline);
  }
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
  const open = help.commands.open;
  open.help = open.help.split('\n')
      .filter(line => !rejectedOpenFlags.some(flag => line.startsWith(`  --${flag} `)))
      .map(line => line.startsWith('  --headed ') ? '  --headless                  run browser in headless mode (headed by default)' : line)
      .join('\n');
}

module.exports = { clientDir, prepare, brand, brandHelp, convertOutput };
