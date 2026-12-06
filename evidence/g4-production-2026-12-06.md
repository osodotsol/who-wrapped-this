# G4 production release record (2026-12-06)
Production URL: https://who-wrapped-this-n1.netlify.app  | deploy 6b15eafffb98780416c58638 (`g4-prod-deploy.json`) | repo https://github.com/osodotsol/wwt-who-wrapped-this (private)
Built from HEAD 109e239; `git diff bc9ca84 HEAD -- netlify src public index.html package*.json netlify.toml` empty, i.e. the same sources as the draft4 build that passed isolation 11/11 (CI run 47708329647).

## Pre-deploy
Credits 0/300 used; Free plan, no paid features; site protection none; no site env vars, no `N1_PROBE_ENABLED` anywhere; git tree clean and pushed; no earlier production deploy (published_deploy was null); draft-alias dry run of the smoke workflow 15/15 (run 47712666328).
Rollback / recovery (not needed): `netlify api restoreSiteDeploy` publishes any earlier deploy (draft4 `6b15ccb0185711ab66f9d159` is the known-good identical build); `lockDeploy` freezes publishing; `deleteDeploy` removes a deploy; there is no earlier production deploy to fall back to, so the fallback is "restore draft4 as production" or delete (site returns to 404). Data is in site Blobs with a 14-day TTL; nothing to migrate.

## Production smoke (GitHub-hosted runner, workflow `smoke`, base hard-restricted to our two hosts)
Run 47714446768 (full) and 47716673961 (demo only, tag prod2):
- Frontend: GET / 200 x3 (0.13-0.17 s), title present. `/api/health` ok, build m4-b.
- Headers on /: CSP incl. `frame-ancestors 'none'`, `X-Frame-Options: DENY`, nosniff, no-referrer: all OK.
- Probe/mutation routes /api/cas|state|author|cleanup, /ws, /api/probe, GET+POST: all 404 (12/12). Foreign-Origin POST /api/rooms: 403. Unknown room unauthenticated: 404.
- WebSocket: auth + opening state + keepalive pongs only on an idle room: PASS (1/1).
- Complete judge demo in headless Chrome at 360x640: finale in 74 s (run 1) and 70 s (run 2), target <=90; intro labels real vs simulated; sims labelled "(sim)" and their tokens only in sessionStorage; socket recovery after a cut; judge guessed all 5 gifts; finale shows group summary only (11 of 20); hidden-author scan 0 violations in 40 frames; keepsake labelled demo, no script; replay deleted the old room (404). **13/15 in both runs.**
- The 2 failures (both runs): "no console errors" and "no CSP violations": the page logs 2 blocked inline styles and 2 blocked inline scripts. Cause (proved by diffing `curl /` on production vs the draft): Netlify injects `<script async src="/.netlify/scripts/hud?variant=public" ...>` into production HTML for this Free site; it is not in our build and absent on drafts. Our strict CSP blocks the inline pieces it creates. Not a product defect and not a security regression (CSP working as designed); effect: the platform HUD is partly blocked, app unaffected. Left as is: loosening CSP (`unsafe-inline`) would weaken the policy for a platform overlay.
- Credits after: 0/300 used. Production deploys: 1/1 used. Spend $0.
- Rooms created by production verification: 3 + 2 (runner IP, deleted by the tests where applicable; others expire by TTL).

## Not verified / deferred (accepted by owner): 429 UX on a deployed build; platform-initiated socket cut. Also not run on production: iso A+B (server code identical to the draft run), AT-PER-1 two-instance read, G3 physical phones, billing page eyeball.
