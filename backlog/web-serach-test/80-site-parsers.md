---
status: done
---
# Per-site parsers, Ecosia first

A layer that renders known pages in a compact, page-specific form, selected by the page URL. Ecosia search results are the first parser.

## Layer

- `lib/sites.js`: a list of `{ match: (url: URL) => boolean, render: (nodes) => string | undefined }`, where `nodes` is the parsed tree from `parse()` in `lib/snapshot-md.js`. `render` returns `undefined` when the page does not look as expected (for example no result articles): the generic Markdown is used then.
- `snapshotToMarkdown(yaml, { url })`: when a site parser matches and returns text, use it. The WebMCP tools prefix stays as today.
- `convertOutput` in `lib/wrapper.js` reads the page URL from the `- Page URL: …` line of the same output and passes it. No URL, or an unparseable one: generic Markdown.
- The parser output starts with one line naming it, so the agent knows it sees a compact view: `(compact view for Ecosia search; \`snapshot --full\` shows the whole page)`.

## `snapshot --full`

- `prepare()` in `lib/wrapper.js`: for `snapshot`, strip `--full` from argv before the client sees it (the client would reject it), and return `full: true`; `bin/hushtab-cli.js` passes it to `convertOutput`, which then skips site parsers. Parse it as a boolean so it does not take the next token.
- `hushtab-remote-cli`: check that the flag reaches the server's `hushtab-cli` unchanged (`lib/file-args.js` booleans: add `full`).
- `--full` on other commands: leave to the client (it rejects unknown options).

## Ecosia parser

Matches `https://www.ecosia.org/search?…` (host `www.ecosia.org`, path `/search`). Output:

```
(compact view …)
[combobox "Search the web": <query>] <ref>
1. [<title>](<url>) <ref>
   <snippet>
…
[Next](<url>) <ref>
```

- Results: each organic `article` in `main`: the title link (not the breadcrumb link), its ref, and the snippet text. Skip ads, the Maps / places panel, related searches, navigation, footer.
- Use the fixture `test/fixtures/ecosia-search.yml` from phase 60. Test: 10 results with the same URLs as the generic output, refs on title links, the search box and `Next`, output under 5k chars; a tree without articles falls back to the generic Markdown.

## Docs

- `skills/hushtab-cli/SKILL.md`: one generic line on `snapshot`: some pages print a compact view; `snapshot --full` prints the whole page. No engine names.
- `README.md`: the same, under the snapshot description, and how to add a parser (`lib/sites.js`).

## Checks

- `npm test` passes; `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js` passes; one manual `hushtab-cli open` on an Ecosia search and `snapshot --full` on the same page.

## Result

- `lib/sites.js`: `sites` list with the Ecosia search parser. It takes organic `article`s in `main` (not inside iframes) whose title is a link around a heading, prints the title link's ref and the article's paragraph text as snippet, the search combobox first and `Next` last. No `main` or no such article: `undefined`, generic Markdown.
- `snapshotToMarkdown(yaml, { url })` tries the matching parser on the unfiltered tree; an unparseable URL or no match gives the generic Markdown. `convertOutput` reads the URL from the `- Page URL:` line before the snapshot section.
- `snapshot --full`: `prepare()` strips it (also `--full=…`) for `snapshot` only and returns `full: true`; `bin/hushtab-cli.js` passes it to `convertOutput`. `full` is a boolean in `lib/file-args.js`, so `hushtab-remote-cli` passes it unchanged and does not take the next token as its value.
- Ecosia fixture: 3,117 characters compact vs 7,168 generic. Manual run on the live page: `snapshot` 3,451, `snapshot --full` 7,433 characters of output. `open` hit the Cloudflare "Just a moment..." page (HTTP 403, empty content), which has no `main`, so it fell back to the generic view as intended.
- Docs: one line in `skills/hushtab-cli/SKILL.md`, a paragraph in `README.md` including how to add a parser.
- `npm test`: 51 pass, 2 skipped. `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js`: 95 pass.
- `hushtab-remote-cli` sends `--full` on unchanged; a server image built before this phase passes it to the client, which rejects it. Rebuild the image to use `--full` remotely.
- Usage: 13% to 16% of the 5-hour window.

## Review

| Reported | Fixed |
|---|---|
| README and skill say the compact view is marked on the first line; a WebMCP tools prefix comes before it | Yes: both say "marked by a `(compact view for …)` line" |
| An old server image rejects `snapshot --full` | No: needs an image rebuild, not code; noted in Result |
| `main`, the search box and `Next` are searched inside iframes too | Yes: iframes skipped for all lookups; test added |
| An empty search box prints its name as the query | Yes: the query comes only from the value or text children; test added |
| An article without a title link is skipped silently instead of falling back | No: skipping non-result articles is intended; with no results at all it falls back |
| An earlier `- Page URL:` line in page output can pick the parser | Yes: only the last `### Page` header's URL line before the snapshot counts; test added |
| `--full=false` / `--full=x` and `snapshot -- --full` edge cases | No: forms nobody uses; the client sees no stray flag in either case |
| `snapshot --filename` saves the compact view | No: intended; the saved file carries the compact-view line naming `--full` |
| Missing tests for spoof, empty box, iframes | Yes: added (WebMCP prefix with a compact view not added: it reuses the existing prefix path) |
| Phase staged as `inprogress` without a Review table | Yes: review step was still in progress |
