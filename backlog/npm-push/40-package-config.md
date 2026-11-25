---
status: done
---
# Package config

Write the final `package.json` and supporting files, using the findings from phases 10 to 30.

## Changes

- `package.json`:
  - `"license": "MIT"`
  - `"author": "Marcin Modestowicz"` (no email)
  - `"repository": { "type": "git", "url": "git+https://github.com/OWNER/hushtab.git" }`, `"homepage": "https://github.com/OWNER/hushtab#readme"`, `"bugs": { "url": "https://github.com/OWNER/hushtab/issues" }`. `OWNER` is a placeholder the user replaces (checklist item).
  - `"keywords"`: `playwright`, `patchright`, `chrome`, `browser-automation`, `cli`, `llm`, `agent`.
  - `"scripts": { "test": "node --test", "prepublishOnly": "npm test" }`: unit tests only; e2e stays opt-in through `HUSHTAB_E2E`. Confirm `node --test` with no `HUSHTAB_E2E` passes without Chrome.
  - Keep `engines`, `bin`, `files`, `dependencies` as they are unless phase 30 found a problem.
- `LICENSE`: MIT text, `Copyright (c) 2026 Marcin Modestowicz`.
- Any fix from phases 10 to 30 marked for this phase.

## Verification

- `npm pack --dry-run`: file list is `LICENSE`, `README.md`, `package.json`, `bin/*`, `lib/*`, `skills/hushtab-cli/SKILL.md`.
- `npm publish --dry-run`: no warnings other than ones listed in `## Result`.
- Install the packed tarball in a scratch prefix: `npm pack` into the scratchpad, `npm i -g --prefix <scratch> <tgz>`, then run `hushtab-remote-cli --help` and `hushtab-cli --help`.
- `npm test` passes.

## Result

Final `package.json`, pack file list, dry-run output summary.

`package.json` has the planned fields, `LICENSE` is added, and `package-lock.json` now lists `"license": "MIT"` for the root package (`npm install --package-lock-only --offline`). Phases 10 to 30 marked no fix for this phase. The 5-hour usage window had no `rate_limits.five_hour` reading at the start of the phase; the first reading, during review, was 6% of the window, under the 25% limit.

```json
{
  "name": "hushtab",
  "version": "0.1.0",
  "description": "Playwright CLI for agents, driving Google Chrome through Patchright",
  "keywords": ["playwright", "patchright", "chrome", "browser-automation", "cli", "llm", "agent"],
  "homepage": "https://github.com/OWNER/hushtab#readme",
  "bugs": { "url": "https://github.com/OWNER/hushtab/issues" },
  "repository": { "type": "git", "url": "git+https://github.com/OWNER/hushtab.git" },
  "license": "MIT",
  "author": "Marcin Modestowicz",
  "engines": { "node": ">=20" },
  "bin": {
    "hushtab-cli": "bin/hushtab-cli.js",
    "hushtab-remote-cli": "bin/hushtab-remote-cli.js",
    "hushtab-server": "bin/hushtab-server.js"
  },
  "files": ["bin", "lib", "skills"],
  "scripts": { "test": "node --test", "prepublishOnly": "npm test" },
  "dependencies": { "patchright-core": "1.64.3" }
}
```

| Check | Result |
|---|---|
| `npm pack --dry-run` | 12 files: `LICENSE`, `README.md`, `package.json`, `bin/` (3), `lib/` (5), `skills/hushtab-cli/SKILL.md`. 17.9 kB packed, 50.2 kB unpacked |
| `npm publish --dry-run` | Only warning: "This command requires you to be logged in to https://registry.npmjs.org/ (dry-run)". Run with `--ignore-scripts`, so `prepublishOnly` was checked separately through `npm test` |
| `npm test` without `HUSHTAB_E2E` | 35 tests: 33 pass, 2 skipped (the e2e files), 0 fail. No Chrome in the container, so it needs none |
| Tarball install in a scratch prefix | `npm i -g --prefix <scratch> hushtab-0.1.0.tgz` adds 2 packages. `hushtab-cli --help` prints usage. `hushtab-remote-cli --help` forwards `--help` to a server, so it was run against a local `hushtab-server` from the same install (`HUSHTAB_WORKSPACE` set, since the default `/workspace` is not writable outside Docker): prints the `hushtab-cli` usage, exit 0. Without `HUSHTAB_URL` and `HUSHTAB_TOKEN` it exits 1 with a message |

## Review

| Reported | Fixed |
|---|---|
| `## Result` says `statusline-input.json` has no `rate_limits.five_hour`, but it has one now | Yes: the reading appeared mid-phase; sentence updated with it |
| `LICENSE` is untracked, so a clean checkout packs without it | Yes: committed with this phase |
| `prepublishOnly` runs e2e tests if `HUSHTAB_E2E` is exported in the publisher's shell | No: the plan keeps e2e opt-in through `HUSHTAB_E2E`; setting it is a deliberate choice |
| Nothing stops a publish with the `OWNER` placeholders | No: replacing `OWNER` is step 3 of the publish checklist (phase 50); a guard script is unrequested code |
| The `package.json` copy in `## Result` drifts once `OWNER` is replaced | No: the Result records the state at the end of this phase |
