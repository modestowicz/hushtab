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

  Some known pages, selected by their URL, print a compact page-specific view instead, marked by a `(compact view for …)` line; `snapshot --full` prints the whole page. On those pages, `open` and `goto` wait up to 10 s until the parser can render the page (results still loading, or a bot check page in front). To add one, add a `{ match, render }` entry to `sites` in `lib/sites.js`: `match` gets the page `URL`, `render` gets the parsed snapshot tree and returns the Markdown, or `undefined` to fall back to the generic view.
- **`search <query>`.** `hushtab-cli search best hiking trails` opens the search engine's results page (`goto`, or `open` when no browser is open) and prints its compact view, all in one call. To switch the engine, add a provider in `lib/search/` (`{ name, searchUrl, match, render }`, like the existing one) and change the `require` in `lib/search.js`; `lib/sites.js` takes the parser from there. Every word after `search` is part of the query, `-word` too; only `-s`/`--session` are options.

`eval` runs in Patchright's isolated world: the page's DOM is shared, but globals set by the page's scripts are not visible (`eval "window.pageGlobal"` prints `undefined`). `run-code` gets the full Playwright API, so it can still reach the blocked features (for example `page.context().tracing`).

## Hushtab search vs Claude WebSearch

`hushtab-cli search <query>` gives an agent a web search in one call, run in a real browser, as fast as Claude Code's built-in WebSearch and with fewer tokens.

Claude Code sessions on Opus, 3 queries (an npm package, a release date, local places), 1 run each, measured with `bench/web-search.js`. Means per search:

| | Claude WebSearch | Hushtab search |
|---|---|---|
| Time | 15.4 s | 15.2 s |
| Tool calls | 1 | 1 |
| Results | 17 | 10 |
| Total tokens | 33.1k | 24.4k (-26%) |
| Of them, a separate Haiku search call | 14k | none |
| Cost for 3 searches | $0.335 | $0.344 |
| 5-hour plan usage for 3 searches | +2 pp | +3 pp |

How they differ:

- **The real results page.** WebSearch returns results from its own search backend. Hushtab search returns the search engine's first results page as a person sees it: 10 ranked results with title, real URL and snippet, and a `Next` link.
- **The next step is one command away.** Every result has an element ref, so the agent can `click e133` to read a result, or follow `Next` to page 2, in the same browser. After WebSearch, reading a page needs another tool.
- **No second model.** WebSearch hands the query to a separate Haiku call, which is 14k of its 33k tokens. Hushtab search costs only the main model's tokens.
- **Your browser.** The search runs in headed Google Chrome with Hushtab's persistent profile, on your machine, or in the Hushtab container through `hushtab-remote-cli search`.
- **About the same price.** Time and cost are within 3%. The usage deltas are 1 point apart, which is the window's step size.
- **Where WebSearch is better:** more results per search, and no browser to install or keep running.

With 1 run per query these numbers are rough, and search results change from run to run. The WebSearch runs used Claude Code's `auto` permission mode, the Hushtab runs `dontAsk`.

### What made it fast

Early runs had the agent search with plain `open` and `snapshot` commands, on a results page that hid the real URLs behind redirect links. The agent needed many calls per search, and every page it read stayed in the context for all later calls. These changes brought it down to one call:

- **A results page with direct links.** `search` uses an engine whose results link the real URLs, so the agent has nothing to resolve.
- **Markdown snapshots.** Pages print as compact Markdown instead of the YAML accessibility tree, at about half the tokens.
- **Snapshot filters for every page.** Ad blocks are removed, a link repeated with the same `href` is kept once, and unnamed containers that cannot be clicked lose their refs. On one results page, an ad iframe alone was 59% of the snapshot.
- **A compact view of the results page.** A site parser prints only the search box, the numbered results and `Next`: 3-4k characters, down from 5-23k for the whole page before the filters. `snapshot --full` still shows the whole page.
- **Wait for the results.** `open` and `goto` wait up to 10 s until the parser can render the page, while the results load or a bot check page is in front. The agent no longer waits and snapshots again: 1 call instead of 2-3, and 43% fewer tokens.
- **One command.** `search` builds the search URL, opens the browser when needed and prints the compact results, so the agent does not need to know the engine or its URL format.

## Local install

Node 20 or later.

```bash
npm i -g hushtab
hushtab-cli install-browser   # installs Google Chrome; on Linux arm64 install the .deb from Google instead
hushtab-cli open https://example.com
hushtab-cli click e6
hushtab-cli close
```

The browser always runs headed: headless Chrome is easier to detect, so `open --headless` is rejected. On Linux without a display, run under Xvfb.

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

`hushtab-remote-cli search <query>` needs an image built with this command. Reject the search engine's cookie consent once in the server's Chrome profile (`hushtab-remote-cli search x`, then `snapshot --full` and `click` the reject button). The compact view skips the dialog, but it stays on the page until rejected.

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
- `hushtab-remote-cli` sends the token only to `HUSHTAB_URL` and follows no redirects. It writes returned files only inside the current directory: it skips a file whose path is a symlink, or whose folder path leads out of the current directory through a symlink, and then exits with code 1.
- `hushtab-cli install-browser` runs Playwright's Chrome install script as root (through `sudo` or `su` on Linux and macOS). The script downloads Chrome from `dl.google.com` and installs it with `apt-get` (Debian, Ubuntu) or into `/Applications` (macOS). It stops if Chrome is already installed, unless `--force` is given or the `CI` variable is set: then it removes the installed Chrome first (`apt-get remove`, or deleting `/Applications/Google Chrome.app`). On Windows it downloads Google's MSI and runs `msiexec` through PowerShell.
- Installing the package runs no scripts and downloads no browser.

## Agent skill

`skills/hushtab-cli/SKILL.md` teaches an agent the allowed commands and the Markdown page format. The same skill covers `hushtab-cli` and `hushtab-remote-cli`.

## Development

```bash
npm test                                  # unit tests
HUSHTAB_E2E=1 node --test test/e2e        # every allowed command against real Chrome
HUSHTAB_E2E=1 HUSHTAB_E2E_URL=http://localhost:8931 HUSHTAB_TOKEN=... node --test test/e2e/remote.test.js   # against a running server
```
