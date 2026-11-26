---
status: done
---
# Catalogue comparison in README

Run `DISPLAY=:99 node bench/catalogue.js` once (all 3 modes, 1 run per page), with the browser on the virtual display. Do not commit `bench/results/`.

Before the run, note the 5-hour usage. One run is about 30 sessions, about 15 points: if usage is above 60%, block the phase so the run does not hit the limit midway. Do not use Claude elsewhere during the run. Check afterwards that `~/.config/hushtab/sites/` holds no bench files.

Add `### Measured: catalogue pages` to `README.md` under "Hushtab vs Claude WebSearch and WebFetch", after "Measured: page reading", in the same form:

- One line on the setup: `bench/catalogue.js`, Claude Code sessions on Opus, 2 plant catalogues (one open, one behind a bot check), 5 pages each, the same 3 fields per page, 1 run each.
- A table of means per page, one column per mode: time, tool calls, fields correct (of 3), total tokens, of them WebFetch's separate small-model call, cost for 10 pages, 5-hour plan usage for 10 pages. Show the open catalogue and the bot-check one separately where they differ a lot (fields correct, tokens).
- Two or three bullets on what the numbers show: what the site file saves against `open`, how `open-site` compares with WebFetch on the open catalogue, and the bot-check outcome per mode. Say where WebFetch is better.
- A note that the site files were written beforehand and their writing cost is not counted, and that 1 run per page gives rough numbers, with plan usage read in whole percent.

If the results contradict a claim in the README ("Why Hushtab", the comparison table, "Shorter on every revisit"), change the claim to match the numbers. Copy the numbers into `## Result` here too, with the run date. Fill in the plan usage of one run in `bench/README.md`.

Note from the phase 100 review: all modes share the browser profile, so `open-site` (run after `open`) may get the Gardenia Cloudflare cookie from `open`. Mention it in the README note if Gardenia's numbers differ between the two modes.

## Result

Run on 2026-11-26 (`bench/results/2026-11-26T12-38-51-540Z/`, not committed), all 3 modes, 1 run per page. 5-hour usage before: 12% in the statusline, 13% by the first probe; the run used 15 points (probes 13, 17, 23, 28%). `~/.config/hushtab/sites/` is empty afterwards.

| Mean per page | webfetch | open | open-site |
|---|---|---|---|
| Wall time | 13.5 s | 12.8 s | 10.8 s |
| Tool calls | 1.1 | 1.1 | 1.0 |
| Fields correct, NCSU | 3.0 | 3.0 | 3.0 |
| Fields correct, Gardenia | 0.0 | 3.0 | 3.0 |
| Total tokens, NCSU | 47,055 | 24,709 | 24,143 |
| Total tokens, Gardenia | 18,342 | 29,823 | 21,941 |
| Haiku tokens, NCSU | 30,792 | 0 | 0 |
| Cost, NCSU | $0.0803 | $0.1201 | $0.1151 |
| Cost, Gardenia | $0.0797 | $0.1396 | $0.0967 |
| Cost for 10 pages | $0.7996 | $1.2983 | $1.0591 |
| 5-hour usage for 10 pages | +4 pp | +6 pp | +5 pp |

- WebFetch got HTTP 403 on all 5 Gardenia pages (one reply explained the 403 instead of JSON: `answer not JSON`).
- Agents in both hushtab modes mostly ran `hushtab open <url> >/dev/null; hushtab find "..."`, so on NCSU the site file changed little (-2%). On Gardenia, 3 `open` runs (gardenia 1, 2, 5) printed the full page before `find` (gardenia 4 piped it to `grep`), which the site file avoids (-26%).
- README: "Measured: catalogue pages" added; the "Shorter on every revisit" claim now says where the site file saves and where it does not. `bench/README.md` has the run's plan usage.

## Review

| Reported | Fixed |
|---|---|
| "keeps only the plant's facts block" is wrong for the NCSU file (all headings and lists) | Yes: the setup line names what each file keeps and its size |
| "cost by a third" is generous (-31%) | Yes: -31% |
| "saves where the agent would otherwise read the whole page" reads as if the site file changes the agent's commands | Yes: says it only makes `open`'s output smaller |
| "printed the full page" is loose for gardenia 1 (Claude Code saved the output to a file, the agent grepped it) | Yes: said so |
| The 26% headline rests on 5 runs and on how the agent ran the commands | Yes: "Why Hushtab" names the 5 runs and the `/dev/null` case; the README notes a Gardenia `open` run that beat every site file run |
| Time and tool call rows mix both catalogues, WebFetch's include its failed runs | Yes: noted above the table |
| "5-hour usage before: 12%" does not match the first probe (13%) | Yes: both readings and all probes given |
| bench/README "used about 15 points" reads as a general figure | Yes: dated |
| The cookie may explain why `open-site` was faster (reported by the review skill) | No: the reviewer rejected it itself; `open-site` was about 2 s faster on both catalogues, so the cookie does not explain it |
