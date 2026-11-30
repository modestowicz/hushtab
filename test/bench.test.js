// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { parseRun, modeStats, report } = require('../bench/web-search');

const lines = fs.readFileSync(path.join(__dirname, 'fixtures', 'bench-run.jsonl'), 'utf8').split('\n');

test('parseRun reads tokens, duration, tools and usage from a real stream', () => {
  const r = parseRun(lines);
  assert.strictEqual(r.version, '2.1.323');
  assert.deepStrictEqual(r.plugins, { thirdParty: 1, builtin: 1 });
  assert.deepStrictEqual(r.mcpServers, []);
  assert.strictEqual(r.durationMs, 10652);
  assert.strictEqual(r.turns, 2);
  // modelUsage includes the WebSearch side call, which `usage` leaves out.
  assert.deepStrictEqual(r.tokens, { input: 12630, cacheCreation: 10809, cacheRead: 8394, output: 1926, total: 33759 });
  assert.deepStrictEqual(r.tools, { WebSearch: 1 });
  assert.deepStrictEqual(r.fiveHour, { utilization: 0.1, resetsAt: 1795533600 });
  assert.strictEqual(r.failed, null);
});

test('parseRun falls back to usage when there is no per-model total', () => {
  const r = parseRun(lines.map(l => {
    if (!l || JSON.parse(l).type !== 'result') return l;
    const { modelUsage, ...rest } = JSON.parse(l);
    return JSON.stringify(rest);
  }));
  assert.deepStrictEqual(r.tokens, { input: 4, cacheCreation: 10809, cacheRead: 8394, output: 1173, total: 20380 });
});

test('parseRun counts distinct http(s) URLs only', () => {
  assert.strictEqual(parseRun(lines).items, 2);
});

/** @param {string} result */
const withAnswer = result => lines.map(l => l && JSON.parse(l).type === 'result' ? JSON.stringify({ ...JSON.parse(l), result }) : l);

test('parseRun marks a non-JSON answer as failed with 0 items', () => {
  const r = parseRun(withAnswer('No results found.'));
  assert.strictEqual(r.items, 0);
  assert.strictEqual(r.failed, 'answer not JSON');
});

test('parseRun does not count Google breadcrumbs as URLs', () => {
  const r = parseRun(withAnswer('[{"title": "a", "url": "https://example.com › project › examp..."}, {"title": "b", "url": "https://example.com/project/example/"}]'));
  assert.strictEqual(r.items, 1);
});

test('parseRun finds the array between bracketed prose and markdown links', () => {
  const answer = 'Results [page 1]:\n[{"title": "a", "url": "https://a.example"}]\n\nSources:\n- [a](https://a.example)';
  const r = parseRun(withAnswer(answer));
  assert.strictEqual(r.failed, null);
  assert.strictEqual(r.items, 1);
});

test('modeStats gives the usage delta in points, or invalid when the window reset', () => {
  const run = parseRun(lines);
  const w = (/** @type {number} */ u, /** @type {number} */ at) => ({ fiveHour: { utilization: u, resetsAt: at }, sevenDay: { utilization: u, resetsAt: 1 } });
  assert.strictEqual(modeStats([{ ...run, wallMs: 1 }], w(0.1, 5), w(0.13, 5)).fiveHourDelta, 3);
  assert.strictEqual(modeStats([{ ...run, wallMs: 1 }], w(0.1, 5), w(0.01, 6)).fiveHourDelta, 'invalid: window reset');
});

test('parseRun counts denied tool calls', () => {
  assert.strictEqual(parseRun(lines).denials, null);
  const denied = lines.map(l => l && JSON.parse(l).type === 'result' ? JSON.stringify({ ...JSON.parse(l), permission_denials: [{ tool_name: 'Bash' }, { tool_name: 'Bash' }] }) : l);
  const r = parseRun(denied);
  assert.strictEqual(r.denials, 2);
  assert.strictEqual(r.failed, null);
});

