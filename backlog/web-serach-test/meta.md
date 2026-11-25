# Web serach test

I would like you to test the performance of the Hushtab tool, both local and server mode, to compare both modes with agent default WebSearch, when running the same search task. The comparison should include:

1. Speed
2. Number of items returned
3. Tokens used
4. Change in Claude Code plan usage percentage

Hushtab local and server mode should use google.com search.
## Decisions

- A Node script, `bench/web-search.js` (CommonJS, `// @ts-check`, no dependencies), runs every search as a fresh headless Claude Code session: `claude -p <prompt> --output-format stream-json --verbose`. Each run gives its own numbers, and the three modes differ only in their tools.
- Modes:
  - `websearch`: `--tools WebSearch`.
  - `local`: `--tools Bash --allowedTools "Bash(hushtab-cli:*)"`, the skill `skills/hushtab-cli/SKILL.md` appended with `--append-system-prompt`. `hushtab-cli` runs from this repo (`bin/hushtab-cli.js` through a temp `PATH` dir), headed Chrome on `DISPLAY=:99`.
  - `server`: `--tools Bash --allowedTools "Bash(hushtab-remote-cli:*)"`, the same skill, `HUSHTAB_URL=http://hushtab.orb.local:8931` and `HUSHTAB_TOKEN`. The server is the Docker image, run by the user on the Mac as container `hushtab` (OrbStack); this container reaches it by its OrbStack domain, no published port needed.
- Both Hushtab modes are told to search on google.com. WebSearch mode uses the built-in tool as is.
- 3 fixed queries x 1 repeat per mode: 9 runs. Model: Opus (`--model opus`), the same for all runs.
- Metrics per run:
  1. Speed: wall time measured by the script, and `duration_ms` from the `result` event.
  2. Items: the prompt asks for the final answer as a JSON array of `{ "title", "url" }` for every result found; the count is the number of distinct URLs. A run whose answer does not parse counts 0 items and is marked failed.
  3. Tokens: `usage` of the `result` event: input, cache creation, cache read, output, and their sum. `total_cost_usd` is kept too.
  4. Plan usage: `rate_limit_event.rate_limit_info.unifiedWindows.five_hour.utilization` (also `seven_day`). It has 1% steps, so it is measured per mode batch, not per run: a tiny probe run (`--model haiku --tools ""`) before and after each batch, delta = after - before.
- Runs go mode by mode (all `websearch`, then `local`, then `server`), so each batch's usage delta belongs to that mode only. A changed `resetsAt` between probes marks that delta invalid.
- Runs use the user's real Claude Code setup: user settings, plugins (caveman, ponytail), hooks and MCP servers stay on, as in daily use. They add the same overhead to every mode, so the comparison stays fair. The report lists the plugins and MCP servers from the `init` event. Only the cwd is an empty temp dir (no project CLAUDE.md), and `--no-session-persistence` keeps the runs out of the session history.
- Output: raw stream per run in `bench/results/<timestamp>/`, a summary `bench/results/<timestamp>/summary.json`, and the report `bench/RESULTS.md`. `bench/` is not in `package.json` `files`, so it is not shipped.

## Known limits

- Other Claude usage on the account during the benchmark (other sessions, the Mac) inflates the plan usage delta. Do not use Claude elsewhere while phase 20 runs.
- With 1 repeat and 1% steps, the usage delta per mode is rough (likely 0-2%). Tokens and cost are the precise cost measures.
- Google may show a captcha or "unusual traffic" page to a fresh Chrome profile. That is a real result for Hushtab: it is recorded, not retried.

## Decisions: other search engines

