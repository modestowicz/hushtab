---
status: done
---
# Command allowlist

Expose only the Playwright CLI commands that work under Patchright. Block the rest before the daemon sees them.

## Initial lists

Commands from the `patchright-core` 1.64.3 help (`lib/tools/cli-client/help.json`).

Allowed, pending the live check:

- Core: `open`, `close`, `goto`, `type`, `click`, `dblclick`, `fill`, `drag`, `drop`, `hover`, `select`, `upload`, `check`, `uncheck`, `snapshot`, `find`, `eval`, `dialog-accept`, `dialog-dismiss`, `resize`, `run-code`, `delete-data`
- Navigation: `go-back`, `go-forward`, `reload`
- Keyboard and mouse: `press`, `keydown`, `keyup`, `mousemove`, `mousedown`, `mouseup`, `mousewheel`
- Output: `screenshot`
- Tabs: `tab-list`, `tab-new`, `tab-close`, `tab-select`
- Storage: `state-load`, `state-save`, `cookie-*`, `localstorage-*`, `sessionstorage-*`
- Emulation: `set-color-scheme`, `set-reduced-motion`, `set-forced-colors`, `set-contrast`, `set-media`, `clear-*` counterparts
- Network: `requests`, `request`, `request-headers`, `request-body`, `response-headers`, `response-body`, `route`, `route-list`, `unroute`, `network-state-set`
- Video: `video-start`, `video-stop`, `video-chapter`, `video-show-actions`, `video-hide-actions`
- Sessions and setup: `list`, `close-all`, `kill-all`, `config-print`, `install-browser`

Blocked, with the reason printed in the error:

- `console`: Patchright disables the CDP Console domain, so no console messages exist.
- `pdf`: Chrome makes PDFs only in headless mode, and Hushtab runs headed by default. Allow it only in a `--headless` session if the live check passes; otherwise block it.
- `tracing-start`, `tracing-stop`: Patchright's known bugs list traces that hang.
- `recording-start`, `recording-stop`, `generate-locator`, `highlight`, `show`, `pause-at`, `resume`, `step-over`, `tray`: recorder, dashboard and test-debugging tools. They rely on exposed bindings and init scripts, which Patchright breaks. They are also not needed to browse.
- `attach`, `detach`: they connect to a browser Hushtab did not launch, which skips the Patchright launch settings.
- `install`: it installs Playwright CLI skills, not Hushtab's.
- `webmcp-list`, `webmcp-call`: experimental, and they depend on page bindings.

## Implementation

- `lib/commands.js`: one `blocked` map, command -> reason. Check `args._[0]` before `program()`. Print `hushtab-cli: '<cmd>' is not available: <reason>` and exit 1.
- Remove blocked commands from the help output. Filter the loaded `help.json` data if `program()` reads it from a path the wrapper can intercept. Otherwise post-filter the printed help text.
- Document in the README: `eval` runs in Patchright's isolated world by default, so page globals set by page scripts are not visible.

## Live check

- `test/e2e/commands.test.js`: a local `node:http` fixture page (form, links, dialog, iframe, two tabs, a cookie). Run each allowed command once through `hushtab-cli` and assert exit code 0 and expected output.
- Move a command that fails or hangs (timeout 30 s) to `blocked`, with the observed reason.
- Unit test: every blocked command exits 1 without starting a daemon.

## Result

- `lib/commands.js`: the `blocked` map, `blockedError()` and `filterHelp()`. `prepare()` in `lib/wrapper.js` returns the error for a blocked command (first positional of the client's own parse, so `-s x console` and `--help console` are caught too); `bin/hushtab-cli.js` prints it and exits 1 before `program()` runs.
- Help: `filterHelp()` deletes blocked entries from the cached `help.json` object, the one `program()` reads, and removes their lines and the sections left empty (`WebMCP:`) from the global help.
- Blocked: `console`, `tracing-start`, `tracing-stop`, the recorder and debugging tools, `attach`, `detach`, `install`, `webmcp-list`, `webmcp-call`, with the reasons from the list above.
- `pdf` is allowed: Chrome 158 makes PDFs in headed mode too (`%PDF-` file, headed and headless).
- The README note on `eval` moved to phase 50, which writes the README. Checked: `eval "window.pageGlobal"` prints `undefined` for a global the page set.
- Tests: `test/commands.test.js` (every blocked command exits 1 with its message and no stdout; help filtering). `test/e2e/commands.test.js` runs every allowed command against a `node:http` fixture (form, select, checkbox, file input, dialog, drag and drop, iframe, two pages, a cookie, a fetch). It is skipped unless `HUSHTAB_E2E=1`; `HUSHTAB_E2E_HEADLESS=1` runs it headless. It runs in its own temp dir, removed afterwards, and does not run `close-all` or `kill-all`: they stop every session and daemon on the machine. Both were checked by hand.
- `run-code` still reaches the blocked features through the Playwright API (for example `page.context().tracing.start()`). The block only gives a clear error for the commands themselves.

### Live check

- All 94 checks pass, headed on `:99` and headless with no display, with `PLAYWRIGHT_MCP_SANDBOX=false` (see phase 10). No allowed command had to move to `blocked`.
- Not Patchright issues, handled in the test: a response body is gone after the page that made the request reloads (Playwright behavior), so the test reads the newest request; `request-body` of a GET is empty.
- `list` sometimes printed its output and then did not exit for 30 s: the client leaves a handle open, and its own `cli.js` does not exit either. `bin/hushtab-cli.js` now exits once stdout is flushed after `program()` resolves. Three full runs after the change passed.
- `snapshot` exits 1 while a dialog or file chooser is open, and `delete-data` also stops the browser; the test handles both.

## Review

| Reported | Fixed |
|---|---|
| The e2e test runs `close-all` and `kill-all`, which stop every session and daemon on the machine | Yes: removed, cleanup is `-s=e2e close` |
| The second `open` in the e2e test ignores `HUSHTAB_E2E_HEADLESS` | Yes: confirmed by a failing run without a display, now passes |
| A blocked list lets new commands from a `patchright-core` upgrade through unchecked | No: the plan defines a blocked list, and `patchright-core` is pinned exactly, so an upgrade is a deliberate step that reruns the e2e test |
| `run-code` reaches blocked features through the Playwright API | No: `run-code` is allowed on purpose; the limit is documented in the Result |
| The unit test does not prove that no daemon starts, and spawns about 20 processes | Yes: asserts `prepare()` returns the error for each command, one spawn checks the exit code |
| `check` returns a value `t.test()` drops, and `step` ignores the snapshot exit code | Yes: return removed, snapshot exit code asserted |
| The e2e temp dir with `state.json` (cookies) is never removed | Yes: removed in `finally` |
| Help is changed in two places (`filterHelp`, `brandHelp`) that a new entry point must both call | No: the only entry point is `bin/hushtab-cli.js`; the phase 40 server runs that binary |
