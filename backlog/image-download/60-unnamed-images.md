---
status: done
---
# Images in unnamed links

Images with `alt=""` are decorative under the ARIA rules (role `presentation`), so the page tree has no node for them, and images without any alt or `title` have no node in the snapshot JSON (phase 10). Product photos and article figures usually have `alt=""`, because the text next to them already names the item. They print only as an empty link with a ref: `[](/p/men-s-waterproof-walking-boots-mh100-grey/342591/c33c382m8795990) f16e139`. Live tests after phase 50 found image URLs for none of the product photos on Decathlon and for none of the article photos on Wikipedia. The link is in the tree with a ref, and the image is in its DOM, so `imageinfo` can find the image through the link.

## Browser

`lib/browser.js`, `imageinfo`: a ref whose element is not an `img` gives the largest image inside it: of the `img` descendants that have an `http:`/`https:` URL by the existing rules, the one with the largest rendered area (`getBoundingClientRect`), else the first in DOM order when none is rendered yet (lazy). Same reply format, keyed by the ref asked for. No image inside: left out, as now. The function passed to `evaluate` must stay self-contained: the descendant search runs in the page, next to `imageInfo`.

## Rendering

`lib/snapshot-md.js`:

- A link or button with a ref and an empty label (no name and no content text: `[](url) ref`) is an image candidate: its ref goes into `found`, in page order, like an image's.
- With a map entry for that ref, `![](url) WxH` follows the link's refs on the same line, without a ref: `[](/p/mh100) f16e139 ![](https://…/mh100.jpg) 600x600`. No `WxH` when the size is unknown. Without an entry, the link renders as today.
- Output without `--images` stays byte-for-byte the same.

## Flow

No change in `bin/hushtab.js`: the candidate refs come through `found` and share the 200-ref cap with the images.

## Docs

- `README.md`, "Images on a page": an image inside a link without a name prints as `![](url) WxH` after the link. The known limit becomes: decorative images that are not inside such a link (and CSS backgrounds) are not listed.
- `skills/hushtab/SKILL.md`: the same limit sentence; say that `![](url)` after an empty link is that link's image.
- `backlog/image-download/meta.md`, decision "Known limit": point to this phase.

## Tests

- `test/snapshot-md.test.js`: an empty link with a map entry (with and without size), an empty link without an entry (unchanged), an empty button, a link with text (no candidate), `found` holding the link ref in page order between images.
- `test/e2e/browser.test.js`, `/images` fixture page: a link around an `img alt=""`, a link around an `img` without alt, a link holding a 16x16 badge and a larger photo (the photo wins), a `figure` > link > `img alt=""` with a `figcaption`, a link with text only (left out), a link around a lazy `alt=""` image (`data-src`). Refs come from the page tree.

## Rerun and compare

Rerun everything that ran after phase 50, with Google Chrome (`DISPLAY=:99`), and put a table in the result, one row per check: previous result, new result, and whether it changed as expected. Previous results (2026-12-01):

| Check | Previous result |
|---|---|
| `npm test` | 80 pass |
| `HUSHTAB_E2E=1 node --test test/e2e/*.test.js` (not `test/e2e`: that path fails with MODULE_NOT_FOUND) | 2 pass |
| IKEA UK https://www.ikea.com/gb/en/cat/tables-chairs-fu002/, `snapshot` and `snapshot --images` | 36,725 and 49,484 characters, 65 images, e.g. `![An acacia/black SKOGSTA table](https://www.ikea.com/ext/ingkadam/m/4a12099bb03c48b0/original/PH195944.JPG?f=sg) 1600x2129` |
| IKEA `save` of the SKOGSTA and VIHALS URLs, `--max 330`, then SKOGSTA without `--max` | two 248x330 JPEGs, 26,548 and 23,186 bytes; a 1600x2133 AVIF of 257,549 bytes |
| Decathlon https://www.decathlon.co.uk/search?Ntt=hiking+boots, `open --images` | 0 image URLs; 40 product links print as `[](/p/…) ref` |
| Wikipedia https://en.wikipedia.org/wiki/Red_fox, `open --images` | icons and status images only (40x40, 500x134); no article photo; photos print as `[](…/File:….jpg) ref` |
| Site file `Keep: - [figure]`, `images: on`, `run` on `Red_fox` | 0 image URLs |
| Site file `Keep: - [img]`, `images: on`: `run` on `Red_fox`, and `match` on https://en.wikipedia.org/wiki/Arctic_fox with plain `open` | URLs and sizes in both; without `images: on` no URLs |
| Allbirds men's collection (phase 20) | no product images in the tree |
| `images red fox`, then `save` of 4 `thumb:` URLs, and of 4 `image:` URLs with `--max 330` | 4 thumbs at 200x200, 5–8 KB; 3 of 4 full images saved; the dead one gives `error: request failed: net::ERR_BLOCKED_BY_ORB` (`curl` gets 404 HTML) |
| `snapshot` without `--images` against `main`'s CLI on the same tab | byte-for-byte the same (Wikipedia, IKEA) |

