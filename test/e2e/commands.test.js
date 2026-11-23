// @ts-check
'use strict';

// Live check of every allowed command against Google Chrome. Needs Chrome and a display (or HUSHTAB_E2E_HEADLESS=1).
// Run: HUSHTAB_E2E=1 node --test test/e2e/commands.test.js
// Chrome's sandbox needs user namespaces; without them also set PLAYWRIGHT_MCP_SANDBOX=false.

const test = require('node:test');
const assert = require('node:assert');
const http = require('http');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { execFile } = require('child_process');

const bin = path.join(__dirname, '..', '..', 'bin', 'hushtab-cli.js');

const page = `<title>Fixture</title><h1>Fixture</h1>
<a href="/two">Go two</a>
<form><input aria-label="Name"><select aria-label="Color"><option>red</option><option>blue</option></select>
<label><input type="checkbox"> Agree</label><input type="file" aria-label="File"></form>
<button onclick="alert('hi')">Alert</button>
<div draggable="true" ondragstart="event.dataTransfer.setData('text', 'x')">Drag me</div>
<div ondragover="event.preventDefault()" ondrop="event.preventDefault(); this.textContent = 'Dropped'">Drop here</div>
<iframe srcdoc="<button>Inner</button>"></iframe>
<script>fetch('/api')</script>`;

