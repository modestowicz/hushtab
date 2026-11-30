---
status: done
---
# Thumbs server command

A browser command that maps each link URL on the current page to the `src` of the image inside it. The aria tree does not carry image sources, so the `images` command needs this to print thumbnail URLs.

## Browser

- `lib/browser.js`: add `thumbs: () => …` next to `snapshot`. It runs one `current().evaluate(...)` that walks `a[href] img` elements and returns `{ thumbs: { [link.href]: img.currentSrc || img.src } }`. First image per link wins.
- Only `http:` and `https:` sources (skip `data:` and `blob:`). Cap at 200 entries so a huge page does not send a huge reply.
- No page tree in the reply: the client already has it from the previous step.
- Check on the live page that the result images already have `src` set before scrolling. The probe saw `src` set on the first results; lazy images further down may not have it, which is fine for the first 10.

## Server

- `lib/server.js`: add `thumbs` to the `commands` allowlist. It takes no arguments; reject any.

## Tests

- `test/fixtures/fake-driver.js` (and its JSON, if the fake needs data): support `thumbs`.
- `test/server.test.js`: `thumbs` is allowed and returns the map; `thumbs` with arguments gets 400.

## Result

- `lib/browser.js`: `thumbs()` returns `{ thumbs: { [href attribute]: img.currentSrc || img.src } }` for `a[href] img`, in one `evaluate`. Only the first image per link and only `http(s)` sources are kept, at most 200 entries.
- `lib/server.js`: `thumbs` is in the allowlist. Any arguments get 400 `thumbs takes no arguments`.
- `test/server.test.js`: the stub browser has `thumbs`. A new test checks the reply and the 400. `test/e2e/browser.test.js`: the fixture home page has an image link and a `data:` image link, and `thumbs()` returns only the first. The plan named `test/fixtures/fake-driver.js`, but that file only fakes a missing driver, so it is unchanged.
- `npm test`: 64 pass. `HUSHTAB_E2E=1 DISPLAY=:99 node --test 'test/e2e/*.test.js'`: 2 pass.
- Live on `ecosia.org/images?q=red+fox` with Google Chrome: 68 entries right after `open`, without scrolling. All 10 first result image URLs from the page tree are keys in the map, each with a `tse*.mm.bing.net/th/id/OIP…` thumbnail.
- Keyed by the raw `href` attribute, not the resolved `link.href` the plan named: the page tree's link `url` is the raw attribute (relative on Ecosia's related-search chips), so phase 20 looks up `thumbs[url]` with the tree URL as it is.

## Review

| Reported | Fixed |
|---|---|
| Map keyed by resolved `a.href`, but the tree's link `url` is the raw `href` attribute, so relative or non-normalized hrefs miss | Yes: keyed by `getAttribute('href')` |
| e2e test expected the resolved key `${base}/full.png` | Yes: expects `/full.png` and checks that the tree has the same raw `url` |
| Server test did not show that a refused `thumbs` never reaches the browser | Yes: the stub records `thumbs`; `calls` is empty after the 400 |
| Arguments are rejected only for `thumbs` | No: the plan asks for exactly that; other commands are unchanged |
| `currentSrc` may pick a large `srcset` variant | No: phase 20 sets the size on Bing thumbnails |
| Shadow roots and iframes are not searched | No: not the case on Ecosia; a known limit |
| The first image in a link may be a placeholder | No: `data:` placeholders are skipped; speculative otherwise |
| `thumbs` does not wait for the page to settle | No: the preceding `open` or `click` already waits |
| The 200 cap counts links in page order | No: Ecosia has 68 |
