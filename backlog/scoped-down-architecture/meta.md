# Scoped down architecture

We should scope down Hushtab features according to its main purpose. That purpose is to give llm agent user a tool, that agent can use to search the web and get the data from the web pages without being restricted by automation blocking mechanism or the politics of its main harness (be it Claude Code, Codex etc.). 

Therefore we should:

- scope down available cli commands to the set that is strictly required to search, browse, explore web pages properly
- clean the architecture and tooling used by Hushtab to make the architecture clean and readable
- streamline snapshot generation process, so that the page snapshot agent gets by using Hushtab, include only relevant information (no ads, cookie banners automatically rejected etc.) - to minimize token usage
- let the user easily add parsers for specific urls that would help to streamline the md output, the way we did previously for the results of the search command - to minimize the token usage
- update the README.md file with proper information on the tool, including short examples and a nice Hushtab logo
- we can consider package name update if we decide „Hushtab" does not match the purpose described above

Speed is not a main Hushtab issue. The main issue is to get the relevant data at lowest token cost possible.

Example: user wants to get the data of the item A on the website B. Asks the agent to do it using Hushtab. Agent gets the B snapshot using Hushtab (only data that matters). It discovers that the item A data can only be obtained by using search input and button on the page B, providing A name. So for each A-like item, to get its data, agent would need to follow this path. Then agent, based on the Hushtab skill and the website B snapshot, is able to create a parser that would scope down the data got from website B to only the input field and the button and the result that is displayed after search. Then, for each A-like data acquisition request, agent can follow the same path, on the lowest possible token count.

## Decisions

