---
status: done
---
# Run the benchmark and report

Run the 9 runs and write the comparison.

## Setup

- Google Chrome in this container (arm64 Debian): `hushtab-cli install-browser` does not support Linux arm64, so install the `.deb` with `sudo apt-get install` (Google's arm64 build, as the Dockerfile does). Check `google-chrome --version`.
- Chromium on `:99` (the `web-browser` tool) is not needed: `hushtab-cli` starts its own headed Chrome on `DISPLAY=:99`.
- Server mode: ask the user to start the image on the Mac, from the repo root:

  ```bash
  docker build -t hushtab .
  docker run -d --name hushtab --shm-size=1g --security-opt seccomp=seccomp-chrome.json \
    -p 127.0.0.1:8931:8931 -e HUSHTAB_TOKEN=<token> hushtab
  ```

  and to pass the token for `HUSHTAB_TOKEN`. Check `curl http://hushtab.orb.local:8931/health` from this container. If the user cannot start it, block this phase.
- Ask the user not to use Claude elsewhere during the run (it inflates the usage delta).

## Run

`node bench/web-search.js` in the background; wait for it to finish. Record the 5-hour usage before and after from the probes.

If one mode fails as a whole (pre-check, Chrome crash, server down), fix the cause and rerun only that mode with `--modes`, so the other batches are not paid twice.

## Report

- Commit `bench/RESULTS.md` and `bench/results/<timestamp>/summary.json`. The raw `.jsonl` streams stay out of git (`bench/results/*/*.jsonl` in `.gitignore`): they hold full page text.
- Add a short conclusion to `bench/RESULTS.md`: which mode is fastest, returns the most items, uses the fewest tokens and the least plan usage, and any Google captcha or failure seen.
- Stop the server container: ask the user to run `docker rm -f hushtab`.

## Blocked (resolved)

Run `2026-11-24T12-10-23-931Z`: `websearch` and `local` ran cleanly. All 3 `server` runs failed: Google answered with its "unusual traffic" captcha page (`/sorry/index`, HTTP 429).

The cause is the server, not Google alone. The server container has no running X server. A headed `open` fails with "Looks like you launched a headed browser without having a XServer running". The agent then retried with `--headless`, and Google blocks headless Chrome. `docker-entrypoint.sh` starts `Xvfb` in the background with `set -e`, but nothing checks that it stays up. After a container restart, a stale `/tmp/.X99-lock` kept it from starting (confirmed later by `docker logs hushtab`: "Server is already active for display 99").

Needed from the user: `docker logs hushtab` (Xvfb errors), then recreate the container (`docker rm -f hushtab` and the `docker run` from Setup). After that, check that a headed `hushtab-remote-cli open https://www.google.com` works and the consent dialog is gone. Then rerun only the server batch:

    node bench/web-search.js --modes server --into 2026-11-24T12-10-23-931Z

The earlier server-profile check in this session gave a false pass: `grep -c` counted 0 consent buttons because the browser never opened.

## Result

- Unblocked: `docker-entrypoint.sh` now removes the stale `/tmp/.X${DISPLAY#:}-lock` before it starts Xvfb (the user's `docker logs hushtab` showed `Server is already active for display 99`). The user rebuilt and recreated the container. A headed `open` works on the server again. The Google consent was rejected in its fresh profile, and a search showed no captcha.
- Run `2026-11-24T12-10-23-931Z`: `websearch` and `local` from the first run, `server` rerun with `--modes server --into 2026-11-24T12-10-23-931Z`. All 9 runs succeeded. The report and conclusion are in `bench/RESULTS.md`.
- In the rerun, no Google search page showed a captcha. In server runs 1 and 3, following Google's `/goto` result links led to its "checking your request" page. Run 3 got through by waiting. Run 1 returned Google's display addresses instead of links.
- `docker-entrypoint.sh` also waits up to 5 s for the Xvfb socket and exits with "Xvfb did not start on $DISPLAY" if it does not appear, so a dead Xvfb no longer leads to a silent headless fallback. Tested here with Xvfb on `:97`: a normal start, a stale lock, and an Xvfb that exits at once.
- `save()` keeps the hand-written `## Conclusion` of `bench/RESULTS.md` when an `--into` rerun rewrites the report.
- Only `connected` MCP servers are listed in the report. One run's `init` listed 4 claude.ai connectors as `pending` or `needs-auth`.
- Harness fix found in the results: server run 1 returned Google's display breadcrumbs (`https://pypi.org › project › …`) as URLs. Items now count only URLs that `URL.canParse` accepts. A test was added, and `summary.json` / `RESULTS.md` were recomputed from the saved streams, with no new runs.
- 5-hour window: 16% before the phase, 34% after the last probe (+18 points, including the failed first server batch and the server checks).
- Follow-up: tokens are now summed over all models from the result's `modelUsage`. WebSearch runs its search through a separate Haiku call, which `usage` left out: WebSearch is 33k tokens per search, not 18k. Recomputed from the saved streams. `RESULTS.md` now explains why Hushtab uses more tokens and why the agent needed `eval` (Google's `/goto` result links hide the real URL).
- The user must stop the server: `docker rm -f hushtab`.

## Review

| Reported | Fixed |
|---|---|
| The conclusion said the rerun used headed Chrome with no captcha, while server runs 1 and 2 used `--headless` and runs 1 and 3 hit Google's "checking your request" page | Partly: no rerun stream has `--headless` (all 3 open headed), so that part was wrong. The bot check was real: it came from following `/goto` result links. The conclusion and `## Result` now say so |
| Server run 1 was put down to the agent copying breadcrumbs by mistake | Yes: it is now put down to Google's bot check on the `/goto` links |
| The report said 4 MCP connectors were loaded in all runs, but only websearch 1 listed them, and none was connected | Yes: the harness lists only `connected` servers, and the conclusion says what was seen |
| The WebSearch cost was rounded up to $0.34 | Yes: $0.33 |
| The phase status and `## Blocked` still said blocked and "not confirmed" | Yes: the section is marked resolved, the cause is confirmed from `docker logs`, and the status is now done |
| `## Result` said a search showed no captcha, but the rerun hit bot checks | Yes: a line about the `/goto` bot checks was added |
| An `--into` rerun rewrote `RESULTS.md` and lost the hand-written conclusion | Yes: `save()` keeps everything from `## Conclusion` on (checked) |
| Server "Mean items" of 6.7 is not comparable with the other modes | No harness change: items are defined as valid URLs. The conclusion explains the drop and gives the 9-10 results found per search |
| Nothing checks that Xvfb is up, so any Xvfb failure gives a silent headless fallback | Yes: the entrypoint waits up to 5 s for the X socket, then exits 1 |
| `FOLLOWUP.md` is stale | Yes: deleted in the final commit, with the host check |
| `meta.md` has no `WARNING:` lines | Yes: added in the final commit, once all phases are done |
