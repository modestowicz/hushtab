# Web search benchmark

`web-search.js` compares Claude Code's built-in WebSearch tool with `hushtab-cli search`. It runs each search as a fresh headless Claude Code session (`claude -p`), so every run gives its own time, token and cost numbers.

## Modes

| Mode | Tools | Prompt line |
|---|---|---|
| `websearch` | `WebSearch` | Use the WebSearch tool. |
| `search` | `Bash`, allowed only `Bash(hushtab-cli:*)`, with `skills/hushtab-cli/SKILL.md` appended to the system prompt | Use hushtab-cli to search the web. |

Both modes get the same 3 queries (in `QUERIES`), and the agent must reply with a JSON array of `{ "title", "url" }` for every result on the first page. The model is Opus. Every session runs with `--permission-mode dontAsk`, so the agent can use only the allowed tools.

## Requirements

- `claude` on `PATH`, logged in to the plan whose usage you want to measure.
- For `search`: Google Chrome (`hushtab-cli install-browser`) and a display. On Linux without one, run Xvfb and set `DISPLAY`.
- Reject the search page's cookie dialog once in the Hushtab profile beforehand: `hushtab-cli search test`, then `snapshot --full` and `click` the reject button, then `close`. The benchmark does not handle the dialog.

## Run

```bash
DISPLAY=:99 node bench/web-search.js                    # both modes, 1 run per query
node bench/web-search.js --modes websearch --repeats 3  # one mode, 3 runs per query
```

Do not use Claude anywhere else on the account during the run: other usage counts in the plan usage delta.

## Output

`bench/results/<timestamp>/` (gitignored):

- `<mode>-<n>.jsonl`: the raw `stream-json` output of each run.
- `summary.json`: per-run and per-mode numbers.
- `report.md`: the same numbers as tables.

Measured per run:

- Speed: wall time, and `duration_ms` of the `result` event.
- Items: distinct `http(s)` URLs in the answer. An answer that does not parse counts 0 and is marked failed.
- Tokens: input, cache write, cache read and output, summed over every model of the session (WebSearch runs its search through a separate Haiku call), and `total_cost_usd`.
- Tool calls and denied tool calls.

Plan usage is measured per mode: a tiny Haiku probe before and after each mode's runs reads the 5-hour and 7-day window. The window has 1% steps, so with few runs the delta is rough. A window reset between the probes marks the delta invalid.

## Notes

- The sessions use your real Claude Code setup: settings, plugins, hooks and MCP servers. `report.md` lists the plugin counts and connected MCP servers. The cwd is an empty temp dir, and `--no-session-persistence` keeps the runs out of your session history.
- `dontAsk` still allows what your settings pre-approve. An allow rule or a PreToolUse hook that returns allow would let the `search` agent run other commands.
- One full run (2 modes x 3 queries) used about 5 points of the 5-hour window.
- The raw streams hold the full page text, the queries, session ids and local paths. `summary.json` and `report.md` use the query labels and plugin counts only.
