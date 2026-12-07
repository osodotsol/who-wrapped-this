# M5 production release, 2026-12-07

Production URL: https://who-wrapped-this-n1.netlify.app | deploy **6b170ca631845ed2a3c48480** (`m5-production-deploy.json`) | repo https://github.com/osodotsol/wwt-who-wrapped-this (private) | released commit 5937e4d (on top of d528113, e08374b).
Rollback target (preserved, previous production): deploy `6b15eafffb98780416c58638` via `netlify api restoreSiteDeploy`. Draft used for pre-release checks: `m5-draft` (deploy 6b16a37fde653fdf17c05ef3).

## Pre-deploy verification
- Secret scan of the pushed diff (patterns + evidence files for tokens): clean. Backend diff `netlify/`, `netlify.toml`, `package*.json` vs last release 4d00510: **empty**.
- Billing: Free plan, credits 0/300 before and after the deploy. Site protection none, no env vars, no probe flag. Spend $0. Production deploys now 2 (1 original + this authorized one).
- Rules compliance (netlify.com/unwrapped/rules, Section 3): app is new (first commit 2026-12-05, N1 evidence 2026-12-04, rules require on/after 2026-12-01); public and free without login; asset licences recorded in `public/img/CREDITS.md` (Pexels License photos, SIL OFL fonts, original brand art); personal data (nicknames, notes) is disclosed with purpose, retention and sharing in the footer, FAQ ("What do you collect about me?") and README. Only compliance change after the approved build: that privacy wording.
- Workflows restricted to exact hosts: `smoke.yml` (production + n1-draft), `remote-iso.yml` (n1-draft + m5-draft), never a pattern.

## Production results (GitHub Actions, run 47903142250 smoke, 47903202662 iso)
- Frontend served (new bundle), `/api/health` ok, headers present (CSP with `frame-ancestors 'none'`, X-Frame-Options DENY, nosniff, no-referrer), 12/12 probe/legacy routes 404, foreign Origin POST 403, unknown room 404 (`m5-prod-smoke-m5-prod-http.txt`).
- WebSocket auth/state/keepalive 1/1 (`m5-prod-m4-remote-pong-m5-prod.json`).
- Judge demo on production: **13/15**; finale in **67 s** (target 90); judge guessed every gift they did not write; sim labels, sessionStorage-only sim tokens, hidden-author scan 0 violations in 37 frames, keepsake labelled demo, replay removed the old room (`m5-prod-m4-demo-m5-prod.json`).
- Isolation A+B against the m5-draft (same server code as production): **11/11** (`g2-remote-iso-ci-47903202662.json`). Isolation is a server property and the server diff is empty; the workflow refuses production on purpose.
- Earlier on the same frontend build (draft): ui-e2e 106/106, demo 15/15, visual audit 48/48; locally 108/108, 15/15, 105/105, m5-checks 21/21.

## Known: Netlify HUD CSP noise (production only)
The 2 failing demo checks ("no console errors", "no CSP violations") are the inline `<script>`/`<style>` that the Free-tier platform injects (`/.netlify/scripts/hud`), blocked by our strict CSP (3 script/style violations, hashes `sha256-ytayYMRQ…`, `sha256-BkKP2XO6…`). Same as G4 (SECURITY.md). Our own code has no inline script or style: the identical checks give 0 violations on the draft, which has no injection. `unsafe-inline` is deliberately not added.

## Limitations
G3 physical phones not done; create has no server idempotency key; the previous release deploys remain restorable; remote 429 UX and platform socket-cut still unobserved; one production deploy beyond the original allotment used by approval.
