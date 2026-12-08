# AI usage

This project was built with an AI coding agent under the owner's direction. This page says what that means, so reviewers can weigh the repository accordingly.

## What was used
- **Claude Code** (Anthropic's CLI agent, running in VS Code) with Claude models (Opus 5.5 and Sonnet 5.5 are named in the commit trailers). Every commit in this repository carries a `Co-Authored-By: Claude …` trailer.
- Claude Code sub-agents were used for web research, such as reading the Netlify Unwrapped rules. The record available when this page was written does not show them writing product code.
- No AI runs inside the product. The app makes no model calls, has no AI-generated content at runtime, and ships no AI services or keys.

## Who did what
- **Owner (human):** chose the product idea and constraints (zero spend, no accounts, mobile first, Netlify Server and Blobs), set the milestone gates and the release boundary, approved the visual design, and authorized the single additional production deploy and the push to GitHub. The agent was told to stop for approval at design, deployment and publication points.
- **AI agent:** wrote most of the source code, tests, scripts, CI workflows, documentation and design implementation, ran the checks, and recorded the results in `evidence/` and `PROGRESS.md`.
- This description is based on the repository and the working record. The owner should correct it if it understates or overstates their own contributions before publishing.

## How the output was checked
Correctness claims are backed by executable checks rather than by the agent's say-so: 75 in-process acceptance tests with mutation checks, browser runs against local and deployed builds, remote runs from GitHub Actions, and recorded evidence ([docs/EVIDENCE.md](docs/EVIDENCE.md)). The tests were also written by the agent, so they check the agent's reading of the requirements; they are not an independent audit. No independent human security review has been done.

## Repository files that are agent configuration
- `AGENTS.md`, `CLAUDE.md`, `SKILLS.md`: project rules for coding agents (canonical rules in `AGENTS.md`).
- `.claude/skills/`: agent skills. Four are project-specific (`hidden-author-review`, `netlify-blobs-cas`, `room-state-machine`, `smoke-gate`). The `netlify-*` skills are Netlify's generated agent documentation and are third-party material, not project code.

## Third-party material
- Photographs: Pexels License, listed with source pages in [public/img/CREDITS.md](public/img/CREDITS.md). The files are not committed: `scripts/fetch-photos.mjs` downloads the exact renditions from Pexels and verifies them (`evidence/photo-provenance-2026-12-08.md`). Three of the nine files embed their photographers' names in metadata (the other six carry no creator fields); Pexels does not require attribution.
- Fonts: Bricolage Grotesque and Newsreader, SIL Open Font License 1.1, texts in [public/fonts/](public/fonts) (`OFL-bricolage.txt`, `OFL-newsreader.txt`).
- Brand mark, wordmark, wax seal, envelopes, stamp and patterns: original CSS and SVG made for this project.
- Netlify agent skills in `.claude/skills/netlify-*` (16 directories): Netlify's documentation, MIT, © 2025 Netlify, from the `netlify/context-and-tools` repository's published licence. Notice in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). The files were delivered by the Netlify CLI's skills mechanism and were not byte-compared with that repository.
- npm dependencies (exact-pinned in `package.json`): `@netlify/blobs` (MIT, © 2022 Netlify), `@netlify/server` (MIT; the package ships no licence file), `vite` (MIT), `netlify-cli` (MIT, © 2016 Netlify), `typescript` (Apache-2.0). They are not copied into this repository; notices are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Transitive dependencies were not individually audited.

## Source licence
The original source code, documentation and original assets are released under the [MIT Licence](LICENSE) (© 2026 Oti Samuel Osondu), with the owner's authorization. Third-party material keeps its own licences as listed above and in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md); the MIT Licence does not cover it. `package.json` carries the matching `license`, `author` and `description`.

The Netlify Unwrapped rules (read 2026-12-07) set no repository, licence or AI-disclosure requirement: a code link is optional, and AI-assisted apps count as the entrant's own work when they directed and reviewed the build. This page exists for transparency, not because the rules demand it.
