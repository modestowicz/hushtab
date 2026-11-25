// @ts-check
'use strict';

/**
 * Converts the daemon's YAML aria snapshot into compact Markdown.
 * Refs stay as they are (e5, f1e3), written after the element they point to.
 * Further refs on a line belong to the clickable unnamed containers that start there, innermost first.
 * Before rendering, ad blocks are dropped, repeated links on one line are reduced to one,
 * and elements an agent cannot act on (unnamed, not clickable, not a control) lose their refs.
 */

/**
 * @typedef {{ role: string, name?: string, text?: string, ref?: string, dropped?: boolean, attrs: Record<string, string | true>, props: Record<string, string>, children: Node[] }} Node
 */

const { sites } = require('./sites');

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

/** @param {string} s */
const squash = s => s.replace(/\s+/g, ' ').trim();

/**
 * YAML double-quoted scalars use JSON escapes plus \xNN.
 * @param {string} s
 */
function unquote(s) {
  if (s.startsWith('"'))
    return JSON.parse(s.replace(/\\(?:x([0-9a-f]{2})|[\s\S])/gi, (m, hex) => hex ? '\\u00' + hex : m));
  if (s.startsWith('\''))
    return s.slice(1, -1).replace(/''/g, '\'');
  return s;
}

/**
 * Parses `role "name" [attr] [attr=value]` into a node.
 * @param {string} key
 * @returns {Node | undefined}
 */
function parseKey(key) {
  const m = key.match(/^([\w-]+)(?: ("(?:[^"\\]|\\.)*"))?((?: \[[^\]]*\])*)$/);
  if (!m)
    return;
  /** @type {Node} */
  const node = { role: m[1], attrs: {}, props: {}, children: [] };
  if (m[2])
    node.name = squash(JSON.parse(m[2]));
  for (const [, attr, value] of m[3].matchAll(/\[([\w-]+)(?:=([^\]]*))?\]/g)) {
    if (attr === 'ref')
      node.ref = value;
    else
      node.attrs[attr] = value ?? true;
  }
  return node;
}

/**
 * Splits a line body into its key and value at the first `: ` outside quotes.
 * @param {string} body
 * @returns {[string, string | undefined]}
 */
function splitEntry(body) {
  const quoted = body.match(/^('(?:[^']|'')*'|"(?:[^"\\]|\\.)*")/)?.[0];
  if (quoted) {
    const rest = body.slice(quoted.length);
    return [unquote(quoted), rest.startsWith(':') ? rest.slice(1).trim() || undefined : undefined];
  }
  // Unquoted keys never contain ": " (the YAML writer would have quoted them); quoted names inside them may.
  const m = body.match(/^((?:[^"]|"(?:[^"\\]|\\.)*")*?)(?::(?: (.*))?)?$/);
  return m ? [m[1], m[2]] : [body, undefined];
}

/**
 * @param {string} yaml
 * @returns {Node[]}
 */
function parse(yaml) {
  /** @type {Node} */
  const root = { role: 'root', attrs: {}, props: {}, children: [] };
  /** @type {{ depth: number, node: Node }[]} */
  const stack = [{ depth: -1, node: root }];
  for (const line of yaml.split('\n')) {
    const m = line.match(/^( *)- (.*)$/);
    if (!m) {
      if (line.trim())
        root.children.push({ role: 'text', text: line.trim(), attrs: {}, props: {}, children: [] });
      continue;
    }
    const depth = m[1].length / 2;
    while (stack.length > 1 && stack[stack.length - 1].depth >= depth)
      stack.pop();
    const parent = stack[stack.length - 1].node;
    const [key, value] = splitEntry(m[2]);
    if (key.startsWith('/')) {
      parent.props[key.slice(1)] = value === undefined ? '' : squash(unquote(value));
      continue;
    }
    if (key === 'text') {
      parent.children.push({ role: 'text', text: value === undefined ? '' : squash(unquote(value)), attrs: {}, props: {}, children: [] });
      continue;
    }
    const node = parseKey(key) ?? { role: 'text', text: squash(m[2]), attrs: {}, props: {}, children: [] };
    if (value !== undefined)
      node.text = squash(unquote(value));
    parent.children.push(node);
    stack.push({ depth, node });
  }
  return root.children;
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
  if (hidden)
    s += descendantRefs(node).map(r => ' ' + r).join('');
  return s;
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
    return (url && url !== text ? `[${text}](${url})` : `[${text}]`) + (flagsPart ? ' ' + flagsPart : '') + suffix(node, hidden);
  }
  if (role === 'button') {
    const [text, hidden] = label(node);
    const flagsPart = flagText(node);
    return (flagsPart ? `[button ${JSON.stringify(text)} ${flagsPart}]` : `[button ${text}]`) + suffix(node, hidden);
  }
  if (role === 'img')
    return name ? `![${name}]` + suffix(node, true) : '';
  if (controls.has(role) || !flat.has(role) || name) {
    // Form controls and any other role: [role "name" flags: value] ref.
    let head = role + (name ? ' ' + JSON.stringify(name) : '');
    const flagsPart = flagText(node);
    if (flagsPart)
      head += ' ' + flagsPart;
    if (node.props.placeholder && node.props.placeholder !== name)
      head += ` placeholder=${JSON.stringify(node.props.placeholder)}`;
    // With a placeholder, the daemon writes the value as a text child.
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

/**
 * @param {string} yaml aria snapshot as the daemon writes it
 * @param {{ url?: string, onSite?: (matched: boolean, rendered: boolean) => void }} [options] the page URL selects a compact per-site view
 * from sites.js, if one matches; `onSite` learns whether one matched and whether it rendered the page
 * @returns {string} Markdown
 */
function snapshotToMarkdown(yaml, { url, onSite } = {}) {
  // The page's WebMCP tool listing comes first, followed by a blank line: keep it as the daemon wrote it.
  if (yaml.startsWith('- webmcp tools')) {
    const end = yaml.indexOf('\n\n');
    return end < 0 ? yaml : yaml.slice(0, end + 2) + snapshotToMarkdown(yaml.slice(end + 2), { url, onSite });
  }
  const nodes = parse(yaml);
  /** @type {URL | undefined} */
  let page;
  try {
    page = url ? new URL(url) : undefined;
  } catch {}
  const site = page && sites.find(s => s.match(/** @type {URL} */ (page)));
  const compact = site?.render(nodes);
  onSite?.(!!site, !!compact);
  if (compact)
    return compact;
  return childLines(filter(nodes)).map(l => l.replace(/[ \t]+$/, '')).join('\n').replace(/\n{3,}/g, '\n\n');
}

module.exports = { snapshotToMarkdown, parse };
