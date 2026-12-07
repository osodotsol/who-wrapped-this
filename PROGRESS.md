# PROGRESS

## Budget
Dev hours: see log. Credits 0/300 used (limit 30) as last checked 2026-12-05 (not re-verified since). Production deploys 0/1. Draft deploys: 5 (N1) + n1-draft redeploys m4-a, m4-b, draft3. Spend $0.

## Log
- **N1 (2026-12-04)** PASS with caveats. `evidence/N1-progress.md`, `n1-verdict.json`, `smoke-*`, `deploy-draft*.json`.
- **N2 (2026-12-04)** Foundation docs + 4 skills; probe gated.
- **N3 / M1 (2026-12-04)** Docs reconciled to the layered game; engine, HTTP layer, in-memory Blobs fake, 27 acceptance tests. **G1 passed locally.** Evidence: `evidence/g1-run-2026-12-04.log`, `evidence/g1-mutation-2026-12-04.md`. Code: `netlify/server/{index,app,probe}.ts`, `lib/{engine,store,rt,types,util}.ts`; tests `scripts/accept/` (`npm run test:g1`, `npm run typecheck`).
  - Defects found by the new tests and fixed: (1) crash between last guess and early-reveal commit stalled a layer → `settle()` self-heals; (2) importing `index.ts` crashed without Blobs env → lazy store; (3) test-suite gap on abandoned note projections → test added, mutant caught.

## Unresolved checks (close or accept before G4)
1. ~~Remote probe still public~~ **CLOSED at G2** (deploys deleted). Was: (verified read-only 2026-12-04: `n1-draft*` aliases answer 200, site login protection off). They run the OLD probe with unauthenticated write/delete routes. Owner action: re-enable protection or delete `who-wrapped-this-n1`. The gated code is not deployed (no-deploy rule).
2. ~~**Real Blobs untested for the new code**~~ **CLOSED at G2/M4** (real-Blobs draft runs). Was: **Real Blobs untested for the new code**: the adapter is type-checked against `@netlify/blobs` and mirrors N1 semantics, but the engine has only run on the in-memory fake. First real run = G2 draft (needs protection handled first).
3. **Production deploy** untested; credit cost unknown (drafts 0).
4. **Forced instance restart** unobserved (same alias redeploy reuses the instance); new-alias worked in N1.
5. **WS limits** (duration/idle/concurrency on Free), **blob list latency** (snapshot does ~members+3 reads; results ≤ layers reads), **scheduled cleanup**: unmeasured.
6. **Orphan rooms**: a create whose response is lost leaves an unreachable room that only expires if touched; no sweeper yet (bounded by 14-day TTL only if touched). Decide at M4 (index blob or scheduled function).
7. **Ghost members**: a join whose response is lost *and never retried* leaves a member who can't guess; reveal then falls back to the guess timer. Acceptable; surfaced in UI as "waiting".
8. **Rate limits are in-memory** (single instance, reset on restart); durable caps are the hard guard.
9. **Billing page** eyeball by owner still pending.
10. `smoke.mjs` only works against a target with the probe enabled; keep out of public deploys.

- **M2 / G2 (2026-12-05)** WS hub (auth, per-layer synchronized reveals, resume), reconcile ticker, caches, sweeper/retention, probe gated and old public probe deleted, caps. 45/45 local tests, tsc clean. Real-Blobs draft runs: main, iso, two-instance, probe (evidence/g2-remote-*.json); parallel notes/guesses atomic on real service. Restart (draft3) PASS: redeploy mid-game, clients re-attach to new boot, every layer once, versions monotonic, no leaks; earlier two runs failed from a test-client keepalive gap (clients must ping ≤60 s; documented in API.md). Platform-initiated socket cut still unobserved. 0 production deploys, 0 credits used.
  - Found+fixed on real draft: late reveals (cache), duplicate-note race (derived ids), duplicate hello frame, unauth lazy transitions.
  - Open: start-vs-note race window only proven locally; caps phase and re-run of `main` on final build pending creation-budget refill; no production deploy yet (G4).

