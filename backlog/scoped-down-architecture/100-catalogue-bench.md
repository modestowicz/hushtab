---
status: done
---
# Catalogue benchmark

A benchmark for Hushtab's main use: the same data read from many similar pages of one site. Built on `bench/claude.js` like `bench/web-fetch.js`. No results are committed. Do not run the benchmark in this phase, except the single-page checks below.

## Catalogues and pages

5 plant pages per catalogue, `TASKS` labelled `ncsu 1`..`ncsu 5` and `gardenia 1`..`gardenia 5` (labels only in `summary.json`, `report.md` and the console, not URLs or answers).

- NCSU Plant Toolbox, `https://plants.ces.ncsu.edu/plants/<slug>/`. The facts are in the "Cultural Conditions" and "Attributes" list items (Light, USDA Plant Hardiness Zone, Height).
- Gardenia.net, `https://www.gardenia.net/plant/<slug>`. The facts are in the "Requirements" table (Hardiness, Exposure, Height). Slugs are not guessable (`lavandula-angustifolia-hidcote-lavender`): take them from the site or a search.

Pick common garden plants whose pages exist on the site, for example lavender, hosta, coneflower, hydrangea, boxwood. Before adding a page, check that `hushtab open` reads all 3 fields from it, and record the expected values. Also record what `curl` with a Chrome User-Agent gets for one page of each catalogue (on 2026-11-26: NCSU 200, Gardenia 403).

## Question and score

The same question on every page:

```
Open this page: <url>
<mode line>
Answer from the page only. For this plant, give its USDA hardiness zones, its light or sun exposure, and its height.
Reply with only a JSON object {"hardiness": "...", "light": "...", "height": "..."}, no other text.
```

Each task has one regex list per field (for example hardiness `/5\D+9/`, light `/full sun/i`, height `/1\D+2/` or the cm values). Lenient enough for different wording of the same value, strict enough that a guess from general knowledge for a different variety fails where the pages differ.

Score per run: `fields`, the fields whose value matches all its regexes (0 to 3). The answer is parsed like web-fetch's `findAnswer` (fenced block or first `{...}`); an answer that does not parse is failed with `answer not JSON`, as in web-fetch. Report row: "Mean fields correct (of 3)", per-run column "Fields". Per mode and catalogue is not needed: the per-run table shows the catalogue in the label.

## Modes

| Mode | Tools | Prompt line | Site files |
|---|---|---|---|
| `webfetch` | `WebFetch`, allowed `WebFetch` | Use the WebFetch tool. | none |
| `open` | `Bash`, allowed only `Bash(hushtab:*)`, skill appended | Use hushtab to read the page. | none |
| `open-site` | same as `open` | same as `open` | `bench/sites/*.md` installed |

`open-site` uses the same prompt as `open`: the site file applies automatically through its `match`, which is the point.

## Site files

`bench/sites/bench-ncsu-plant.md` and `bench/sites/bench-gardenia-plant.md`, each with a `match` for the catalogue's plant pages and a `## Keep` (and `## Drop` if needed) for the plant's name and its facts block. Generic: a person reading any plant on the site would want that view; not narrowed to the 3 fields. Tune them on the chosen pages until the Keep view holds all 3 fields on all 5 pages, and keep it as small as that allows. A draft Gardenia file with `[heading]` and `[table]` cut one page from 53 KB to 10.6 KB; the headings are mostly not needed.

Installing them, in `bench/catalogue.js` (not in `bench/claude.js`, the other benchmarks do not need it):

- Hushtab reads user site files from `~/.config/hushtab/sites/`. Before the `open-site` runs, copy the files there. If a file with the same name already exists, stop with an error and change nothing.
- Remove them after the `open-site` runs, also when a run throws, and on `SIGINT`/`SIGTERM`.
- The `open` and `webfetch` modes run without them: check before each of those modes that none of the bench files is in the folder.

`bench/claude.js` may need a hook for this (for example `before`/`after` per mode in the mode config). Add only what is needed, and keep `web-search.js` and `web-fetch.js` output unchanged.

## CLI and session

Same as web-fetch: `--modes webfetch,open,open-site`, `--repeats 1`, Opus, `--permission-mode dontAsk`, empty temp cwd, `--no-session-persistence`, `HUSHTAB_URL`/`HUSHTAB_TOKEN` removed, `hushtab close` after each hushtab run.

## Tests

In `test/bench.test.js`, without a real session: the scorer on an answer with 3, 1 and 0 matching fields, an answer that is not JSON, and a fenced answer; the site file install refuses when a file of the same name exists, and removes the files afterwards (with a temp folder in place of `~/.config/hushtab/sites/`); both site files parse with `lib/sites.js`.

