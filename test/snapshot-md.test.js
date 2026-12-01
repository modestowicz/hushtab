// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { snapshotToMarkdown, toNodes } = require('../lib/snapshot-md');

const md = (/** @type {any[]} */ ...nodes) => snapshotToMarkdown(nodes);
/** @param {string} name */
const fixture = name => JSON.parse(fs.readFileSync(path.join(__dirname, 'fixtures', `${name}.json`), 'utf-8'));

/** Nodes the Markdown may drop: no name, no text and nothing else inside, or images without alt. @param {any} node @returns {boolean} */
const droppable = node => !node.name && !node.text && node.attrs.cursor !== 'pointer' && node.children.every(droppable);
const adUrl = /^https:\/\/([\w.-]+\.)?(syndicatedsearch\.goog|googleadservices\.com|adssettings\.google\.com|doubleclick\.net|google\.com\/aclk)[/?]/;
// Rule 3 of the filters, written out again so the test does not reuse the code under test.
const actionable = (/** @type {any} */ n) => !!n.name || n.attrs.cursor === 'pointer' ||
  /^(link|button|heading|iframe|tab|menuitem(checkbox|radio)?|treeitem|textbox|searchbox|checkbox|radio|combobox|option|slider|spinbutton|switch|cell|gridcell|columnheader|rowheader)$/.test(n.role);
/** @param {any} node @returns {string[]} */
const urls = node => node.role === 'link' ? [node.props.url] : node.children.flatMap(urls);

