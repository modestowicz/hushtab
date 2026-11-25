---
status: done
---
# Privacy audit

Find personal data that would leak through the npm tarball or the public git repository, and remove it.

## Scope

- Tarball: the files listed by `npm pack --dry-run --json` (today `README.md`, `package.json`, `bin/`, `lib/`, `skills/`).
- Repository: every tracked file (`git ls-files`), including `backlog/`, tests, fixtures, Docker files.
- Git history: `git log --all --format='%an %ae %cn %ce'`, commit messages, and files deleted in earlier commits (`git log --all -p` grep).

## Checks

- Names, emails, usernames (`marcin`, `modestowicz`, any `@` address).
- Local paths: `/Users/`, `/home/`, `C:\\`, the worktree path.
- Hostnames, IPs, internal URLs, private registry URLs in `package-lock.json` (`resolved` must be `https://registry.npmjs.org/`).
- Secrets: tokens, keys, `.npmrc`, `.env`, real cookie or storage-state files, browser profile data in fixtures.
- Test fixtures (`test/fixtures/*.yml`): page content captured from real logged-in sites.
- Screenshots or binaries tracked by mistake.

## Fixes

- Remove or neutralize every finding in tracked files.
- Git history findings are not rewritten here: list them in `## Result` and in the checklist phase (for example the commit email, with the option to set a GitHub noreply email before the first push).

## Result

A table of findings: location, what, action taken.

Nothing in the tarball or in the tracked files of this branch needed a change. All findings are in git metadata or on local branches that are not merged into `main`. The planned `author` field and `LICENSE` (phase 40) add the author name to the tarball on purpose.

The first version of this table quoted the email address, the hostname and the coordinates it reports. They are redacted here (phase 50 review), but commit `50ecec9` on this branch still holds them, so this branch must reach `main` as a squash merge.

| Location | What | Action |
|---|---|---|
| npm tarball (`npm pack --dry-run`: `README.md`, `package.json`, `bin/*`, `lib/*`, `skills/hushtab-cli/SKILL.md`) | No names, emails, local paths, hostnames, IPs or secrets | None. Phase 40 adds the author name (`author`, `LICENSE`) as an intended public value |
| Tracked files (`git ls-files`) | Only the author name `Marcin Modestowicz` in `backlog/npm-push/` (the planned `author` value). `/home/hushtab` paths are the container user in `Dockerfile`, README and compose; `user@example.com` in `SKILL.md` is a placeholder; `HUSHTAB_TOKEN` values are placeholders (`...`, `openssl rand`) or the test token `secret` | None |
| `package-lock.json` | One `resolved` URL, on `https://registry.npmjs.org/` | None |
| `test/fixtures/*.yml` | Logged-out Wikipedia pages (`Log in` / `Create account` links) and a sample form with the test value `Ada`. No session data | None |
| Secrets and binaries | No `.npmrc`, `.env`, cookie, storage-state, profile, screenshot or binary file is tracked or was ever committed; no file was deleted in history | None |
| Git history, all 33 commits | Author and committer: the author name and personal email address. Commit times show the timezone (`+0000`, `+0100`) | Not rewritten. Checklist item: choose the public commit email (for example a GitHub noreply address) before the first push |
| Git history, commit messages | No personal data | None |
| Branch `web-serach-test` (not merged into `main`), `test/fixtures/bench-run.jsonl`, `bench/RESULTS.md`, `bench/results/2026-11-24T12-10-23-931Z/summary.json` | Claude Code stream output with container paths (`/home/developer/claude-config/...`), plugin list, model names, rate-limit data and session ids (session ids only in `bench-run.jsonl`), search queries | Not rewritten. Checklist item: push only `main`, or clean the fixture before that branch is pushed or merged |
| Branch `web-serach-test`, `backlog/web-serach-test/{meta,10-harness,20-run-and-report}.md`, and `bench/web-search.js` in history (`068e787`, `a909a98`) | A local OrbStack hostname | Same as above |
| Branch `web-serach-test`, `test/fixtures/ecosia-search.yml:80` | Google Maps link with map coordinates tied to a location in the search query; the search region in history (`ee3cd4e`) | Not rewritten. Checklist item: if the coordinates are your location, replace them or drop the fixture before that branch is pushed or merged |
| Branch `initialization` | 10 commits not in `main` (`ee3c725`..`ca45c72`; `main` has the squashed `92e96da`). Scanned, no findings | None. Pushing only `main` leaves them out |

## Review

| Reported | Fixed |
|---|---|
| Branch `initialization` wrongly described as merged into `main` | Yes |
| `bench/web-search.js` does not hold the hostname at the branch tip, only in history | Yes |
| Map coordinates in `web-serach-test:test/fixtures/ecosia-search.yml` missing from the table | Yes: row added, decision left to the user |
| `bench/RESULTS.md` and `summary.json` on `web-serach-test` hold the plugin list and queries too | Yes |
| Planned `author` and `LICENSE` put the name in the tarball | Yes: noted as an intended public value |
