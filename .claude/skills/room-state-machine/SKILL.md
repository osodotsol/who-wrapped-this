---
name: room-state-machine
description: How to add or change room states, transitions, guards and server timers without breaking atomicity or recovery.
---

# Room state machine
Authoritative definition: `docs/ARCHITECTURE.md` §State machine. Do not restate it elsewhere.

Checklist for any change:
1. Add the transition to the table in ARCHITECTURE.md (from, to, actor role, guard, side effects).
2. Implement as one function `transition(room, from, to, actor)`: read meta → check `meta.state === from` and role → idempotent side effects → CAS meta (`version+1`). Same call twice must return the same result (double-click, retry, two clients).
3. Time comes from the server only: store absolute `*At` epoch ms in meta; clients receive `serverNow` and compute an offset (N1: client/server skew was 0.4–0.8 s).
4. Timed transitions are **lazy**: any request/WS sync that sees `now >= revealAt` finalizes the state. Do not depend on `setTimeout` surviving a restart.
5. Every endpoint declares allowed states; wrong state → 409 `{error:'wrong_state', state}`.
6. Add an acceptance test ID in `docs/ACCEPTANCE.md`.