test('parseRun keeps no session ids, uuids or paths', () => {
  const tagged = lines.map(l => l && JSON.stringify({ ...JSON.parse(l), session_id: 'sess-1234', uuid: 'uuid-5678', cwd: '/tmp/bench-abc' }));
  const out = JSON.stringify(parseRun(tagged));
  for (const s of ['sess-1234', 'uuid-5678', '/tmp/', '/plugins/', 'plugin-a']) assert.ok(!out.includes(s), s);
});

test('report shows plugin counts and query labels', () => {
  const run = { ...parseRun(lines), query: 'q1 (npm package)', wallMs: 1 };
  const md = report({ date: 'd', model: 'opus', version: null, plugins: { thirdParty: 2, builtin: 4 }, mcpServers: [], queries: ['q1 (npm package)'], repeats: 1,
    modes: { search: { permissionMode: 'dontAsk', stats: modeStats([run], null, null), runs: [run] } } });
  assert.match(md, /^- Plugins: 2 third-party, 4 built-in$/m);
  assert.match(md, /^- Queries \(1 repeat each\): `q1 \(npm package\)`$/m);
  assert.match(md, /\| search \| q1 \(npm package\) \|/);
});

const claude = require('../bench/claude');
const fetchBench = require('../bench/web-fetch');
const t1 = fetchBench.TASKS[0];

test('web-fetch scorer needs JSON that matches every regex of the task', () => {
  assert.deepStrictEqual(fetchBench.scorer('{"answer": "John Gruber, 2004"}', t1), { correct: true });
  assert.deepStrictEqual(fetchBench.scorer('{"answer": "John Gruber, 2006"}', t1), { correct: false });
  assert.deepStrictEqual(fetchBench.scorer('John Gruber created it in 2004.', t1), { correct: false, failed: 'answer not JSON' });
  assert.deepStrictEqual(fetchBench.scorer('Here:\n```json\n{"answer": "Gruber (with Swartz) in 2004"}\n```', t1), { correct: true });
});

test('web-fetch report shows the title, task labels and correct answers', () => {
  const run = { ...claude.scored(claude.parseRun(lines), fetchBench.scorer, t1), task: t1.label, wallMs: 1 };
  const md = fetchBench.report({ date: 'd', model: 'opus', version: null, plugins: null, mcpServers: [], tasks: [t1.label], repeats: 1,
    modes: { open: { permissionMode: 'dontAsk', stats: fetchBench.modeStats([run], null, null), runs: [run] } } });
  assert.match(md, /^# Web fetch benchmark$/m);
  assert.match(md, /^- Tasks \(1 repeat each\): `t1 \(article\)`$/m);
  assert.match(md, /^\| Correct answers \(of runs\) \| 0 \|$/m);
  assert.match(md, /\| open \| t1 \(article\) \|.*\| no \|/);
  assert.ok(!md.includes(t1.url));
});

test('a failed session scores nothing, even when its error text holds an answer', () => {
  const errored = lines.map(l => l && JSON.parse(l).type === 'result' ? JSON.stringify({ ...JSON.parse(l), is_error: true, subtype: 'error_max_turns', result: '{"answer": "Gruber 2004"}' }) : l);
  const r = claude.scored(claude.parseRun(errored), fetchBench.scorer, t1);
  assert.strictEqual(r.correct, false);
  assert.strictEqual(r.failed, 'error: error_max_turns');
});

const catalogue = require('../bench/catalogue');
const { parseSite, matchUrl } = require('../lib/sites');
const [ncsu1, ncsu2] = catalogue.TASKS;

test('catalogue scorer counts the fields that match the page values', () => {
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "5a-9b", "light": "Full sun to partial shade", "height": "1 ft. 0 in. - 2 ft. 0 in."}', ncsu1), { fields: 3 });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "5a, 5b, 6a, 6b, 7a, 7b, 8a, 8b, 9a, 9b", "light": "Partial shade", "height": "1-3 ft"}', ncsu1), { fields: 1 });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "4-8", "light": "full sun", "height": "4 in - 2.5 ft"}', ncsu2), { fields: 1 });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "6-10", "light": "sun", "height": "3 ft"}', ncsu1), { fields: 0 });
  assert.deepStrictEqual(catalogue.scorer('Zones 5 to 9, full sun, 1-2 ft.', ncsu1), { fields: 0, failed: 'answer not JSON' });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "5-9", "light": "Full sun", "height": null}', ncsu1), { fields: 2 });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "5-8 (AHS heat zone 9)", "light": "x", "height": "12-24 in"}', ncsu1), { fields: 1 });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "Zones 5a through 9b", "light": "x", "height": "30-60 cm"}', ncsu1), { fields: 2 });
  assert.deepStrictEqual(catalogue.scorer('{"hardiness": "x", "light": "x", "height": "1 m tall, spreads 2 ft"}', ncsu1), { fields: 0 });
  assert.deepStrictEqual(catalogue.scorer('Here:\n```json\n{"hardiness": "5 - 9", "light": "Full Sun", "height": "1\' - 2\' (30cm - 60cm)"}\n```', ncsu1), { fields: 3 });
});

