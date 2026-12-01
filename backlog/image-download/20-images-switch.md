---
status: done
---
# --images switch

Image URLs and sizes in page output, with `--images` or with a site file's `images: on`.

## CLI arguments

`bin/hushtab.js`: `--images` in the `flags` of `open`, `snapshot`, `find`, `click`, `fill`, `select`, `press`, `back` and `run`. Not on `search` and `images`. Update `usage`: one line under the commands, `--images  with open, snapshot, find, click, fill, select, press, back, run: image URLs and sizes`.

## Site files

`lib/sites.js`: the frontmatter takes `images: on` besides `match:`; any other value is a parse error (`images takes only on`). `Site` gets `images?: boolean`. Update the frontmatter error message to name both keys.

## Rendering

`lib/snapshot-md.js`:

- `snapshotToMarkdown` and `keepView` take an optional `images` option: a map ref → `{ url, width?, height? }`.
- A function `imageRefs(tree, site?)` returns the refs of the `img` nodes that the same call would render, in page order: the Keep view's kept, not dropped nodes when `site` is given, else the main region the default render prints. It reuses the selection code of those functions; no second copy of the filters.
- With the map, an `img` node with an entry renders as `![name](url) WxH ref`; `name` is the node name (the tree has no unnamed images, see phase 10). No `WxH` when the size is unknown. An `img` node without an entry renders as today.
- A link or button whose label hides its children: after its own text and refs, each hidden `img` descendant with an entry follows on the same line as `![name](url) WxH`, without the ref (the link already lists it).

## Flow

`render()` in `bin/hushtab.js`: images are on when `--images` is set, or when the view used is a site file with `images: on`. After the final tree is known (after any polling), it collects `imageRefs`, calls `imageinfo` with at most the first 200, and renders with the map. No refs, no call. `find` filters the lines after this, as now. A failed `imageinfo` call (an older server answers 400) prints `hushtab: image URLs left out: <error>` on stderr and renders without them, as `thumbs` does.

## Tests

- `test/snapshot-md.test.js`: an image with a map entry, one without a size, a link around an image, and output without the map unchanged.
- `test/sites.test.js`: `images: on` parses; `images: yes` fails with its line.
- `test/cli.test.js`: `--images` is accepted by `open` and `run`, refused by `search`; in `find` and `fill` it is a flag, not text.
- Live: one shop page and one Wikipedia article with `open --images`; record URLs and sizes in the result. Check that output without `--images` is byte-for-byte the same as on `main` for the same tree.

## Result

- `bin/hushtab.js`: `--images` on `open`, `snapshot`, `find`, `click`, `fill`, `select`, `press`, `back`, `run`, and the usage line. On `search` and `images` it is not a flag: like other dashed words there, it stays part of the query. `render()` turns images on with `--images` or when the view used is a site file with `images: on`. Each render collects the refs of the images it prints; after polling, the CLI calls `imageinfo` with the first 200 (deduplicated; a note on stderr when there are more) and renders again with the map. A failed call prints `hushtab: image URLs left out: <error>` on stderr.
- `lib/sites.js`: frontmatter `images: on`; any other value fails with `images takes only on`. The frontmatter error names both keys.
- `lib/snapshot-md.js`: `snapshotToMarkdown` and `keepView` take `images` (the map) and `found` (an array that gets the refs of the images printed, in page order). **Deviation:** no separate `imageRefs(tree, site?)`. The renderer itself records each image it prints, so the refs match the output in every view (`snapshot <ref>`, `--full`, `find`, main only, Keep view, and the fallback to the whole page), with no copy of the selection code. The state lives in a module variable set per call (rendering is synchronous).
- Image lines: `![name](url) WxH ref`; no `WxH` without a size; an image without an entry renders as before. A link or button whose label hides images: `[Trail shoe](/p/1) e4 e5 ![Trail shoe photo](url) 330x220`. A link whose label is its inline content keeps the image inside: `[![alt](url) WxH e7](/p) e6`.
- **Fix to phase 10, found live:** Wikipedia images (`src` plus `srcset` with only a `2x` candidate) had no size, since the loaded 1x image is not the chosen URL. `src` now counts as the 1x candidate when no `srcset` candidate is `1x` (as the HTML spec says), and when the loaded image is any candidate of the set, the size is its natural size times the chosen density. The `<picture>` x-candidate case now has a size too (600x200). New e2e case `Double`.
- Tests: `test/snapshot-md.test.js` (map entry with and without size, link and button around images, found refs, output without the map), `test/sites.test.js` (`images: on`, `images: yes` with its line, Keep view finds only its images), `test/cli.test.js` (`--images` parsing). 74 unit tests and the e2e tests pass with Google Chrome.
- Live, with Google Chrome:
  - Wikipedia "Bicycle", `open --images`: 32 images, all with URL and size, e.g. `![A car drives past 4 wind turbines in a field, with more on the horizon](https://thumb.wikimedia.org/…/500px-El-v-01_ubt.jpeg?…) 500x208`, icons at `40x40`. Output 218,901 vs 212,738 characters without the switch.
  - IKEA UK tables and chairs: 89 images, 39 with size, e.g. `![An acacia/black SKOGSTA table](https://www.ikea.com/ext/ingkadam/m/4a12099bb03c48b0/original/PH195944.JPG?f=sg) 1600x2129`. The 50 without size are lazy images not loaded yet and without `width`/`height` attributes; product images use a small `?f=xxs` `src` without `srcset`. `find NÄSINGE --images` and `snapshot <ref> --images` print the URLs too.
  - Allbirds men's collection showed no product images in the tree (cause not checked; likely empty alt, the known limit).
  - `snapshot` without `--images` on the same tab is byte-for-byte the same as `main`'s CLI, on Wikipedia and on IKEA.

## Review

| Reported | Fixed |
|---|---|
| `src` counted as the 1x candidate gives a wrong size when a `srcset` also lists its own 1x (a small thumbnail `src`) | Yes: `src` counts only when no candidate is `1x`, as the HTML spec picks it. A page whose `src` is not really the 1x image breaks its own markup |
| Images past the 200th print without URL, with no notice | Yes: stderr `hushtab: image URLs only for the first 200 of N images` |
| The page is rendered three times with images on | Yes: each render collects its image refs, so the separate collecting pass is gone |
| `snapshot <ref>` ignores a site file's `images: on` | No: a ref view is not the site's view, as the plan says; `--images` works there |
| URL not escaped inside `![name](url)` | No: links print URLs the same way; `new URL().href` encodes spaces, balanced parentheses are valid |
| Refs may change between the tree and `imageinfo` on a re-rendering page | No: inherent to refs; a stale ref is left out |
| Module-level `imageContext` is not re-entrant | No: rendering is synchronous and never nested |
| `hiddenImages` repeats the walk of `descendantRefs` | No: two small walks with different results; merging adds a parameter for no gain |
| `url.href === img.currentSrc` overlaps `sameSet` | No: it covers a lazy `data-src` or `currentSrc` URL that `sameSet` does not |
