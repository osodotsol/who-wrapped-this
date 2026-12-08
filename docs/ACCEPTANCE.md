# Acceptance tests and gates

Legend: ✅ local in-process (`npm run test:g1`, **75 tests** as of release 6b170ca6, 2026-12-07, re-run in a clean checkout; G1 = the first 27; `evidence/g1-run-2026-12-04.log`) · 🌐 proven on a draft in N1 · ☐ to build. In-process runs use an in-memory fake of Blobs that mirrors the N1-observed semantics (incl. the 404 quirk); the real adapter is type-checked against `@netlify/blobs` and first runs on real Blobs at G2.

## Tests
| ID | Assertion | Status |
|---|---|---|
| AT-CAS-1 | create-once, CAS fresh/stale/missing (no 500), 25-way races have one winner | ✅ 🌐 |
| AT-ST-1 | out-of-state calls 409; layered game unwrap→guess→reveal→hold ×N → FINALE; timers alone advance; outage catch-up; parallel start+notes race consistent; expiry and host delete purge | ✅ |
| AT-AUTH-1 | missing/forged/cross-room/query tokens refused; host-only endpoints; role not client-claimable; bad origin; no secrets stored; join retry rotates token | ✅ |
| AT-GU-1 | one locked guess per member per layer (parallel duplicates → 1); own-note/self/unknown/stale/late refused; all-guessed starts reveal | ✅ |
| AT-RL-1 | 429 + retryAfterMs per limiter and recovery; 30-member / 3-note / size / body caps hold under races; note idempotency | ✅ |
| AT-PROBE-1 | probe routes 404 unless `N1_PROBE_ENABLED=1` | ✅ local and on the G2 draft (`evidence/g2-remote-probe-draft.json`); old public probe deploys deleted (`evidence/g2-probe-secured-2026-12-04.md`) |
| AT-CRASH-1 | crash before/after each of 56 writes of a full game (112 points; the test prints the actual count) + abandoned-note and delete/expiry purge resumption | ✅ |
| AT-HA-1 | no author/future text in any role/phase/surface; 403 until server `revealAt`; public blobs hold no member ids | ✅ 🌐(WS+HTTP, N1) |
| AT-HA-2 | order independent of creation/member order; host has no extra power; errors/logs never echo keys, ids, tokens | ✅ |
| AT-RT-0 | Bus emits every timed transition with no client requests; REVEALED broadcast within 150 ms of `revealAt`; restart re-armed by first touch | ✅ |
| AT-RT-1 | WS: authenticated; 3+ clients get synchronized pushes; reconnect/resume gets every missed layer once; version never regresses; caps, flood, idle and auth-timeout close codes; foreign origin refused | ✅ (`rt.test.ts`, `g2.test.ts`) |
| AT-REV-4 | reveal push after commit costs ≈0 Blobs reads (cache), per-layer reveal ≤150 ms after `revealAt` | ✅ (mutant reproduces the 2.9 s lag) |
| AT-EXP-1 | sweeper expires/purges orphans only, never starts a game; grace; bounded; EQUIV-1 kills the clock-skew mutant | ✅ |
| AT-REV-1/2 | N1: parallel reveals idempotent; M2: ≥800 ms client skew handled with `serverNow` offset | 🌐 / ✅ |
| AT-PER-1 | new instance reads same data | ✅ real Blobs, two live instances (`evidence/g2-remote-two-draft.json`); redeploy mid-game with sockets re-attached to the new boot: `evidence/g2-remote-restart-draft3.json` (sockets were dropped by the client; the platform kept the old instance serving its open sockets after redeploy, so a platform-initiated cut is unobserved). Runs 1–2 (`…restart-draft.json`, `…draft2.json`) failed because the script's clients never pinged (4408 idle) — kept as history |
| AT-KS-1 | keepsake only post-reveal, escapes HTML, works offline | superseded: delivered, see the second AT-KS-1 row (✅) |
| AT-UX-1 | 360×640 full flow, targets ≥44 px, reconnect badge, reduced motion, AA | ✅ headless Chrome, 4 isolated devices (`scripts/ui-e2e.mjs`, `evidence/m3-ui-*.json`, screenshots in `evidence/m3-shots/`); ☐ ≥2 physical phones (G3) |
| AT-RCP-1 | recipient joins without a note: counts, start, every guess, token recovery by join retry (the original text also listed a scoreboard; the UI scoreboard was removed in D37, the server still computes `scores`) | ✅ (`m3.test.ts`, UI run) |
| AT-CLK-1 | countdown on the server clock under ±0.8 s and 5 s device skew; lowest-RTT sample wins | ✅ (`client.test.ts`) |
| AT-VER-1 | equal `v` with newer `serverNow` applies; stale/lower never regresses; reveals merge idempotently | ✅ (`client.test.ts`, UI run) |
| AT-CONN-1 | auth first, ping 25 s, sync 3 s, stale 45 s, backoff, terminal codes, HTTP fallback, Offline badge | ✅ (`client.test.ts` virtual time; UI run cuts a real socket) |
| AT-A11Y-1 | one h1 per scene, focus moves to it, controls named, no horizontal scroll, AA contrast from the real tokens, strict CSP with zero violations | ✅ |
| AT-KS-1 | keepsake escapes hostile text, has no script/network, strict CSP, print CSS, names every author, demo gifts labelled | ✅ (`m4.test.ts`, UI run) |
| AT-DEMO-1 | solo demo on the real backend reaches the finale <= 90 s, sims labelled, tokens sessionStorage-only, replay deletes the room | ✅ (`demo-e2e.mjs`) |
| AT-FIN-1 | finale shows group summary only: no scoreboard, awards or per-person ranking | ✅ (UI run) |
| AT-M5-1 | M5 frontend: every homepage link resolves; keyboard order, anchors focus their heading, mobile menu Escape; create keeps values across steps and makes exactly one room on the final submit; My Gifts shows only server-verified status/counts, unknown records as unavailable, never a token; sample interaction makes no API call; reduced motion shows all content | ✅ (`scripts/m5-checks.mjs`, `evidence/m5-checks-*.json`); rendered contrast/overlap/long-note in light, dark, reduced (`scripts/visual-audit.mjs`) |
| AT-DEMO-1 | solo `/demo` reaches FINALE + keepsake ≤90 s alone; isolated; expires | superseded: delivered, see the earlier AT-DEMO-1 row (✅). Note: the demo is client-driven on the real API (D39), not a server-side `demo/` room |

