---
status: done
---
# Save command

`hushtab save <url...> --dir <folder> [--max <px>]` in the CLI.

## Arguments

`bin/hushtab.js`: `parseArgs` gets options that take a value: a spec field `options: ['--dir', '--max']` for `save`; the next word is the value, and a missing value is an error (`--dir needs a value`). `parsed` gets an `options` map. `save` takes 1 to 50 URLs. `--dir` is required. `--max` must be a whole number 16–4096. Usage line: `save <url...> --dir <folder> [--max <px>]  save images to files; --max resizes to a JPEG`.

## Flow

- Connects like the page commands (starts the local server if needed).
- `--dir` is created (`recursive`) before the first call.
- For each URL, in order: `call(server, 'save', [url, max ?? ''])`. On success, write the bytes with flag `wx` to a unique name (below) and print `<name> <W>x<H> date:<YYYY-MM-DD> src:<url>`; no size or date parts when missing. On failure, print `error: <message> src:<url>` and go on. The exit code is 1 if any URL failed.
- Name: the URL's last path segment, decoded, without its extension, reduced to `[A-Za-z0-9._-]` (others become `-`), at most 80 characters, `image` when empty; extension from the content type (`jpeg` → `.jpg`, `png`, `gif`, `webp`, `avif`, `svg+xml` → `.svg`, else `.img`). On `EEXIST`, try `-2`, `-3`, … The name never contains a path separator, so files stay in `--dir`.
- No page output, so no cookie banner handling and no `### Page` header.

## Tests

`test/cli.test.js`:

- Parsing: `--dir` and `--max` values, a missing value, a missing `--dir`, a bad `--max`, more than 50 URLs.
- The file-name function, exported: plain names, query strings, `..` and `/` in segments, empty paths, clashes with existing files in a temp dir.
- End to end against a stub server (as `server.test.js` builds one) whose `save` returns fixed bytes for one URL and an error for another: two files and one error line, exit code 1.

## Result

- `bin/hushtab.js`: spec field `options` for flags that take a value; `parseArgs` returns an `options` object on every command (`{}` when none). `save` takes 1 to 50 URLs, needs `--dir`, and checks `--max` (16–4096, 2–4 digits, as the server does). `saveFile(dir, url, type, data)` (exported) names and writes the file with `wx`, adding `-2`, `-3`, … on a clash; `save()` creates `--dir`, connects, and calls the server once per URL in order. A failed URL prints `error: <message> src:<url>` and sets exit code 1. Usage line added.
- The server's `save` reply holds a size also without `--max` (the browser decodes the image anyway), so originals print their size too.
- `test/cli.test.js`: parsing (values, missing value, missing `--dir`, bad `--max`, 0 and 51 URLs, `--dir` on another command), `saveFile` names (query and fragment, encoded `/` and `..`, invalid percent escape, empty path, 80-character limit, unknown type, clashes), and end to end against a stub server: two files, one error line, exit code 1, calls in order. Existing `parseArgs` assertions gained `options: {}`. `npm test` passes (80).
- Live, real Chrome: `save` on a Commons `Special:FilePath` URL (redirect to upload.wikimedia.org) saved a 960x960 original and a 330x330 JPEG as `Mount_Everest_morning-2.jpg`; a Wikimedia map PNG with `--max 330` saved as `.jpg`; a 404 printed `error: HTTP 404 src:…` and exit code 1. A local server started by older code has no `save` and gives `server replied 400`: `hushtab close` restarts it.

## Review

| Reported | Fixed |
|---|---|
| `--dir --max 330` takes `--max` as the folder; `--dir ''` fails later with a raw ENOENT | Yes: a value that is empty or starts with `--` gives `--dir needs a value`; test |
| A failed write after the `wx` open leaves a truncated file under the final name | Yes: the file is opened with `wx`, and a failed write removes it |
| Empty `data` from the server saves an empty file as success | Yes: `error: empty image` |
| Re-running the same URLs adds `-2`, `-3`, … | No: files are never overwritten, by decision; the caller caches by URL |
| No test without `--max`; no accept cases for 16 and 4096; no non-JSON reply or `--dir` on a file | Partly: tests for no `--max` (server gets `''`) and for 16 and 4096. Non-JSON is `call()`'s existing path, and a `--dir` on a file fails with Node's own error |