test('catalogue site files install only into a folder without them, and are removed afterwards', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'bench-sites-'));
  try {
    catalogue.checkNoSites(dir);
    catalogue.installSites(dir);
    assert.deepStrictEqual(fs.readdirSync(dir).sort(), [...catalogue.siteFiles].sort());
    assert.throws(() => catalogue.checkNoSites(dir), /site files for the bench pages/);
    catalogue.removeSites();
    assert.deepStrictEqual(fs.readdirSync(dir), []);

    const own = path.join(dir, catalogue.siteFiles[0]);
    fs.writeFileSync(own, 'mine');
    assert.throws(() => catalogue.installSites(dir), /not overwriting/);
    catalogue.removeSites();
    assert.deepStrictEqual(fs.readdirSync(dir), [catalogue.siteFiles[0]]);
    assert.strictEqual(fs.readFileSync(own, 'utf8'), 'mine');
    fs.rmSync(own);

    fs.writeFileSync(path.join(dir, 'plants.md'), '---\nmatch: https://www.gardenia.net/*\n---\n# Plants\n\n## Keep\n- [table]\n');
    assert.throws(() => catalogue.checkNoSites(dir), /plants\.md/);
    assert.throws(() => catalogue.installSites(dir), /plants\.md/);
    assert.deepStrictEqual(fs.readdirSync(dir), ['plants.md']);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('catalogue site files parse and match their catalogue pages', () => {
  assert.strictEqual(catalogue.siteFiles.length, 2);
  for (const f of catalogue.siteFiles) {
    const file = path.join(catalogue.sitesDir, f);
    const site = parseSite(fs.readFileSync(file, 'utf8'), file);
    const host = f.includes('ncsu') ? 'plants.ces.ncsu.edu' : 'www.gardenia.net';
    const pages = catalogue.TASKS.filter(t => new URL(t.url).host === host);
    assert.strictEqual(pages.length, 5);
    for (const t of pages) assert.ok(matchUrl(/** @type {string} */ (site.match), t.url), t.url);
  }
});

const imageBench = require('../bench/image-search');

test('image-search scorer needs a JSON object with an http(s) image URL', () => {
  assert.deepStrictEqual(imageBench.scorer('The image is at https://x.example/a.jpg'), { correct: false, failed: 'answer has no image URL' });
  assert.deepStrictEqual(imageBench.scorer('{"image": "data:image/png;base64,AA"}'), { correct: false, failed: 'answer has no image URL' });
  assert.deepStrictEqual(imageBench.scorer('```json\n{"url": "https://x.example/a.jpg"}\n```'), { correct: false, failed: 'answer has no image URL' });
});

test('image-search scorer skips an object without an image key', () => {
  // An unreachable port: the scorer gets no content type, so the answer is found but not an image.
  assert.deepStrictEqual(imageBench.scorer('{"note": "x"} {"image": "http://127.0.0.1:9/a.jpg"}'), { correct: false });
});
