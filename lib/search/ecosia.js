// @ts-check
'use strict';

/** Ecosia search provider for lib/search.js, and its site parser for lib/sites.js. */

/** @typedef {import('../snapshot-md').Node} Node */

/** @param {string} name */
const compactNote = name => `(compact view for ${name}; \`snapshot --full\` shows the whole page)`;

/** Nodes in a subtree matching `test`, not descending into matches or `skip`. @param {Node[]} nodes @param {(n: Node) => boolean} test @param {(n: Node) => boolean} [skip] @returns {Node[]} */
const findAll = (nodes, test, skip = () => false) => nodes.flatMap(n => test(n) ? [n] : skip(n) ? [] : findAll(n.children, test, skip));

/** @param {Node} node @returns {string} */
const textOf = node => node.children.length ? node.children.map(textOf).filter(Boolean).join(' ') : node.text ?? node.name ?? '';

/** @param {string | undefined} ref */
const refPart = ref => ref ? ' ' + ref : '';

/** @param {string} query */
const searchUrl = query => `https://www.ecosia.org/search?q=${encodeURIComponent(query)}`;

/** @param {URL} url */
const match = url => url.hostname === 'www.ecosia.org' && url.pathname === '/search';

/** @param {Node[]} nodes @returns {string | undefined} */
function render(nodes) {
  // Ads sit in iframes, which may carry their own main, search box or links.
  const noFrames = (/** @type {Node} */ n) => n.role === 'iframe';
  const main = findAll(nodes, n => n.role === 'main', noFrames)[0];
  if (!main)
    return;
  const lines = [compactNote('Ecosia search')];
  const box = findAll(nodes, n => n.role === 'combobox' || n.role === 'searchbox', noFrames)[0];
  if (box) {
    // With a placeholder, the daemon writes the value as a text child; an empty box has neither.
    const query = box.text ?? box.children.map(textOf).filter(Boolean).join(' ');
    lines.push(`[${box.role} ${JSON.stringify(box.name ?? '')}${query ? ': ' + query : ''}]` + refPart(box.ref));
  }
  // Organic results are articles whose title is a link around a heading.
  const articles = findAll(main.children, n => n.role === 'article', noFrames);
  let i = 0;
  for (const article of articles) {
    const title = findAll(article.children, n => n.role === 'link' && n.children.some(c => c.role === 'heading'))[0];
    const url = title?.props.url;
    if (!title || !url)
      continue;
    const heading = /** @type {Node} */ (title.children.find(c => c.role === 'heading'));
    const snippet = findAll(article.children, n => n.role === 'paragraph').map(textOf).filter(Boolean).join(' ');
    lines.push(`${++i}. [${heading.name ?? textOf(heading)}](${url})` + refPart(title.ref));
    if (snippet)
      lines.push('   ' + snippet);
  }
  if (!i) {
    // While results load, main has no articles either: only Ecosia's no-results text marks a finished empty search.
    // shortcut: matches the English text only, add other languages if Ecosia shows them.
    const none = findAll(main.children, n => n.role === 'paragraph' && /didn.t find any results/.test(textOf(n)), noFrames)[0];
    return none ? [...lines, textOf(none)].join('\n') : undefined;
  }
  const next = findAll(main.children, n => n.role === 'link' && n.name === 'Next', noFrames)[0];
  if (next)
    lines.push(`[Next](${next.props.url ?? ''})` + refPart(next.ref));
  return lines.join('\n');
}

module.exports = { name: 'Ecosia', searchUrl, match, render, compactNote, findAll, textOf, refPart };
