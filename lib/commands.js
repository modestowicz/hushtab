// @ts-check
'use strict';

const recorder = 'recorder, dashboard and test-debugging tool: it relies on exposed bindings and init scripts, which Patchright breaks';

/** Playwright CLI commands Hushtab does not pass to the daemon, with the reason. */
const blocked = {
  'console': 'Patchright disables the CDP Console domain, so no console messages exist',
  'tracing-start': 'traces hang under Patchright (known bug)',
  'tracing-stop': 'traces hang under Patchright (known bug)',
  ...Object.fromEntries(['recording-start', 'recording-stop', 'generate-locator', 'highlight', 'show', 'pause-at', 'resume', 'step-over', 'tray'].map(c => [c, recorder])),
  'attach': 'it connects to a browser Hushtab did not launch, which skips the Patchright launch settings',
  'detach': 'it connects to a browser Hushtab did not launch, which skips the Patchright launch settings',
  'install': 'it installs Playwright CLI skills, not Hushtab\'s',
  'webmcp-list': 'experimental, and it depends on page bindings, which Patchright breaks',
  'webmcp-call': 'experimental, and it depends on page bindings, which Patchright breaks',
};

/**
 * @param {string | undefined} command
 * @returns {string | undefined} the error to print, if the command is blocked
 */
function blockedError(command) {
  if (command && Object.hasOwn(blocked, command))
    return `hushtab-cli: '${command}' is not available: ${blocked[/** @type {keyof typeof blocked} */ (command)]}`;
}

/**
 * Removes blocked commands from the loaded help data, in place.
 * @param {any} help contents of the client's help.json
 */
function filterHelp(help) {
  for (const command of Object.keys(blocked))
    delete help.commands[command];
  const lines = help.global.split('\n').filter((/** @type {string} */ line) => {
    const name = line.match(/^ {2}([a-z-]+)\b/)?.[1];
    return !name || !Object.hasOwn(blocked, name);
  });
  // Drop section headers left without commands, such as "WebMCP:".
  help.global = lines.filter((/** @type {string} */ line, /** @type {number} */ i) => !(/^\S.*:$/.test(line) && !lines[i + 1]?.startsWith('  '))).join('\n').replace(/\n{3,}/g, '\n\n');
}

module.exports = { blocked, blockedError, filterHelp };
