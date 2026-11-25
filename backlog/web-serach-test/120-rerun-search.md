---
status: done
---
# Benchmark the auto-wait and the search command

Measure phases 100 and 110 against the phase 90 Ecosia numbers.

## Harness

`bench/web-search.js`: add mode `local-search`:

- `line`: `Use hushtab-cli to search the web.` (no engine name: the `search` command picks it).
- `tools: 'Bash'`, `allowed: 'Bash(hushtab-cli:*)'`, `cli: 'hushtab-cli'`, the same pre-check, `PATH` and `close` as `local-ecosia`.
- Not in the default `--modes` list. Add it to the `Mode` typedef and the header comment.

Anonymize what the harness writes. `summary.json` and `RESULTS.md` were anonymized by hand after phase 90; the harness still writes the raw values and expects the old shapes, so fix it before the run:

- Plugins: write `plugins` as counts, `{ "thirdParty": n, "builtin": n }` (built-in ones are `cc-plugin-*`), not names. `RESULTS.md` header: `- Plugins: 2 third-party, 4 built-in`. The current code calls `summary.plugins.includes` and `.join` on what is now an object, so `--into` would crash.
- Queries: keep the real queries only in `QUERIES` (the prompt needs them). Write each as its label everywhere else: `q1 (npm package)`, `q2 (release date)`, `q3 (local places)`, in `summary.queries`, `runs[].query` and the console log.
- No container paths, session ids or uuids in either file; `parseRun` already drops them, keep it so.
- Extend `test/bench.test.js` for both. `test/fixtures/bench-run.jsonl` is already anonymized (generic plugins, example URLs, no ids): keep it so if you change it.

## Run

1. Keep the baseline: move `local-ecosia-*.jsonl` from `bench/results/2026-11-24T12-10-23-931Z/` into `before-wait/` there, and add `bench/results/*/before-wait/` to `.gitignore`. Copy the current `local-ecosia` entry of `summary.json` into `## Result` before it is overwritten.
2. Ask the user not to use Claude elsewhere during the run.
3. `DISPLAY=:99 node bench/web-search.js --modes local-ecosia,local-search --into 2026-11-24T12-10-23-931Z` in the background. Wait for it to finish. About 8 points of the 5-hour window.
4. Check each run's stream: which commands were used (`search` or `open`, any manual wait or second `snapshot`), denials, Cloudflare check pages, whether the auto-wait timed out, real URLs, and the size of every tool result.

`local-ecosia` agents may use `search` too, since the skill now lists it. Do not forbid it; record which command each run used.

## Report

- `bench/RESULTS.md`: add a part "Auto-wait and the search command": `local-ecosia` before and after, and `local-search`. Per mode: wall time, Bash calls, cache-write tokens, total tokens, cost, 5-hour usage, and the same 10 URLs or not. Add `local-search` to the "Engines compared" table.
- Anonymize the hand-written parts too: no plugin names, real queries, local paths, session ids, the user's locale (for example a localized check page title) or result URLs that give away a query. Refer to queries by their labels, and use `example.org` for sample links.
- Before committing, grep `summary.json` and `RESULTS.md` for the real queries, plugin names, `/home`, `/Users`, `/tmp` and `session`.
- Commit `summary.json` and `RESULTS.md` with this phase.

## Result

5-hour window at start: 25% (statusline).

Baseline `local-ecosia` (phase 90, from `summary.json`; streams in `before-wait/`):

| Run | Wall | Bash | Cache write | Total tokens | Cost |
|---|---|---|---|---|---|
| q1 (npm package) | 17.5 s | 3 | 12,407 | 52,287 | $0.125 |
| q2 (release date) | 15.5 s | 2 | 12,297 | 37,523 | $0.120 |
| q3 (local places) | 16.3 s | 2 | 12,666 | 38,044 | $0.126 |
| Mean / total | 16.4 s | 2.3 | 12,457 | 42,618 | $0.371 |

