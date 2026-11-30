// @ts-check
'use strict';

// Live check of the browser actions against Google Chrome. Needs Chrome and a display (Xvfb on Linux without one).
// Run: HUSHTAB_E2E=1 node --test test/e2e/browser.test.js
// The CLI test starts a local server in a temporary home; with HUSHTAB_URL and HUSHTAB_TOKEN set, it uses that server instead.
// Against a server in a container, also set HUSHTAB_E2E_HOST for the CLI test (see fixtureServer).
// Chrome's sandbox needs user namespaces; without them also set HUSHTAB_NO_SANDBOX=1.

const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');
const { launch } = require('../../lib/browser');

const home = `<title>Fixture</title><h1>Fixture</h1>
<a href="/two">Go two</a> <a href="/two" target="_blank">New tab</a>
<form action="/result"><input name="q" aria-label="Query"></form>
<select aria-label="Color" onchange="document.querySelector('#out').textContent = 'Picked ' + this.value"><option>red</option><option>blue</option></select>
<input aria-label="Keys" onkeydown="if (event.key === 'Escape') document.querySelector('#out').textContent = 'Escaped'">
<p id="out">Nothing</p>
<a href="/full.png"><img src="/thumb.png" alt="Pic"></a> <a href="/inline.png"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Inline"></a>`;

/**
 * Ref of the first node with this role and name.
 * @param {any} tree @param {string} role @param {string} name @returns {string}
 */
function ref(tree, role, name) {
  const found = (/** @type {any[]} */ nodes) => {
    for (const node of nodes ?? []) {
      if (typeof node !== 'object')
        continue;
      if (node.role === role && node.name === name)
        return node.ref;
      const inner = found(node.children);
      if (inner)
        return inner;
    }
  };
  const r = found(tree);
  assert.ok(r, `${role} "${name}" in ${JSON.stringify(tree)}`);
  return r;
}

const text = (/** @type {any} */ tree) => JSON.stringify(tree);

/**
 * Serves the fixture pages on a free port, on all interfaces when `host` is given.
 * @param {string} [host] the name a server in a container reaches this machine by, e.g. host.docker.internal
 * @returns {Promise<{ base: string, server: http.Server }>}
 */
async function fixtureServer(host) {
  const server = http.createServer((req, res) => {
    res.setHeader('content-type', 'text/html');
    if (req.url === '/consent')
      return res.end(`<title>Consent</title><main><h1>Article</h1></main>
<div role="dialog" aria-label="Cookies"><p>We use cookies</p><button>Accept all</button>
<button onclick="this.parentNode.remove(); document.querySelector('h1').textContent = 'Article, rejected'">Reject all</button></div>`);
    if (req.url === '/three')
      return res.end('<title>Three</title><h1>Page three</h1>');
    if (req.url === '/two')
      return res.end('<title>Two</title><h1>Page two</h1><a href="/three" target="_blank">Third tab</a>');
    if (req.url?.startsWith('/result'))
      return res.end(`<title>Result</title><main><h1>Result ${new URL(req.url, 'http://x').searchParams.get('q')}</h1></main><footer>Footer text</footer>`);
    res.end(home);
  });
  await new Promise(resolve => server.listen(0, host ? '0.0.0.0' : '127.0.0.1', () => resolve(undefined)));
  return { server, base: `http://${host ?? '127.0.0.1'}:${/** @type {import('net').AddressInfo} */ (server.address()).port}` };
}

test('browser actions work under Patchright', { skip: !process.env.HUSHTAB_E2E, timeout: 300_000 }, async t => {
  const { server, base } = await fixtureServer();
  const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-e2e-'));
  const browser = await launch(profile);
  t.after(async () => {
    await browser.close();
    server.close();
    fs.rmSync(profile, { recursive: true, force: true });
  });

  let page = await browser.open(base);
  assert.strictEqual(page.title, 'Fixture');
  assert.match(text(page.tree), /"name":"Fixture"/);

  page = await browser.click(ref(page.tree, 'link', 'Go two'));
  assert.strictEqual(page.url, `${base}/two`);
  page = await browser.back();
  assert.strictEqual(page.url, `${base}/`);

  page = await browser.fill(ref(page.tree, 'textbox', 'Query'), 'hello', true);
  assert.strictEqual(page.title, 'Result');
  assert.match(text(page.tree), /Result hello/);
  page = await browser.back();

  page = await browser.select(ref(page.tree, 'combobox', 'Color'), 'blue');
  assert.match(text(page.tree), /Picked blue/);

  page = await browser.fill(ref(page.tree, 'textbox', 'Keys'), '');
  page = await browser.press('Escape');
  assert.match(text(page.tree), /Escaped/);

  page = await browser.click(ref(page.tree, 'link', 'New tab'));
  assert.strictEqual(page.url, `${base}/two`, 'the new tab is followed');
  page = await browser.back();
  assert.strictEqual(page.url, `${base}/`, 'back closes the tab and returns to its opener');
  assert.match(page.message ?? '', /tab closed/);

  // A chain of tabs: each back returns to the tab that opened the current one.
  page = await browser.click(ref(page.tree, 'link', 'New tab'));
  page = await browser.click(ref(page.tree, 'link', 'Third tab'));
  assert.strictEqual(page.url, `${base}/three`);
  assert.strictEqual((await browser.back()).url, `${base}/two`);
  assert.strictEqual((await browser.back()).url, `${base}/`);

  await assert.rejects(browser.click('e1 >> css=body'), /invalid ref/);
  await assert.rejects(browser.open('file:///etc/passwd'), /not an http\(s\) URL/);

  await assert.rejects(browser.click('e999'), /ref e999 not found: run snapshot for current refs/);
  assert.strictEqual((await browser.snapshot()).url, `${base}/`);
  assert.match(text((await browser.snapshot()).tree), /"url":"\/full.png"/, 'the tree has the raw href');
  assert.deepStrictEqual(await browser.thumbs(), { thumbs: { '/full.png': `${base}/thumb.png` } }, 'keyed by the raw href; data: images are left out');
});

