# DECISIONS (ADR-lite; newest last)

**D1 Single handler, `scale.max=1`, state in Blobs.** WS fan-out needs one process; N1 proved restart/new-instance recovery from Blobs. *Trade-off*: no horizontal scale; fine for small rooms. Revisit if WS limits found.

**D2 Mutations over HTTP, WS read-only push.** One validated/authenticated/rate-limited write path; WS carries events + sync. Simpler security review than the N1 probe (which accepted writes over WS unauthenticated).

**D3 Authorship in a separate `secret/` prefix.** Structural separation makes leaks greppable and list endpoints safe by construction.

**D4 CAS on `meta.version` for every transition; create-once for everything else.** N1: onlyIfNew/onlyIfMatch work; onlyIfMatch on missing key throws → wrapped.

**D5 Lazy timed transitions; no timers.** Same-alias redeploys reuse instances and restarts are unforced/unobserved (N1); timers can't be trusted. Requests/syncs finalize overdue states.

**D6 Server time only + client offset.** N1 showed 0.4–0.8 s client/server skew broke a naive wait.

**D7 Tokens, not accounts.** Invite code → member token in localStorage; hashes at rest. No email, minimal privacy surface. Accepted: lost device = lost identity.

**D8 No UI framework.** Small TS modules + DOM `textContent`; fewer deps, smaller bundle, less XSS surface. Reconsider only if UI code exceeds ~1.5k lines.

**D9 Keepsake = client-built self-contained HTML.** No uploads, no server hosting, private by construction, zero cost.

**D10 Solo judge demo = real code path with scripted bots and compressed timers**, isolated `demo/` prefix, 1 h TTL.

**D11 TypeScript pinned to 5.9.x.** TS 7 breaks netlify-cli's function bundler (N1). Re-test before bumping.

**D12 Probe disabled by env gate, evidence kept.** `smoke.mjs` and `evidence/*` stay for provenance; probe code stays until M1 replaces it.

**D13 Layers = notes (N2→N3 reconcile).** The game repeats unwrap → guess → synchronized reveal → hold per note until FINALE; every phase has a server deadline so a missing player never stalls it. Authors are released per layer, not at the end (`revealedUpTo` gate).

**D14 One commit point per logical write; everything else is an idempotent projection.** Join = one member-slot create (slot index = cap). Note = one slot create under `secret/` (k=1..3 = per-member cap, holds the text); `note/` + `secret/author/` are projections healed at lock. Meta CAS commits transitions after create-once side effects. Verified by crashing before/after all 55 writes of a game (*erratum 2026-12-08: the current test exercises 56 writes, 112 crash points*). Rejected: compensating deletes for notes (they race with start).

**D15 `LOCKED` intermediate state.** Closes the "note acked but missed the order" race between start and note submission; any request can finish a half-done start.

**D16 Notes live under random ids with the author only in `secret/`.** Keys under `note/` never carry member ids (earlier draft keyed notes by member).

**D17 Server push without polling = Bus + one timer per room + lazy `settle()`.** Timers are an optimisation for broadcast; correctness is lazy. After a restart nothing fires until the first request/WS connect touches the room (tested). Host actions only *skip ahead*.

**D18 Idempotency-Key on join/note.** A lost response never costs a member slot or a duplicate note; join retry rotates the token (still server-issued, hash-only at rest).

**D19 Cut for M1**: note edit/delete, late join after start, demo/WS (M2/M4). Rationale: each added a race with the start transition for little product value.

**D20 Production wiring is lazy** (`index.ts` resolves Blobs on first call; typed adapter, no cast), probe loaded by dynamic import only when `N1_PROBE_ENABLED=1`.

**D21 WebSocket is read-only push at `/api/ws?room=`.** Mutations stay HTTP (one auth/validation path). First frame `auth` (token never in URL); `full` frames on hello/sync carry every revealed layer so resume = reconnect. Close codes in API.md.

**D22 Hub reconcile ticker (2.5 s) + `ctx.observe`.** Timers and Bus are per instance; during deploy overlap or alias instances a commit by another instance must still reach sockets. Re-reading only rooms that have sockets bounds the cost.

**D23 In-memory caches of immutable data** (frozen member list, layer note/author, graded results; dropped on purge). Found on the real draft: reveals were up to 2.9 s late from serial re-reads; committed meta is pushed without re-read. AT-REV-4 pins it.

**D24 Peek before auth.** Unauthenticated callers cost one read and cannot trigger lazy transitions or writes.

**D25 Note id derived from (member, Idempotency-Key)**, lowest slot wins, re-scan before `note_cap`; join dedupe. Needed because the real service showed parallel duplicates racing; local emulator cannot validate this (non-atomic), so concurrency is proven only on real Blobs.

**D26 Orphans/retention**: index-first creation, sweeper that only expires (never advances games), unstarted rooms expire `collectUntil+3d`, started ≥ now+3h, FINALE +7d. Supersedes the 14-day note in D-earlier docs.

**D27 Surviving mutant (`revealedUpTo` ignoring `revealAt`) is equivalent under one monotonic clock** (REVEALED commits only after `revealAt`), non-equivalent under clock regression/skew; kept the guard and added EQUIV-1.

**D28 Old probe secured by deleting the five public N1 deploys** (user-approved flow), not by re-enabling protection.

