---
status: done
---
# Remove headless mode

Hushtab exists to browse undetected, and headless Chrome is easy to detect: in the Startpage batch the agent chose `open --headless` in 2 of 3 runs, and Startpage blocked both. Remove the option, so Hushtab always runs headed Chrome, in local and server mode.

## Change

`lib/wrapper.js`:

- `prepare()`: stop reading and stripping `--headless`. `open --headless` exits 1 with `hushtab-cli: --headless is not supported: Hushtab always runs headed Chrome, which is harder to detect`. Check it before the `rejectedOpenFlags` check, on `argv.includes('--headless')`, so the flag is rejected wherever it stands in the `open` arguments and whatever follows it.
- `PLAYWRIGHT_MCP_HEADLESS` is always `'false'`, for every command. It overrides a user's env value and `--config` file.
- `brandHelp()`: remove the `--headed` line from `open --help` instead of replacing it with `--headless` (headed is the only mode, so the flag means nothing).

`lib/file-args.js`: remove `'headless'` from `booleans`.

Server mode needs no own change: `hushtab-server` runs `hushtab-cli` in the container, so `hushtab-remote-cli open --headless` gets the same error.

## Tests

- `test/wrapper.test.js`: replace `open --headless is stripped and turns headless on` with: `open --headless` returns the error (also with the flag after the URL), and `PLAYWRIGHT_MCP_HEADLESS` is `'false'` even when the env sets it to `'true'`. Check the `open --help` text has neither `--headless` nor `--headed`, if the existing tests cover help branding.
- `test/e2e/commands.test.js`, `test/e2e/remote.test.js`: remove `HUSHTAB_E2E_HEADLESS` and the `headless` args. The e2e tests need a display (`DISPLAY=:99` here). Run `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js` and the in-process `remote.test.js` once.
- `npm test` passes.

## Docs

- `README.md`: line 36 says the browser always runs headed; on Linux without a display, run under Xvfb (no `--headless` fallback). Remove `HUSHTAB_E2E_HEADLESS` from the Development commands.
- `skills/hushtab-cli/SKILL.md`: remove the `--headless` note from `open`.
- `docker-entrypoint.sh`: the Xvfb check comment no longer mentions a headless fallback.

## Rerun Startpage

The Startpage batch is rerun after the change (user's choice):

1. Ask the user not to use Claude elsewhere during the run.
2. `DISPLAY=:99 node bench/web-search.js --modes local-startpage --into 2026-11-24T12-10-23-931Z` in the background. Wait for it to finish.
3. Check each run's stream: the agent's commands, any denials, the check page, and whether the URLs are real.
4. Rewrite the Startpage part of the `RESULTS.md` conclusion with the new numbers. Keep one line on the first batch: 2 of 3 runs used `--headless` and were blocked, which led to this change.
5. Leave `40-startpage.md` unchanged: it keeps the first batch. Document the rerun under `## Result` here.

Commit the code, docs, `summary.json` and `RESULTS.md` together with this phase.

## Result

- `lib/wrapper.js`: `open --headless` exits 1 with `hushtab-cli: --headless is not supported: Hushtab always runs headed Chrome, which is harder to detect`, in any position and as `--headless=<value>`, checked before parsing (in front of the command the flag would take the command as its value). This also rejects the token as a value of other commands, such as `type -- --headless`. `PLAYWRIGHT_MCP_HEADLESS` is always `'false'`, overriding the env. `open --help` lists neither `--headed` nor `--headless`. `lib/file-args.js` no longer treats `headless` as boolean.
- Tests: `test/wrapper.test.js` checks the error (flag before the command, before and after the URL, and `--headless=true`), the env override for `open` and `snapshot`, and the `open` help text. `HUSHTAB_E2E_HEADLESS` removed from the e2e tests. `npm test`: 43 pass, 2 skipped. `HUSHTAB_E2E=1 DISPLAY=:99`: `commands.test.js` 95/95, `remote.test.js` 1/1.
- Docs: `README.md`, `skills/hushtab-cli/SKILL.md`, `docker-entrypoint.sh` updated.
- Startpage rerun (`--into 2026-11-24T12-10-23-931Z`): all 3 runs headed, each passed Startpage's "Verifying your request…" check after an 8 s wait, and returned 10 real URLs. Means: 25 s wall time, 4 Bash calls, 88k tokens; $0.64 for 3, +4 pp of the 5-hour window. One `dontAsk` denial in run 3 (a compound `sed … ; hushtab-cli eval`); the agent used `hushtab-cli find` instead. `RESULTS.md` Startpage conclusion rewritten; `40-startpage.md` keeps the first batch.

## Review

| Reported | Fixed |
|---|---|
| `--headless` before the command is not rejected: minimist takes the command as the flag's value | Yes: checked on the raw argv before parsing |
| `--headless=true` is not caught | Yes: `--headless=` prefix also rejected |
| Tests miss the before-command and `=value` forms | Yes: added |
| `RESULTS.md`: run 2 is described as 3 steps but has 2 Bash calls | Yes: the wait and `snapshot` were one combined call; text says so |
| Does a `--config` file with `headless: true` override the env? | No: patchright's daemon config merges the env over the config file, and `mergeConfig` keeps `false` |
