// @ts-check
'use strict';

const { provider } = require('./search');

/**
 * Per-site parsers: compact views of known pages, selected by the page URL.
 * To add one, append `{ match, render }` to `sites`; a search engine's parser lives in its provider in lib/search/.
 * `render` gets the tree from `parse()` in snapshot-md.js and returns the page's Markdown, or `undefined`
 * when the page does not look as expected: the generic Markdown is used then.
 * Start the output with `compactNote(<page name>)` (lib/search/ecosia.js has it and the tree helpers).
 */

/** @typedef {import('./snapshot-md').Node} Node */

/** @type {{ match: (url: URL) => boolean, render: (nodes: Node[]) => string | undefined }[]} */
const sites = [
  // The search engine's results page, from its provider.
  { match: provider.match, render: provider.render },
];

module.exports = { sites };
