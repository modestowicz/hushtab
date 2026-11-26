---
status: done
---
# Snapshot streamlining

Fewer tokens on every page, before any site file applies. All in the CLI.

## Main-first view

- When the tree has exactly one `main` with content, print `main`, any `dialog` or `alertdialog` outside it, and one last line: `(not shown: [banner] e2 [navigation "Primary"] e5 [contentinfo] e90; \`snapshot <ref>\` shows one, \`snapshot --full\` the whole page)`.
- No `main`, or more than one: the whole page, as today.
- `snapshot <ref>` prints that subtree without the main-first cut. The server needs no change: the client cuts the full tree.

## Cookie consent

- After `open`, `search`, `run` and `click`, look for a button whose name matches the reject list. It must be inside a `dialog`, `alertdialog`, `region`, `banner` or `iframe`, or in the last top-level block. If found, click it, settle, and take the snapshot again. One output line: `(cookie banner rejected: "Reject all")`.
- Reject list (whole-name match, case-insensitive): English `Reject all`, `Reject`, `Decline`, `Decline all`, `Deny`, `Only necessary`, `Necessary only`, `Use necessary cookies only`, `Refuse all`; Polish `Odrzuć wszystkie`, `Odrzuć`; German `Alle ablehnen`, `Ablehnen`; French `Tout refuser`, `Refuser`; Spanish `Rechazar todo`, `Rechazar`. One array in `lib/consent.js`.
- At most one click per command, so a misdetection cannot loop.
- No reject button: the dialog stays, so the agent can deal with it.

## Checks

- Unit tests: main-first on `article`, `form` and `table` fixtures; consent detection on a fixture tree with a CMP dialog, and none on a page with a normal "Decline invitation" button outside any of those containers.
- E2E: a fixture page with a consent dialog gets it rejected on `open`.
- Record the fixture sizes against the phase 10 baseline in `## Result`.

## Result

### Changes

- `lib/snapshot-md.js`: `snapshotToMarkdown(tree, { main: true })` applies the main-first cut (`mainFirst`) when no site view renders the page. It keeps the one `main` and every `dialog`/`alertdialog` outside it, in page order. It lists the top-most landmarks left out (`banner`, `navigation`, `contentinfo`, `complementary`, `search`, `region`, `form`) with their refs, taken before the ref pruning, so unnamed landmarks keep them. A landmark that holds `main` or a dialog is walked into, not listed; so is any other wrapper, so a `nav` inside a header `div` is listed too. With no landmark outside, the note says `the page outside main`. The whole page is printed instead when there is no `main`, or more than one (also inside a dialog or `main`). It is also printed when the page has more text outside the landmarks than inside `main`, or when `main` is empty after the filters.
- `lib/consent.js`: `findReject(tree)` and the `rejectNames` list. It searches the raw tree for a `button` whose squashed name matches a list entry (whole name, case-insensitive). The button must be inside a `dialog`, `alertdialog`, `region`, `banner` or `iframe`, or in the last top-level block (the last child of the page's top-level wrapper). The container must mention cookies or consent (`cookieWords`: cookie, ciastecz, consent, zgoda, privacy, prywatność, Datenschutz, Einwilligung, confidentialité, consentement, privacidad, consentimiento), so a "Decline" in a confirmation dialog is never clicked. An `ariaHidden` subtree is skipped. The last block counts only when the page has more than one top-level block and the last one holds no `main`. After `click`, a banner that holds the clicked ref is left alone: it was the agent's own choice.
- `bin/hushtab.js`: after `open`, `search` and `click`, a found reject button is clicked once and the click's page is printed, with the line `(cookie banner rejected: "Reject all")` before `### Page`. A failed reject click keeps the page from before it. `run` gets the same check in phase 40, when the command exists. Every page view uses main-first, except `--full`, `find` and `snapshot <ref>` (it renders the subtree from the full tree).
- Usage text: `--full prints the whole page, without site views`.

### Fixture sizes (characters)

| Fixture | Baseline generic (phase 10) | Generic now | Main-first | Ecosia view |
|---|---|---|---|---|
| `article` | 69022 | 69022 | 65884 | — |
| `ecosia-search` | 7168 | 7168 | 5520 | 3117 (baseline 3117) |
| `form` | 614 | 614 | 614 (no `main`) | — |
| `table` | 100952 | 100952 | 97989 | — |

On Wikipedia, main-first saves about 5%: the header, the Contents sidebar and the footer are small next to the article. The Ecosia results page without its site view saves 23%.

### Checks

- `npm test`: 51 pass, 2 skipped (e2e). New: main-first on `article`, `table` and `form`, dialogs kept, two or empty `main`; consent on a CMP dialog, iframe, region, Polish/German/French names and the last block; no click for "Decline invitation", a "Decline" in a form inside `main`, `main` as the last block, a confirmation `alertdialog`, a tree that is only `main`, a last block holding `main`, a click inside the banner, or a hidden banner. The review cases for main-first: `main` with only an ad, more text outside `main`, a landmark inside a wrapper.
- `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/browser.test.js`: 2 pass. The CLI test opens a fixture page with a cookie dialog: it prints `(cookie banner rejected: "Reject all")` and the page after the click, without the dialog.
- 5-hour usage: 20% at start, 27% after the review fixes.

## Review

| Reported | Fixed |
|---|---|
| The last-block fallback could cover the whole page: a tree that is only `main`, or a last wrapper that holds `main` | Yes: it needs more than one top-level block and a last block without `main`, plus the cookie wording below; tests added |
| "Decline", "Reject", "Deny" in any dialog or region: a confirmation `alertdialog` or an OAuth dialog would be confirmed | Yes: the container must mention cookies or consent (`cookieWords`, several languages); test added |
| After `click`, the check could override the agent's own choice in the banner ("Accept all", then "Reject all") | Yes: a banner that holds the clicked ref is skipped. A new settings dialog opened by the click can still be rejected; it is the same banner case the spec asks for |
| The "main has text" check ran before the ad filter: a `main` with only ads printed only the note | Yes: the cut is rendered first and an empty result falls back to the whole page; test added |
| Content outside `main` that is not a landmark was dropped unmentioned, and landmarks inside wrappers were not listed | Yes: wrappers are walked, so nested landmarks are listed; more text outside the landmarks than in `main` prints the whole page; tests added |
| `findReject` ignored `ariaHidden`: a closed banner left in the DOM would be clicked on every command | Yes: hidden subtrees are skipped; test added |
