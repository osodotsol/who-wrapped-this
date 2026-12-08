# Architecture

## Components
- **Client**: Vite + TS SPA, no framework. State = last server snapshot + `v`. Hash routes `#/r/<roomId>`, `#/demo`.
- **Server** (`netlify/server/`): `index.ts` (wiring, probe gate) → `app.ts` (HTTP, auth, validation, limits) → `lib/engine.ts` (rooms) → `lib/store.ts` (Blobs adapter + `Store` interface). `lib/rt.ts` holds the event bus, scheduler and limiter. One instance (`scale.max = 1`); memory holds only WS sockets (M2), timers and rate buckets. **All truth is in Blobs.**
- Pinned: netlify-cli 27.23.0, typescript 5.9.3, vite 8.4.1, @netlify/blobs 11.1.12, @netlify/server 0.1.6. Blob store `wwt`, `consistency: 'strong'`.

## Game shape: layers
Each note is one **layer** of the gift. After collection the server shuffles notes (seeded) into `order`. For layer *i*: **unwrap** (note text becomes visible) → **guess** (window) → **synchronized reveal** (countdown, then author + results) → **hold** → next layer. After the last layer: **FINALE** (scores, keepsake). Everything between phases is timed by the server; the host may only *skip ahead* (early reveal, early advance).

## State machine (authoritative)
`COLLECTING → LOCKED → GUESSING(i) → REVEALING(i) → REVEALED(i) → GUESSING(i+1) … → FINALE`; any state → `EXPIRED`.
| # | Transition | Trigger | Guard | Writes (before the meta CAS) |
|---|---|---|---|---|
| T1 | ∅ → COLLECTING | create | valid input | host member slot 1, then `meta` (create-once) |
| T2a | COLLECTING → LOCKED | host `start`, or lazy at `collectUntil` | ≥3 members, ≥3 note slots | — (stores `seed`; from here no new note can enter `order`) |
| T2b | LOCKED → GUESSING(0) | any request (self-healing) | — | project every note slot → `note/` + `secret/author/`; `order = shuffle(seed)`; `guessUntil = now+guessMs` |
| T3 | GUESSING(i) → REVEALING(i) | host `reveal`; all eligible guessed (also self-healed by `settle()` if the instance died after the last guess); or lazy `now ≥ guessUntil` | state/layer match | `revealAt = max(base,now)+countdownMs` |
| T4 | REVEALING(i) → REVEALED(i) | lazy / timer at `revealAt` | `now ≥ revealAt` | create-once `secret/result/i` (guesses graded) ; `holdUntil = revealAt+holdMs` |
| T5 | REVEALED(i) → GUESSING(i+1) or FINALE | host `advance`, or lazy/timer at `holdUntil` | layer match | `guessUntil = now+guessMs` / `finaleAt`, `expiresAt = now+7 d` |
| T6 | any → EXPIRED | host delete, or `now ≥ expiresAt` | — | CAS meta=EXPIRED, then purge `room/{id}/*`, meta deleted last |
Rules: every transition = read meta → check guard → write idempotent side effects → **CAS `meta` (`v+1`)**; the loser re-reads and sees the winner. Timed transitions are **lazy** (`settle()` loops until nothing is due, so a request after an outage catches up; new layers always get a full guess window from `now`; a reveal detected late restarts a full countdown, so nobody misses it).

## Crash-safe write protocol
Blobs has no multi-key transactions, so each logical change has exactly one **commit point**; everything else is an idempotent, re-derivable projection:
- **Member join**: one create-once `member/{slot}` (slot 01–30 = atomic cap). Token rotation via CAS on the same key (retry with `Idempotency-Key`).
- **Note**: commit = create-once `secret/slot/{memberId}/{k}` (k=1..3 = atomic per-member cap; holds text; the member id is in the key and the record, so `secret/slot/` is as sensitive as `secret/author/`). Projections `note/{nid}` + `secret/author/{nid}` are healed by T2b for every slot, so a crash after the commit loses nothing. Retries with `Idempotency-Key` return the same note.
- **Guess**: create-once `guess/{layer}/{memberId}`; post-check compensates (deletes) if the layer moved on.
- **Transitions**: side effects first (create-once, safe to repeat), then one meta CAS. A crash before the CAS = state unchanged; the next `settle()` redoes the work.
- **Delete/expiry**: CAS meta=EXPIRED first (commit), purge after (repeatable), meta removed last.
- `onlyIfMatch` on a missing key throws in Blobs (N1) → the adapter maps it to `'missing'`.
Tested by injecting a crash before and after **every** mutating store call across a full game (AT-CRASH-1).

## Token-bound identity and roles
Server issues `token = "<slot>.<secret>"` (192-bit secret) at create/join; only `sha256(secret)` is stored in the member record, which also holds `role` (`host` only for slot 1, set at creation). Every request: `Authorization: Bearer` → slot → record → constant-time hash compare. Role and identity come from the record, never from the request. Tokens never appear in URLs or logs; query-string tokens are ignored. Mutations also reject a cross-origin `Origin`.

