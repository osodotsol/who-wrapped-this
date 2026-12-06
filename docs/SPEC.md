# Product specification

**Who Wrapped This?** — a group gift for one recipient, made of anonymous notes the group then guesses and reveals together.

## Roles (token-bound, see ARCHITECTURE §Auth)
- **Host**: creates the room, starts the game, may reveal or advance early, may delete. Is also a member (writes and guesses like anyone). Gets no extra read access to authors.
- **Member**: joins by invite link with a nickname; writes notes; guesses authors.
- **Viewer-of-keepsake**: any member after reveal. No separate recipient account; the host may share the keepsake file with the recipient.
- **Recipient (optional seat)**: the person being gifted may join by the invite link as an ordinary member and tick "I'm the one being gifted" (a client-side flag, no server role). They write no note, unwrap and guess like anyone, and appear on the scoreboard. Starting needs 3 people and 3 notes in total, not a note from everyone.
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
`#/demo` creates an ordinary room, joins 4 clearly labelled simulated friends (client-driven, D39), judge is host + guesser; the simulated friends guess via the same public API. Timers are compressed (reveal countdown 3 s). One button "Replay" resets it. Demo rooms expire in 1 h, are rate-limited, and are marked `demo:true` (never mixed with real rooms). A "Show me the magic" overlay explains anonymity + server timing in two lines.

## UX requirements (mobile first, 360×640)
Single-column, bottom-anchored primary action, ≥44 px targets, system font stack, `prefers-reduced-motion` respected, dark/light via `prefers-color-scheme`, no layout shift on reconnect, visible connection badge (Live / Reconnecting / Offline), all text via `textContent` (no HTML injection), WCAG AA contrast, keyboard operable.

## Success measures
Judge completes demo unaided in <90 s; 5 real phones complete a room with zero stuck states; reveal timestamps agree within 250 ms of server time across clients.
