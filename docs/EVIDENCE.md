# Evidence index

`evidence/` is an append-only record of what was run, where and what came back (project rule 7: files there are never edited or deleted, only added). It is large (about 130 MB, mostly screenshots) and mixes current and historical results. This page is the reviewer-facing guide: what to read first, what each artifact does and does not establish, and how to reproduce the cheap checks yourself.

**History:** this repository was published from a rewritten history (the Pexels photos were removed from every commit); old commit hashes quoted in the records below map to current ones in [`evidence/history-rewrite-2026-12-08.md`](../evidence/history-rewrite-2026-12-08.md).

**Corrections:** later findings that change how some rows below should be read are in [`evidence/errata-2026-12-08.md`](../evidence/errata-2026-12-08.md); the files themselves are unchanged.

Counts are per suite and are never summed. Every row names its environment: **local** (in-process or `scripts/devserver.mjs`), **draft** (a Netlify deploy alias with real Blobs), or **production**.

## Check it in one command
`npm run judge` ([`scripts/judge.mjs`](../scripts/judge.mjs)) re-runs typecheck, the 75 acceptance tests and the build, then re-reads every recorded file in the table below and confirms its count from the file, saying which results ran now and which are recorded. `--online` adds read-only requests to production. It creates no rooms and writes nothing except `dist/`.

## Current results (release `6b170ca631845ed2a3c48480`, 2026-12-07)

| Suite | Env | Result | Artifact | Establishes | Does not establish |
|---|---|---|---|---|---|
| Acceptance tests (`npm run test:g1`) | local, re-run 2026-12-07 in a clean checkout | **75/75**, 20.7 s | command below | Server and client logic against an in-memory Blobs fake that mirrors observed Blobs semantics | Behaviour on real Blobs or the platform |
| Multiplayer UI run (`scripts/ui-e2e.mjs`, 4 isolated browser contexts, 3 at 360×640) | local | 108/108 | `m3-ui-m5-final-2.json` | Full 4-layer game through the real UI | Physical phones |
| same | **draft `m5-draft`** | **106/106** | `m3-ui-m5-draft.json` | The same game on real Netlify Server and Blobs | Production itself |
| Solo demo (`scripts/demo-e2e.mjs`) | draft | 15/15, finale in 87 s | `m4-demo-m5-draft.json` | Demo reaches the finale within the 90 s target | |
| same | local | 15/15, finale in 61 s | `m4-demo-m5-final.json` | | |
| Visual audit (`scripts/visual-audit.mjs`) | local 105/105; draft 48/48 | pass | `m4-visual-polish-m5-final.json`, `m4-visual-polish-m5-draft-2.json` | Rendered contrast, overlap, long-note handling in light, dark and reduced motion | The draft run covers room-free pages only |
| M5 frontend checks (`scripts/m5-checks.mjs`, AT-M5-1) | local | 21/21 | `m5-checks-m5-final.json` | Links, keyboard order, one-room-per-create, My Gifts never shows a token | |
| Isolation (`scripts/g2-remote.mjs iso`, GitHub Actions run 47903202662) | **draft `m5-draft`, not production** | **11/11** | `g2-remote-iso-ci-47903202662.json` | Cross-room tokens refused on WS (4401) and HTTP (401); room Y received nothing while X played; every layer once per client; no author or future text in 36 frames | Production isolation. The workflow refuses production by design; server code is identical (backend diff empty) |
| Production smoke (run 47903142250) | **production** | headers present; 12/12 probe and legacy routes 404; foreign-origin POST 403; unknown room 404; WebSocket 1/1 | `m5-production-2026-12-07.md`, `m5-prod-smoke-m5-prod-http.txt`, `m5-prod-m4-remote-pong-m5-prod.json` | The deployed surface is locked down and live | |
| Manual celebration by the owner (3 independent desktop browser sessions; finale on a physical smartphone; keepsake opened offline) | **production**, 2026-12-08 | 13/13 owner-confirmed checkpoints | `manual-production-2026-12-08.md` | The released app works end to end for real participants; the keepsake is self-contained (artifact inspected: no script, no external references) | Timing on physical devices; manual reconnection; an independent usability study |
| Production solo demo | **production** | **13/15**, finale in **67 s** | `m5-prod-demo-m5-prod.json` | Real demo on production; hidden-author scan 0 violations in 37 frames; sims labelled | The 2 failures are the Netlify HUD CSP noise below |

### Reading the demo timings
The demo JSON has two numbers. The top-level `seconds` is the **whole script** (setup, screenshots, keepsake, replay): 84 s on production, 105 s on the draft, 67 s locally. The target check inside it, "the complete demo reaches the finale in N s (target ≤ 90 s)", is the figure quoted in the README: **67 s** production, **87 s** draft, **61 s** local.