- **M3 (2026-12-05)** Mobile-first UI built on the real contracts: landing, create, invite/join (recipient seat without a note), collect/wrap, waiting room, guess (hanging tags), synchronized countdown + ink stamp, finale (awards, scoreboard, memory wall), connection badge, reload recovery. No keepsake file (M4), no demo (M4), no deploy.
  - Tests: `npm run test:g1` 67/67 (new: `client.test.ts` clock/version/connection/contrast/CSP, `m3.test.ts` recipient). UI: `scripts/ui-e2e.mjs` on `scripts/devserver.mjs`, 4 isolated headless-Chrome devices (3 at 360×640), full 4-layer game through the UI: see `evidence/m3-ui-*.json` + `evidence/m3-shots/`. Remote main regression: `evidence/g2-remote-main-m3-draft.json`.
  - Findings: `netlify dev` rewrites Host so the same-origin guard 403s browsers (real draft verified fine, D34); guesses/notes never push (3 s sync, D31); `navigator.vibrate` logs a warning before a tap (gated).
  - hidden-author-review (client): authors only from `reveals`; WebSocket frame scan 0 violations; no stamp/author in any DOM before the reveal; no console logging; no HTML parsing of user text.
  - Open: physical phones (G3), frontend never served from the real platform yet (draft deploy needs your OK), fonts are system stacks (look varies by OS).

- **M4 (2026-12-05)** M3 closure + keepsake + solo demo. Competitive UI removed (D37). Keepsake = standalone escaped HTML (D38). Demo client-driven on the real API, labelled (D39).
  - Tests: `npm run test:g1` 73/73 (new `m4.test.ts`). Local: `ui-e2e` 104/104, `demo-e2e` 16/16 (71 s).
  - Draft deployed twice to `n1-draft` (m4-a, then m4-b after fixing a 94 s demo and a closing-socket console warning): final `ui-e2e` 103/103, `demo-e2e` 81 s 15/15; probe routes 404; Origin guard same 400 / foreign 403 / WS 101 / WS foreign 403; production URL 404.
  - Credits 0/300 before and after; production deploys 0/1; spend $0. Evidence: `m4-*.json`, `m4-deploy-1.json`, `m4-shots/`, keepsake samples.
  - Open: physical phones (G3).