- **Own browser server instead of the Playwright CLI wrapper.** Hushtab drives Chrome through Patchright's public API: `launchPersistentContext` (channel `chrome`, headed, `viewport: null`), `page.ariaSnapshotJSON({ mode: 'ai' })` for the tree with refs, and `page.locator('aria-ref=e5')` for actions. A spike on 2026-11-25 confirmed that both work through the public API. The old wrapper hijacks `console.log`, overrides `process.exit`, parses YAML text and depends on `patchright-core/lib/tools/cli-client`, an internal client path. All of that goes: `lib/wrapper.js`, `lib/commands.js`, `lib/file-args.js` and the YAML parser in `lib/snapshot-md.js`.
- **One code path for local and remote.** `hushtab serve` is the only browser host: an HTTP server with a bearer token. In local mode, the CLI starts it in the background on `127.0.0.1` when it is not running. In remote mode (`HUSHTAB_URL` set), the CLI talks to the server in the container. The server only runs browser actions and returns the page tree. The CLI does all the rendering, site files, recipes, consent handling and waiting, so site files live on the agent's machine and are never sent to the server.
- **One command: `hushtab`.** The `hushtab-cli`, `hushtab-remote-cli` and `hushtab-server` bins are replaced (user's choice). The package name stays `hushtab`: a quiet tab fits "not blocked by automation checks".
- **Scoped-down command set.** Only commands that search, read and explore pages:
  - `search <query>`: web search (built-in Ecosia site file).
  - `open <url>`: navigates, and starts the browser if needed. It replaces `open` and `goto`.
  - `snapshot [ref] [--full]`: prints the page, or the subtree at `ref`.
  - `find <text>`: only the page lines that contain the text.
  - `click <ref>`.
  - `fill <ref> <text> [--submit]`.
  - `select <ref> <value>`.
  - `press <key>`.
  - `back`.
  - `run <site> [input]`: runs a site file's recipe.
  - `sites`: lists the site files.
  - `close`.
  - `install-browser`, `serve`: setup and server.
  
  Dropped: `eval`, `run-code` (arbitrary JS in the server, now gone as a risk), screenshots, PDF, tabs, sessions (`-s`), cookies, storage, network, routes, video, uploads, drag/hover/type, emulation. A link that opens a new tab is followed automatically. `back` on a tab without history closes it and returns to the tab that opened it.
- **Snapshot streamlining**, all in the CLI, for every page:
  - The ad filter, link dedup and ref pruning are kept.
  - Main-first view: when the page has one `main` landmark, only `main` (and any open dialog) is printed, plus one line listing the omitted landmarks with their refs. `snapshot <ref>` prints one of them, and `--full` prints the whole page.
  - Cookie consent is rejected automatically. After `open`, `search`, `run` and `click`, a dialog, region or iframe with a reject-type button (a fixed list of names in several languages) gets that button clicked, then the page is snapshotted again. The output says so in one line.
- **Site files replace the JS parsers** (user's choice: one concept for parsers and recipes). Each site is one Markdown file:
  - Frontmatter `match`: a URL pattern. The **Keep** list shapes every matching page; this was the parser's role.
  - Optional **Steps** make the file a recipe: `hushtab run <name> <input>`.
  - Elements use the snapshot notation the agent already reads, `[role "name"]` (or `[role]` for every element of that role), so the agent copies lines from a snapshot.
  - Plain Markdown (user's preference over JSON), with fixed sections. An invalid file prints a clear error with its path and line.
  - Built-in sites ship in `sites/` in the package. User sites live in `~/.config/hushtab/sites/`, and a user file overrides a built-in one of the same name.
  - `search` stays web search only, and runs the built-in `ecosia` site file. `run` is the command for recipes (user's choice: not `search`).
- **Ecosia port.** The Ecosia JS parser is ported to a site file only if its output grows by at most 5% (measured on `test/fixtures/ecosia-search.yml`). Otherwise the site file format gets the smallest missing feature, and the 5% check applies again.
- **No file transfer between CLI and server.** No command takes or creates files, so the `/workspace` volume, `HUSHTAB_WORKSPACE` and the returned-files logic go.
- **Browser profile.** `~/.cache/hushtab/profile`, locally and in the container (the `/home/hushtab/.cache` volume). The old profile under `~/.cache/ms-playwright/daemon/` is not migrated: logins and the Ecosia consent cookie must be set again.
- **Token measurement on fixtures only.** Phase 10 records the current output size of every fixture as the baseline, and phase 70 compares against it. The agent benchmark (`bench/web-search.js`) is updated to `hushtab` but not rerun, to save plan usage. The user can ask for a rerun.
- **Web fetch benchmark** (phases 80 and 90, added after phase 70). `bench/web-fetch.js` compares WebFetch with `hushtab open` the way `bench/web-search.js` compares search: fresh `claude -p` sessions on Opus, same token, cost and plan-usage numbers. The shared session code moves to `bench/claude.js`. It scores correct answers to a fixed question per page (an article, a table, a page with a bot check), not item counts. Results stay in the gitignored `bench/results/`; only the framework is committed. Phase 90 runs it once and adds the summary to `README.md` next to "Measured: search". This run is an exception to "not rerun": the README needs real numbers. The search benchmark is not rerun.
- **Catalogue benchmark** (phases 100 and 110, added after phase 90). Hushtab's main use is reading repeatable data from many similar pages of one site, so a third benchmark tests that, next to the single-page web fetch one. `bench/catalogue.js` reads 5 plant pages from each of 2 plant catalogues and asks for the same 3 fields on every page. Catalogues: NCSU Extension Gardener Plant Toolbox (`plants.ces.ncsu.edu`, open to `curl`, the fair comparison) and Gardenia.net (`www.gardenia.net/plant/...`, Cloudflare 403 to `curl`, the bot-check case). Modes: `webfetch`, `open` (no site file), `open-site` (`hushtab open` with a site file for the catalogue). The site files are written by us beforehand (user's choice), so their writing cost is not measured; the README says so. They are generic per catalogue (the plant's facts block), not tailored to the 3 fields. They live in `bench/sites/`, not in the package's `sites/`, so they never change `open` for users or for the `open` mode.
- Not in scope: printing only what changed after an action, parallel sessions, and screenshots for captchas (the browser is headed, so the user sees it).

## Host check (`git diff main...HEAD`)

No new dependencies (`patchright-core` 1.64.3 unchanged) and no install or build scripts. `install-browser` runs Patchright's Chrome installer, as on `main`.

WARNING: every local command now starts a detached `hushtab serve --local` process on the host, an HTTP server on `127.0.0.1` (random port) that drives Chrome with the persistent profile `~/.cache/hushtab/profile` (logins, cookies). It keeps running until `hushtab close`. Any local process that can read `~/.cache/hushtab/server.json` (mode `0600`, holds the bearer token) can control that browser.
WARNING: files written outside the project: `~/.cache/hushtab/` (`server.json`, a start lock, the Chrome profile, all `0700`/`0600`). User site files are read from `~/.config/hushtab/sites/`.
WARNING: a site file's `open` steps navigate the browser to any `http:`/`https:` URL in it, with the logged-in profile. A user site file from an untrusted source should be read before `hushtab run`.
WARNING: `docker-entrypoint.sh` deletes `~/.cache/hushtab/profile/Singleton*` before start; it runs only in the container, but a profile volume shared by two servers would be corrupted.
WARNING: `bench/web-search.js` and `bench/web-fetch.js` start real `claude -p` sessions on the logged-in account (plan usage, network access to the benchmark pages, Crunchbase included), with `--permission-mode dontAsk` and only the listed tools allowed. They create and delete temp dirs under the OS temp dir, write `bench/results/`, and in the `hushtab` modes run `hushtab close`, which stops a running local Hushtab server.
WARNING: `bench/catalogue.js` starts 30 real `claude -p` sessions on the logged-in account (plan usage, network access to plants.ces.ncsu.edu and www.gardenia.net), like the other benchmarks. In the `open-site` mode it writes `bench-ncsu-plant.md` and `bench-gardenia-plant.md` into `~/.config/hushtab/sites/`, outside the project, and deletes them afterwards. It refuses to overwrite existing files of those names. If the process is killed with SIGKILL, the files stay and change `hushtab open` on those two sites until removed.
