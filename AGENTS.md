# AGENTS.md — Who Wrapped This?

Canonical rules for any coding agent. CLAUDE.md only adds Claude-specific notes. Docs map: SPEC → `docs/SPEC.md`, design → `docs/ARCHITECTURE.md`, visual identity/screens → `docs/DESIGN.md`, wire contracts → `docs/API.md`, gates → `docs/ACCEPTANCE.md`, why → `DECISIONS.md`, evidence index → `docs/EVIDENCE.md`, privacy wording proposal → `docs/PRIVACY_PROPOSAL.md`, AI disclosure → `AI_USAGE.md`, status → `PROGRESS.md`, plan → `ROADMAP.md`, threats → `SECURITY.md`.

## Product (one line)
Group gift room: friends add anonymous text notes asynchronously, then everyone guesses authors live; server-timed synchronized reveal; private downloadable keepsake; solo judge demo.

## Hard rules
1. **Stack is fixed**: Vite + TypeScript 5.9.x (never 7: breaks netlify-cli bundler) + Netlify Server + Blobs. Dependencies are exact-pinned in `package.json`; no new dependency without a DECISIONS.md entry.
2. **Zero spend**: no paid services, runtime AI, media uploads, payments. Budget: ≤1 production deploy and ≤30 credits until a human raises it. Check `netlify api listAccountsForUser` → `capabilities.credits` before and after any deploy.
3. **Ask before** creating/deleting remote resources, deploying, changing site protection, or touching billing. Never read or print the Netlify auth token.
4. **Server is authoritative** for time, state transitions, roles and authorship. Clients never send timestamps or roles.
5. **Authors never leave the server before REVEALED** (not in WS, HTTP, logs, errors, or blobs readable by list endpoints).
6. State transitions use blob CAS only (`docs/ARCHITECTURE.md` §Crash-safe write protocol). Read the `netlify-blobs-cas` skill before touching storage.
7. `evidence/` is append-only history. Never edit or delete files there; add new files.
8. Probe code (`netlify/server/probe.ts`) is disabled unless `N1_PROBE_ENABLED=1`; don't enable on public deploys.
9. Mobile first: design at 360×640, touch targets ≥44px, no hover-only affordances.

## Commands
`npm run typecheck` · `npm run test:g1` (27 acceptance tests, in-process, no network). Server code: `netlify/server/` (`lib/engine.ts` owns all room logic and is the only writer of `meta`). Probe: `probe.ts`, loaded only if `N1_PROBE_ENABLED=1`.

## Workflow
Small commits per milestone item; update `PROGRESS.md` (≤10 lines per entry); pass the milestone gate in `docs/ACCEPTANCE.md` before moving on; record choices that cost >30 min of thought in `DECISIONS.md`. Prefer deleting code to adding config. Docs say each fact once — link, don't copy.
