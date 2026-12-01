// @ts-check
'use strict';

/**
 * Converts the page tree (`ariaSnapshotJSON({ mode: 'ai' })`) into compact Markdown.
 * Refs stay as they are (e5, f1e3), written after the element they point to.
 * Further refs on a line belong to the clickable unnamed containers that start there, innermost first.
 * Before rendering, ad blocks are dropped, repeated links on one line are reduced to one,
 * and elements an agent cannot act on (unnamed, not clickable, not a control) lose their refs.
 */

/**
 * @typedef {{ role: string, name?: string, text?: string, ref?: string, dropped?: boolean, attrs: Record<string, string | true>, props: Record<string, string>, children: Node[] }} Node
 */

const { isElement } = require('./sites');

const controls = new Set(['textbox', 'searchbox', 'checkbox', 'radio', 'combobox', 'option', 'slider', 'spinbutton', 'switch']);
// Unnamed, these only wrap their content: it moves up one level.
const flat = new Set(['generic', 'group', 'none', 'presentation', 'paragraph', 'rowgroup', 'section', 'strong', 'emphasis', 'superscript', 'subscript', 'mark', 'insertion', 'deletion', 'time', 'term', 'definition', 'code', 'LabelText']);
// Always start their own line.
const blocks = new Set(['heading', 'paragraph', 'list', 'listitem', 'table', 'row', 'iframe', 'blockquote', 'separator', 'caption', 'figure', 'group',
  'banner', 'main', 'navigation', 'contentinfo', 'complementary', 'region', 'search', 'form', 'article', 'dialog', 'alertdialog', 'document', 'tabpanel', 'note']);
const cellRoles = new Set(['cell', 'gridcell', 'columnheader', 'rowheader']);
// A block whose links all point here is an ad. google.com counts only with the /aclk path.
const adHosts = ['syndicatedsearch.goog', 'googleadservices.com', 'adssettings.google.com', 'doubleclick.net', 'google.com/aclk'];
const flags = ['checked', 'checked=mixed', 'disabled', 'expanded', 'pressed', 'pressed=mixed', 'selected', 'invalid'];

/** @typedef {Record<string, { url: string, width?: number, height?: number }>} Images image data by ref, from the `imageinfo` command */

/**
 * Per render call: `images` adds URLs and sizes to image lines, `found` collects the refs of the images printed,
 * `links` those of the empty links and buttons (see emptyImage). Module state, since every render is synchronous; set only by `withImages`.
 * @type {{ images?: Images, found?: string[], links?: string[] }}
 */
let imageContext = {};

/**
 * @template T
 * @param {{ images?: Images, found?: string[] }} context @param {() => T} fn
 */
function withImages(context, fn) {
  /** @type {string[]} */
  const links = [];
  imageContext = { ...context, links };
  try {
    return fn();
  } finally {
    // Images before empty links: on a page with many empty links (citation backlinks), the 200-ref cap cuts links first.
    context.found?.push(...links);
    imageContext = {};
  }
}

/** `![name](url) WxH` with image data, `![name]` without; the ref is noted as printed. @param {Node} node */
function image(node) {
  if (node.ref)
    imageContext.found?.push(node.ref);
  return imageText(node);
}

/** The image line of a node, without noting its ref. @param {Node} node */
function imageText(node) {
  const info = node.ref ? imageContext.images?.[node.ref] : undefined;
  if (!info)
    return `![${node.name ?? ''}]`;
  return `![${node.name ?? ''}](${info.url})` + (info.width && info.height ? ` ${info.width}x${info.height}` : '');
}

/**
 * A link or button with a ref and an empty label often holds an image with `alt=""` (no node in the tree):
 * its ref is looked up as an image's, and the image found follows, without a ref. @param {Node} node @param {string} text
 */
const emptyImage = (node, text) => {
  if (text || !node.ref)
    return '';
  imageContext.links?.push(node.ref);
  return imageAfter(node);
};

/** ` ![name](url) WxH` for an image printed after its link, without a ref; empty without image data. @param {Node} node */
const imageAfter = node => node.ref && imageContext.images?.[node.ref] ? ' ' + imageText(node) : '';

/** @param {string} s */
const squash = s => s.replace(/\s+/g, ' ').trim();

/**
 * Turns `ariaSnapshotJSON` nodes into the renderer's nodes: state flags go to `attrs`, `url` and `placeholder` to `props`.
 * Text on an element with props becomes a text child, as the YAML snapshot wrote it: the renderer reads it there.
 * @param {any[]} tree
 * @returns {Node[]}
 */
