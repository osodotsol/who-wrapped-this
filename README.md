# Who Wrapped This?

A group gift made of secret notes. Friends each write up to three anonymous notes for one person. Later everyone unwraps the notes together, guesses who wrote each one, and the server reveals every author at the same instant on every phone. Afterwards each participant can download a keepsake: one offline HTML file with every note and its author.

The interesting engineering is not the notes. It is keeping authorship secret from everyone, including the organizer, until a server-chosen moment, and then making every device show the reveal together, on Netlify Server and Netlify Blobs with no database, no accounts and no third-party requests.

| | |
|---|---|
| **Live app** | https://who-wrapped-this-n1.netlify.app (free, no account) |
| **Judge demo** (about 90 s, solo) | https://who-wrapped-this-n1.netlify.app/#/demo |
| **Evidence index** | [docs/EVIDENCE.md](docs/EVIDENCE.md) |
| **Architecture** | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| **API contract** | [docs/API.md](docs/API.md) |
| **Security** | [SECURITY.md](SECURITY.md) |
| **Decisions** | [DECISIONS.md](DECISIONS.md) |
| **AI-assisted development** | [AI_USAGE.md](AI_USAGE.md) |

Built for Netlify Unwrapped, Track 1 (gifting and holiday games), featured primitive: **Netlify Server**, with **Netlify Blobs** as the only datastore.

![Home page](docs/screens/home-desktop.jpg)

Screens below are real captures of the M5 build from the automated browser run, using fictional test data (note text such as "NOTE-BEA-2 ..." is a test fixture).

| | |
|---|---|
| ![Create a gift](docs/screens/create.jpg)<br>Create: recipient, occasion, collection window | ![Reveal](docs/screens/stamp-desktop.jpg)<br>Reveal: the author appears only when the server reveals it |
| ![Invitation on a phone](docs/screens/invite-mobile.jpg)<br>Invitation (360×640) | ![Guess on a phone](docs/screens/guess-mobile.jpg)<br>Guessing with a server-timed countdown (360×640) |
| ![Memories](docs/screens/finale-desktop.jpg)<br>Memories: group summary and keepsake download | |

## Why it exists

Group gifts usually fail in one of two ways. A shared card or chat thread shows who wrote what, so people write the safe thing. An anonymous form hides authors but is a spreadsheet at the end, with no shared moment. This project makes the *guessing and revealing* the gift: the notes are anonymous while the group guesses, and the reveal is one synchronized event.

That design needs three things most small apps skip, and they are what this repository demonstrates:

1. **Authorship can never reach a client early.** Not through the API, WebSocket frames, error text, logs, ordering or timing. The organizer gets no extra visibility.
2. **The reveal is server-timed.** Clients never send a timestamp or a role. A device with a wrong clock still reveals together with everyone else.
3. **Nothing breaks when a request is lost or the server restarts.** Blobs has no transactions, so state changes are built from single create-once and compare-and-swap writes.

## A gift, end to end

Priya organizes a farewell for Sam. This is what happens, with the code that does it.

