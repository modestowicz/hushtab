# Image download

Let the consumer of hushtab get the images from the page.

Add image URLs to page output and a command that saves images to local files.

## Purpose

Hushtab reads pages as text, but it cannot give a caller an image. Page output shows an image as `[img "alt"]`, without its URL, and no command writes a file. A caller that needs the pictures on a page, for example the product photos on shop pages, has to fetch them itself, outside Hushtab's Chrome: with a different User-Agent, without the browser's cookies, and unpaced.

Goal: a caller gets the image URLs from the same page output it already reads, then has Hushtab save those images to local files, small enough for an agent to view cheaply. Every request goes through Hushtab's Chrome.

## `--images` switch

A switch on every command that prints a page (`open`, `snapshot`, `click`, `run`, `back`, and the others that print page output). With it, each image line also gives the image's URL and natural size:

```
[img "Trail shoe, side view" 1200x800](https://shop.example/media/shoe-1.jpg) e14
```

- URL: absolute. Take the largest `srcset` candidate; for lazy-loaded images, the real source (`data-src` and similar) rather than a placeholder. Leave out `data:` URIs.
- Size: the natural width x height, so a caller can drop icons and logos by size.
- Name: the alt text, or the `figcaption` or `title` when there is no alt.
- Without the switch, the output stays as it is now, so ordinary pages do not grow.
- Site files: a way to turn it on for a site file's Keep view (for example a frontmatter line), so `run` prints the image URLs of the kept region (such as a gallery) and nothing else.

## `save` command

```
hushtab save <url...> --dir <folder> [--max <px>]
```

- Fetches each URL from Hushtab's Chrome, in the current tab's context so the request carries the browser's cookies and a Referer from the site, as when a person opens the image. This gets past sites that refuse image requests with a foreign Referer (hotlink protection).
- `--max`: resizes to at most that many pixels on the longer side, in the browser (canvas), and saves a JPEG. Without it, saves the original bytes.
- In server mode the bytes go to the CLI, and the CLI writes the files on the caller's machine.
- Prints one line per URL:

  ```
  shoe-1.jpg 330x220 date:2024-06-12 (exif) src:https://shop.example/media/shoe-1.jpg
  ```

  The date comes from EXIF `DateTimeOriginal`, read from the original bytes before resizing; none when the image has none. A URL that fails prints its error on its line, and the others still save.
- File names: derived from the URL, made unique within the folder.
- Pacing between requests to one host, as for page loads. Caching is left to the caller, which keys it by URL.

## Save by URL versus save by ref

Two ways were considered for choosing images: by URL (above), or by ref from the current page (`save e14 e15`).

| | By ref | By URL |
| --- | --- | --- |
| Needs the page open | Yes. A caller that caches page output must load the page again before saving. | No. It works from cached output. |
| Requests | One page load. The images may come from Chrome's cache, if they are still there. | One per image, paced. |
| Re-runs | The page loads again. | A caller that caches files by URL makes no requests. |
| Hotlink protection | Not a problem: the page loaded the images itself. | Avoided by fetching from a tab on the site. |
| Needs `--images` | No | Yes, for the URLs |

Chosen: by URL. Callers cache page output and run again over the same pages, and a URL stays valid after the page is gone. Saving by ref can be added later if a page shows images that cannot be fetched by URL.

## Out of scope

- Combining images into one contact sheet. An agent pays about width x height / 750 tokens per image, so ten 330 px images cost about the same as one sheet of them.
- Saving from image search results: `images` already prints `image:` and `thumb:` URLs, which go to `save` as they are.

## Decisions

Made while planning (2026-12-01). Where they differ from the description above, they replace it.

