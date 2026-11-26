---
status: done
---
# Site files

One Markdown file per site: a view (Keep) and an optional recipe (Steps). It replaces `lib/sites.js` and `lib/search/`.

## Format

```markdown
---
match: https://b.example/*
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

- File name without `.md` = site name (`run b-item`).
- `match`: a URL pattern where `*` is any run of characters. It is matched against the full URL. Optional: a file without it is only a recipe, and its Keep applies only to `run` output.
- Heading: free text, printed in the view note: `(B item lookup view; \`snapshot --full\` shows the whole page)`.
- Steps (optional): `open <url>` (`{input}` URL-encoded), `fill <element> <text>`, `click <element>`, `select <element> <value>`, `press <key>`, `wait <element>` (up to 10 s). `{input}` is the `run` argument.
- Keep: element lines. `[role "name"]` matches an exact name, and `[role]` matches every element of the role. Flags and values after the name are ignored, so the agent can copy lines from a snapshot as they are. Kept elements print in page order, each with its subtree, through the generic renderer (ad, dedup and ref filters still apply).
- Anything else, such as an unknown section, step or element syntax: an error naming the file and line, and that file is skipped.

## Behavior

- Loading: the built-in `sites/*.md` (in `package.json` `files`), then `~/.config/hushtab/sites/*.md`. A user file overrides a built-in one of the same name. The files are read on every command; there are few.
- View: on any page whose URL matches a site's `match`, the output is the Keep view. First match wins, with user files before built-in ones. When no Keep element is found, the view is pending: `open` and `click` wait up to 10 s (today's settle loop), then fall back to the generic view with `(page did not finish loading in 10 s)`.
- `run <site> [input]`: runs the steps in order. Elements resolve to refs from the latest tree in the client, then the client sends ref commands to the server, so it works remotely unchanged. A missing element stops the run: `step 2: [searchbox "Search products"] not found`, followed by the current page. It ends with the Keep view.
- `search <query>`: `run ecosia <query>` on the built-in `sites/ecosia.md`, with no consent step needed beyond phase 30.
- `hushtab sites`: one line per site (name, match, has steps, source path), so the agent can see what exists. The skill's `allowed-tools` covers only `hushtab`, so the agent cannot `ls` the folder.

## Ecosia port

`sites/ecosia.md` with `open https://www.ecosia.org/search?q={input}` and Keep `[combobox "Search the web"]`, `[article]`, `[link "Next"]`. Compare with the JS parser on `ecosia-search` (fixture converted in phase 20). Accept if the result is at most 5% larger and has the same 10 result URLs with refs. Otherwise add the smallest feature that closes the gap (for example `[article]` limited to `in [main]`) and measure again. If it still fails, block this phase with the numbers.

## Delete

`lib/sites.js`, `lib/search.js`, `lib/search/ecosia.js`; `test/search.test.js` is replaced by site-file tests.

## Checks

Unit tests for the format parser (valid file, every error type), `match`, Keep rendering, step resolution and errors, and the user-overrides-built-in rule. E2E: a site file for a local fixture page with a search form, run through `hushtab run`. Manual: `hushtab search` live.

## Result

