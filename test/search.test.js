// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { execFileSync } = require('child_process');
const path = require('path');
const { search } = require('../lib/search');
const ecosia = require('../lib/search/ecosia');
const { prepare } = require('../lib/wrapper');

/** A fake `run` that records its calls; `open` is false when the browser is closed. @param {boolean} open @param {boolean} [noSessionFile] */
function fakeRun(open, noSessionFile) {
  /** @type {string[][]} */
  const calls = [];
  const run = async (/** @type {string[]} */ argv) => {
    calls.push(argv);
    if (argv[0] === 'goto' && !open && noSessionFile)
      return { stdout: '', stderr: "Browser 'default' is not open. Run\n\n  hushtab-cli open\n\nto start the browser session.\n", code: 1 };
    if (argv[0] === 'goto' && !open)
      return { stdout: "The browser 'default' is not open, please run open first\n\n  hushtab-cli open [params]\n", stderr: '', code: 1 };
    return { stdout: `results of ${argv[0]}`, stderr: '', code: 0 };
  };
  return { run, calls };
}

test('search reuses an open browser with one goto', async () => {
  const { run, calls } = fakeRun(true);
  assert.deepStrictEqual(await search('x', { run }), { stdout: 'results of goto', stderr: '', code: 0 });
  assert.deepStrictEqual(calls, [['goto', 'https://www.ecosia.org/search?q=x']]);
});

test('search opens a closed browser after goto', async () => {
  for (const noSessionFile of [false, true]) {
    const { run, calls } = fakeRun(false, noSessionFile);
    assert.deepStrictEqual(await search('x', { run }), { stdout: 'results of open', stderr: '', code: 0 });
    assert.deepStrictEqual(calls, [['goto', 'https://www.ecosia.org/search?q=x'], ['open', 'https://www.ecosia.org/search?q=x']]);
  }
});

test('search URL-encodes the query', async () => {
  const { run, calls } = fakeRun(true);
  await search('ćma & co', { run });
  assert.strictEqual(calls[0][1], 'https://www.ecosia.org/search?q=%C4%87ma%20%26%20co');
  assert.strictEqual(new URL(calls[0][1]).searchParams.get('q'), 'ćma & co');
});

test('ecosia provider matches the search page only', () => {
  assert.ok(ecosia.match(new URL(ecosia.searchUrl('x'))));
  assert.ok(!ecosia.match(new URL('https://www.ecosia.org/')));
  assert.ok(!ecosia.match(new URL('https://www.ecosia.org/images?q=x')));
});

test('prepare joins the search words into the query, with the session', () => {
  const r = prepare(['-s', 'w', 'search', 'best', 'hiking', 'trails'], {});
  assert.ok(!('error' in r));
  assert.strictEqual(r.query, 'best hiking trails');
  assert.strictEqual(r.session, 'w');
  for (const argv of [['search', '--help'], ['search', 'foo', '-h']]) {
    const help = prepare(argv, {});
    assert.ok(!('error' in help) && help.query === undefined, argv.join(' '));
  }
  const words = prepare(['search', 'python', '-django', '--session=w', 'npm', '--save-dev'], {});
  assert.ok(!('error' in words));
  assert.strictEqual(words.query, 'python -django npm --save-dev');
  assert.strictEqual(words.session, 'w');
  const flag = prepare(['--json', 'search', 'x'], {});
  assert.ok('error' in flag && /search takes no --json option/.test(flag.error));
});

test('the client\'s "not open" output switches search to open', async () => {
  const cli = path.join(__dirname, '..', 'bin', 'hushtab-cli.js');
  // A session that was never opened: goto fails without starting a browser.
  const { spawnSync } = require('child_process');
  /** @type {string[][]} */
  const calls = [];
  const run = async (/** @type {string[]} */ argv) => {
    calls.push(argv);
    if (argv[0] === 'open')
      return { stdout: '', stderr: '', code: 0 };
    const r = spawnSync(process.execPath, [cli, '-s=hushtab-search-test-unused', ...argv], { encoding: 'utf-8' });
    return { stdout: r.stdout, stderr: r.stderr, code: r.status ?? 1 };
  };
  await search('x', { run });
  assert.deepStrictEqual(calls.map(c => c[0]), ['goto', 'open']);
});

test('hushtab-cli --help lists search; an empty search exits 1', () => {
  const cli = path.join(__dirname, '..', 'bin', 'hushtab-cli.js');
  assert.match(execFileSync(process.execPath, [cli, '--help'], { encoding: 'utf-8' }), /^ {2}search <query> /m);
  assert.throws(() => execFileSync(process.execPath, [cli, 'search', ' '], { stdio: 'pipe' }), /** @param {any} e */ e => e.status === 1 && /search needs a query/.test(e.stderr));
});