function toNodes(tree) {
  return (tree ?? []).map(n => {
    if (typeof n === 'string' || n.role === 'text')
      return { role: 'text', text: squash(typeof n === 'string' ? n : n.text ?? ''), attrs: {}, props: {}, children: [] };
    const { role, name, text, ref, url, placeholder, box, children, ...state } = n;
    /** @type {Node} */
    const node = { role, attrs: {}, props: {}, children: toNodes(children) };
    if (name)
      node.name = squash(name);
    if (ref)
      node.ref = ref;
    for (const [attr, value] of Object.entries(state)) {
      if (value !== false && value !== undefined)
        node.attrs[attr === 'ariaHidden' ? 'aria-hidden' : attr] = value === true ? true : String(value);
    }
    if (box)
      node.attrs.box = `${box.x},${box.y},${box.width},${box.height}`;
    if (url !== undefined)
      node.props.url = squash(url);
    if (placeholder !== undefined)
      node.props.placeholder = squash(placeholder);
    if (text !== undefined && (url !== undefined || placeholder !== undefined))
      node.children = [{ role: 'text', text: squash(text), attrs: {}, props: {}, children: [] }];
    else if (text !== undefined)
      node.text = squash(text);
    return node;
  });
}

/**
 * The element's own ref, focus mark and box, plus refs of descendants its label hides.
 * @param {Node} node
 * @param {boolean} [hidden] whether the children are not rendered
 */
function suffix(node, hidden) {
  let s = node.ref ? ' ' + node.ref : '';
  if (node.attrs.active)
    s += ' *focused*';
  if (node.attrs.box)
    s += ` box=${node.attrs.box}`;
  if (hidden) {
    s += descendantRefs(node).map(r => ' ' + r).join('');
    // Images the label hides follow with their URLs, without refs: the line already lists them.
    for (const n of hiddenImages(node)) {
      imageContext.found?.push(/** @type {string} */ (n.ref));
      s += imageAfter(n);
    }
  }
  return s;
}

/** Named images with refs under the node, as `descendantRefs` walks them. @param {Node} node @returns {Node[]} */
function hiddenImages(node) {
  return node.children.flatMap(c => c.dropped ? [] : [...(c.role === 'img' && c.name && c.ref ? [c] : []), ...hiddenImages(c)]);
}

/** @param {Node} node @returns {string[]} */
function descendantRefs(node) {
  return node.children.flatMap(c => c.dropped ? [] : [...(c.ref && !(c.role === 'img' && !c.name) ? [c.ref] : []), ...descendantRefs(c)]);
}

/** @param {Node} node */
function flagText(node) {
  return flags.filter(f => {
    const [attr, value] = f.split('=');
    return value ? node.attrs[attr] === value : node.attrs[attr] === true;
  }).map(f => f.replace(/^\w+=/, '')).join(' ');
}

/** @param {Node} node @returns {boolean} */
function isInline(node) {
  if (node.role === 'text' || node.role === 'link' || node.role === 'button' || node.role === 'img' || controls.has(node.role))
    return true;
  if (blocks.has(node.role) || cellRoles.has(node.role))
    return false;
  return node.children.every(isInline);
}

/** Text of a subtree without markup, for labels. @param {Node} node @returns {string} */
function plainText(node) {
  if (node.dropped)
    return '';
  return node.children.length ? node.children.map(plainText).filter(Boolean).join(' ') : node.text ?? node.name ?? '';
}

/**
 * Label of a link or button: its name, else its content. Block content is reduced to text,
 * and then, like with a name, the hidden children's refs follow the element's own.
 * @param {Node} node
 * @returns {[string, boolean]} label and whether the children are hidden
 */
function label(node) {
  if (node.name)
    return [node.name, true];
  if (node.children.every(isInline))
    return [content(node), false];
  return [plainText(node), true];
}

/** An empty element the page made clickable keeps a placeholder, so its ref is not lost. @param {Node} node */
const emptyClickable = node => node.ref && node.attrs.cursor === 'pointer' ? `[${node.role}]` + suffix(node) : '';

/** @param {Node} node */
function content(node) {
  if (node.children.length)
    return node.children.map(inline).filter(Boolean).join(' ');
  return node.text ?? node.name ?? '';
}

/**
 * @param {Node} node
 * @returns {string}
 */