## Client (`src/`, M3)
Vanilla TypeScript + Vite, one stylesheet, no framework (measured 2026-12-07: ≈78 kB JS and ≈51 kB CSS, 27.6 kB and 12.5 kB gzip). `core/` is DOM-free and unit-tested: `clock.ts` (server-time offset from the lowest-RTT sample), `feed.ts` (latest accepted snapshot + revealed layers; **an equal `v` with a newer `serverNow` is applied**, because notes and guesses do not bump `v`), `conn.ts` (auth frame, ping 25 s, `sync` every 3 s while a screen needs live counts, 45 s stale watchdog, backoff 0.4→10 s with jitter, terminal close codes, HTTP polling while the socket is away), `session.ts` (token, invite code and Idempotency-Key in `localStorage`, in-memory fallback). `ui/room.ts` owns one room: snapshot + socket + fallback, picks a scene from `sceneKey(snapshot)` (`collect`, `locked`, `guess:i`, `reveal:i`, `revealed:i`, `finale`, `gone`), updates it in place while the key is unchanged, moves focus to the scene heading and announces it.
- **Reload recovery** (members only): token from storage → `GET /rooms/:id`; on 401 the saved Idempotency-Key re-joins (rotates the token, works after the start); the invite link is rebuilt from storage. Limits: the key sits in the same `localStorage` entry as the token, so cleared storage means a lost seat; the host is created with `idemHash: null` and so has **no recovery path**; a lost create response leaves an orphan room and a host with no token.
- **Reveal**: countdown to `revealAt` on the server clock; the ink stamp slams when the reveal frame arrives (the data is hidden until then); it is poised 0.7 s before.
- **Recipient**: join screen flag `recipient` (client only) hides the composer; the server sees a normal member.
- **Strict CSP** by `<meta>` in `index.html` (`script-src 'self'; style-src 'self'`): dynamic styles use the CSSOM, user text only ever reaches `textContent`. Fonts and photographs are self-hosted (`public/fonts`, `public/img`), so the page makes no third-party request (`font-src` falls under `default-src 'self'`).
- Local full-stack runs use `scripts/devserver.mjs` (real app + hub on an in-memory store), because `netlify dev` rewrites `Host` and the same-origin guard then refuses every browser write. The guard was checked on the real draft: same Origin 400/101, foreign Origin 403.

