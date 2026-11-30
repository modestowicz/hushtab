# Benchmarks

Four benchmarks compare Claude Code's built-in web tools with `hushtab`. Each runs every task as a fresh headless Claude Code session (`claude -p`), so every run gives its own time, token and cost numbers. The shared session code is in `claude.js`.

## Web search

`web-search.js` compares the WebSearch tool with `hushtab search`.

| Mode | Tools | Prompt line |
|---|---|---|
| `websearch` | `WebSearch` | Use the WebSearch tool. |
| `search` | `Bash`, allowed only `Bash(hushtab:*)`, with `skills/hushtab/SKILL.md` appended to the system prompt | Use hushtab to search the web. |

Both modes get the same 3 queries (in `QUERIES`), and the agent must reply with a JSON array of `{ "title", "url" }` for every result on the first page.

Score: items, the distinct `http(s)` URLs in the answer. An answer that does not parse counts 0 and is marked failed. The report shows the mean items per mode.

```bash
DISPLAY=:99 node bench/web-search.js                    # both modes, 1 run per query
node bench/web-search.js --modes websearch --repeats 3  # one mode, 3 runs per query
```

One full run (2 modes x 3 queries) used about 5 points of the 5-hour window.

## Web fetch

`web-fetch.js` compares the WebFetch tool with `hushtab open`.

| Mode | Tools | Prompt line |
|---|---|---|
| `webfetch` | `WebFetch` | Use the WebFetch tool. |
| `open` | `Bash`, allowed only `Bash(hushtab:*)`, with `skills/hushtab/SKILL.md` appended to the system prompt | Use hushtab to read the page. |

Both modes get the same 3 tasks (in `TASKS`): a page and a question with an answer that does not change over time. The agent must reply with a JSON object `{ "answer": "..." }`.

| Task | Page | Question | Correct answer matches |
|---|---|---|---|
| `t1 (article)` | Wikipedia: Markdown | Who created Markdown, and in which year? | `Gruber`, `2004` |
| `t2 (table)` | nodejs.org: previous releases | What is the codename of Node.js 22? | `Jod` |
| `t3 (bot check)` | Crunchbase: Anthropic (Cloudflare blocks `curl`) | What is the legal name of the company? | `Anthropic PBC` |

Score: correct, when the answer parses and matches every regex of the task. An answer that does not parse is marked failed. The report shows the correct answers per mode.

```bash
DISPLAY=:99 node bench/web-fetch.js                    # both modes, 1 run per task
node bench/web-fetch.js --modes webfetch --repeats 3   # one mode, 3 runs per task
```

One full run (2 modes x 3 tasks) used about 3 points of the 5-hour window.

## Image search

`image-search.js` compares WebSearch and WebFetch with `hushtab images`.

| Mode | Tools | Prompt line |
|---|---|---|
| `web` | `WebSearch`, `WebFetch` | Use the WebSearch and WebFetch tools. |
| `images` | `Bash` and `Read`, allowed only `Bash(hushtab:*)`, `Bash(curl:*)` and `Read`, with `skills/hushtab/SKILL.md` appended to the system prompt | Use hushtab to search for images. To look at an image, download its thumbnail into the current directory with curl and Read the file. |

Both modes get the same 3 queries (in `QUERIES`): find a photo of the subject, check that it shows it, and reply with a JSON object `{ "image": "<direct URL>" }`.

Score: correct, when the answer parses and its URL serves `content-type: image/*` (the scorer fetches the first KB with `curl`). The report shows the correct answers per mode.

```bash
DISPLAY=:99 node bench/image-search.js                 # both modes, 1 run per query
node bench/image-search.js --modes images --repeats 3  # one mode, 3 runs per query
```

One full run (2 modes x 3 queries) used about 7 points of the 5-hour window on 2026-11-30: 4 for `web`, 3 for `images`.

## Catalogue

`catalogue.js` tests Hushtab's main use: the same facts read from many similar pages of one site. It reads 5 plant pages from each of 2 catalogues:

- NCSU Extension Gardener Plant Toolbox (`plants.ces.ncsu.edu/plants/...`): `curl` with a Chrome User-Agent gets 200, so this is the fair comparison.
- Gardenia.net (`www.gardenia.net/plant/...`): Cloudflare answers `curl` with 403, the bot-check case.

