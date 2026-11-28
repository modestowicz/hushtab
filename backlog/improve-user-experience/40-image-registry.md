---
status: done
---
# Image on GHCR

Publish the server image so the container cases need no clone and no build.

- `.github/workflows/docker.yml`: on `push` of tags `v*`, plus `workflow_dispatch`. Permissions `contents: read`, `packages: write`. Steps: `actions/checkout@v4`; fail if `${GITHUB_REF_NAME#v}` differs from `package.json` `version`; `docker/setup-qemu-action@v3`, `docker/setup-buildx-action@v3`, `docker/login-action@v3` to `ghcr.io` with `GITHUB_TOKEN`; `docker/build-push-action@v6` with `platforms: linux/amd64,linux/arm64`, tags `ghcr.io/modestowicz/hushtab:<version>` and `:latest`, `org.opencontainers.image.source` label (links the package to the repo).
- `Dockerfile`: add `LABEL org.opencontainers.image.source=https://github.com/modestowicz/hushtab`. No other change.
- `docker-compose.example.yml`: `hushtab` service uses `image: ghcr.io/modestowicz/hushtab:0.1.0` (comment: or `build: .` from a clone). The `agent` service comment: install the client with `npm i -g hushtab`. The `seccomp` path comment: download `seccomp-chrome.json` next to the compose file.
- Cannot run the workflow from here: check it with `actionlint` only if already available, else by reading. The image cannot be built here (no Docker in the container): ask the user to run `docker build .` on the Mac.
- User steps, listed in the Result: push the tag, then on GitHub set the `hushtab` package visibility to public once (GHCR packages start private).

## Result

- `.github/workflows/docker.yml`: runs on release tags (`v[0-9]+.[0-9]+.[0-9]+`) and `workflow_dispatch`, with `contents: read` and `packages: write`. It reads the version from `package.json`, fails a tag run when the tag differs from it, and builds `linux/amd64` and `linux/arm64` with QEMU and Buildx. It pushes `ghcr.io/modestowicz/hushtab:<version>` and `:latest` with the `org.opencontainers.image.source` label. A manual run builds from a branch: it skips the tag check and pushes nothing, so it only checks that the image builds. The build uses the GitHub Actions cache, and one concurrency group keeps two tag runs from racing for `:latest`.
- `Dockerfile`: `LABEL org.opencontainers.image.source=https://github.com/modestowicz/hushtab`.
- `docker-compose.example.yml`: the `hushtab` service uses `ghcr.io/modestowicz/hushtab:0.1.0` (or `build: .` from a clone). The comments say to install the client with `npm i -g hushtab` and to download `seccomp-chrome.json` next to the compose file and run compose from there.
- Checked by reading and with a YAML parse: `actionlint` is not installed here. The image cannot be built here (no Docker).
- 5-hour usage: 20% at start, 23% at the end.

User steps:

1. Run `docker build .` on the Mac to confirm the Dockerfile still builds.
2. Push the tag: `git tag v0.1.0 && git push origin v0.1.0`.
3. On GitHub, set the `hushtab` package visibility to public once (GHCR packages start private).

## Review

| Reported | Fixed |
|---|---|
| A manual run pushes `:<version>` and `:latest` from any branch, overwriting the released tag | Yes: a manual run builds without pushing |
| Any `v*` tag, including a prerelease, moves `:latest` | Yes: the trigger matches only `v<major>.<minor>.<patch>` |
| The source label is set in both the Dockerfile and the workflow | No: the phase asks for both |
| The arm64 build under QEMU has no cache | Yes: `cache-from`/`cache-to` `type=gha` |
| No `concurrency` group: two tag runs can race for `:latest` | Yes: one `docker-image` group, not cancelled |
| Compose may resolve the seccomp path from the working directory, not the compose file's folder | Yes: the comment says to put the file next to the compose file and run compose from there, which is right either way |
| README still says `docker build` | No: phase 50 |
| `0.1.0` hard-coded in the compose file | No: the phase pins the version; phase 50 adds the version-match note |
| The Chrome `.deb` is "current", so builds are not reproducible | No: unchanged line, out of scope |
