# N1 progress (2026-12-04) - FINAL
Site: who-wrapped-this-n1 (1957f602-6178-4a33-a3c9-b3a6931f81cf), Free team. Protection disabled by user.
Credits: 0/300 used (budget 30). Prod deploys: 0/1. Draft deploys: 5. Spend: $0.
Changes: typescript 7.0.2->5.9.3 (approved); probe catches onlyIfMatch-on-missing throw; smoke reveal-wait margin 300->1500ms; restart-marker comment in probe.
Results (all PASS, see smoke-main.log / smoke-persist.log; run1 failure kept in smoke-main-run1.*):
- Blob onlyIfNew / onlyIfMatch: PASS. Note: onlyIfMatch on a MISSING key THROWS BlobsInternalError 404 (not modified:false) -> app must catch.
- 3-client WS sync/broadcast, synchronized + idempotent reveal: PASS
- Hidden author (WS, HTTP state, 403 pre-reveal): PASS
- Reconnect + state recovery: PASS
- Persistence across new instance (different boot id, same blobs): PASS
Findings: (1) run1 author-after-reveal failed on client/server clock skew ~0.4-0.8s -> clients must use serverNow offset, not local clock. (2) Redeploying the same branch alias did NOT restart the instance (same boot id across 4 deploys); fresh instance obtained via new branch alias. (3) TS 7 breaks netlify-cli function bundler.
