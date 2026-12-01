---
status: done
---
# Save server command

The browser side of `save`: get one image through the current tab, optionally resize, read the EXIF date.

## Check first

Before writing the code, check on a live page with Google Chrome, in a scratch script:

- `Page.getResourceContent` (through `context.newCDPSession(page)`) returns the original bytes of an image the page loaded, also one served from cache.
- After `new Image().src = url` in the page, `page.waitForResponse` gets the reply and `response.body()` returns the bytes, also when Chrome serves it from its disk cache.

If either fails, block the phase with what was seen.

## EXIF

`lib/exif.js`: `exifDate(buffer)` returns `YYYY-MM-DD` from `DateTimeOriginal` (tag `0x9003` in the Exif sub-IFD), or `undefined`. JPEG only: walk the markers to `APP1` with `Exif\0\0`, read the TIFF header (both byte orders), IFD0, the `0x8769` pointer, then the sub-IFD. Every offset is bounds-checked; a malformed file gives `undefined`, never a throw. A date of `0000:00:00` gives `undefined`. No dependency.

## Browser

`lib/browser.js`: `save: async (url, max) => ({ data, type, width, height, date? })`, on `current()` (no open tab throws its usual error).

- `url`: `http:`/`https:` only, as `open` checks. `max`: `''` for none, else a whole number 16–4096 as a string; anything else throws.
- Path 1, image already loaded: a CDP session on the page (created once per page, kept in a `WeakMap`). `Page.getResourceTree`; when a frame lists a resource with this exact URL, `Page.getResourceContent({ frameId, url })` gives the bytes (base64 when `base64Encoded`) and the resource's `mimeType` is the type. If the content cannot be read, go on to path 2.
- Path 2, a new image request: start `page.waitForResponse(r => r.url() === url, { timeout: 30_000 })`, then `evaluate` `new Image().src = url` (not attached to the DOM). From the response: not `ok` gives `HTTP <status>`; the type is its `content-type`. No response in time gives `no response in 30 s` (a content security policy refusal ends here).
- For both: a type not starting with `image/` gives `not an image: <type>`. Over 20 MB gives `image over 20 MB`.
- EXIF date from the original bytes, before any resize.
- Without `max`: `data` is the original bytes in base64, `type` the content type, `width`/`height` from decoding in the page (`createImageBitmap` on a Blob of the bytes); if it cannot be decoded (SVG), no size.
- With `max`: in the page, decode the bytes as a Blob with `createImageBitmap`, scale so the longer side is at most `max` (never up), draw on an `OffscreenCanvas`, `convertToBlob({ type: 'image/jpeg', quality: 0.85 })`, return its base64 with `type` `image/jpeg` and the new size. A decode failure gives `cannot decode <type>`. Bytes pass into the page and back as base64 strings. A Blob is same-origin, so the canvas is never tainted.
- Nothing is added to the page's DOM.

## Server

`lib/server.js`: `save` in the allowlist; exactly two string arguments, else 400.

## Tests

- `test/exif.test.js`: a minimal JPEG with `DateTimeOriginal` in each byte order (built in the test from bytes), a JPEG without EXIF, a PNG, and truncated or garbage data (no throw).
- `test/server.test.js`: `save` reaches the stub with its args; wrong arity or types get 400.
- `test/e2e/browser.test.js`: the fixture server serves a page with one image, a JPEG with EXIF and a PNG, and logs each request with its `Referer` and `Sec-Fetch-Dest`. Check: saving the page's own image makes no new request (path 1); saving the other image makes one request with `Sec-Fetch-Dest: image` and the page's Referer (path 2); original bytes unchanged without `max`; with `max` 50 a JPEG whose longer side is 50; the date; the page's DOM and URL unchanged after `save`; a 404 and an HTML URL give their errors.

## Result

- Check first, in real Google Chrome with a local server and a second load from cache: both paths return the original bytes. `Page.getResourceContent` needs `Page.enable` on the new CDP session first ("Agent is not enabled" otherwise). Path 2 sends `Sec-Fetch-Dest: image` and the page's Referer; from cache it makes no request and still gets the body.
- `lib/exif.js`: `exifDate(buffer)` as planned. `test/fixtures/exif-jpeg.js` inserts an Exif APP1 with `DateTimeOriginal` into a JPEG, in either byte order; used by the unit and e2e tests.
- `lib/browser.js`: `save(url, max)`. Path 1 (`loadedResource`) walks the frame tree for the URL; any failure falls through to path 2 and drops the cached session. Path 2 (`imageRequest`) follows redirects: it waits for the final response of the chain that started at the URL, so a redirect does not give `HTTP 301`. The type drops `content-type` parameters (`; charset=…`). The URL is compared in its normalized form (`new URL(url).href`). With `max`, transparent parts are drawn on white, since JPEG has no alpha. `max` must be 16–4096 written as 2–4 digits.
- `lib/server.js`: `save` allowed with exactly two string arguments.
- Tests: `test/exif.test.js` (both byte orders, no EXIF, zero date, PNG, every truncation, random corruption); `test/server.test.js` (arity and types); e2e: path 1 makes no request, path 2 makes one with `Sec-Fetch-Dest: image` and the Referer, original bytes, `max` 50 gives a 50x33 JPEG, a small image is not enlarged, the date, 404, HTML, invalid `max` and `file:` errors, page URL and tree unchanged. All pass (`npm test`, `HUSHTAB_E2E=1 node --test test/e2e`).
- Live on en.wikipedia.org: SVGs save without a size and give `cannot decode image/svg+xml` with `--max`; WebP srcset candidates from the thumbnail CDN (cross-origin, not loaded by the page) save and resize.

## Review

| Reported | Fixed |
|---|---|
| A URL with a `#fragment` never matches a resource or request, so `save` waits 30 s | Yes: the fragment is dropped before matching; e2e test |
| A failed request (blocked, DNS, reset) waits the full 30 s and hides the cause | Yes: `requestfailed` for the same chain ends it with `request failed: <net error>`; e2e test |
| The redirect filter drops 304, a revalidated cache entry | Yes: 304 is accepted |
| A path 1 failure drops the CDP session without detaching it | Yes: it is detached |
| Path 1 re-encodes text content (SVG) as UTF-8, so not the original bytes | Yes: text content falls through to path 2, which has the raw bytes |
| Path 1 ignores the resource's HTTP status | No: the resource tree has no status; a failed page image gives `not an image` or a placeholder, rare and harmless |
| The 20 MB limit is checked only after the body is buffered | Yes for path 2: `content-length` is checked before the body. Path 1 reads what Chrome already holds |
| The image is base64-encoded twice | Yes: encoded once |
| The http(s) check is copied from `open` | Yes: shared `checkUrl` |
| The EXIF marker walk does not skip 0xFF fill bytes | Yes: fill bytes are skipped; unit test |
