---
status: done
---
# Publish checklist

Write the list of steps the user does on their side to publish. No step here publishes or pushes anything.

## Content of the list (in `## Result`)

Collect the open items from phases 10 to 40, then the standard steps, in order:

1. Check the name is free: `npm view hushtab` (404 means free). If taken, pick a scoped name and update `package.json` and README.
2. Decide the commit email for the public repo (for example a GitHub noreply address), from the privacy findings. Rewriting existing history is optional and destructive.
3. Create the GitHub repository, replace `OWNER` in `package.json`, push `main`.
4. npm account with 2FA enabled (auth and writes). `npm login` on the Mac, not in the container.
5. Run `npm test` and `npm publish --dry-run` on the Mac; check the file list.
6. `npm publish` (unscoped packages are public by default). Optional: publish from GitHub Actions with `--provenance` and an npm granular token or trusted publishing.
7. Verify: `npm view hushtab`, `npm i -g hushtab` on a clean machine, `hushtab-cli install-browser`, a quick `open`.
8. Tag the release: `git tag v0.1.0 && git push --tags`.
9. Optional: protect the package (npm 2FA required for publish setting), add a `CHANGELOG.md`.

## Result

Run every step on the Mac, in the main checkout. No step was run from here. There is no git remote yet. The order matters: everything that ends up in a commit comes before the first push.

1. **Check the name.** `npm view hushtab`. A 404 means no package has the name, but npm can still refuse a name too similar to an existing one: the real test is the publish in step 10. If the name is taken, pick a scoped name (for example `@you/hushtab`), set it in `package.json`, run `npm install --package-lock-only` to update `package-lock.json`, update `npm i -g hushtab` in the README, and publish with `--access public`.
2. **Decide the two open safety items** from phase 20, or leave them as they are. Both change the tarball, so decide before the tests and the dry run:
   - `install-browser` with `CI` set removes and reinstalls an installed Chrome (documented in the README).
   - `HUSHTAB_TOKEN` is passed in the env to `hushtab-cli`, the daemon and Chrome.
3. **Set the public commit email first.** Every existing commit carries your personal email and the timezone offset (`+0000`, `+0100`). For new commits, including the merge in step 4: `git config user.email <id>+<login>@users.noreply.github.com`, and turn on "Keep my email addresses private" in GitHub's email settings. Leave "Block command line pushes that expose my email" off unless you rewrite history (step 5): it refuses a push of the old commits.
4. **Squash-merge this branch into `main`.** `git switch main && git merge --squash npm-push && git commit -m "Prepare npm package"`. Use a squash merge, not a plain merge: commit `50ecec9` on `npm-push` holds the email address, a local hostname and map coordinates that the privacy audit quoted before they were redacted. Check `main` afterwards: `git log main -p --format= | grep -nE 'orb\.local|<your email>'` must print nothing (`--format=` hides the commit headers, which hold the email anyway).
5. **Optional: rewrite the old commits.** Only to replace the email (and timezone) in commits already on `main`. It changes every commit hash. Do it in a fresh `git clone` of `main`, not in this multi-worktree repository (it rewrites every branch and removes remotes), with `git filter-repo --mailmap` (`brew install git-filter-repo`). Then push from that clone. Otherwise accept that the old commits show the email and timezone.
6. **Create the GitHub repository** (public, empty: no README, license or `.gitignore`). Replace `OWNER` in `package.json` (`homepage`, `bugs.url`, `repository.url`) with your GitHub owner and commit.
7. **Push only `main`.** `git remote add origin https://github.com/<owner>/hushtab.git`, then `git push -u origin main`. Never `git push --all` or `--mirror`. Do not push `web-serach-test` (Claude Code session output with container paths, session ids, plugin list and rate-limit data; a local hostname; map coordinates in `test/fixtures/ecosia-search.yml`) or `initialization` (old unsquashed commits). Clean `web-serach-test` and its history before you ever push or merge it.
8. **npm account.** Create one at npmjs.com, enable 2FA for "Authorization and writes", then `npm login` on the Mac. Check with `npm whoami`.
9. **Dry run.** `npm test`, then `npm publish --dry-run`. The file list must be the 12 files: `LICENSE`, `README.md`, `package.json`, `bin/` (3), `lib/` (5), `skills/hushtab-cli/SKILL.md`. Do not export `HUSHTAB_E2E` in that shell unless you want `prepublishOnly` to run the e2e tests.
10. **Publish.** `npm publish` (unscoped packages are public; add `--access public` for a scoped name). npm asks for the 2FA code. A first publish has to come from your machine: trusted publishing from GitHub Actions (OIDC, with provenance) is configured on an existing package, so set it up for later releases.
11. **Verify.** `npm view hushtab` shows `0.1.0`, the license and the repository link, and the npmjs.com page renders the README. On a clean machine: `npm i -g hushtab`, `hushtab-cli install-browser`, `hushtab-cli open https://example.com`, `hushtab-cli snapshot`, `hushtab-cli close`.
12. **Tag the release.** `git tag v0.1.0 && git push origin v0.1.0`. Optional: a GitHub release for the tag.
13. **Optional hardening.** On npmjs.com, set the package's publishing access to "Require two-factor authentication and disallow tokens", or allow only the trusted publisher. Add a `CHANGELOG.md` before the next release.

Do not publish a version you might want to withdraw: `npm unpublish` works only within 72 hours, and a version number can never be reused.

## Review

| Reported | Fixed |
|---|---|
| Step 1 pointed to step 9 for the publish | Yes: steps renumbered, the publish is step 10 and names `--access public` itself |
| A 404 from `npm view` does not prove npm accepts the name | Yes: step 1 says the publish is the real test |
| A scoped rename must update `package-lock.json` too | Yes: `npm install --package-lock-only` added |
| The merge came before the email change, so the merge commit carries the personal email | Yes: email is step 3, merge step 4 |
| Merging puts the email, hostname and coordinates from the backlog files into public `main` | Yes: redacted in `10-privacy-audit.md` and here; step 4 requires a squash merge, since `50ecec9` still holds them in this branch's history |
| `git filter-repo` rewrites every branch of this shared repo and is not preinstalled | Yes: step 5 says fresh clone only, with the install command |
| Timezone offset mentioned without an action | Yes: step 5 covers it, or accept it |
| Push came before the remote existed and before `OWNER` was replaced | Yes: create repo and replace `OWNER` (6), then push (7) |
| Safety decisions came after the push but change the tarball | Yes: moved to step 2 |
| Trusted publishing is not a first-publish path | Yes: step 10 says it is for later releases |
| Phase 10 Result claimed no tracked file needed a change, but its own table quoted the private strings | Yes: redacted, and a note added to the phase 10 Result |