1. **Create.** Priya enters Sam's name, picks "farewell" and a 48-hour collection window. One `POST /api/rooms` creates the room. The server issues Priya a token (stored hashed) and an invite link. [`createRoom`](netlify/server/lib/engine.ts#L232)
2. **Invite.** Five friends open the link, choose a nickname and join. Each join carries an Idempotency-Key saved in the browser first, so a lost response can be replayed to recover the seat. Sam may join as "guest of honour" and write nothing. [`joinRoom`](netlify/server/lib/engine.ts#L250), [`src/ui/invite.ts`](src/ui/invite.ts)
3. **Collect.** Each friend writes up to three notes (280 characters). Each note is one create-once write; everyone else sees only counts. [`submitNote`](netlify/server/lib/engine.ts#L292)
4. **Start.** With at least three people and three notes, Priya starts the game (or the deadline does). The server shuffles the notes with a stored seed, so order says nothing about who wrote what.
5. **Unwrap, guess, reveal.** For each note: the text appears, everyone except its author picks a suspect, a server-timed countdown runs, and at `revealAt` the server pushes the author and who guessed right to every connected phone. [`revealedUpTo`](netlify/server/lib/engine.ts#L383)
6. **Memories.** After the last note the group sees one summary line ("5 friends wrapped 5 notes. Together you guessed 10 of 20.") and each person can download the keepsake. [`buildKeepsake`](src/core/keepsake.ts)
7. **Expiry.** A room becomes eligible for deletion 7 days after the finale (3 days after the window closes if it never started); the organizer can delete it at once. Eligible rooms are removed by a sweeper, so deletion happens at or after that time, not exactly at it (see [Privacy](#security-and-privacy)).

## What to look at

| Capability | What actually happens | Where | How to check |
|---|---|---|---|
| Hidden authorship | Author ids are stored only under `secret/slot/`, `secret/author/` and `secret/result/` keys and appear to clients only in `reveals`, bounded by a clock-gated function | [`revealedUpTo`](netlify/server/lib/engine.ts#L383), [hub frames](netlify/server/lib/hub.ts#L142) | `npm run test:g1` (AT-HA-1/2); WebSocket frame scans in [evidence](docs/EVIDENCE.md) |
| Server-timed reveal | Server arms one timer per room, commits the transition, pushes to sockets; clients only render | [`settle`](netlify/server/lib/engine.ts#L169), [`rt.ts`](netlify/server/lib/rt.ts) | AT-RT-0, AT-REV-3; four-device runs measure the spread between devices (local 0 to 3 ms, draft up to 56 ms) and lateness after `revealAt` (see [Synchronization measurements](#synchronization-measurements)) |
| Crash-safe writes | Every change has one commit point; the rest is re-derivable | [`store.ts`](netlify/server/lib/store.ts), [`commit`](netlify/server/lib/engine.ts#L56) | AT-CRASH-1 injects a crash before and after each of 56 writes of a full game |
| Session recovery (members only, storage intact) | Token and Idempotency-Key in `localStorage`; a lost join response or a rejected token is recovered by re-joining with the saved key, which rotates the token. **The organizer has no such key, and nothing recovers a seat once browser storage is gone** | [`session.ts`](src/core/session.ts), [`room.ts`](src/ui/room.ts) | AT-AUTH-1 (join rotation), AT-REC-1, UI run reload step |
| My Gifts | Lists gifts saved in this browser; each status is verified with one authenticated `GET`; tokens never rendered | [`gifts.ts`](src/ui/gifts.ts) | AT-M5-1 (`scripts/m5-checks.mjs`) |
| Offline keepsake | One HTML file built on the device from post-reveal data, escaped, no script, no network | [`keepsake.ts`](src/core/keepsake.ts) | AT-KS-1; sample files `evidence/m4-keepsake-*.html` |
| Solo judge demo | Real room on the real server; four **simulated** friends driven by the judge's own page, labelled `(sim)` | [`demo.ts`](src/core/demo.ts), [`ui/demo.ts`](src/ui/demo.ts), [D39](DECISIONS.md) | AT-DEMO-1 (`scripts/demo-e2e.mjs`) |

The simulated demo friends are not real users. The page that plays them necessarily knows their notes, so the demo shows the experience; it does not prove secrecy. The secrecy claims rest on the tests and frame scans above.

## Architecture

```mermaid
flowchart LR
  subgraph Device["Participant's browser (untrusted)"]
    SPA["Vite + TypeScript SPA<br/>hash router, no framework"]
    LS[("localStorage wwt.s.*<br/>token, invite code, idem key")]
    KS["Keepsake HTML<br/>built on device"]
    SPA --- LS
    SPA --> KS
  end
  subgraph Netlify["Netlify (hosting provider)"]
    CDN["Static files + _headers<br/>strict CSP, frame-ancestors none"]
    subgraph Srv["Netlify Server, one instance (scale.max = 1)"]
      APP["app.ts<br/>HTTP, auth, origin guard, rate limits"]
      ENG["engine.ts<br/>state machine, only writer of meta"]
      HUB["hub.ts<br/>read-only WebSocket fan-out"]
      RT["rt.ts<br/>event bus, per-room timers"]
      APP --> ENG
      ENG --> RT
      RT --> HUB
    end
    BL[("Netlify Blobs store wwt<br/>strong consistency<br/>create-once + CAS")]
    ENG <--> BL
  end
  SPA -- "HTTPS: mutations, snapshots" --> CDN
  CDN --> APP
  SPA <-- "WSS: auth frame, push" --> HUB
```

Trust boundaries: the browser is untrusted for time, role and identity. Every request is authenticated by a token whose SHA-256 is stored with the member record. The single server instance holds only sockets, timers and rate buckets; **all truth is in Blobs**, so a restart loses nothing. Full detail: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

| Component | Responsibility | Source |
|---|---|---|
| SPA | Rendering, local session, clock offset, keepsake. Never sends time or roles | [`src/`](src) |
| `app.ts` | HTTP routes, validation, Origin guard, rate limits | [`netlify/server/app.ts`](netlify/server/app.ts) |
| `engine.ts` | All room logic; the only writer of `meta` | [`netlify/server/lib/engine.ts`](netlify/server/lib/engine.ts) |
| `store.ts` | Blobs adapter: `create` (onlyIfNew), `cas` (onlyIfMatch) | [`netlify/server/lib/store.ts`](netlify/server/lib/store.ts) |
| `hub.ts` / `rt.ts` | Authenticated read-only sockets, bus and timers | [`hub.ts`](netlify/server/lib/hub.ts), [`rt.ts`](netlify/server/lib/rt.ts) |

## Core mechanisms

### Writes without transactions: one commit point
Netlify Blobs offers conditional writes (`onlyIfNew`, `onlyIfMatch`) but no multi-key transactions. So every logical change has exactly one commit point and everything else is an idempotent projection that can be recomputed.

- **State changes** read `meta`, check the guard, write idempotent side effects, then do one compare-and-swap on `meta` with `v+1`. The loser of a race re-reads and sees the winner. A crash before the CAS leaves state unchanged; the next request redoes the work. [`commit`](netlify/server/lib/engine.ts#L56), [`transition`](netlify/server/lib/engine.ts#L182)
- **A note** is committed by creating `secret/slot/{memberId}/{k}` (k = 1 to 3), which doubles as the per-member cap. The public projections `note/{id}` and `secret/author/{id}` are created afterwards and **healed by the start transition** if a crash skipped them. [`submitNote`](netlify/server/lib/engine.ts#L292)
- **A guess** is one create-once key per member per layer, so a parallel duplicate cannot count twice.
- **Deletion** commits by CAS-ing `meta` to `EXPIRED`, then purges, and removes `meta` last, so a crash mid-purge resumes.
- Blobs throws a 404 for a conditional write on a missing key; the adapter maps it to `'missing'` ([`store.ts`](netlify/server/lib/store.ts#L30-L45)).

Evidence: AT-CAS-1 (25-way races, one winner), AT-CRASH-1 (a simulated crash before and after each of the 56 mutating writes of a full game, 112 crash points, plus resumable delete and an orphaned-note case), and real-Blobs draft runs listed in [docs/EVIDENCE.md](docs/EVIDENCE.md).

### Server-authoritative state machine
`COLLECTING → LOCKED → GUESSING(i) → REVEALING(i) → REVEALED(i) → … → FINALE`, and any state → `EXPIRED`. Timed transitions are lazy: [`settle`](netlify/server/lib/engine.ts#L169) applies everything that is due before any request is answered, so a request after an outage catches up, while a per-room timer on the in-process bus makes reveals fire with nobody making requests. A reveal detected late restarts a full countdown, so nobody misses it. Transition table: [ARCHITECTURE §State machine](docs/ARCHITECTURE.md#state-machine-authoritative).

### The hidden-author gate
Author ids are stored only under `secret/slot/{memberId}/{k}` (the member id is in the key and the record), `secret/author/{noteId}` and `secret/result/{layer}`; the public `note/{id}` records carry no author. [`revealedUpTo(meta, now)`](netlify/server/lib/engine.ts#L383) is the single function that decides how many layers may be shown: it returns the current layer only when `state === REVEALED` **and** the server clock has passed `revealAt`. Snapshots carry the current note's text but never its author, plus booleans about the caller. `GET /results?layer=i` for an unrevealed layer returns 403. The order of notes is a seeded shuffle, independent of creation time and member order. Tests: AT-HA-1 (every role and phase, including raw storage), AT-HA-2 (order, host power, errors never echo ids), EQUIV-1 (a mutant that ignores the clock is killed).

### WebSocket synchronization
Sockets are read-only; mutations go over HTTP. The first frame must be `{type:'auth', token}` within 5 s; limits are 5 sockets per member, 150 per room, 1000 per instance, 1 KB and 20 frames per second. A commit publishes on the bus and [`hub.ts`](netlify/server/lib/hub.ts#L142) sends each member their own snapshot plus newly revealed layers; immutable data is cached so the reveal push costs about zero Blobs reads (AT-REV-4). A 2.5 s reconcile tick notices commits made by another instance. On the client, [`clock.ts`](src/core/clock.ts) keeps the lowest-round-trip offset to server time so a countdown is correct on a skewed device (AT-CLK-1), and [`feed.ts`](src/core/feed.ts) applies an equal version with a newer `serverNow`, because notes and guesses do not bump `v` (AT-VER-1). [`conn.ts`](src/core/conn.ts) pings every 25 s, syncs every 3 s while a screen needs counts, declares a silent socket dead after 45 s, reconnects with jittered backoff and falls back to HTTP polling (AT-CONN-1).

### Identity and session recovery
There are no accounts. The server issues `token = "<slot>.<secret>"` (192-bit secret), stores only the SHA-256, compares in constant time ([`authMember`](netlify/server/lib/engine.ts#L219)) and takes role from the member record, never from the request. The browser keeps the token, invite code, nickname and Idempotency-Key in `localStorage` (`wwt.s.<room>`). If the token is rejected, or the response to a join was lost, re-joining with the saved key rotates the token for the *same* member and works after the game has started (AT-AUTH-1). Limits, stated plainly: the key lives in the same `localStorage` entry as the token, so this covers lost responses and rotated tokens, not a cleared or lost browser profile, which is a lost seat. **The organizer is created without an Idempotency-Key ([`createRoom`](netlify/server/lib/engine.ts#L232)), so there is no host recovery path at all**: if the host's browser data is lost, nobody can regain host powers (start, delete) for that gift, and its deadline and expiry still run. If the response to *create* is lost, the room exists but the host never receives a token; it is an orphan until the sweeper expires it.

### Offline keepsake
[`buildKeepsake`](src/core/keepsake.ts) renders one HTML document on the device from authenticated post-reveal data. All user text goes through `esc()`, the file has no script and no network access (CSP `default-src 'none'`), and it prints cleanly. It is never uploaded or hosted. The downloaded file does name every author, so it should be shared with care.

## Netlify integration

| Technology | What it does here | Without it | Evidence |
|---|---|---|---|
| **Netlify Server** (`@netlify/server` 0.1.6) | Long-lived Node process in [`netlify/server/index.ts`](netlify/server/index.ts): HTTP API and `upgradeWebSocket` for the live reveal; in-memory sockets, timers and rate buckets; `scale.max = 1`; `onShutdown` closes sockets with 1012 | The synchronized reveal would need polling or a third-party realtime service | AT-WS-1, AT-WS-2, AT-REV-3, AT-TIMER-1; remote draft and production runs |
| **Netlify Blobs** (`@netlify/blobs` 11.1.12) | The only datastore: store `wwt`, strong consistency, `onlyIfNew` and `onlyIfMatch` as the concurrency primitive | No place for state; all game truth lives here | AT-CAS-1, AT-CRASH-1, real-Blobs runs (two live instances, redeploy mid-game) |
| Netlify static hosting and `_headers` | Serves the SPA with CSP, `frame-ancestors 'none'`, nosniff, no-referrer | Meta-only CSP could not enforce `frame-ancestors` | AT-HDR-1; production header checks |
| Netlify CLI 27.23.0 (dev dependency) | Draft deploys (`--alias`), two production deploys (the original allotment of one, plus a second the owner explicitly authorized), rollback via `restoreSiteDeploy` | n/a | [`evidence/m5-production-2026-12-07.md`](evidence/m5-production-2026-12-07.md) |

Not used: Netlify Functions, Edge Functions, Identity, Database, AI Gateway, Agent Runners. A Netlify-injected HUD script appears in production HTML and is blocked by our CSP; see Known limitations.

Rationale and rejected alternatives: [DECISIONS.md](DECISIONS.md) (D1 single instance with state in Blobs, D2 mutations over HTTP and read-only WebSocket, D3 separate `secret/` prefix, D5 lazy transitions, D14 one commit point per write).

## Results

Counts are per suite and are not summed. Each row names the environment.

| Check | Environment | Result | Source |
|---|---|---|---|
| Typecheck, build, `npm run test:g1` (75 in-process acceptance tests) | Clean checkout, 2026-12-07 | clean, built, **75/75** | re-run for this documentation; see [EVIDENCE](docs/EVIDENCE.md#reproduce-locally) |
| Multiplayer UI run (`scripts/ui-e2e.mjs`, four isolated browser contexts) | Local | 108/108 | `evidence/m3-ui-m5-final-2.json` |
| Multiplayer UI run | **`m5-draft` deploy** (real Netlify + Blobs) | **106/106** | `evidence/m3-ui-m5-draft.json` |
| Solo demo (`scripts/demo-e2e.mjs`) | `m5-draft` | 15/15, finale reached in 87 s | `evidence/m4-demo-m5-draft.json` |
| Visual audit (contrast, overlap, long notes; light, dark, reduced motion) | Local 105/105; `m5-draft` 48/48 (room-free pages only) | pass | `evidence/m4-visual-polish-m5-final.json`, `evidence/m4-visual-polish-m5-draft-2.json` |
| M5 frontend checks (`scripts/m5-checks.mjs`) | Local | 21/21 | `evidence/m5-checks-m5-final.json` |
| Isolation (cross-room WS and HTTP, leak scan of 36 frames) | **`m5-draft` deploy, not production** (the workflow refuses production by design; server code is identical) | **11/11** | `evidence/g2-remote-iso-ci-47903202662.json` |
| Production smoke: headers, probe routes, origin guard, WebSocket | Production | headers present, 12/12 probe and legacy routes 404, foreign-origin POST 403, WebSocket 1/1 | `evidence/m5-production-2026-12-07.md` |
| Production solo demo | Production | **13/15**, finale in **67 s** | `evidence/m5-prod-demo-m5-prod.json` |

The two production demo failures are the checks "no console errors" and "no CSP violations". Netlify injects an inline script and style (`/.netlify/scripts/hud`) into production HTML and our strict CSP blocks them. The identical checks pass with zero violations on the draft deploy, which has no injection. `unsafe-inline` was deliberately not added.

### Synchronization measurements
The multiplayer run records, per layer, the spread between the four devices' stamp times and each device's lateness against the server's `revealAt` (`notes` in `evidence/m3-ui-*.json`). Four headless browsers on one machine are not four phones.

| Run | Spread between devices (4 layers) | Stamp lateness after server `revealAt` | Source |
|---|---|---|---|
| Local, earlier run | 0 to 1 ms | 12 to 34 ms | `m3-ui-m5-final.json` |
| Local, final build | 0 to 3 ms | 9 to 37 ms | `m3-ui-m5-final-2.json` |
| **Draft deploy (real Netlify)** | 0 to **56 ms** | **309 to 488 ms** | `m3-ui-m5-draft.json` |

What this shows: devices agree with each other well (the in-test threshold is a 250 ms spread, met everywhere). What it does **not** show: the product target "reveal timestamps agree within 250 ms of server time" is **not demonstrated on a deployed server**, because the draft stamps landed 309 to 488 ms after `revealAt`. The delay is expected (the author is committed and pushed only after `revealAt`, and the offset estimate has network error) but it is unquantified and no physical-phone run exists. Reveals are synchronized *with each other*, not timed to the server clock to within 250 ms.

## Verify it yourself

Reviewer walkthrough (no account, no credentials):

1. Open [the demo](https://who-wrapped-this-n1.netlify.app/#/demo) and press start. It creates one real room and four clearly labelled simulated friends.
2. You are the organizer and a real guesser; the four `(sim)` friends write their notes and guess automatically. Guess each note, then watch the countdown and the signature stamp: the author appears only when the server reveals it.
3. In browser devtools, open Network → WS → `/api/ws`. Before each reveal the frames contain no author; after it they appear only under `reveals`.
4. Finish, download the keepsake, disconnect from the network and open the file. It renders fully offline.
5. Check the server surface from a terminal:
   ```bash
   curl -s https://who-wrapped-this-n1.netlify.app/api/health
   curl -sI https://who-wrapped-this-n1.netlify.app/ | grep -iE 'content-security|x-frame|nosniff|referrer'
   curl -s -o /dev/null -w '%{http_code}\n' https://who-wrapped-this-n1.netlify.app/api/state   # 404: the probe is disabled
   ```
6. Reproduce the core checks locally (below). The production bundle files (`index-B9obaT9z.js`, `index-ksghwXvz.css`) have the same content-hashed names as a clean checkout's `npx vite build`. This shows the same build inputs, not an audited supply chain.

## Getting started

Prerequisites: Node.js and npm. Developed and tested on Node 24.23; the tests execute TypeScript natively, so use a Node that does (22.18 or later; not tested here). No account, environment variable or paid service is needed to run the tests or the local app.

```bash
git clone https://github.com/osodotsol/wwt-who-wrapped-this.git && cd wwt-who-wrapped-this
npm ci
npm run typecheck
npm run test:g1                    # 75 in-process acceptance tests, no network
npx vite build                     # dist/: about 78 kB JS and 51 kB CSS (27 kB and 12 kB gzip)
node scripts/devserver.mjs 8898    # full app on an in-memory store, http://localhost:8898 (leave running; use a second terminal below)
```

Browser runs need Chrome or Edge. On Windows the scripts find a default install; elsewhere set `CHROME_PATH`. **Always set a unique `TAG`**: it names the output files, and the default (`local`) overwrites the recorded `evidence/*-local.*` files, which this repository treats as append-only history.

```bash
export CHROME_PATH="/usr/bin/google-chrome"    # example; path to your Chrome or Chromium
export TAG="repro-$(date +%Y%m%d-%H%M)"
node scripts/ui-e2e.mjs   http://localhost:8898   # four-device game; writes evidence/m3-ui-$TAG.json
node scripts/demo-e2e.mjs http://localhost:8898   # solo demo; writes evidence/m4-demo-$TAG.json
```
These runs add files under `evidence/` (JSON, keepsake HTML, screenshots in `evidence/m3-shots/$TAG`); remove the `repro-*` ones if you do not want to keep them. `visual-audit.mjs` and `m5-checks.mjs` take the same `TAG`.

The remote checks (`scripts/g2-remote.mjs`, `scripts/demo-e2e.mjs` against a deployed URL) create real rooms and are rate limited to 5 creations per hour per IP; they run from GitHub Actions against exact allowlisted hosts only. Deploying needs your own Netlify site and `netlify-cli` (installed locally by `npm ci`); this repository's deploy history is in `evidence/`. Do **not** set `N1_PROBE_ENABLED` on a public deploy.

## Repository map

```
netlify/server/        server: index.ts (wiring, WS), app.ts (HTTP), lib/{engine,store,hub,rt,types,util}.ts
src/                   client: core/ (UI-free: api, clock, conn, feed, session, keepsake, demo), ui/ (screens)
public/                _headers (CSP), fonts/ (OFL), img/ (Pexels photos, CREDITS.md)
scripts/accept/        the 75 acceptance tests; scripts/*.mjs browser and remote checks
docs/                  SPEC, ARCHITECTURE, API, ACCEPTANCE, DESIGN, EVIDENCE, screens/
evidence/              recorded runs and deploy records (append-only history; see docs/EVIDENCE.md)
.github/workflows/     smoke.yml, remote-iso.yml (exact-host guards)
```

## Security and privacy

Threats and controls: [SECURITY.md](SECURITY.md). In short: server-authoritative time and roles, hashed tokens, Origin guard on writes, rate limits and hard caps, strict CSP with no inline script or style, `textContent` for all user text, probe code disabled unless an environment flag is set. No third-party scripts, fonts, images or analytics are loaded. The automated checks here are the project's own tests and scans; this repository has **not** had an independent professional security audit.

What data exists: nicknames, free-text notes (which can contain whatever people write, including personal information about them or others), optional mood emoji, the recipient's name and occasion, guesses, hashed tokens and invite code, and short-lived in-memory IP rate buckets (the code does not store or log IP addresses; Netlify, as host, sees them). No email, account or analytics data is collected, but this is not a claim that no personal data is processed. Who can see it: members of a gift see its roster, and after each reveal that note's author and guesses; the organizer has no extra read access; anyone holding the invite link can join while a gift is collecting. Netlify hosts and processes the traffic and storage under its own policy. Retention: rooms become eligible for deletion 7 days after the finale or 3 days after the window closes if never started, and are removed by a sweeper that runs every 15 minutes while the server instance is up, handles at most 40 rooms per pass, and also reaps rooms when touched, so removal is at or after that time and not guaranteed to the minute; organizer delete is immediate. Netlify's own storage, backup and log retention is outside this project's control. Browsers keep a session in `localStorage`; downloaded keepsakes stay on the user's device. Retention is tested in AT-RET-1 (`scripts/accept/g2.test.ts`). The deployed site's privacy text is less complete than this paragraph. Corrected wording is implemented in a local, unpushed commit and in [docs/PRIVACY_PROPOSAL.md](docs/PRIVACY_PROPOSAL.md); it is **not deployed** and needs a production deploy and the owner's approval.

## Known limitations

- Not tested on physical phones; mobile behaviour is verified in headless Chrome at 360×640.
- Production 429 (rate limit) behaviour and a platform-initiated WebSocket cut have not been observed in production.
- Creating a gift has no server idempotency key: a lost create response orphans a room and the organizer never gets a token (the sweeper expires it). The organizer also has no recovery key, so lost browser data means lost host powers.
- Member recovery works only while browser storage survives (token and key share one `localStorage` entry).
- The 250 ms server-time target is not demonstrated: draft stamps were 309 to 488 ms after `revealAt` (spread between devices up to 56 ms). No physical phones.
- Deletion timing is at or after eligibility (sweeper cadence), not exact.
- One server instance (`scale.max = 1`): fine for small rooms, not horizontally scalable by design (D1).
- Isolation was exercised on the draft deploy, not production.
- The production demo reports 13/15 because of the Netlify HUD injection described above.
- A lost browser profile loses the seat; there are no accounts to recover from.

## Licence and attribution

No licence file has been applied yet, so by default all rights are reserved. The recommended licence for the original source code is MIT, pending the owner's approval; third-party material keeps its own licences ([AI_USAGE.md](AI_USAGE.md#third-party-material)).

- **Netlify material:** the `netlify-*` agent skills in `.claude/skills/` are Netlify's MIT-licensed documentation (© 2025 Netlify); the notice and the licences of the Netlify packages used are in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
- **Fonts:** Bricolage Grotesque and Newsreader, SIL OFL 1.1; texts in [public/fonts/](public/fonts).
- **Photographs: unresolved.** They are Pexels-licensed stock ([public/img/CREDITS.md](public/img/CREDITS.md)). The Pexels License does not allow redistributing photos on other stock or wallpaper platforms and does not allow selling them unaltered; whether bundling them in a public source repository (especially one under MIT) is acceptable has **not been cleared**. Making the repository public is blocked until the photos are replaced with CC0 or original images, or Pexels' terms are confirmed in writing. Serving them on the site is a separate, ordinary use.
- Brand marks and art are original. The people in photographs are stock models, not users. Development was AI-assisted; see [AI_USAGE.md](AI_USAGE.md).

## Corrections
Historical evidence is never edited. Corrections to earlier statements are listed in [evidence/errata-2026-12-08.md](evidence/errata-2026-12-08.md).
