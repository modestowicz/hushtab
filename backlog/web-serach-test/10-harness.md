---
status: done
---
# Benchmark harness

`bench/web-search.js`: runs the three modes over the fixed queries and writes the raw streams, `summary.json` and `bench/RESULTS.md`.

## Usage

```bash
HUSHTAB_URL=http://hushtab.orb.local:8931 HUSHTAB_TOKEN=... node bench/web-search.js [--modes websearch,local,server] [--repeats 1]
```

`--modes` lets one mode run alone (to retry a failed batch or check a mode while developing).

## Queries

Fixed in the script, one of each kind:

1. `patchright npm package` (technical)
2. `Node.js 24 LTS release date` (factual)
3. `best hiking trails near Kraków` (local, non-English site mix)

## Prompt

The same for all modes, plus one mode line:

```
Search for: <query>
<mode line>
Look only at the first page of results. Reply with only a JSON array of every result on it, as [{"title": "...", "url": "..."}], no other text.
```

Mode lines:

- `websearch`: `Use the WebSearch tool.`
- `local`: `Use hushtab-cli and search on https://www.google.com.`
- `server`: `Use hushtab-remote-cli and search on https://www.google.com.`

## Run

For each mode, in order:

1. Pre-checks: `local`: `google-chrome` is installed and `DISPLAY` is set. `server`: `GET $HUSHTAB_URL/health` answers `ok` and `HUSHTAB_TOKEN` is set. A failed check skips that mode with the reason in the summary.
2. Probe run before the batch: `claude -p "Reply OK" --model haiku --tools "" --output-format stream-json --verbose`, keep the last `rate_limit_event`.
3. Each query: spawn `claude` (no shell) with:
   - `-p <prompt> --model opus --output-format stream-json --verbose --no-session-persistence --max-turns 40`, plus the mode's `--tools`, `--allowedTools` and, for Hushtab modes, `--append-system-prompt <SKILL.md without frontmatter>`.
   - cwd: a fresh temp dir. `PATH`: for `local` and `server`, a temp dir with `hushtab-cli` / `hushtab-remote-cli` symlinked to this repo's `bin/*.js`, first in `PATH`.
   - The user's settings, plugins, hooks and MCP servers stay on. Keep the `init` event's plugin and MCP server lists for the report.
   - Timeout 10 min, then kill and mark the run `timeout`.
   - For `local`, `hushtab-cli close` after the run, so each query starts from the same browser state (the profile and its cookies stay). For `server`, `hushtab-remote-cli close`.
4. Probe run after the batch.

Save each run's stdout as `bench/results/<timestamp>/<mode>-<n>.jsonl`.

## Parse (`parseRun(lines)`, exported for the test)

- `result` event: `duration_ms`, `duration_api_ms`, `num_turns`, `total_cost_usd`, `usage` (input, cache creation, cache read, output tokens), `is_error`, `result` text.
- Items: the first `[...]` block of the `result` text, `JSON.parse`, count distinct `url` values that are `http(s)` URLs. Parse failure: 0 items, `failed: "answer not JSON"`.
- Tool calls: count of `tool_use` blocks by tool name (WebSearch calls, Bash calls).
- Usage (probe runs): last `rate_limit_event` → `five_hour` and `seven_day` `utilization` and `resetsAt`.

## Report

`summary.json`: every run's parsed numbers, the plugins and MCP servers seen in `init`, the probes, and per mode: mean wall time, mean `duration_ms`, mean items, mean tokens by kind and total, total cost, five-hour and seven-day usage delta in % points (or `invalid: window reset`).

`bench/RESULTS.md`: date, model, Claude Code version, plugins and MCP servers, queries; a table per mode (rows: speed, items, tokens, cost, usage delta) and a per-run table; failed runs and their reason.

## Test

`test/bench.test.js` (`node --test`): `parseRun` on a small fixture stream (`test/fixtures/bench-run.jsonl`, built from a real run with the answer trimmed) checks tokens, duration, item count with a duplicate URL and a non-URL entry, and the non-JSON answer case. No live Claude runs in tests.

## Result

- `bench/web-search.js` implements the plan: pre-checks, a haiku probe before and after each mode batch, one fresh `claude -p` per query in a temp cwd, `hushtab-cli close` / `hushtab-remote-cli close` after each Hushtab run, raw streams in `bench/results/<timestamp>/<mode>-<n>.jsonl`, `summary.json` and `bench/RESULTS.md`.
- Added `--into <timestamp>`: reruns the given modes into an earlier results dir and keeps its other modes, so a failed batch can be retried (phase 20) without losing the others from the report.
- `parseRun` takes the answer from the first `[` to the last `]` of the `result` text, so a fenced ```json block parses.
- `test/bench.test.js` with `test/fixtures/bench-run.jsonl` (from a real haiku WebSearch run, answer replaced): tokens, duration, tools, usage window, distinct http(s) URLs (duplicate and non-URL entries), non-JSON answer, usage delta and window reset. `node --test` passes.
- Checked by hand: the headless Bash tool keeps the `PATH` the script sets (`hushtab-cli --version` through a symlink answered `0.1.0`), the server pre-check and `hushtab-remote-cli` reach `http://hushtab.orb.local:8931`, and the report renders.
- `.gitignore`: `.hushtab-token` and `bench/results/*/*.jsonl`.
- Setup redone after the container was recreated: Google Chrome 158.0.8127.88 reinstalled (needed `apt-get update` first), Google consent rejected in the local profile. Chrome flushes cookies late: a `close` right after the click lost them, so the click was followed by a 40 s wait before `close`. The server profile still had no consent dialog.

## Review

| Reported | Fixed |
|---|---|
| The answer was sliced from the first `[` to the last `]`, so markdown source links or bracketed prose broke parsing | Yes: `findArray` takes a fenced ```json block if present, else the first `[`...`]` span that parses as an array. Test added |
| `summary.json` and the report were written only at the end, so a crash lost the finished modes, and `--into` failed when the file was missing | Yes: both are saved after each mode. `--into` starts empty when there is no `summary.json` |
| `spawn` had no `error` handler | Yes: a failed spawn is recorded as a run with no result |
| A timeout killed only `claude`, not its Bash-tool children | Yes: `claude` runs in its own process group, and the whole group is killed |
| A `rate_limit_event` without `unifiedWindows` overwrote an earlier valid window | Yes: only events with windows are kept |
| Costs were rounded to 3 decimals | Yes: up to 4 decimals |
| Timed-out runs mixed wall time into `duration_ms` and counted 0 tokens and $0 | Yes: duration, token and cost numbers use only runs with a result event, and the report shows the "no result" count |
| `--into` with a different `--repeats` showed the wrong count and left stale `.jsonl` files | Yes: a different `--repeats` is rejected, and the mode's old `.jsonl` files are deleted before the rerun |
| Temp dirs were never removed | Yes: run, probe and bin dirs are removed |
| `HUSHTAB_TOKEN` reached the websearch and local sessions | Yes: `HUSHTAB_URL` and `HUSHTAB_TOKEN` are removed from the env of every mode except `server` |
| The fixture was pretty-printed, and the test matched `"type": "result"` with a space | Yes: the fixture is compact JSON as `claude` writes it, and the test finds the line by parsing it |
