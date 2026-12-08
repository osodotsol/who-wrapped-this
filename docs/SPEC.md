# Product specification

**Who Wrapped This?** — a group gift for one recipient, made of anonymous notes the group then guesses and reveals together.

## Roles (token-bound, see ARCHITECTURE §Auth)
- **Host**: creates the room, starts the game, may reveal or advance early, may delete. Is also a member (writes and guesses like anyone). Gets no extra read access to authors.
- **Member**: joins by invite link with a nickname; writes notes; guesses authors.
- **Viewer-of-keepsake**: any member after reveal. No separate recipient account; the host may share the keepsake file with the recipient.
- **Recipient (optional seat)**: the person being gifted may join by the invite link as an ordinary member and tick "I'm the one being gifted" (a client-side flag, no server role). They write no note, unwrap and guess like anyone, and are counted among the guessers (no scoreboard is shown; D37). Starting needs 3 people and 3 notes in total, not a note from everyone.
- **Judge**: opens `/demo`; a solo scripted room (see Demo). Roles are bound to the server-issued token, never to client claims.

## Flow
1. **Create** (host, <30 s): recipient, occasion (preset), optional collection window (default 48 h, max 7 d). Gets an invite link.
2. **Collect** (async): members open the link, pick a nickname, write ≤3 text notes each (≤280 chars, optional mood emoji). Everyone sees counts only; authors see their own notes. Late join is not allowed after start.
3. **Layers** (live, starts when the host presses Start, or at the deadline, with ≥3 members and ≥3 notes). The server shuffles the notes into layers. Each layer repeats:
   - **Unwrap**: the next note appears for everyone.
   - **Guess** (default 45 s): each member except the note's author picks the suspected author, one locked guess. Progress "5/7 guessed". Reveal starts early when everyone has guessed, or when the host reveals early.
   - **Server-coordinated reveal**: 5 s server-timed countdown, then author and who guessed right are released at one server-set time and pushed to every device, which shows them within network latency (typically well under a second); no polling.
   - **Hold** (default 8 s, host may advance sooner), then the next layer.
4. **Finale**: after the last layer, a group summary (no individual ranking, awards or disguise recognition) and a keepsake download. The server never waits on a missing player: every phase has a deadline.
5. **Keepsake**: any member downloads a self-contained HTML file (notes, authors, scores; offline, print-friendly), built client-side from authenticated post-reveal data; never hosted.
6. **Expiry**: data deleted 7 days after the finale; a room that is never started is deleted 3 days after its collection deadline; the host can delete now.

## Non-goals
Media uploads, runtime AI, payments, accounts/email, public galleries, push notifications, analytics.

## Demo (judge, solo, ≤90 s)
`#/demo` creates an ordinary room (1 h collection window) on the real server, joins 4 clearly labelled simulated friends (client-driven, D39: "Maya (sim)" etc., with their own server-issued tokens kept in `sessionStorage`), and the judge is host and a real guesser. The simulated friends write notes and guess through the same public API; the page that plays them knows their notes, so the demo shows the experience and does not prove secrecy. Timings are the **production defaults** (production wiring accepts no timing overrides); the finale is reached in about 60 to 90 s because the simulated friends guess promptly, which ends each guess phase early. "Replay"/finish deletes the room; otherwise ordinary retention applies. There is no `demo:true` flag, no server-side demo room and no separate expiry; creation is subject to the normal 5-per-hour-per-IP limit. Superseded earlier design (kept in history): a `demo/` prefix with 1 h TTL, compressed timers and a "Show me the magic" overlay.

## UX requirements (mobile first, 360×640)
Single-column, bottom-anchored primary action, ≥44 px targets, self-hosted fonts (Bricolage Grotesque, Newsreader; system serif fallback), `prefers-reduced-motion` respected, dark/light via `prefers-color-scheme`, no layout shift on reconnect, visible connection badge (Live / Reconnecting / Offline), all text via `textContent` (no HTML injection), WCAG AA contrast, keyboard operable.

## Success measures
Judge completes demo unaided in <90 s; 5 real phones complete a room with zero stuck states; reveal timestamps agree within 250 ms of server time across clients. **Measured so far:** demo finale in 61 to 87 s (local, draft, production recorded). Four headless browsers on one machine: spread between devices 0 to 3 ms locally (final build; 0 to 1 ms in an earlier run) and up to 56 ms on the draft deploy; stamp lateness after the server's `revealAt` 9 to 37 ms locally and **309 to 488 ms on the draft**. The "within 250 ms of server time" target is therefore **not demonstrated** on a deployed server (only device-to-device agreement is), and the physical-phone measure has not been run. A real three-person celebration on production, with the finale opened on a physical smartphone and the keepsake opened offline, was run by the owner on 2026-12-08 (`evidence/manual-production-2026-12-08.md`).
