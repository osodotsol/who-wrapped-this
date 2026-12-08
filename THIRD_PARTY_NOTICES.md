# Third-party notices

This file carries the licence notices for third-party material used by this project: material copied into the repository, packages its build depends on, and media the site displays. The project's own original code, documentation and original assets are under the [MIT Licence](LICENSE); this file lists what that licence does **not** cover. Screenshots in `docs/` and `evidence/` show the app with the photographs and fonts below in place.

## Netlify agent skills (copied into the repository)
`.claude/skills/netlify-access-control`, `netlify-agent-runner`, `netlify-ai-gateway`, `netlify-blobs`, `netlify-caching`, `netlify-config`, `netlify-database`, `netlify-deploy`, `netlify-edge-functions`, `netlify-forms`, `netlify-frameworks`, `netlify-functions`, `netlify-identity`, `netlify-image-cdn`, `netlify-mcp-servers`, `netlify-server` are Netlify's agent documentation, published in the repository `netlify/context-and-tools` under the licence below. They reached this repository through the Netlify CLI's agent-skills mechanism; they were not byte-compared with that repository, so local copies may be newer or older than the published ones. They are documentation for coding agents, not part of the shipped application. The other four skills (`hidden-author-review`, `netlify-blobs-cas`, `room-state-machine`, `smoke-gate`) are original to this project.

```
MIT License

Copyright (c) 2025 Netlify

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## npm packages (not copied; installed by `npm ci`)
Versions and licences were read from the installed packages on 2026-12-08. Copies of their licence files ship inside each package in `node_modules/`. Transitive dependencies are not listed or audited here.

| Package | Version | Licence | Copyright line in the package |
|---|---|---|---|
| `@netlify/blobs` | 11.1.12 | MIT | Copyright (c) 2022 Netlify <team@netlify.com> |
| `@netlify/server` | 0.1.6 | MIT (declared in `package.json`; the package contains no licence file) | none shipped; repository `netlify/primitives` |
| `netlify-cli` (dev) | 27.23.0 | MIT | Copyright (c) 2016 Netlify <team@netlify.com> |
| `vite` (dev) | 8.4.1 | MIT | Copyright (c) 2019-present, VoidZero Inc. and Vite contributors |
| `typescript` (dev) | 5.9.3 | Apache-2.0 | Licence file and `ThirdPartyNoticeText.txt` ship in the package (Microsoft Corp.) |


## Fonts
Bricolage Grotesque and Newsreader, SIL Open Font License 1.1: [`public/fonts/OFL-bricolage.txt`](public/fonts/OFL-bricolage.txt), [`public/fonts/OFL-newsreader.txt`](public/fonts/OFL-newsreader.txt).

## Photographs
The site shows nine photographs from [Pexels](https://www.pexels.com), used under the [Pexels License](https://www.pexels.com/license/) and the Pexels [Terms](https://www.pexels.com/terms-of-service/) (§5 content licence). Attribution is not required; credit is given anyway.

| File | Photo on Pexels | Creator named in the file's metadata |
|---|---|---|
| hero.webp | [5935249](https://www.pexels.com/photo/excited-young-diverse-friends-celebrating-birthday-of-cheerful-woman-on-terrace-5935249/) | |
| holiday.webp | [1687045](https://www.pexels.com/photo/woman-doing-gift-wrapping-1687045/) | |
| concept.webp | [5810673](https://www.pexels.com/photo/close-up-shot-of-two-people-holding-a-wrapped-gift-with-a-ribbon-5810673/) | |
| occ-birthday.webp | [32333375](https://www.pexels.com/photo/joyful-birthday-celebration-with-friends-and-cake-photo-by-alexander-mass-32333375/) | www.renatocardosofotografo.com.br |
| occ-holiday.webp | [6334837](https://www.pexels.com/photo/woman-holding-a-christmas-present-6334837/) | |
| occ-anniversary.webp | [8770143](https://www.pexels.com/photo/happy-elderly-couple-8770143/) | taras_chaban |
| occ-congrats.webp | [7944232](https://www.pexels.com/photo/low-angle-photo-of-fresh-graduates-7944232/) | MAZKO VADIM |
| occ-farewell.webp | [5638813](https://www.pexels.com/photo/ethnic-guy-offering-toast-at-dinner-with-friends-5638813/) | |
| occ-thanks.webp | [10660565](https://www.pexels.com/photo/close-up-of-womans-hands-holding-letter-10660565/) | |

Photographers are credited on each linked Pexels page. The files are **not stored in this repository**: `node scripts/fetch-photos.mjs` downloads the exact renditions the site serves from Pexels and checks their SHA-256 ([provenance record](evidence/photo-provenance-2026-12-08.md)). They are not covered by any licence applied to this project's own code, and the people shown are stock models who do not endorse the product.
