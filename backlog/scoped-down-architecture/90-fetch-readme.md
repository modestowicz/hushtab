---
status: done
---
# Web fetch comparison in README

Run `DISPLAY=:99 node bench/web-fetch.js` once (both modes, 1 run per task), with the browser on the virtual display. Do not commit `bench/results/`.

Before the run, note the 5-hour usage; if it is above 70%, block the phase so the run does not hit the limit midway. Do not use Claude elsewhere during the run.

Add `### Measured: page reading` to `README.md` under "Hushtab vs Claude WebSearch and WebFetch", after "Measured: search", in the same form:

- One line on the setup: `bench/web-fetch.js`, Claude Code sessions on Opus, the 3 task kinds, 1 run each.
- A table of means per task: time, tool calls, correct answers, total tokens, of them WebFetch's separate small-model call, cost for 3 tasks, 5-hour plan usage for 3 tasks.
- Two or three bullets on what the numbers show, including where WebFetch is better, and the bot-check task's outcome in each mode.
- The same note that 1 run per task gives rough numbers.

If the results contradict a claim in the README (the comparison table, "Why Hushtab"), change the claim to match the numbers. Copy the numbers into `## Result` here too, with the run date. Fill in the plan usage of one run in `bench/README.md`.

## Result

Run on 2026-11-26 (`DISPLAY=:99 node bench/web-fetch.js`, both modes, 1 run per task, Claude Code 2.1.323, Opus). 5-hour window 7% at the run's first probe.

| | webfetch | open |
|---|---|---|
| Mean wall time | 8,322 ms | 9,661 ms |
| Tool calls per task | 1 | 1 |
| Correct answers | 2 of 3 | 3 of 3 |
| Mean total tokens | 28,037 | 25,804 |
| Mean Haiku tokens (WebFetch's call) | 12,108 (32,063 / 4,261 / 0) | 0 |
| Total cost | $0.2237 | $0.3818 |
| 5-hour usage delta | +1 pp | +2 pp |
| 7-day usage delta | +1 pp | 0 pp |

- t3 (bot check): WebFetch got "The server returned HTTP 403 Forbidden", no Haiku call; the agent answered that it could not read the page. `hushtab open` returned the profile; answer "Anthropic PBC".
- No README claim was contradicted: "Few tokens" holds for total tokens (-8%), but Hushtab cost more ($0.382 vs $0.224), since the main model reads the page. The comparison table and "Why Hushtab" are unchanged; the cost difference is stated in the new section. Added `### Measured: page reading` to `README.md`.
- `bench/README.md`: one full run is about 3 pp of the 5-hour window.

## Review

| Reported | Fixed |
|---|---|
| "lowest token cost" and "Few tokens" overstate: tokens -8%, but cost +71% | Partly: the intro states a goal and "Few tokens" holds for tokens, so unchanged; the new section and the Result now state the higher cost |
| "a little faster" on open pages is wrong: open was faster on t1+t2 mean | Yes: dropped "faster" |
| 5-hour window before the run was 7% in summary.json, not 6% | Yes: 6% was the status line before the run; changed to the probe's 7% |
| 5-hour deltas come from whole-percent readings | Yes: noted in the rough-numbers line |
| Status still `inprogress`, no Review table | Yes: set done, table added |
