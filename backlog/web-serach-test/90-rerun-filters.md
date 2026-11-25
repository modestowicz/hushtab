---
status: done
---
# Rerun Startpage and Ecosia with the filters

Measure the token savings of phases 60-80.

## Run

1. Keep the baseline: move `local-ecosia-*.jsonl` and `local-startpage-*.jsonl` from `bench/results/2026-11-24T12-10-23-931Z/` into a `before-filters/` subdir there (gitignored like the other streams). Copy the current `local-ecosia` and `local-startpage` entries of `summary.json` into the phase file's `## Result` as the baseline numbers, before they are overwritten.
2. Ask the user not to use Claude elsewhere during the run.
3. `DISPLAY=:99 node bench/web-search.js --modes local-ecosia,local-startpage --into 2026-11-24T12-10-23-931Z` in the background. Wait for it to finish.
4. Check each run's stream: commands, denials, whether the compact Ecosia view or the generic filters were used, `snapshot --full` calls, check pages, real URLs, and the size of every tool result against the same run before.

## Report

- `bench/RESULTS.md`: add a part "Snapshot filters and the Ecosia parser" to the conclusion: before and after per engine (wall time, Bash calls, cache-write tokens, total tokens, cost, 5-hour usage), the biggest tool result per run before and after, and whether result quality changed (same 10 URLs). Update the "Engines compared" table to the new numbers, keeping a note of the old ones.
- Commit `summary.json` and `RESULTS.md` with this phase.

## Result

5-hour window at start: 17%.

Baseline (before the filters, from `summary.json`; streams in `before-filters/`):

| Mode | Wall | Items | Cache write | Cache read | Output | Total tokens | Cost (3 runs) | 5-hour |
|---|---|---|---|---|---|---|---|---|
| `local-ecosia` | 14.0 s | 10 | 18,938 | 35,687 | 960 | 55,592 | $0.53 | +4 |
| `local-startpage` | 24.5 s | 10 | 21,739 | 64,488 | 1,330 | 87,567 | $0.64 | +4 |

| Run | Ecosia | Startpage |
|---|---|---|
| 1 `patchright npm package` | 15.4 s, 3 Bash, 14.1k cw, 56.5k total, $0.140 | 21.2 s, 3 Bash, 21.2k cw, 69.7k total, $0.200 |
| 2 `Node.js 24 LTS release date` | 13.5 s, 2 Bash, 16.0k cw, 42.3k total, $0.150 | 19.4 s, 2 Bash, 21.2k cw, 46.4k total, $0.194 |
| 3 `best hiking trails near Kraków` | 13.2 s, 3 Bash, 1 denied, 26.7k cw, 67.9k total, $0.244 | 33.0 s, 7 Bash, 1 denied, 22.8k cw, 146.6k total, $0.247 |

Rerun: `DISPLAY=:99 node bench/web-search.js --modes local-ecosia,local-startpage --into 2026-11-24T12-10-23-931Z`. All 6 runs returned 10 real URLs, with no denied calls. `.gitignore` now also covers `bench/results/*/before-filters/`.

| Mode | Wall | Bash calls | Cache write | Total tokens | Cost (3 runs) | 5-hour |
|---|---|---|---|---|---|---|
| `local-ecosia` | 16.4 s (14.0) | 2.3 (2.7) | 12,457 (18,938) | 42,618 (55,592) | $0.37 ($0.53) | +2 (+4) |
| `local-startpage` | 25.0 s (24.5) | 3 (4) | 21,506 (21,739) | 69,178 (87,567) | $0.62 ($0.64) | +3 (+4) |

- Ecosia: every `snapshot` gave the compact parser view (3.0-3.7k chars, was 4.9-23.1k). No `snapshot --full`, no pipes. Cache writes -34%, cost -30%. 2.4 s slower: all 3 `open`s hit Ecosia's new "Just a moment..." check page (HTTP 403), so the agents waited 5 s.
- Startpage: the Google ad iframe is gone, and there was no file spill, so run 3 dropped from 7 calls to 3. Run 3 still has one `admarketplace.net` ad link (1.7k chars; the host is not on the ad list). The run 1-2 snapshots are only 15-20% smaller (14.4-15.0k chars), and cache writes stayed flat. Run 2 got worse (2 calls and 46k tokens, now 3 calls and 68k). Two gaps:
  - The repeated-link filter keeps the first link per `href`. On Startpage, that is the site name, not the title. All 3 runs needed an extra `eval` to read the titles.
  - The "Visit in Anonymous View" proxy links are about half of each snapshot (7.8-8.5k chars).
  Not fixed in this phase: a fix needs another rerun. A possible follow-up: keep the link with the longer text, or add a Startpage parser.
- Quality: the same URLs as before in 7, 10 and 9 of 10 runs (Ecosia) and 9, 9 and 10 of 10 (Startpage). The batches were about 8 h apart. Some results changed at higher ranks too (Ecosia run 1: ranks 3, 8 and 10).
- `bench/RESULTS.md`: new part "Snapshot filters and the Ecosia parser". "Engines compared" shows the new numbers, with the old numbers in brackets. The older Startpage and Ecosia parts are marked as before the filters.
- 5-hour window (statusline): 17% before the phase, 24% after the run. The batch probes read 18% and 23%.

## Review

| Reported | Fixed |
|---|---|
| "No ads in any Startpage snapshot" is false: run 3 has an `Ads` block with a 1.7k-char `admarketplace.net` link | Yes: both texts now say only the Google ad iframe is gone, and name the remaining link |
| "About 2 hours after the first batches" is wrong: the streams are 14:28-14:48Z and 22:39-22:41Z | Yes: about 8 hours |
| "Only lower-ranked results changed" is false: Ecosia run 1 has new URLs at ranks 3, 8 and 10 | Yes: reworded |
| The Anonymous View proxy links are 650-900 chars each, not 1.1k; run 3 totals 8.5k | Yes |
| "15-20% smaller" holds only for Startpage runs 1-2; run 3 is 55% smaller than its 39 KB spill | Yes |
| "That is the whole total-token drop" hides that Startpage run 2 got worse (46k to 68k, 2 to 3 calls) | Yes: run 2 is named |
| "Its check page adds about 10 s and a call" is stale: Ecosia now hits a check page too; the 5-7 of 10 Google overlap was from the first Ecosia batch | Yes: reworded with the waits and snapshot sizes; the overlap names the first batch |
| The old Ecosia part does not say it is from before the filters | Yes: a line added under its heading |
| The top tables do not say the Startpage and Ecosia columns are the 22:40Z rerun | Yes, in the conclusion: the header text is regenerated by `save()` on every `--into` run, so a note there would be lost |
| WebSearch cost is $0.34 in the Startpage part, $0.33 elsewhere | Yes: $0.33 |
| Startpage run 3 "39 KB" in a column of characters | Yes: 39,300 |
| The 17% and 24% usage source is not stated; the probes say 18% and 23% | Yes: the statusline is named as the source, and the probe values are added |
