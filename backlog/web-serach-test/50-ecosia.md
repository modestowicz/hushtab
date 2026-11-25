---
status: done
---
# Ecosia search

Benchmark Hushtab local mode on Ecosia (`https://www.ecosia.org`), which serves Google's results with real result URLs.

Found in a manual check (one query, `patchright npm package`): the first `open` shows only a cookie consent dialog ("With your agreement, we and our 5 partners use cookies…"), and the results load a moment later. After that, the page has the same results as Google, with direct links (no redirects).

## Harness

`bench/web-search.js`: add mode `local-ecosia`, like `local-startpage`:

- `line`: `Use hushtab-cli and search on https://www.ecosia.org.`
- `tools: 'Bash'`, `allowed: 'Bash(hushtab-cli:*)'`, `cli: 'hushtab-cli'`, the same pre-check, `PATH` and `close` as `local`.
- Not in the default `--modes` list.

No Ecosia-specific hints in the prompt or the skill.

## Setup

Reject the Ecosia cookie consent once in the local profile, the same way as Google's. Run from an empty temp dir with `DISPLAY=:99`, so the shared profile is used:

1. `hushtab-cli open https://www.ecosia.org`, find the reject button in the output (the page language may be English or Polish), and click it with `hushtab-cli click`.
2. Wait 40 s before `hushtab-cli close`: Chrome writes cookies late, and a `close` right after the click loses them.
3. Open `https://www.ecosia.org/search?q=test` again and check that the dialog is gone.

Reject, do not accept: the Google profile also rejected its consent.

## Run

1. Ask the user not to use Claude elsewhere during the run.
2. `DISPLAY=:99 node bench/web-search.js --modes local-ecosia --into 2026-11-24T12-10-23-931Z` in the background. Wait for it to finish.
3. Check each run's stream as in the Startpage phase.

## Report

- Commit the updated `summary.json` and `RESULTS.md`.
- In the conclusion of `RESULTS.md`, add an Ecosia part, and a short comparison of the three Hushtab engines (Google, Startpage, Ecosia) and WebSearch: which gives Google-quality results at the lowest time and token cost. Note that the Google runs used the `auto` permission mode and the Startpage and Ecosia runs used `dontAsk`.

## Result

- `bench/web-search.js`: mode `local-ecosia` (`Use hushtab-cli and search on https://www.ecosia.org.`, `Bash(hushtab-cli:*)`), not in the default `--modes`. `npm test` passes.
- Setup: in the shared local profile, `open https://www.ecosia.org` showed the consent dialog in English; clicked `Reject non-essential`, waited 40 s, closed. Reopening `https://www.ecosia.org/search?q=test` showed results with direct links and no dialog.
- Run: `DISPLAY=:99 node bench/web-search.js --modes local-ecosia --into 2026-11-24T12-10-23-931Z`.

| Run | Query | Result |
|---|---|---|
| 1 | `patchright npm package` | 10 items, real URLs, 15 s, 3 calls (`open`, wait plus `snapshot e94`, `close`), 57k tokens, $0.14. |
| 2 | `Node.js 24 LTS release date` | 10 items, real URLs, 14 s, 2 calls (`open`, wait plus `snapshot \| head -80`), 42k tokens, $0.15. |
| 3 | `best hiking trails near Kraków` | 10 items, real URLs, 13 s, 3 calls, 68k tokens, $0.24. 1 denied: wait plus `snapshot \| sed -n …`; retried as a plain `snapshot`. |

- No run showed the consent dialog or a check page.
- Batch: +4 points of the 5-hour window, $0.53 for 3 runs.
- `bench/RESULTS.md` has an Ecosia part and an engine comparison: Ecosia gives Google-quality results as fast as WebSearch (14 s vs 15 s), with 56k tokens vs 33k (WebSearch), 88k (Startpage) and 256k (Google).

## Review

| Reported | Fixed |
|---|---|
| `RESULTS.md` says every run waited and took a combined `snapshot`; run 3's combined call was denied and its `snapshot` had no wait | Yes: reworded |
| WebSearch cost for 3 is $0.33 (per-run sum 0.33498), not $0.34 | Yes |
| "Google-quality results" is not backed by the 5-7 of 10 URL overlap with Google | Yes: says "Google's results" and explains the overlap |
| "WebSearch results come from its own backend" is not in the streams | No: the main conclusion already states it from the earlier analysis; kept consistent |
| Phase not done, nothing committed | Yes: done and committed with this table |
| `npm test` and setup claims not verifiable from the results dir | No: both ran in this session (test output and setup commands in its log) |
| No-dialog claim for run 3's large snapshot not confirmed | No: a grep for the dialog text found 0 matches in all 3 streams, including run 3 |
