---
status: done
---
# Docker image

The image runs `hushtab serve` for remote mode.

- `Dockerfile`: copy `sites/` as well; `npm link` gives `hushtab`. Drop `/workspace`, `HUSHTAB_WORKSPACE` and the workspace volume. Keep `/home/hushtab/.cache` (profile at `~/.cache/hushtab/profile`). The healthcheck stays.
- `docker-entrypoint.sh`: removes the profile's `Singleton*` lock files, then `exec hushtab serve`. Chrome leaves the lock behind even after a clean close, and it names the container's hostname: a recreated container would see the profile as in use on another computer.
- `hushtab serve` closes the browser on SIGTERM and SIGINT (`docker stop`), after the queued commands, then exits; local mode does the same. `createServer` returns the server with `closeBrowser()`. Checked: after SIGTERM the server exits 0 and no Chrome process is left.
- `Dockerfile`: `WORKDIR /home/hushtab` after `USER hushtab`, so the process cwd is writable.
- `docker-compose.example.yml`: drop the workspace volume; the agent service comment says it needs `hushtab` installed and `HUSHTAB_URL` set.
- `seccomp-chrome.json` unchanged. `PLAYWRIGHT_MCP_SANDBOX=false` becomes `HUSHTAB_NO_SANDBOX=1`.
- The image cannot be built in this container (no Docker): the user builds it on the Mac and runs the remote e2e test against it. Put the exact commands in `## Result`.

## Result

- `Dockerfile`: copies `sites/`; `npm link` gives `hushtab`. `/workspace`, `HUSHTAB_WORKSPACE` and the workspace volume are gone; the only volume is `/home/hushtab/.cache` (profile at `~/.cache/hushtab/profile`). Healthcheck unchanged.
- `docker-entrypoint.sh`: `exec hushtab serve`.
- `docker-compose.example.yml`: no workspace volume; the agent comment says it needs `hushtab` installed from this repo and `HUSHTAB_URL` set.
- `seccomp-chrome.json` unchanged. `HUSHTAB_NO_SANDBOX=1` was already read by `lib/browser.js` (phase 10); the image never set `PLAYWRIGHT_MCP_SANDBOX`, so nothing else changed. The README still names it: phase 60.
- `test/e2e/browser.test.js`: for the CLI test with `HUSHTAB_URL`, `HUSHTAB_E2E_HOST` makes the fixture server listen on `0.0.0.0` and use that host name in its URLs, so Chrome in a container can reach it. The Patchright test and local runs are unchanged.
- `npm test`: 54 pass, 2 skipped (e2e). `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/browser.test.js`: 2 pass, local mode. The CLI test against `hushtab serve` through `HUSHTAB_URL`, with `HUSHTAB_E2E_HOST` set to the container's hostname: pass.
- Built and tested by the user on the Mac: the CLI e2e test against the container passes (1 pass, 9.8 s). Commands, from the worktree:

  ```sh
  docker build -t hushtab .
  docker run -d --name hushtab --shm-size=1g --security-opt seccomp=seccomp-chrome.json \
    --add-host=host.docker.internal:host-gateway -e HUSHTAB_TOKEN=e2e-token -p 127.0.0.1:8931:8931 hushtab
  docker inspect --format '{{.State.Health.Status}}' hushtab   # healthy after up to 30 s
  HUSHTAB_E2E=1 HUSHTAB_URL=http://127.0.0.1:8931 HUSHTAB_TOKEN=e2e-token HUSHTAB_E2E_HOST=host.docker.internal \
    node --test --test-name-pattern 'hushtab CLI' test/e2e/browser.test.js
  docker rm -f hushtab
  ```

## Review

| Reported | Fixed |
|---|---|
| `hushtab serve` has no SIGTERM handler: `docker stop` kills Chrome with the profile open, and a stale `SingletonLock` with the old hostname can make Chrome refuse the profile | Yes: the browser closes on SIGTERM/SIGINT in both modes. The lock stays even after a clean close, so the entrypoint also removes `Singleton*` |
| cwd `/opt/hushtab` is not writable by `hushtab` | Yes: `WORKDIR /home/hushtab` |
| `host.docker.internal` does not resolve on Linux Docker Engine | Yes: `--add-host=host.docker.internal:host-gateway` in the test command |
| `COPY sites sites` is unused by the server | No: the plan asks for it, and `hushtab` in the image (`sites`, `run`) needs it |
| `npm i -g hushtab` in the compose comment may install someone else's package: it is not published | Yes: "installed from this repo (npm i -g <path or git URL>)" |
| `HUSHTAB_E2E_HOST` also changes the Patchright test's fixture and listens on all interfaces | Yes: only the CLI test with `HUSHTAB_URL` uses it |
| Existing profile volumes lose logins: the profile path moved | No: a planned decision (no migration); the README notes it in phase 60 |
| The healthcheck has no `--start-period`, so the compose agent starts about 30 s late | No: the plan keeps the healthcheck; `--start-interval` needs Docker Engine 25+ |
