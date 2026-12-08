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
| Orphaned rooms (lost create response) | Index entry written first; sweeper expires/purges orphans (expiry only, bounded, graced). The host of a lost create never receives a token; the host has no recovery key at all (`createRoom` stores `idemHash: null`). |
| Secret handling | No secrets in repo/logs; Netlify auth token is never read or printed by agents. |
| Data retention | TTL eligibility times enforced by a best-effort sweeper (removal at or after them), host delete, no analytics. Collected: nickname, free-text notes, guesses, recipient and occasion; free text may hold personal information. No accounts or email. |

## Trust assumptions and assurance level
- **Operator and Netlify can read stored data.** Authors, notes and nicknames sit in Blobs without end-to-end encryption, so the site owner and Netlify (the hosting provider, which also processes request metadata such as IP addresses under its own policy) can read them. The controls above protect against clients, other members and the organizer, not against the operator or the platform.
- **Anyone with the invite link and code can join** while a gift is collecting; the link is the credential. Tokens live in the participant's `localStorage`, so they are as exposed as the page and the device.
- **Assurance**: the only verification is this project's own: 75 acceptance tests (written alongside the code, with hand-made fault injection recorded in `evidence/g1-mutation-2026-12-04.md` and `evidence/g4-local-mutation-2026-12-06.md`), browser and remote runs, and a secret scan of the full Git history with gitleaks 8.30.1 on 2026-12-07 (2 findings, both false positives: a fixture string in the old probe's log and the standard WebSocket handshake header literal). There has been **no independent professional security audit**. `npm audit` on 2026-12-06 reported 0 production and 12 development-only (netlify-cli transitive) advisories (`evidence/g4-draft4-checks-2026-12-06.md`).
- **Single instance** (`scale.max = 1`): rate limits are per instance and in memory; durable caps in Blobs are the hard guard.

## Reporting
Single-maintainer project; report privately to the repository owner. No bounty.

## Known platform interaction (2026-12-06)
On production the Free-tier Netlify platform injects `<script async src="/.netlify/scripts/hud...">` into HTML. Our CSP blocks its inline script/style (console shows 4 CSP violations); the app is unaffected. Do not add `unsafe-inline` to silence it. Demo e2e's "no console errors/CSP violations" checks will report this on production only.

M5 release (2026-12-07): same HUD interaction, 3 blocked inline script/style injections on production, none from our code (draft shows 0). Evidence `evidence/m5-production-2026-12-07.md`.

## Manual production validation (2026-12-08)
The owner ran one full celebration on production with three independent desktop browser sessions, opened the finale on a physical smartphone and opened the downloaded keepsake offline. The keepsake file was inspected: no script, no inline handlers, no external references, policy `default-src 'none'; style-src 'unsafe-inline'`. Scope and artifacts: `evidence/manual-production-2026-12-08.md`.

## Properties and limits behind the README summary
The README states the security model briefly. These are the precise boundaries of each claim.
- **Origin validation.** State-changing requests (`POST`, `DELETE`) and WebSocket upgrades are refused with 403 when they carry an `Origin` header whose host differs from the site's. Browsers always send `Origin` on cross-origin writes. A non-browser client that omits it is not stopped by this check; it still needs a valid token and invitation code (`netlify/server/app.ts`, `netlify/server/index.ts`).
- **Rate limits.** Buckets exist for creation (5 per hour per IP, 200 per hour globally), joining, notes, guesses, reads and organizer actions, and WebSocket caps apply per member, per room and per instance. They are held in memory on the single instance, so they reset on restart and are best-effort rather than a hard guarantee. Hard caps on members, notes, lengths and body size are enforced in storage-bound code. The client IP key is the platform-set `x-nf-client-connection-ip` header.
- **Content-Security-Policy.** `script-src 'self'; style-src 'self'; img-src 'self' data:; object-src 'none'; frame-ancestors 'none'`, with no `unsafe-inline`. `connect-src` is `'self' ws: wss:`, which permits WebSocket connections by scheme and so does not pin them to the site's own host. The app loads no third-party scripts, styles, fonts or images. On production Netlify injects one HUD script and style that the policy blocks (see the section below).
- **Credentials.** Tokens (`<slot>.<192-bit secret>`) and invitation codes are stored only as SHA-256 hashes. A token is resolved against the member records of the room named in the request, which is what refuses it in any other room.
- **Recovery.** A member whose token is rejected, or whose join response was lost, can re-join with the Idempotency-Key saved in the same `localStorage` entry. The organizer has no such key, so lost browser data means lost organizer access; a lost create response leaves an unused room that the sweeper removes.
- **Deletion timing.** 3 days after the window closes for a gift that never started, 7 days after the finale, or at once on organizer delete. These are eligibility times: a sweeper (every 15 minutes while the instance runs, at most 40 rooms per pass) and any touch of the room perform the deletion, so removal happens at or after them. Netlify's own backups and logs are outside the project's control.
- **Privacy notice on the live site.** The deployed footer and FAQ are shorter than the data handling described in [ARCHITECTURE §Privacy](docs/ARCHITECTURE.md#privacy). The corrected wording is on the local branch `privacy-runtime` and in [docs/PRIVACY_PROPOSAL.md](docs/PRIVACY_PROPOSAL.md); it is not deployed.
- **Assurance.** Verification is the project's own tests, scans and runs, plus the owner's manual production celebration. There has been no independent security audit.
