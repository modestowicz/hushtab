---
status: done
---
# Markdown snapshot

Replace the YAML accessibility snapshot with a compact Markdown page, printed inline after each command.

## Where

- The daemon prints `### Snapshot` followed by a link to `.playwright-cli/page-<ts>.yml`. The wrapper captures the text output of `program()` (wrap `console.log` / `process.stdout.write` while it runs). It replaces the link with `### Page content` plus the converted Markdown from that file.
- Apply the same conversion to the output of the `snapshot` command, including `snapshot <target>` and `--depth`. When `--filename` is given, write Markdown to that file instead.
- `find` output and `--json` / `--raw` modes stay unchanged. `--json` is for tools, not for token savings.
- Delete the converted `.yml` file: it would pile up in the workspace.

## Conversion rules (`lib/snapshot-md.js`)

Input: the YAML aria snapshot lines (`- role "name" [attr=value] [ref=eN]: text`, nested by indentation, `- /url: ...` property lines). Parse the indentation into a tree. Do not use a YAML library: the format is line-based.

- `heading [level=N]` -> `#`×N + name.
- `paragraph`, `text`, `generic` / `group` / `none` without a name: inline their text. Containers without a name or ref are flattened: their children move up one level.
- `link "name" [ref=eN]` + `/url` -> `[name](url) eN`. Drop the url when it equals the name.
- `button "name" [ref=eN]` -> `[button name] eN`.
- Form controls -> `[<role> "name": value] eN`, with state flags in short form: `checked`, `disabled`, `expanded`, `selected`. Covers `textbox`, `searchbox`, `checkbox`, `radio`, `combobox`, `option`, `slider`, `spinbutton`, `switch`.
- `list` / `listitem` -> `- ` items, nested by two spaces.
- `table` -> a Markdown table when each row has the same number of cells and no cell contains nested blocks. Otherwise rows become list items.
- `img "alt"` -> `![alt]`. Drop images without alt text.
- `iframe` -> `> iframe` block quote with its content. Frame refs (`f1e3`) are kept as they are.
- Any other role with a ref -> `[<role> "name"] eN`, so no ref is ever lost.
- Drop attributes the agent does not need: `[cursor=pointer]`, `[active]` (mark the focused element `*focused*` instead), box info unless `--boxes`.
- Collapse runs of blank lines and repeated whitespace.

## Tests (`test/snapshot-md.test.js`)

- Fixture YAML snapshots captured from 3 real pages in phase 20 (form, article, table-heavy), stored in `test/fixtures/`.
- Assert: every `ref=eN` in the input appears in the output; headings, links and tables map as specified; the Markdown is smaller than the YAML (assert at least 30% fewer characters on the fixtures).
- One e2e check: `hushtab-cli open <fixture>` prints `### Page content` and Markdown, and `click <ref from Markdown>` works.

## Result

- `lib/snapshot-md.js`: `parse()` turns the YAML lines into a tree (no YAML library; quoted keys and values unescaped), `snapshotToMarkdown()` renders it with the rules above.
- `convertOutput()` in `lib/wrapper.js`: replaces the `### Snapshot` section (file link or inline `yaml` block) with `### Page content` and the Markdown, and deletes the temp `.yml`. With `snapshot --filename` the file gets the Markdown and stays, and the link is printed as before. `bin/hushtab-cli.js` runs it in its `console.log` / `console.error` wrapper. `find`, `--json` and `--raw` output have no such section and stay unchanged.
- Rebranding no longer touches the snapshot. It still rewrites `playwright-cli` in page text that `find` or `eval` print (a `shortcut:` comment in `bin/hushtab-cli.js`).
- Fixtures in `test/fixtures/`, captured with `snapshot --filename` (phase 20 did not capture them): `form.yml` (httpbin.org/forms/post, filled in, one field focused), `article.yml` (Wikipedia "Markdown"), `table.yml` (Wikipedia "List of countries by population (United Nations)"). Markdown is 56%, 50% and 61% smaller.

### Decisions beyond the plan

- Real pages give a ref to almost every `generic` and `paragraph`, so "flatten containers without a ref" would flatten almost nothing. Unnamed wrapper roles (`generic`, `group`, `paragraph`, `rowgroup`, `strong`, `superscript`, `code`, ...) are flattened even with a ref: their ref goes at the end of their first line. Rule for the agent: the first ref after an element is its own; further refs on the line belong to the unnamed containers that start there, innermost first. For example `Customer name: [textbox "Customer name:": Ada] f4e5 f4e4 f4e3`.
- Dropped refs: images without alt text (as planned) and empty containers (no name, no text, nothing inside). An empty element with `[cursor=pointer]` keeps a placeholder, `[generic] e1`, since it may be an icon button. The fixture test asserts every other ref is kept.
- Only the last `### Snapshot` section is converted, and only the daemon's temp file (`.playwright-cli/page-*.yml`) or the exact `--filename` is read, rewritten or deleted: page text (console messages, response bodies, download names) can imitate the section.
- A WebMCP tool listing before the snapshot is kept as the daemon wrote it.
- Landmarks and other roles with a ref or a name get a header line, `[navigation "Site"] e6`, with their content on the following lines, not indented.
- Flags go inside the brackets after the name: `[checkbox "Agree" checked]`. A button with a flag quotes its name, so the flag stays apart: `[button "Menu" expanded]`. `[level]` outside headings, `[aria-hidden]` and `[cursor=pointer]` are dropped; `[box=...]` (from `--boxes`) is kept as `box=x,y,w,h`.
- A table gets a `[table] eN` line first, so its ref has a place; row and rowgroup refs go into the row's first cell. A named link, button or image hides its children; their refs follow its own.
- Refs in Patchright sessions often carry a frame prefix (`f4e5`) on the main frame too; they are kept as they are.

### Checks

- `test/snapshot-md.test.js`: the three fixtures (refs kept, at least 30% smaller, no YAML attributes left) and one case per rule, plus `convertOutput` (file inlined and deleted, `--filename` file rewritten, inline block converted, page text not rebranded, JSON untouched).
- `test/e2e/commands.test.js` now reads refs from the Markdown. It asserts `open` prints `### Page content` with `# Fixture eN` and leaves no `.yml` behind; every `click`, `fill` and the rest use refs from the Markdown. 95 checks pass headed on `:99` and headless.

## Review

| Reported | Fixed |
|---|---|
| `convertOutput` reads and deletes any path from a forged `### Snapshot` section in page-controlled output (console, response bodies) | Yes: last section only, and only the temp file or the `--filename` path; regression test |
| WebMCP tool listing before the snapshot is dropped | Yes: kept verbatim |
| Empty clickable element (icon `generic [cursor=pointer]`) loses its ref | Yes: renders `[generic] eN` |
| Unnamed link or button with block children puts `## T e3` inside the label | Yes: block content reduced to plain text, its refs follow the element's own |
| A snapshot path containing `)` is not matched | Yes: link matched to the end of the line |
| `\\x41` (escaped backslash before `x41`) decoded as `A` | Yes: escapes decoded in one pass |
| A control with a placeholder shows its value outside the brackets | Yes: a single text child is the value |
| `isInline` walks the subtree on each call, not cached | No: fixtures (270 KB YAML) convert in well under a second; not worth a cache |
