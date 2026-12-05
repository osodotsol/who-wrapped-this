---
name: smoke-gate
description: How to run/extend smoke tests, record evidence, and decide a milestone gate while respecting credit and deploy limits.
---

# Smoke gate
- Scripts: `node scripts/smoke.mjs <baseUrl> main|persist [room]` (N1). Product tests live in `scripts/accept/` (to create) and map 1:1 to IDs in `docs/ACCEPTANCE.md`.
- Run against **local** (`netlify dev`/vite) first, then a **draft** alias. Production only at the final gate.
- Before any deploy: confirm credits (`netlify api listAccountsForUser` → `capabilities.credits`), deploy protection state, and that the probe is disabled. Ask the human first.
- Same-branch-alias redeploys do **not** restart the instance (N1). For restart tests use a new alias or an explicit idle/redeploy check recorded under "unresolved checks" in PROGRESS.md.
- Use server time for waits (`serverNow`), plus ≥1.5 s margin.
- Evidence: write new files to `evidence/` (`<gate>-<date>.log/json`); never overwrite. Record verdict + credits used in PROGRESS.md.
