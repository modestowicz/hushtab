---
status: done
---
# Safety audit

Check that installing and running the package cannot harm users beyond what the README documents.

## Checks

- Install-time code: no `preinstall`/`install`/`postinstall`/`prepare` scripts in `package.json`. Check `patchright-core@1.64.3` in `node_modules` for install scripts and confirm it downloads no browser on install (README claims this).
- `npm audit --omit=dev` on the lockfile. Record the result; bump only a vulnerable dependency with a fixed release.
- Dependency pinning: `patchright-core` is pinned exactly. Keep it pinned.
- Code review of `bin/` and `lib/` for:
  - `lib/server.js`: default bind host (must be loopback unless `HUSHTAB_HOST` is set), token required, constant-time token compare (`crypto.timingSafeEqual`), request body size limit, the 120 s timeout, one request at a time.
  - `lib/file-args.js` and the file return path in `bin/hushtab-remote-cli.js`: path traversal (`..`, absolute paths, symlinks) when files are sent and written back.
  - `child_process` use: arguments passed as an array, no shell string built from user input.
  - Network access: only the configured `HUSHTAB_URL` and the browser itself.
  - File access outside the working directory and the profile cache.
- Fix confirmed issues with a test each. Issues that change behavior go to `## Result` for the user instead.
- README security section matches what the code does.

## Result

A table of checks: item, status (ok / fixed / open), notes.

Five issues fixed (four in code, one in the README), each code fix with a test in `test/server.test.js`. Two items left open for the user. `npm audit --omit=dev`: 0 vulnerabilities.

| Item | Status | Notes |
|---|---|---|
| Install scripts in `package.json` | ok | None (`scripts` has only `test`) |
| Install scripts in `patchright-core@1.64.3` | ok | No `scripts`, no dependencies, no `gypfile`; lockfile has no `hasInstallScript`. `npm install --ignore-scripts` and a normal install add the same single package; no browser is downloaded |
| `npm audit --omit=dev` | ok | 0 vulnerabilities; the only `resolved` URL is on `registry.npmjs.org` with an `integrity` hash |
| Dependency pinning | ok | `patchright-core` pinned to `1.64.3` |
| Server default bind host | ok | `127.0.0.1` unless `HUSHTAB_HOST` is set (`bin/hushtab-server.js`) |
| Token required, constant-time compare | ok | Server refuses to start without it; SHA-256 of both sides compared with `crypto.timingSafeEqual`; auth checked before routing and before reading the body |
| Body size limit | ok | 50 MiB, 413 reply; read only after auth |
| 120 s timeout | ok | Child killed with `SIGKILL`, exit code 124 |
| One request at a time | ok | Promise queue in `createServer` |
| Input file names (server) | ok | Names with `/`, `\`, `.`, `..` or empty rejected; written to a fresh `mkdtemp` dir removed after the run |
| Returned files (server): symlinked folders | fixed | `readdirSync({ recursive: true })` follows symlinks to directories (checked on Node 22), so a symlink in the workspace returned files from outside it. `listFiles` now recurses itself and skips every symlink |
| Returned files (client): symlinks in the current directory | fixed | A symlink such as `out -> /elsewhere` made `hushtab-remote-cli` write server files outside the current directory. It now checks the real path of the deepest existing folder before `mkdir`, refuses a target that is a symlink, and compares against the real path of the current directory. A refused or failed file is skipped with a message; the command's output is still printed and the exit code is 1 |
| Returned files (client): `..` check | fixed | `startsWith('..')` also refused legal names like `..cache/x`; now matches only `..` and `../` |
| Client redirects | fixed | `fetch` followed redirects, so a 307/308 from `HUSHTAB_URL` resent the token and input files to another host. Now `redirect: 'error'`, with a message that names the redirect |
| `child_process` use | ok | Server spawns `node <cli> ...argv` with an array, no shell; test sends shell metacharacters. `patchright-core` uses `shell: true` only for `taskkill /pid <number>` on Windows. The Chrome install script path is quoted and its args shell-escaped |
| Network access | ok | Client: only `HUSHTAB_URL`. Server: its listen port. `hushtab-cli`: the browser and its pages; `install-browser` downloads Chrome from `dl.google.com`. No telemetry or update check found in the CLI client |
| File access | ok | Server: workspace and its own temp input dir. `hushtab-cli`: reads, rewrites or deletes only the daemon's `.playwright-cli/page-*.yml` or the user's `snapshot --filename`. Profiles live in the daemon's cache dir. `install-browser` also writes a `.links` entry in the `ms-playwright` cache, removes browsers there that no installed Playwright package uses, and the Linux script (as root) downloads the `.deb` into `node_modules/patchright-core/bin` and deletes it after install |
| `install-browser` runs as root | ok, documented | On Linux and macOS it runs Playwright's install script through `sudo` or `su`. On Windows it runs Google's MSI with `msiexec` through PowerShell. Added to the README security section |
| `install-browser` reinstalls Chrome when `CI` is set | open | patchright-core skips an installed Chrome only when `CI` is unset and `--force` is not given. Otherwise the script removes the installed Chrome first (`apt-get remove -y google-chrome`, `rm -rf "/Applications/Google Chrome.app"`). Documented in the README. Not changed: clearing `CI` for `install-browser` in `lib/wrapper.js` would change behavior, decide if wanted |
| `HUSHTAB_TOKEN` in the child env | open | The server passes its env, token included, to `hushtab-cli`, the daemon and Chrome. Only code that already runs in the container can read it, and `run-code` gives token holders that anyway. Not changed: stripping it is defense in depth only, decide if wanted |
| README security section | fixed | Added the client's redirect and symlink rules, the `install-browser` root step and the no-install-scripts fact |

## Review

| Reported | Fixed |
|---|---|
| Server: a listed file swapped for a symlink before `readFileSync` is returned | No: only processes in the container can do that, and token holders already run any code there through `run-code` |
| Client: a dangling symlink on the path crashes with `ENOENT` | Yes: the folder walk uses `lstat`, and write errors skip the file with a message. Test added |
| Client: `fail()` mid-loop leaves earlier files written and drops the command output | Yes: a bad file is skipped with a message, output is printed, exit code 1. Test added |
| Client: a symlink target inside the current directory is refused too | No: kept strict, the README now says any symlink target is skipped |
| Client: race between `lstat` and `writeFileSync` | No: needs a local process racing the CLI in the user's own directory |
| Server: a hard link to a file outside the workspace is returned | No: only `run-code` can create one, and the audit claims only that symlinks are skipped |
| Audit summary count wrong, `..cache/x` fix has no test | Yes: count fixed, test added |
| Skip of an installed Chrome does not apply with `CI` set | Yes: in the README and an open row in the table |
| Windows `install-browser` not described | Yes: README and table |
| File access row misses what `install-browser` touches | Yes |
| Redirect error reads as a network failure | Yes: message names the redirect |
| Duplicated path check in the client | Yes: one `inside()` helper with an `orCwd` flag |
