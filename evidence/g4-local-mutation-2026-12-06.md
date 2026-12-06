# G4 local mutation run (2026-12-06)
Each mutant applied to `engine.ts`/`store.ts` one at a time, full `npm run test:g1` run, file restored (git status clean after). Suite: 74 tests (73 + new `scores.test.ts`).
| Mutant | Result |
|---|---|
| Reveal gate off by one (GUESSING exposes current layer) | CAUGHT (7) |
| `revealedUpTo` ignores `revealAt` | CAUGHT (1) (was an accepted equivalent mutant at G1; now killed) |
| `results()` hidden-layer 403 guard removed | CAUGHT (5) |
| Grading inverted | CAUGHT (2) |
| `iAmAuthor` without live gate | CAUGHT (1) |
| `fooled` credited to the guesser instead of the author | **NOT CAUGHT** first run -> test gap; `scores.test.ts` added -> CAUGHT (1) |
| Store ignores `onlyIfNew` | CAUGHT (9) |
| Store ignores `onlyIfMatch` | CAUGHT (1) |
Note: one full-suite run showed 1 failure that did not reproduce (3 later full runs 74/74, single-file run pass). Cause unidentified; treated as a flake, watch it.
