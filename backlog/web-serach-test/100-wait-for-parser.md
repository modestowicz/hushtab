---
status: done
---
# Wait for the site parser after open and goto

On Ecosia, the `open`/`goto` snapshot is taken before the results load (phase 70: the daemon's wait is hard-coded to `domcontentloaded` plus `load`). Sometimes the Cloudflare "Just a moment..." page (HTTP 403) shows first, and the agent waits by hand. Make `hushtab-cli` wait until the page's site parser can render it.

## Readiness

A page is **pending** when a site parser in `lib/sites.js` matches its URL but `render` returns `undefined`. A page with no matching parser, or one a parser renders, is **ready**. No per-site wait code: each parser's `render` already says whether the page looks as expected.

- `snapshotToMarkdown(yaml, { url })` in `lib/snapshot-md.js`: also tell the caller whether a parser matched and whether it rendered. Keep the string return for existing callers. Add an optional `onSite(matched, rendered)` callback in the options, or a second export; choose the smaller change.
- `convertOutput` in `lib/wrapper.js` passes the result on through its `options` (for example `options.pending = true`), so `bin/hushtab-cli.js` can read it after `program()` returns.
- `snapshot --full` and `--raw`/`--json` output: never pending (no parser runs).

## Helper

`lib/settle.js`, exporting `waitForParser({ run, isPending, timeoutMs = 10_000, intervalMs = 500 })`:

- `run()` runs one `snapshot` and resolves to `{ text, pending }`. It is injected, so tests pass a fake.
- Loop: wait `intervalMs`, call `run()`, stop when it is not pending or when `timeoutMs` has passed since the start. Resolve to the last `{ text, pending }`.
- Keep the timeout and interval as named constants. 10 s covers the 5 s Cloudflare check seen in phase 90.

The real `run` spawns `process.execPath bin/hushtab-cli.js [-s <session>] snapshot` (the same file, so the output goes through the same conversion), with the env from `prepare()`, and captures stdout. Pass on only the session flag (`-s`/`--session`) from the original argv.

## Hook into the CLI

In `bin/hushtab-cli.js`, for `open` and `goto` only:

- Buffer the converted output instead of printing it right away. Other commands keep printing as now.
- After `program()` returns: if the output is not pending, print it unchanged. If it is pending, call `waitForParser`. Print the first output with its `### Page content` section replaced by the last snapshot's section.
- On timeout, print the last snapshot (generic Markdown) and one line: `(page did not finish loading in 10 s)`.
- Errors (`console.error`, exit codes) behave as before.

## Tests

- `test/settle.test.js`: fake `run` that is pending twice then ready (3 calls); always pending (stops at the timeout, small values); ready on the first call (1 call).
- `test/wrapper.test.js` / `test/snapshot-md.test.js`: the Ecosia fixture with an Ecosia URL is ready; the same URL with a tree that has no `main` is pending; a non-Ecosia URL is never pending.
- `npm test` and `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js` pass. The e2e pages match no parser, so `open`/`goto` timing must not change (compare the run time before and after).
- Manual, headed on `DISPLAY=:99`: `hushtab-cli open "https://www.ecosia.org/search?q=patchright+npm+package"` prints the compact view in one call, 3 times. Record the time per call and how often the first snapshot was pending.

## Docs

- `skills/hushtab-cli/SKILL.md`: one line: on pages with a compact view, `open` and `goto` wait up to 10 s for it. The `run-code … waitForTimeout` example stays for other pages.
- `README.md`: the same, next to the compact view paragraph.

## Result

- `snapshotToMarkdown(yaml, { url, onSite })`: the optional `onSite(matched, rendered)` callback, also passed through the WebMCP tools prefix. `convertOutput` sets `options.page` (the inserted Markdown) and `options.pending` (a parser matched but did not render). `--full` and `--raw`/`--json` output never set `pending`.
- `prepare()` returns `wait: true` for `open` and `goto`, and `session` from `-s`/`--session`.
- `lib/settle.js`: `waitForParser({ run, timeoutMs, intervalMs })` with `TIMEOUT_MS = 10_000`, `INTERVAL_MS = 500`. No `isPending` parameter: `run()` already returns `pending`.
- Deviation from the plan: `run` calls the client's `program()` again in the same process (`[-s=<session>] snapshot`), not a child process. Its output goes through the same conversion, and `options.page` gives the new page content directly, so the CLI does not have to cut the `### Page content` section out of a child's stdout (page headings render as `###` too, so that cut would be ambiguous). Still no daemon patch and no patchright internals beyond `program()`, which the CLI already calls. A failed snapshot keeps the first output; the exit code of `open`/`goto` is kept.
- `bin/hushtab-cli.js`: `open`/`goto` buffer `console.log` output (errors still print at once), and print it after `program()`; when pending, the last snapshot's page content replaces the first one. On timeout, the generic Markdown is followed by `(page did not finish loading in 10 s)`. The `### Page` header (URL, title, console counts) is replaced by the last snapshot's too. While output is held, a client exit (unknown option, too many arguments) prints it first; an exit inside a snapshot (browser closed meanwhile) ends the wait and keeps the first output and its exit code.
- Chrome was missing after the container was recreated: reinstalled Google Chrome 158.0.8127.88 (arm64 `.deb`).
- Manual, headed on `DISPLAY=:99`, 3 times `open "https://www.ecosia.org/search?q=patchright+npm+package"` then `goto "https://www.ecosia.org/search?q=hushtab+browser"`, `close` in between: every call printed the compact view. The first snapshot was pending every time (6 of 6) and ready after 1 poll. `open` 3.3 / 2.7 / 2.4 s (includes the browser start), `goto` 2.0 / 1.9 / 2.0 s. No Cloudflare page showed in these runs, so the 10 s timeout was not hit live.
- `npm test`: 56 pass, 2 skipped (new: `test/settle.test.js`, pending tests in `test/snapshot-md.test.js`, `prepare` wait/session test in `test/wrapper.test.js`). `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js`: 95 pass; 21 s before the change, 23 / 21.3 / 21.7 s after.
- Ecosia parser (`lib/sites.js`): a finished search without results (a `main` paragraph with Ecosia's "didn't find any results" text, English only) renders a compact view with that line, so it is not pending. Without it, such a search waited the full 10 s (seen live: 12.6 s). A loading results page also has a `main` without articles, so `main` alone cannot mark it done.
- After the review fixes: no-results `goto` 1.3 s; `open --bogus` and `goto a b` print the help text again; e2e 95 pass, 23.3 s.
- The local Chrome profile lost the rejected Ecosia consent with the container: the cookie dialog shows again. The parser skips it (outside `main`).
- Docs: one line in `skills/hushtab-cli/SKILL.md`, one sentence in `README.md`.
- Usage: 27% to 43% of the 5-hour window.

## Review

| Reported | Fixed |
|---|---|
| Client validation errors (`open --bogus`, `goto a b`) call `process.exit` before the buffered help text is printed | Yes: an `exit` listener prints the held output; checked live |
| A snapshot during the wait can hit the client's `process.exit` (browser closed) and lose the first output | Yes: `process.exit` throws during the snapshot, so the wait ends with the first output and its exit code |
| The error path's `flush()` can wait up to 10 s | Yes: `flush(false)` prints without waiting |
| The `### Page` header comes from the first run, the content from the last | Yes: the header is replaced by the last snapshot's |
| A real zero-result Ecosia search counts as pending and waits 10 s, then shows a false note | Yes: the no-results paragraph renders a compact view; test added; checked live (1.3 s) |
| stderr prints at once while stdout is held, so their order can change | No: kept as is; errors stay immediate, as the plan asks |
| No tests for the CLI flush path (section replacement, timeout note, exit paths, session flag); no `run` rejection test | No: the flush path needs a live parser page, which the e2e pages do not have; checked manually instead. `waitForParser` passes a rejection on unchanged, and the caller's `catch` handles it |