Expected: Decathlon and Wikipedia article photos get URLs and sizes (count them); the `[figure]` view prints its photos; IKEA counts may grow; image search and `save` unchanged; output without `--images` still the same as `main`. Pages change over time: note a different product or image count as such, not as a failure. Site files for the test go in `~/.config/hushtab/sites/` and are removed after.

## Result

- `lib/browser.js`, `imageInfo`: an element that is not an `img` gives the largest rendered `img` inside it with an http(s) URL, else the first in DOM order. It calls itself for each descendant; that works in the page because a named function expression sees its own name.
- `lib/snapshot-md.js`: `emptyImage` makes a link or button with a ref and an empty label an image candidate (ref into `found`) and appends `![](url) WxH` after its refs when the map has an entry. `image()` prints an empty name for a node without one.
- Tests: `test/snapshot-md.test.js` gets one test for empty links and buttons. The e2e `/images` page gets six links (alt="", no alt, badge plus photo, inside a `figure`, text only, lazy); `ref()` in the e2e test also finds a link by URL. 81 unit tests pass, 2 e2e pass.
- Docs: `README.md` and `skills/hushtab/SKILL.md` describe the `![](url)` after an empty link and the narrower limit. `meta.md` already pointed to this phase.

Rerun with Google Chrome on 2026-12-01:

| Check | Previous result | New result | As expected |
|---|---|---|---|
| `npm test` | 80 pass | 81 pass (one new test) | Yes |
| `HUSHTAB_E2E=1 node --test test/e2e/*.test.js` | 2 pass | 2 pass, with the new link checks | Yes |
| IKEA `snapshot` and `snapshot --images` | 36,725 and 49,484 characters, 65 images | 37,914 and 50,673 characters, 92 images, 89 with URLs, none from empty links; SKOGSTA line unchanged | Yes: the page changed, no empty product links |
| IKEA `save`, `--max 330`, then SKOGSTA without `--max` | two 248x330 JPEGs, 26,548 and 23,186 bytes; 1600x2133 AVIF of 257,549 bytes | the same sizes and bytes | Yes |
| Decathlon `open --images` | 0 image URLs; 40 product links as `[](/p/…) ref` | 40 of 40 product links print `![](https://contents.mediadecathlon.com/…) 3000x3000` | Yes |
| Wikipedia Red fox `open --images` | icons only; photos as `[](…/File:….jpg) ref` | 28 of 29 `File:` links get a photo URL and size (e.g. 500x252); the 29th is a `.webm` video | Yes |
| Site file `[figure]`, `images: on`, `run` on Red fox | 0 image URLs | 28 image URLs | Yes |
| Site file `[img]`, `images: on`: `run` on Red fox, `match` on Arctic fox | URLs in both; none without `images: on` | 14 URLs by `run` (with no `match:` line; with one, `run` on a non-matching page shows no view, as before); 21 on Arctic fox; none without `images: on` | Yes |
| Allbirds men's collection | no product images in the tree | still none: no images or empty product links in the output | Yes (no change) |
| `images red fox`, `save` 4 thumbs and 4 images `--max 330` | 4 thumbs 200x200, 5–8 KB; 3 of 4 saved, one `ERR_BLOCKED_BY_ORB` | 4 thumbs 200x200, 5–8 KB; 3 of 4 saved, one `net::ERR_BLOCKED_BY_ORB` | Yes |
| `snapshot` without `--images` against `main`'s CLI | byte-for-byte the same | stdout byte-for-byte the same on Wikipedia and IKEA | Yes |

Found: on Red fox, 250 empty citation backlinks (`[](#cite_ref-…)`) are candidates too, so the page has 315 candidates. After the review, `found` lists the images first and the empty links after them, so the 200-ref cap cuts empty links before any image, and stderr says `image URLs only for the first 200 of 315 images and empty links`. Rechecked live after that change: 28 Red fox photos and 40 Decathlon products still get URLs.

## Review

| Reported | Fixed |
|---|---|
| Empty links share the 200-ref cap with images, so many empty links before the images can take URLs from images that had them before | Yes: `withImages` puts empty-link refs after the image refs in `found`; unit test checks the order |
| The cap message counts empty links as images | Yes: it says `images and empty links`; README says images come first |
| A small rendered image beats a lazy photo with no box yet | No: loaded 1x1 pixels are already left out as placeholders, and lazy photos usually have a CSS or attribute size; ranking by natural size would let hidden carousel slides win |
| The "none rendered, take the first" fallback is untested | Yes: e2e link with two zero-size images gives the first |
| An empty button around a carousel prints a slide's photo | No: such buttons nearly always have a label (not empty), and the visible slide is the right image for a link around slides |
| `imageinfo` ignores the tree's `dropped` flags, so a link whose children were filtered could get an ad image back | No: the filters drop whole links (ads by URL, repeats per link), not the children of a kept link |
| `querySelectorAll('img')` misses images in shadow roots | No: low severity, no real page needed it; left as a known limit |
| `imageInfo` parses srcset for every descendant before comparing areas | No: links hold one or two images; not worth the extra code |
| "Print image after link only with data" exists twice (`suffix` and `emptyImage`) | Yes: both use the new `imageAfter` helper |
