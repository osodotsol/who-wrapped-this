# Who Wrapped This?

**Wrap memories. Unwrap together.**

Some of the best things people will ever say to a friend never get said, because a group card shows who wrote what and everyone writes the safe line. Who Wrapped This? turns those messages into a gift you open together. Friends each write up to three anonymous notes for one person. When the celebration begins, the notes are unwrapped one at a time on everyone's phone, the group guesses who wrote each one, and the server reveals the author to every connected participant at the same moment. When the last note is revealed, everyone can download a keepsake that works offline: every note and the name of the person who wrote it.

It is a party game, a group card and a memory book in one, built for birthdays, farewells, anniversaries, thank-yous, congratulations and the holidays.

**[Open the live app](https://who-wrapped-this-n1.netlify.app)** · **[Play the 90-second demo](https://who-wrapped-this-n1.netlify.app/#/demo)** · [How it is built](#system-architecture) · [Verified results](#verified-results) · [Getting started](#getting-started)

![Who Wrapped This? home page](docs/screens/home-desktop.jpg)

## About

- **What it does.** One person creates a gift and shares an invitation link. Friends join with a nickname and write secret notes, and the person being celebrated can join to guess without writing. When the group is ready (at least 3 people and 3 notes), or when the collection window closes, the celebration starts: each note gets a 45-second guessing round, a short countdown and a stamped reveal of its author. It ends in a shared "Look how loved you are" finale and a downloadable keepsake.
- **Who it is for.** Any group with a link: no accounts, no app to install, no payment. It is designed for phones first (360 × 640) and works in any modern browser.
- **What makes it different.** The anonymity is real, and it is the game. Nobody, the organizer included, can see who wrote a note until its reveal, because authorship never leaves the server before then. The reveal is a live moment the group shares.
- **How Netlify powers it.** A single long-lived **Netlify Server** process runs the whole celebration: HTTP API, authentication, authenticated WebSockets, a server-side state machine and per-room timers that fire each reveal. **Netlify Blobs** is the only datastore, and its conditional writes keep the game consistent without a database.
- **What is verified.** 75 acceptance tests, including crash injection at 112 points across a full game. Four-browser multiplayer runs passed on a real Netlify deploy (106/106). An owner-run celebration on production used three real browser sessions and a physical phone.
- **Status.** Live at https://who-wrapped-this-n1.netlify.app (production deploy `6b170ca6`, published 7 December 2026). Free, with no sign-in.

## For judges: experience it, then verify it

### Play the demo (about 90 seconds, on your own)
The demo needs no friends. It creates a **real gift room on the production server** and joins four simulated friends, Maya, Theo, Priya and Jonas, each clearly labelled `(sim)`. Your page plays them through the same public API a real participant uses. You are the organizer and a real guesser.

| Step | Do this | You should see |
|---|---|---|
| 1 | Open **[the demo](https://who-wrapped-this-n1.netlify.app/#/demo)** and start it | A birthday gift for "Jordan" fills with notes from the four simulated friends |
| 2 | Wait for the celebration to begin | "Gift 1 of 5: Who wrapped this?" with a mystery note and a 45-second ring |
| 3 | Pick who you think wrote it | Your guess locks; the room shows how many have guessed. If you wait, the demo reveals early to keep its 90-second pace |
| 4 | Watch the reveal | A short countdown, then the author's name is stamped on the note with how many friends guessed right |
| 5 | Play through all five notes | The finale: "5 friends wrapped 5 notes. Together you guessed …" |
| 6 | Press **Download the keepsake**, go offline and open the file | One page with every note, its author and the guessing results, fully offline |

Curious how the secrecy holds? Open your browser's developer tools at **Network → WS → `/api/ws`** during a round. Before each reveal the frames contain the note's text and nobody's name; the author appears only in the reveal frame.

The demo shows the experience. It cannot prove secrecy on its own, because the page that plays the simulated friends wrote their notes. The proof is in the automated multiplayer runs, where four isolated browser contexts each authenticate separately, and in the [owner's production celebration](#live-product-validation) with three real participants.

### Verify the engineering (about 1 minute)
```bash
git clone https://github.com/osodotsol/wwt-who-wrapped-this.git && cd wwt-who-wrapped-this
npm ci
npm run judge -- --online
```
[`scripts/judge.mjs`](scripts/judge.mjs) runs the cheap checks now and re-reads the recorded evidence, keeping the two apart. It creates no rooms, deploys nothing and needs no account. Expected output (abridged, from a run on 8 December 2026):

```
1. Checks run now on this machine
PASS  TypeScript typecheck: clean (3.0 s)
PASS  Acceptance tests (in-process, in-memory Blobs fake): 75/75 passed
PASS  Crash injection (AT-CRASH-1): 112 crash points over 56 mutating writes of a full game, each recovered
PASS  Production build: index-B9obaT9z.js, index-ksghwXvz.css
PASS  Bundle names equal production deploy: same content-hashed files as the live site
2. Recorded results, re-read from the committed evidence files (not re-run)
PASS  Four-browser multiplayer game (Netlify draft deploy, real Blobs): 106/106 in m3-ui-m5-draft.json, recorded 2026-12-07
PASS  Cross-room isolation, WS + HTTP (Netlify draft deploy, from GitHub Actions): 11/11 in g2-remote-iso-ci-47903202662.json, recorded 2026-12-07
INFO  Reveal timing, 4 browsers (draft deploy): spread between devices 0–56 ms; stamp after server revealAt 309–488 ms
3. Read-only checks against the live site (no rooms created)
PASS  Netlify Server answers /api/health: ok, uptime 32 min
PASS  Live site serves the released bundle: index-B9obaT9z.js, index-ksghwXvz.css
PASS  Feasibility probe disabled in production: /api/state → 404
```
Without `--online` it makes no network requests. Every row is described in [docs/EVIDENCE.md](docs/EVIDENCE.md).

## The gifting experience

Priya is organizing a farewell for Sam, who is moving abroad.

| | Stage | What happens | What the product does |
|---|---|---|---|
| 1 | **Create** | Priya enters Sam's name, picks *Farewell* and a 48-hour collection window | Creates the room and gives Priya a private session and an invitation link ([`createRoom`](netlify/server/lib/engine.ts#L232)) |
| 2 | **Invite** | She drops the link in the group chat | Anyone with the link can join while notes are being collected, up to 30 people. Sam can join as the guest of honour and guess without writing |
| 3 | **Contribute** | Five friends each write up to three notes of 280 characters, with an optional mood | Each note is stored secretly; everyone sees only how many people and notes are in ([`submitNote`](netlify/server/lib/engine.ts#L292)) |
| 4 | **Wrap** | Priya starts once 3 people and 3 notes are in, or the window closes on its own | The server locks the gift and shuffles the notes with a stored seed, so their order says nothing about who wrote them |
| 5 | **Unwrap** | One note at a time appears on every phone with a 45-second ring | Everyone except the note's author picks a suspect; the server refuses a guess on your own note |
| 6 | **Reveal** | A short countdown, then a stamp: *Written by Leo* | The server commits the reveal at its own deadline and pushes it to every connected phone ([`revealedUpTo`](netlify/server/lib/engine.ts#L383)) |
| 7 | **Preserve** | "Look how loved you are": one shared summary, then the keepsake | Each person downloads a single offline HTML file built on their own device ([`keepsake.ts`](src/core/keepsake.ts)) |

| Guess | Reveal | Finale |
|---|---|---|
| ![A mystery note with a 45-second guessing ring](docs/screens/demo-guess-360.jpg) | ![The author's name stamped on the revealed note](docs/screens/demo-reveal-360.jpg) | ![The finale summary and the collected notes](docs/screens/demo-finale-360.jpg) |
| The note is on screen, the author is not | The server reveals the author when the countdown ends | Every note with its author, and the download |

The keepsake is the part people keep: a printable page that needs no app, account or connection.

![Offline keepsake from the demo gift](docs/screens/keepsake-desktop.jpg)

*Screens above are from the demo, recorded by the automated browser run; the friends are the labelled simulated ones.*

Six occasions are built in (birthday, anniversary, farewell, thank you, congratulations, and holidays & just because), each with its own copy and photography. The interface follows the device's light or dark theme, honours reduced-motion settings, and keeps every control at least 44 px on phones (checked in every scene of the multiplayer run).

## Live product validation

On 8 December 2026 the owner ran a real celebration on the production site, by hand, with no simulated participants and no automation: a birthday gift for **Alex**, with **Samuel, Daniel and Sarah** each joining from an independent, separately authenticated desktop browser session and writing a note.

| Confirmed on production | |
|---|---|
| Creating the gift and its personal invitation link | ✔ |
| Independent joining and secret note contribution | ✔ |
| Live participant and note counts in the other sessions | ✔ |
| Readiness rule before the start, then the automatic start | ✔ |
| Mystery-author guessing and server-coordinated reveals | ✔ |
| The completed finale on a **physical smartphone** | ✔ |
| Keepsake download, and **opening it with no internet connection** | ✔ |

<img src="docs/screens/production-finale-phone.jpg" alt="The finale of the production celebration on a smartphone" width="300">

The downloaded keepsake is one 5 KB HTML file with no scripts and no external references. Its content policy is `default-src 'none'`, so it cannot load anything. It contains the recipient, occasion, date, the three notes with their authors, and the guessing results. All 13 checkpoints, the artifact checks and the scope (desktop browsers for the game, the phone for the finale, no timing measured on physical devices) are in the **[manual validation record](evidence/manual-production-2026-12-08.md)**. Personal messages from that celebration are not published.

## Where Netlify powers the experience

| Technology | Product capability | Implementation | Verification |
|---|---|---|---|
| **Netlify Server** (`@netlify/server` 0.1.6) | The whole live celebration: joining, notes, guesses, the timed reveal pushed to every phone, the finale | One long-lived Node process ([`netlify/server/index.ts`](netlify/server/index.ts)): HTTP API, `upgradeWebSocket` for authenticated live updates, in-memory per-room timers and an event bus that push reveals with nobody polling, a retention sweeper, `onShutdown` closing sockets with 1012 so clients reattach. `scale.max = 1` | AT-WS-1/2, AT-RT-0, AT-REV-3, AT-TIMER-1; four-browser game on a deploy (106/106); production WebSocket smoke test; owner's production celebration |
| **Netlify Blobs** (`@netlify/blobs` 11.1.12) | Gifts that persist through restarts and redeploys; exactly one winner when two people act at once | The only datastore: store `wwt`, strong consistency, `onlyIfNew` (create-once) and `onlyIfMatch` (compare-and-swap) as the concurrency primitives ([`store.ts`](netlify/server/lib/store.ts)) | AT-CAS-1, AT-CRASH-1; real-Blobs runs with two live instances and a redeploy mid-game |
| **Netlify hosting and `_headers`** | The app loads fast, from the same origin as its API | Static Vite build with strict security headers ([`public/_headers`](public/_headers)): CSP without `unsafe-inline`, `frame-ancestors 'none'`, nosniff, no-referrer | AT-HDR-1; production header checks (`npm run judge -- --online`) |

**Why the Server is fundamental.** The product's central moment is a reveal that the *server* times and pushes. That needs a process that keeps WebSockets open, holds a timer per room and acts when the timer fires, with nobody making a request. Netlify Server provides exactly that, next to the static site and the Blobs store, on one origin. Without it, the same experience would need a third-party realtime service for the sockets, a scheduler to fire reveals, and every client polling for state, with authentication repeated across systems. The reveal would then be bounded by polling intervals rather than pushed when the server commits it.

Rationale and rejected alternatives: [DECISIONS.md](DECISIONS.md) (D1 one instance with all state in Blobs, D2 mutations over HTTP with read-only WebSockets, D5 lazy transitions, D14 one commit point per write).

## System architecture

```mermaid
flowchart LR
  subgraph People["Participants"]
    ORG["Organizer"]
    FRI["Friends"]
    REC["Guest of honour"]
  end
  subgraph Browser["Each participant's browser (untrusted)"]
    SPA["Vite + TypeScript app<br/>renders state, keeps a server-clock offset"]
    LS[("localStorage<br/>session token, invite, retry key")]
    KS["Keepsake HTML<br/>built on the device"]
    SPA --- LS
    SPA --> KS
  end
  subgraph NF["Netlify"]
    CDN["Static hosting + _headers<br/>strict CSP"]
    subgraph SRV["Netlify Server: one long-lived instance"]
      APP["app.ts<br/>routes, token auth, Origin guard, rate limits"]
      ENG["engine.ts<br/>state machine, reveal gate,<br/>only writer of room state"]
      RT["rt.ts<br/>event bus + per-room timers"]
      HUB["hub.ts<br/>authenticated WebSocket fan-out"]
      SWP["retention sweeper"]
    end
    BL[("Netlify Blobs<br/>create-once + compare-and-swap")]
  end
  ORG & FRI & REC --> SPA
  SPA -- "page load" --> CDN
  SPA -- "HTTPS: create, join, note, guess, start" --> APP
  APP --> ENG
  RT -- "deadline reached: settle" --> ENG
  ENG <--> BL
  SWP --> BL
  ENG -- "committed change" --> RT
  RT --> HUB
  HUB -- "WSS push: per-member snapshot, revealed authors" --> SPA
```

The browser is trusted with nothing that matters: the server issues identities, decides roles from its own records and stamps every deadline, and clients never send a timestamp or a role. The server process holds only sockets, timers and rate-limit counters. All room state is in Blobs, so a restarted instance resumes a gift on the first request or timer.

| Component | Responsibility | Source |
|---|---|---|
| Client app | Screens, local session, server-clock offset, connection handling, keepsake | [`src/core/`](src/core), [`src/ui/`](src/ui) |
| Router | HTTP vs WebSocket, upgrade checks, disabled feasibility probe | [`netlify/server/index.ts`](netlify/server/index.ts) |
| HTTP API | Validation, token authentication, Origin guard on writes, rate limits | [`netlify/server/app.ts`](netlify/server/app.ts) |
| Room engine | State machine, guards, reveal gate, retention; the only writer of `meta` | [`netlify/server/lib/engine.ts`](netlify/server/lib/engine.ts) |
| Storage adapter | `create` (onlyIfNew) and `cas` (onlyIfMatch) over Blobs | [`netlify/server/lib/store.ts`](netlify/server/lib/store.ts) |
| Realtime | Event bus, per-room timers, socket hub | [`rt.ts`](netlify/server/lib/rt.ts), [`hub.ts`](netlify/server/lib/hub.ts) |

Full design: [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · Wire contracts: [docs/API.md](docs/API.md).

## Core engineering mechanisms

**1. Server-authoritative celebration state.** `COLLECTING → LOCKED → GUESSING(i) → REVEALING(i) → REVEALED(i) → … → FINALE`, and any state → `EXPIRED`. [`settle`](netlify/server/lib/engine.ts#L169) applies every transition that is due before any request is answered, so a gift catches up after an outage. A per-room timer fires the same transitions when nobody is making requests. If a reveal is detected late, it restarts a full countdown, so nobody misses it. Table: [ARCHITECTURE §State machine](docs/ARCHITECTURE.md#state-machine-authoritative).

**2. Mystery-author protection.** Author ids are stored only under `secret/` keys (`secret/slot/{member}/{k}`, `secret/author/{note}`, `secret/result/{layer}`); public note records carry no author. A single function, [`revealedUpTo(meta, now)`](netlify/server/lib/engine.ts#L383), decides which layers may be shown: the current layer counts only when the state is `REVEALED` *and* the server clock has passed `revealAt`. Snapshots carry the current note's text and booleans about the caller, never the author. Results for an unrevealed layer return 403, error messages never echo ids, and the organizer has no extra visibility. Tested by AT-HA-1 (every role and phase, including raw storage) and AT-HA-2, plus WebSocket frame scans on deploys. EQUIV-1 kills a mutant that ignores the clock.

**3. Conditional writes instead of transactions.** Blobs offers per-key conditional writes, not multi-key transactions. Every state change reads `meta`, checks its guard, writes idempotent side effects, then performs one compare-and-swap on `meta` ([`commit`](netlify/server/lib/engine.ts#L56), [`transition`](netlify/server/lib/engine.ts#L182)). The loser of a race re-reads and sees the winner (AT-CAS-1: 25-way races, one winner). The adapter maps Blobs' 404 on a conditional write to a missing key into `'missing'` ([`store.ts`](netlify/server/lib/store.ts#L30-L45)).

**4. Defined commit points and self-healing projections.** Each logical write has exactly one commit point. A note commits when `secret/slot/{member}/{k}` is created, a key that doubles as the three-note cap. Its public projections are recreated by the start transition if a crash skipped them. Deletion commits by moving `meta` to `EXPIRED` and removes `meta` last, so an interrupted purge resumes. AT-CRASH-1 injects a crash before and after each of the 56 mutating writes of a full game (112 points) and checks that the game still completes correctly.

**5. Concurrent contribution and guessing.** A guess is one create-once key per member per round, so a duplicate cannot count twice. Note and join retries carry an Idempotency-Key, so a retried request returns the same note or seat. Rate limits and hard caps (30 members, 3 notes each, 280 characters, 2 KB bodies) bound every room (AT-GU-1, AT-RL-1).

**6. Authenticated WebSocket synchronization.** Sockets are read-only; every change goes over HTTP. The first frame must authenticate within 5 s. Limits apply per member (5 sockets), per room (150) and per instance (1000), with 1 KB frames and 20 frames per second. A commit publishes on the bus and [`hub.ts`](netlify/server/lib/hub.ts#L142) sends each member their own snapshot plus newly revealed layers. Immutable data is cached, so a reveal push costs almost no Blobs reads (AT-REV-4). On the client, [`clock.ts`](src/core/clock.ts) keeps the lowest-round-trip offset to server time, so a countdown is right on a device with a wrong clock (AT-CLK-1).

**7. Connection and session recovery.** [`conn.ts`](src/core/conn.ts) pings every 25 s, treats a silent socket as dead after 45 s, reconnects with jittered backoff and falls back to HTTP polling (AT-CONN-1). A full resend on reconnect means a client never misses a revealed layer. A redeploy mid-game was exercised on a Netlify draft: clients reattached, every layer arrived once and no author leaked (9/9). A member whose token is rejected, or whose join response was lost, re-joins with the retry key saved in the browser and gets a new token for the same seat (AT-AUTH-1). Recovery depends on that browser storage. The organizer's session is not recoverable this way, and a lost *create* response leaves an unused room for the sweeper.

**8. My Gifts without accounts.** The gifts created or joined in this browser are listed from `localStorage`. Each status is checked with one authenticated request, and tokens are never rendered ([`gifts.ts`](src/ui/gifts.ts), AT-M5-1).

**9. Self-contained offline keepsake.** [`buildKeepsake`](src/core/keepsake.ts) renders one HTML document on the device from post-reveal data. All user text is escaped. The file has no script and no network access (`default-src 'none'`) and prints cleanly. It is never uploaded (AT-KS-1).

**10. Server-controlled expiry.** A gift becomes due for deletion 3 days after its collection window closes if it never started, and 7 days after its finale. The organizer can delete it at any time. A sweeper running every 15 minutes, plus any touch of the room, removes due gifts and the orphans of interrupted creations; the sweeper never advances a game (AT-RET-1).

## Engineering decisions

| Decision | Why | Trade-off |
|---|---|---|
| Netlify Server + Blobs, one instance | Live sockets, timers and state on one platform and origin; no database to run | Not horizontally scaled (`scale.max = 1`), which suits rooms of up to 30 |
| HTTP for changes, read-only WebSockets | Every change is validated, rate-limited and retry-safe in one place; sockets only push | Two channels to keep consistent, handled by versioned snapshots |
| Server-authoritative time and roles | A wrong device clock or a modified client cannot reveal early or act as organizer | Clients need a clock offset to show accurate countdowns |
| Conditional writes, one commit point per change | Blobs has no multi-key transactions; this design is crash-safe without them | Projections must be idempotent and healable |
| No accounts | Joining from a group chat takes one tap and a nickname | A seat lives in one browser's storage |
| Browser-local gift history | My Gifts works with no sign-in and no server-side profile | Not shared across devices |
| Keepsake built on the device | Nothing extra is stored or hosted; the memory belongs to the participant | Once downloaded, the file names every author; share it with care |
| Vanilla TypeScript, no framework | 78 kB of JavaScript (28 kB gzip) for the whole app | More hand-written UI code |
| Strict CSP, no `unsafe-inline` | Hostile note text cannot run script | Netlify's injected HUD script is blocked on production (see results) |

The full record of choices, including rejected alternatives: [DECISIONS.md](DECISIONS.md).

## Verified results

Each row names its environment. Counts belong to their own suite and are never added together.

| Check | Environment | Result | Evidence |
|---|---|---|---|
| Acceptance tests: state machine, hidden author, auth, CAS races, crash recovery, WebSocket, retention, client logic | Local, in-process (Blobs fake) | **75/75** | `npm run test:g1` |
| Crash injection across a full game | Local | **112 crash points over 56 writes**, all recovered | AT-CRASH-1 |
| Four-browser multiplayer game through the real UI | Local | **108/108** | [`m3-ui-m5-final-2.json`](evidence/m3-ui-m5-final-2.json) |
| Four-browser multiplayer game through the real UI | **Netlify draft deploy, real Blobs** | **106/106** | [`m3-ui-m5-draft.json`](evidence/m3-ui-m5-draft.json) |
| Cross-room credential isolation, WebSocket and HTTP, with a leak scan of 36 frames | Netlify draft deploy, run from GitHub Actions | **11/11** | [`g2-remote-iso-ci-47903202662.json`](evidence/g2-remote-iso-ci-47903202662.json) |
| Solo judge demo | Netlify draft deploy | **15/15**, finale in 87 s | [`m4-demo-m5-draft.json`](evidence/m4-demo-m5-draft.json) |
| Solo judge demo | **Production** | **13/15**, finale in **67 s** (whole scripted run 84 s) | [`m5-prod-demo-m5-prod.json`](evidence/m5-prod-demo-m5-prod.json) |
| Visual audit: contrast, overlap, long notes; light, dark, reduced motion | Local · draft deploy (pages without a room) | **105/105** · **48/48** | [`local`](evidence/m4-visual-polish-m5-final.json) · [`draft`](evidence/m4-visual-polish-m5-draft-2.json) |
| Frontend interaction checks: links, keyboard order, My Gifts | Local | **21/21** | [`m5-checks-m5-final.json`](evidence/m5-checks-m5-final.json) |
| Production surface: headers, disabled probe and legacy routes, Origin guard, WebSocket | Production | headers present, 12/12 routes 404, foreign-origin write 403, WebSocket 1/1 | [`m5-production-2026-12-07.md`](evidence/m5-production-2026-12-07.md) |
| Real celebration by the owner | **Production**, 3 browser sessions + a physical phone | **13/13 checkpoints**, finale on the phone, keepsake opened offline | [`manual-production-2026-12-08.md`](evidence/manual-production-2026-12-08.md) |

**The two production demo failures** are the checks "no console errors" and "no CSP violations". Netlify injects an inline script and style into production pages, and the site's strict CSP blocks them. The same checks pass with zero violations on the draft deploy, which has no injection. `unsafe-inline` was deliberately not added.

**Reveal timing.** In the four-browser runs, the devices' reveal stamps landed 0–3 ms apart locally and at most 56 ms apart on a Netlify draft deploy. On that deploy each stamp arrived 309–488 ms after the server's `revealAt`, because the author is committed and pushed only after the deadline. So participants see the reveal together, and a few hundred milliseconds after the nominal second. The project's separate 250 ms server-time target was not demonstrated.

**What the tests establish:** consistent room state under concurrent and repeated requests; no author before its reveal, for every role, in storage, snapshots, WebSocket frames and errors; authorization from server records only; recovery from a crash at any write; real multiplayer operation on Netlify; responsive, accessible rendering in both themes; and a keepsake that works offline. Method, environments, historical runs and corrections: [docs/EVIDENCE.md](docs/EVIDENCE.md).

## Getting started

Requirements: Node.js 24 (developed and tested on 24.23) and npm. Ordinary local work needs no account, environment variable or paid service.

```bash
git clone https://github.com/osodotsol/wwt-who-wrapped-this.git && cd wwt-who-wrapped-this
npm ci
npm run photos                      # fetch the 9 Pexels photos from Pexels and verify their SHA-256
npm run typecheck                   # clean
npm run test:g1                     # tests 75, pass 75, fail 0 (about 20 s)
npx vite build                      # dist/: index-B9obaT9z.js and index-ksghwXvz.css, as on production
node scripts/devserver.mjs 8898     # the full app and WebSocket hub at http://localhost:8898, in-memory store
```

The dev server runs the real server code against an in-memory store that mirrors Blobs' semantics. Netlify Server and real Blobs run only on a Netlify deploy, which needs your own site (`netlify-cli` is installed by `npm ci`).

**Optional browser runs** (Chrome or Edge; in a second terminal while the dev server runs):
```bash
export CHROME_PATH="/path/to/chrome"            # needed unless Chrome or Edge is in its default Windows location
export TAG="repro-$(date +%Y%m%d-%H%M)"         # a unique name for this run's output files
node scripts/ui-e2e.mjs   http://localhost:8898 # four-browser game, expect ALL PASS (108 checks)
node scripts/demo-e2e.mjs http://localhost:8898 # solo demo, expect ALL PASS (15 checks)
```
Each run writes its results and screenshots under `evidence/` using `TAG`. Always set a new `TAG`: the default name would overwrite recorded evidence.

## Explore the repository

```
netlify/server/        Netlify Server: index.ts (routing, WebSocket), app.ts (HTTP API), lib/ (engine, store, hub, rt)
src/                   client: core/ (api, clock, conn, feed, session, keepsake, demo), ui/ (screens)
public/                _headers (CSP), fonts/ (OFL), img/ (photo credits; photos fetched by scripts/fetch-photos.mjs)
scripts/accept/        the 75 acceptance tests
scripts/               judge.mjs, devserver.mjs, browser and remote checks, fetch-photos.mjs
docs/                  product, design, architecture, API, acceptance gates, evidence index, screenshots
evidence/              recorded runs, deploy records and validation records (append-only)
```

| To check | Read |
|---|---|
| Product scope and success measures | [docs/SPEC.md](docs/SPEC.md) |
| Visual identity and screens | [docs/DESIGN.md](docs/DESIGN.md) |
| Server design, storage layout, state machine | [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) |
| Endpoints, WebSocket frames, close codes | [docs/API.md](docs/API.md) |
| Acceptance gates and test ids | [docs/ACCEPTANCE.md](docs/ACCEPTANCE.md) |
| Every recorded result, what it does and does not show | [docs/EVIDENCE.md](docs/EVIDENCE.md) |
| Threat model and assurance level | [SECURITY.md](SECURITY.md) |
| Decisions and rejected alternatives | [DECISIONS.md](DECISIONS.md) |
| Deploy records | [evidence/m5-production-2026-12-07.md](evidence/m5-production-2026-12-07.md) |

## Security and privacy

The server holds every decision that matters and the browser is treated as untrusted.

- **Server-authoritative.** Time, state transitions, roles and authorship come from the server's clock and records. Clients never send a timestamp or a role, so a device with the wrong clock or a modified client cannot reveal early or act as organizer.
- **Server-issued credentials.** Each participant gets a server-generated token with a 192-bit secret. Only its SHA-256 is stored, compared in constant time; invitation codes are stored hashed too.
- **Room-scoped authorization.** A request's token is resolved against the member records of the room it names, so a credential from one gift is refused in another (cross-room isolation, 11/11 on a Netlify deploy).
- **Server-controlled author disclosure.** A single clock-gated function decides which layers may be shown; authors never appear in snapshots, errors or pre-reveal WebSocket frames ([mechanism 2](#core-engineering-mechanisms)).
- **Request controls.** Writes and WebSocket upgrades that carry a foreign `Origin` are refused. Per-IP, per-member and global limits cover creating, joining, notes, guesses, reads and organizer actions, and hard caps bound room size and payloads. The counters live in memory on the single server instance, so they are best-effort.
- **Safe rendering and a restrictive CSP.** User text is rendered as text and escaped in the keepsake. Scripts and styles are limited to the site's own origin (no `unsafe-inline`), with `frame-ancestors 'none'`, nosniff and no-referrer. The app itself loads no third-party scripts, styles, fonts or images; Netlify's platform injects one HUD script on production, which this policy blocks.
- **Consistent state.** Every change commits through one conditional write on Netlify Blobs ([mechanism 3](#core-engineering-mechanisms)).
- **Account-free and local.** There are no accounts or email addresses. A session lives in the browser's `localStorage`, and the keepsake is built on the device and never uploaded.

**Your data.** A gift stores the recipient's name and occasion, nicknames, notes and guesses. Everyone in the gift sees the nicknames, and after each reveal sees who wrote that note and who guessed what. Notes are not end-to-end encrypted: Netlify hosts the data, and the site owner can technically read it. Gifts become due for deletion 3 days after an unstarted gift closes and 7 days after its finale, are removed at or after that point by the server's cleanup, and can be deleted at once by the organizer. The live site's own privacy notice is shorter than this; an updated notice is prepared but not yet deployed ([docs/PRIVACY_PROPOSAL.md](docs/PRIVACY_PROPOSAL.md)).

Full threat model, assumptions and limits: [SECURITY.md](SECURITY.md) · data handling: [ARCHITECTURE §Privacy](docs/ARCHITECTURE.md#privacy). The checks above are the project's own; there has been no independent security audit.

## Licence and acknowledgements

The project's original source code, documentation and original assets (brand mark, wax seal, envelopes, stamp and pattern artwork) are released under the [MIT Licence](LICENSE), © 2026 Oti Samuel Osondu.

The MIT Licence does not cover third-party material, which keeps its own terms ([THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)):
- **Photography** from [Pexels](https://www.pexels.com) under the Pexels License, with photographers credited there. The files are not stored in this repository; `npm run photos` fetches them from Pexels.
- **Fonts:** Bricolage Grotesque and Newsreader, SIL Open Font License 1.1 ([public/fonts/](public/fonts)).
- **Netlify:** the `netlify-*` agent skills in `.claude/skills/` (MIT, © 2025 Netlify) and the npm dependencies, each under its own licence.
- Screenshots in `docs/` and `evidence/` show the app with those photographs and fonts in place.

Thanks to Netlify for Netlify Server and Blobs, and to the Pexels photographers and the font designers whose work the site shows.
