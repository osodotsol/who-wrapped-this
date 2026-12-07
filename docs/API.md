# API contracts (v1)

JSON, `no-store`. Auth = `Authorization: Bearer <token>` (server-issued; query tokens ignored). Optional `Idempotency-Key` (≤64 chars) on join and note. Errors `{error, state?, retryAfterMs?}`: 400 invalid · 401 auth · 403 role/hidden/bad_invite/bad_origin · 404 · 409 wrong_state/conflict · 410 expired · 413 too_large · 429 rate · 500 internal · 503 busy. Every success includes `serverNow` and room `v`. Phases and timing: ARCHITECTURE.

| Method & path | Role | Allowed state | Request → response |
|---|---|---|---|
| `GET /api/health` | public | – | `{ok, boot, uptimeMs}` |
| `POST /api/rooms` | public, 5/h/IP | – | `{recipient≤40, occasion∈{birthday,anniversary,farewell,thanks,congrats,other}, nickname≤20, collectHours 1–168}` → `{roomId, inviteCode, token, snapshot}` |
| `POST /api/rooms/:id/join` | invite code | COLLECTING | `{inviteCode, nickname}` → `{token, snapshot}` (same Idempotency-Key ⇒ token rotated, same member) |
| `GET /api/rooms/:id` | member | any | → `snapshot` (also settles overdue transitions) |
| `POST /api/rooms/:id/notes` | member | COLLECTING | `{text 1–280, mood?∈🎉💛😂🥹🔥✨}` → `{noteId}`; ≤3 per member (409 `note_cap`); 409 `closed` if the room locked first |
| `POST /api/rooms/:id/start` | host | COLLECTING (LOCKED finishes) | → `snapshot`; 409 `not_ready` unless ≥3 members and ≥3 notes |
| `POST /api/rooms/:id/guess` | member | GUESSING, before `guessUntil` | `{layer, memberId}` → `{locked:true}`; 409 `own_note`, `already_guessed`, `wrong_state`; 400 `bad_target` |
| `POST /api/rooms/:id/reveal` | host | GUESSING (REVEALING: idempotent) | `{layer}` → `{revealAt}` early reveal |
| `POST /api/rooms/:id/advance` | host | REVEALED | `{layer}` → snapshot (skips hold) |
| `GET /api/rooms/:id/results[?layer=i]` | member | any | → `{layers:[{layer, noteId, text, authorId, guesses:[{memberId, guessedId, correct}]}], scores:{[memberId]:{correct, fooled}}, finale}` for revealed layers only; `?layer=i` unrevealed → **403 `hidden`** |
| `DELETE /api/rooms/:id` | host | any | → `{deleted:true}`; later 410 then 404 |
| `POST /api/demo` | – | – | **Never built, by design (D39):** the demo is client-driven and uses the ordinary endpoints above (WebSocket: see below) |

**Snapshot** (never contains authors or other layers' text): `{v, serverNow, state, recipient, occasion, me:{id,nickname,role}, members:[{id,nickname,host}], counts:{members,notes}, collectUntil, layer, layerCount, guessUntil, revealAt, holdUntil, note:{id,text,mood}|null, iAmAuthor, progress:{guessed,eligible}|null, myGuess, myNotes:[{id,text,mood}]}`. `note` is the current layer's note from GUESSING on; `myNotes` only while COLLECTING.

## WebSocket `GET /api/ws?room=<roomId>` (read-only push)
Upgrade requests only (plain GET → 426; foreign `Origin` → 403; bad room id → 400). Mutations never travel over WS: use HTTP.
- **C→S** first frame within 5 s: `{type:'auth', token}`; then `{type:'sync'}` (full resend) and `{type:'ping'}` (→ `{type:'pong', serverNow}`). Frames ≤ 1 KB, ≤ 20/s. **Keepalive is the client's job**: the server closes a socket that sends nothing for 120 s (4408 `idle`), so a passive viewer must `ping` every ~25 s and must reconnect on 4408 (and on any code except 4400/4401/4404/4410/4429).
- **S→C** `{type:'state', full, snapshot, reveals:[ResultRec], scores, finale, serverNow}`. `full:true` on hello/sync/resume: `reveals` holds **every** layer revealed so far, so a reconnecting client never has a gap. Later frames carry only newly revealed layers. `snapshot.v` never decreases; ignore a frame with a lower `v`. `{type:'error', error}` precedes a close.
- **Close codes**: 4400 bad json · 4401 unauthorized · 4404 no room · 4408 auth timeout / idle · 4410 expired · 4429 capacity or flood (5 sockets per member, 150 per room, 1000 per instance) · 1009 frame too big · 1012 server restarting (reconnect with backoff and re-auth; resume is just a new `auth`).
- Authors appear **only** inside `reveals`, which is bounded by the server's revealed-layer gate; the countdown is `snapshot.revealAt` with `serverNow` for the offset, and the reveal frame is pushed by the server at that instant (no client polling).
