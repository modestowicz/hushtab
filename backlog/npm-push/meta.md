# NPM push

Prepare the package to be pushed to npm registry:
- do an audit on potential leaks of my private data
- do an audit on package safety
- do an audit on package conformance to the NPM rules
- prepare a package config
- create a list (as a phase result) on what should be done on my side to finalize the push.
## Decisions

- License: MIT. Add a `LICENSE` file and `"license": "MIT"`.
- Author: name only, `"author": "Marcin Modestowicz"`, no email.
- Source goes to a public GitHub repository. Its URL is not known yet: package.json uses `OWNER` as the GitHub owner placeholder, and the publish checklist tells the user to replace it. The git history becomes public too, so the privacy audit covers commit metadata.
- Package name: `hushtab`, unscoped. Name availability is not checked from here (no registry queries with project details): it is a checklist item.
- No new dependencies and no `npx` tools from the registry: audits use `npm pack`, `npm publish --dry-run`, `npm audit` and grep.

WARNING: `package.json` adds `"prepublishOnly": "npm test"`, so `npm publish` on the Mac runs the unit tests on the host. The new tests in `test/server.test.js` create files and symlinks only under `os.tmpdir()` temp folders and listen only on `127.0.0.1` (random port). No new dependency, install script or outside network access was added. With `HUSHTAB_E2E` exported, the e2e tests also start Google Chrome on the host.
