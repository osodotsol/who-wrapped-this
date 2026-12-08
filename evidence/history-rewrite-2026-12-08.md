# History rewrite, 2026-12-08

Before this repository was made public, the nine Pexels photographs (`public/img/*.webp`) were removed from every commit, because the Pexels Terms do not allow distributing the files on a standalone basis ([photo provenance](photo-provenance-2026-12-08.md), decision D41).

## What changed
- Only those nine files were removed. Every commit keeps its author, committer, dates, message, code and evidence; the old and new trees were compared pair by pair and differ only in those files. Commit hashes change, because history was rewritten with `git filter-branch`.
- This repository is a new GitHub repository created from the rewritten history. The earlier repository, `osodotsol/wwt-who-wrapped-this`, stays private as an archive: it keeps the original history and the GitHub Actions runs and artifacts that older evidence records cite by id (for example run `47903202662`).
- A complete offline backup of the original history is held privately by the owner and is not published.
- Older evidence files are append-only and still quote the original commit hashes; use the table below to find the commit in this repository. They also still link to the earlier repository's name in places.
- Because the photos are no longer in history, a checkout of an old commit builds without them; run `npm run photos` to fetch them ([README](../README.md#getting-started)).

## Why a new repository
A force-push to the earlier repository would not remove the old commits from GitHub: an unreachable commit remains retrievable by its hash (checked on 2026-12-08 by deleting the only branch that pointed to a test commit; the API still returned it). Removing them requires GitHub Support, so a clean repository was used instead.

## Old to new commit hashes
The last row is the unpublished local branch `privacy-runtime`, listed for completeness only.

| Original | Rewritten | Date | Subject |
|---|---|---|---|
| `dc72eb5` | `dc72eb5` | 2026-12-05 | N1-M3: Who Wrapped This? server (M1/M2) and mobile UI (M3) |
| `325497f` | `325497f` | 2026-12-05 | M3 closure + M4: no competitive UI, downloadable keepsake, solo demo with labell |
| `38a89ac` | `38a89ac` | 2026-12-05 | M4: faster demo pacing, socket-state guard, draft m4-b evidence and docs |
| `d548c3d` | `d548c3d` | 2026-12-06 | M4 visual polish (draft3), iso test excludes keepalive pongs, remote checks scri |
| `93b853c` | `93b853c` | 2026-12-06 | G4 local: mutation run, scoresOf attribution test, reconcile progress |
| `3d857d3` | `3d857d3` | 2026-12-06 | Static security headers via public/_headers (CSP with frame-ancestors, nosniff,  |
| `bc9ca84` | `bc9ca84` | 2026-12-06 | G4: draft4 deploy, live header and probe checks, audit, docs reconciled |
| `b76ce3f` | `b76ce3f` | 2026-12-06 | G4 resume: network gate failed, production config verified, no rooms created |
| `a27795a` | `a27795a` | 2026-12-06 | G4 risk-based release assessment |
| `09f8879` | `09f8879` | 2026-12-06 | CI: manual remote-iso workflow (assertions A+B against a draft only) |
| `95c37be` | `95c37be` | 2026-12-06 | G4: CI isolation A+B 11/11 on draft4 via GitHub Actions; records |
| `109e239` | `109e239` | 2026-12-06 | CI: smoke workflow locked to our hosts; cdp --no-sandbox under CI |
| `131906f` | `131906f` | 2026-12-07 | CI: demo-only option, full failure detail, slimmer artifact; production deploy r |
| `4d00510` | `4d00510` | 2026-12-07 | G4 production release record: deploy, smoke results, known Netlify HUD CSP inter |
| `d528113` | `f441878` | 2026-12-07 | M5 frontend transformation: editorial gifting identity, My Gifts, 3-step create, |
| `e08374b` | `27b93d5` | 2026-12-07 | M5 draft deploy record: m5-draft remote ui-e2e 106/106, demo 15/15, visual audit |
| `5937e4d` | `f150384` | 2026-12-07 | Release compliance: explicit privacy disclosure, exact-URL verification workflow |
| `ffdb4d8` | `1460700` | 2026-12-07 | M5 production release record, README, frontend map, screenshots, CI evidence |
| `9310b2b` | `ce3d5d9` | 2026-12-07 | Revert unrelated vendor skill refreshes swept into ffdb4d8 |
| `5cf3a2b` | `ed0037f` | 2026-12-07 | D2 documentation: README as technical entry point, evidence index, AI usage, rec |
| `fc8e364` | `cbbc653` | 2026-12-08 | D4 documentation: corrections, vendor notices, errata, reproducible commands |
| `f30e924` | `bf0c099` | 2026-12-08 | D5 public documentation: product README, judge helper, manual validation, photo  |
| `f7da6da` | `a3b08d8` | 2026-12-08 | D6 publication: MIT licence, repository metadata, security and licence sections |
| `bb45bd6` | `d176998` | 2026-12-08 | Runtime: accurate website privacy wording (local only, not deployed) |
