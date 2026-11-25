---
status: done
---
# Generic snapshot filters

Make every page's Markdown snapshot smaller in `lib/snapshot-md.js`, without site-specific code. Applies wherever `snapshotToMarkdown` runs (command output and `snapshot --filename`).

## Fixtures

Capture two real YAML snapshots with ads, headed on `DISPLAY=:99`, from an empty temp dir. Use the hiking query, which showed ads on both engines:

- `test/fixtures/ecosia-search.yml`: `hushtab-cli open "https://www.ecosia.org/search?q=best+hiking+trails+near+Krak%C3%B3w"`, wait 3 s, then the raw YAML (check how `--raw snapshot` or `snapshot --filename x.yml` with a `.yml` name gives the daemon's YAML; `--filename` is converted to Markdown by the wrapper, so it may need the client directly).
- `test/fixtures/startpage-search.yml`: the same query on `https://www.startpage.com/do/search?q=…`, after the "Verifying your request…" check passes.

If a capture shows no ad iframe, retry once later; if still none, cut the ad iframe from `local-ecosia-3.jsonl`'s Markdown into a hand-made YAML test instead, and note it.

## Filters

1. **Ads.** Drop the whole subtree of an `iframe` (or other block) whose links all point to ad hosts and that has at least one: `syndicatedsearch.goog`, `googleadservices.com`, `adssettings.google.com`, `doubleclick.net`, and `google.com/aclk` (match the host, and for `google.com` the `/aclk` path). Nothing is printed in its place. Keep the host list as one constant.
2. **Repeated links.** Within one block's children (one rendered line group), when two or more links have the same `url`, keep one: the one whose label is not a display address (contains ` › `, or equals the URL), else the first. The dropped links' refs go too.
3. **Container refs.** Drop the ref of an element that is unnamed, has no `cursor=pointer`, and is not a link, button, form control (`controls`), heading, `img` with a name, `iframe`, or table cell. Its content still renders. Also drop such refs from `descendantRefs` (hidden children of a named link or button). Update the header comment of `snapshot-md.js` ("Further refs on a line belong to…") to match.

## Tests

- `test/snapshot-md.test.js`: update `keeps refs and is at least 30% smaller` to check that every ref of an interactive element (per rule 3) survives, for the old fixtures and the two new ones.
- Ecosia fixture: no `syndicatedsearch.goog` and no `adssettings` in the output; the 10 organic result URLs each appear once as a link; the output is at most 50% of the size before this phase (record both sizes).
- Startpage fixture: no ad hosts in the output; organic result links still there.
- Small inline YAML cases for each rule: an ad iframe dropped, a mixed iframe (ad link plus normal link) kept, a breadcrumb plus title link with the same URL collapsing to the title, a `cursor=pointer` unnamed generic keeping its ref.
- `npm test` and `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js` pass (e2e clicks refs; fix the e2e fixture expectations if they relied on container refs).

## Result

- `filter()` in `lib/snapshot-md.js` runs on the parsed tree before rendering: ad blocks (an `iframe` or block role whose links are all on `adHosts`) are removed, repeated links per rendered line keep one (title over display address), and refs of elements failing `keepsRef` are deleted, which also removes them from `descendantRefs`. Header comment and `skills/hushtab-cli/SKILL.md` updated.
- Fixtures captured with `hushtab-cli --raw snapshot`, 3 s (Ecosia) / 6 s (Startpage) after `open`; both showed the Google ad iframe on the first try. The Cloudflare `__cf_chl_tk` token and the ad click IDs (`gclid`, `ai`, `sig`) in the ad URLs are replaced with `redacted`.
- Markdown sizes in characters (YAML after redaction: Ecosia 35,335, Startpage 63,764):

  | Fixture | Before | Ads | + repeated links | + container refs |
  |---|---|---|---|---|
  | `ecosia-search.yml` | 22,041 | 9,657 | 8,060 | 7,168 (33%) |
  | `startpage-search.yml` | 44,089 | 21,441 | 17,954 | 17,252 (39%) |

- Startpage also shows an admarketplace.net ad ("Przewodnik po Krakowie…"), not on the host list, so it stays.
- Old test expectations changed only where unnamed, non-clickable containers (`generic`, `paragraph`, `list`, `listitem`, `row`, `table`) lost their refs. The e2e page's drag source and drop target were such containers: they now have `cursor:pointer`. Real pages with plain-`div` drop targets lose those refs too; the agent can still drop on a ref inside or use `run-code`.
- `npm test`: 48 pass. `HUSHTAB_E2E=1 DISPLAY=:99 node --test test/e2e/commands.test.js`: pass.
- Unnamed `tab`, `menuitem`, `menuitemcheckbox`, `menuitemradio` and `treeitem` keep their refs too (from the review). The fixture test checks refs against its own copy of rule 3.
- Usage: 4% to 7% of the 5-hour window.

## Review

| Reported | Fixed |
|---|---|
| Unnamed `tab`, `menuitem`, `menuitemcheckbox`, `menuitemradio`, `treeitem` lose refs | Yes: added to `keepsRef` |
| Unnamed landmarks, dialogs, lists, tables lose refs, so `snapshot <ref>` cannot print just them | No: dropping refs of unnamed, non-clickable containers is the planned rule 3 (user's choice) |
| e2e fixture got `cursor:pointer` instead of handling plain-div drag targets | No: planned consequence of rule 3; the fixture change is what the plan asked for, and the limit is noted in Result |
| Ad filter drops a whole block, controls included, when all its links are ads | No: rule 1 as planned; no such block in the fixtures, the limit is marked with a `shortcut:` comment |
| Repeated-link filter misses Startpage's per-link `/clev` redirects | No: wrong reading; Startpage organic links are direct and each prints once (checked on the fixture) |
| `plainText` and `descendantRefs` ignore dropped links | Yes: both skip dropped links; test added |
| Fixture test reuses `keepsRef` from the code under test; ad regex unanchored at host end | Yes: the test has its own rule-3 predicate, regex anchored |
| Fixtures hold ad click IDs (`gclid`, `ai`, `sig`) | Yes: redacted, sizes remeasured |
| Two `## Result` headings in the phase file | Yes: the plan's placeholder removed |
| `filter()` walks link subtrees once per ancestor block; redundant `iframe` check | Partly: redundant check removed; the walk is not a measured cost (tests run in ms) |