- **M4 visual polish closure (2026-12-06)** Draft3 deployed earlier (`evidence/m4-deploy-3.json`, https://n1-draft--who-wrapped-this-n1.netlify.app). Local: typecheck clean, `test:g1` 73/73. Remote already green: visual audits (light/dark/reduced), `m4-remote-pong-draft3.json` 1/1; iso `g2-remote-iso-draft-m4c.json` 10/11, the one fail being a test bug (counted keepalive pongs as leaks), fixed in `g2-remote.mjs` (pongs excluded).
  - Exit 137 = SIGKILL from outside (interrupted session); no OOM/crash evidence in repo, root cause unproven.
  - Re-run blocked: a transient network degradation (RTT 200–1200 ms, WS auth_timeout, fetch failed) killed iso2/iso3, then the 5/hour per-IP create allowance was spent (iso4/iso5 = 429). Pending: corrected iso, `demo-e2e` (2 creates), `m4-remote-checks ratelimit`. Not run; no claim made.
  - Credits and production deploys not re-checked this session (last known 0/300, 0/1). No new deploy.

- **G4-local (2026-12-06)** No network, no rooms, no deploy. typecheck clean; `test:g1` 74/74 (3 consecutive full runs; one earlier run showed 1 unreproduced failure). Mutation: 8 mutants, all caught after adding `scores.test.ts` (one real test gap: `fooled` attribution); `evidence/g4-local-mutation-2026-12-06.md`. `vite build` OK (js 53.6 kB, css 27 kB, no probe code or secret keys in bundle; `authorId` only in post-reveal rendering). Config: deps exact-pinned, probe 404 unless flag, server logs error name only, CSP meta strict, `.env`/settings ignored.
  - Release blockers still open: (1) remote regressions iso / demo / rate-limit not completed (network + 5/h create cap; see entry above); (2) credits and billing not re-verified; (3) static pages have no response headers (CSP is meta-only so `frame-ancestors` is unenforced; planned for M5, SECURITY.md); (4) G3 physical phones; (5) production deploy untested, restart/platform socket cut unobserved; (6) your approval for the one production deploy.

- **G4 follow-up (2026-12-06)** Static security headers via `public/_headers` (CSP + frame-ancestors, nosniff, no-referrer, X-Frame-Options, Permissions-Policy); test AT-HDR-1 keeps it in step with the meta CSP; `test:g1` 75/75, typecheck, build OK. Draft4 deployed to `n1-draft` (credits 0/300 before and after, prod deploys 0/1); headers, probe 404s, origin guard verified live; `npm audit` prod 0 / dev-only 12 (netlify-cli transitive). Evidence `g4-draft4-checks-2026-12-06.md`.
  - Flake review: the one unreproduced failure is most likely a wall-clock window in the real-timer tests (`g2.test.ts` 150 ms auth deadline / 300-500 ms sleeps, `rt.test.ts` 8 s finale) under CPU load; unconfirmed, not reproduced in 5 later full runs. Not changed.
  - Still open: deployed iso (draft4 attempt failed on network, `fetch failed`), demo, rate-limit regressions; G3 phones; billing page eyeball; production deploy approval. Release blocker 3 (headers) is closed.

- **G4 resume (2026-12-06)** Network failed the stability gate for 8 min (see `evidence/g4-resume-2026-12-06.md`); deployed iso/demo/rate-limit regressions still NOT run. Verified without rooms: prod URL 404, no production deploy, no probe flag anywhere, credits 0/300. No code or deploy changes. Verdict: not release-ready (regressions + G3 + billing eyeball + approval pending).

- **G4 risk assessment (2026-12-06)** `evidence/g4-risk-assessment-2026-12-06.md`: server code identical to the m4-b build that passed remote (git diff netlify empty); no open product defect; failures were network/429. Recommendation: conditional GO after one clean remote A+B (isolation) pass, owner approval, G3/billing accepted or done. No code, deploy, or rooms.

- **G4 mandatory remote gate A+B PASSED (2026-12-06)** Private repo https://github.com/osodotsol/wwt-who-wrapped-this (secret scan of 596 files / 9 commits clean first). Manual workflow `remote-iso` run 47708329647 (GitHub-hosted runner, single attempt, preflight GET / x5 <3 s, draft-only base guard): **iso 11/11** against draft4 (build m4-b): cross-room WS 4401 and HTTP 401, room Y only pongs during X's game, X reveals only X notes, every layer once per client, no author/future text in 36 frames. Evidence `evidence/g2-remote-iso-ci-47708329647.json`, `g4-ci-health-47708329647.json`. Creates used: 2 (fresh runner IP). Credits 0/300 after; production deploys 0/1; spend $0 (Free private-repo quota; ~1 min of runner time).
  - Still not run remotely: demo (C) and 429 UX (D); G3 phones; billing page eyeball; owner approval for the single production deploy.

- **G4 PRODUCTION RELEASE (2026-12-06)** One production deploy done: https://who-wrapped-this-n1.netlify.app (deploy 6b15eafffb98780416c58638, same sources as draft4). Smoke from GitHub Actions: frontend, API health, headers, 12/12 probe 404s, origin 403, WebSocket pong 1/1, judge demo finale 70-74 s with 13/15 checks twice; the 2 failing checks are Netlify's injected `/.netlify/scripts/hud` inline script/style blocked by our CSP (platform behaviour, accepted). Credits 0/300 after, prod deploys 1/1, spend $0. Record `evidence/g4-production-2026-12-06.md`. Deferred: 429 UX, socket cut, prod iso/AT-PER-1 rerun, G3 phones, billing eyeball. Repo https://github.com/osodotsol/wwt-who-wrapped-this (private; workflows remote-iso, smoke).

- **M5 frontend transformation (2026-12-07)** Editorial gifting identity replaces the cartoon UI (spec `docs/DESIGN.md`, D40): marketing homepage (floating nav, hero with illustrative chat, concept, how-it-works previews, Holidays 2026 campaign, occasions mosaic, in-browser sample reveal, keepsake, accurate FAQ, footer), My Gifts (`#/gifts`, server-verified records), 3-step create, envelope invitation, Gift Room (Overview/People/My notes), forest celebration stage with signature-line stamp, "Look how loved you are." memories, restyled keepsake and demo intro. Self-hosted OFL fonts + 9 Pexels photos (`public/img/CREDITS.md`). **Backend diff: none**; CSP/headers unchanged.
  - Local results on final build: typecheck clean; `test:g1` 75/75; `ui-e2e` 108/108 (4 devices, stamps 0-1 ms apart); `demo-e2e` 15/15 (61 s); `visual-audit` 105/105 (light/dark/reduced: rendered AA contrast, no decoration over text, 280-char note never covered); `m5-checks` 21/21 (AT-M5-1). Evidence: `evidence/m5-shots/`, `evidence/m3-shots/m5-final*/`, `m5-checks-*.json`, `m3-ui-m5-final*.json`.
  - Fixed on the way: keepsake always printed the generic occasion line (room passed the label, not the value); dangling `aria-labelledby` on 3 sections; dark-mode nav/paper contrast; timer ring over seconds. hidden-author-review (client): authors only from `reveals`; My Gifts reads snapshots only; sample reveal is fixed fictional data with no API call.
  - Open: G3 physical phones; full-page 360 screenshot stitching repeats content (capture tool artefact, viewport shots used); create has no server idempotency key (unchanged API).
