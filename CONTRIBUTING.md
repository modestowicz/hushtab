# Contributing

## Development

```bash
npm test                                         # unit tests
HUSHTAB_E2E=1 node --test test/e2e               # against real Chrome (needs a display)
HUSHTAB_E2E=1 HUSHTAB_URL=http://127.0.0.1:8931 HUSHTAB_TOKEN=... HUSHTAB_E2E_HOST=host.docker.internal \
  node --test --test-name-pattern 'hushtab CLI' test/e2e/browser.test.js   # against a server in a container
docker build -t hushtab .                        # the server image
```

The benchmarks and how to run them are in [`bench/README.md`](bench/README.md).

## Releases

A release is one version for both the npm package and the server image. The image contains the package's `bin`, `lib` and `sites`, so most code changes change the image too. Do not tag every commit. Tag only when you publish a new version.

1. Replace the old version with the new one in `README.md` and `docker-compose.example.yml`, then commit. `grep -rn 0.1.0 README.md docker-compose.example.yml` finds every place that pins the version.
2. Run `npm version <x.y.z>`. It sets the version in `package.json` and `package-lock.json`, commits, and creates the tag `v<x.y.z>`.
3. Run `npm publish --dry-run` and check the tarball contents: `LICENSE`, `README.md`, `package.json` and the folders in `files` of `package.json`, nothing else. Then run `npm publish`. Its `prepublishOnly` script runs the unit tests first. Check that `npm view hushtab dist-tags` shows the new version as `latest`; the registry can take a minute to show it.
4. Run `git push origin main --follow-tags`. The tag starts the `docker` workflow.
5. Check the run at https://github.com/modestowicz/hushtab/actions, then run `docker logout ghcr.io && docker pull ghcr.io/modestowicz/hushtab:<x.y.z>`.

The README's install commands and download links point to the new version once step 4 is done.

## The image workflow

`.github/workflows/docker.yml` builds the image for amd64 and arm64:

- A pushed tag `v<x.y.z>` pushes `ghcr.io/modestowicz/hushtab:<x.y.z>` and `:latest`. The run fails if the tag differs from the version in `package.json`. A tag with a suffix, such as `v0.2.0-rc.1`, starts no run.
- **Run workflow** on the Actions page builds from any branch and pushes nothing. Use it to check a change to the `Dockerfile` or the workflow before a release.
- GitHub runs a workflow only when its file is on `main`. Push a new workflow to `main` before you push a tag.
- The workflow logs in to GHCR with `GITHUB_TOKEN`. The repository's **Settings → Actions → General → Workflow permissions** must allow it to write packages.
- The package is public because it is linked to the public repository by the image's `org.opencontainers.image.source` label.

To update the actions (`actions/checkout`, `docker/*-action`), change their major versions in the workflow. Check the change with **Run workflow** on a branch before you merge it.
