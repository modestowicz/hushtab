// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseSite, loadSites, matchUrl, siteFor, builtinDir } = require('../lib/sites');
const { snapshotToMarkdown, keepView } = require('../lib/snapshot-md');

const fixture = (/** @type {string} */ name) => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf-8'));

const valid = `---
match: https://b.example/*
---
# B item lookup

## Steps
1. open https://b.example/?q={input}
2. fill [searchbox "Search products"] {input}
3. click [button "Go"]
4. select [combobox "Size"] XL
5. press Enter
6. wait [region "Results"]

## Keep
- [searchbox "Search products": old value] e5
- [region "Results"]

## Drop
- [button]
`;

test('parseSite: a valid file', () => {
  const site = parseSite(valid, '/x/b-item.md');
  assert.strictEqual(site.name, 'b-item');
  assert.strictEqual(site.title, 'B item lookup');
  assert.strictEqual(site.match, 'https://b.example/*');
  assert.deepStrictEqual(site.steps.map(s => [s.op, s.element?.role, s.element?.name, s.arg, s.line]), [
    ['open', undefined, undefined, 'https://b.example/?q={input}', 7],
    ['fill', 'searchbox', 'Search products', '{input}', 8],
    ['click', 'button', 'Go', undefined, 9],
    ['select', 'combobox', 'Size', 'XL', 10],
    ['press', undefined, undefined, 'Enter', 11],
    ['wait', 'region', 'Results', undefined, 12],
  ]);
  // Flags, values and refs copied from a snapshot line are ignored.
  assert.deepStrictEqual(site.keep.map(k => [k.role, k.name]), [['searchbox', 'Search products'], ['region', 'Results']]);
  assert.deepStrictEqual(site.drop.map(k => [k.role, k.name]), [['button', undefined]]);
  // Without frontmatter and steps: a view for `run` only.
  assert.deepStrictEqual(parseSite('# T\n## Keep\n- [main]\n', 'v.md').match, undefined);
  assert.strictEqual(parseSite('# T\n## Keep\n- [main]\n', 'v.md').images, undefined);
  assert.strictEqual(parseSite('---\nimages: on\nmatch: x\n---\n# T\n## Keep\n- [main]\n', 'v.md').images, true);
});

