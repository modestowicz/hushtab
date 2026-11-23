---
status: done
---
# Docker image and docs

## Dockerfile

- Base `node:22-bookworm-slim`, multi-arch (amd64 and arm64: Google Chrome stable is published for both).
- Install Google Chrome stable with `npx patchright install --with-deps chrome` (or the Google apt repo if the installer lacks arm64 support), plus `xvfb`, `fonts-liberation`, `fonts-noto-color-emoji`.
- Copy the package, `npm install --omit=dev`, `npm link` so `hushtab-cli` is on PATH.
- Non-root user `hushtab`, workspace `/workspace` as a volume (profiles, outputs).
- Entrypoint: start `Xvfb :99 -screen 0 1920x1080x24`, `DISPLAY=:99`, then `hushtab-server` with `HUSHTAB_HOST=0.0.0.0`. Use `xvfb-run` if that is enough.
- `EXPOSE 8931`, `HEALTHCHECK` on `GET /health`.
- Chrome needs `--no-sandbox` only if it fails to start as non-root without it. Prefer the `--cap-add=SYS_ADMIN`-free setup with the sandbox kept, and document what is required.

## Example compose (`docker-compose.example.yml`)

- Service `hushtab` from the image, `HUSHTAB_TOKEN` from env, a named volume for `/workspace`, no published port by default. The agent's container joins the same network and uses `HUSHTAB_URL=http://hushtab:8931`.

## README.md

- What Hushtab is and how it differs from Playwright CLI: Patchright plus Google Chrome, the blocked commands and why, Markdown snapshots. `eval` runs in Patchright's isolated world, so page globals set by page scripts are not visible (checked in phase 20: `window.pageGlobal` is `undefined`).
- Local install: `npm i -g hushtab`, `hushtab-cli install-browser`, quick start.
- Remote: build or run the image, set the token, install `hushtab-remote-cli` in the agent container (it has no dependencies: `npm i -g hushtab` or copy the single file), env vars.
- Security notes: the token protects a server that runs browser automation and `run-code`. Keep the port off public networks.

## Agent skill

- `skills/hushtab-cli/SKILL.md`: short agent instructions adapted from the Playwright CLI skill shipped in `patchright-core` (`lib/tools/skills/playwright-cli`), limited to allowed commands and the Markdown snapshot format. Same file for local and remote use: it notes that `hushtab-remote-cli` takes the same commands.

## Check

- Build the image on the Mac (no Docker in the dev container: ask the user), run it, and run the phase 40 e2e against it with `hushtab-remote-cli`.

## Result

- `Dockerfile`: `node:22-bookworm-slim`, Google Chrome stable from Google's `.deb` for the build arch (`google-chrome-stable_current_$(dpkg --print-architecture).deb`, amd64 or arm64), `xvfb`, `tini`, `fonts-liberation`, `fonts-noto-color-emoji`. The package goes to `/opt/hushtab` with `npm ci --omit=dev` and `npm link`. Runs as user `hushtab` (`useradd` picks the uid: the base image's `node` user has 1000). `/tmp/.X11-unix` is created with mode 1777 for Xvfb. `HUSHTAB_HOST=0.0.0.0`, `EXPOSE 8931`, `HEALTHCHECK` on `/health` with Node's `fetch` (no curl call at runtime).
- `docker-entrypoint.sh`: starts `Xvfb :99 -screen 0 1920x1080x24 -nolisten tcp` in the background, then `exec hushtab-server`. `tini` is PID 1 and reaps the daemon and Chrome processes the CLI leaves behind.
- `.dockerignore`: `node_modules`, `.git`, `backlog`, `test`, CLI output dirs.
- `docker-compose.example.yml`: `hushtab` built from the repo, token from env, named volumes, `shm_size: 1gb`, no published port; an `agent` placeholder service with `HUSHTAB_URL=http://hushtab:8931`, started after the healthcheck passes.
- `README.md`: differences from Playwright CLI (Patchright plus Google Chrome, blocked commands with reasons, Markdown page content, `eval` isolated world), local install, remote setup and server env vars, volumes, sandbox note, security notes, development commands.
- `skills/hushtab-cli/SKILL.md`: adapted from `patchright-core`'s `playwright-cli` skill, with only allowed commands, the Markdown page format and ref rules, the differences, and a note that `hushtab-remote-cli` takes the same commands. `package.json` ships `skills`.
- `test/e2e/remote.test.js`: with `HUSHTAB_E2E_URL` (and `HUSHTAB_TOKEN`) it runs against a running server, such as the container, instead of starting one.

