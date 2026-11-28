---
status: done
---
# Drop install-browser

Remove the `install-browser` command. Local use expects Google Chrome installed beforehand.

- `bin/hushtab.js`: remove `install-browser` from `usage`, `spec` and `main` (the `require.resolve('patchright-core/package.json')` block).
- The missing-Chrome error in `call()` (`/^Chromium distribution 'chrome' is not found/`) becomes: `Google Chrome is not installed here. Install it from https://www.google.com/chrome/ (on Linux, Google's .deb or .rpm), or set HUSHTAB_URL to use a Hushtab server.`
- `test/cli.test.js`: drop `install-browser` parse cases; add one that `install-browser` is an unknown command.
- `bench/README.md`: replace `hushtab install-browser` with "Google Chrome installed".
- README edits for this phase are done in phase 50.

## Result

- `bin/hushtab.js`: `install-browser` removed from `usage`, `spec` and `main`. The missing-Chrome error now points to https://www.google.com/chrome/ and `HUSHTAB_URL`.
- `test/cli.test.js`: `install-browser` is an unknown command. There were no earlier `install-browser` parse cases to drop.
- `bench/README.md`: "Google Chrome installed" instead of `hushtab install-browser`.
- `npm test`: 60 pass.

## Review

| Reported | Fixed |
|---|---|
| Help text column still padded for the removed `install-browser [--force]` entry | No: the column width is set by the other commands (`snapshot [ref] [--full]`), not by the removed one |
| (late, after commit) The missing-Chrome regex `/^Chromium distribution 'chrome' is not found/` never matches: the real error is `browserType.launchPersistentContext: Chromium distribution 'chrome' is not found at /opt/google/chrome/chrome` | Yes: `^` dropped, checked against the real error. Fix is in the phase 20 working tree |
| (late) No test covers the missing-Chrome mapping in `call()` | Yes: the phase 20 stub-server test covers it |
| (late) README still documents `install-browser` | No: phase 50 |
| (late) 5-hour usage reading not written down | No: CLAUDE.md asks only to note it; it was 5% at start, 9% at the end |
