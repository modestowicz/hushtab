// @ts-check
'use strict';

/**
 * A search engine. Its results page must have a parser (`match`, `render`, listed in lib/sites.js),
 * so `open`/`goto` wait for the results and print the compact view.
 * @typedef {{ name: string, searchUrl: (query: string) => string, match: (url: URL) => boolean, render: (nodes: import('./snapshot-md').Node[]) => string | undefined }} Provider
 */

/** @type {Provider} */
const provider = require('./search/ecosia');

/**
 * Opens the provider's results page for `query`: `goto` in the open browser, or `open` when none is open.
 * @param {string} query
 * @param {{ run: (argv: string[]) => Promise<{ stdout: string, stderr: string, code: number }> }} options
 */
async function search(query, { run }) {
  const url = provider.searchUrl(query);
  const result = await run(['goto', url]);
  // The client says so on stdout ("The browser 'x' is not open, please run open first") or, without a session file, on stderr.
  const closed = /\b[Bb]rowser '[^']*' is not open\b/;
  return result.code && (closed.test(result.stdout) || closed.test(result.stderr)) ? run(['open', url]) : result;
}

module.exports = { search, provider };
