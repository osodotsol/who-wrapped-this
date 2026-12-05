# Old N1 probe taken offline (2026-12-04, before any M2 deploy)
State before: protection off; 5 draft deploys (all ready) served the unauthenticated probe: 6b133667a7ec00a0b2dbafa2 (n1-draft-b), 6b1335f5142df128aaff1bc3, 6b133595ba73d571e48b31e9, 6b133511e32ae8510300b6b9, 6b13329da8a73cbfba1ad8b8 (n1-draft). No env vars set on the site (N1_PROBE_ENABLED absent).
Action: `netlify api deleteDeploy` on each of the five (site, settings and local evidence untouched). Deploy metadata is preserved in evidence/deploy-draft*.json.
After: 0 deploys; GET /api/health on both aliases, both deploy-id URLs and the production URL -> 404. No production deploy exists.
