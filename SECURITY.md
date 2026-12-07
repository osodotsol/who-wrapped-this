# SECURITY.md

## Assets
Author identity of each note (highest), member tokens, note text, room availability, account credits.

## Threats → controls
| Threat | Control |
|---|---|
| Author leak before reveal (WS, HTTP, logs, errors, list endpoints, ordering) | Authors only in `secret/author/*`; never in snapshots; results gated on server clock + REVEALED; server-seeded shuffle; skill `hidden-author-review`; AT-HA-*. |
| Role spoofing / ID guessing | Server-side role lookup from token hash; 128-bit ids, 192-bit tokens; constant-time hash compare; token via header/first WS message only. |
| Race / double actions | Blob CAS transitions, create-once guesses, idempotent reveal. |
| Early reveal via clock tricks | Client sends no time; server clock only; reveal time written once. |
| Abuse / spam / cost burn (Free credits) | Rate limits + durable caps (ARCHITECTURE); room TTL; body ≤2 KB; demo limited; no uploads. |
| XSS via notes/nicknames | `textContent` only (the `h()` helper never parses HTML; `innerHTML` only for constant artwork); CSP `<meta>` in `index.html` (M3), response headers via `public/_headers` (CSP + `frame-ancestors`, done at G4); session token in `localStorage` is therefore only as exposed as the page is; keepsake HTML-escapes; strict CSP (`default-src 'self'`, no inline script), `X-Content-Type-Options`, `Referrer-Policy: no-referrer`. |
| Origin abuse on WS | Origin must match (403 otherwise); token only in the first frame; auth within 5 s; ≤1 KB frames, ≤20/s; 5 sockets/member, 150/room, 1000/instance; idle close; read-only socket (no mutations). Authors only inside `reveals`, gated by `revealedUpTo`. |
| Probe endpoints (N1) mutate/delete publicly | Probe moved to `probe.ts`, 404 unless `N1_PROBE_ENABLED=1`; the five public N1 probe deploys were **deleted** (G2) and drafts run the gated build. Never set the flag on a public deploy. |
| Unauthenticated cost/side effects | Order is peek → auth → settle: unauthenticated HTTP/WS calls cost one read and never write or advance a game. |
| Orphaned rooms (lost create response) | Index entry written first; sweeper expires/purges orphans (expiry only, bounded, graced). |
| Secret handling | No secrets in repo/logs; Netlify auth token is never read or printed by agents. |
| Data retention | TTL expiry, host delete, no PII beyond nickname, no analytics. |

## Reporting
Single-maintainer project; report privately to the repository owner. No bounty.

## Known platform interaction (2026-12-06)
On production the Free-tier Netlify platform injects `<script async src="/.netlify/scripts/hud...">` into HTML. Our CSP blocks its inline script/style (console shows 4 CSP violations); the app is unaffected. Do not add `unsafe-inline` to silence it. Demo e2e's "no console errors/CSP violations" checks will report this on production only.

M5 release (2026-12-07): same HUD interaction, 3 blocked inline script/style injections on production, none from our code (draft shows 0). Evidence `evidence/m5-production-2026-12-07.md`.
