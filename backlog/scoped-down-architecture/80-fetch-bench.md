---
status: done
---
# Web fetch benchmark

A benchmark that compares Claude Code's built-in WebFetch tool with `hushtab open`, built like `bench/web-search.js`, so the comparison can be rerun later. No results are committed: they go to `bench/results/` (already gitignored).

## Shared code

Move the code both benchmarks need from `bench/web-search.js` into `bench/claude.js`, without changing what it does:

- `runClaude`, `tempDir`, `probe`, `precheck` (the Chrome and `DISPLAY` check), `delta`, `mean`, `fmt`, `pp`, `save`.
- `parseRun` without the answer check: it returns the session numbers (version, plugins, MCP servers, durations, turns, cost, tokens summed over every model, tool calls, denials, 5-hour and 7-day windows) plus the answer text. Each benchmark scores the answer itself.
- `modeStats` and `report` take the benchmark title and the score row (label and getter) as arguments; everything else in them stays.
- The run loop in `main` (probe, runs per task, `hushtab close` after each hushtab run, save after each mode), with the modes, tasks, prompt and scorer passed in.

`bench/web-search.js` keeps its modes, queries, prompt, `findArray` and URL counting, and its output stays the same. `test/bench.test.js` keeps passing, with the imports updated.

## `bench/web-fetch.js`

Modes:

| Mode | Tools | Prompt line |
|---|---|---|
| `webfetch` | `WebFetch`, allowed `WebFetch` | Use the WebFetch tool. |
| `open` | `Bash`, allowed only `Bash(hushtab:*)`, with `skills/hushtab/SKILL.md` appended to the system prompt | Use hushtab to read the page. |

Tasks (`TASKS`, each with a label, a URL, a question and the regexes a correct answer must all match). The answers must be stable over time:

1. `t1 (article)`: `https://en.wikipedia.org/wiki/Markdown`, "Who created Markdown, and in which year?" — `/Gruber/i`, `/2004/`.
2. `t2 (table)`: `https://nodejs.org/en/about/previous-releases`, "What is the codename of Node.js 22?" — `/Jod/i`.
3. `t3 (bot check)`: a page that blocks automated clients. Pick it during implementation: a public page where `curl` with a browser User-Agent gets a 403 or a challenge page, and `hushtab open` gets the content; its question must have a stable answer. Record the page and the curl result in `## Result`. If no such page is found in about 15 minutes, block the phase.

Prompt:

```
Open this page: <url>
<mode line>
Answer from the page only: <question>
Reply with only a JSON object {"answer": "..."}, no other text.
```

Score per run: `correct` when the answer parses and matches every regex of the task; `failed` as in web-search (no result event, error, timeout, answer not JSON). Per mode: correct answers out of runs, in place of web-search's mean items. Everything else (time, tokens over every model, so WebFetch's separate small-model call counts, cost, tool calls, denials, plan usage probes) is measured as in web-search.

Same CLI as web-search: `--modes webfetch,open`, `--repeats 1`. Model Opus, `--permission-mode dontAsk`, empty temp cwd, `--no-session-persistence`, `HUSHTAB_URL`/`HUSHTAB_TOKEN` removed from the env. `summary.json` and `report.md` hold task labels only, not URLs or answers.

## Tests

In `test/bench.test.js`, without a real session: the web-fetch scorer on a correct answer, a wrong answer, an answer that is not JSON and a fenced JSON answer; `report` with the web-fetch title and the correct-answers row.

## Docs

`bench/README.md`: one section per benchmark, the shared requirements, output and notes once. Add the web-fetch modes, tasks, scoring, run commands and the estimated plan usage (filled in by phase 90).

Do not run the benchmark in this phase; check it only with the tests and `node bench/web-fetch.js --modes nosuchmode` (argument error).

## Result

- `bench/claude.js`: the shared session code (`parseRun` returning the answer text, `scored`, `runClaude`, `probe`, `precheck`, `modeStats`, `report`, `parseArgs`, `save` and the run loop `main`). The benchmark title, task names (`query`/`queries` or `task`/`tasks`), the token note and the score row go in one `Bench` object passed to `modeStats`, `report` and `main`, so web-search's summary keys stay `queries`/`query`.
- `bench/web-search.js`: modes, queries, prompt, `findArray` and the URL-counting scorer. It still exports `parseRun`, `modeStats` and `report`, so `test/bench.test.js` needed no import change. Its `summary.json` and `report.md` are byte-identical to the old code's on the fixture (checked with a script comparing both versions). Only the console line per run changed: `items 2` in place of `2 items`.
- `bench/web-fetch.js`: modes `webfetch` and `open`, the 3 tasks, the prompt, `findAnswer` (fenced block or first `{...}` with a string `answer`) and the scorer (`correct`, or failed `answer not JSON`). The report row is "Correct answers (of runs)", the per-run column "Correct" (yes/no).
- t3 page: `https://www.crunchbase.com/organization/anthropic`, question "What is the legal name of the company?", expected `/Anthropic PBC/i`. On 2026-11-26, `curl` with a Chrome 131 User-Agent got HTTP 403, a 5.6 KB Cloudflare "Attention Required!" page. `hushtab open` got the profile (cookie banner rejected), with "Legal Name Anthropic PBC" in Details. Other candidates that gave 403 to curl: G2, Glassdoor, Etsy, idealista, investing.com, WhoScored.
- Tests: 3 new ones in `test/bench.test.js` (scorer on a correct, wrong, non-JSON and fenced answer; report with the web-fetch title, task label and correct row, no URL; a failed session with a matching answer in its error text scores nothing). `npm test`: 57 pass, 2 skipped. `node bench/web-fetch.js --modes nosuchmode` prints `unknown mode: nosuchmode`, exit 1.
- `bench/README.md`: one section per benchmark and a common section for requirements, output and notes. The web-fetch plan usage line says "not measured yet", for phase 90.
- 5-hour window: 3% at the start, 5% at the end.

## Review

| Reported | Fixed |
|---|---|
| `scored` ran the scorer on a failed session's error text, so a failed run could count items or a correct answer (old web-search gave 0 items) | Yes: the scorer gets an empty answer when the session failed; test added |
