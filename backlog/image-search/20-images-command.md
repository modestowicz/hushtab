---
status: done
---
# Images command

`hushtab images <query>`: one call from a query to 10 compact image results.

## Site file

`sites/ecosia-images.md`:

```markdown
---
match: https://www.ecosia.org/images?*
---
# Ecosia images

## Steps
1. open https://www.ecosia.org/images?q={input}
2. wait [article]

## Keep
- [article]
```

The `match` makes `open` of an Ecosia images page print the Keep view too. Cookie rejection already runs after the `open` step in `runSite`.

## CLI

- `bin/hushtab.js`:
  - `spec`: `images: { args: [1, Infinity], rest: 0 }`. Usage line: `images <query>             search for images and print the first 10`.
  - An empty query fails with `images needs a query`, as `search` does.
  - `siteName`: `images` maps to `ecosia-images`; the input is `args[0]`, as for `search`.
  - After `runSite` succeeds, call `thumbs` and print the results with the formatter below instead of the Keep view. If `thumbs` fails (an older remote server answers 400), print the results without thumbnail lines.
  - If the formatter finds no results (changed markup, a user file for another site), print the page as `render` does now, so the agent can still continue.
- New `lib/images.js`, `imageResults(tree, thumbs)`: takes the first 10 `article` nodes that hold two links with URLs. From the first link: the image URL, and the dimensions from the end of its text (`582 × 605`). From the second link: the page URL, and the domain from the end of its text. Title: the article name. Thumbnail: `thumbs[imageUrl]`, with `w=200&h=200` set on Bing thumbnail URLs (`*.mm.bing.net/th`) only. Use `URL.searchParams`, not string concatenation. Output, after the usual `### Page` header:

  ```
  1. Red Fox (Vulpes vulpes) Minecraft Mob Skin (582×605, www.planetminecraft.com)
     image: https://www.nps.gov/articles/images/red-fox_Ed-Sharron-copy.jpg?maxwidth=650&autorotate=false
     thumb: https://tse4.mm.bing.net/th/id/OIP.7L9n85AYlcQqn-LXWreT9gHaHs?r=0&pid=Api&w=200&h=200
     page: https://www.planetminecraft.com/mob-skin/red-fox-vulpes-vulpes-6783290/
  ```

  Leave out any field that is missing; never print `undefined`.
- Check whether 200×200 crops or pads images with other aspect ratios. If it distorts them, set only `w=200`.

## Tests

- `test/fixtures/ecosia-images.json`: a trimmed real page tree (3-4 articles plus header and related-search chips), recorded as `ecosia-search.json` was.
- `test/images.test.js`: 10-result cap; field extraction; Bing size parameters added only to Bing URLs; a missing thumb leaves out the `thumb:` line; no articles returns nothing, so the CLI falls back.
- `test/cli.test.js`: `parseArgs` for `images` (words joined, `-h` handling as for `search`); empty query fails.
- `test/sites.test.js`: the built-in `ecosia-images.md` parses.
- Live check with real Google Chrome, as in `CONTRIBUTING.md`: `HUSHTAB_E2E=1 node --test 'test/e2e/*.test.js'`, and `hushtab images red fox` printing 10 results with working `thumb:` URLs. In the dev container, install Chrome from Google's `.deb` for the machine's arch, as the `Dockerfile` does, and use `DISPLAY=:99`.

## Result

- `sites/ecosia-images.md`: as planned.
- `bin/hushtab.js`: `images <query>` in the usage and `spec`; an empty query fails with `images needs a query`; it runs `ecosia-images`. After the run, it calls `thumbs` (a failure gives no thumbnails) and prints `imageResults` after the usual header. With no results, or after a failed step, it prints the page as before.
- `lib/images.js`: `imageResults(tree, thumbs)` as planned. The domain is the page link text after the title (the last word when the article has no name). `smallThumb` sets `w=200&h=200` on `*.mm.bing.net/th*` URLs only.
- 200×200 pads non-square images with white (1600×1024 gives the fox with white bands above and below), no crop or distortion, so both `w` and `h` are kept: the larger side stays 200.
- `test/fixtures/ecosia-images.json`: recorded from `ecosia.org/images?q=red+fox`, trimmed to 4 articles and 3 related-search chips (18 KB).
- Tests: `test/images.test.js` (new), `test/cli.test.js` (`images` parsing, empty query), `test/sites.test.js` (built-in file parses and matches; the override test now lists `ecosia-images` too), `test/e2e/browser.test.js` (`sites` listing has `ecosia-images`).
- `npm test`: 69 pass. `HUSHTAB_E2E=1 DISPLAY=:99 node --test 'test/e2e/*.test.js'`: 2 pass.
- Live with Google Chrome: `hushtab images red fox` prints 10 results, each with a `thumb:` line; all 10 thumbnails return `200 image/jpeg`, 4-13 KB. The output is 3,927 characters.

## Review

| Reported | Fixed |
|---|---|
| `thumbs` failure is caught for every error, not only an older server's 400 | Yes: a 400 stays silent; other errors print `hushtab: thumbnails left out: …` on stderr, and the results still print |
| Results come from `result.tree`, the header from the possibly newer polled page | No: `wait [article]` must succeed first and the Keep view is `[article]`, so the view never polls on this path |
| Size regex misses `1,600 × 1,024` | No: Ecosia prints sizes without separators |
| A cut title makes the domain fall back to the last word | No: the last word is the domain in Ecosia's link text |
| Lazy images may have no `src` in `thumbs` | No: phase 10 code; live run had a thumbnail on all 10 results |
| `render()` builds a Keep view that is discarded | No: no failure, cheap compared with the browser round trips |
| Nested ternary for the site name | No: style only |
