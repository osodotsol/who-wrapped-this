# Manual production celebration, 2026-12-08

The project owner ran one complete gift on the live production site by hand, using real browsers and a physical smartphone, with no simulated participants and no test automation. This record is written from the owner's account of the session and from the two artifacts listed below; it is not an independent usability study.

| | |
|---|---|
| Site | https://who-wrapped-this-n1.netlify.app, production deploy `6b170ca631845ed2a3c48480` (published 2026-12-07 19:44 UTC, still the live deploy on 2026-12-08) |
| Gift | Birthday, for Alex |
| Participants | Samuel, Daniel and Sarah, each in an independent, separately authenticated desktop browser session |
| Notes | 3 |
| Phone | the finished celebration was opened on a physical smartphone in its mobile browser |

## Checkpoints confirmed by the owner
| # | Checkpoint |
|---|---|
| 1 | Gift created on production |
| 2 | Personal invitation link issued |
| 3 | Participants joined independently through the link |
| 4 | Secret notes contributed |
| 5 | Participant and note counts updated live in the other sessions |
| 6 | Readiness rule enforced before the celebration could begin |
| 7 | Celebration began automatically |
| 8 | Mystery-author guessing |
| 9 | Server-coordinated author reveals |
| 10 | Completed memory collection (finale) |
| 11 | Finale rendered on a physical smartphone |
| 12 | Keepsake generated and downloaded |
| 13 | Downloaded keepsake opened without an internet connection |

## Artifacts
- **Phone screenshot of the finale** ([`docs/screens/production-finale-phone.jpg`](../docs/screens/production-finale-phone.jpg)). Cropped from the owner's original to remove the phone's status bar and every personal message; the browser's address bar (`…this-n1.netlify.app`) and the finale summary ("3 friends wrapped 3 notes. Together you guessed 1 of 1.") are kept. A second phone screenshot, showing the full notes with their authors and the organizer's "Delete this gift" control, is kept privately by the owner because it contains personal messages.
- **Downloaded keepsake** (`gift-for-alex.html`, 5,043 bytes, SHA-256 `4af42a10e27af7b90af822668976a6b3a37154f85020ddc3cdc1ed8db494b2ed`). Kept privately by the owner, not committed, because it contains the participants' personal messages. Inspected on 2026-12-08:
  - one self-contained HTML file with inline CSS and the policy `default-src 'none'; style-src 'unsafe-inline'`;
  - 0 `<script>` elements, 0 inline event handlers, 0 `http(s)://` references, 0 `src`/`href` attributes, 0 `url(` or `@import`, so it cannot load anything over the network;
  - recipient, occasion and date; the three participants; three notes, each with its author; per-note guessing results.
  - The structure matches the output of [`src/core/keepsake.ts`](../src/core/keepsake.ts).

The keepsake's tallies show that one guess was locked across the three notes, and it was correct; the other two notes record "nobody guessed this one". The finale summary agrees ("you guessed 1 of 1").

## Scope
- The multiplayer session used three desktop browser sessions on the owner's equipment; only the finale was inspected on the smartphone.
- No synchronization timing was measured on physical devices, and network loss and reconnection were not exercised by hand. Those properties are covered by the automated suites in [`docs/EVIDENCE.md`](../docs/EVIDENCE.md).
- Nothing was deployed for this session; it used the site exactly as released.
