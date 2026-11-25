// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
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
