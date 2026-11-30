---
status: done
---
# Docs

- `README.md`: add `images <query>` to the commands table, list `ecosia-images.md` with `ecosia.md` in the site files section, and show one sample result.
- `skills/hushtab/SKILL.md`: one example line `hushtab images red fox`. Say that `thumb:` is a small image to look at before the full `image:`, and that the agent downloads the thumbnail to view it.
- Measure one real `images` output (characters for 10 results) and put the number in the README next to the search figure (about 3.4k).

## Result

- `README.md`: `images <query>` in the commands table; "Every word after `search` or `images`" with the sample result below it; `images` added to the cookie rejection list; `ecosia-images.md` listed with `ecosia.md` in the site files section.
- Size: the live `hushtab images red fox` output in phase 20 was 3,927 characters for 10 results. The "Few tokens" line now says about 3.9k next to the search figure (3.4k).
- `skills/hushtab/SKILL.md`: the example line `hushtab images red fox`, and a note that `thumb:` is a small (about 200 px) image of the full `image:`, which the agent downloads to view before it downloads the full image.
- `npm test`: 69 pass (the skill test compares `hushtab skill` with the file).

## Review

| Reported | Fixed |
|---|---|
| SKILL.md says to download the thumbnail but not how; `allowed-tools` is only `Bash(hushtab:*)` | Yes: names the shell or fetch tool with a `curl` example. `allowed-tools` is unchanged: widening it is the user's call |
| Skill `description` does not mention image search | Yes |
| Docs imply every result has `thumb:` | Yes: SKILL.md says it may be missing; README says when it is left out |
| "200 px" holds only for Bing thumbnails | Yes: "usually 200 px" in SKILL.md, "small" in README |
| README sample pairs an nps.gov image with a planetminecraft.com page, which looks like a bug | Yes: sample is now the facts.net result, image and page from the same site |
| 3.9k is one run | Yes: "(one sample)" |
| Code: tree older than the polled header, discarded Keep view, `thumbs` call when no results | No: phase 20 code, reviewed there; `wait [article]` and Keep `[article]` mean no poll on this path |
