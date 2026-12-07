# ROADMAP (target 13 h, hard ceiling 15 h)

> Internal planning record from before the build; shipped state and results are in `PROGRESS.md` and `docs/EVIDENCE.md`. The M3 scoreboard and "demo overlay" items below were later removed or reworked (D37, D39).

| M | Scope | h | Gate |
|---|---|---|---|
| M0 | Foundation docs, skills, probe disabled (done in N2) | – | G0 |
| M1 ✅ (G1 passed locally 2026-12-04, ~4 h) | `lib/store` (CAS helpers, ids, token hash), meta + transitions T1–T5, create/join/notes/start/guess/reveal/results/delete endpoints, rate limiter, caps, accept scripts for AT-CAS/ST/AUTH/GU/RL | 3.5 | G1 |
| M2 | WS auth + fan-out, snapshots/versioning, reconnect + polling fallback, lazy reveal, hidden-author tests | 2.5 | G2 |
| M3 | Mobile UI: create, join, collect, guess, countdown reveal, results/scoreboard, connection badge, a11y, reduced motion | 3.5 | – ✅ (2026-12-05; keepsake file stays in M4) |
| M4 | Keepsake HTML, expiry/delete, `/demo` scripted solo room + replay + overlay | 2 | G3 |
| M5 | Security headers/CSP, 2-phone test, draft run of full suite, README, single production deploy + restart check | 1.5 | G4 |

Order is strict; cut scope in this order if over budget: scoreboard awards → demo overlay polish → note moods → edit/delete notes. Never cut: hidden-author tests, atomic transitions, probe disabling, rate limits.

Post-launch ideas (not scheduled): recipient-view link, scheduled gift-day reveal, additional languages.
