---
status: done
---
# Open waits for the page to settle

On Ecosia, `open` takes its snapshot before the results load (they come in by script after `load`), so the agent always spends a second call on a wait plus `snapshot`, and the first snapshot (2.4-3.1k chars of page chrome) is wasted.

## Investigate

1. Read how the patchright CLI client and daemon run `open`/`goto` and when they take the snapshot (`node_modules/patchright-core/lib/tools/`, `coreBundle.js`): which wait (`load`, `domcontentloaded`, network idle) and any settle delay. Check for an existing option or env var (`PLAYWRIGHT_MCP_*`, config keys such as a navigation `waitUntil` or a snapshot delay).
2. Measure on Ecosia (`patchright npm package`, hiking query) and Startpage, headed on `DISPLAY=:99`: does `open` output already contain the results with that option?

## Implement only if simple

If the daemon has a setting (config or env) that makes `open`/`goto` wait for network idle or a short settle, set it in `prepare()` in `lib/wrapper.js` the same way as the other `PLAYWRIGHT_MCP_*` overrides, with a unit test in `test/wrapper.test.js`. Check that it does not slow down `open` on simple pages by more than about 1 s (e2e `commands.test.js` timing before and after), and that a page that never goes network-idle still returns (timeout).

Do not patch `node_modules` or wrap the daemon. If no setting exists, or it needs more than a config/env override, change nothing: document what was found under `## Result` and set the phase `done`.

## Result

No setting exists, so nothing is changed.

- `open <url>` runs `goto <url>` in the new session (`lib/tools/cli-client/program.js:134`), and `goto` is the daemon's `browser_navigate` tool. It calls `Tab.navigate()` (`coreBundle.js`, `async navigate(url3)`): `page.goto(url, { waitUntil: "domcontentloaded" })`, then `waitForLoadState("load", { timeout: 5e3 })`, then the snapshot. The `waitUntil` is hard-coded; there is no network-idle wait and no settle delay on this path. The `load` wait swallows its timeout, so a page that never fires `load` still returns after 5 s. The snapshot capture (`captureSnapshot`) waits only for tab initialization, open modal dialogs and a page evaluate (WebMCP tools), not for idle.
- `timeouts.settle` (`PLAYWRIGHT_MCP_TIMEOUT_SETTLE`, `--timeout-settle`, default 500 ms) is used only by `waitForCompletion()`, which wraps actions such as `click`, `type` and `press`, not navigation. There it waits the settle time, then up to 10 s for `load` after a navigation request, or up to 5 s for in-flight document, script, xhr and fetch requests plus a second settle. `timeouts.navigation` only sets the timeout of `goto`, `reload`, `go-back` and `go-forward`. No other built-in `PLAYWRIGHT_MCP_*` variable or config key changes the navigation wait. `PLAYWRIGHT_MCP_INIT_PAGE` (`browser.initPage`) loads a user module on each new page, which could add page listeners; that is code run inside the daemon, which this phase excludes.
- Measured on Ecosia, headed on `DISPLAY=:99`, 3 `goto` runs each, after the Cloudflare check had passed (a fresh `open` first gets "Just a moment...", HTTP 403):

  | `PLAYWRIGHT_MCP_TIMEOUT_SETTLE` | Time per `goto` | Results in the output |
  |---|---|---|
  | unset (500) | 1.0-1.5 s | 1 of 3 (when `load` came late) |
  | 3000 | 1.0-1.1 s | 0 of 3 |

  An earlier single pair (`patchright npm package` query) had the results with 3000 and not without; the repeat shows that was timing, not the setting.
- Startpage was not measured: with no setting to compare, a measurement would not change the outcome.
- What remains for agents: `goto` or `open`, then a short wait (`run-code` with `page.waitForTimeout`) and `snapshot`. Phase 80's Ecosia parser makes that second snapshot small; the first one stays page chrome.

## Review

| Reported | Fixed |
|---|---|
| `timeouts.navigation` also applies to `reload`, `go-back`, `go-forward` | Yes: Result corrected |
| The 5 s `load` wait swallows its timeout silently | Yes: noted in Result |
| Result did not say what the snapshot capture waits on | Yes: added |
| `PLAYWRIGHT_MCP_INIT_PAGE` can add any wait through user code | Yes: named in Result as excluded (code in the daemon, which the plan rules out) |
| `waitForCompletion` details (5 s request wait, 10 s `load`, two settles) omitted | Yes: added |

Usage: 11% to 12% of the 5-hour window.
