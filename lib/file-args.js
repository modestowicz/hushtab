// @ts-check
'use strict';

const path = require('path');

const clientDir = path.dirname(require.resolve('patchright-core/lib/tools/cli-client/program'));
const help = require(path.join(clientDir, 'help.json'));
// Same boolean flags as prepare() in wrapper.js, so value flags such as `-s x` do not shift the command.
const booleans = new Set([...help.booleanOptions, 'all', 'g', 'help', 'json', 'raw', 'version', 'headless']);

/** Commands whose positional arguments (all, or only the first) are input files. */
const filePositionals = { 'upload': Infinity, 'state-load': 1 };
/** Commands whose flag values are input files. */
const fileFlags = { 'drop': 'path', 'run-code': 'filename' };

/**
 * Finds the input file paths in a hushtab-cli argv and replaces each with `map(path)`.
 * Parses like minimist: a flag that is not boolean takes the next token as its value unless it starts with `-`.
 * @param {string[]} argv
 * @param {(file: string) => string} map
 * @returns {{ argv: string[], command: string | undefined }}
 */
function mapFileArgs(argv, map) {
  argv = [...argv];
  /** @type {string | undefined} */
  let command;
  let positionals = 0;
  for (let i = 0; i < argv.length; i++) {
    const token = argv[i];
    if (token === '--')
      break;
    const flag = token.match(/^--?([^=]+)(=?)/);
    if (flag) {
      const [prefix, name, eq] = flag;
      const isFile = command !== undefined && fileFlags[/** @type {keyof typeof fileFlags} */ (command)] === name;
      if (eq) {
        if (isFile)
          argv[i] = prefix + map(token.slice(prefix.length));
      } else if (!booleans.has(name) && i + 1 < argv.length && !argv[i + 1].startsWith('-')) {
        i++;
        if (isFile)
          argv[i] = map(argv[i]);
      }
    } else if (command === undefined) {
      command = token;
    } else if (positionals++ < (filePositionals[/** @type {keyof typeof filePositionals} */ (command)] ?? 0)) {
      argv[i] = map(token);
    }
  }
  return { argv, command };
}

module.exports = { mapFileArgs };