- **Image line format: Markdown image syntax.** Page output today writes a named image as `![alt] e14`, not `[img "alt"]`. With `--images` it becomes `![alt](url) 1200x800 e14`: the existing notation with the URL added, and the size after it. An unnamed image, which prints nothing today, prints `![](url) 1200x800 e14` with the switch, since product photos often have no alt.
- **Images inside links and buttons.** A product card is usually a link around an image; the link's label hides the image today. With `--images`, each hidden image with a URL is printed right after the link, on the same line: `[Trail shoe](/p/1) e5 ![Trail shoe](https://…/shoe-1.jpg) 1200x800`. Its ref is not repeated: the link already lists it.
- **Image data comes from a new server command, `imageinfo <ref...>`.** The page tree has no image sources (as found for `thumbs`). The CLI sends the refs of the image nodes it is about to print (at most 200, in page order), and the browser reads each one through `locator('aria-ref=…')`: URL, size and caption. Refs are the only reliable link between the tree and the DOM; matching `document.images` by order breaks on hidden and decorative images. Without `--images`, the call is not made, so ordinary pages cost no extra round trip.
- **Known limit: images that are not in the page tree are not listed.** An image with `alt=""` is decorative (role `presentation`), and CSS background images are not images at all, so neither has a node or a ref. Adding them later needs a DOM walk; left out until a real page needs it. Live tests after phase 50 found that real pages need it: phase 60 finds the image inside an unnamed link through the link's ref.
- **Site file switch: frontmatter `images: on`.** The frontmatter takes `match:` and now `images: on`. When that file's Keep view prints a page (after `run`, or after any command on a matching URL), the images in the kept region come with URLs. Only the kept region's images are looked up.
- **`save` gets each image as the current tab would, with no `fetch()` and no helper tab.** A `fetch()` from the page's JavaScript is a cross-origin request for almost every image (shops serve them from a CDN host), and Chrome blocks reading the reply unless the CDN sends CORS headers. A helper tab that opens the image URL works, but asks for a page (`Accept: text/html`, `Sec-Fetch-Dest: document`), which strict bot protection can spot. Instead, two paths, both in the current tab:
  1. The page already loaded the image: its bytes are read with the DevTools command `Page.getResourceContent`. No request is made.
  2. Otherwise: `new Image().src = url` in the page (not added to the DOM), and the bytes are taken from Chrome's reply (`response.body()`). This is the request a person's browser makes for an image, lazy-loaded ones included: image `Accept`, `Sec-Fetch-Dest: image`, the page's cookies, Referer and TLS.
- **The caller opens a page on the site before saving.** The Referer is what the current tab's page sends, under its own referrer policy. A page's content security policy may refuse images from a host it does not list; that URL prints an error. With no open tab, `save` fails with `no open tab: run open <url>`.
- **Resizing runs on the bytes, not on the shown image.** For `--max`, the browser decodes the original bytes as a Blob (`createImageBitmap`) and draws them on an `OffscreenCanvas`. A Blob is same-origin, so the canvas is never tainted, whatever host served the image. Output is JPEG, quality 0.85. Never enlarged: an image already within `--max` is still re-encoded to JPEG, so the caller always gets a format it can view. SVG and formats Chrome cannot decode as a bitmap print an error with `--max`.
- **No pacing.** `save` sends its requests as fast as the CLI calls it; the caller paces them, as it does page loads (user's choice).
- **One server call per URL.** The CLI calls `save` once per URL, in order, so one failure does not lose the others, and each call stays under the server's 120 s command timeout and its reply holds one image. Originals over 20 MB are refused.
- **EXIF is read in the browser host, not the CLI.** With `--max`, only the resized JPEG reaches the CLI, so `DateTimeOriginal` is read from the original bytes next to Chrome (`lib/exif.js`, no dependency: JPEG APP1 only). The date prints as `date:2024-06-12`; the `(exif)` mark is dropped, since EXIF is the only source.
- **Files are never overwritten.** The CLI writes with the `wx` flag; on a clash it adds `-2`, `-3`, … before the extension. The name is the URL's last path segment, reduced to `[A-Za-z0-9._-]`, at most 80 characters, `image` when empty, with the extension from the content type (`.jpg` after `--max`). `--dir` is created if missing.
- **No `--images` on `search` and `images`.** Their output is built from fixed formatters; `images` already gives image URLs.

## Host check

No new dependencies, and no install or build scripts.

WARNING: `hushtab save --dir <folder>` creates the folder (`mkdirSync` with `recursive`) and writes image files there, anywhere the user can write, also outside the project. Files are opened with `wx`, so nothing is overwritten, and names never hold a path separator.
WARNING: `save` makes Chrome request any `http:`/`https:` URL it is given, with the current tab's cookies and Referer; the bytes (up to 20 MB each) reach the CLI from the server.
WARNING: `test/cli.test.js` starts a stub HTTP server on 127.0.0.1, runs the CLI as a child process, and writes temp folders under `os.tmpdir()` (`hushtab-save-*`), and removes them after each test.
