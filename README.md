# Hushtab

A browser CLI for LLM agents. It takes the commands of [Playwright CLI](https://playwright.dev/agent-cli/introduction), with three differences:

- **Real Google Chrome through [Patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright).** Patchright is a patched Playwright that hides the usual automation traces, so pages that block automated browsers load normally. Hushtab always uses Google Chrome (not Chrome for Testing), headed, with a persistent profile, no viewport or user-agent override. `open --browser`, `--mobile` and `--device` are rejected: they change the fingerprint.
- **Only commands that work under Patchright.** Blocked commands exit 1 with the reason:
  - `console`: Patchright disables the CDP Console domain, so there are no console messages.
  - `tracing-start`, `tracing-stop`: traces hang under Patchright.
  - `recording-start`, `recording-stop`, `generate-locator`, `highlight`, `show`, `pause-at`, `resume`, `step-over`, `tray`: recorder, dashboard and test-debugging tools. They rely on exposed bindings and init scripts, which Patchright breaks.
  - `attach`, `detach`: they connect to a browser Hushtab did not launch, which skips the Patchright launch settings.
  - `install`: it installs Playwright CLI skills. Hushtab's skill is in `skills/hushtab-cli`.
  - `webmcp-list`, `webmcp-call`: experimental, and they depend on page bindings.
- **Markdown page content.** After each command, Playwright CLI links a YAML accessibility snapshot. Hushtab prints the page inline as compact Markdown instead (about half the tokens), with the same element refs:

  ```
  ### Page content
  # Sign in e3
  [textbox "Email"] e5
  [button Sign in] e6
  ```

`eval` runs in Patchright's isolated world: the page's DOM is shared, but globals set by the page's scripts are not visible (`eval "window.pageGlobal"` prints `undefined`). `run-code` gets the full Playwright API, so it can still reach the blocked features (for example `page.context().tracing`).

## Local install

Node 20 or later.

```bash
npm i -g hushtab
hushtab-cli install-browser   # installs Google Chrome; on Linux arm64 install the .deb from Google instead
hushtab-cli open https://example.com
hushtab-cli click e6
hushtab-cli close
```

The browser runs headed (headless Chrome is easier to detect). `open --headless` runs it without a window. On Linux without a display, run under Xvfb or use `--headless`.

## Remote: Hushtab in a container

The Docker image runs `hushtab-server`, an HTTP API that runs `hushtab-cli` inside the container with headed Chrome on Xvfb. In the agent's container, `hushtab-remote-cli` takes the same commands and prints the same output, so the agent sees the same CLI and Hushtab stays out of its project.

```bash
docker build -t hushtab .
docker run -d --name hushtab --shm-size=1g --security-opt seccomp=seccomp-chrome.json -e HUSHTAB_TOKEN="$(openssl rand -hex 32)" \
  -v hushtab-workspace:/workspace -v hushtab-profiles:/home/hushtab/.cache hushtab
```

The agent's container reaches it as `http://hushtab:8931` only on a shared user-defined network: `docker network create hushtab-net`, then `--network hushtab-net` on both containers.

The image is multi-arch (amd64, arm64). `docker-compose.example.yml` runs it next to an agent container on a private network.

In the agent's container (Node 20+), install `hushtab-remote-cli` with `npm i -g hushtab`. It needs no browser: it only reads the command list from `patchright-core`, which downloads no browser on install. Then:

```bash
export HUSHTAB_URL=http://hushtab:8931 HUSHTAB_TOKEN=...
hushtab-remote-cli open https://example.com
hushtab-remote-cli screenshot --filename=shots/page.png   # lands in ./shots/page.png
```

Input files (`upload`, `state-load`, `drop --path`, `run-code --filename`) are sent with the request. Files the command creates or changes in the server's workspace (screenshots, `state-save`, videos, `--filename` outputs) come back to the same relative paths in the current directory.

### Server environment

| Variable | Default | |
|---|---|---|
| `HUSHTAB_TOKEN` | (required) | Bearer token for `POST /run` |
| `HUSHTAB_HOST` | `127.0.0.1`, image: `0.0.0.0` | Listen address |
| `HUSHTAB_PORT` | `8931` | Listen port |
| `HUSHTAB_WORKSPACE` | `/workspace` | cwd of every command; output files are returned from here |
| `PLAYWRIGHT_MCP_SANDBOX` | on | `false` starts Chrome with `--no-sandbox` (see below) |

`GET /health` answers `ok` without a token; the image's healthcheck uses it. Requests run one at a time, each with a 120 s limit (exit code 124).

Volumes: `/workspace` (command outputs) and `/home/hushtab/.cache` (browser profiles: logins and cookies). Profiles are kept out of `/workspace` because the server returns every file that changes there.

Chrome runs as the non-root user `hushtab`, with its sandbox on: a page that exploits a Chrome bug stays locked in its renderer process. The sandbox creates Linux namespaces, which Docker's default seccomp profile blocks, so Chrome fails to start (`setuid sandbox: failed to move to new namespaces`). Run the container with `--security-opt seccomp=seccomp-chrome.json` (the path is resolved where you run `docker`; the example compose file sets it). That profile is Docker's default (moby v28.5.2) with two changes: `clone` may take namespace flags, and `unshare` is allowed. It needs no `--cap-add=SYS_ADMIN`, which would give the container far broader rights.

If your host still refuses user namespaces (some kernels and AppArmor setups do), `PLAYWRIGHT_MCP_SANDBOX=false` starts Chrome without the sandbox. The container is then the only isolation between web pages and the server, its token and the stored logins.

## Security

- The token guards a server that runs browser automation and `run-code`, which is arbitrary JavaScript in the server's Node process. Anyone with the token controls the container. Use a long random token.
- Keep the port off public networks. The example compose file publishes no port: only containers on its network reach the server. Traffic is plain HTTP; put TLS in front if it leaves the host.
- The server logs one line per command run (command, exit code, duration), never arguments: they can hold text typed into forms.

## Agent skill

`skills/hushtab-cli/SKILL.md` teaches an agent the allowed commands and the Markdown page format. The same skill covers `hushtab-cli` and `hushtab-remote-cli`.

## Development

```bash
npm test                                  # unit tests
HUSHTAB_E2E=1 node --test test/e2e        # every allowed command against real Chrome (HUSHTAB_E2E_HEADLESS=1 for headless)
HUSHTAB_E2E=1 HUSHTAB_E2E_URL=http://localhost:8931 HUSHTAB_TOKEN=... node --test test/e2e/remote.test.js   # against a running server
```
