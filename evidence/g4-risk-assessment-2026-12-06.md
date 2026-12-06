# G4 risk-based release assessment (2026-12-06)
Analysis only: no code change, no deploy, no room created (one GET /api/health).

## 1. What changed since the last fully remote-tested build
| Build | Content | Remote evidence |
|---|---|---|
| g2 / m3 drafts (12-04/05) | engine, auth, hub, rate limits, caps | main 36/36 (twice, incl. M3 build), iso 11/11 (`iso-draft2`), two-instance 12/12, restart 9/9, probe 12/12, caps 1/1 |
| m4-b draft2 (12-05 06:55, commit 38a89ac) | server `BUILD='m4-b'`; demo UI | demo-e2e 15/15, ui-e2e 103/103, probe 404s, origin guard, prod 404 |
| draft3 (d548c3d) | `src/ui/{art,demo,home,scenes}.ts`, `styles.css`, SPEC copy: visuals and copy only | visual audits light/dark/reduced, pong 1/1, iso 10/11 (the 1 fail = test counted keepalive pongs) |
| draft4 (bc9ca84, live now) | + `public/_headers` | headers, probe 404s (10 route/method pairs), origin 403, credits 0/300 |
| b76ce3f | docs/evidence only | n/a |

`git diff 38a89ac HEAD -- netlify` is **empty**: server code (auth, credential isolation, rate limiting, realtime/hub, engine, CAS) is byte-identical to the m4-b build that passed demo/UI remotely. Since the g2 server runs, the only server diff is the `BUILD` string (dc72eb5..38a89ac). `/api/health` on draft4 reports `build:"m4-b"`.

| Area | Changed after last remote pass? | Evidence still applicable? |
|---|---|---|
| Authentication / credential isolation | No (server) | Yes: iso-draft2 11/11 incl. cross-room 4401/401 and 0 author leaks in 36 frames; AT-AUTH-1/HA-1/HA-2 local 75/75; mutation 8/8 killed |
| Rate limiting | No (server). Client: only the 429 message string in demo.ts, unchanged by d548c3d except copy | Server: AT-RL-1 local + caps 1/1 remote. **The 429 path on a deployed build was never observed** (only `m4-remote-checks ratelimit` would) |
| Realtime logic | No | Yes: main 36/36, restart 9/9, two-instance 12/12, pong 1/1 on draft3 |
| Demo behavior | Copy/layout only (demo.ts -9/+5 lines of text/markup, no logic) | demo-e2e 15/15 on draft2 and 16/16-equivalent local on the polished build (`m4-demo-polish-local.json`); not run remotely on draft3/4 |
| Static delivery | Yes: `_headers` | Verified live on draft4; AT-HDR-1 prevents drift |

## 2. Classification
- **Genuine defects found and fixed:** missing `fooled` test (mutation gap, fixed); iso test counted pongs (test bug, fixed); earlier late reveals / duplicate notes / duplicate hello / lazy transitions (G2, fixed). **No open genuine product defect.**
- **Infrastructure failures (not defects):** draft3-iso2/3 (`fetch failed`, WS connect error) and draft4-iso (`fetch failed`) coincide with measured 20-25% packet loss and 1-8 s TTFB; iso4/5 were 429s from the in-memory per-IP cap (5/h) being spent by those failures. Local test flake: unreproduced (5 later full runs green).
- **Residual verification risks:** (R1) deployed rate-limit 429 UX never observed; (R2) demo not run remotely on the final polished build; (R3) iso not re-run on draft3/4 (server unchanged, so low); (R4) G3 physical phones; (R5) billing page eyeball; (R6) production deploy/restart behaviour and platform socket cut unobserved; (R7) 12 dev-only audit findings in netlify-cli.

## 3. Remote tests split into independent critical assertions (design; not implemented)
Rules: preflight gate (ping loss 0/10, 5 GET / in <1.5 s) before any create; **never auto-retry a create** (a lost response may still have consumed allowance and orphaned a room); retry only idempotent GET and WS reconnect, max 2 with 2 s backoff; any 429 or 3 consecutive failures aborts the whole run; every assertion writes its own evidence file; every security assertion stays.
| ID | Assertion(s) | Creates | Priority |
|---|---|---|---|
| A | cross-room token on WS -> 4401, on HTTP -> 401 (state, results) | 2 rooms (X,Y) | mandatory |
| B | room Y gets only pongs while X plays; X reveals contain only X notes; no author/future text in any frame; every layer once per client | same 2 rooms | mandatory |
| C | demo reaches FINALE <= 90 s, labelled sims, keepsake escaped, replay deletes old room | 2 | recommended |
| D | 429 + retryAfterMs and human message, no room created | 1 (to spend last slot) | recommended |
A+B must share rooms (X plays, Y observed), so the minimum security unit is 2 creates; C and D are independent and may run in a later hour. `/api/health` (uptimeMs) is a free way to see whether the instance recycled (limiter reset); draft4 showed `uptimeMs:4` at 21:34 UTC, i.e. a fresh limiter.

## 4. Zero-cost alternative runners (investigated, nothing created)
- Repo has **no git remote** and no `.github/`: GitHub Actions (free minutes on a public repo; private has a free monthly quota) would need creating a GitHub repo and pushing code: an outward-facing resource, so **needs your approval** (AGENTS rule 3). Its runner has its own IP (fresh per-IP bucket) and datacenter-grade network: the best fit. Workflow would only run `node scripts/g2-remote.mjs iso` + `m4-remote-checks.mjs` + `demo-e2e.mjs` (needs Chrome, preinstalled on ubuntu-latest) and upload the evidence JSON.
- Free no-account options: a phone hotspot / different Wi-Fi from this machine (zero setup, new IP, immediate); wait out the instability and rerun. 
- Netlify Agent Runner / Claude cloud routines: not zero-cost or not needed.

## 5. Release decision
**Mandatory blockers before the single production deploy**
1. One clean pass of assertions A+B on the draft (2 creates) over a stable link or alternate network. Server code is unchanged since m4-b, so risk is low, but this is the credential-isolation assertion and it has not run since 12-05 on a deployable build; keep it as the one hard remote gate.
2. Your explicit release approval, and credits re-checked immediately before/after (0/300 now).
3. Post-deploy production smoke already required by G4: AT-PER-1, AT-HA-1, AT-PROBE-1, AT-DEMO-1 (+ production headers), with the rollback plan: unpublish/delete deploy, because Free credits are the cost cap.

**Acceptable documented limitations**
- R1/R2 (deployed 429 UX, demo on polished build): covered by identical server code + local e2e on the same client build; run C and D post-deploy on production within the create cap if still pending.
- R3, R7 (dev-only audit), R6 (socket cut) with the in-memory limiter and 14-day TTL documented.
- R4 G3 phones and R5 billing eyeball are owner actions: either perform before release or accept explicitly (G3 is a stated gate in ACCEPTANCE; waiving it is your decision, not mine).

**Recommendation: conditional GO.** Run A+B from a stable network (hotspot or approved GitHub Actions); if green, deploy production once. Do not hold the release for C/D/R1/R2.
