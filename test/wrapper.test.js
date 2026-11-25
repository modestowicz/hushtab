// @ts-check
'use strict';

const test = require('node:test');
const assert = require('node:assert');
const { prepare, brand, brandHelp } = require('../lib/wrapper');

test('open is headed Chrome with a persistent profile', () => {
  const r = prepare(['open', 'https://example.com'], { PLAYWRIGHT_MCP_DEVICE: 'iphone 15' });
  assert.ok(!('error' in r));
  assert.deepStrictEqual(r.argv, ['open', 'https://example.com']);
  assert.strictEqual(r.env.PLAYWRIGHT_MCP_BROWSER, 'chrome');
  assert.strictEqual(r.env.PLAYWRIGHT_MCP_ISOLATED, 'false');
  assert.strictEqual(r.env.PLAYWRIGHT_MCP_HEADLESS, 'false');
  assert.strictEqual(r.env.PLAYWRIGHT_MCP_DEVICE, undefined);
});

test('open rejects --headless wherever it stands', () => {
  for (const argv of [['-s=x', 'open', '--headless'], ['open', 'https://example.com', '--headless'], ['open', '--headless', 'https://example.com'],
    ['--headless', 'open'], ['--headless', 'open', 'https://example.com'], ['open', '--headless=true']]) {
    const r = prepare(argv, {});
    assert.ok('error' in r && r.error.includes('--headless is not supported'), argv.join(' '));
  }
});

test('headless env is overridden to headed for every command', () => {
  for (const argv of [['open'], ['snapshot']]) {
    const r = prepare(argv, { PLAYWRIGHT_MCP_HEADLESS: 'true' });
    assert.ok(!('error' in r));
    assert.strictEqual(r.env.PLAYWRIGHT_MCP_HEADLESS, 'false');
  }
});

test('open help has no --headed or --headless', () => {
  const help = { global: '', commands: { open: { help: 'open [url]\n  --headed                    run headed\n  --browser x\n  --profile p' } } };
  brandHelp(help);
  assert.doesNotMatch(help.commands.open.help, /--headed|--headless|--browser/);
  assert.match(help.commands.open.help, /--profile/);
});

test('open rejects --browser, --mobile and --device', () => {
  for (const flag of ['--browser=firefox', '--mobile', '--device=iphone'])
    assert.ok('error' in prepare(['open', flag], {}), flag);
});

test('value flags before the command do not hide it', () => {
  assert.ok('error' in prepare(['-s', 'x', 'open', '--browser=firefox'], {}));
  assert.ok('error' in prepare(['-s', 'x', 'install-browser', 'firefox'], {}));
  assert.ok(!('error' in prepare(['-s', 'x', 'install-browser', 'chrome'], {})));
});

test('open accepts URLs and values that look like flag names', () => {
  assert.ok(!('error' in prepare(['open', 'device'], {})));
  assert.ok(!('error' in prepare(['open', '--profile', 'mobile'], {})));
});

test('env cannot point the daemon at another browser', () => {
  const r = prepare(['open'], { PLAYWRIGHT_MCP_EXECUTABLE_PATH: '/x', PLAYWRIGHT_MCP_CDP_ENDPOINT: 'http://x', PLAYWRIGHT_MCP_EXTENSION: '1' });
  assert.ok(!('error' in r));
  for (const name of ['EXECUTABLE_PATH', 'CDP_ENDPOINT', 'EXTENSION'])
    assert.strictEqual(r.env[`PLAYWRIGHT_MCP_${name}`], undefined);
});

test('install-browser installs only chrome', () => {
  const r = prepare(['install-browser', '--with-deps'], {});
  assert.ok(!('error' in r));
  assert.deepStrictEqual(r.argv, ['install-browser', '--with-deps', 'chrome']);
  assert.ok('error' in prepare(['install-browser', 'firefox'], {}));
});

test('brand renames the command but not its output directory', () => {
  assert.strictEqual(brand('  playwright-cli open [params]'), '  hushtab-cli open [params]');
  assert.strictEqual(brand('[Snapshot](.playwright-cli/page.yml)'), '[Snapshot](.playwright-cli/page.yml)');
});

test('snapshot --full is stripped for the client and returned as a flag', () => {
  const r = prepare(['-s=x', 'snapshot', '--full', 'e5'], {});
  assert.ok(!('error' in r));
  assert.deepStrictEqual(r.argv, ['-s=x', 'snapshot', 'e5']);
  assert.strictEqual(r.full, true);
  const plain = prepare(['snapshot'], {});
  assert.ok(!('error' in plain) && !plain.full);
  // Other commands keep the flag, so the client rejects it.
  const other = prepare(['click', '--full', 'e1'], {});
  assert.ok(!('error' in other) && other.argv.includes('--full') && !other.full);
});

test('open and goto wait for the compact view and pass on only the session', () => {
  for (const [argv, wait, session] of /** @type {const} */ ([[['open', 'https://a.b'], true, undefined], [['-s', 'x', 'goto', 'https://a.b'], true, 'x'],
    [['--session=y', 'open'], true, 'y'], [['snapshot'], false, undefined], [['-s=x', 'click', 'e1'], false, 'x']])) {
    const r = prepare([...argv], {});
    assert.ok(!('error' in r));
    assert.strictEqual(r.wait, wait, argv.join(' '));
    assert.strictEqual(r.session, session, argv.join(' '));
  }
});
