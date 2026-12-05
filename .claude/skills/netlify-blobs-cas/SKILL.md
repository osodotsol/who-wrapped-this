---
name: netlify-blobs-cas
description: Rules for Netlify Blobs conditional writes, uniqueness, and atomic room transitions in this project (from N1 evidence).
---

# Netlify Blobs CAS rules
- Store: `getStore({ name: 'wwt', consistency: 'strong' })`. Always strong.
- **Create-once**: `setJSON(k, v, { onlyIfNew: true })` → `modified:false` if it exists. Use for notes, guesses (one per member per note), reveal marker, members.
- **Update**: read with `getWithMetadata`/etag, then `setJSON(k, v, { onlyIfMatch: etag })`. `modified:false` = lost race: re-read, re-validate guard, retry ≤5 times with jitter.
- **N1 finding**: `onlyIfMatch` on a *missing* key **throws** `BlobsInternalError` (404), it does not return `modified:false`. Wrap CAS helpers: catch 404 → treat as "missing".
- Never use read-then-`set` without a condition for anything another client can race.
- **One commit point per logical write** (docs/ARCHITECTURE §Crash-safe write protocol): the commit is a single create-once or CAS; every other blob is an idempotent projection that a later `settle()`/heal re-derives. Never order two non-idempotent writes and hope.
- Test crash safety by wrapping the `Store` and throwing before/after every mutation (`scripts/accept/crash.test.ts`).
- Room truth is `room/{id}/meta` (has `version`, `state`). Transition = CAS meta with `version+1` after guard check. Side-effect blobs are written *before* the meta flip and must be idempotent (create-once).
- Authorship lives only under `room/{id}/secret/` and is never returned by list-based endpoints.
- The instance may restart or be replaced at any time: keep zero authoritative state in memory (only WS fan-out sets + rate-limit buckets).
- Prefix listing is the only query: design keys so lists are bounded (≤100 notes, ≤30 members per room).
Evidence: `evidence/smoke-main.log`, `evidence/smoke-persist.log`.
