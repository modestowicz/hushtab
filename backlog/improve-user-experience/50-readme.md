---
status: done
---
# README per use case

Rewrite the setup parts of `README.md` around the three cases. Keep "Why Hushtab", Commands, Page output, Site files, Security and the measured sections, edited only where this feature changes them.

- **Setup** section replaces Quick start and Remote mode, with a short table first (case, where Chrome runs, install command, `HUSHTAB_URL`), then one subsection per case:
  1. **Local**: Node 20+, Google Chrome installed (link), `npm i -g hushtab patchright-core@1.64.3` (the browser driver, an optional peer dependency), first commands. Linux without a display: Xvfb.
  2. **Local agent, server in a container**: `docker run -d --name hushtab -p 127.0.0.1:8931:8931 --shm-size=1g --security-opt seccomp=seccomp-chrome.json -e HUSHTAB_TOKEN=... -v hushtab-profiles:/home/hushtab/.cache ghcr.io/modestowicz/hushtab:0.1.0`, with the `curl -fsSLO` line for `seccomp-chrome.json`. Client: `npm i -g hushtab`, `HUSHTAB_URL=http://127.0.0.1:8931`.
  3. **Agent in a container, server in another container**: `docker network create hushtab-net`, server with `--network hushtab-net` and no published port; agent container joins with `--network hushtab-net` or `docker network connect hushtab-net <agent-container>` (dev containers: `runArgs: ["--network=hushtab-net"]`); or the compose example. In the agent image: `npm i -g hushtab`, `HUSHTAB_URL=http://hushtab:8931`. Site files live in the agent container's `~/.config/hushtab/sites`: mount a volume to keep them.
- **Add the skill to your agent**: `mkdir -p .claude/skills/hushtab && hushtab skill > .claude/skills/hushtab/SKILL.md` (project) or `~/.claude/skills/hushtab/` (all projects); other harnesses: put the output where they read instructions. For the container cases, set `HUSHTAB_URL`/`HUSHTAB_TOKEN` in `.claude/settings.local.json` `env`, with an example.
- Check: `hushtab sites` needs no server; a quick connectivity check is `hushtab open https://example.com`. Add a short troubleshooting list: `cannot reach` (network, port), `server replied 401` (token), Chrome missing, `setuid sandbox` (seccomp).
- Commands table: drop `install-browser`, add `skill`.
- Security: drop the `install-browser` bullet; keep "Installing the package runs no scripts and downloads no browser".
- Server environment table and sandbox text stay, moved under the container cases.
- Image version: one line that client and image versions should match.
- Development: unchanged.

## Result

- `README.md`: **Setup** replaces Quick start and Remote mode. It opens with a table of the three cases (where Chrome runs, install command, `HUSHTAB_URL`) and the note that the package and image versions should match, then one subsection per case:
  - **Local**: Google Chrome first, `npm i -g hushtab patchright-core@1.64.3`, first commands, Xvfb on Linux without a display.
  - **Local agent, server in a container**: `curl -fsSLO` for `seccomp-chrome.json` from the `v0.1.0` tag, `docker run` of `ghcr.io/modestowicz/hushtab:0.1.0` publishing `127.0.0.1:8931`, client with `npm i -g hushtab` and `HUSHTAB_URL=http://127.0.0.1:8931`.
  - **Agent in a container, server in another container**: `hushtab-net`, the server with no published port, the agent joining with `--network`, `docker network connect` or dev container `runArgs`, the compose example, and a volume for the agent's `~/.config/hushtab/sites/`.
  - **The server in a container**: the server environment table and the sandbox text, moved from Remote mode, plus `docker build` from a clone.
  - **Add the skill to your agent**: `hushtab skill > .claude/skills/hushtab/SKILL.md` (project) or `~/.claude/skills/hushtab/` (all projects), other harnesses, and a `.claude/settings.local.json` `env` example for `HUSHTAB_URL` and `HUSHTAB_TOKEN`.
  - **Check and troubleshoot**: `hushtab sites` and `hushtab open https://example.com`, then `cannot reach`, `server replied 401`, missing Chrome, missing or other driver, `setuid sandbox`.
- The token is exported once and passed with `-e HUSHTAB_TOKEN`, so the same shell's client has it.
- Commands table: `install-browser` dropped, `skill` added. Security: the `install-browser` bullet dropped. The old Agent skill section is folded into Setup.
- Error strings in the troubleshooting list checked against `bin/hushtab.js`.
- Container cases pin the client to `hushtab@0.1.0`, the same version as the image.
- 5-hour usage: 23% at start, 26% at the end.

## Review

| Reported | Fixed |
|---|---|
| Client install is unpinned while the image is pinned to `0.1.0`, so versions drift | Yes: `npm i -g hushtab@0.1.0` in both container cases |
| The `settings.local.json` example uses `127.0.0.1`, wrong for the agent-in-a-container case | Yes: a line gives `http://hushtab:8931` for that case |
| `settings.local.json` is ignored in git only when Claude Code creates it | Yes: says to add it to `.gitignore` otherwise |
| `hushtab sites` "only checks the install" overclaims: it checks neither Chrome nor the driver | Yes: reworded |
| The `v0.1.0` raw URLs and the `:0.1.0` image do not exist until the tag is pushed | No: the user step to push the tag is listed in phase 40 |
| The exported token cannot be read back in a new shell | Yes: `docker exec hushtab printenv HUSHTAB_TOKEN` |
| Troubleshooting misses `HUSHTAB_URL is set, so HUSHTAB_TOKEN is needed too` | Yes: added |
| Dev container `runArgs` works only for image or Dockerfile dev containers, after the network exists | Yes: noted |
| The compose link points at the default branch, not the tag | Yes: raw URL at `v0.1.0` |
| `Xvfb ... &` has no wait before Chrome starts | Yes: `sleep 1` |
| The driver pin `1.64.3` is copied by hand in three places | No: maintenance only, and the error message names the required version |
