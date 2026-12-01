---
status: done
---
# Docs

- `README.md`: `--images` and `save` in the commands table; a short example: `open --images` on a page, then `save` of two URLs with `--max 330`, with its output lines. In the site files section, the `images: on` frontmatter line. Note that `save` fetches through Chrome with the current tab's URL as Referer, so open a page on the site first, and that the original format may be one an agent cannot view (AVIF), which `--max` avoids.
- `skills/hushtab/SKILL.md`: replace the `curl -o` advice for thumbnails with `hushtab save <thumb> --dir <tmp>`. One example line each for `open <url> --images` and `save <url> --dir /tmp/imgs --max 330`. Say: `--max 330` is cheap to view (about 145 tokens), images come as `![alt](url) WxH`, drop small ones (icons, logos) by size, and the known limit (images with empty alt and CSS backgrounds are not listed).
- Measure on one real shop page: output characters with and without `--images`, and the bytes and size of one image saved with `--max 330`. Put the numbers in the result.

## Result

- `README.md`: `save` in the commands table; `--images` named under it, with a link to a new section "Images on a page" (under Commands): `open --images` on IKEA UK tables and chairs, then `save` of two of its URLs with `--max 330` and the real output lines. The section notes the Referer and cookies (open a page on the site first), the line format with the EXIF date and errors, no overwrites, the AVIF original that `--max` avoids, and the known limit. Site files: the `images: on` frontmatter line.
- `skills/hushtab/SKILL.md`: example lines for `open <url> --images` and `save <url> --dir /tmp/imgs --max 330`; the `curl -o` thumbnail advice is now `hushtab save <thumb> --dir /tmp/imgs`; notes on `![alt](url) WxH`, dropping small images by size, the known limit, the Referer, `--max 330` (about 145 tokens) against AVIF originals; `images: on` in the site file notes.
- Measured with Google Chrome on https://www.ikea.com/gb/en/cat/tables-chairs-fu002/: `snapshot` 36,725 characters, `snapshot --images` 49,484 (65 images). `save` with `--max 330`: 248x330 JPEGs of 26,548 and 23,186 bytes. The same image without `--max`: a 1600x2133 AVIF of 257,549 bytes (the page reported 1600x2129 from the `w` descriptor and the loaded aspect ratio).

## Review

| Reported | Fixed |
|---|---|
| `save` limits not documented: 50 URLs, `--max` 16–4096, 20 MB, `--max` on an undecodable image | Yes: in the commands table and the section |
| The 200-image cap of `--images` not documented | Yes |
| "Referer and cookies" is wrong for an image the page already loaded (read with no request); CSP refusal not named | Yes: both paths and the CSP error described |
| Spec says unnamed images print `![](url)` and the name falls back to `figcaption`; code does neither | No: dropped by decision in phase 10 (unnamed images are not in the tree) and phase 20; the docs follow the code |
| SKILL.md states the limit as "empty alt" only | Yes: the README's wording (no alt or `title`) |
| SKILL.md output line reads as fixed; "about 145 tokens" is a ceiling | Yes: "size and date when known", "at most about 145 tokens" |
