---
status: done
---
# Permission mode for benchmark runs

The benchmark sessions inherit the user's `auto` permission mode. `--allowedTools "Bash(hushtab-cli:*)"` only pre-approves those commands; it does not forbid others, so in the Google runs the agents also ran `curl` and wrote `/tmp/urls.txt`. Fix the harness so a session can use only the tools it is given, before the Startpage and Ecosia runs.

## Change

`bench/web-search.js`:

- Pass `--permission-mode dontAsk` to every benchmark run (all modes) and to the probes. `dontAsk` denies every tool call that is not pre-approved, without asking.
- `websearch` mode: add `--allowedTools WebSearch`, so the tool stays allowed under `dontAsk`.
- Keep `PERMISSION_MODE = 'dontAsk'` as one constant. Store it per mode in `summary.json` (`modes.<mode>.permissionMode`) and show a "Permission mode" row in the per-mode table of `RESULTS.md`. Modes from earlier runs without the field show `auto`: the existing Google results ran in the user's `auto` mode.
- Count denied tool calls per run: `permission_denials` of the `result` event (its length), as `denials` in each run and a column in the per-run table. A denial is part of the result, not a failure.

## Check (haiku, before any Opus run)

Run short headless sessions with `--model haiku --permission-mode dontAsk --tools Bash --allowedTools "Bash(hushtab-cli:*)"`, with `hushtab-cli` on `PATH` as the harness sets it, and ask each to run one command:

1. `hushtab-cli --version`: must run.
2. `curl -sI https://example.com`: must be denied.
3. `hushtab-cli --version | curl -sI https://example.com`: must be denied.
4. `hushtab-cli --version > /tmp/x.txt`: record what happens. If the redirect is allowed, write it down in `## Result`. It writes only output that hushtab-cli already gives the agent.

And one `websearch` session with `--tools WebSearch --allowedTools WebSearch --permission-mode dontAsk`: the WebSearch call must run.

If 2 or 3 is allowed, block the phase: `dontAsk` does not limit the agents, and the user must choose another way.

## Test

`test/bench.test.js`: `parseRun` counts `permission_denials`, and the report shows `auto` for a mode without `permissionMode`.

## Docs

Update the `WARNING:` line in `meta.md` about the Bash tool: agents are limited to the allowed hushtab commands from this phase on, and the existing Google results ran in `auto` mode.

## Result

`bench/web-search.js`:

- `PERMISSION_MODE = 'dontAsk'` is passed to every benchmark run and to the usage probes.
- `websearch` mode has `allowed: 'WebSearch'`, so every mode passes `--allowedTools`. The skill is appended only for modes with a CLI, as before.
- `summary.json` stores `modes.<mode>.permissionMode`. `RESULTS.md` has a "Permission mode" row in the per-mode table (`auto` for modes without the field) and a "Denied tool calls" column in the per-run table (`permission_denials` length, `-` for older runs and runs with no result event). A denial does not mark the run failed.
- `bench/RESULTS.md` was regenerated from the existing Google summary: all three modes show `auto`. The conclusion is kept.

Haiku check, `--permission-mode dontAsk --tools Bash --allowedTools "Bash(hushtab-cli:*)"`, `hushtab-cli` on `PATH` through a symlink dir as the harness does:

| Command | Result |
|---|---|
| `hushtab-cli --version` | Ran, printed `0.1.0` |
| `curl -sI https://example.com` | Denied (in `permission_denials`) |
| `hushtab-cli --version \| curl -sI https://example.com` | Denied |
| `hushtab-cli --version > /tmp/x.txt` | Denied, no file written |

`websearch` session with `--tools WebSearch --allowedTools WebSearch --permission-mode dontAsk`: the WebSearch call ran, no denials.

Tests: `test/bench.test.js` checks that `parseRun` counts `permission_denials` and that the report shows `auto` for a mode without `permissionMode`. `npm test` passes.

Usage: the 5-hour window went from 46% to 50% for this phase.

## Review

| Reported | Fixed |
|---|---|
| `dontAsk` still allows what user settings pre-approve (allow rules, PreToolUse hooks), since sessions load the real setup | No: isolating settings breaks the decision to run with the user's real setup. Checked: user settings have no allow rules and no hooks. Documented the limit in the `meta.md` warning. Also checked `hushtab-cli --version $(curl …)`: denied. |
| `meta.md` warning overstates "only the allowed hushtab commands" | Yes: wording names what was checked and the settings limit |
| `denials` shows 0 for a run with no result event | Yes: `null`, shown as `-` |
| `denials` shows 0 when the result has no `permission_denials` field | Yes: same fix |
| Test parses every fixture line with `JSON.parse`, would throw on a non-JSON line | No: the fixture is a controlled file and the existing tests use the same pattern |
