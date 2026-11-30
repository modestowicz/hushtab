# Image search

We need an image search along with the current search feature.

We should decide if it should go as a separate cli command, or as a part of current search.

It should use Ecosia, just like search (Ecosia image search). We need to decide on the output - should it be the name, thumbnail image and link to full image, to let the agent decide if it wants to get the full picture, or maybe something more?

The purpose of the image search is to give agent the images matching the search phrase on lowest possible token cost.

## Decisions

- Separate command: `hushtab images <query>`. It runs the built-in site file `sites/ecosia-images.md` (Steps: open `https://www.ecosia.org/images?q={input}`, wait for `[article]`), which a user file of the same name overrides, as `search` does with `ecosia.md`.
- Output: the first 10 results, fixed, no option. Each result gives title, dimensions, source domain, full image URL, source page URL and a small thumbnail URL. The agent fetches the thumbnail (about 200 px, a few dozen image tokens) to look at an image before it downloads the full one. No refs: every target is a URL the agent can `open` or download.
- Probed on 2026-11-30 (`ecosia.org/images?q=red+fox`): each result is `[article "<title>"]` with two links. The first is the full image (text: title and `W × H`), the second the source page (text: title and domain). About 80-100 results load at once; a plain `## Keep [article]` view of them is about 27.7k characters, so a compact formatter is needed.
- The aria tree has no thumbnail URL (`img` nodes carry only the alt text). The thumbnail is the `<img src>` inside the image link, a Bing URL such as `https://tse4.mm.bing.net/th/id/OIP.…?r=0&pid=Api`. Adding `&w=200&h=200` returns a 200×200 JPEG of about 7 KB (474×492 and 29 KB without). A new generic server command reads these from the DOM.

WARNING: `bench/image-search.js` allows its `images` agent `Bash(curl:*)` in `dontAsk` mode. When run on the host, that agent can download any URL and write files anywhere the user can (`curl -o <path>`), not only in its temp dir.
WARNING: `bench/image-search.js` scorer runs `curl` on the URL from the agent's answer (first KB, 20 s limit, output to `/dev/null`): a network request to an address the model picked, from the host when run there.