function inline(node) {
  const { role, name } = node;
  if (role === 'text')
    return node.text ?? '';
  if (node.dropped)
    return '';
  if (!isInline(node))
    return block(node).join(' ');
  if (role === 'link') {
    const [text, hidden] = label(node);
    const url = node.props.url;
    const flagsPart = flagText(node);
    return (url && url !== text ? `[${text}](${url})` : `[${text}]`) + (flagsPart ? ' ' + flagsPart : '') + suffix(node, hidden) + emptyImage(node, text);
  }
  if (role === 'button') {
    const [text, hidden] = label(node);
    const flagsPart = flagText(node);
    return (flagsPart ? `[button ${JSON.stringify(text)} ${flagsPart}]` : `[button ${text}]`) + suffix(node, hidden) + emptyImage(node, text);
  }
  if (role === 'img')
    return name ? image(node) + suffix(node, true) : '';
  if (controls.has(role) || !flat.has(role) || name) {
    // Form controls and any other role: [role "name" flags: value] ref.
    let head = role + (name ? ' ' + JSON.stringify(name) : '');
    const flagsPart = flagText(node);
    if (flagsPart)
      head += ' ' + flagsPart;
    if (node.props.placeholder && node.props.placeholder !== name)
      head += ` placeholder=${JSON.stringify(node.props.placeholder)}`;
    // With a placeholder, the value is a text child (see toNodes).
    const textChild = node.text === undefined && node.children.length === 1 && node.children[0].role === 'text';
    const value = textChild ? node.children[0].text : node.text;
    const children = textChild ? '' : node.children.map(inline).filter(Boolean).join(' ');
    return `[${head}${value ? ': ' + value : ''}]` + suffix(node) + (children ? ' ' + children : '');
  }
  const text = content(node);
  if (role === 'code' && text)
    return '`' + text + '`' + suffix(node);
  return text ? text + suffix(node) : emptyClickable(node);
}

/**
 * Renders children as lines: runs of inline children share one line.
 * @param {Node[]} children
 * @param {string} [separator]
 */
function childLines(children, separator = ' ') {
  /** @type {string[]} */
  const lines = [];
  /** @type {string[]} */
  let run = [];
  const flush = () => {
    const line = run.filter(Boolean).join(separator);
    if (line)
      lines.push(line);
    run = [];
  };
  for (const child of children) {
    if (isInline(child)) {
      run.push(inline(child));
    } else {
      flush();
      lines.push(...block(child));
    }
  }
  flush();
  return lines;
}

/**
 * Appends the container's ref to its first line; an empty container is dropped.
 * @param {string[]} lines
 * @param {Node} node
 */
function withRef(lines, node) {
  if (lines.length)
    lines[0] += suffix(node);
  else if (emptyClickable(node))
    lines.push(emptyClickable(node));
  return lines;
}

/**
 * @param {string[]} lines
 * @param {Node} node
 */
function listItem(lines, node) {
  lines = withRef(lines, node);
  return lines.map((l, i) => (i ? '  ' : '- ') + l);
}

/** @param {Node} cell */
const cellText = cell => content(cell) + suffix(cell);

/** @param {Node} node @returns {string[]} */
function table(node) {
  /** @type {string[]} */
  const before = [];
  /** @type {{ row: Node, refs: string }[]} */
  const rows = [];
  /** @param {Node} n @param {string} refs */
  const collect = (n, refs) => {
    for (const child of n.children) {
      if (child.role === 'row') {
        rows.push({ row: child, refs: suffix(child) + refs });
        refs = '';
      } else if (child.role === 'rowgroup') {
        collect(child, suffix(child) + refs);
        refs = '';
      } else {
        before.push(...(isInline(child) ? [inline(child)].filter(Boolean) : block(child)));
      }
    }
  };
  collect(node, '');
  const head = `[table${node.name ? ' ' + JSON.stringify(node.name) : ''}]` + suffix(node);
  const cells = rows.map(({ row }) => row.children.filter(c => cellRoles.has(c.role)));
  const markdown = rows.length && cells.every((c, i) => c.length && c.length === cells[0].length && c.length === rows[i].row.children.length && c.every(cell => cell.children.every(isInline)));
  if (!markdown) {
    return [head, ...before, ...rows.flatMap(({ row, refs }) => {
      /** @type {string[]} */
      const lines = [];
      /** @type {string[]} */
      let run = [];
      for (const c of [...row.children, undefined]) {
        if (c && (!cellRoles.has(c.role) || c.children.every(isInline))) {
          run.push(cellRoles.has(c.role) ? cellText(c) : inline(c));
          continue;
        }
        if (run.some(Boolean))
          lines.push(run.filter(Boolean).join(' | '));
        run = [];
        if (c)
          lines.push(...withRef(childLines(c.children), c));
      }
      if (lines.length)
        lines[0] += refs;
      return lines.map((l, i) => (i ? '  ' : '- ') + l);
    })];
  }
  const lines = rows.map(({ refs }, i) => '| ' + cells[i].map((cell, j) => (cellText(cell) + (j ? '' : refs)).trim().replace(/\|/g, '\\|')).join(' | ') + ' |');
  lines.splice(1, 0, '|' + ' --- |'.repeat(cells[0].length));
  return [head, ...before, ...lines];
}