| Mode | Tools | Prompt line | Site files |
|---|---|---|---|
| `webfetch` | `WebFetch` | Use the WebFetch tool. | none |
| `open` | `Bash`, allowed only `Bash(hushtab:*)`, with `skills/hushtab/SKILL.md` appended to the system prompt | Use hushtab to read the page. | none |
| `open-site` | same as `open` | same as `open` | `bench/sites/*.md` installed |

Every page (in `TASKS`, labelled `ncsu 1`..`ncsu 5` and `gardenia 1`..`gardenia 5`) gets the same question: the plant's USDA hardiness zones, its light or sun exposure and its height, as a JSON object `{ "hardiness", "light", "height" }`.

Score: fields, the fields whose value matches all its regexes (0 to 3). The regexes hold the values each page showed on 2026-11-26, lenient on wording (`5a-9b`, `5 to 9` and `5a, 5b, ..., 9b` all match zones 5 to 9; a height in feet, inches or cm matches). An answer that does not parse counts 0 and is marked failed. The report shows the mean fields correct per mode.

### Site files

`bench/sites/bench-ncsu-plant.md` keeps the headings and lists of an NCSU plant page (the facts block is a set of lists); `bench/sites/bench-gardenia-plant.md` keeps the Gardenia "Requirements" table. Both are generic per catalogue, not narrowed to the 3 fields, and were written before the run, so their writing cost is not measured. They cut a page from 15-43 KB to 5-9 KB (NCSU) and from 25-54 KB to about 3 KB (Gardenia).

They are not in the package's `sites/`, so they never change `open` for users or for the `open` mode. For the `open-site` mode, `catalogue.js` copies them to `~/.config/hushtab/sites/` and removes them afterwards, also when a run throws and on `SIGINT`/`SIGTERM`. It stops with an error and changes nothing if a file of the same name is already there, or if another site file there matches a bench page. Before the `webfetch` and `open` modes it checks that the folder has no bench file and no other site file that matches a bench page.

```bash
DISPLAY=:99 node bench/catalogue.js                       # all 3 modes, 1 run per page
node bench/catalogue.js --modes open,open-site            # the hushtab modes only
```

One full run (3 modes x 10 pages, 30 sessions) used 15 points of the 5-hour window on 2026-11-26.

## Common to all

The model is Opus. Every session runs with `--permission-mode dontAsk`, so the agent can use only the allowed tools. A run that takes more than 10 minutes is killed and marked failed (`timeout`); a run with no `result` event or an error result is failed too.

### Requirements

- `claude` on `PATH`, logged in to the plan whose usage you want to measure.
- For the `hushtab` modes: Google Chrome installed and a display. On Linux without one, run Xvfb and set `DISPLAY`.

Do not use Claude anywhere else on the account during the run: other usage counts in the plan usage delta.

### Output

`bench/results/<timestamp>/` (gitignored):

- `<mode>-<n>.jsonl`: the raw `stream-json` output of each run.
- `summary.json`: per-run and per-mode numbers.
- `report.md`: the same numbers as tables.

Measured per run:

- Speed: wall time, and `duration_ms` of the `result` event.
- The benchmark's score (items, correct, image URL or fields).
- Tokens: input, cache write, cache read and output, summed over every model of the session (WebSearch and WebFetch run a separate Haiku call), and `total_cost_usd`.
- Tool calls and denied tool calls.

Plan usage is measured per mode: a tiny Haiku probe before and after each mode's runs reads the 5-hour and 7-day window. The window has 1% steps, so with few runs the delta is rough. A window reset between the probes marks the delta invalid.

### Notes

- The sessions use your real Claude Code setup: settings, plugins, hooks and MCP servers. `report.md` lists the plugin counts and connected MCP servers. The cwd is an empty temp dir, and `--no-session-persistence` keeps the runs out of your session history. `HUSHTAB_URL` and `HUSHTAB_TOKEN` are removed from the sessions' environment, so `hushtab` runs locally.
- `dontAsk` still allows what your settings pre-approve. An allow rule or a PreToolUse hook that returns allow would let the `hushtab` agent run other commands.
- The raw streams hold the full page text, the queries or URLs, the answers, session ids and local paths. `summary.json` and `report.md` use the task labels and plugin counts only.
