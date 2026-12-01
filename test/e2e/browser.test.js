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
const { withExifDate } = require('../fixtures/exif-jpeg');

const home = `<title>Fixture</title><h1>Fixture</h1>
<a href="/two">Go two</a> <a href="/two" target="_blank">New tab</a>
<form action="/result"><input name="q" aria-label="Query"></form>
<select aria-label="Color" onchange="document.querySelector('#out').textContent = 'Picked ' + this.value"><option>red</option><option>blue</option></select>
<input aria-label="Keys" onkeydown="if (event.key === 'Escape') document.querySelector('#out').textContent = 'Escaped'">
<p id="out">Nothing</p>
<a href="/full.png"><img src="/thumb.png" alt="Pic"></a> <a href="/inline.png"><img src="data:image/gif;base64,R0lGODlhAQABAAAAACw=" alt="Inline"></a>`;

const gif = 'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7';
// /img/<name>.svg?w=&h= serves an SVG of that size.
const imagesPage = `<title>Images</title><main><h1>Images</h1>
<img src="/img/plain.svg?w=40&h=20" alt="Plain">
<img src="/img/s.svg?w=100&h=50" srcset="/img/s.svg?w=100&h=50 100w, /img/s.svg?w=800&h=400 800w, /img/s.svg?w=200&h=100 200w" alt="Set">
<picture><source srcset="/img/p.svg?w=300&h=100 1x, /img/p.svg?w=600&h=200 2x"><img src="/img/p.svg?w=300&h=100" alt="Picture"></picture>
<img src="/img/x1.svg?w=20&h=10" srcset="/img/x2.svg?w=40&h=20 2x" alt="Double">
<img src="${gif}" data-src="/img/lazy.svg?w=500&h=250" width="500" height="250" alt="Lazy">
<img src="${gif}" alt="Inline">
<img src="/img/spacer.svg?w=1&h=1" width="500" height="250" alt="Spacer">
<img src="${gif}" srcset="${gif} 1x" data-srcset="/img/c.svg?w=400&h=100 400w, /img/c,w_900.svg?w=900&h=300 900w" width="300" height="100" alt="Comma">
<picture><source media="(max-width: 10px)" srcset="/img/m.svg?w=2000&h=2000 2000w"><img src="/img/d.svg?w=50&h=20" srcset="/img/d.svg?w=50&h=20 50w" alt="Media"></picture>
<a href="/l/empty"><img src="/img/le.svg?w=300&h=200" alt=""></a>
<a href="/l/noalt"><img src="/img/ln.svg?w=310&h=200"></a>
<a href="/l/two"><img src="/img/badge.svg?w=16&h=16" alt=""><img src="/img/photo.svg?w=320&h=200" alt=""></a>
<figure><a href="/l/fig"><img src="/img/fig.svg?w=330&h=200" alt=""></a><figcaption>Fig caption</figcaption></figure>
<a href="/l/text">Text only</a>
<a href="/l/lazy"><img src="${gif}" data-src="/img/ll.svg?w=340&h=200" width="340" height="200" alt=""></a>
<a href="/l/unrendered">x<img src="/img/u1.svg?w=10&h=10" alt="" style="width:0;height:0"><img src="/img/u2.svg?w=350&h=200" alt="" style="width:0;height:0"></a>
</main>`;

