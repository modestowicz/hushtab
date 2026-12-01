// @ts-check
'use strict';

/**
 * Site files: one Markdown file per site, with a view (Keep) and an optional recipe (Steps). See sites/ecosia.md.
 * Built-in files ship in sites/; user files in ~/.config/hushtab/sites/ override built-in ones of the same name.
 */

const fs = require('fs');
const os = require('os');
const path = require('path');

/** @typedef {{ role: string, name?: string, text: string }} Element `text` is the element as written in the file */
/** @typedef {{ op: string, element?: Element, arg?: string, line: number }} Step */
/** @typedef {{ name: string, title: string, match?: string, images?: boolean, steps: Step[], keep: Element[], drop: Element[], file: string }} Site */

const builtinDir = path.join(__dirname, '..', 'sites');
const userDir = path.join(os.homedir(), '.config', 'hushtab', 'sites');

/** Which steps take an element, and whether they take a text argument after it (or instead of it). */
const stepSpec = /** @type {Record<string, { element: boolean, arg: boolean }>} */ ({
  open: { element: false, arg: true },
  fill: { element: true, arg: true },
  click: { element: true, arg: false },
  select: { element: true, arg: true },
  press: { element: false, arg: true },
  wait: { element: true, arg: false },
});

/**
 * `[role "name" ...]` at the start of `s`, in the snapshot notation; flags and values after the name are ignored.
 * @param {string} s
 * @returns {{ element: Element, rest: string } | undefined}
 */
function parseElement(s) {
  const m = s.match(/^\[([a-zA-Z]+)(?: ("(?:[^"\\]|\\.)*"))?(?:[ :][^\]]*)?\]/);
  // A quote right after the role that is not a whole JSON string is a broken name, not a value.
  if (!m || (m[2] === undefined && /^\[[a-zA-Z]+ "/.test(m[0])))
    return;
  let name;
  try {
    name = m[2] === undefined ? undefined : JSON.parse(m[2]);
  } catch {
    return;
  }
  return { element: { role: m[1], ...name === undefined ? {} : { name }, text: m[0] }, rest: s.slice(m[0].length).trim() };
}

/**
 * Parses a site file. Throws `<file>:<line>: <problem>` on anything outside the format.
 * @param {string} source @param {string} file
 * @returns {Site}
 */
function parseSite(source, file) {
  const lines = source.split(/\r?\n/);
  const fail = (/** @type {number} */ i, /** @type {string} */ problem) => { throw new Error(`${file}:${i + 1}: ${problem}`); };
  /** @type {Site} */
  const site = { name: path.basename(file, '.md'), title: '', steps: [], keep: [], drop: [], file };
  let i = 0;
  if (lines[0] === '---') {
    for (i = 1; lines[i] !== '---'; i++) {
      if (i >= lines.length)
        fail(0, 'frontmatter is not closed with ---');
      if (!lines[i].trim())
        continue;
      const m = lines[i].match(/^(match|images):\s*(\S+)\s*$/);
      if (!m)
        fail(i, 'the frontmatter takes only `match: <url pattern>` and `images: on`');
      const [, key, value] = /** @type {RegExpMatchArray} */ (m);
      if (key === 'match')
        site.match = value;
      else if (value === 'on')
        site.images = true;
      else
        fail(i, 'images takes only on');
    }
    i++;
  }
  const order = ['start', 'title', 'steps', 'keep', 'drop'];
  let section = 'start';
  for (; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line)
      continue;
    if (section === 'start') {
      if (!/^# \S/.test(line))
        fail(i, 'expected the `# Title` heading');
      site.title = line.slice(2).trim();
      section = 'title';
    } else if (line.startsWith('#')) {
      const s = { '## Steps': 'steps', '## Keep': 'keep', '## Drop': 'drop' }[line];
      if (!s)
        fail(i, `unknown section ${JSON.stringify(line)}: use ## Steps, ## Keep and ## Drop`);
      if (order.indexOf(/** @type {string} */ (s)) <= order.indexOf(section))
        fail(i, `${line} again or out of order: ## Steps, ## Keep and ## Drop come in this order, each once`);
      section = /** @type {string} */ (s);
    } else if (section === 'steps') {
      const m = line.match(/^\d+\.\s+(\w+)\s*(.*)$/);
      if (!m || !Object.hasOwn(stepSpec, m[1]))
        fail(i, `expected a step \`<n>. ${Object.keys(stepSpec).join('|')} ...\``);
      const [, op, rest] = /** @type {RegExpMatchArray} */ (m);
      const spec = stepSpec[op];
      /** @type {Step} */
      const step = { op, line: i + 1 };
      let arg = rest.trim();
      if (spec.element) {
        const parsed = parseElement(arg);
        if (!parsed)
          fail(i, `${op} needs an element: [role "name"] or [role]`);
        step.element = parsed?.element;
        arg = parsed?.rest ?? '';
      }
      if (spec.arg && !arg)
        fail(i, `${op} needs ${op === 'open' ? 'a URL' : op === 'press' ? 'a key' : 'a value'}`);
      if (!spec.arg && arg)
        fail(i, `${op} takes only an element, not ${JSON.stringify(arg)}`);
      if (arg)
        step.arg = arg;
      site.steps.push(step);
    } else if (section === 'keep' || section === 'drop') {
      const parsed = line.startsWith('- ') ? parseElement(line.slice(2).trim()) : undefined;
      if (!parsed)
        fail(i, 'expected an element line `- [role "name"]` or `- [role]`');
      site[section].push(/** @type {NonNullable<typeof parsed>} */ (parsed).element);
    } else {
      fail(i, 'expected ## Steps or ## Keep after the heading');
    }
  }
  if (section === 'start')
    fail(i - 1, 'missing the `# Title` heading');
  if (!site.keep.length)
    fail(i - 1, 'missing ## Keep with at least one element');
  return site;
}

/**
 * The site files: user ones first, then built-in ones not overridden. An invalid file is skipped and reported.
 * @param {string[]} [dirs] directories in priority order
 * @returns {{ sites: Site[], errors: string[] }}
 */
function loadSites(dirs = [userDir, builtinDir]) {
  /** @type {Map<string, Site>} */
  const byName = new Map();
  /** @type {string[]} */
  const errors = [];
  for (const dir of dirs) {
    let names;
    try {
      names = fs.readdirSync(dir).filter(f => f.endsWith('.md')).sort();
    } catch {
      continue;
    }
    for (const f of names) {
      const name = path.basename(f, '.md');
      if (byName.has(name))
        continue;
      const file = path.join(dir, f);
      try {
        byName.set(name, parseSite(fs.readFileSync(file, 'utf-8'), file));
      } catch (e) {
        errors.push(e.message);
      }
    }
  }
  return { sites: [...byName.values()], errors };
}

/** Whether `url` matches the pattern as a whole; `*` is any run of characters. @param {string} pattern @param {string} url */
const matchUrl = (pattern, url) => new RegExp('^' + pattern.split('*').map(p => p.replace(/[.+?^${}()|[\]\\]/g, '\\$&')).join('.*') + '$').test(url);

/** The first site whose `match` fits the URL. @param {Site[]} sites @param {string | undefined} url */
const siteFor = (sites, url) => url ? sites.find(s => s.match && matchUrl(s.match, url)) : undefined;

/** @param {Element} element @param {{ role: string, name?: string }} node */
const isElement = (element, node) => node.role === element.role && (element.name === undefined || node.name === element.name);

module.exports = { parseSite, parseElement, loadSites, matchUrl, siteFor, isElement, builtinDir, userDir };