test('the hushtab CLI drives the browser through a server', { skip: !process.env.HUSHTAB_E2E, timeout: 300_000 }, async t => {
  const { server, base } = await fixtureServer(process.env.HUSHTAB_URL && process.env.HUSHTAB_E2E_HOST || undefined);
  const home = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-e2e-home-'));
  const cli = path.join(__dirname, '..', '..', 'bin', 'hushtab.js');
  /** @param {string[]} args @returns {Promise<string>} */
  const hushtab = (...args) => new Promise((resolve, reject) => execFile(process.execPath, [cli, ...args], { env: { ...process.env, HOME: home } },
    (e, stdout, stderr) => e ? reject(Object.assign(new Error(stderr || e.message), { code: e.code, stdout })) : resolve(stdout)));
  t.after(async () => {
    await hushtab('close').catch(() => {});
    server.close();
    fs.rmSync(home, { recursive: true, force: true });
  });
  /** @param {string} out @param {string} role @param {string} label */
  const refOf = (out, role, label) => {
    const m = out.match(new RegExp(`\\[${role} "?${label}"?[^\\]]*\\][^ \\n]* ((?:f\\d+)?e\\d+)`));
    assert.ok(m, `${role} ${label} in\n${out}`);
    return m[1];
  };

  let out = await hushtab('open', base);
  assert.match(out, new RegExp(`^### Page\\n- URL: ${base}/\\n- Title: Fixture\\n### Page content\\n# Fixture (?:f\\d+)?e\\d+`));
  out = await hushtab('find', 'go', 'two');
  assert.match(out, /### Page content\n\[Go two\]\(\/two\) (?:f\d+)?e\d+/);
  out = await hushtab('click', /** @type {string} */ (out.match(/\[Go two\]\(\/two\) ((?:f\d+)?e\d+)/)?.[1]));
  assert.match(out, /- Title: Two\n/);
  out = await hushtab('back');
  out = await hushtab('fill', refOf(out, 'textbox', 'Query'), 'hello', 'world', '--submit');
  assert.match(out, /- Title: Result\n### Page content\n# Result hello world (?:f\d+)?e\d+/);
  out = await hushtab('back');
  const heading = /** @type {string} */ (out.match(/^# Fixture ((?:f\d+)?e\d+)/m)?.[1]);
  assert.match((await hushtab('snapshot', heading)).split('### Page content\n')[1], new RegExp(`^# Fixture ${heading}( \\*focused\\*)?\\n$`));
  await assert.rejects(hushtab('click', 'e999'), { message: 'hushtab: ref e999 not found: run snapshot for current refs\n' });
  // A user site file: a recipe for the fixture's search form, and a view of its result page.
  const sites = path.join(home, '.config', 'hushtab', 'sites');
  fs.mkdirSync(sites, { recursive: true });
  fs.writeFileSync(path.join(sites, 'fixture.md'), `---\nmatch: ${base}/result?*\n---\n# Fixture search\n\n## Steps\n1. open ${base}/\n2. fill [textbox "Query"] {input}\n3. press Enter\n4. wait [main]\n\n## Keep\n- [main]\n`);
  fs.writeFileSync(path.join(sites, 'broken.md'), `# Broken\n## Steps\n1. open ${base}/\n2. click [button "Nope"]\n## Keep\n- [main]\n`);
  assert.match(await hushtab('sites'), new RegExp(`^broken {2}\\(no match\\) {2}steps {2}.*broken\\.md\nfixture {2}${base}/result\\?\\* {2}steps {2}.*fixture\\.md\necosia-images .*\necosia `));
  out = await hushtab('run', 'fixture', 'red', 'shoes');
  assert.match(out, /- Title: Result\n### Page content\n\(Fixture search view; `snapshot --full` shows the whole page\)\n# Result red shoes (?:f\d+)?e\d+\n$/);
  assert.match(await hushtab('snapshot', '--full'), /Footer text/);
  await assert.rejects(hushtab('run', 'broken'), (/** @type {any} */ e) => e.code === 1 && /^step 2: \[button "Nope"\] not found\n### Page\n- URL: http[^\n]*\/\n- Title: Fixture\n/.test(e.stdout));
  out = await hushtab('open', `${base}/consent`);
  assert.match(out, /^\(cookie banner rejected: "Reject all"\)\n### Page\n/);
  assert.match(out, /# Article, rejected/);
  assert.doesNotMatch(out, /Cookies/);
  assert.strictEqual(await hushtab('close'), 'browser closed\n');
  if (!process.env.HUSHTAB_URL)
    assert.ok(!fs.existsSync(path.join(home, '.cache', 'hushtab', 'server.json')), 'close stops the local server');
});
