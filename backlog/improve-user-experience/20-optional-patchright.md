---
status: done
---
# Optional patchright-core

Client-only installs skip the browser driver.

- `package.json`: move `"patchright-core": "1.64.3"` from `dependencies` to `peerDependencies`, with `peerDependenciesMeta: { "patchright-core": { "optional": true } }`, still pinned exactly. Also list it in `devDependencies` (same version), so `npm install` in the repo installs it for tests. Run `npm install` to update `package-lock.json`.
- Local install: `npm i -g hushtab patchright-core@1.64.3`. Node resolves the sibling global package through `<prefix>/lib/node_modules`. Client-only: `npm i -g hushtab`.
- `lib/browser.js` is the only file that requires `patchright-core`, and it is loaded only by the server's `defaultLaunch`. Check with grep that `bin/hushtab.js` and the remote path never load it.
- Missing module: the local server returns `Cannot find module 'patchright-core'` as the command error. `call()` in `bin/hushtab.js` maps it, only when `!server.remote`, to: `patchright-core (the browser driver) is not installed. Run \`npm i -g patchright-core@<version>\` to run the browser here, or set HUSHTAB_URL to use a Hushtab server.` The version comes from `package.json` `peerDependencies`. `hushtab serve` (remote server outside Docker) checks for the driver at start and fails with the same message.
- Dockerfile: `npm ci --omit=dev` would drop the driver, which is now only a dev dependency. Use `npm ci` instead: the driver is the only dev dependency. Comment that.
- Test: a unit test for the error mapping (stub server replying with that error).
- Verify: `npm pack`, then install the tarball globally into a temp prefix. Check that `patchright-core` is absent and that `HUSHTAB_URL=... hushtab search x` reaches a stub server. Then install the tarball with `patchright-core@1.64.3` and check that `lib/browser.js` resolves it.

`optionalDependencies` with `npm i -g hushtab --omit=optional` was tried first. npm 10.9.9 ignores `--omit` on global installs: arborist omits only the nodes it flags as `optional`, and in a global tree, where the root has no `package.json`, it flags none.

## Result

- `package.json`: `patchright-core` 1.64.3 is an optional peer dependency, and a dev dependency for the repo's own tests. `package-lock.json` updated. The entry is now `"dev": true`.
- `bin/hushtab.js`: `checkDriver()` reads `patchright-core/package.json` and compares it with the `peerDependencies` pin. It runs before the CLI spawns a local server and when `hushtab serve` starts, so a client-only install never starts a server that cannot launch a browser. A missing driver prints: `patchright-core (the browser driver) is not installed. Install patchright-core@1.64.3 next to hushtab (\`npm i -g patchright-core@1.64.3\` for a global install) to run the browser here, or set HUSHTAB_URL to use a Hushtab server.` A different version, for example one left behind by a hushtab upgrade, prints `patchright-core <v> is installed, but hushtab needs 1.64.3.` with the same hint. This replaces the planned mapping of the server's `Cannot find module` error.
- Also fixed the phase 10 missing-Chrome regex: it was anchored with `^`, but the real error is `browserType.launchPersistentContext: Chromium distribution 'chrome' is not found at ...`.
- `Dockerfile`: `npm ci` instead of `npm ci --omit=dev`, because the driver is the only dev dependency. The Dockerfile's `npm ci` plus `npm link` was reproduced on a copy of the repo: the driver stays and `hushtab serve` starts. The image itself cannot be built here: run `docker build .` on the Mac to confirm.
- `test/cli.test.js`: a stub-server test covers the missing-Chrome mapping for a local server and pass-through for a remote one. A second test preloads `test/fixtures/fake-driver.js`, which hides the driver or makes it report 1.0.0. It checks that `open` and `serve` fail with the hint, that no server state file is written, and that remote mode needs no driver. `npm test`: 62 pass.
- Checked with `npm pack` and temp `--prefix` global installs:
  - `npm i -g hushtab` installs only `hushtab`. `hushtab open` through `HUSHTAB_URL` reaches a stub server. Without `HUSHTAB_URL`, `hushtab open` and `hushtab serve` print the driver message.
  - `npm i -g hushtab patchright-core@1.64.3` installs both side by side. `lib/browser.js` resolves the sibling driver.
- `bin/hushtab.js` loads `lib/server.js`, which loads `./browser` only inside `defaultLaunch`. Nothing else requires `patchright-core`.
- Plan updated for the decision: `meta.md` and phases 40 and 50 no longer use `--omit=optional`.
- 5-hour usage: 9% at start.

## Review

| Reported | Fixed |
|---|---|
| Dockerfile: `npm link` may prune the dev-flagged driver, and future dev dependencies would land in the image | No: reproduced `npm ci` plus `npm link`, and the driver stays and `serve` starts. The Dockerfile comment states that the driver is the only dev dependency |
| The install hint `npm i -g patchright-core@...` is wrong for non-global installs (npx, project-local, pnpm) | Yes: the hint says to install it next to hushtab, with the global command as the example |
| A hushtab upgrade can leave an older global driver, which then loads without a warning | Yes: `checkDriver()` compares the installed version with the pin |
| A client-only install spawns a local server that can never launch a browser, and that server keeps running | Yes: the driver is checked in `connect()` before the spawn. The error-string mapping is removed |
| The `Cannot find module` regex is anchored with `^` | Yes: moot, the mapping is removed |
| `require.resolve` checks only that the driver resolves, not that it loads | No: a partial install is unlikely, and the launch error still reaches the user |
| The test leaks its temp HOME | Yes: removed in `finally` |
| `noDriver` is built at module load | Yes: moot, the message is built inside `checkDriver()` |