Mean `duration_ms` 15,501, output 907, cache read 29,248, 10 items per run, 0 denials. 5-hour delta +2 (probes 18% and 20%), 7-day +0.

The first run was discarded: Claude was in use elsewhere during it, so its usage deltas were not clean (window 25% to 33%). It was rerun from 33% (statusline; the first probe of the rerun read 34%).

Harness: `bench/web-search.js` has the `local-search` mode (`Use hushtab-cli to search the web.`, not in the default `--modes`). `plugins` is written as `{ thirdParty, builtin }` counts (built-in: `cc-plugin-*`), and queries as their labels in `summary.queries`, `runs[].query` and the console; the real text is in `QUERIES` for the prompt, and in the gitignored raw streams. `--into` on an older summary recounts its plugins and relabels its queries. `test/bench.test.js` covers the counts, the labels in the report, and no session ids, uuids or paths in `parseRun`'s output. `.gitignore` covers `bench/results/*/before-wait/`.

Rerun: `DISPLAY=:99 node bench/web-search.js --modes local-ecosia,local-search --into 2026-11-24T12-10-23-931Z`. All 6 runs returned 10 real URLs, with no denied calls.

| Mode | Wall | Bash calls | Cache write | Total tokens | Cost (3 runs) | 5-hour |
|---|---|---|---|---|---|---|
| `local-ecosia` | 15.4 s (16.4) | 1 (2.3) | 12,215 (12,457) | 24,444 (42,618) | $0.345 ($0.371) | +2 (+2) |
| `local-search` | 15.2 s | 1 | 12,185 | 24,391 | $0.344 | +3 |

- Commands: every `local-ecosia` run made one `open`, every `local-search` run one `search`. No `local-ecosia` agent used `search`. No second `snapshot`, manual wait, `snapshot --full` or `close`. Tool results 3.2-3.6k chars, all the compact Ecosia view.
- No tool result shows the "Just a moment..." check page (all 3 baseline runs had it). No auto-wait timeout. The stream does not show whether the auto-wait polled.
- Tokens: -43% total, from 2 turns instead of 3-4 (cache reads 29k to 11.5k). Cache writes -2%, cost -7%.
- URLs: Ecosia after vs before 7, 10 and 9 of 10 the same. `search` vs `open` in the same batch: 10, 4 and 10; q1 and q3 in the same order. The q2 gap is not explained by the encoding (`search` uses `%20`, the agents `+`): in a manual check, the `%20` URL gave the other set on its first load and the `open` set on the second; the `+` URL gave the `open` set both times. Likely Ecosia's own variance for a URL it has not cached.
- `bench/RESULTS.md`: new part "Auto-wait and the search command"; "Engines compared" has a `Hushtab search` column, and the Ecosia column shows the new numbers with phase 90 in brackets.
- 5-hour window: probes 34% and 36% (`local-ecosia`), 36% and 39% (`local-search`). Phase total, including the discarded batch: 25% to 39%, 14 points.

## Review

| Reported | Fixed |
|---|---|
| The `QUERIES` comment says everything on disk uses the label, but the raw streams hold the query text, session ids and paths | Yes: the comment and the phase text now name the gitignored streams |
| `--into` on a summary from before the anonymizing keeps the plugin names array (report prints `undefined` counts) and the real `queries` | Yes: an old array is reset and recounted, and `queries` is always written as labels |
| The permission-mode report test passes the old `plugins: []` shape and does not check the Plugins line | Yes: passes `null` and asserts `- Plugins: none` |
| `RESULTS.md` keeps a q1 result address (`npmjs.com › ~ofshare`) from an older part | Yes: `example.org › ~user` |
| "The before runs differ in 0-3 URLs" compares after with before, not before with before | Yes: reworded |
| "Rerun from 33%", but the first rerun probe read 34% | Yes: 33% is the statusline reading before the rerun; the probe value is added |
