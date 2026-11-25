---
status: done
---
# Startpage search

Benchmark Hushtab local mode on Startpage (`https://www.startpage.com`), which serves Google's results with real result URLs.

Found in a manual check (one query, `patchright npm package`): the first `open` shows "Verifying your request…", a proof-of-work check of a few seconds. After it, the page has the same results as Google, with direct links (no `/goto` redirects).

## Harness

`bench/web-search.js`: add mode `local-startpage`:

- `line`: `Use hushtab-cli and search on https://www.startpage.com.`
- `tools: 'Bash'`, `allowed: 'Bash(hushtab-cli:*)'`, `cli: 'hushtab-cli'`, the same pre-check, `PATH` and `close` as `local`.
- Not in the default `--modes` list (the default stays `websearch,local,server`): it runs only when named.

No Startpage-specific hints in the prompt or the skill. How the agent gets past the check page is part of the result.

## Setup

None. Startpage shows no cookie dialog. Chrome and `DISPLAY=:99` are as for `local`.

## Run

1. Ask the user not to use Claude elsewhere during the run.
2. `DISPLAY=:99 node bench/web-search.js --modes local-startpage --into 2026-11-24T12-10-23-931Z` in the background. Wait for it to finish.
3. Check each run's stream: the agent's commands, any denials, the check page, and whether the URLs are real. A failed batch (the check page never passes, Chrome crash) is fixed and rerun with the same command.

## Report

- Commit the updated `summary.json` and `RESULTS.md`.
- In the conclusion of `RESULTS.md`, add a Startpage part: time, items, tokens, cost and usage against `local` (Google), the number of calls the agent needed, and whether the check page cost extra calls.

## Result

`bench/web-search.js`: mode `local-startpage` (`Use hushtab-cli and search on https://www.startpage.com.`, `Bash(hushtab-cli:*)`). The Chrome and `DISPLAY` pre-check now applies to every mode with `cli: 'hushtab-cli'`, so `local-startpage` gets it too. The default `--modes` is unchanged. `npm test` passes.

Run: `DISPLAY=:99 node bench/web-search.js --modes local-startpage --into 2026-11-24T12-10-23-931Z`.

| Run | Query | Result |
|---|---|---|
| 1 | `patchright npm package` | Failed. The agent opened with `--headless`. Startpage served "Access Temporarily Suspended". 2 calls, no JSON. |
| 2 | `Node.js 24 LTS release date` | Failed. Same as run 1, `--headless`, blocked on the search URL and the homepage. 3 calls. |
| 3 | `best hiking trails near Kraków` | 10 items, real URLs, 33 s, 6 calls, 105k tokens, $0.18. Headed. The "Verifying your request…" check cost 1 call (8 s wait plus `snapshot`). 1 call denied (`cd …; sed` on Claude Code's saved tool output). 2 `eval` calls spent on a hidden `div.result.h` with a `clev?` redirect link, then dropped. |

- A manual check confirmed that Startpage blocks headless Chrome and lets headed Chrome through its check. The user chose to keep the batch as the result, not to rerun it or forbid `--headless`.
- Run 3 against Google `local` run 3 (same query): 33 s vs 80 s, 10 vs 9 items, 105k vs 151k tokens, $0.18 vs $0.25.
- Batch: +3 points of the 5-hour window, $0.41 for 3 runs.
- `bench/RESULTS.md` has a Startpage part in the conclusion. `summary.json` has the `local-startpage` mode.

Usage: the 5-hour window went from 50% to 55% for this phase, before the review. The batch's own probes show 52% to 55%; the other 2 points are this session's work before the batch.

## Review

| Reported | Fixed |
|---|---|
| Stream cleanup `startsWith(`${mode}-`)` also matches `local-startpage-*.jsonl` when rerunning `local`, deleting its raw streams | Yes: matches `^<mode>-<n>.jsonl$` only |
| Conclusion misses the hidden `div.result.h` decoy with a `clev?` redirect link, which cost 2 `eval` calls | Yes: added to `RESULTS.md` and the Result table |
| Denied call read Claude Code's saved tool output, not the CLI's | Yes: wording fixed in both files |
| "Beat Google on every number" overstates 1 run per side, and the Google run ran in `auto` (its `grep`/`sed` calls would be denied in `dontAsk`) | Yes: headline toned down, caveat added |
| "Google did not block headless" needs the caveat that the earlier server batch was blocked headless | Yes: reworded |
| Usage comment at the top of `web-search.js` does not mention `local-startpage` | Yes: note added |
| `m in MODES` accepts inherited keys like `constructor` | Yes: `Object.hasOwn` |
| Denied column shows `-` for old runs and `0` for new ones without a legend | No: pre-existing, and `-` means "not recorded" as documented in phase 30 |
| Phase usage 50% to 55% vs batch probes 52% to 55% unexplained | Yes: noted that 2 points are this session's work before the batch |
