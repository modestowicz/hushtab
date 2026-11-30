---
status: done
---
# Image search benchmark

Measure what `hushtab images` costs an agent, against Claude Code's own web tools, as the README does for search and page reading.

- New `bench/image-search.js`, built on `bench/claude.js` like `bench/web-search.js`.
- Task per query: find an image of the subject and answer with its direct image URL. 3 queries, 1 run each.
- Modes: `web` (WebSearch and WebFetch), `images` (`hushtab images`, plus a shell download to view a thumbnail).
- Score: the answer's URL is an image (fetched, `content-type: image/*`).
- Measured: time, tool calls, total tokens, cost, 5-hour plan usage.
- README: a `### Measured: image search` section with the table and notes. `bench/README.md`: the new script.

## Result

- `bench/image-search.js`: modes `web` (WebSearch, WebFetch) and `images` (`Bash(hushtab:*)`, `Bash(curl:*)`, `Read`, with the skill). 3 queries: a red fox in snow, the Eiffel Tower at night, a Raspberry Pi 5 board. The scorer takes `{"image": url}` from the answer (`claude.findJson`) and asks for its first KB with `curl`: correct when it serves `image/*`.
- `test/bench.test.js`: the scorer's offline cases (no JSON, a `data:` URL, a wrong key, an object without `image` before the right one).
- Runs on 2026-11-30 (gitignored): `web` from `bench/results/2026-11-30T15-15-49-285Z/`, `images` from `bench/results/2026-11-30T15-20-32-837Z/`. Means per search:

  | | web | images |
  |---|---|---|
  | Time | 30.6 s | 11.1 s |
  | Tool calls | 4 | 3 |
  | Image URL | 3 of 3 | 3 of 3 |
  | Total tokens | 165.4k | 55.0k |
  | Of them, Haiku | 107.8k | none |
  | Cost for 3 | $0.416 (Opus $0.350, Haiku $0.065) | $0.344 |
  | 5-hour usage | +4 pp | +3 pp |

- `web` searched, fetched 1-3 pages (Wikimedia Commons; once a dead `beta.eol.org` link), then fetched the image file; it saw only Haiku's description of it. `images` ran `hushtab images`, downloaded one 200 px thumbnail, `Read` it, and answered with the full image URL.
- The first run's `images` prompt said "download it": the agent downloaded the full image in 2 of 3 searches, and `images` cost $0.418, as much as `web` (63.3k tokens). The prompt now says "download its thumbnail", as SKILL.md does, and the `images` mode was run again. The README reports the second run and names the first.
- Agent friction in the streams: `mkdir -p img && cd img && curl ...` was denied (the allow rule needs the command to start with `curl`); `file` is not installed in the container.
- `README.md`: `### Measured: image search`. `bench/README.md`: the new benchmark, "Four benchmarks".
- `npm test`: 71 pass. Both runs used 11 points of the 5-hour window (8 + 3); the phase used 19 (38% to 57%).

## Review

| Reported | Fixed |
|---|---|
| `findObject` copies `claude.findJson` and returns the first object even without `image` | Yes: uses `claude.findJson` with an `image` check; test added |
| The `images` prompt says "download it", against the plan and SKILL.md, so the agent downloaded full images | Yes: says "download its thumbnail"; `images` mode run again |
| Code comment says the skill downloads into the cwd; the skill uses `/tmp` | Yes: comment fixed |
| A server that ignores Range makes `curl` time out and a valid image score wrong | Yes: the content type is used even when `curl` fails |
| "Correct" checks only the content type, not the subject | No: the README row says "Answer is an image URL" |
| No test for the correct path | No: it needs the network |
| Usage "about 7 points, 38% to 45%" disagrees with the probes (8 pp) | Yes: per-mode probe numbers used (4 + 3 for a full run); phase usage updated |
| "about 105k" Haiku is input only | Yes: 107.8k, input and output |
| "Wikimedia Commons each time" and "up to 4 pages" are wrong | Yes: 1-3 pages, one dead `beta.eol.org` link, then the image file |
| "2048 px" comes from a file name | Yes: removed; the second run used thumbnails |
| Cost explanation (Haiku tokens, "15k-token skill") is wrong | Yes: the skill claim is removed; README gives the Opus/Haiku split and the cost of full-size images |
