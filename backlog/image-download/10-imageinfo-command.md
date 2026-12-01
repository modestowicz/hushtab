---
status: done
---
# Imageinfo server command

A browser command that returns the URL and natural size of the images at the given refs. The page tree has no image sources, so `--images` (phase 20) needs it.

## Browser

`lib/browser.js`: add `imageinfo: async (...refs) => ({ images: { [ref]: { url, width?, height? } } })`, next to `thumbs`.

- Each ref is checked with the same ref pattern as `locate` (`/^(f\d+)?e\d+$/`); an invalid one throws. At most 200 refs.
- Each ref resolves with `current().locator(\`aria-ref=${ref}\`)` and one `evaluate` on it, all refs in parallel (`Promise.all`). A ref that no longer resolves, or whose element is not an `img`, is left out of the map; no error.
- In the element, the URL is the first that applies:
  1. The largest candidate of `srcset`, or `data-srcset` when the image is lazy (by `w` descriptor, else by `x`). Candidates of `<source>` elements in a parent `<picture>` count too.
  2. `data-src`, `data-lazy-src`, `data-original`, when `src` is missing, a `data:` URI or a 1x1 natural size (a placeholder).
  3. `currentSrc`, then `src`.

  Resolved against `document.baseURI`. Only `http:` and `https:`: otherwise the image has no `url` and is left out.
- Size: from the loaded image (`naturalWidth`/`naturalHeight`) when the chosen URL is the one loaded (`currentSrc`). For a larger `srcset` candidate with a `w` descriptor: width from the descriptor, height scaled by the loaded aspect ratio. For a lazy image not loaded yet: the `width`/`height` attributes if both are set. Otherwise no size.
- Caption: dropped, see the result.

## Server

`lib/server.js`: add `imageinfo` to the `commands` allowlist. 400 when it has no arguments or more than 200; every argument must be a string.

## Tests

- `test/server.test.js`: the stub browser has `imageinfo`; a test checks the reply, and that 0 or 201 refs, or a boolean, get 400 without reaching the browser.
- `test/e2e/browser.test.js`: fixture page images for each rule: a plain `src`, a `srcset` with `w` descriptors (largest wins, scaled height), a `<picture>` with a `<source srcset>`, a lazy image (`src` a `data:` placeholder, `data-src` real), a `data:`-only image (left out). Refs come from the page tree, as the CLI gets them.

## Result

- `lib/browser.js`: `imageinfo(...refs)` checks each ref with the `locate` pattern (now `checkRef`), at most 200. Per ref, in parallel: `count()` first (an `evaluate` on a missing ref would wait 30 s), then one `evaluate` of `imageInfo` on the element. Missing refs, non-`img` elements and images without an http(s) URL are left out.
- `imageInfo` follows the URL rules as planned. Size: a `w` candidate gives its descriptor width and the height by the loaded aspect ratio (or the `width`/`height` attributes' ratio when not loaded). Otherwise the loaded natural size, multiplied by the `x` density, when the chosen URL is `currentSrc`. Otherwise the attributes for an image not loaded yet.
- Found in the live test: the natural size of a `srcset` image is divided by its density (an 800w image in a 1050 px viewport reported 1050x525), so the descriptor width comes first.
- **Caption dropped.** `ariaSnapshotJSON({ mode: 'ai' })` leaves unnamed `img` nodes out of the tree (they take a ref number, but the JSON skips them), even inside a `figure` or with `role="img"`. An image with a tree node always has a name (alt, or `title`), so the caption fallback could never be used. Images without alt or title are therefore not listed, like `alt=""` ones. Phase 20 drops the caption and the `![](url)` case for unnamed images.
- `lib/server.js`: `imageinfo` in the allowlist; 400 for 0 or over 200 args or a non-string.
- Tests: `test/server.test.js` stub and test; `test/e2e/browser.test.js` `/images` fixture page (SVGs of a given size from `/img/*.svg?w=&h=`): plain `src`, `srcset` with `w` (largest of three, 800x400), `<picture>` with `x` candidates (2x URL, no size), lazy `data-src` over a GIF placeholder (size from attributes), a `data:`-only image, a heading and a stale ref (left out), an invalid ref (throws). All unit tests and the e2e tests pass with Google Chrome.

## Review

| Reported | Fixed |
|---|---|
| The srcset parser splits at every comma: a `data:` candidate or a Cloudinary-style URL (`w_400,c_fill`) gives a junk URL | Yes: parsed as the HTML parser does (a URL is a run of non-spaces, trailing commas end it); e2e case with a comma in the URL |
| `data-srcset` is never read when `srcset` holds a placeholder (lazysizes) | Yes: `data-srcset` is used when `srcset` gives no non-`data:` candidate; e2e case |
| An unknown descriptor (`100h`) becomes a URL | Yes: a candidate with a descriptor other than `w`/`x` is skipped |
| A 1x1 spacer without a lazy source is returned with the attribute size | Yes: a placeholder without a lazy source is left out; e2e case |
| An `x` candidate not loaded yet gets the 1x attribute size | Yes: the attribute size is multiplied by the density |
| `<picture>` sources are pooled ignoring `media` and `type` | Partly: sources whose `media` does not match are skipped (e2e case). `type` is not checked: no sync API tells which types Chrome decodes, and unsupported formats on shops are rare |
| Race between `count()` and `evaluate()`: a node removed in between makes `evaluate` wait 30 s | Yes: `evaluate` has a 2 s timeout |
| The 200-ref limit is a literal in both server and browser | No: each layer checks its own input, as the other commands do |
| The phase description still lists the caption | Yes: description updated |