### The two production failures (Netlify HUD)
On production the Free-tier platform injects `<script async src="/.netlify/scripts/hud…">` plus an inline style. Our CSP (`script-src 'self'; style-src 'self'`) blocks them, so Chrome logs CSP violations and two demo checks fail: "no console errors" and "no CSP violations". The recorded details name the blocked hashes (`sha256-BkKP2XO6…` script, `sha256-ytayYMRQ…` style). Neither comes from our code: the same checks report zero violations on the draft, which has no injection. `unsafe-inline` is deliberately not added. The same behaviour was recorded at the previous release (`g4-production-2026-12-06.md`) and in [SECURITY.md](../SECURITY.md).

## Synchronization (measured, and what it does not show)
From `notes` in the multiplayer UI runs, four headless browsers on one machine:

| Run | Spread between devices | Lateness after server `revealAt` |
|---|---|---|
| local, earlier (`m3-ui-m5-final.json`) | 0 to 1 ms | 12 to 34 ms |
| local, final (`m3-ui-m5-final-2.json`) | 0 to 3 ms | 9 to 37 ms |
| **draft** (`m3-ui-m5-draft.json`) | 0 to **56 ms** | **309 to 488 ms** |

The in-test pass condition is a 250 ms *spread* and it held. The product target of agreement "within 250 ms of server time" is **not demonstrated** on a deployed server, and physical phones were not measured.

## Not verified (state plainly)
- **Host recovery and lost create responses**: members can re-join with a saved key while their browser storage survives; the host has no recovery path and a lost create response leaves an orphan room (README, Known limitations).
- **Timing of deletion**: tested as eligibility times and sweeper logic (AT-RET-1), not observed as wall-clock deletion on production.
- **Physical phones** (gate G3, partly): the automated mobile runs are headless Chrome at 360×640. On 2026-12-08 the owner opened a finished production celebration on a physical smartphone and opened its keepsake offline ([manual record](../evidence/manual-production-2026-12-08.md)); a whole game played on phones, and reveal timing on phones, have not been run.
- **Production 429 UX**: rate-limit responses are tested in-process (AT-RL-1) but not observed on production.
- **A platform-forced WebSocket cut**: a redeploy mid-game was exercised on a draft (`g2-remote-restart-draft3.json`, 9/9) and the client reconnected, but a cut initiated by the platform itself has not been seen.
- **Isolation on production**: run on the draft instead (above).
- **Independent security review**: none. Mutation checks, below, are the project's own.

## Reproduce locally
No account, credentials, network services or spend are needed.

```bash
git clone https://github.com/osodotsol/who-wrapped-this.git && cd who-wrapped-this
npm ci
npm run typecheck                        # tsc, clean
npm run test:g1                          # expect: tests 75, pass 75, fail 0 (about 20 s)
npx vite build                           # expect JS about 78.5 kB (27.6 kB gzip), CSS about 51.2 kB (12.5 kB gzip)
node scripts/devserver.mjs 8898 &        # full app and WebSocket hub, in-memory store
export TAG="repro-$(date +%Y%m%d-%H%M)"   # REQUIRED: unique, see below
# export CHROME_PATH="/path/to/chrome"   # needed unless Chrome/Edge is in a default Windows location
node scripts/ui-e2e.mjs http://localhost:8898     # writes evidence/m3-ui-$TAG.json, m4-keepsake-$TAG.html, m3-shots/$TAG/
node scripts/demo-e2e.mjs http://localhost:8898   # writes evidence/m4-demo-$TAG.json
```
**Set a unique `TAG`.** Without it the scripts use `local`, which overwrites the recorded `*-local.*` evidence files (append-only history). New `repro-*` files can be deleted afterwards.

A clean checkout run on 2026-12-07 gave: `npm ci` ok, typecheck clean, 75/75, build ok, and built `assets/index-B9obaT9z.js` and `assets/index-ksghwXvz.css`, the same hashed names production serves.

Read-only checks against production (no rooms are created):
```bash
curl -s  https://who-wrapped-this-n1.netlify.app/api/health
curl -sI https://who-wrapped-this-n1.netlify.app/ | grep -iE 'content-security|x-frame|x-content|referrer'
for p in state cas author; do curl -s -o /dev/null -w "$p %{http_code}\n" https://who-wrapped-this-n1.netlify.app/api/$p; done   # 404 each
```
Remote suites that **create rooms** (`g2-remote.mjs`, `demo-e2e.mjs` against a URL) are limited to 5 creations per hour per IP and are run from GitHub Actions against exact allowlisted hosts (`.github/workflows/`).