**D29 Client = vanilla TypeScript + Vite, one stylesheet, no framework** (≈42 kB JS gzip 15 kB). A scene per server state keeps the UI a pure function of the snapshot; `core/` has no DOM so clock, version gating and reconnect are unit-tested in virtual time. No new dependency.

**D30 The recipient is an ordinary member with a client-side flag.** The server contract (roles, start rule, hidden authors) stays frozen. The flag only hides the composer. Starting needs 3 people and 3 notes in total, so a recipient who writes nothing is supported by M1 as built (AT-RCP-1).

**D31 Live counts and guess progress come from a 3 s `sync` plus HTTP fallback; frames with an equal `v` and a newer `serverNow` are applied.** Notes and guesses do not bump `v`, so they are never pushed. The UI shows only counts (never "who is missing", never per-note arrival animations), because the author is the one member who cannot guess and arrival times could be correlated.

**D32 The stamp slams when the reveal frame arrives, not at `revealAt`.** The author is hidden until the server commits REVEALED, so the data cannot arrive earlier. The poised stamp lifts 0.7 s before. Measured on 4 isolated devices: spread ≤250 ms (evidence/m3-ui-*.json). *Erratum 2026-12-08:* that is spread between devices only (draft max 56 ms); lateness after `revealAt` was 309 to 488 ms on the draft, see README §Synchronization measurements.

**D33 Strict CSP via `<meta>` and no external assets.** Dynamic styles use the CSSOM, user text only reaches `textContent`, fonts are system stacks (heavy serif display faces with a stroke and stacked shadows), so the page works offline and costs nothing. Response-header CSP stays an M5 item.

**D34 Local UI runs use `scripts/devserver.mjs`, not `netlify dev`.** The dev proxy rewrites `Host`, so the (correct) same-origin guard rejects every browser write and WebSocket (403). On the real draft the guard was checked with curl: same Origin → 400 (passes the guard), foreign Origin → 403, WebSocket upgrade with same Origin → 101.

**D35 Keepsake download stays in M4** (ROADMAP). The finale shows the scoreboard and an every-note memory wall instead; no unsupported or untested export is offered.

**D36 Session in `localStorage`** (token, invite code, Idempotency-Key). A lost token is recovered by re-joining with the saved key (rotates the token, works after the start); with storage gone the seat is gone. Trade-off accepted for a no-accounts product; CSP limits the XSS exposure.

**D37 No competitive UI.** Awards, individual leaderboards and best-disguise recognition are removed from the UI, keepsake and tests. The finale shows one group line ("N friends wrapped K notes. Together you guessed X of Y.") and a per-note tally. The backend still returns `scores` and per-guess data (compatibility); the client ignores `scores`.

**D38 Keepsake = one standalone HTML file built in the browser** (`src/core/keepsake.ts`): all text escaped, no script, inline CSS, CSP `default-src 'none'`, print stylesheet, works offline. Built only after the finale from `reveals` (authors are public by then); moods only for layers seen live (the server never re-sends a mood after the layer). No server endpoint, no dependency.

**D39 Demo is client-driven against the real API, not a server-side `demo/` room.** `#/demo` creates an ordinary room, joins four simulated friends ("Maya (sim)" etc.) with their own server tokens (kept in `sessionStorage` only), writes their notes, and a driver in the judge's page makes their guesses and nudges Start/Reveal/Advance. Honest labelling: intro facts, banner on every demo screen, "(sim)" in every roster and in the keepsake. The page necessarily knows the simulated authors, so it is a demo, not a proof of secrecy; the judge's seat only receives what the server releases. Replay/finish deletes the room. Cost: 1 create per run (5/h/IP limit; 429 shown as a human message).

**D40 M5 frontend: editorial identity, self-hosted assets, no new dependency.** The cartoon kraft look is replaced by an ivory/forest/burgundy stationery identity (docs/DESIGN.md). Fonts (Bricolage Grotesque, Newsreader; OFL) and nine Pexels-licensed photos are downloaded once and self-hosted (`public/fonts`, `public/img`, credits in `public/img/CREDITS.md`), so CSP stays `default-src 'self'` with no change and no runtime third-party request. Motion is CSS + IntersectionObserver only, all disabled under reduced motion. Christmas/holiday entry points map to the existing `other` occasion, relabelled in the client as "Holidays & just because" (display only; no backend theme). Dark scheme applies to the app screens only; the photography-led homepage stays light. My Gifts reuses the existing `wwt.s.*` browser records and verifies each with one authenticated `GET /api/rooms/:id`; nothing is fabricated when a check fails. Create remains one request without an idempotency key (the API has none): the client prevents double submission but a lost response can still leave an orphan room (already covered by the sweeper). No backend or contract change.

**D41 Pexels photographs are fetched, not committed (2026-12-08).** All nine site photos are byte-identical to Pexels' own CDN renditions. The Pexels Terms (§5) forbid distributing content "on a Standalone basis", and resizing or cropping still counts as standalone, so a public repository serving the files would go beyond the licence; showing them inside the site's design does not. `public/img/*.webp` is git-ignored, and `scripts/fetch-photos.mjs` downloads and SHA-256-verifies the exact renditions, so builds stay byte-identical. Rejected: replacing the photos (changes the design), keeping them committed (no permission found). Older commits still contain them; the publication history is the owner's decision.

**D42 One-command verification (`scripts/judge.mjs`).** Reviewers get one command that re-runs the cheap checks and re-reads the recorded evidence, labelling each result as run now or recorded, with no rooms created and no new dependency.
