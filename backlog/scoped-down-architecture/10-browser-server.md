---
status: done
---
# Browser server

The browser host behind every command, local and remote. It runs browser actions and returns the page tree. No rendering.

## Baseline first

Before any change, record the output size (characters) of the current `snapshotToMarkdown` for each fixture in `test/fixtures/*.yml`, generic and compact (Ecosia), in this file under `## Result`. Phase 70 compares against it.

## `lib/browser.js`

- `launch(profileDir)`: `chromium.launchPersistentContext(profileDir, { channel: 'chrome', headless: false, viewport: null })` from `patchright-core`. No user agent or viewport override. The sandbox stays on, except when `HUSHTAB_NO_SANDBOX=1` (replaces `PLAYWRIGHT_MCP_SANDBOX=false`): then `chromiumSandbox: false`.
- The current page: the newest page of the context. `context.on('page')` switches to a new tab.
- Actions, each returning `{ message?, url, title, tree }`, where `tree` is `ariaSnapshotJSON({ mode: 'ai' })` of the current page taken after the action:
  - `open(url)`: `goto`, `waitUntil: 'load'`.
  - `click(ref)`, `fill(ref, text, submit)` (`submit`: then `press Enter`), `select(ref, value)`, `press(key)`.
  - `back()`: `goBack`. With no history and an opener, it closes the tab and returns to the opener.
  - `snapshot()`: the tree only.
  - `close()`: closes the context.
- Targets are refs only: `page.locator('aria-ref=' + ref)`. A ref that does not match prints `ref e5 not found: run snapshot for current refs`.
- After each action, settle: wait for `load`, then until the tree is unchanged for 500 ms, at most 5 s. Navigation started by a click counts too.

## `lib/server.js` (rewrite)

- `POST /cmd` with `{ name, args }` → `{ ok, message, url, title, tree }`, or `{ ok: false, error }`.
- Keep from today: the bearer token compared with `timingSafeEqual` over hashes, `GET /health` without a token, one request at a time, a 120 s limit per request, a 1 MB body limit, and one log line per command (name, ok, duration, never args).
- The browser starts on the first command that needs it, and `close` closes it.
- `--local` mode (used by the CLI's auto-start): listens on `127.0.0.1:0`, writes `{ port, token, pid }` to `~/.cache/hushtab/server.json` (mode `0600`, token from `crypto.randomBytes(32)`), and removes the file and exits on `close`.
- Remove: `files`, input dirs, workspace listing, `mapFileArgs`.

## Checks

- Unit: `test/server.test.js` rewritten against a stub browser: token check, health, queueing, timeout, bad bodies, `--local` file mode.
- E2E: a new `test/e2e/browser.test.js` with a local fixture page: open, click, fill with submit, select, press, back, new-tab follow, ref not found. Needs Google Chrome: if it is missing in the container, install Google's `.deb` for this arch with `sudo apt-get install`, as the Dockerfile does. Run under `DISPLAY=:99`.

## Result

### Baseline (before any change)

Output size in characters of `snapshotToMarkdown` at commit `ed9d68b`. Compact is the Ecosia view (`url: https://www.ecosia.org/search?q=x`); only `ecosia-search` has one, the others fall back to the generic view.

| Fixture | YAML input | Generic | Compact (Ecosia) |
|---|---|---|---|
| `article.yml` | 148363 | 69022 | — |
| `ecosia-search.yml` | 35176 | 7168 | 3117 |
| `form.yml` | 1717 | 614 | — |
| `table.yml` | 269618 | 100952 | — |

### Changes

- `lib/browser.js`: `launch(profileDir)` with the actions from this phase. The current tab is `context.pages().at(-1)`, so a new tab is followed without an event handler. Settle checks `document.readyState === 'complete'` instead of `waitForLoadState('load')`: a page restored from the back-forward cache fires no `load` event, and `back` took 5 s. `goBack` uses `waitUntil: 'commit'` for the same reason. A default action timeout of 30 s makes every command end, so the server queue cannot block forever.
- `lib/server.js`: rewritten. `POST /cmd`, allowlisted names, args of strings or booleans. Errors return only the first line of the message (Playwright adds a call log). `startLocal({ stateFile })` is the `--local` mode; the browser profile is `~/.cache/hushtab/profile`.
- `bin/hushtab-server.js`: updated to the new server, with `--local`, until phase 20 replaces it with `hushtab serve`. `bin/hushtab-remote-cli.js` still posts to `/run` and does not work with the new server; phase 20 deletes it.
- Chrome 158 installed in the container from Google's arm64 `.deb` (needed `apt-get update` first).

### Checks

- `npm test`: 65 pass, 3 skipped (e2e).
- `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/browser.test.js`: pass, 9.5 s, with the Chrome sandbox on.

## Review

| Reported | Fixed |
|---|---|
| `snapshot()` returns `{ url, title, tree }`, the spec says the tree only | No: the server reply needs `url` and `title` for the page header |
| Profile dir created with the default umask | Yes: `mkdirSync` and `chmodSync` to `0700` before launch |
| Sandbox off by default: Patchright adds `--no-sandbox` unless `chromiumSandbox` is `true` | Yes: `chromiumSandbox: process.env.HUSHTAB_NO_SANDBOX !== '1'` (confirmed in `coreBundle.js`) |
| A ref like `e1 >> css=body` chains selectors | Yes: refs must match `^(f\d+)?e\d+$` |
| `open` accepts `file:` URLs, so a remote server would return its own files | Yes: only `http:` and `https:` |
| `fill` with the string `"false"` as `submit` presses Enter | Yes: only `submit === true` |
| After `back` closes a tab, the newest tab, not the opener, becomes current | Yes: an explicit active tab, set to the opener on `back` and to new tabs on `page`; e2e covers a chain of three tabs |
| `close` has no timeout | Yes: covered by the next fix, the server drops a browser whose command times out |
| A timed-out command keeps the queue blocked | Yes: on timeout the browser is dropped and closed in the background, and the next command starts a new one; unit test added |
| A browser closed by the user stays cached and every command fails | Yes: `closed()` from the context `close` event, the server launches again; unit test added |
| Local state file left behind on SIGINT/SIGTERM, and a second server's file removed by the first | Yes: signal handlers remove the file, and only a file with our own token is removed; unit test added |
| Missing tests for the cases above | Yes: added where the stub can show them (timeout then next command, dead browser, foreign state file) and in e2e (ref shape, URL scheme, tab chain) |