## Test index: where each property is proven
| Property | Tests (`scripts/accept/`) |
|---|---|
| Create-once and CAS semantics, races | `g1.test.ts` AT-CAS-1 |
| State machine, outage catch-up, expiry, delete | `g1.test.ts` AT-ST-1 |
| Auth, roles, join rotation | `g1.test.ts` AT-AUTH-1 |
| One guess per layer, late and own-note refused | `g1.test.ts` AT-GU-1 |
| Rate limits, caps, idempotency | `g1.test.ts` AT-RL-1 |
| Probe disabled | `g1.test.ts` AT-PROBE-1 |
| Crash before and after every write | `crash.test.ts` AT-CRASH-1 |
| Hidden author, shuffled order, host has no extra power, errors do not echo ids | `ha.test.ts` AT-HA-1, AT-HA-2 |
| WebSocket auth, per-member versioned pushes, synchronized reveals, resume, isolation, restart, retention | `g2.test.ts`, `rt.test.ts` |
| Reveal gate cannot run ahead of the server clock | `g2.test.ts` EQUIV-1 |
| Client clock, version gating, connection behaviour, accessibility, CSP and headers | `client.test.ts` |
| Recipient seat | `m3.test.ts` AT-RCP-1 |
| Keepsake escaping, demo driver | `m4.test.ts` AT-KS-1, AT-DEMO-1 |
| Group summary scoring helper | `scores.test.ts` |

Mutation checks: `g1-mutation-2026-12-04.md` and `g4-local-mutation-2026-12-06.md` apply deliberate faults (for example "reveal gate exposes the current layer", "clock-skew mutant") and record that the suite catches each; the later run found one real gap (`fooled` attribution) and added `scores.test.ts`. These are the project's own fault-injection runs, not a third-party mutation tool.

## Real-Blobs and deploy records (historical but still authoritative for what they cover)
| Artifact | What it shows |
|---|---|
| `N1-progress.md`, `n1-verdict.json`, `smoke-*.json/.log` | The first feasibility probe: Blobs conditional writes, WebSocket behaviour and clock skew on Netlify (including the 404-on-missing-key quirk). Probe code is now disabled by default. |
| `g2-remote-main-m3-draft.json`, `g2-remote-two-draft.json` | Full game and two live instances on real Blobs |
| `g2-remote-restart-draft3.json` | Redeploy mid-game: clients reattach to the new boot, every layer once, versions monotonic, no leaks (9/9) |
| `g2-remote-restart-draft.json`, `…draft2.json` | **Failed runs, kept as history**: the test clients never sent keepalives (close 4408); a test bug, fixed and documented in API.md |
| `g2-remote-iso-draft3-iso2…5.json` | **Failed or blocked runs, kept as history**: network degradation and then the 5 per hour create allowance |
| `g2-remote-iso-ci-47708329647.json`, `g4-ci-health-47708329647.json` | Isolation 11/11 on the previous release's draft |
| `g4-production-2026-12-06.md` | First production deploy (`6b15eafffb98780416c58638`, the rollback target; the project has made two production deploys in total) |
| `m5-production-2026-12-07.md`, `m5-production-deploy.json` | This release (deploy `6b170ca631845ed2a3c48480`) |
| `errata-2026-12-08.md` | Corrections to earlier statements (synchronization, recovery, storage keys, deploy count, personal data, expiry timing, reproduction commands, licences) |
| `manual-production-2026-12-08.md` | Owner's manual production celebration, artifact checks, scope |
| `photo-provenance-2026-12-08.md` | All nine photos byte-identical to Pexels' own renditions; licence terms; why the files are fetched rather than committed |
| `publication-review-2026-12-07.md` | Secret scan of all reachable history (gitleaks 8.30.1: 2 false positives), screenshot review and open publication items |
| `m3-ui-run1…3.json` | Early UI runs with failures, kept as history; later runs fixed them |

Deploy JSON files contain the Netlify site id and project URLs; these identify the project but are not credentials.

## Screenshots
`docs/screens/` holds the README screenshots: captures of the M5 build and of the demo run (`evidence/m4-shots/m5-final/`, converted to JPEG, the finale cropped), plus `production-finale-phone.jpg`, the owner's production phone screenshot cropped to remove the status bar and all personal messages. `evidence/m3-shots/`, `m4-shots/`, `m5-shots/` hold every UI run's captures: the same screens repeated across runs, so most files differ only slightly. They are documentation of runs, not marketing images. All 598 distinct PNG/JPG screenshots were OCR-scanned and viewed for credentials and personal information; method, findings and limits are in [`evidence/publication-review-2026-12-07.md`](../evidence/publication-review-2026-12-07.md).

## Fingerprints
Evidence is identified by Git history rather than separate checksums. Production deploy id, the CI run ids above, and the content-hashed bundle names give independent anchors: a reviewer can compare `index-B9obaT9z.js` served by production with a clean build.
