# Third-party notices

This file carries the licence notices for third-party material that is copied into this repository or that its build depends on. The project's own source licence is not yet chosen (see [README](README.md#licence-and-attribution)).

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
Pexels License; see [`public/img/CREDITS.md`](public/img/CREDITS.md). **Redistribution in a public repository is not cleared.**
