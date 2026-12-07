# Publication safety review, 2026-12-07

Scope: everything reachable from any ref of the local repository at `9310b2b` (19 commits), plus the working tree, before any decision to make https://github.com/osodotsol/wwt-who-wrapped-this public. Read-only: no history rewrite, no push, no visibility change. Written as a new file; no existing evidence was touched.

## Secret scan
- Tool: **gitleaks 8.30.1** (Windows x64), downloaded from the project's GitHub release; the zip's SHA-256 (`d29144de…afc4e`) matched the published checksums file. Kept outside the repository.
- `gitleaks git . --log-opts=--all` (all 19 commits, 2.07 MB of diffs, default rules): **2 findings, both false positives**.
  - `evidence/smoke-main.log:11` (commit `dc72eb5`): a fixture string `ALICE_SECRET`, the secret author label of the N1 probe test, next to a random UUID.
  - `scripts/g2-remote.mjs:209` (commit `dc72eb5`): the literal `sec-websocket-key` value, which is the public WebSocket handshake nonce of a test client.
- `gitleaks dir .` over the working tree (454 MB incl. `node_modules`, `dist`, evidence): **no leaks**.
- Earlier manual pattern scans (token and key prefixes, Bearer, private-key blocks, emails, home paths): the only hit was a test fixture (`'Bearer x'`). No `.env`, `.netlify`, `settings.local`, key or certificate file is, or ever was, tracked.
- Limits: gitleaks default rules do not detect everything (for example unlabelled random strings). The history was small enough to also read the fixture hits by hand; the 692-image set is covered separately below.

## Screenshots and images
Distinct image blobs reachable in history: **608** (708 tracked paths, many duplicates across runs).
| Group | Count | How reviewed |
|---|---|---|
| PNG/JPG screenshots (`evidence/m3-shots`, `m4-shots`, `m5-shots`, `docs/screens`) | **598** | **All 598** extracted by blob id and (a) OCR-scanned with tesseract.js (English), 0 errors, then pattern-searched for tokens, long random ids, emails, phone numbers, IPs, URLs, credential words, GitHub/Netlify account strings, Windows paths; (b) every one viewed on contact sheets (25 sheets, 24 images each, thumbnail resolution) |
| `evidence/m5-shots/checks/hero-motion.gif` | 1 | Not opened separately; it shows the home hero motion, and its 14 source frames (`motion/hero-00…`) are among the reviewed PNGs |
| `public/img/*.webp` (Pexels stock photographs, published on the live site) | 9 | Metadata inspected: no GPS, no camera serials; 3 files embed the photographer's name and, for two, a copyright holder (public Pexels credits). Visible in reviewed screenshots; not otherwise inspected pixel by pixel |

Findings:
- Every screenshot is a programmatic page capture (sizes 360×640, 720×1280, 1280×800, 1440×900 or full-page): no desktop, terminal, browser chrome, address bar or other application is in any of them.
- Content is fictional test data only (Sam, Bea, Cy, Host, Jessica, Kim, Ola, Jordan, Maya/Theo/Priya/Jonas "(sim)", placeholder notes such as "NOTE-CY-1 …"). No real names, emails, phone numbers or credentials appeared in OCR or in the sheets.
- Invite-link text appears in 22 "collect/ready" screenshots. All but two show `127.0.0.1`/`localhost:8898`, an in-memory dev server that no longer exists. The two `m3-shots/m5-draft/*recipient-desktop.png` captures from the draft deploy show the link **truncated to the host name** (verified by opening one at full resolution): no room id or invite code is legible. Draft rooms are also finished or expired, and joining is refused after a game starts.
- Not individually proven: OCR is imperfect on small text and the contact-sheet pass is at thumbnail resolution, so a small string in a corner could have been missed by both. Nothing suspicious was seen, but this is not a guarantee.

## Other tracked artifacts
- Deploy and run JSON in `evidence/` include the Netlify **site id** (`1957f602-…`) and project and deploy URLs (`app.netlify.com/projects/who-wrapped-this-n1/…`). These identify the project; they are not credentials and need an authenticated Netlify session. No team slug, email, token or account identifier appears.
- Three early JSON files (`m3-ui-run1.json`, `run2`, `run3`) contain a local Windows path (`c:/Users/USER/…`) inside error stack traces. The username is generic.
- Author identities: 16 commits use the owner's GitHub noreply address; 3 early commits are authored `WWT dev <dev@localhost>`. All 19 carry a `Co-Authored-By: Claude …` trailer. No personal email address is in the history.
- Keepsake samples (`m4-keepsake-*.html`) contain only fictional demo notes.
- `.claude/skills/` holds Netlify's generated agent documentation (third-party text, not secrets). The three vendor skill files accidentally modified in `ffdb4d8` were restored locally in commit `9310b2b`; history was not rewritten.

## Dependencies
`npm audit` (recorded 2026-12-06 in `g4-draft4-checks-2026-12-06.md`): 0 production vulnerabilities, 12 development-only (netlify-cli transitive). Not re-run today.

## Verdict on content
**No secret, credential, personal-data or sensitive-screenshot blocker was found.**

Open items before the repository is made public (owner decisions, not defects):
1. No `LICENSE` and placeholder `package.json` metadata (`ISC`, no author or description). MIT is recommended for original code (`AI_USAGE.md`).
2. Repository weight: about 117 MB of `.git`, 130 MB of evidence, mostly repetitive screenshots. History was not rewritten; keeping it all is allowed.
3. The live site's privacy text is less complete than the documentation (`docs/PRIVACY_PROPOSAL.md`); changing it needs a new production deploy and approval.
4. Visibility change itself and the Netlify Unwrapped submission are the owner's actions.