- Google gives a signed-out browser only `/goto?url=<token>` result links, with no real URL in the page. The agent spent most of its calls resolving them. Startpage and Ecosia serve Google's results with direct links, so they are benchmarked too (phases 40 and 50). DuckDuckGo, Brave and Bing are not: in a manual check their results differed from Google's or were weaker.
- Only Hushtab local mode for the new engines (user's choice). Server mode behaved the same as local for Google.
- From phase 30 on, every benchmark session runs with `--permission-mode dontAsk`, so the agents can use only the tools they are given. The Google results are not rerun (user's choice). The report marks them as run in `auto` mode.
- The new modes (`local-startpage`, `local-ecosia`) run with `--into 2026-11-24T12-10-23-931Z`, so one report compares all engines.

## Host safety check

Checked again after phase 90: the snapshot filters and site parsers (`lib/snapshot-md.js`, `lib/sites.js`, `lib/wrapper.js`) add no network, process or file access. No new dependencies, install scripts or build scripts (`package.json` and `package-lock.json` are unchanged). `bench/` is not in `package.json` `files`, so it is not shipped.

Checked again after phase 120: the auto-wait (`lib/settle.js`, `lib/wrapper.js`) and the `search` command (`bin/hushtab-cli.js`, `lib/search.js`, `lib/search/ecosia.js`) start only `node` on `bin/hushtab-cli.js` itself, with an argument array and no shell. They add no other network or file access. `package.json` and `package-lock.json` are unchanged against `main`.

WARNING: `node bench/web-search.js` starts 9 headless `claude -p` sessions on Opus, plus 6 haiku probes, with the user's real Claude Code setup (settings, plugins, hooks). It uses plan usage: about 15 points of the 5-hour window for one full run.
WARNING: In `local`, `server`, `local-startpage`, `local-ecosia` and `local-search` mode, those sessions get the Bash tool. From phase 30 on, every session runs with `--permission-mode dontAsk`, so the agents can run only the allowed hushtab commands (`Bash(hushtab-cli:*)` / `Bash(hushtab-remote-cli:*)`); a haiku check showed `curl`, a pipe into `curl`, `$(curl …)` and a `>` redirect denied. `dontAsk` still allows what the user's settings pre-approve: allow rules or a PreToolUse hook that returns allow would let other commands run. The user settings have none today (only `defaultMode: auto`); keep it that way for benchmark runs. Any hushtab command is still allowed, including `eval` and `run-code` in the browser. The existing Google results ran in the user's `auto` mode, where the agents also ran `curl` and wrote `/tmp/urls.txt`.
WARNING: Network access: the sessions call the Claude API and Google, Startpage or Ecosia; `local`, `local-startpage`, `local-ecosia` and `local-search` open a headed Google Chrome, and the server pre-check calls `$HUSHTAB_URL/health`. `HUSHTAB_TOKEN` is passed only to `server` sessions.
WARNING: File access outside the project: temp dirs under `os.tmpdir()` (`bench-*`, created and removed), and the shared Playwright Chrome profile under `~/.cache/ms-playwright/daemon/` used by the `local*` modes; the Ecosia setup stored a rejected-consent cookie in it. `--into <name>` is joined to `bench/results/` without checks, so a value with `..` would write `summary.json` and delete `<mode>-*.jsonl` files outside it.
WARNING: `hushtab-cli search` sends the query to `www.ecosia.org` in headed Chrome. The search provider is hard-coded in `lib/search.js`.
WARNING: The raw streams `bench/results/*/*.jsonl`, `bench/results/*/before-filters/` and `bench/results/*/before-wait/` hold full page text, real queries, session ids and local paths, and the agents' tool output. They are gitignored, but they stay on disk.

## Decisions: no headless mode

- Phase 45, before Ecosia: Hushtab always runs headed Chrome. `open --headless` is removed, in local and server mode (user's choice: Hushtab's purpose is to stay undetected). In the Startpage batch, the agent chose `--headless` in 2 of 3 runs and Startpage blocked both.
- `open --headless` exits 1 with an error, like `--browser`, `--mobile` and `--device` (user's choice, not a silent ignore).
- The Startpage batch is rerun after the change (user's choice). The Google results are not rerun: none of the `local` runs used `--headless`; server runs 1-2 did, and Google let them through.

## Decisions: token usage

Findings in the Ecosia batch (`local-ecosia`, 3 runs):

- Cost comes from cache writes (each tool result is written once, 1-hour TTL) and output. Cache reads, the bulk of "total tokens", cost about 0.1× as much.
- Every session starts with about 9k tokens: the skill, the prompt and the descriptions of 60 skills from the user's plugins. Not a Hushtab cost.
- Run 3's full `snapshot` (23.1k chars, 14.3k tokens written) made it $0.10 dearer than runs 1-2. Of it: the Google AdSense-for-Search iframe 59% (its 22 `syndicatedsearch.goog`/`adssettings.google.com` tracking URLs alone 52%), the 10 organic results 19%, refs 8%, page chrome the rest. Each result has its URL twice (breadcrumb link and title link). Startpage run 3 has the same ad iframe.
- `open` snapshots Ecosia before the results load: 2.4-3.1k chars of page chrome, and the agent always needs a wait plus `snapshot` after it.

Decisions (user's choices):

- Generic snapshot filters first, in `lib/snapshot-md.js`, for every page: remove ad blocks entirely (no placeholder), keep one link per repeated `href`, and drop refs of unnamed, non-clickable containers (agents can no longer act on those).
- A per-site parser layer, selected by page URL, with Ecosia search as its first parser. `snapshot --full` bypasses it.
- `open` waiting for the page to settle is investigated in its own phase and implemented only if simple.
- After the changes, `local-ecosia` and `local-startpage` are rerun to measure the savings (about 8 points of the 5-hour window). Google (`local`) is not rerun.
- No search-engine hints in the benchmark prompt. The skill may describe `snapshot --full` generically.

## Decisions: search command and auto-wait

- Focus on Ecosia only. Startpage gaps (title links, Anonymous View links) are not fixed.
- The compact Ecosia view (about 3.1k chars) is not cut further: the gain is about 100-150 tokens. Fewer tool calls save more.
- Phase 100: after `open` and `goto`, `hushtab-cli` waits for the page to settle when a site parser matches the page URL but cannot render it yet (results not loaded, or the Cloudflare check page). It polls `snapshot` as a child process, so no daemon patch and no patchright internals.
- Phase 110: a new `hushtab-cli search <query>` command, one call from query to compact results. Ecosia is hard-coded, with no `--engine` option. Everything Ecosia-specific (search URL, URL match, parser) lives in one provider module, `lib/search/ecosia.js`. `lib/search.js` picks the provider in one `require` line, so switching to another engine means a new provider file and a changed `require`.
- `search` runs through the public CLI (child processes of `bin/hushtab-cli.js`), so it works in server mode unchanged, through the server's `hushtab-cli`.
- Phase 120: benchmark only local mode, like the earlier engine runs: `local-ecosia` again (to measure the auto-wait) and a new `local-search` mode. Not server mode, not Google or Startpage.
