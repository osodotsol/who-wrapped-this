# G4 draft4 non-room checks (2026-12-06 ~21:00 UTC)
Draft: https://n1-draft--who-wrapped-this-n1.netlify.app (deploy 6b15ccb0185711ab66f9d159, `g4-deploy-4.json`). No rooms created by these checks.
- `/` and `/assets/*.js`: 200 with CSP incl. `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Permissions-Policy` (served from `public/_headers`; Netlify Server unaffected: `/api/*` still carries its own `no-store` + `default-src 'none'; frame-ancestors 'none'` headers).
- Probe routes `/api/cas|state|author|cleanup`, `/ws` GET+POST: all 404. `/api/probe`: 404. Unknown room unauthenticated: 404. Foreign-Origin POST /api/rooms: 403.
- Credits 0/300 used before and after the deploy (`netlify api listAccountsForUser`).
- `npm audit --omit=dev`: 0 vulnerabilities. Full `npm audit`: 12 (11 moderate, 1 high), all dev-only transitive deps of `netlify-cli` (glob/minimatch in `@vercel/nft` etc.), not shipped; no fix applied (would need a dependency change).
- Remote room tests NOT completed: `g2-remote-iso-draft4-iso.json` failed with `fetch failed` (ping 175 ms avg, 20% loss, TTFB 1.3-2.7 s). Stopped per instruction.
