---
status: done
---
# Search command

`hushtab-cli search <query>`: one call from a query to the compact results page. Ecosia is the only engine, but it is a swappable module.

## Architecture

- `lib/search/ecosia.js`: the Ecosia provider, everything Ecosia-specific in one file:
  - `name: 'Ecosia'`
  - `searchUrl(query)`: `https://www.ecosia.org/search?q=<encodeURIComponent(query)>`
  - `match(url)` and `render(nodes)`: moved here from `lib/sites.js` (the Ecosia parser and its helpers `findAll`, `textOf`, `refPart`, `compactNote`; shared helpers go to `lib/sites.js` or a small `lib/site-helpers.js` if both need them).
- `lib/sites.js`: the parser list imports the provider: `{ match: ecosia.match, render: ecosia.render }`. Its header comment says where parsers can live.
- `lib/search.js`: `const provider = require('./search/ecosia');`, one line to change when switching engines. Exports `search(query, { run, session })`:
  1. `run(['goto', url])`. If the output says the browser is not open (`The browser '<name>' is not open, please run open first`), run `open url` instead. A session someone already opened is reused, not restarted.
  2. Return its output. The wait from phase 100 runs inside that child `goto`/`open`, so `search` has no wait code of its own.
- A provider contract for later engines, as a JSDoc typedef in `lib/search.js`: `{ name, searchUrl(query), match(url), render(nodes) }`. The search results must come from a parser, so the wait and the compact view work with no other code.

## CLI

- `bin/hushtab-cli.js`: handle `search` before `prepare()`/`program()`: join the positionals into the query (`search best hiking trails` works unquoted), call `search()` with a `run` that spawns this same file (as in phase 100) and passes on `-s`/`--session`, print the output, and keep the child's exit code. An empty query exits 1 with `hushtab-cli: search needs a query`.
- Help: add `search <query>` to `hushtab-cli --help` (in `brandHelp`, next to `open`/`goto`) and a `help.commands.search` entry: "Searches the web and prints the results page. Opens the browser if it is not open."
- If the results never render (blocked, changed markup), the output is the generic snapshot plus the phase 100 timeout line. That is enough for the agent to continue with the other commands.
- `lib/file-args.js`: `search` has no file arguments, so `hushtab-remote-cli search …` passes through unchanged. Add a test that it does.

## Tests

- `test/search.test.js`: with a fake `run`: an open session gets one `goto` with the encoded URL; a closed one gets `goto` then `open`; the query is URL-encoded (`ć`, `&`, spaces).
- `lib/search/ecosia.js`: `searchUrl` and `match` (search page yes, home page no); the existing Ecosia parser tests keep passing after the move.
- Help: `hushtab-cli --help` lists `search`.
- `npm test` and the e2e suite pass.
- Manual, headed on `DISPLAY=:99`: `hushtab-cli search patchright npm package` with no session open, then again with the session open. Both print the compact view in one call. Then `close`.

## Docs

- `skills/hushtab-cli/SKILL.md`: `hushtab-cli search <query>` as the first step for a web search, with no engine name. One line on what it prints (numbered results with title, URL, ref and snippet, then `Next`).
- `README.md`: the command, and how to switch providers (new file in `lib/search/`, change the `require` in `lib/search.js`).
- Server image: `search` works in server mode only after the image is rebuilt, and the server's Chrome profile needs Ecosia's cookie consent rejected once (as in phase 50). Note this in the README; the user rebuilds the image on the Mac.

## Result

- `lib/search/ecosia.js`: the Ecosia provider (`name`, `searchUrl`, `match`, `render`). The parser and its helpers (`compactNote`, `findAll`, `textOf`, `refPart`) moved here from `lib/sites.js`, which now takes the parser from `provider` in `lib/search.js`, so switching engines is one `require`. No `lib/site-helpers.js`: no other parser uses the helpers yet; the `lib/sites.js` header says where they are.
- `lib/search.js`: the `Provider` typedef, `const provider = require('./search/ecosia')`, and `search(query, { run })`: `goto <url>`, then `open <url>` if the browser is not open. Deviation: no `session` option, the CLI's `run` adds `-s`. The client has two "not open" messages: `The browser 'x' is not open, please run open first` on stdout (session file present), and `Browser 'x' is not open. Run …` on stderr (no session file, seen live after `close`). `run` returns `{ stdout, stderr, code }`, and both are checked, only on a non-zero exit code.
- `prepare()` returns `query` and `session` for `search` (`parseSearch()` in `lib/wrapper.js`): every word after `search` is the query, `-word` too, except `-s`/`--session` and `-h`/`--help` (help: no query, the client prints `help.commands.search`). Any other option before `search` exits 1: only the session reaches the children. `bin/hushtab-cli.js` runs `runSearch()` instead of `main()` (the old top-level code, unchanged, now in a function): children `[ -s=<session> ] goto|open <url>` of the same file, their stdout and stderr printed at the end, exit code kept. `search ' '` exits 1 with `hushtab-cli: search needs a query`.
- Help: `search <query>` after `goto` in `hushtab-cli --help`, and `help.commands.search`, so `hushtab-cli search --help` prints it.
- Tests: `test/search.test.js` (open session: one `goto`; closed, both messages: `goto` then `open`; `ć`, `&` and spaces encoded; `match`; `prepare` query and session; `--help` lists `search`; empty query exits 1). `test/server.test.js`: `search` argv passes `mapFileArgs` unchanged. `npm test`: 62 pass, 2 skipped. e2e: 95 pass, 24.2 s. After the review fixes: 63 pass, 2 skipped; a test runs the real client `goto` on an unused session and checks that `search` switches to `open`.
- Manual, headed on `DISPLAY=:99`, `search patchright npm package`: no session 3.0 / 3.0 s, open session 1.6 / 2.4 s. Every call printed the compact view with 10 results and `Next`. After the review fixes: `-s=t search patchright -python` then `-s=t search hushtab browser`, both compact views, the query with `-python` intact.
- Usage: 8% to 21% of the 5-hour window.
- Docs: `## Web search` in `skills/hushtab-cli/SKILL.md` and `search` in its command list; README: the command, how to switch providers, and the server note (rebuilt image, reject Ecosia's consent once in the server profile).

## Review

| Reported | Fixed |
|---|---|
| `search -h` is not treated as help (`-h` gives an empty query, `search foo -h` searches) | Yes: `-h` and `--help` both print the help |
| Query words starting with `-` are dropped (`python -django`), a value flag swallows the next word; "no quotes needed" is wrong | Yes: every word after `search` is the query except `-s`/`--session` and help; docs say to quote only for shell characters |
| Only `-s` reaches the children; `--json`, `--config`, `--persistent` are dropped silently | Yes: any other option before `search` exits 1 with an error |
| The switch to `open` depends on the client's English error text, tested only with fakes | Yes: test with the real client on an unused session |
| Switching engines needs two edits (`lib/search.js` and `lib/sites.js`) | Yes: `lib/sites.js` uses `provider` from `lib/search.js` |
| Shared tree helpers live in the Ecosia module | No: no second parser yet; documented in the `lib/sites.js` header |
| Output buffered until the children exit; a server timeout leaves the child running | No: the children wait at most about 20 s, far below the server's 120 s timeout |
| The `search` help line depends on the `goto <url>` line format | No: the `--help` test catches a change |