// For save: a 120x80 JPEG with an EXIF date, and a 2x2 PNG shown on the page.
const photo = withExifDate(Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDABALDA4MChAODQ4SERATGCgaGBYWGDEjJR0oOjM9PDkzODdASFxOQERXRTc4UG1RV19iZ2hnPk1xeXBkeFxlZ2P/2wBDARESEhgVGC8aGi9jQjhCY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2NjY2P/wAARCABQAHgDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwChRRRXmn0QUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQAUUUUAFFFFABRRRQB/9k=', 'base64'), '2024:06:12 10:20:30');
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAIAAAACCAIAAAD91JpzAAAAFklEQVR4nGP8z8DAwMDAxMDAwMDAAAANHQEDasKb6QAAAABJRU5ErkJggg==', 'base64');
/** Requests to /save/, with the headers save must send. @type {{ url: string, referer?: string, dest?: string | string[] }[]} */
const saveRequests = [];

/**
 * Ref of the first node with this role and name, or with this URL (a link with no name).
 * @param {any} tree @param {string} role @param {string} name @returns {string}
 */
function ref(tree, role, name) {
  const found = (/** @type {any[]} */ nodes) => {
    for (const node of nodes ?? []) {
      if (typeof node !== 'object')
        continue;
      if (node.role === role && (node.name === name || node.url === name))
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
    if (req.url?.startsWith('/img/')) {
      const q = new URL(req.url, 'http://x').searchParams;
      res.setHeader('content-type', 'image/svg+xml');
      return res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${Number(q.get('w'))}" height="${Number(q.get('h'))}"/>`);
    }
    if (req.url?.startsWith('/save/')) {
      saveRequests.push({ url: req.url, referer: req.headers.referer, dest: req.headers['sec-fetch-dest'] });
      if (req.url === '/save/page')
        return res.end('<title>Save</title><main><h1>Save</h1><img src="/save/shown.png" alt="Shown"></main>');
      if (req.url === '/save/shown.png' || req.url === '/save/photo.jpg') {
        res.setHeader('content-type', req.url.endsWith('.png') ? 'image/png' : 'image/jpeg');
        return res.end(req.url.endsWith('.png') ? png : photo);
      }
      res.statusCode = 404;
      return res.end('not found');
    }
    if (req.url === '/images')
      return res.end(imagesPage);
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

  page = await browser.open(`${base}/images`);
  const refs = { plain: ref(page.tree, 'img', 'Plain'), set: ref(page.tree, 'img', 'Set'), picture: ref(page.tree, 'img', 'Picture'), double: ref(page.tree, 'img', 'Double'), lazy: ref(page.tree, 'img', 'Lazy'), inline: ref(page.tree, 'img', 'Inline'), spacer: ref(page.tree, 'img', 'Spacer'), comma: ref(page.tree, 'img', 'Comma'), media: ref(page.tree, 'img', 'Media') };
  const { images } = await browser.imageinfo(...Object.values(refs), ref(page.tree, 'heading', 'Images'), 'e9999');
  assert.deepStrictEqual(images, {
    [refs.plain]: { url: `${base}/img/plain.svg?w=40&h=20`, width: 40, height: 20 },
    [refs.set]: { url: `${base}/img/s.svg?w=800&h=400`, width: 800, height: 400 },
    [refs.picture]: { url: `${base}/img/p.svg?w=600&h=200`, width: 600, height: 200 },
    // `src` is the 1x candidate: the 2x size is its natural size doubled.
    [refs.double]: { url: `${base}/img/x2.svg?w=40&h=20`, width: 40, height: 20 },
    [refs.lazy]: { url: `${base}/img/lazy.svg?w=500&h=250`, width: 500, height: 250 },
    [refs.comma]: { url: `${base}/img/c,w_900.svg?w=900&h=300`, width: 900, height: 300 },
    [refs.media]: { url: `${base}/img/d.svg?w=50&h=20`, width: 50, height: 20 },
  }, 'the heading, the data: image, the spacer and a stale ref are left out; data-srcset replaces a placeholder srcset; a source for another media is skipped');
  // Images with alt="" or none have no node: a link around them gives its largest image.
  const links = Object.fromEntries(['empty', 'noalt', 'two', 'fig', 'text', 'lazy', 'unrendered'].map(n => [n, ref(page.tree, 'link', `/l/${n}`)]));
  assert.deepStrictEqual((await browser.imageinfo(...Object.values(links))).images, {
    [links.empty]: { url: `${base}/img/le.svg?w=300&h=200`, width: 300, height: 200 },
    [links.noalt]: { url: `${base}/img/ln.svg?w=310&h=200`, width: 310, height: 200 },
    [links.two]: { url: `${base}/img/photo.svg?w=320&h=200`, width: 320, height: 200 },
    [links.fig]: { url: `${base}/img/fig.svg?w=330&h=200`, width: 330, height: 200 },
    [links.lazy]: { url: `${base}/img/ll.svg?w=340&h=200`, width: 340, height: 200 },
    [links.unrendered]: { url: `${base}/img/u1.svg?w=10&h=10`, width: 10, height: 10 },
  }, 'the photo wins over the badge; with none rendered, the first; a link with text only is left out');
  await assert.rejects(browser.imageinfo('e1 >> css=body'), /invalid ref/);

  page = await browser.open(`${base}/save/page`);
  saveRequests.length = 0;
  let saved = await browser.save(`${base}/save/shown.png`, '');
  assert.deepStrictEqual(saved, { data: png.toString('base64'), type: 'image/png', width: 2, height: 2 });
  assert.deepStrictEqual(saveRequests, [], 'an image the page loaded is read from its resources, with no request');
  saved = await browser.save(`${base}/save/photo.jpg`, '');
  assert.deepStrictEqual(saved, { data: photo.toString('base64'), type: 'image/jpeg', width: 120, height: 80, date: '2024-06-12' }, 'the original bytes');
  assert.deepStrictEqual(saveRequests, [{ url: '/save/photo.jpg', referer: `${base}/save/page`, dest: 'image' }], 'an image request from the page');
  assert.strictEqual((await browser.save(`${base}/save/shown.png#frag`, '')).width, 2, 'the fragment is ignored');
  saved = await browser.save(`${base}/save/photo.jpg`, '50');
  assert.deepStrictEqual({ ...saved, data: undefined }, { data: undefined, type: 'image/jpeg', width: 50, height: 33, date: '2024-06-12' });
  assert.deepStrictEqual([...Buffer.from(saved.data, 'base64').subarray(0, 3)], [0xff, 0xd8, 0xff], 'a JPEG');
  assert.strictEqual((await browser.save(`${base}/save/shown.png`, '50')).width, 2, 'never enlarged');
  await assert.rejects(browser.save(`${base}/save/missing.png`, ''), /^Error: HTTP 404$/);
  await assert.rejects(browser.save(`${base}/save/page`, ''), /^Error: not an image: text\/html$/);
  await assert.rejects(browser.save('http://127.0.0.1:1/x.png', ''), /^Error: request failed: net::ERR_UNSAFE_PORT$/, 'a failed request ends at once');
  await assert.rejects(browser.save(`${base}/save/shown.png`, '8'), /invalid max/);
  await assert.rejects(browser.save('file:///etc/passwd', ''), /not an http\(s\) URL/);
  const after = await browser.snapshot();
  assert.deepStrictEqual([after.url, after.tree], [page.url, page.tree], 'the page is unchanged');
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