test('allowed commands work under Patchright', { skip: !process.env.HUSHTAB_E2E, timeout: 600_000 }, async t => {
  const server = http.createServer((req, res) => {
    if (req.url?.startsWith('/api')) {
      res.setHeader('content-type', 'application/json');
      return res.end('{"ok":true}');
    }
    res.setHeader('content-type', 'text/html');
    if (req.url === '/two')
      return res.end('<title>Two</title><h1>Page two</h1>');
    res.setHeader('set-cookie', 'fixture=1');
    res.end(page);
  });
  await new Promise(resolve => server.listen(0, '127.0.0.1', () => resolve(undefined)));
  const url = `http://127.0.0.1:${/** @type {import('net').AddressInfo} */ (server.address()).port}/`;
  // Own workspace, so sessions and output files stay out of the repo.
  const cwd = fs.mkdtempSync(path.join(os.tmpdir(), 'hushtab-e2e-'));
  fs.writeFileSync(path.join(cwd, 'upload.txt'), 'upload');

  const headless = process.env.HUSHTAB_E2E_HEADLESS ? ['--headless'] : [];
  /** @param {string[]} args */
  // Async: the fixture server runs in this process and must keep answering.
  const run = (...args) => new Promise(resolve => {
    execFile(process.execPath, [bin, '-s=e2e', ...args], { cwd, timeout: 30_000 }, (error, stdout, stderr) => {
      resolve({ code: error ? (error.code ?? error.signal) : 0, out: stdout + stderr });
    });
  });
  /** First Markdown ref after the text: refs follow the element they point to. @param {string} out @param {string} text */
  const ref = (out, text) => {
    const page = out.slice(out.indexOf('### Page content'));
    const m = page.slice(page.indexOf(text) + text.length).match(/\b((?:f\d+)?e\d+)\b/);
    assert.ok(page.includes(text) && m, `no ref for ${text}`);
    return m[1];
  };

  /** @param {string[]} args @param {RegExp} [expected] */
  const check = async (args, expected) => t.test(args.join(' '), async () => {
    const { code, out } = await run(...args);
    assert.strictEqual(code, 0, out);
    if (expected)
      assert.match(out, expected);
  });
  /** @type {string} */
  let out = '';
  // Runs the command, then a snapshot for the next refs. Commands that open a modal use check(): snapshot fails while it is open.
  const step = async (/** @type {string[]} */ args, /** @type {RegExp | undefined} */ expected) => {
    await check(args, expected);
    const snapshot = await run('snapshot');
    assert.strictEqual(snapshot.code, 0, snapshot.out);
    out = snapshot.out;
  };

  try {
    // Markdown inline in place of the YAML file link, and the temp .yml file is gone.
    await check(['open', url, ...headless], /Page Title: Fixture[\s\S]*### Page content\n[\s\S]*# Fixture e\d+/);
    await t.test('no snapshot files left', () => assert.deepStrictEqual(fs.readdirSync(path.join(cwd, '.playwright-cli')).filter(f => f.endsWith('.yml')), []));
    out = (await run('snapshot')).out;
    await step(['fill', ref(out, 'textbox "Name"'), 'Ada'], /fill/);
    await step(['click', ref(out, 'textbox "Name"')], /click/);
    await step(['type', ' Lovelace'], /type/);
    await step(['dblclick', ref(out, '# Fixture')], /dblclick/);
    await step(['hover', ref(out, '# Fixture')], /hover/);
    await step(['select', ref(out, 'combobox "Color"'), 'blue'], /selectOption/);
    await step(['check', ref(out, 'checkbox "Agree"')], /check/);
    await step(['uncheck', ref(out, 'checkbox "Agree"')], /uncheck/);
    await check(['click', ref(out, 'button File')], /File chooser/i);
    await step(['upload', path.join(cwd, 'upload.txt')], /setFiles|upload/);
    await step(['drag', ref(out, 'Drag me'), ref(out, 'Drop here')], /drag/);
    await step(['drop', ref(out, 'Dropped'), '--data=text/plain=x'], /drop/i);
    await step(['click', ref(out, 'button Inner')], /click/);
    await step(['snapshot', ref(out, '# Fixture')], /# Fixture/);
    await step(['find', 'Fixture'], /Fixture/);
    await step(['eval', 'document.title'], /Fixture/);
    await step(['eval', 'el => el.textContent', ref(out, '# Fixture')], /Fixture/);
    await check(['click', ref(out, 'button Alert')], /alert/i);
    await step(['dialog-accept'], /^(?![\s\S]*Modal state)[\s\S]*Page URL/);
    await check(['click', ref(out, 'button Alert')], /alert/i);
    await step(['dialog-dismiss'], /^(?![\s\S]*Modal state)[\s\S]*Page URL/);
    await step(['resize', '800', '600'], /setViewportSize|resize/i);
    await step(['run-code', 'async page => await page.title()'], /Fixture/);
    await step(['press', 'Tab'], /press/);
    await step(['keydown', 'Shift'], /down/);
    await step(['keyup', 'Shift'], /up/);
    await step(['mousemove', '10', '10'], /move/);
    await step(['mousedown'], /down/);
    await step(['mouseup'], /up/);
    await step(['mousewheel', '0', '100'], /wheel/);
    await step(['screenshot', '--filename=shot.png'], /shot\.png/);
    assert.ok(fs.existsSync(path.join(cwd, 'shot.png')));
    await step(['pdf', '--filename=page.pdf'], /page\.pdf/);
    assert.ok(fs.readFileSync(path.join(cwd, 'page.pdf')).subarray(0, 5).equals(Buffer.from('%PDF-')));
    await step(['goto', `${url}two`], /Page Title: Two/);
    await step(['go-back'], /Page Title: Fixture/);
    await step(['go-forward'], /Page Title: Two/);
    await step(['reload'], /Page Title: Two/);
    await step(['tab-new', url], /Fixture/);
    await step(['tab-list'], /Two[\s\S]*Fixture/);
    await step(['tab-select', '0'], /Two/);
    await step(['tab-close', '1'], /./);
    await step(['goto', url], /Page Title: Fixture/);
    await step(['cookie-list'], /fixture/);
    await step(['cookie-get', 'fixture'], /fixture/);
    await step(['cookie-set', 'extra', '2'], /./);
    await step(['cookie-delete', 'extra'], /./);
    await step(['state-save', 'state.json'], /state\.json/);
    await step(['cookie-clear'], /./);
    await step(['state-load', 'state.json'], /./);
    await step(['cookie-get', 'fixture'], /fixture/);
    for (const storage of ['localstorage', 'sessionstorage']) {
      await step([`${storage}-set`, 'k', 'v'], /./);
      await step([`${storage}-get`, 'k'], /v/);
      await step([`${storage}-list`], /k/);
      await step([`${storage}-delete`, 'k'], /./);
      await step([`${storage}-clear`], /./);
    }
    for (const [command, value] of [['color-scheme', 'dark'], ['reduced-motion', 'reduce'], ['forced-colors', 'active'], ['contrast', 'more'], ['media', 'print']]) {
      await step([`set-${command}`, value], /./);
      await step([`clear-${command}`], /./);
    }
    await step(['reload'], /Fixture/);
    const requests = (await run('requests')).out;
    await t.test('requests', () => assert.match(requests, /api/));
    // The newest one: bodies of requests from before the reload are gone.
    const index = [...requests.matchAll(/(\d+)\. \[GET\] .*\/api/g)].at(-1)?.[1] ?? '1';
    await step(['request', index], /api/);
    await step(['request-headers', index], /./);
    await step(['request-body', index]); // GET: no body
    await step(['response-headers', index], /json/);
    await step(['response-body', index], /ok/);
    await step(['route', '**/api', '--body={"mocked":true}'], /./);
    await step(['route-list'], /api/);
    await step(['unroute', '**/api'], /./);
    await step(['network-state-set', 'offline'], /./);
    await step(['network-state-set', 'online'], /./);
    await step(['video-start', 'video.webm'], /./);
    await step(['video-chapter', 'Chapter'], /./);
    await step(['video-show-actions'], /./);
    await step(['click', ref(out, '# Fixture')], /click/);
    await step(['video-hide-actions'], /./);
    await step(['video-stop'], /video/);
    await step(['config-print'], /chrome/);
    await step(['list'], /e2e/);
    await check(['delete-data'], /./); // also stops the browser
    await check(['open', url, ...headless], /Fixture/);
    await check(['close'], /./);
    // close-all and kill-all are not run: they stop every session and daemon on the machine.
  } finally {
    await run('close');
    server.close();
    fs.rmSync(cwd, { recursive: true, force: true });
  }
});
