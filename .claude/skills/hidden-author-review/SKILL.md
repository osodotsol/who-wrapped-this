---
name: hidden-author-review
description: Checklist to prove no author identity leaks before REVEALED. Use before merging code touching notes, guesses, payloads, errors, logs, keepsake.
---

# Hidden-author review
Grep and reason about each surface; record result in PROGRESS.md.
- [ ] Note blobs store `{id,text,createdAt}` only; `memberId` is in `secret/author/{noteId}`.
- [ ] No endpoint lists or returns `secret/*` before `state === REVEALED && now >= revealAt`.
- [ ] WS/HTTP payloads, error messages, and `console.log` never contain author/member id of a note. Log only ids of the *caller*.
- [ ] A contributor may learn which notes are *theirs* (`GET /me/notes` returns noteIds they own), nothing about others'. Host gets no extra read power.
- [ ] Note order is shuffled by a server-stored seed, not by creation time or member order (timing/order side channels).
- [ ] Guess results (`correct`) are computed server-side and only released at reveal.
- [ ] Keepsake builder consumes only post-reveal API responses.
- [ ] Demo bots follow the same API path; no demo-only leak.
Test: acceptance IDs AT-HA-*. Evidence pattern: `scripts/smoke.mjs` leak regex over all WS traffic.
