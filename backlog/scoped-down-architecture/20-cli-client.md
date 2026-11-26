---
status: done
---
# CLI client

`bin/hushtab.js`: one command for local and remote. It replaces `bin/hushtab-cli.js`, `bin/hushtab-remote-cli.js` and `bin/hushtab-server.js`.

## Modes

- `HUSHTAB_URL` set: remote. Needs `HUSHTAB_TOKEN`, as today. `redirect: 'error'` stays.
- Otherwise local: read `~/.cache/hushtab/server.json`. If it is missing, or `/health` fails, start `hushtab serve --local` detached (`spawn` of `process.execPath` with this file, no shell), then wait up to 10 s for the file and health.
- Chrome missing locally: `hushtab: Chrome is not installed here. Run \`hushtab install-browser\`, or set HUSHTAB_URL to use a Hushtab server.`

## Commands

The command set is in `meta.md`. Parse the args by hand, without `minimist` from patchright's client: positional args plus `--submit`, `--full` and `--help`. An unknown command or flag prints the short usage and exits 1.

- `install-browser`: runs `patchright-core`'s `cli.js install chrome` (check that this is the same Chrome install script the README's Security section describes, and update that section if not).
- `serve`: starts `lib/server.js` (env: `HUSHTAB_TOKEN`, `HUSHTAB_HOST`, `HUSHTAB_PORT`; `HUSHTAB_WORKSPACE` goes).
- `search` for now keeps today's Ecosia provider (URL plus JS parser). Phase 40 moves it to a site file.
- `find <text>`: render the page, print only the lines containing the text (case-insensitive) with their refs.
- `close` in local mode also stops the local server.

## Output

```
### Page
- URL: https://example.com/login
- Title: Sign in
### Page content
# Sign in e3
[textbox "Email"] e5
```

An error exits 1 with one line on stderr. `--json` goes (no use found in the skill).

## Rendering

`lib/snapshot-md.js` takes the JSON tree instead of YAML: delete `parse`, `parseKey`, `splitEntry` and `unquote`. Map the JSON fields (`level`, `checked`, `url`, `placeholder`, `cursor`, …) to what the renderer reads today, or adapt the renderer: take whichever diff is smaller. Move the parser wait (`lib/settle.js`) into the client: it polls `snapshot` while a site view is pending.

## Fixtures

Convert `test/fixtures/*.yml` to `.json` in the `ariaSnapshotJSON` shape with a one-off script that uses the old YAML parser before it is deleted. Do not commit the script. All `test/snapshot-md.test.js` and `test/search.test.js` expectations must stay byte-identical, apart from the header change above.

## Delete

`lib/wrapper.js`, `lib/commands.js`, `lib/file-args.js`, the three old bins, `test/wrapper.test.js`, `test/commands.test.js`, `test/e2e/commands.test.js`, `test/e2e/remote.test.js` (replaced by `test/e2e/browser.test.js` and a remote run of it against `hushtab serve`). `.gitignore`: drop `.playwright-cli/` and `.playwright/`. `package.json`: `bin: { "hushtab": "bin/hushtab.js" }`, and update the description.

## Checks

`npm test`; the e2e test locally, and again against `hushtab serve` through `HUSHTAB_URL`; one manual `hushtab search` and `hushtab open` on a real page.

## Result

### Changes