/**
 * @param {Node} node
 * @returns {string[]}
 */
function block(node) {
  const { role, name } = node;
  if (role === 'heading') {
    const level = Number(node.attrs.level) || 1;
    return ['#'.repeat(level) + ' ' + content(node) + suffix(node)];
  }
  if (role === 'list')
    return withRef(node.children.flatMap(c => c.role === 'listitem' ? block(c) : listItem(childLines([c]), { role: 'text', attrs: {}, props: {}, children: [] })), node);
  if (role === 'listitem')
    return listItem(node.children.length ? childLines(node.children) : [node.text ?? node.name ?? ''].filter(Boolean), node);
  if (role === 'table')
    return table(node);
  if (role === 'separator')
    return ['---' + suffix(node)];
  if (role === 'iframe' || role === 'blockquote') {
    const head = role === 'iframe' ? [`iframe${name ? ' ' + JSON.stringify(name) : ''}` + suffix(node)] : [];
    const lines = withRef(childLines(node.children), role === 'iframe' ? { ...node, ref: undefined, attrs: {} } : node);
    return [...head, ...lines].map(l => '> ' + l);
  }
  const own = node.children.length ? childLines(node.children) : [node.text ?? ''].filter(Boolean);
  if ((flat.has(role) && !name) || (!node.ref && !name))
    return withRef(own, node);
  // Any other role keeps a header line, so no ref is lost.
  const flagsPart = flagText(node);
  const head = `[${role}${name ? ' ' + JSON.stringify(name) : ''}${flagsPart ? ' ' + flagsPart : ''}]` + suffix(node);
  if (cellRoles.has(role) || role === 'caption' || role === 'row')
    return [head + (own.length ? ' ' + own.join(' ') : '')];
  return [head, ...own];
}

/** @param {string} url */
function isAdUrl(url) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return false;
  }
  return adHosts.some(entry => {
    const [host, path] = entry.split(/(?=\/)/);
    return (u.hostname === host || u.hostname.endsWith('.' + host)) && (!path || u.pathname.startsWith(path));
  });
}

/** Links in a subtree, not descending into links. @param {Node} node @returns {Node[]} */
const links = node => node.role === 'link' ? [node] : node.children.flatMap(links);

/** Whether an agent can act on the element, so it keeps its ref. @param {Node} node */
const keepsRef = node => !!node.name || node.attrs.cursor === 'pointer' || ['link', 'button', 'heading', 'iframe', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'treeitem'].includes(node.role) || controls.has(node.role) || cellRoles.has(node.role);

/**
 * Drops ad blocks, repeated links within one line and refs of inert elements, in place.
 * shortcut: a block with only ad links and plain text around them goes whole; check the text too if real pages lose content.
 * @param {Node[]} nodes
 * @returns {Node[]}
 */
function filter(nodes) {
  nodes = nodes.filter(n => {
    if (!blocks.has(n.role))
      return true;
    const urls = links(n).map(l => l.props.url);
    return !(urls.length && urls.every(u => u && isAdUrl(u)));
  });
  for (const n of nodes) {
    if (n.ref && !keepsRef(n))
      delete n.ref;
    n.children = filter(n.children);
  }
  // Runs of inline nodes render as one line: keep one link per URL there, preferring a title over a display address.
  /** @type {Node[][]} */
  const runs = [[]];
  for (const n of nodes) {
    if (isInline(n))
      runs[runs.length - 1].push(...links(n));
    else
      runs.push([]);
  }
  for (const run of runs) {
    /** @type {Map<string, Node[]>} */
    const byUrl = new Map();
    for (const l of run) {
      if (l.props.url)
        byUrl.set(l.props.url, [...byUrl.get(l.props.url) ?? [], l]);
    }
    for (const [url, same] of byUrl) {
      if (same.length < 2)
        continue;
      const text = (/** @type {Node} */ l) => l.name ?? plainText(l);
      const keep = same.find(l => !text(l).includes(' › ') && text(l) !== url) ?? same[0];
      for (const l of same)
        l.dropped = l !== keep;
    }
  }
  return nodes;
}