- `lib/sites.js` now holds the site-file format instead of the JS parser list (kept the file name; the JS parser concept is gone): `parseSite` (errors as `<file>:<line>: <problem>`), `loadSites` (user dir, then `sites/`; a user file overrides a built-in one; invalid files are skipped and reported on stderr as `hushtab: <error> (file skipped)`), `matchUrl`, `siteFor`, `isElement`. `lib/search/ecosia.js` and `test/search.test.js` are deleted (`lib/search.js` was already gone in phase 20); the CLI tests of `search.test.js` moved to `test/cli.test.js`.
- `lib/snapshot-md.js`: `keepView(tree, site)` renders the Keep elements in page order through the generic renderer; `snapshotToMarkdown` lost its `url` and `onSite` options. A kept block prints its content without its own `[article "…"] ref` header line: the site file already names it, and the header repeated each result title.
- New format feature, `## Drop` (optional, after Keep): elements removed from the kept subtrees. Needed for the Ecosia port, see below.
- `bin/hushtab.js`: `run <site> [input]` and `sites`. Steps resolve elements to refs in the latest tree (a snapshot first when the first step needs one), so only ref commands go to the server. `wait` polls up to 10 s. A missing element prints `step N: [role "name"] not found`, then the current page in the generic main-first view, exit 1. Cookie rejection runs after `open` and `click` steps, as for the commands. `search` runs the `ecosia` site file; a user `ecosia.md` overrides it like any other built-in. A file without steps cannot be `run`; a step with `{input}` and no input is an error.
- `sites/ecosia.md`: steps `open https://www.ecosia.org/search?q={input}`, `wait [article]` (covers results still loading and the Cloudflare check); Keep `[combobox "Search the web"]`, `[article]`, `[link "Next"]`; Drop `[button]`. `package.json` `files` includes `sites`.
- Behavior change: a search without results now waits 10 s for `[article]` and then fails with the no-results page in the generic view (the JS parser recognized the English no-results text).

### Ecosia port, measured on `ecosia-search`

| Version | Characters | vs JS parser (3117) |
|---|---|---|
| Keep only | 3978 | +27.6% |
| + kept blocks without header line | 3320 | +6.5% |
| + `## Drop` `[button]` (the unnamed result-menu button) | 3150 | +1.1% |

Same 10 result URLs, each with its link ref, in page order; search box and `Next` with refs. Difference from the JS parser: no `1.` numbering, the source label (`AllTrails`, `Reddit`) before some titles, and the heading ref after each title ref.

### Checks

- `npm test`: 53 pass, 2 skipped (e2e). New `test/sites.test.js`: valid file, every error type, `match`, user override and skipped invalid files, Keep/Drop rendering, the Ecosia 5% check. `test/cli.test.js`: `run` arguments, unknown site, missing input.
- `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/browser.test.js`: 2 pass. New: a user site file for the fixture search form, run with `hushtab run fixture red shoes`, prints its Keep view; `hushtab sites` lists it; a step with a missing element exits 1 with `step 2: [button "Nope"] not found` and the page. Chrome 158 was reinstalled in the container from Google's arm64 `.deb`.
- Live `hushtab search best hiking trails near Krakow`: 10 results, search box and `Next`, 3367 characters with the header.

## Review

| Reported | Fixed |
|---|---|
| `{input}` replaced with a string: `$&` and `$$` in the input are expanded | Yes: replaced with a function |
| Keep view and step elements are searched inside iframes, where ads have their own articles and links | Yes: neither search enters iframes; one shared `findElements` in `lib/snapshot-md.js` |
| `wait` passes at once when the previous page already has the element | No: a fresh snapshot cannot tell the old page from the new one either; a recipe waits for an element only the result page has, as `ecosia.md` does with `[article]` |
| After `run`, the site view is used even when the steps end on a page its `match` does not cover | Yes: the run's view applies only when its `match` fits the final URL or it has none; otherwise the view is picked by URL |
| A matching URL without Keep elements polls 10 s on `open`, `click` and `snapshot` (an Ecosia page without results, a broad `match`) | No: this is the planned pending rule (results loading, bot check); the no-results case is documented in the Result |
| CLI tests read the real `~/.config/hushtab/sites` | Yes: they run with a temporary `HOME` |
| Kept blocks lose their ref (a clickable card) and a childless kept block prints nothing | Yes: a block with `cursor=pointer` keeps its ref, and a childless one keeps its header line |
| Site files load on every command, so a broken user file prints a warning on every command | No: the warning should stay visible until the file is fixed, and most commands print a page view anyway |
| The element search is duplicated in the CLI and the renderer | Yes: shared `findElements` |
| `matchUrl` builds its RegExp on every call | No: a few sites every 500 ms at most; no measurable cost |
| A whitespace-only `run` input passes the missing-input check | Yes: the check trims the input |

After the fixes: `npm test` 53 pass, e2e 2 pass, live `search` 10 results.