- `bin/hushtab.js`: the one command. Hand-written `parseArgs`: per-command arity and flags (`--full` on `snapshot`, `--submit` on `fill`, `--force` on `install-browser`, `--local` on `serve`), `--help`/`-h` anywhere. `search`, `find` and the text of `fill` take the rest of the line, so they need no quotes; a `search` query keeps dashed words (`python -django`). An unknown command or flag prints one error line and the usage on stderr, exit 1.
- Local mode: reads `~/.cache/hushtab/server.json`, checks `/health`, else spawns `hushtab serve --local` detached and waits up to 10 s. `close` with no local server running prints `browser closed` without starting one. Remote mode: `HUSHTAB_URL` plus `HUSHTAB_TOKEN`, `redirect: 'error'`.
- The Patchright error `Chromium distribution 'chrome' is not found` becomes the install hint, in local mode only.
- `snapshot <ref>` prints the subtree at the ref (needed by phase 30). `find` renders the whole page (no site view) and prints the matching lines, or `(no line contains "x")`.
- Output: an optional message line (`tab closed, back to the tab that opened it`), then `### Page` with `- URL:` and `- Title:`, then `### Page content`. Errors: `hushtab: <message>` on one line.
- The site-view wait (`lib/settle.js`) runs in the client after every page command: it polls `snapshot` on the server.
- `install-browser` runs `patchright-core/cli.js install chrome`: the same `libCli` install program the old `install-browser` called through the Playwright CLI client, so the README Security section stays accurate; only its command name changed.
- `lib/snapshot-md.js`: `parse`, `parseKey`, `splitEntry` and `unquote` replaced by `toNodes`, which maps the JSON tree to the renderer's nodes (state flags to `attrs`, `url`/`placeholder` to `props`, text of an element with props to a text child, as the YAML had it). The WebMCP prefix handling is gone with the daemon.
- `lib/search.js` deleted: `lib/sites.js` requires `lib/search/ecosia.js` directly, and `search` opens `searchUrl(query)`.
- Fixtures converted to `.json` (`ariaSnapshotJSON` shape) with a one-off script, not committed. A check script confirmed that `toNodes(json)` deep-equals the old `parse(yaml)` and that the Markdown is byte-identical, generic and Ecosia, for all four fixtures (69022, 7168/3117, 614, 100952 characters, as in the phase 10 baseline).
- Tests: inline YAML in `test/snapshot-md.test.js` converted to JSON nodes, all expectations unchanged. Removed with the code: the `convertOutput` tests, the YAML-escape case and the WebMCP case; the pending test now uses `onSite`. `test/search.test.js` tests the URL, the provider match, `parseArgs` and CLI errors. `test/e2e/browser.test.js` has a second test that drives `bin/hushtab.js` (open, find, click, back, fill `--submit`, `snapshot <ref>`, ref not found, close), locally in a temporary `HOME` or against `HUSHTAB_URL`.
- Deleted: `lib/wrapper.js`, `lib/commands.js`, `lib/file-args.js`, the three old bins, `test/wrapper.test.js`, `test/commands.test.js`, `test/e2e/commands.test.js`, `test/e2e/remote.test.js`. `package.json`: `bin: { "hushtab": "bin/hushtab.js" }`, new description. `.gitignore`: `.playwright-cli/` and `.playwright/` dropped.
- Not here: `run` and `sites` (phase 40, they need site files); Dockerfile, entrypoint and compose still name `hushtab-server` (phase 50); README, skill and bench still name `hushtab-cli` (phase 60).

### Checks

- `npm test`: 46 pass, 2 skipped (e2e).
- `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/browser.test.js`: 2 pass, local mode.
- The CLI e2e test against `hushtab serve` through `HUSHTAB_URL`: pass.
- Live: `hushtab search best hiking trails near Krakow` printed the Ecosia compact view; `hushtab open https://en.wikipedia.org/wiki/Markdown` and `hushtab find CommonMark` worked; `hushtab close` stopped the local server.
- The 5-hour usage could not be tracked: `statusline-input.json` has no `rate_limits.five_hour` field.

## Review

| Reported | Fixed |
|---|---|
| Two parallel CLI calls on a cold machine each start a local server on the same profile | Yes: an exclusive `server.json.lock` (`wx`, stale after 15 s); only its holder spawns, the others wait. Checked with two parallel `open`: one server |
| `fill`/`find` text words like `-Secret1` or `-webkit` were read as flags | Yes: for free-text commands only the command's own flags count; tests added |
| `--help`/`-h` anywhere won, also inside a query | Yes: help only as the first word or the command's only argument; test added |
| A failed follow-up `snapshot` poll failed a command that already ran | Yes: the last good page is printed with the "did not finish loading" note |
| Stale `server.json`: another service on that port would get the token and typed text | Yes: the state file counts only while its `pid` is alive (`process.kill(pid, 0)`) |
| `serve` crashed with a stack trace on a taken port | Yes: one-line `hushtab: listen EADDRINUSE ...`, exit 1; checked |
| `snapshot <ref>` on a subtree the filters drop printed nothing | Yes: prints `(ref eN has no visible content)` |
| State file path defined twice | Yes: `stateFile` exported from `lib/server.js` |
| `toNodes` drops children of a node with `url`/`placeholder` and `text` | No: `ariaSnapshotJSON` sets `text` only on nodes without children, and Playwright's YAML renderer also ignores children when `text` is set, so the old output was the same |
| Docker, bench and skill still name the old bins | No: phases 50 and 60 |
