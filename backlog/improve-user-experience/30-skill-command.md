---
status: done
---
# Skill command

`hushtab skill` prints the agent skill, so it can be added to any project.

- `bin/hushtab.js`: `skill: { args: [0, 0] }` in `spec`; usage line `skill                      print the agent skill (SKILL.md)`; in `main`, before `loadSites()`: `process.stdout.write(fs.readFileSync(path.join(__dirname, '../skills/hushtab/SKILL.md'), 'utf-8'))`. It needs no server and no browser.
- `skills/hushtab/SKILL.md`: no content change needed for the three cases (same commands everywhere). Add one line: if a command fails with `cannot reach` or `Chrome is not installed`, tell the user instead of retrying. Keep it short.
- `allowed-tools: Bash(hushtab:*)` also allows `hushtab skill`: harmless, read-only.
- Test in `test/cli.test.js`: `hushtab skill` exits 0 and prints the file starting with `---\nname: hushtab`.

## Result

- `bin/hushtab.js`: `skill` in `spec` (no arguments) and in `usage`. `main` prints `skills/hushtab/SKILL.md` with `console.log` right after `serve`, before site files load, so it needs no server, no browser and no driver.
- `skills/hushtab/SKILL.md`: one line: an error that says `cannot reach` or `server replied 401`, or tells the agent to install or set something, will not go away on retry, so tell the user. That covers missing Chrome, a missing or wrong driver and a missing `HUSHTAB_TOKEN`.
- `test/cli.test.js`: with the driver hidden and no `HUSHTAB_URL`, `hushtab skill` prints the file exactly, starting with `---\nname: hushtab`. `npm test`: 63 pass.
- 5-hour usage: 16% at start.
- 5-hour usage: 20% at the end.

## Review

| Reported | Fixed |
|---|---|
| The SKILL.md setup-error line misses the driver version mismatch (`patchright-core X is installed, but hushtab needs ...`) | Yes: the line now covers any error that tells the agent to install or set something |
| The line misses `HUSHTAB_TOKEN is required` | Yes: same rewording |
| `process.stdout.write` has no EPIPE handler, so `hushtab skill \| head -1` can crash; other commands use `console.log` | Yes: `console.log(... .trimEnd())`, output unchanged |
| The test runs only in remote mode and does not show that `skill` needs no driver or local server | Yes: the test preloads `fake-driver.js` with the driver missing and no `HUSHTAB_URL` |
| README Agent skill section lacks `hushtab skill > ...` | No: phase 50 |
| README still describes `install-browser` | No: phase 50 |
| SKILL.md command list lacks `hushtab skill` | No: an agent that has the skill loaded does not need it |
