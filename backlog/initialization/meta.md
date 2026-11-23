# Initialization

I would like to have a cli tool that could be used as Playwright CLI by LLM agent, with some differences:

1. Uses Patchright paired with Chrome (not Chrome for testing), so that it can bypass automated browsing checks.
2. Uses only commands from the set described in https://playwright.dev/agent-cli/introduction that are not blocked by Patchright patches (see https://github.com/Kaliiiiiiiiii-Vinyzu/patchright for details).
3. Returns current page state after each hushtab-cli command, just like Playwright CLI, but instead a snapshot being the accessibility tree with element refs for the next command, it should be markdown formatted document with element refs for the next command (to be more token-efficient).
4. Can be installed as an npm module but also holds a Dockerfile and hushtab-remote-cli script in its repo. The Dockerfile would let user run a container that would expose API, that can be used by hush-remote-cli script to give an agent working in another container CLI tool experience, while using API to call Hushtab container. This way Hushtab could be used as a separate tool, without a need to add it to someones project directly.
## Decisions

- Build on `patchright-core` (pinned, 1.64.3 at planning time). It already ships Playwright's CLI client (`lib/tools/cli-client/program`, exported) and daemon (`lib/entry/cliDaemon.js`). Hushtab is a thin wrapper around that `program()`, the same way `@playwright/cli` wraps `playwright-core`. Hushtab does not reimplement the daemon, sessions, refs or commands.
- Patchright is npm `patchright` / `patchright-core`, repo `github.com/Kaliiiiiiiiii-Vinyzu/patchright`. Never install the npm package `patchwright` (repo `github.com/codeiva11/patchwright`, created 2026-10-31): it is an unrelated, likely typosquatting package.
- Plain CommonJS JavaScript with `// @ts-check`, no build step. Node 20+. Tests use `node:test`.
- npm package `hushtab` (name free on npm at planning time). Binaries: `hushtab-cli`, `hushtab-remote-cli`.
- Browser is always Google Chrome (`channel: "chrome"`), persistent profile, `viewport: null`, no custom user agent or headers: the Patchright best practice. `--browser`, `--mobile` and `--device` are rejected: they change the fingerprint.
- Command allowlist, from the command list of the `patchright-core` 1.64.3 help. Commands that Patchright breaks or that do not fit are blocked with a clear error. Phase 20 confirms the list with a live test of each command.
- Snapshot: the wrapper converts the daemon's YAML accessibility snapshot into compact Markdown and prints it inline in place of the `### Snapshot` file link. Refs stay `eN`, so they work with the next command unchanged.
- Remote mode: the Docker image runs an HTTP server. The server runs `hushtab-cli` inside the container for each request. `hushtab-remote-cli` sends its argv to that server and prints the reply, so the agent sees the same CLI. Files cross the boundary in the request and the reply (uploads in, screenshots and saved state out). A bearer token is required.
- Docker image is multi-arch: Google Chrome stable has an arm64 Linux build (158.x in the apt repo at planning time). Chrome runs headed on Xvfb inside the container.
- Local mode runs Chrome headed by default, because headless Chrome is easier to detect. `open --headless` opts in to headless. The Docker image always runs headed on Xvfb.

## Host safety check

WARNING: New dependency `patchright-core` 1.64.3 (third-party Playwright fork, no install script). On a host it launches Google Chrome and a background daemon, and keeps profiles with logins and cookies in the user cache dir (`~/.cache/ms-playwright/daemon`, `~/Library/Caches/ms-playwright/daemon` on macOS).
WARNING: `hushtab-cli install-browser` runs Patchright's Chrome installer, which downloads Chrome from dl.google.com and asks for `sudo` on Linux.
WARNING: `hushtab-cli run-code` and `eval --filename` run arbitrary Playwright JavaScript in the Node process, with the user's file and network access.
WARNING: `hushtab-server` is an HTTP server that runs `hushtab-cli` (including `run-code`) for any holder of `HUSHTAB_TOKEN`. Run on a host, that is remote code execution as the host user; it binds `127.0.0.1` by default, and `HUSHTAB_HOST=0.0.0.0` exposes it.
WARNING: `hushtab-remote-cli` uploads the local files named in `upload`, `state-load`, `drop --path` and `run-code --filename` to `HUSHTAB_URL`, and writes files the server returns under the current directory (paths outside it are refused).
WARNING: `hushtab-cli` reads and deletes `.playwright-cli/page-*.yml` in the current directory, and rewrites the file given to `snapshot --filename` with Markdown.
WARNING: The Dockerfile downloads the current Google Chrome `.deb` from dl.google.com without a version pin or checksum (inside the image build, not on the host).
WARNING: `seccomp-chrome.json` loosens Docker's default seccomp profile for the container: `clone` with namespace flags and `unshare` are allowed, so Chrome's sandbox can start.
WARNING: `HUSHTAB_E2E=1` tests launch Chrome and start a local HTTP fixture server and `hushtab-server` on `127.0.0.1`.