### Decisions beyond the plan

- Patchright's installer (`reinstall_chrome_stable_linux.sh`) exits with "not supported on Linux Arm64", so the image installs Google's `.deb` on both arches; apt pulls Chrome's dependencies.
- Browser profiles live in `/home/hushtab/.cache` (the daemon's `~/.cache/ms-playwright/daemon`), a second volume, not in `/workspace`: the server returns every file that changes in `/workspace`, which would send profile files (cookies) with every reply.
- `hushtab-remote-cli` is not a single file: `lib/file-args.js` reads the command flags from `patchright-core`'s `help.json`. The README says to install it with `npm i -g hushtab`; `patchright-core` has no install script and downloads no browser.
- Sandbox: on Linux the daemon turns Chrome's sandbox on for `channel: "chrome"` (`coreBundle.js:77046`). Under Docker's default seccomp profile it fails (Mac run: `setuid sandbox: failed to move to new namespaces`). The user chose to keep it with `seccomp-chrome.json`: Docker's default profile from moby v28.5.2 (`vendor/github.com/moby/profiles/seccomp/default.json`), with the flag mask removed from the non-s390 `clone` rule and `unshare` allowed. No `SYS_ADMIN`. README and compose pass it with `--security-opt`; `PLAYWRIGHT_MCP_SANDBOX=false` is the documented fallback.
- `shm_size: 1gb` / `--shm-size=1g` in the examples: Docker's 64 MB `/dev/shm` makes Chrome tabs crash on large pages.

### Checks

- `npm test` passes. `HUSHTAB_E2E=1 HUSHTAB_E2E_HEADLESS=1 node --test test/e2e/remote.test.js` passes in the dev container (in-process server) after the change.
- On the Mac (2026-11-23): image built; the container without a seccomp profile failed `open` (Chrome's sandbox: `setuid sandbox: failed to move to new namespaces`). With `--security-opt seccomp=seccomp-chrome.json`, `test/e2e/remote.test.js` against the container (`HUSHTAB_E2E_URL`) passes, sandbox on.
- On the Mac: `docker compose -f docker-compose.example.yml up -d hushtab` from the repo root resolves the relative `seccomp=seccomp-chrome.json`, and the service turns `healthy`.

## Review

| Reported | Fixed |
|---|---|
| `useradd --uid 1000` collides with the base image's `node` user | Yes: uid left to `useradd` |
| Xvfb as non-root has no `/tmp/.X11-unix` (no tmpfiles in a container) | Yes: created as root with mode 1777 |
| README and Result said the image keeps Chrome's sandbox and `PLAYWRIGHT_MCP_SANDBOX=false` is the fallback; Playwright adds `--no-sandbox` unless it is `true` | Yes, then corrected again: the reviewer and I misread it. The daemon turns the sandbox on for Chrome on Linux; the Mac run failed on it. Fixed with `seccomp-chrome.json` |
| `[button "Sign in"]` in the docs; the converter prints unflagged buttons as `[button Sign in]` | Yes: examples and format rule in README and skill match the converter |
| `Email: [textbox "Email"]` label not what the converter prints | Yes: example is `[textbox "Email"] e5`, value format documented |
| `docker run` example has no network, so `http://hushtab:8931` does not resolve | Yes: README says to create a network and join both containers |
| README says one log line per request; 401/400/413 are not logged | Yes: "per command run" |
| `HUSHTAB_E2E_URL` without `HUSHTAB_TOKEN` sends the token "undefined" | Yes: clear error |
| Google `.deb` is not pinned or checksummed | No: Google serves only the current stable `.deb`, and the plan wants current stable Chrome; the `.deb` is signed by Google, fetched over HTTPS |
| Xvfb has no readiness wait or liveness check | No: Chrome starts on the first `open`, well after Xvfb; a dead Xvfb shows as a failing `open` |
