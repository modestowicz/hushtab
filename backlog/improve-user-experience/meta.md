# Improve user experience

Hushtab is a tool that is meant to be used in these three cases:

1. User wants the llm agent working on their project locally (e.g. Claude Code on local machine) to use locally installed hushtab for search and fetch tasks.
2. User wants the llm agent working on their project locally (e.g. Claude Code on local machine) to use hushtab running in the container (server) for search and fetch tasks. 
3. User wants the llm agent working on their project in the container (e.g. Claude Code in docker container) to use hushtab running in another container (server) for search and fetch tasks. 

Currently, the README.md file is not entirely helpful in explaining and implementing these flows. It should be edited.

The hushtab itself is not 100% compliant with these requirements either:

1. `hushtab install-browser` after installing the package. It installs Chrome with root rights, through sudo. On Linux arm64 it fails. Question is, if we really need this script. Maybe user should just do it beforehand? I assume if hushtab runs locally, Chrome is already installed. If in container, it handles the install either way.
2. npm does not install the skill. The README doesn't explain how to add it to a project.
3. patchright-core is still installed if you want to just use the hushtab in container-server mode.
4. The Docker image is not in any registry, so every user must build it from the repo - not sure if its worth to handle it in some way?

There are probably more gaps, so the project should be analyzed for compliance with those three main use cases explained at the very beginning of this feature description.

## Decisions

- **Three use cases, named in every phase and in the README:**
  - **Local**: agent and Hushtab on the same machine; Hushtab starts its own local server and Chrome.
  - **Local agent, server in a container**: the container publishes its port on `127.0.0.1` only; the agent sets `HUSHTAB_URL=http://127.0.0.1:8931`.
  - **Agent in a container, server in another container**: both on one user-defined Docker network; the agent sets `HUSHTAB_URL=http://hushtab:8931`.
- **`install-browser` is removed.** Local use needs Google Chrome installed beforehand (any OS, any arch Google ships). The image installs its own. A missing Chrome prints a clear error with Google's download link and the `HUSHTAB_URL` alternative. This removes the only `sudo` step.
- **`patchright-core` becomes an optional peer dependency** (`peerDependencies` plus `peerDependenciesMeta.optional`), pinned exactly. npm does not install optional peers. Client-only installs (both container cases) use plain `npm i -g hushtab`. The local case uses `npm i -g hushtab patchright-core@1.64.3`, and Node finds the sibling global package. Without the driver, any command that needs the local browser prints a clear error. `lib/browser.js` stays the only file that loads it. (`optionalDependencies` with `--omit=optional` was tried first: npm ignores `--omit` on global installs.)
- **New `hushtab skill` command** prints `SKILL.md` to stdout. The README adds it to a project with `mkdir -p .claude/skills/hushtab && hushtab skill > .claude/skills/hushtab/SKILL.md` (or `~/.claude/skills/` for all projects). It works the same locally and in a container, whatever the npm prefix.
- **Docker image on GHCR**: a GitHub Actions workflow builds `linux/amd64` and `linux/arm64` on a `v*` tag and pushes `ghcr.io/modestowicz/hushtab:<version>` and `:latest`. It fails when the tag does not match `package.json` `version`. README and compose pull the image; the README pins the version so client and server match.
- `seccomp-chrome.json` and `docker-compose.example.yml` are fetched from the tagged GitHub source (`raw.githubusercontent.com/modestowicz/hushtab/v<version>/...`), so the container cases need no clone. They are not added to the npm package.
- `HUSHTAB_URL` and `HUSHTAB_TOKEN` for Claude Code go into `.claude/settings.local.json` `env` (not committed), so the token stays out of the repo.
- No new npm dependencies. The workflow uses only official `actions/*` and `docker/*` actions, pinned to a major version.

## Host safety check

`git diff main...HEAD` checked after all phases: no new dependencies, no install or build scripts, no new network or file access on the host. `patchright-core` moved from a dependency to an optional peer and dev dependency, and the `sudo` Chrome install (`install-browser`) is gone. The new workflow runs only on GitHub runners.
