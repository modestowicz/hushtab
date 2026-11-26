---
status: done
---
# Token check

Compare the output size of every fixture against the phase 10 baseline: generic view, main-first view, Ecosia via its site file. Also do one live `hushtab search` and one live `hushtab open` of an article page, with and without `--full`. Put a table in `## Result`. A fixture that got larger without a reason found in this phase is a finding to fix here or to list in `meta.md`.

## Result

### Fixtures (characters, at commit `58375c9`)

| Fixture | Baseline generic (phase 10) | Generic now | Main-first | Ecosia site file |
|---|---|---|---|---|
| `article` | 69022 | 69022 | 65884 (−4.5%) | — |
| `ecosia-search` | 7168 | 7168 | 5520 (−23.0%) | 3150 (baseline JS parser 3117, +1.1%) |
| `form` | 614 | 614 | 614 (no `main`) | — |
| `table` | 100952 | 100952 | 97989 (−2.9%) | — |

No fixture got larger. The only growth is the Ecosia site file over the old JS parser, +1.1%, with the reason found in phase 40: no `1.` numbering is saved, but the source label and the heading ref after each title are printed. It is within the 5% limit.

### Live (characters, with the page header)

| Command | Default view | `--full` |
|---|---|---|
| `hushtab search best hiking trails near Krakow` | 3367 (Ecosia view, 10 results) | 8358 |
| `hushtab open https://en.wikipedia.org/wiki/Kraków` | 390706 (main-first) | 393212 |

- `search` takes the rest of the line as the query, so `search … --full` searches for "… --full". The `--full` column is `snapshot --full` right after the command.
- Wikipedia's `main` holds the article, the Contents sidebar and the language and tool menus, so main-first leaves out only the `banner` and `contentinfo` (−0.6% here, −4.5% on the fixture). The Kraków article is long: 747 lines, 3089 refs. A user site file with a Keep/Drop for Wikipedia (for example dropping the references list) is the way to shrink it further; no change in this phase.

### Findings

None: no output grew without a known reason.

## Review

| Reported | Fixed |
|---|---|
| Nothing reported (the diff is this file only; percentages checked against the counts) | No: nothing to fix |

5-hour usage: 53% at start, 54% at the end.
