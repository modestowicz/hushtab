---
status: done
---
# README, logo, skill

## Logo

`assets/logo.svg`: a hand-written SVG, a browser tab outline with a "shh" finger or a muted-speaker mark, two colors, readable at 64 px and in GitHub dark mode (transparent background, or a `prefers-color-scheme` style). Shown at the top of the README with a relative path. Not in `package.json` `files`.

## README.md (rewrite)

- One-paragraph purpose: web search and page reading for LLM agents in a real Chrome that automation checks do not block, at the lowest token cost, independent of the agent harness's own web tools.
- Quick start: `npm i -g hushtab`, `hushtab install-browser`, then `search`, `open`, `click`, `find`.
- Commands: a table of the command set from `meta.md`.
- Page output: a short example, main-first view, consent rejection, `--full`.
- Site files: the format with the B-item example from phase 40, where they live, `run`.
- Remote mode: Docker run and compose, `HUSHTAB_URL`/`HUSHTAB_TOKEN`, server env table, sandbox and seccomp.
- Security: keep today's points that still apply (token, no public port, logging without args, the `install-browser` script). Drop the returned-files points and `run-code`.
- Keep the WebSearch comparison table, marked as measured with the earlier `hushtab-cli`.
- Development: test commands.

## `skills/hushtab/SKILL.md`

Rename the folder from `skills/hushtab-cli`. `allowed-tools: Bash(hushtab:*)`. Keep it short: the skill is loaded into every session, so its size is a token cost on every run. It covers the commands, the page format, refs, `find`, `--full`, and how to write a site file after exploring a site, then use `run` for each later item. Target: under 60% of today's 129 lines.

## `bench/web-search.js`

Use `hushtab` and the new skill path. Not rerun (see `meta.md`).

## Result

- `assets/logo.svg`: hand-written, 64×64 viewBox: a browser window with one tab and a new-tab `+`, and a muted speaker inside. Two mid-tone colors (gray `#8b949e` outline, teal `#14b8a6` mark) on a transparent background, readable on light and dark backgrounds without a color-scheme switch. Checked rendered at 64 px and 200 px on white and on GitHub's dark background. Not in `package.json` `files` (`npm pack --dry-run` lists no `assets/`).
- `README.md` rewritten: logo, purpose, quick start, command table (from the CLI usage text), page output example (main-first note line from the `article` fixture), consent rejection, filters, site files with the B-item example, remote mode (Docker run with a network, compose, `HUSHTAB_URL`/`HUSHTAB_TOKEN`, server env table with `HUSHTAB_NO_SANDBOX` instead of `PLAYWRIGHT_MCP_SANDBOX`, sandbox and seccomp, profile not migrated), security (token, no public port, logs without args, no redirects, `install-browser` script; returned files and `run-code` dropped), the WebSearch table marked as measured with the earlier `hushtab-cli`, development commands.
- `skills/hushtab-cli` renamed to `skills/hushtab`; `SKILL.md` rewritten: `allowed-tools: Bash(hushtab:*)`, 69 lines (53% of 129). Covers commands, page format, refs, main-first, consent, `find`, `--full`, and writing a site file after exploring a site, then `run` per item.
- `bench/web-search.js`: `hushtab` binary (`bin/hushtab.js`), `Bash(hushtab:*)`, new skill path. `bench/README.md` updated; the manual consent step is gone (rejected automatically). Not rerun.
- `npm test`: 54 pass, 2 skipped (e2e).

## Review

| Reported | Fixed |
|---|---|
| Copying `[button Sign in]` or a Markdown link into a site file does not give a named element: the unquoted name is read as flags and matches any button | Yes: skill and README say names are always quoted and show how to write a button and a link line |
| The site-file example's `match: https://b.example/*` makes every page of the site print only the kept search box | Yes: the skill example has no `match` (Keep then applies to `run`), the README example matches `/search?*`; both explain to match only the result pages |
| README puts only the server on `hushtab-net`, so the agent container cannot resolve `hushtab` | Yes: the agent container needs `--network hushtab-net` too |
| Skill states main-first unconditionally | Yes: skill and README give the condition (one `main` holding most of the text) |
| Skill says cookie banners are always rejected, but only after `open`, `click`, `search`, `run` | Yes: skill and README name those commands |
| README says every command prints the Keep view on a matching page; `find` and `snapshot <ref>` do not | Yes: README names the exceptions |
| `back` comment says it closes a tab opened by a link; it does so only without history | Yes: "on a new tab without history, closes it" |
| `allowed-tools: Bash(hushtab:*)` also pre-approves `install-browser --force` and `serve` | No: the plan sets `Bash(hushtab:*)`; `install-browser` needs `sudo`, which prompts for a password the agent does not have |
| The README logo path breaks on npmjs.com: `assets/` is not in `files` and `repository` is a placeholder | No: the plan asks for a relative path and keeps `assets/` out of the package; the placeholder predates this phase |
| `prefers-color-scheme` in an `<img>` SVG follows the OS, not GitHub's theme | Yes: dropped the media query; mid-tone colors read on both backgrounds |

After the fixes: `npm test` 54 pass, 2 skipped; both site-file examples parse with `parseSite`.
