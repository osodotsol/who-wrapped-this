# Photograph provenance and licence check, 2026-12-08

## What was checked
For each of the nine photographs in `public/img/`, the exact file the live site serves was compared with the rendition Pexels' own image CDN returns for the photo id in `public/img/CREDITS.md`:

`https://images.pexels.com/photos/<id>/pexels-photo-<id>.jpeg?auto=compress&cs=tinysrgb&w=<width>&fm=webp`

| File | Pexels id | Width | SHA-256 (site file = Pexels rendition) | Embedded creator metadata |
|---|---|---|---|---|
| hero.webp | 5935249 | 1400 | `5f0ed7d7709705c12c3915ddd481b2b00c71c6ad4d5a62ac1b4a232bf2ffe0e1` | none |
| holiday.webp | 1687045 | 1600 | `d89b973f51d1c4c38d06be3c2149a15b474612aefd951d1ca0c3aab8f1aa42f1` | none |
| concept.webp | 5810673 | 1000 | `45ba624c4df26bb214ec73ccc3ad7c43405a2468e7c65add592560985a2a4b30` | none |
| occ-birthday.webp | 32333375 | 760 | `2c6a881cc9f4933ed2cb7f6a7c156f23b10ef65333faca70336787c62860b722` | www.renatocardosofotografo.com.br |
| occ-holiday.webp | 6334837 | 760 | `eafba05eb87c319abdc73ad0643f4f5277c0504eef78536fe0ca9627f7f441fa` | none |
| occ-anniversary.webp | 8770143 | 760 | `873058aba2f50bad7ea032a5a4eb70f0868e27d2c1d3e739c72a2c4b06338ad0` | taras_chaban |
| occ-congrats.webp | 7944232 | 760 | `317a04fa84322e6da28b4f0f3200e2762ebf4e465a647a8d409ffe6105078acf` | MAZKO VADIM (mazkovadim.com) |
| occ-farewell.webp | 5638813 | 760 | `f46fa3165c12a747ab4fcd8d67ea3ce2f97af19b1d4a34fc01bf018d7e961552` | none |
| occ-thanks.webp | 10660565 | 760 | `5d6a9486ea18901cced63008e7fe44e92adb1ebb539d5a7711fc347e2112bb5e` | none |

Result: **9 of 9 byte-identical**. Every photograph is an unmodified Pexels rendition of the listed photo, so its source and licence (the Pexels License) are established.

## Licence terms that decide the question
Read on 2026-12-08 from https://www.pexels.com/license/ and https://www.pexels.com/terms-of-service/ ("Last updated: October 20th, 2026"):
- Licence page: "All photos and videos on Pexels are free to use." "Attribution is not required." Allowed uses include a website. Not allowed: "Don't redistribute or sell the photos and videos on other stock photo or wallpaper platforms."
- Terms §5: the licence is a right "to download, use, copy, modify or adapt the Content for commercial or non-commercial purposes", conditional on avoiding the prohibited uses, including: "You cannot sell or distribute the Content (either in digital or physical form) on a Standalone basis." Standalone means "no creative effort has been applied to the Content and it remains in substantially the same form"; "resizing or cropping the Content remains Standalone use".
- Terms §8 prohibits "bulk, large-scale or systematic copying" without permission.

## Conclusion and action
- **The website's use is permitted**: the photos are shown inside an original design with text and layout, which is not standalone use, and no endorsement is implied (the site states the people are stock models, not customers).
- **Keeping the files in a public source repository is not clearly permitted**: anyone could download them there as standalone image files in the same form Pexels serves them. No permission for that was found, and none is claimed.
- **Action taken**: the photographs are no longer tracked in the repository (`.gitignore`). `scripts/fetch-photos.mjs` downloads the same nine renditions from Pexels on demand and verifies each SHA-256, so a clean checkout still builds a byte-identical site. Fetching nine individual photos for the project's own site uses the licence's right to download and use content; it is far from the "bulk, large-scale or systematic copying" the Terms restrict. The live site and the owner's local deploy copy are unchanged.
- **Remaining owner decision**: earlier commits still contain the nine files. Before the repository is made public, either publish a history without them or rewrite the history; neither was done here.