## Realtime hub (`lib/hub.ts`)
One `Hub` per instance: authenticated, read-only sockets per room; frames are per-member snapshots (shared reads done once) plus newly revealed layers. Bus event → coalesced push using the meta just committed (no re-read). Immutable data (frozen member list, each layer's note/author, graded results) is cached in memory (`Ctx.mem`, dropped on purge); the reveal push after a commit costs ≈0 Blobs reads (test AT-REV-4; found on the real draft where uncached pushes were up to 2.9 s late). A 2.5 s reconcile tick re-reads each room that has sockets, so a commit made by *another* instance (deploy overlap, alias instances) is observed and pushed. Unauthenticated callers (HTTP, join, WS) cost one read and never cause a write.

## Server-authoritative timing and push
Server stamps every deadline (`collectUntil`, `guessUntil`, `revealAt`, `holdUntil`); clients send none and receive `serverNow` in every response to compute an offset (N1 skew 0.4–0.8 s). **No client polling**: every committed transition is published on the in-process `Bus` (`{roomId, v, state, layer, revealAt, serverNow}`); a `Scheduler` arms one timer per room at its next deadline and runs `settle()`, so reveals fire and broadcast with nobody making requests. M2 subscribes WS sockets to the Bus (each socket then fetches its own snapshot). After an instance restart a room is re-armed by the first authenticated request or WS connect that touches it (clients auto-reconnect); correctness never depends on timers because `settle()` is lazy. A failed timer-driven commit is retried with backoff (6 attempts).

## Storage layout (`room/{id}/…`)
| Key | Content | Write rule |
|---|---|---|
| `meta` | state, v, layer, order[], deadlines, timing, recipient, occasion, inviteHash, seed, expiresAt | create-once, then CAS |
| `member/{01..30}` | id, nickname, role, tokenHash, idemHash | create-once; CAS rotate |
| `secret/slot/{memberId}/{1..3}` | noteId, memberId, text, mood, idemHash | create-once (commit) |
| `note/{noteId}` | text, mood (no author, no member id) | create-once projection |
| `secret/author/{noteId}` | memberId | create-once projection |
| `guess/{layer}/{memberId}` | guessedId, at | create-once |
| `secret/result/{layer}` | graded layer (author, guesses) | create-once at T4 |
Everything under `secret/` is reachable only through the revealed-layer gate (below).

## Revealed-layer gate (hidden-author invariant)
`revealedUpTo` = FINALE → last layer; REVEALED(i) with `now ≥ revealAt` → i; GUESSING/REVEALING(i) → i−1; earlier states → −1. Results, authors and grades exist for layers ≤ `revealedUpTo` only; note text appears from its unwrap (GUESSING(i)) on. Snapshots contain the current note only, plus booleans about *the caller* (`iAmAuthor`).

## Retention and orphans
Every room has an index entry `index/{yyyymmdd}/{roomId}` written **first** at creation. `expiresAt` = `collectUntil + 3 d` for rooms never started; a game that starts extends it to ≥ now+3 h; at FINALE it becomes now+7 d (keepsake window). The sweeper (`sweep()`, every 15 min while the long-lived instance runs, ≤40 rooms per pass, rotating) only **expires**: it never advances a game. It purges rooms past `expiresAt` that nobody touched, removes index entries whose room is gone, and deletes strays of creations that crashed before their commit (grace 10 min so an in-flight creation is never swept). A purge deletes the room, then its index entry; a crash between them is repaired by the next sweep.

## Rate limits and caps
Buckets (memory, best-effort, single instance; a backwards clock step never drains them): create 5/h/IP · create 200/h globally · join 20/min/IP · note 6/min/member · guess 30/min/member · read 120/min/token · host actions 30/min. Over → 429 + `retryAfterMs`. **Realtime caps**: 5 sockets/member, 150/room, 1000/instance, 1 KB frames, 20 frames/s, auth within 5 s, idle 120 s (+ platform pings every 30 s), ≤2000 armed room timers. **Durable caps** (hard): 30 members, 3 notes/member, 280 chars, body ≤ 2 KB, nickname ≤ 20. IP key = `x-nf-client-connection-ip` only (platform-set).

## Privacy
What is stored (in Blobs, store `wwt`): nicknames, note text and optional mood emoji, recipient name, occasion, guesses, timestamps, SHA-256 of member tokens and of the invite code. No email, accounts, cookies or analytics. Notes and nicknames are free text and can contain personal information; "no PII" is not claimed.
- **Who sees what**: every member sees the roster of nicknames. Before a layer's reveal a member sees only that layer's note text (the author is hidden from everyone, including the host); after it, every member sees that note's author and who guessed what. A person can read their own notes while collecting. Anyone holding the invite link and code can join while a gift is collecting. The finale and keepsake name every author to every member.
- **Operator and hosting provider**: the stored authors are readable by the site owner and by Netlify, who host the storage and process request metadata (including IP addresses) under Netlify's own policy; nothing is encrypted end to end. "Authors never leave the server" means never reach a client before the reveal.
- **IPs**: used by this code only as transient in-memory rate-limit keys (`x-nf-client-connection-ip`); not stored in Blobs and not logged. Error logs record the error name only (never bodies, tokens or keys).
- **Browser storage**: `localStorage` `wwt.s.<room>` keeps the token, invite code, nickname and Idempotency-Key so a reload or lost response can recover the seat; demo simulated-friend tokens use `sessionStorage` only. My Gifts reads those records.
- **Retention**: `expiresAt` = collection deadline + 3 days if never started; extended to at least now + 3 hours once started; 7 days after the finale; host delete is immediate. These are *eligibility* times: the sweeper (every 15 min while the instance is up, ≤40 rooms per pass) and touches of a room do the actual deletion, so removal is at or after them, with no hard upper bound. Netlify's own backups and logs are outside this project's control (see Retention and orphans).
- **Keepsake**: built on the device from post-reveal data, never uploaded; the file contains every note and author and stays wherever the user saves or shares it.

## Deploy
Draft aliases for tests. Production deploys: G4 on 2026-12-06 (`6b15eafffb98780416c58638`, now the rollback target) and M5 on 2026-12-07 (`6b170ca631845ed2a3c48480`, an additionally authorized deploy). Probe reachable only if `N1_PROBE_ENABLED=1` (never on public deploys).

## Frontend map (M5)
Look, tokens, motion and screen list: `DESIGN.md` (not repeated here). Code: `src/main.ts` hash router (`#/` home, `#/gifts`, `#/new`, `#/j/:room/:code`, `#/r/:room`, `#/demo`) · `src/ui/shell.ts` floating nav + connection badge + `data-mode` (`site` vs immersive `live`) · `src/ui/home.ts` marketing page · `create.ts`, `invite.ts`, `gifts.ts` · `src/ui/room.ts` owns one live room (snapshot, WebSocket, HTTP fallback, recovery) and picks a scene · `src/ui/scenes.ts` Gift Room, guessing, countdown, signature stamp, memories · `src/core/` is UI-free (API client, clock, connection, feed, session storage, keepsake, demo policy). The client never sends time or roles and reads authors only from `reveals`. My Gifts reuses the `wwt.s.*` browser records and verifies each with one authenticated `GET /api/rooms/:id`.