const landmarks = new Set(['banner', 'navigation', 'contentinfo', 'complementary', 'search', 'region', 'form']);

/** @param {Node} n @returns {boolean} */
const holdsKept = n => n.role === 'main' || n.role === 'dialog' || n.role === 'alertdialog' || n.children.some(holdsKept);

/**
 * The page's one `main` with content and any dialogs outside it, plus a line naming the landmarks left out.
 * Undefined when the page has no `main` or more than one: it is printed whole then.
 * @param {Node[]} nodes
 * @returns {{ nodes: Node[], note: string } | undefined}
 */
function mainFirst(nodes) {
  /** @type {Node[]} */
  const kept = [];
  /** @type {string[]} */
  const omitted = [];
  let mains = 0;
  /** @param {Node[]} ns */
  const walk = ns => {
    for (const n of ns) {
      if (n.role === 'main')
        mains++;
      if (n.role === 'main' || n.role === 'dialog' || n.role === 'alertdialog') {
        kept.push(n);
        // A main inside a dialog, or a second one inside main, still counts.
        n.children.forEach(function count(c) { if (c.role === 'main') mains++; c.children.forEach(count); });
      } else if (landmarks.has(n.role) && n.ref && !holdsKept(n)) {
        omitted.push(`[${n.role}${n.name ? ' ' + JSON.stringify(n.name) : ''}] ${n.ref}`);
      } else if (n.children.length) {
        walk(n.children);
      } else {
        outside += (n.text ?? n.name ?? '').length;
      }
    }
  };
  let outside = 0;
  walk(nodes);
  const main = kept.find(n => n.role === 'main');
  // More text outside the landmarks than in main: main is not where the page's content is.
  if (mains !== 1 || !main || outside > plainText(main).length)
    return;
  return { nodes: kept, note: `(not shown: ${omitted.join(' ') || 'the page outside main'}; \`snapshot <ref>\` shows one, \`snapshot --full\` the whole page)` };
}

/**
 * @param {any[]} tree page tree from `ariaSnapshotJSON({ mode: 'ai' })`
 * @param {{ main?: boolean, images?: Images, found?: string[] }} [options] `main` prints only the main landmark (see mainFirst);
 * `images` adds URLs and sizes to the images; `found` gets the refs of the images printed, in page order, then those of the empty links and buttons
 * @returns {string} Markdown
 */
function snapshotToMarkdown(tree, { main = false, images, found } = {}) {
  const nodes = toNodes(tree);
  const cut = main ? mainFirst(nodes) : undefined;
  return withImages({ images, found }, () => {
    // A main left empty by the filters (only ads in it) is no view of the page. It printed no image either, so `found` is still empty.
    const kept = cut && render(cut.nodes);
    return cut && kept ? `${kept}\n${cut.note}` : render(nodes);
  });
}

/** @param {Node[]} nodes */
const render = nodes => childLines(filter(nodes)).map(l => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n');

/**
 * Nodes that pass `test`, in page order, not descending into matches or iframes: ads sit in iframes with their own articles and links.
 * @param {Node[]} nodes @param {(n: Node) => boolean} test @returns {Node[]}
 */
const findElements = (nodes, test) => nodes.flatMap(n => test(n) ? [n] : n.role === 'iframe' ? [] : findElements(n.children, test));

/**
 * A site file's view: its Keep elements in page order, each with its subtree less the Drop elements. Undefined when none is on the page.
 * @param {any[]} tree
 * @param {import('./sites').Site} site
 * @param {{ images?: Images, found?: string[] }} [options] as for `snapshotToMarkdown`
 * @returns {string | undefined} Markdown
 */
function keepView(tree, site, { images, found } = {}) {
  /** @param {Node} n @returns {Node} */
  const drop = n => ({ ...n, children: n.children.filter(c => !site.drop.some(d => isElement(d, c))).map(drop) });
  // A kept block prints its content without its own header line: the site file already names it. A clickable one keeps its ref.
  const kept = findElements(toNodes(tree), n => site.keep.some(k => isElement(k, n)))
    .map(n => drop(isInline(n) || n.role === 'heading' || !n.children.length ? n : { ...n, name: undefined, ref: n.attrs.cursor === 'pointer' ? n.ref : undefined }));
  const out = kept.length ? withImages({ images, found }, () => render(kept)) : '';
  return out ? `(${site.title} view; \`snapshot --full\` shows the whole page)\n${out}` : undefined;
}

module.exports = { snapshotToMarkdown, keepView, findElements, toNodes };