## Gates
- **G0 Foundation**: ✅ N2.
- **G1 Core**: ✅ **passed locally 2026-12-04** (AT-CAS/ST/AUTH/GU/RL/PROBE/CRASH/HA/RT-0, 27/27, mutation-checked: `evidence/g1-mutation-2026-12-04.md`). Not yet shown on real Blobs.
- **G2 Realtime/Reveal** (M2, 45 local tests + real-Blobs draft runs; see PROGRESS): M2 + AT-RT-1, AT-REV-2 and G1 suite re-run against a protected draft on real Blobs; AT-PER-1 with a forced new instance.
- **G3 Experience**: AT-UX-1, AT-KS-1, AT-DEMO-1 on ≥2 physical phones. **Status: partly done.** The same flows pass in headless Chrome at 360×640 (local and draft). On 2026-12-08 a finished production celebration was opened on one physical smartphone and its keepsake opened offline (`evidence/manual-production-2026-12-08.md`); the full flow on ≥2 phones has not been run.
- **G4 Release**: all green on a draft; PROGRESS "unresolved checks" closed or accepted; credits ≤30; **one** production deploy, then AT-PER-1, AT-HA-1, AT-PROBE-1, AT-DEMO-1 on production and restart behaviour recorded. **Status:** released 2026-12-06 (deploy `6b15eaff…`) and again 2026-12-07 (`6b170ca6…`, an additionally authorized deploy); smoke, probes, WebSocket and demo were run on production, isolation on the draft (the workflow refuses production), 429 UX and a platform-forced socket cut not observed. See `evidence/m5-production-2026-12-07.md`.
