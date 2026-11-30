// @ts-check
'use strict';

/**
 * Compact image results from an Ecosia images page tree. Each result is `[article "<title>"]` with two links:
 * the full image (text ends with `W × H`) and the source page (text ends with the domain).
 */

/** @param {any[] | undefined} nodes @param {(n: any) => boolean} test @param {any[]} [out] @returns {any[]} */
function collect(nodes, test, out = []) {
  for (const n of nodes ?? []) {
    if (typeof n !== 'object')
      continue;
    if (test(n))
      out.push(n);
    else
      collect(n.children, test, out);
  }
  return out;
}

/** Bing thumbnails take a size; 200×200 pads other aspect ratios with white, it does not crop or stretch. @param {string} url */
function smallThumb(url) {
  try {
    const u = new URL(url);
    if (u.hostname.endsWith('.mm.bing.net') && u.pathname.startsWith('/th')) {
      u.searchParams.set('w', '200');
      u.searchParams.set('h', '200');
      return u.href;
    }
  } catch {}
  return url;
}

/**
 * The first 10 results as numbered lines, or '' when the tree has none.
 * @param {any[] | undefined} tree the page tree from the server
 * @param {Record<string, string>} [thumbs] link URL to thumbnail URL, from the `thumbs` command
 */
function imageResults(tree, thumbs = {}) {
  const articles = collect(tree, n => n.role === 'article')
    .map(a => ({ title: a.name, links: collect(a.children, n => n.role === 'link' && !!n.url) }))
    .filter(a => a.links.length >= 2)
    .slice(0, 10);
  return articles.map(({ title, links: [image, page] }, i) => {
    const size = image.name?.match(/(\d+)\s*×\s*(\d+)$/);
    // The link text is the title, then the domain; without a title, the last word.
    const domain = (title && page.name?.startsWith(title) ? page.name.slice(title.length) : page.name?.split(/\s+/).pop())?.trim();
    const about = [size && `${size[1]}×${size[2]}`, domain].filter(Boolean).join(', ');
    const thumb = Object.hasOwn(thumbs, image.url) ? smallThumb(thumbs[image.url]) : undefined;
    return [
      `${i + 1}. ${[title, about && `(${about})`].filter(Boolean).join(' ')}`,
      `   image: ${image.url}`,
      thumb && `   thumb: ${thumb}`,
      `   page: ${page.url}`,
    ].filter(Boolean).join('\n');
  }).join('\n');
}

module.exports = { imageResults, smallThumb };
