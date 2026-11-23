---
status: done
---
# Remote server and remote CLI

An HTTP API that runs `hushtab-cli` in the Hushtab container, and `hushtab-remote-cli`, which gives an agent in another container the same CLI over that API.

## Server (`bin/hushtab-server.js`, `lib/server.js`)

- `node:http` only, no framework. Listens on `HUSHTAB_PORT` (default 8931), `HUSHTAB_HOST` (default `127.0.0.1`; the Docker image sets `0.0.0.0`).
- Requires `HUSHTAB_TOKEN`. It refuses to start without one. Every request must send `Authorization: Bearer <token>`. Compare with `crypto.timingSafeEqual`.
- `POST /run`, JSON body `{ "args": [...], "files": { "<name>": "<base64>" } }`, body limit 50 MB.
  - Write `files` into a fresh temp input dir. Rewrite argv paths that the remote CLI marked as uploaded files (`upload`, `state-load`, `drop --path`, `run-code --filename`, `eval --filename`) to the temp paths. Reject names containing `/` or `..`.
  - Spawn `hushtab-cli` with the args array (no shell) in a fixed workspace dir `HUSHTAB_WORKSPACE` (default `/workspace`), so sessions and profiles persist across requests.
  - Reply `{ "exitCode", "stdout", "stderr", "files": { "<relative path>": "<base64>" } }`. `files` holds the files created or modified in the workspace output dirs during the run (screenshots, `state-save`, videos, `--filename` outputs). Find them by mtime after the request start.
  - Timeout per request: 120 s, then kill the child and reply with exit code 124.
- `GET /health` -> `200 ok`, no auth, for the Docker healthcheck.
- Log one line per request: command name, exit code, duration. Never log args (they can hold secrets typed into forms).

## Remote CLI (`bin/hushtab-remote-cli.js`)

- Config from env: `HUSHTAB_URL` (e.g. `http://hushtab:8931`), `HUSHTAB_TOKEN`. Missing either -> one-line error, exit 1.
- For commands that take input files (list above), read those local files, send them base64 in `files`, and replace each path with its file name.
- Print `stdout` / `stderr` as received and exit with `exitCode`. Write the returned files to the same relative paths in the local cwd, creating dirs. Rewrite the printed paths only if they are absolute container paths.
- Uses global `fetch` (Node 20+). No dependencies.

## Tests

- `test/server.test.js`: start the server with a stub command (env override of the spawned binary, test-only) and check: 401 without token; argv passed without a shell; uploaded file name sanitizing; returned files; timeout -> 124.
- One e2e: server plus real `hushtab-cli` locally, `hushtab-remote-cli open <fixture>` then `screenshot`, and check that the PNG lands in the local cwd.

## Result

- `lib/server.js`: `createServer({ token, workspace, cli, timeoutMs })` on `node:http`. `GET /health` without auth; `POST /run` with a bearer token compared by `timingSafeEqual` over SHA-256 digests (equal lengths). Body limit 50 MB (413). Input files go into a fresh `hushtab-input-*` temp dir, removed after the run. The CLI is spawned as `node <cli> ...args` with no shell, in the workspace. Returned files: every regular file in the workspace whose mtime differs from the listing taken before the run. Timeout kills the child with `SIGKILL` and replies exit code 124. One log line per request: `<command> <exitCode> <ms>ms`.
- `bin/hushtab-server.js`: reads `HUSHTAB_TOKEN` (required), `HUSHTAB_PORT`, `HUSHTAB_HOST`, `HUSHTAB_WORKSPACE`.
- `bin/hushtab-remote-cli.js`: reads `HUSHTAB_URL`, `HUSHTAB_TOKEN`; sends input files base64 by basename, prints `stdout`/`stderr`, writes returned files under the local cwd, exits with `exitCode`.
- `lib/file-args.js`: `mapFileArgs(argv, map)`, shared by both sides, finds input file paths with the same flag parsing as the wrapper: `upload` (all positionals), `state-load` (first positional), `drop --path`, `run-code --filename`.
- `package.json`: bins `hushtab-remote-cli` and `hushtab-server`.

### Decisions beyond the plan

- `eval --filename` is an output (it saves the result), not an input: it is not uploaded, and the saved file comes back like a screenshot.
- Requests run one at a time, so returned files belong to the run that made them. A long command delays the next ones.
- The daemon prints output paths relative to the cwd (`.playwright-cli/page-*.png`, `--filename` as given), so no printed paths are rewritten. An absolute `--filename` saves inside the container and is not returned.
- Two input files with the same basename from different paths are rejected by the remote CLI, since the server keys files by name.
- The test stub is passed as the `cli` option of `createServer`, not through an env var, so no test-only env reaches the shipped binary.

### Checks

- `test/server.test.js`: 401 without or with a wrong token, health without one, no start without a token, shell metacharacters passed as one argv entry, uploaded files in a temp dir and removed after, bad names (`../a.txt`, `x/a.txt`, `..`, `a\b`) and unsent files rejected with 400, created files returned and unchanged ones not, timeout gives 124, the remote CLI end to end against the stub, `mapFileArgs` cases.
- `test/e2e/remote.test.js` (`HUSHTAB_E2E=1`): server plus real `hushtab-cli`, `open` prints `### Page content`, `screenshot --filename shots/remote.png` lands as a PNG in the client cwd. Passes headed on `:99` and headless.

## Review

| Reported | Fixed |
|---|---|
| `{"files": null}` passes the type check, `Object.entries(null)` throws unhandled and kills the server | Yes: `null` and arrays rejected with 400; regression test |
| A failing workspace scan after the run (file removed mid-scan, unreadable dir) turns a finished command into a 400 | Yes: listing and reading skip files that vanish or cannot be read |
| Output chunks decoded one by one corrupt multi-byte UTF-8 at chunk boundaries | Yes: `setEncoding('utf-8')` on both pipes |
| Every changed workspace file is returned, e.g. a relative `--profile` inside the workspace sends cookies to the client; no size cap | No: the client is the token holder, who already controls the browser (`run-code`); `--filename` outputs can be anywhere in the workspace, so the scan stays workspace-wide |
| `entry.parentPath` exists only from Node 20.12 | Yes: falls back to `entry.path` |
| On timeout a grandchild holding the pipes would delay `close` forever; the daemon may finish the command and its file is returned by the next run | Partly: the reply is sent right after the kill, without waiting for `close`. A late file from the daemon is not handled: rare, and harmless to the client |
| Remote CLI rejects every file when cwd is `/`; lexical check only, symlinks in the client cwd can lead outside | Partly: check uses `path.relative`, so `/` works. Symlinks not handled: the server is the user's own |
| A non-JSON 200 reply crashes the remote CLI with a stack trace | Yes: one-line error |
| `name.includes('..')` rejects names such as `report..v2.pdf` | Yes: only `..` itself is rejected; test |
| Exact mtime comparison misses a file rewritten within mtime granularity | No: only matters for two writes of one file within the same tick; not worth content hashing |
| `new URL('/run', HUSHTAB_URL)` drops a base path in the URL | No: the spec's URL is a bare host and port |
| Uploads over the 50 MB limit are sent in full before the 413 | No: rare, and the error is clear |