// Fixtures: page trees of httpbin.org/forms/post (filled in), Wikipedia "Markdown" and "List of countries by population (United Nations)",
// and Ecosia results for "best hiking trails near Kraków", with Google ad iframes. Converted from the YAML snapshots of the Playwright CLI.
for (const name of ['form', 'article', 'table', 'ecosia-search']) {
  test(`fixture ${name}: keeps refs of interactive elements and is at least 30% smaller than the YAML`, () => {
    const tree = fixture(name);
    const out = snapshotToMarkdown(tree);
    const yamlSize = { form: 1717, article: 148363, table: 269618, 'ecosia-search': 35176 }[name] ?? 0;
    const words = new Set(out.match(/\w+/g));
    /** @type {string[]} */
    const lost = [];
    const walk = (/** @type {any[]} */ nodes) => nodes.forEach(n => {
      const ad = urls(n).length && urls(n).every(u => adUrl.test(u));
      // A repeated link is gone when its twin with the same URL is printed.
      const twin = n.role === 'link' && out.includes(`](${n.props.url})`);
      if (ad || twin)
        return;
      if (n.ref && actionable(n) && !words.has(n.ref) && !droppable(n))
        lost.push(n.ref);
      walk(n.children);
    });
    walk(toNodes(tree));
    assert.deepStrictEqual(lost, []);
    assert.ok(out.length <= yamlSize * 0.7, `${out.length} vs ${yamlSize}`);
    assert.doesNotMatch(out, /\[ref=|\[cursor=pointer\]|\[active\]|\/url:/);
  });
}

test('ecosia fixture: no ads, each organic result once, at most half the size before the filters', () => {
  const out = snapshotToMarkdown(fixture('ecosia-search'));
  assert.doesNotMatch(out, /syndicatedsearch\.goog|adssettings/);
  for (const url of ['https://www.getyourguide.com/explorer/krakow-ttd40/hikes-in-krakow/', 'https://www.komoot.com/guide/2633747/hiking-around-krakow',
    'https://www.explore-share.com/hiking-trips/poland/krakow/', 'https://www.wikiloc.com/trails/hiking/poland/lesser-poland-voivodeship/krakow',
    'https://www.alltrails.com/poland/lesser-poland-malopolskie/krakow', 'https://www.reddit.com/r/hiking/comments/1wbgq2d/hidden_gems_for_hiking_near_krak%C3%B3w/',
    'https://www.bunchofbackpackers.com/day-hikes-tatra-mountains-poland/', 'https://overhere.eu/blog/not-so-obvious-must-see-when-youre-in-cracow/',
    'https://visitmalopolska.pl/en_GB/wedrujac', 'https://www.tripadvisor.com/Attractions-g274772-Activities-c61-t87-Krakow_Lesser_Poland_Province_Southern_Poland.html'])
    assert.strictEqual(out.split(`](${url})`).length - 1, 1, url);
  // 22041 characters before the filters.
  assert.ok(out.length <= 22041 * 0.5, String(out.length));
});

test('filters: ad iframes, mixed iframes, repeated links, clickable containers', () => {
  assert.strictEqual(md(
    {"role":"iframe","ref":"e1","children":[{"role":"link","name":"Ad","ref":"f1e1","url":"https://syndicatedsearch.goog/aclk?x=1"},{"role":"link","ref":"f1e2","url":"https://www.google.com/aclk?y=2"}]},
    {"role":"button","name":"Go","ref":"e2"},
  ), '[button Go] e2');
  assert.strictEqual(md(
    {"role":"iframe","ref":"e1","children":[{"role":"link","name":"Ad","ref":"f1e1","url":"https://adssettings.google.com/why"},{"role":"link","name":"Home","ref":"f1e2","url":"https://example.com/"}]},
  ), '> iframe e1\n> [Ad](https://adssettings.google.com/why) f1e1 [Home](https://example.com/) f1e2');
  assert.strictEqual(md(
    {"role":"generic","ref":"e1","children":[{"role":"link","name":"https://example.com › docs","ref":"e2","url":"https://example.com/docs"}]},
    {"role":"link","ref":"e3","url":"https://example.com/docs","children":[{"role":"heading","name":"Docs","level":2,"ref":"e4"}]},
  ), '[Docs](https://example.com/docs) e3 e4');
  assert.strictEqual(md(
    {"role":"generic","cursor":"pointer","ref":"e1","children":["Open"]},
    {"role":"generic","ref":"e2","text":"Plain"},
  ), 'Open e1 Plain');
  assert.strictEqual(md({"role":"tab","ref":"e1","children":[{"role":"img","ref":"e2"}]}), '[tab] e1');
  assert.strictEqual(md(
    {"role":"button","ref":"e1","children":[{"role":"paragraph","children":[{"role":"link","name":"https://a.b › c","ref":"e2","url":"https://a.b/c"},{"role":"link","name":"C","ref":"e3","url":"https://a.b/c"}]}]},
  ), '[button C] e1 e3');
});

test('headings, links, buttons and images', () => {
  assert.strictEqual(md(
    {"role":"heading","name":"Title","level":2,"ref":"e1"},
    {"role":"link","name":"Docs","cursor":"pointer","ref":"e2","url":"https://example.com/docs"},
    {"role":"link","name":"https://example.com","ref":"e3","url":"https://example.com"},
    {"role":"button","name":"Save","cursor":"pointer","ref":"e4"},
    {"role":"img","name":"Logo","ref":"e5"},
    {"role":"img","ref":"e6"},
  ), '## Title e1\n[Docs](https://example.com/docs) e2 [https://example.com] e3 [button Save] e4 ![Logo] e5');
});

test('images: URL and size from the map, refs found in page order, output without the map unchanged', () => {
  const tree = [
    {"role":"img","name":"Shoe","ref":"e1"},
    {"role":"img","name":"Logo","ref":"e2"},
    {"role":"img","name":"Gone","ref":"e3"},
    {"role":"link","name":"Trail shoe","ref":"e4","url":"/p/1","children":[{"role":"img","name":"Trail shoe photo","ref":"e5"}]},
    {"role":"button","ref":"e6","children":[{"role":"paragraph","children":["Buy"]},{"role":"img","name":"Cart","ref":"e7"}]},
  ];
  const images = { e1: { url: 'https://a.b/shoe.jpg', width: 1200, height: 800 }, e2: { url: 'https://a.b/logo.svg' }, e5: { url: 'https://a.b/t.jpg', width: 330, height: 220 }, e7: { url: 'https://a.b/c.png', width: 16, height: 16 } };
  /** @type {string[]} */
  const found = [];
  assert.strictEqual(snapshotToMarkdown(tree, { found }), '![Shoe] e1 ![Logo] e2 ![Gone] e3 [Trail shoe](/p/1) e4 e5 [button Buy Cart] e6 e7');
  assert.deepStrictEqual(found, ['e1', 'e2', 'e3', 'e5', 'e7']);
  assert.strictEqual(snapshotToMarkdown(tree, { images }),
    '![Shoe](https://a.b/shoe.jpg) 1200x800 e1 ![Logo](https://a.b/logo.svg) e2 ![Gone] e3 [Trail shoe](/p/1) e4 e5 ![Trail shoe photo](https://a.b/t.jpg) 330x220 ' +
    '[button Buy Cart] e6 e7 ![Cart](https://a.b/c.png) 16x16');
});

test('images: an empty link or button is looked up as an image, its image follows without a ref', () => {
  const tree = [
    {"role":"img","name":"Shoe","ref":"e1"},
    {"role":"link","ref":"e2","url":"/p/1"},
    {"role":"link","ref":"e3","url":"/p/2"},
    {"role":"link","ref":"e4","url":"/p/3"},
    {"role":"button","ref":"e5"},
    {"role":"link","name":"Boots","ref":"e6","url":"/p/4"},
    {"role":"img","name":"Logo","ref":"e7"},
  ];
  const images = { e2: { url: 'https://a.b/1.jpg', width: 600, height: 600 }, e3: { url: 'https://a.b/2.jpg' }, e5: { url: 'https://a.b/5.jpg', width: 40, height: 40 } };
  /** @type {string[]} */
  const found = [];
  const plain = '![Shoe] e1 [](/p/1) e2 [](/p/2) e3 [](/p/3) e4 [button ] e5 [Boots](/p/4) e6 ![Logo] e7';
  assert.strictEqual(snapshotToMarkdown(tree), plain);
  assert.strictEqual(snapshotToMarkdown(tree, { found }), plain);
  assert.deepStrictEqual(found, ['e1', 'e7', 'e2', 'e3', 'e4', 'e5'], 'images first, then empty links, each in page order');
  assert.strictEqual(snapshotToMarkdown(tree, { images }),
    '![Shoe] e1 [](/p/1) e2 ![](https://a.b/1.jpg) 600x600 [](/p/2) e3 ![](https://a.b/2.jpg) [](/p/3) e4 [button ] e5 ![](https://a.b/5.jpg) 40x40 [Boots](/p/4) e6 ![Logo] e7');
});

test('form controls with values and flags, focus mark', () => {
  assert.strictEqual(md(
    {"role":"textbox","name":"Name","active":true,"ref":"e1","text":"Ada"},
    {"role":"checkbox","name":"Agree","checked":true,"ref":"e2"},
    {"role":"button","name":"Menu","expanded":true,"ref":"e3"},
    {"role":"radio","name":"Off","disabled":true,"ref":"e4"},
  ), '[textbox "Name": Ada] e1 *focused* [checkbox "Agree" checked] e2 [button "Menu" expanded] e3 [radio "Off" disabled] e4');
});

test('unnamed containers are flattened, clickable ones keep their refs on the first line', () => {
  assert.strictEqual(md(
    {"role":"generic","cursor":"pointer","ref":"e1","children":[{"role":"paragraph","ref":"e2","children":["Hello:",{"role":"link","name":"World","ref":"e3","url":"/w"}]},{"role":"generic","cursor":"pointer","ref":"e4"}]},
    {"role":"navigation","name":"Site","ref":"e5","children":["x"]},
  ), 'Hello: [World](/w) e3 e1\n[generic] e4\n[navigation "Site"] e5\nx');
});

test('nested lists', () => {
  assert.strictEqual(md(
    {"role":"list","ref":"e1","children":[{"role":"listitem","ref":"e2","text":"One"},{"role":"listitem","ref":"e3","children":["Two",{"role":"list","ref":"e4","children":[{"role":"listitem","ref":"e5","text":"Three"}]}]}]},
  ), '- One\n- Two\n  - Three');
});

test('tables: Markdown when regular, list items otherwise', () => {
  assert.strictEqual(md(
    {"role":"table","ref":"e1","children":[{"role":"rowgroup","ref":"e2","children":[{"role":"row","ref":"e3","children":[{"role":"columnheader","name":"A","ref":"e4"},{"role":"columnheader","name":"B|C","ref":"e5"}]},{"role":"row","ref":"e6","children":[{"role":"cell","name":"1","ref":"e7"},{"role":"cell","ref":"e8","children":[{"role":"link","name":"x","ref":"e9","url":"/x"}]}]}]}]},
  ), '[table]\n| A e4 | B\\|C e5 |\n| --- | --- |\n| 1 e7 | [x](/x) e9 e8 |');
  assert.strictEqual(md(
    {"role":"table","ref":"e1","children":[{"role":"row","ref":"e2","children":[{"role":"cell","name":"A","ref":"e3"},{"role":"cell","name":"B","ref":"e4"}]},{"role":"row","ref":"e5","children":[{"role":"cell","name":"C","ref":"e6"}]}]},
  ), '[table]\n- A e3 | B e4\n- C e6');
});

test('iframes become block quotes and keep frame refs', () => {
  assert.strictEqual(md({"role":"iframe","ref":"e1","children":[{"role":"button","name":"Inner","ref":"f1e2"}]}), '> iframe e1\n> [button Inner] f1e2');
});

test('names with colons keep them, text whitespace is squashed', () => {
  assert.strictEqual(md(
    {"role":"button","name":"a: b","ref":"e1"},
    {"role":"paragraph","ref":"e2","text":"x\ty #1"},
  ), '[button a: b] e1\nx y #1');
});

test('review regressions: empty clickables, block links, placeholders', () => {
  assert.strictEqual(md(
    {"role":"generic","cursor":"pointer","ref":"e1"},
    {"role":"generic","ref":"e2"},
  ), '[generic] e1');
  assert.strictEqual(md(
    {"role":"link","ref":"e2","url":"/x","children":[{"role":"heading","name":"T","level":2,"ref":"e3"}]},
  ), '[T](/x) e2 e3');
  // ariaSnapshotJSON puts the value of a box with a placeholder in `text`.
  assert.strictEqual(md({"role":"textbox","name":"Name","ref":"e1","placeholder":"Your name","text":"Ada"}), '[textbox "Name" placeholder="Your name": Ada] e1');
});

test('main-first: only main and the landmarks left out, on article and table; whole page without main (form)', () => {
  for (const name of ['article', 'table']) {
    const full = snapshotToMarkdown(fixture(name));
    const out = snapshotToMarkdown(fixture(name), { main: true });
    const lines = out.split('\n');
    assert.match(lines.at(-1) ?? '', /^\(not shown: \[banner\] f\de4 \[navigation "Contents"\] f\de42 \[contentinfo\] f\de\d+; `snapshot <ref>` shows one, `snapshot --full` the whole page\)$/);
    assert.ok(out.length < full.length, name);
    assert.ok(!out.includes('[search]'), `${name}: the header search box is cut`);
    assert.ok(full.includes(lines[0]), `${name}: main renders as in the full page`);
  }
  assert.strictEqual(snapshotToMarkdown(fixture('form'), { main: true }), snapshotToMarkdown(fixture('form')));
});

test('main-first: dialogs outside main stay, two mains or an empty main print the whole page', () => {
  const page = (/** @type {any[]} */ ...body) => [{ role: 'generic', children: body }];
  const nav = { role: 'navigation', name: 'Primary', ref: 'e2', children: [{ role: 'link', name: 'Home', ref: 'e3', url: '/' }] };
  const main = { role: 'main', ref: 'e4', children: [{ role: 'heading', name: 'Title', level: 1, ref: 'e5' }] };
  const dialog = { role: 'dialog', name: 'Cookies', ref: 'e6', children: [{ role: 'button', name: 'OK', ref: 'e7' }] };
  assert.strictEqual(snapshotToMarkdown(page(nav, main, dialog), { main: true }),
    '# Title e5\n[dialog "Cookies"] e6\n[button OK] e7\n(not shown: [navigation "Primary"] e2; `snapshot <ref>` shows one, `snapshot --full` the whole page)');
  assert.strictEqual(snapshotToMarkdown(page(nav, main, main), { main: true }), snapshotToMarkdown(page(nav, main, main)));
  const empty = { role: 'main', ref: 'e4', children: [] };
  assert.strictEqual(snapshotToMarkdown(page(nav, empty), { main: true }), snapshotToMarkdown(page(nav, empty)));
  const adOnly = { role: 'main', ref: 'e4', children: [{ role: 'link', name: 'Ad', ref: 'e8', url: 'https://ad.doubleclick.net/x' }] };
  assert.strictEqual(snapshotToMarkdown(page(nav, adOnly), { main: true }), snapshotToMarkdown(page(nav, adOnly)), 'main empty after the ad filter');
  const body = { role: 'generic', children: [{ role: 'paragraph', children: ['The real article body, longer than the title'] }] };
  assert.strictEqual(snapshotToMarkdown(page(nav, main, body), { main: true }), snapshotToMarkdown(page(nav, main, body)), 'more text outside main');
  const header = { role: 'generic', children: [nav] };
  assert.match(snapshotToMarkdown(page(header, main), { main: true }), /\(not shown: \[navigation "Primary"\] e2;/, 'a landmark inside a wrapper is listed');
});