## Docs

`bench/README.md`: a "Catalogue" section with the modes, catalogues, question, scoring, site files and their install, run commands, and the plan usage of one run (filled in by phase 110; 30 sessions, so expect about 15 points of the 5-hour window).

## Result

- `bench/catalogue.js`: 10 tasks, 3 modes, the scorer (`fields`, 0 to 3) and the site file install. Not run, except the single-page checks.
- `bench/claude.js`: `ModeConfig` takes optional `before`/`after` hooks; `before` runs after the first usage probe and outside the `try`, so a refused install leaves nothing for `after` to remove. `findJson` moved here from `web-fetch.js` (its `findAnswer` now calls it); the output of `web-search.js` and `web-fetch.js` is unchanged.
- `bench/sites/bench-ncsu-plant.md` (Keep `[heading]`, `[list]`) and `bench/sites/bench-gardenia-plant.md` (Keep `[table]`; the page title already names the plant, so no headings).
- Tests in `test/bench.test.js` (scorer, install and removal with a temp folder, site files parse and match all 5 pages each); `npm test` passes, 60 tests.
- `bench/README.md`: "Catalogue" section.

Pages, checked on 2026-11-26 with `hushtab open` (all 3 fields in the output, with and without the site file). `curl` with a Chrome User-Agent: NCSU 200, Gardenia 403.

| Task | Page | Hardiness | Light | Height | `open` bytes | `open-site` bytes |
|---|---|---|---|---|---|---|
| ncsu 1 | `lavandula-angustifolia` | 5a-9b | Full sun, Partial Shade | 1 ft - 2 ft | 18,374 | 5,185 |
| ncsu 2 | `hosta` | 3a-9b | Dappled, Deep shade, Partial Shade | 4 in - 2 ft 6 in | 39,031 | 8,615 |
| ncsu 3 | `echinacea-purpurea` | 3a-8b | Full sun, Partial Shade | 3 ft - 4 ft | 41,378 | 7,551 |
| ncsu 4 | `hydrangea-macrophylla` | 6a-11b | Dappled, Deep shade, Partial Shade | 3 ft - 6 ft | 42,603 | 7,772 |
| ncsu 5 | `buxus-sempervirens` | 5a-8b | Full sun, Partial Shade | 5 ft - 20 ft | 15,070 | 5,678 |
| gardenia 1 | `lavandula-angustifolia-hidcote-lavender` | 5 - 9 | Full Sun | 1' - 2' | 53,661 | 3,222 |
| gardenia 2 | `hosta-francee-plantain-lily` | 3 - 9 | Partial Sun, Shade | 1' - 2' | 27,825 | 2,746 |
| gardenia 3 | `echinacea-purpurea-magnus-coneflower` | 3 - 8 | Full Sun | 2' - 3' | 34,391 | 2,867 |
| gardenia 4 | `hydrangea-macrophylla-endless-summer` | 4 - 9 | Partial Sun | 3' - 5' | 48,174 | 2,519 |
| gardenia 5 | `buxus-sempervirens-suffruticosa-boxwood` | 5 - 8 | Full Sun, Partial Sun, Shade | 2' - 3' | 25,633 | 3,051 |

The NCSU facts are unnamed lists, and the navigation and footer links are lists too, so the NCSU view also keeps the 6 nav links and the footer list (about 1 KB). Dropping `[link]` would cut that, but also the common names, and leaves empty `- ;` lines.

## Review

| Reported | Fixed |
|---|---|
| Scorer failed a reply with a null or missing field as `answer not JSON` | Yes: an object with any of the 3 fields is scored, a missing or null field scores 0 |
| `zones()` matched `lo` and `hi` anywhere ("5-8 (heat zone 9)") | Yes: only zone numbers, separators, `to` and `through` between them |
| `range()` had an unbounded gap and matched feet only | Yes: at most 8 characters between the numbers; inches (x12) and cm (x30, as Gardenia gives them) match too |
| SIGINT leaves the detached `claude` session running | No: `bench/claude.js` spawns every session detached on purpose (timeouts kill its group), the same in the other benchmarks; an aborted run's results are discarded anyway |
| A failed copy left the copied file behind | Yes: `installed` is set before the copies |
| `before()` ran after the paid usage probe | Yes: it runs first; the probe moved into the `try` |
| A user site file matching the catalogue pages would change the `open` mode or win over the bench file | Yes: `checkNoSites` and `installSites` also refuse other user site files that match a task page |
| The shared browser profile gives `open-site` the Cloudflare cookie from `open` | No: a design point, not a bug; the user's real use has the same warm profile. Noted for phase 110 |
| Test nits: `os` required mid-file, inline `require` for `matchUrl` | Yes |