test('parseSite: every error names the file and line', () => {
  const bad = (/** @type {string} */ source, /** @type {RegExp} */ error) => assert.throws(() => parseSite(source, 'f.md'), error, source);
  bad('---\nmatch: x\n', /^Error: f\.md:1: frontmatter is not closed/);
  bad('---\nurl: x\n---\n# T\n## Keep\n- [main]', /^Error: f\.md:2: the frontmatter takes only/);
  bad('---\nmatch: x\nimages: yes\n---\n# T\n## Keep\n- [main]', /^Error: f\.md:3: images takes only on/);
  bad('Hello\n# T', /^Error: f\.md:1: expected the `# Title` heading/);
  bad('# T\nsome text', /^Error: f\.md:2: expected ## Steps or ## Keep/);
  bad('# T\n## Notes', /^Error: f\.md:2: unknown section "## Notes"/);
  bad('# T\n## Keep\n- [main]\n## Steps', /^Error: f\.md:4: ## Steps again or out of order/);
  bad('# T\n## Keep\n- [main]\n## Keep', /^Error: f\.md:4: ## Keep again or out of order/);
  bad('# T\n## Steps\n1. hover [link]', /^Error: f\.md:3: expected a step/);
  bad('# T\n## Steps\nopen https://x', /^Error: f\.md:3: expected a step/);
  bad('# T\n## Steps\n1. click link "Go"', /^Error: f\.md:3: click needs an element/);
  bad('# T\n## Steps\n1. click [link "Go]', /^Error: f\.md:3: click needs an element/);
  bad('# T\n## Steps\n1. click [link "Go"] now', /^Error: f\.md:3: click takes only an element, not "now"/);
  bad('# T\n## Steps\n1. fill [textbox "Q"]', /^Error: f\.md:3: fill needs a value/);
  bad('# T\n## Steps\n1. open', /^Error: f\.md:3: open needs a URL/);
  bad('# T\n## Keep\n- main', /^Error: f\.md:3: expected an element line/);
  bad('# T\n## Keep\n[main]', /^Error: f\.md:3: expected an element line/);
  bad('# T\n## Steps\n1. press Enter\n', /^Error: f\.md:\d+: missing ## Keep/);
  bad('', /^Error: f\.md:\d+: missing the `# Title` heading/);
});

test('matchUrl: * is any run of characters, the whole URL must match', () => {
  assert.ok(matchUrl('https://www.ecosia.org/search?*', 'https://www.ecosia.org/search?q=a.b'));
  assert.ok(!matchUrl('https://www.ecosia.org/search?*', 'https://www.ecosia.org/images?q=x'));
  assert.ok(!matchUrl('https://www.ecosia.org/search?*', 'https://www.ecosia.org/search'));
  assert.ok(!matchUrl('https://b.example/*', 'https://evil.example/?https://b.example/'));
  assert.ok(!matchUrl('https://b.example/a.b', 'https://b.example/aXb'), 'a dot is a dot');
  assert.ok(matchUrl('https://*.example/*', 'https://shop.example/x'));
});

test('loadSites: a user file overrides a built-in one, an invalid file is skipped and reported', t => {
  const user = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-sites-'));
  t.after(() => fs.rmSync(user, { recursive: true, force: true }));
  fs.writeFileSync(path.join(user, 'ecosia.md'), '---\nmatch: https://www.ecosia.org/*\n---\n# My Ecosia\n## Keep\n- [main]\n');
  fs.writeFileSync(path.join(user, 'broken.md'), '# Broken\n## Keep\n- nope\n');
  fs.writeFileSync(path.join(user, 'notes.txt'), 'not a site');
  const { sites, errors } = loadSites([user, builtinDir]);
  assert.deepStrictEqual(sites.map(s => [s.name, s.title]), [['ecosia', 'My Ecosia'], ['ecosia-images', 'Ecosia images']]);
  assert.deepStrictEqual(errors, [`${path.join(user, 'broken.md')}:3: expected an element line \`- [role "name"]\` or \`- [role]\``]);
  assert.strictEqual(siteFor(sites, 'https://www.ecosia.org/search?q=x')?.title, 'My Ecosia', 'user files match first');
  assert.strictEqual(siteFor(loadSites([builtinDir]).sites, 'https://www.ecosia.org/search?q=x')?.title, 'Ecosia search');
  assert.deepStrictEqual(loadSites([path.join(user, 'missing')]), { sites: [], errors: [] });
});

test('keepView: kept elements in page order, block headers cut, Drop removed, undefined when none is on the page', () => {
  const site = parseSite(valid, 'b-item.md');
  const tree = [
    { role: 'banner', ref: 'e1', children: [{ role: 'link', name: 'Home', ref: 'e2', url: '/' }] },
    { role: 'searchbox', name: 'Search products', ref: 'e5', text: 'shoes' },
    { role: 'region', name: 'Results', ref: 'e6', children: [
      { role: 'button', name: 'Share', ref: 'e7' },
      { role: 'link', name: 'Red shoes', ref: 'e8', url: '/p/1' },
      { role: 'paragraph', children: [{ role: 'link', name: 'Ad', ref: 'e9', url: 'https://ad.doubleclick.net/x' }] },
    ] },
  ];
  assert.strictEqual(keepView(tree, site), '(B item lookup view; `snapshot --full` shows the whole page)\n[searchbox "Search products": shoes] e5\n[Red shoes](/p/1) e8');
  assert.strictEqual(keepView([tree[0]], site), undefined);
  // Only the kept region's images are found and get URLs.
  const withImages = [{ role: 'img', name: 'Logo', ref: 'e3' }, { ...tree[2], children: [...tree[2].children, { role: 'img', name: 'Red shoes photo', ref: 'e10' }] }];
  /** @type {string[]} */
  const found = [];
  keepView(withImages, site, { found });
  assert.deepStrictEqual(found, ['e10']);
  assert.match(/** @type {string} */ (keepView(withImages, site, { images: { e10: { url: 'https://b.example/1.jpg', width: 600, height: 400 } } })), /\[Red shoes\]\(\/p\/1\) e8 !\[Red shoes photo\]\(https:\/\/b\.example\/1\.jpg\) 600x400 e10$/);
  // Not inside iframes (ads); a childless kept block and a clickable one keep their header line and ref.
  assert.strictEqual(keepView([{ role: 'iframe', ref: 'e1', children: [{ role: 'region', name: 'Results', ref: 'e2', children: [{ role: 'link', name: 'Ad', ref: 'e3', url: '/ad' }] }] }], site), undefined);
  const card = parseSite('# Cards\n## Keep\n- [article]\n- [row "Total: 42"]\n', 'c.md');
  assert.strictEqual(keepView([
    { role: 'article', name: 'Card', ref: 'e1', cursor: 'pointer', children: [{ role: 'paragraph', text: 'Body' }] },
    { role: 'row', name: 'Total: 42', ref: 'e2' },
  ], card), '(Cards view; `snapshot --full` shows the whole page)\n[article] e1\nBody\n[row "Total: 42"] e2');
});

test('ecosia site file: within 5% of the old JS parser, the same 10 result URLs with refs, search box and Next', () => {
  const site = /** @type {import('../lib/sites').Site} */ (loadSites([builtinDir]).sites.find(s => s.name === 'ecosia'));
  const tree = fixture('ecosia-search');
  const out = /** @type {string} */ (keepView(tree, site));
  // 3117: the JS parser's output on this fixture (phase 10 baseline).
  assert.ok(out.length <= 3117 * 1.05, String(out.length));
  const links = (/** @type {string} */ text) => [...text.matchAll(/\]\((https:\/\/[^)]+)\) ((?:f\d+)?e\d+)/g)].map(m => m[1]);
  const urls = links(out);
  assert.strictEqual(urls.length, 10);
  assert.strictEqual(new Set(urls).size, 10);
  assert.deepStrictEqual(urls, links(snapshotToMarkdown(tree)).filter(u => urls.includes(u)), 'in page order');
  assert.match(out, /^\(Ecosia search view; `snapshot --full` shows the whole page\)\n\[combobox "Search the web": best hiking trails near Kraków\] f3e18\n/);
  assert.match(out, /\n\[Next\]\(\/search\?q=best%20hiking%20trails%20near%20Krak%C3%B3w&p=1\) f3e534$/);
  assert.doesNotMatch(out, /syndicatedsearch|\[button/);
  assert.strictEqual(keepView([{ role: 'heading', name: 'Just a moment...', level: 1, ref: 'e1' }], site), undefined, 'a bot check page is pending');
});

test('ecosia-images site file: opens the images page and waits for results', () => {
  const site = /** @type {import('../lib/sites').Site} */ (loadSites([builtinDir]).sites.find(s => s.name === 'ecosia-images'));
  assert.strictEqual(site.match, 'https://www.ecosia.org/images?*');
  assert.deepStrictEqual(site.steps.map(s => [s.op, s.arg ?? s.element?.role]), [['open', 'https://www.ecosia.org/images?q={input}'], ['wait', 'article']]);
  assert.strictEqual(siteFor(loadSites([builtinDir]).sites, 'https://www.ecosia.org/images?q=x')?.name, 'ecosia-images');
});
