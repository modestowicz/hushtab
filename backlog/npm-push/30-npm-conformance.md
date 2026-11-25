---
status: done
---
# npm conformance audit

Check the package against npm's rules and conventions.

## Checks

- Name `hushtab`: lowercase, URL-safe, at most 214 characters, no leading `.` or `_`, not a Node core module name.
- `version` is valid semver; `0.1.0` is fine for a first release.
- `bin` entries: each file starts with `#!/usr/bin/env node`, is executable in git (`git ls-files -s bin/`, mode `100755`), and has LF line endings. Note: npm sets the executable bit on install, but keep it right in git.
- `files` includes everything the bins load at runtime (`bin`, `lib`, `skills`) and nothing else. `README.md`, `package.json` and `LICENSE` are always included.
- `engines.node` `>=20` matches the code (APIs used: `fetch`, `node:test` only in tests).
- No `main`/`exports` needed: CLI-only package. Confirm nothing imports it as a library; if the README suggests it, decide in `## Result`.
- `npm publish --dry-run` runs with no warnings except the ones the config phase fixes (license, repository). It does not upload anything.
- `npm pkg fix --dry-run` style issues: run `npm pkg fix` in a scratch copy and diff `package.json` to see what npm would normalize.
- README renders on npmjs.com: relative links and images (`skills/...`, `docker-compose.example.yml`) do not resolve on npm unless `repository` is set; list them.

## Result

The package conforms. No change was needed in this phase. The config phase adds `license` and `repository`. No `npm publish --dry-run` warning asks for them. The only warning is the expected "requires you to be logged in (dry-run)".

| Item | Status | Notes |
|---|---|---|
| Name `hushtab` | ok | Lowercase, URL-safe, 7 characters, no leading `.` or `_`, not in `module.builtinModules`. Availability on the registry not checked (checklist item) |
| `version` | ok | `0.1.0`, valid semver |
| `bin` shebangs | ok | All three start with `#!/usr/bin/env node` |
| `bin` executable bit | ok | `git ls-files -s bin/`: all `100755`; tarball has `-rwxr-xr-x` |
| Line endings | ok | No CR in `bin/*` or `lib/*` |
| `files` | ok | `bin`, `lib`, `skills`. Runtime requires stay inside `bin/`, `lib/`, `../package.json` (always included) and `patchright-core`. Tarball: 11 files, 17.0 kB packed, 48.7 kB unpacked, nothing extra. `LICENSE` arrives in phase 40 and is included automatically |
| `engines.node` `>=20` | ok | Code uses `fetch` (Node 18+), `readdirSync({ withFileTypes })`, `mkdtempSync`, `rmSync`. `patchright-core@1.64.3` declares `>=20` too |
| No `main`/`exports` | ok | Nothing imports the package as a library; the README shows only `npm i -g hushtab` and the CLIs. CLI-only stays |
| `npm publish --dry-run` | ok | No warnings about the manifest; uploads nothing. The "No bin file found" lines in a first run came from `npm pkg fix` in a scratch copy that held only `package.json`, not from the package |
| `npm pkg fix` | ok | Diff is formatting only (inline objects and arrays expanded); no field normalized or removed |
| README on npmjs.com | note | No relative Markdown links or images. Plain-text mentions of `skills/hushtab-cli` (in the tarball), `docker-compose.example.yml`, `seccomp-chrome.json` and the `Dockerfile` image (repo only, not in the tarball). The config phase's `repository` field points readers to them. No change needed |

## Review

| Reported | Fixed |
|---|---|
| Nothing reported: every claim matched the repo, no check skipped | No: nothing to fix |
