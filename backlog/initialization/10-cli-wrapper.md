---
status: done
---
# CLI wrapper

Package skeleton and a working `hushtab-cli` that drives Patchright Chrome through the Playwright CLI daemon in `patchright-core`.

## Files

- `package.json`: name `hushtab`, `engines.node >=20`, `bin` `hushtab-cli` -> `bin/hushtab-cli.js`, `hushtab-remote-cli` -> `bin/hushtab-remote-cli.js` (phase 40), dependency `patchright-core` pinned to an exact version, `scripts.test` = `node --test`.
- `bin/hushtab-cli.js`: modeled on `@playwright/cli`'s `playwright-cli.js`: `parseArgs(argv)`, then `program({ args, embedderVersion })` from `patchright-core/lib/tools/cli-client/program`. Drop its npm update check and skill check.
- `lib/` for the wrapper logic. It stays testable without a browser.
- `.gitignore`: `node_modules`, `.playwright-cli/`, `.playwright/`.

## Forced browser settings

- Before calling `program()`, set the launch settings: `channel: "chrome"`, persistent user data dir, `viewport: null`, headed unless `open --headless` is given.
- First check which mechanism the daemon honours: `PLAYWRIGHT_MCP_*` env vars, a generated config file passed with `--config`, or argv flags (`--persistent`). Prefer env vars, so that a user's own `--config` still works for other keys. Find out whether `viewport: null` can be expressed. If it cannot, use a generated config file, merged over the user's `--config` if given.
- Reject `--browser`, `--mobile`, `--device` on `open` with a one-line error.
- `install-browser`: run `patchright-core`'s installer for `chrome` only (`npx patchright install chrome` equivalent). It is the only browser Hushtab uses.

## Branding

- Output and help mention `playwright-cli`. Replace that with `hushtab-cli` in printed text (help, "browser not open" hints, session hints).
- `--version` prints the Hushtab version.

## Check

- Install Chrome in the dev container (`npx patchright install chrome`, arm64 build exists).
- `hushtab-cli open https://example.com`, then `snapshot`, `click e<N>`, `close`. Confirm the launched process is Google Chrome, not Chrome for Testing, with `--enable-automation` absent from its command line.
- Open https://bot.sannysoft.com or a similar check page and save a screenshot. This is a smoke check, not a guarantee.

## Result

- `package.json` (`hushtab` 0.1.0, `patchright-core` 1.64.3 exact, `bin` `hushtab-cli` only: `hushtab-remote-cli` is added in phase 40), `.gitignore`, `bin/hushtab-cli.js`, `lib/wrapper.js`, `test/wrapper.test.js`.
- `program()` in this version takes only `{ embedderVersion }` and reads `process.argv` itself, so the wrapper rewrites `process.argv` and `process.env` before calling it.
- Launch settings go through env vars, which the daemon inherits. In `resolveCLIConfigForCLI` env overrides the user's `--config` file and the CLI flags override env:
  - `PLAYWRIGHT_MCP_BROWSER=chrome`: Google Chrome (`/opt/google/chrome/chrome`).
  - `PLAYWRIGHT_MCP_ISOLATED=false`: persistent profile, `<daemon profiles dir>/ud-<session>-chrome`. `--profile` still picks another dir.
  - `PLAYWRIGHT_MCP_HEADLESS=false`, or `true` with `open --headless` (the wrapper strips the flag, the client does not know it).
  - `PLAYWRIGHT_MCP_DEVICE`, `_MOBILE`, `_USER_AGENT`, `_VIEWPORT_SIZE`, `_EXECUTABLE_PATH`, `_CDP_ENDPOINT`, `_EXTENSION` are removed from the env.
- argv is parsed with the client's own `minimist` and boolean flag list, so `-s x open` finds the same command as `program()`.
- `viewport: null`: the daemon sets it itself when headed. Headless gets the daemon default 1280x720: `null` can only come from a config file, and a headless window without a viewport has no real screen size either. No generated config file is needed.
- The daemon already adds `--disable-blink-features=AutomationControlled`, and Patchright drops `--enable-automation`.
- `open --browser/--mobile/--device` exit 1 with one line. They are also removed from `open --help`, and `--headed` is replaced by `--headless` there.
- `install-browser` always installs `chrome`; another browser name exits 1. In the dev container it fails: Patchright's installer needs `sudo` for the whole script, and here `sudo` allows only `apt-get`. Chrome 158.0.8127.36 arm64 was installed with `sudo apt-get install ./google-chrome-stable_current_arm64.deb` instead. The Docker image (phase 50) runs the installer as root.
- Branding: the help data is rebranded in the client's `require` cache. `console.log`/`console.error` replace `playwright-cli` with `hushtab-cli`, but not in paths: the output dir stays `.playwright-cli/`. The npm update check and skill check are absent from this `program()`; the "Agent skill" help line is avoided by removing `CLAUDECODE`/`COPILOT_CLI` from the env.
- `--version` prints `0.1.0`.

### Check

- Chrome's sandbox cannot start in the dev container (no user namespaces: `setuid sandbox: failed to move to new namespaces`). The check ran with `PLAYWRIGHT_MCP_SANDBOX=false`. Phase 50 must decide the sandbox setup for the image.
- `open https://example.com`, `snapshot`, `click e13` (the "Learn more" link, navigated to iana.org), `close`: all work, headed on `:99`.
- The process is `/opt/google/chrome/chrome` with `--user-data-dir=.../ud-default-chrome`, without `--enable-automation` or `--headless`.
- bot.sannysoft.com: every check passes (`navigator.webdriver` false, Chrome object present, plugins 5) except WebGL vendor/renderer, which fail because the container has no GPU.

## Review

| Reported | Fixed |
|---|---|
| A value flag before the command (`-s x open --browser=firefox`, `-s x install-browser firefox`) bypasses the checks | Yes: argv is parsed with the client's `minimist`, with a test |
| `open device` or `open --profile mobile` is rejected because a URL or value matches a flag name | Yes: the check uses parsed flags only, with a test |
| `attach --extension/--device/--mobile` reach the daemon | No: phase 20 blocks `attach` entirely |
| `-s x install-browser chrome` is rejected | Yes: positionals come from the parsed args, with a test |
| Env vars `_EXECUTABLE_PATH`, `_CDP_ENDPOINT`, `_EXTENSION`, `_USER_DATA_DIR`, `_CONFIG` can change the browser | Partly: the first three are removed. `_USER_DATA_DIR` only picks the profile dir and `_CONFIG` is the user's config file, which the plan keeps working |
