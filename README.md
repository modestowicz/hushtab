<p align="center"><img src="assets/logo.svg" width="96" alt="Hushtab logo"></p>

# Hushtab

Web search, image search and page reading for LLM agents. Hushtab runs a real Google Chrome through [Patchright](https://github.com/Kaliiiiiiiiii-Vinyzu/patchright), so pages that block automated browsers load normally, and prints each page as compact Markdown with only what matters: the main content, no ads, the cookie banner already rejected. It is one shell command, `hushtab`, so any agent that can run a shell uses it, whatever web tools its own harness allows. The goal is the relevant data at the lowest token cost.

## Why Hushtab

Agent harnesses ship their own web tools, such as Claude Code's WebSearch and WebFetch. They are quick, but they fetch pages without a real browser, so sites with bot checks block them. They cannot click, fill a form or stay logged in. WebFetch also hands you a small model's summary of the page instead of the page. Hushtab gives the agent the page itself, as a person sees it in Chrome, trimmed to what matters:

- **Not blocked.** Real Google Chrome, headed, with a persistent profile: pages that refuse automated clients load normally.
- **Interactive.** Click, fill, select, press, go back. Search forms, "load more" buttons and logins work.
- **Few tokens.** Main content only, ads removed, cookie banner rejected, duplicate links dropped. A search prints its 10 results in about 3.4k characters, against 8.4k for the whole results page. An image search prints 10 images in about 3.9k characters (one sample), each with a small thumbnail URL to look at before the full image.
- **Shorter on every revisit.** A site file you write once prints only the elements you keep on that site's pages, and its recipe replays a search form in one command. It saves when the agent reads what `open` prints: 26% of the tokens on a plant catalogue in the benchmark below (5 runs), but only 2% where the agent sent the page to `/dev/null` and used `find`.
- **Any harness.** One shell command. Agents in Claude Code, Codex or any other harness that runs a shell can use it, even when the harness's own web tools are off or restricted.

## Setup

Pick where Chrome runs. The agent always runs the same `hushtab` commands; only the install and `HUSHTAB_URL` differ.

| Case | Chrome runs | Install on the agent's side | `HUSHTAB_URL` |
|---|---|---|---|
| [Local](#local) | on the agent's machine | `npm i -g hushtab patchright-core@1.64.3` | unset |
| [Local agent, server in a container](#local-agent-server-in-a-container) | in a container on the same machine | `npm i -g hushtab@0.3.0` | `http://127.0.0.1:8931` |
| [Agent in a container, server in another container](#agent-in-a-container-server-in-another-container) | in a container next to the agent's | `npm i -g hushtab@0.3.0` | `http://hushtab:8931` |

All cases need Node 20 or later on the agent's side. Use the same version for the `hushtab` package and the server image: the container commands below pin both to 0.3.0.

### Local

The agent and Chrome run on one machine. Install [Google Chrome](https://www.google.com/chrome/) first (on Linux, Google's `.deb` or `.rpm`), then Hushtab with its browser driver, `patchright-core` (an optional peer dependency, so it is named in the install):

```bash
npm i -g hushtab patchright-core@1.64.3
hushtab search best hiking trails near Krakow
hushtab click e133                 # open a result by its ref
hushtab find "Opening hours"       # only the lines that contain the text
hushtab close
```

The first browser command starts a local Hushtab server and Chrome in the background; `close` stops both. Chrome always runs headed, with a persistent profile in `~/.cache/hushtab/profile`, so logins stay. On Linux without a display, start a virtual one first: `Xvfb :99 -screen 0 1920x1080x24 & sleep 1; export DISPLAY=:99`.

### Local agent, server in a container

Chrome runs in a container, so pages never run on the agent's machine. The container publishes its port on `127.0.0.1` only:

```bash
curl -fsSLO https://raw.githubusercontent.com/modestowicz/hushtab/v0.3.0/seccomp-chrome.json
export HUSHTAB_TOKEN=$(openssl rand -hex 32)
docker run -d --name hushtab -p 127.0.0.1:8931:8931 --shm-size=1g --security-opt seccomp=seccomp-chrome.json \
  -e HUSHTAB_TOKEN -v hushtab-profiles:/home/hushtab/.cache ghcr.io/modestowicz/hushtab:0.3.0
```

On the agent's side, install only the client (it downloads no browser and no driver) and point it at the server:

```bash
npm i -g hushtab@0.3.0
export HUSHTAB_URL=http://127.0.0.1:8931   # and HUSHTAB_TOKEN from above
hushtab open https://example.com
```

### Agent in a container, server in another container

Both containers join one user-defined Docker network, and the server publishes no port. The agent reaches it by its container name:

```bash
curl -fsSLO https://raw.githubusercontent.com/modestowicz/hushtab/v0.3.0/seccomp-chrome.json
export HUSHTAB_TOKEN=$(openssl rand -hex 32)
docker network create hushtab-net
docker run -d --name hushtab --network hushtab-net --shm-size=1g --security-opt seccomp=seccomp-chrome.json \
  -e HUSHTAB_TOKEN -v hushtab-profiles:/home/hushtab/.cache ghcr.io/modestowicz/hushtab:0.3.0
```

Start the agent's container with `--network hushtab-net`, or connect a running one with `docker network connect hushtab-net <agent-container>`. In a dev container built from an image or a Dockerfile, add `"runArgs": ["--network=hushtab-net"]` to `devcontainer.json` (the network must exist first). In the agent's image:

```bash
npm i -g hushtab@0.3.0
export HUSHTAB_URL=http://hushtab:8931 HUSHTAB_TOKEN=...
hushtab open https://example.com
```

Or run both from [`docker-compose.example.yml`](https://raw.githubusercontent.com/modestowicz/hushtab/v0.3.0/docker-compose.example.yml): download it and `seccomp-chrome.json` into one directory, replace the `agent` service with your agent's image, and run `HUSHTAB_TOKEN=$(openssl rand -hex 32) docker compose -f docker-compose.example.yml up -d` there.

Site files live on the agent's side, in the agent container's `~/.config/hushtab/sites/`: mount a volume there to keep them when the container is recreated.

### The server in a container

The image runs `hushtab serve`, an HTTP server that runs the browser actions, with headed Chrome on Xvfb. It is multi-arch (amd64, arm64). To build it from a clone instead: `docker build -t hushtab .`.

| Variable | Default | |
|---|---|---|
| `HUSHTAB_TOKEN` | (required) | Bearer token for every command |
| `HUSHTAB_HOST` | `127.0.0.1`, image: `0.0.0.0` | Listen address |
| `HUSHTAB_PORT` | `8931` | Listen port |
| `HUSHTAB_NO_SANDBOX` | unset | `1` starts Chrome without its sandbox (see below) |

`GET /health` answers without a token; the image's healthcheck uses it. Commands run one at a time, each with a 120 s limit.

The volume `/home/hushtab/.cache` holds the browser profile (logins and cookies). Profiles from earlier versions (under `ms-playwright/daemon/`) are not migrated: log in again.

Chrome runs as the non-root user `hushtab` with its sandbox on, so a page that exploits a Chrome bug stays locked in its renderer process. The sandbox creates Linux namespaces, which Docker's default seccomp profile blocks (`setuid sandbox: failed to move to new namespaces`). Run the container with `--security-opt seccomp=seccomp-chrome.json` (the path is resolved where you run `docker`). That profile is Docker's default (moby v28.5.2) with two changes: `clone` may take namespace flags, and `unshare` is allowed. It needs no `--cap-add=SYS_ADMIN`, which would give the container far broader rights. If your host still refuses user namespaces, `HUSHTAB_NO_SANDBOX=1` starts Chrome without the sandbox: the container is then the only isolation between web pages and the stored logins.

### Add the skill to your agent

`hushtab skill` prints the agent skill: the commands, the page format and site files. It allows only `Bash(hushtab:*)`. For Claude Code, save it in a project:

```bash
mkdir -p .claude/skills/hushtab && hushtab skill > .claude/skills/hushtab/SKILL.md
```

or in `~/.claude/skills/hushtab/SKILL.md` for all projects. Other harnesses: put the output where they read instructions.

In the container cases, Claude Code can set the server variables in `.claude/settings.local.json`, so the token stays out of the repo. Claude Code ignores that file in git only when it creates it: if you create it yourself, add it to `.gitignore`.

```json
{
  "env": {
    "HUSHTAB_URL": "http://127.0.0.1:8931",
    "HUSHTAB_TOKEN": "<the server's token>"
  }
}
```

Use `http://hushtab:8931` when the agent runs in a container. `docker exec hushtab printenv HUSHTAB_TOKEN` prints the server's token.

### Check and troubleshoot

`hushtab sites` needs no server: it shows that the client runs and lists the site files, but checks neither Chrome nor the driver. `hushtab open https://example.com` checks the whole path to Chrome.

- `cannot reach`: the server is not running, or the agent is on another network or port. Check `docker ps`, the `-p` or `--network` option, and `HUSHTAB_URL`.
- `server replied 401`: `HUSHTAB_TOKEN` differs from the server's (`docker exec hushtab printenv HUSHTAB_TOKEN`).
- `HUSHTAB_URL is set, so HUSHTAB_TOKEN is needed too`: set `HUSHTAB_TOKEN` in this shell or in the harness's settings.
- `Google Chrome is not installed here`: install Chrome, or set `HUSHTAB_URL` to use a server.
- `patchright-core ... is not installed` (or another version is installed): install `patchright-core@1.64.3` next to `hushtab`, or set `HUSHTAB_URL`.
- `setuid sandbox: failed to move to new namespaces` in the server's log: the container runs without `--security-opt seccomp=seccomp-chrome.json`.

## Commands

| Command | |
|---|---|
| `search <query>` | Search the web (Ecosia) and print the results |
| `images <query>` | Search for images (Ecosia) and print the first 10 |
| `open <url>` | Open a page; starts the browser if needed |
| `snapshot [ref] [--full]` | Print the page, or the part at `ref`; `--full` prints the whole page, without site views |
| `find <text>` | Print only the page lines that contain the text |
| `click <ref>` | Click an element |
| `fill <ref> <text> [--submit]` | Type into a field; `--submit` presses Enter |
| `select <ref> <value>` | Pick an option |
| `press <key>` | Press a key: `Enter`, `Escape`, `ArrowDown` |
| `back` | Go back; on a new tab without history, close it |
| `run <site> [input]` | Run a site file's steps and print its view |
| `save <url...> --dir <folder> [--max <px>]` | Save up to 50 images to files; `--max` (16–4096) resizes to a JPEG of at most that many pixels on the longer side |
| `sites` | List the site files |
| `close` | Close the browser |
| `skill` | Print the agent skill (`SKILL.md`) |
| `serve` | Run a Hushtab server (see [the server in a container](#the-server-in-a-container)) |

Every word after `search` or `images` is part of the query. A link that opens a new tab is followed automatically. `--images` on `open`, `snapshot`, `find`, `click`, `fill`, `select`, `press`, `back` and `run` adds image URLs and sizes to the page output (see [images on a page](#images-on-a-page)).

`images` prints each result as title, size and source domain, then the full image, a small thumbnail (left out when the server cannot read it) and the source page:

```
2. 50 Fox Facts & Secrets You Want To Know - Facts.net (1600×1024, facts.net)
   image: https://facts.net/wp-content/uploads/2025/04/32-facts-about-red-fox-1743618912.jpg
   thumb: https://tse1.mm.bing.net/th/id/OIP.Sa1SWVNw9er4AeUTJPF3kAHaEv?r=0&pid=Api&w=200&h=200
   page: https://facts.net/fox-facts/
```

### Images on a page

With `--images`, each image line gives the image's URL (the largest `srcset` candidate, or the real source of a lazy image) and its size in pixels when known, so icons and logos can be dropped by size. A link around an image lists it after its own refs. Then `save` writes the images you pick:

```
$ hushtab open https://www.ikea.com/gb/en/cat/tables-chairs-fu002/ --images
...
- [An acacia/black SKOGSTA table](https://www.ikea.com/gb/en/cat/skogsta-series-60753/) e205 e207 ![An acacia/black SKOGSTA table](https://www.ikea.com/ext/ingkadam/m/4a12099bb03c48b0/original/PH195944.JPG?f=sg) 1600x2129
- [A white/white VIHALS table](https://www.ikea.com/gb/en/cat/vihals-dining-room-series-700641/) e215 e217 ![A white/white VIHALS table](https://www.ikea.com/ext/ingkadam/m/4e389e8b94be7fad/original/PE994318.jpg?r=3:4&p=0.2,0.5&f=sg) 1600x2129
...
$ hushtab save 'https://www.ikea.com/ext/ingkadam/m/4a12099bb03c48b0/original/PH195944.JPG?f=sg' 'https://www.ikea.com/ext/ingkadam/m/4e389e8b94be7fad/original/PE994318.jpg?r=3:4&p=0.2,0.5&f=sg' --dir /tmp/imgs --max 330
PH195944.jpg 248x330 src:https://www.ikea.com/ext/ingkadam/m/4a12099bb03c48b0/original/PH195944.JPG?f=sg
PE994318.jpg 248x330 src:https://www.ikea.com/ext/ingkadam/m/4e389e8b94be7fad/original/PE994318.jpg?r=3:4&p=0.2,0.5&f=sg
```

- URLs are looked up for the first 200 images of the output, then for empty links; past 200, stderr says so and the rest print without URLs.
- On this page, `--images` printed 65 images and made the output 49.5k characters instead of 36.7k. Without the switch the output is unchanged.
- `save` reads each image through Chrome, in the current tab. An image the page already loaded is read from the page, with no new request. Any other image is requested as the page would request it: with the page as Referer and the browser's cookies. Open a page on the image's site first: sites that refuse foreign Referers then serve the image. A site's content security policy can refuse the request, which gives an error.
- Each line gives the file name, the size when Chrome can decode the image, `date:<YYYY-MM-DD>` from the EXIF `DateTimeOriginal` when the image has one, and the URL. A failed URL prints `error: <message> src:<url>`, the others still save, and the exit code is 1. Files are never overwritten: a clash adds `-2`, `-3`, … to the name.
- Images over 20 MB are refused, and `--max` fails on an image Chrome cannot decode (SVG).
- Without `--max`, the original bytes are saved, in a format an agent may not be able to view: the first image above is a 258 KB AVIF. `--max 330` saved 248x330 JPEGs of 27 KB and 23 KB.
- Product photos and article figures often have no alt text, inside a link that has no text either. Such a link prints its largest image after it, without a ref: `[](/p/mh100) e139 ![](https://…/mh100.jpg) 600x600`.
- Images without alt text (or `title`) that are not inside such a link, and CSS background images, are not listed.

## Page output

Every command that changes the page prints it:

```
### Page
- URL: https://en.wikipedia.org/wiki/Markdown
- Title: Markdown - Wikipedia
### Page content
# Markdown f2e112
[button 33 languages] f2e115 33 languages
- [Article](/wiki/Markdown) f2e127
...
(not shown: [banner] f2e4 [navigation "Contents"] f2e42 [contentinfo] f2e1459; `snapshot <ref>` shows one, `snapshot --full` the whole page)
```

- Elements you can act on carry a ref (`e5`, `f2e127`) to pass to the next command. Interactive elements are `[role "name"]`, links are Markdown links.
- **Main first.** When the page has one `main` landmark that holds more text than the rest of the page, only `main` and any open dialog are printed. The last line names the parts left out, with their refs: `snapshot <ref>` prints one, `snapshot --full` the whole page.
- **Cookie consent rejected.** After `open`, `search`, `images`, `run` and `click` (not `fill`, `press`, `select` or `back`), a consent banner's reject button (a fixed list of names in several languages) is clicked, and the output says so: `(cookie banner rejected: "Reject all")`.
- **Filtered.** Ad blocks are removed, a link repeated with the same `href` is kept once, and unnamed containers that cannot be clicked lose their refs.
- **Site views.** On a page that a site file matches, only the site file's elements are printed.

## Site files

A site file turns a page into a short view, and can hold a recipe to reach it. For example, item data on site B is only reachable through its search form: the agent explores B once, writes this file, then gets each item with one `hushtab run b-item "<name>"`.

```markdown
---
match: https://b.example/search?*
---
# B item lookup

## Steps
1. open https://b.example/
2. fill [searchbox "Search products"] {input}
3. press Enter
4. wait [region "Results"]

## Keep
- [searchbox "Search products"]
- [region "Results"]
```

- The file name without `.md` is the site name. User files live in `~/.config/hushtab/sites/`. Built-in ones ship in `sites/` (`ecosia.md`, used by `search`, and `ecosia-images.md`, used by `images`); a user file overrides a built-in one of the same name. `hushtab sites` lists them.
- `images: on` (optional frontmatter line): the Keep view prints image URLs and sizes, as with `--images`, so `run` can print a gallery's image URLs and nothing else.
- `match` (optional): a URL pattern, `*` matches any characters. On a matching page, the page output (not `find` or `snapshot <ref>`) is the Keep view, waiting up to 10 s for its elements. Match only the pages the view is for: a whole-site pattern hides everything else on that site. Without `match`, the Keep view applies only to `run`.
- `## Steps` (optional): `open <url>`, `fill <element> <text>`, `click <element>`, `select <element> <value>`, `press <key>`, `wait <element>` (up to 10 s). `{input}` is the `run` argument, URL-encoded in `open`.
- `## Keep`: the elements to print, each with its content, in page order. `## Drop` (optional): elements removed from them.
- Elements use the snapshot notation: `[role "name"]` matches that exact name (always in quotes), `[role]` every element of the role. Flags after the name are ignored, so snapshot lines with a quoted name can be copied as they are. A button printed as `[button Sign in]` is written `[button "Sign in"]`, a link `[Next](/p2)` is `[link "Next"]`.
- An invalid file is skipped with an error naming its path and line.

## Security

- The token guards a server that drives a browser with your logins. Use a long random token. The local server's token is in `~/.cache/hushtab/server.json`.
- Keep the port off public networks. The example compose file publishes no port. Traffic is plain HTTP; put TLS in front if it leaves the host.
- The server logs one line per command (command, result, duration), never arguments: they can hold text typed into forms.
- `hushtab` sends the token only to `HUSHTAB_URL` and follows no redirects.
- Page text is untrusted input. The skill tells the agent so.
- Installing the package runs no scripts and downloads no browser.

## Hushtab vs Claude WebSearch and WebFetch

| | WebSearch / WebFetch | Hushtab |
|---|---|---|
| Fetches with | the harness's own backend and HTTP client | Google Chrome on your machine or in your container |
| Pages with bot checks | often blocked | load as in a normal browser |
| What the agent gets | search results; for a page, a small model's answer about it | the page itself as compact Markdown, with refs |
| Clicks, forms, logins | no | yes; logins stay in the profile |
| Cookie banners, ads | n/a (no browser) | banner rejected, ads removed |
| Repeat visits to one site | full cost each time | a site file prints only the elements you keep |
| Works when the harness's web tools are off | no | yes, it is a shell command |
| Setup | none | Node and Chrome, or a Docker container |
| Parallel fetches | yes | one command at a time |

Use WebSearch or WebFetch for a quick look at an open page. Use Hushtab when the page blocks them, needs a click or a login, or when you need its exact content and not a summary.

### Measured: search

Measured with the earlier `hushtab-cli` (before the main-first view, consent rejection and site files), with `bench/web-search.js`: Claude Code sessions on Opus, 3 queries (an npm package, a release date, local places), 1 run each. Means per search:

| | Claude WebSearch | Hushtab search |
|---|---|---|
| Time | 15.4 s | 15.2 s |
| Tool calls | 1 | 1 |
| Results | 17 | 10 |
| Total tokens | 33.1k | 24.4k (-26%) |
| Of them, a separate Haiku search call | 14k | none |
| Cost for 3 searches | $0.335 | $0.344 |
| 5-hour plan usage for 3 searches | +2 pp | +3 pp |

- WebSearch returns results from its own backend. Hushtab returns the search engine's first results page as a person sees it: 10 results with title, real URL and snippet, each with a ref to `click`.
- WebSearch hands the query to a separate Haiku call, 14k of its 33k tokens. Hushtab costs only the main model's tokens.
- Where WebSearch is better: more results per search, and no browser to install or keep running.

With 1 run per query these numbers are rough, and search results change from run to run.

### Measured: page reading

Measured with `bench/web-fetch.js`: Claude Code sessions on Opus, 3 tasks (an article, a table, a page behind a Cloudflare bot check), 1 run each. Means per task:

| | Claude WebFetch | Hushtab open |
|---|---|---|
| Time | 8.3 s | 9.7 s |
| Tool calls | 1 | 1 |
| Correct answers | 2 of 3 | 3 of 3 |
| Total tokens | 28.0k | 25.8k (-8%) |
| Of them, a separate Haiku call | 12.1k | none |
| Cost for 3 tasks | $0.224 | $0.382 |
| 5-hour plan usage for 3 tasks | +1 pp | +2 pp |

- On the bot-check page (a company database), WebFetch got HTTP 403 and no content, so the agent could not answer. Hushtab opened the page in Chrome and the agent read the answer from it.
- WebFetch hands the page to a separate Haiku call and gives the main model only Haiku's answer. Hushtab gives the main model the page itself.
- Where WebFetch is better: on open pages it costs less, because the main model reads a short answer and not the page. Hushtab uses fewer tokens in total, but more of them are the main model's, so it costs more.

With 1 run per task these numbers are rough, and plan usage is read in whole percent.

### Measured: image search

Measured with `bench/image-search.js`: Claude Code sessions on Opus, 3 queries (an animal, a landmark, a product), 1 run each. The agent had to find a photo, check that it shows the subject, and answer with the direct image URL. Means per search:

| | Claude WebSearch + WebFetch | Hushtab images |
|---|---|---|
| Time | 30.6 s | 11.1 s |
| Tool calls | 4 | 3 |
| Answer is an image URL | 3 of 3 | 3 of 3 |
| Total tokens | 165.4k | 55.0k (-67%) |
| Of them, a separate Haiku call | 107.8k | none |
| Cost for 3 searches | $0.416 | $0.344 (-17%) |
| 5-hour plan usage for 3 searches | +4 pp | +3 pp |

- WebSearch has no image results. The agent searched for pages, fetched 1-3 pages (Wikimedia Commons, once a dead link) to find a file URL, then fetched the image file. It never saw the image: WebFetch gave it Haiku's description.
- Hushtab gave 10 results in one call. The agent downloaded one 200 px thumbnail, looked at it as a picture, and answered with that result's full image URL.
- Haiku's share is cheap ($0.065 of WebSearch's $0.416), so the saving in cost is smaller than in tokens: the Opus part alone was $0.350 against Hushtab's $0.344.
- Without the thumbnail, the image is expensive. In a first run, where the bench prompt said only "download it", the agent downloaded the full image in 2 of 3 searches, and Hushtab cost $0.418, as much as WebSearch.

With 1 run per query these numbers are rough, and plan usage is read in whole percent.

### Measured: catalogue pages

Measured with `bench/catalogue.js`: Claude Code sessions on Opus, 2 plant catalogues (a university plant database, open to `curl`; a commercial gardening site, behind a Cloudflare bot check), 5 pages each, the same 3 fields per page (hardiness zones, light, height), 1 run each. `open-site` is `hushtab open` with a generic site file per catalogue (open catalogue: the page's headings and lists, 5-9 KB a page; bot-check catalogue: its requirements table, about 3 KB). Means per page; time and tool calls are over both catalogues, so WebFetch's include its failed bot-check catalogue runs:

| | Claude WebFetch | Hushtab open | Hushtab open + site file |
|---|---|---|---|
| Time | 13.5 s | 12.8 s | 10.8 s |
| Tool calls | 1.1 | 1.1 | 1.0 |
| Fields correct (of 3), open catalogue | 3 | 3 | 3 |
| Fields correct (of 3), bot-check catalogue | 0 | 3 | 3 |
| Total tokens, open catalogue | 47.1k | 24.7k | 24.1k (-2%) |
| Total tokens, bot-check catalogue | 18.3k | 29.8k | 21.9k (-26%) |
| Of them, a separate Haiku call (open catalogue) | 30.8k | none | none |
| Cost for 10 pages | $0.80 | $1.30 | $1.06 |
| 5-hour plan usage for 10 pages | +4 pp | +6 pp | +5 pp |

- On the bot-check catalogue, WebFetch got HTTP 403 on all 5 pages and the agent could not answer. Both Hushtab modes read all 3 fields on every page.
- The site file does not change what the agent runs; it makes the output of `open` smaller. That saves only when the agent reads that output. On the bot-check catalogue, 3 of 5 `open` runs printed the page before running `find` (one of them too long for Claude Code, which saved it to a file the agent searched with `grep`), and the site file cut tokens by 26% and cost by 31% ($0.70 to $0.48 for 5 pages). On the open catalogue the agent ran `open >/dev/null; find ...` in every run, so `find` had already cut the page down, and the site file saved only 2%. A bot-check catalogue `open` run with `>/dev/null; find` (20.7k tokens) used fewer than any site file run.
- On the open catalogue, Hushtab with the site file used half of WebFetch's total tokens (24.1k against 47.1k, of which 30.8k were the Haiku call). Where WebFetch is better: it still cost less per page ($0.080 against $0.115), because the main model reads only Haiku's short answer.

The site files were written before the run, and their writing cost is not counted. All modes share one browser profile, and `open-site` ran after `open`, so it may have reused the bot-check catalogue's Cloudflare cookie. With 1 run per page these numbers are rough, and plan usage is read in whole percent.

## Development

Tests, benchmarks and releases are described in [`CONTRIBUTING.md`](CONTRIBUTING.md).
