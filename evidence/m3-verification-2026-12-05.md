# M3 verification (2026-12-05)

Scope: mobile-first UI on the frozen M1/M2 contracts. No deploy, no credits (0 of 300 used, production URL 404).

## Runs
| What | Result | File |
|---|---|---|
| `npm run typecheck` | clean | – |
| `npm run test:g1` (G1 27 + G2 18 + M3 22) | 67/67 | – |
| UI end-to-end, final build: 4 isolated headless-Chrome devices (Host, Bea, Cy at 360×640; Sam = recipient, 1440×900, writes no note), full 4-layer game through the UI against the real app + hub (`scripts/devserver.mjs`) | 102/102 | `evidence/m3-ui-final.json` |
| Same, earlier iterations (kept as history; failures were test-script or CSS issues fixed in between) | run1–run6 | `evidence/m3-ui-run*.json` |
| Remote `main` regression on the real draft (real Blobs, real WebSocket, default timers; backend build `g2-d`, unchanged since G2) | 36/36 | `evidence/g2-remote-main-m3-draft.json` |
| Screenshots (desktop + 360×640@2x): home, create, join, collect (host/recipient), wrapped, ready, guess, author sits out, countdown, stamp, finale (full page), reduced motion, dark | – | `evidence/m3-shots/final/` |

## Measured
- Stamp spread across 4 devices: 0–1 ms (same machine); every device stamped 16–29 ms after the server's `revealAt`.
- WebSocket frames scanned (all 4 devices): 0 hidden-author violations; versions never regressed.
- Strict CSP (`script-src 'self'; style-src 'self'`): 0 violations, 0 console errors/exceptions.
- 360px: no horizontal scroll and every control ≥ 44 px on every audited scene (home, create, join, collect, wrapped, guess, stamped, finale).
- Reduced motion: 0 running animations on home and collect; dark scheme verified.
- Reconnect: socket cut on the recipient's device mid-guess → badge Reconnecting → Live on a new socket, same gift; Offline/online events handled; hard reload mid-game and after locking restores the scene and the locked guess.
- Recipient (no note): composer absent, counted as crew (4 people, 4 notes), guessed on every layer, on the scoreboard.

## Same-origin guard on the real platform (curl, draft)
same Origin POST → 400 (passes the guard) · foreign Origin → 403 `bad_origin` · WebSocket upgrade with same Origin → 101.

## Not covered
Physical phones (G3); the frontend served from the real platform (needs a draft deploy); keepsake file and `/demo` (M4); webfont-free typography looks different per OS.
