# Who Wrapped This?

A group gift made of secret notes. An organizer creates a gift for someone, friends add up to three anonymous notes each, then everyone unwraps the notes live, guesses who wrote each one, and the server reveals every author at the same moment. At the end anyone can download a keepsake: one offline HTML file with every note and its author.

**Live:** https://who-wrapped-this-n1.netlify.app · **Judge demo (about 90 s, solo, simulated friends clearly labelled):** https://who-wrapped-this-n1.netlify.app/#/demo · Free, no account, no payment.

| | |
|---|---|
| ![Home](docs/screens/home-desktop.jpg) | ![Create](docs/screens/create.jpg) |
| ![Reveal](docs/screens/stamp-desktop.jpg) | ![Memories](docs/screens/finale-desktop.jpg) |

Mobile: ![Invitation](docs/screens/invite-mobile.jpg) ![Guess](docs/screens/guess-mobile.jpg)

## Stack
Vite + TypeScript 5.9 (no framework), Netlify Server (HTTP + WebSocket) and Netlify Blobs. Dependencies are exact-pinned; the client ships no third-party runtime requests (fonts and photos are self-hosted, see `public/img/CREDITS.md`). Strict CSP, no `unsafe-inline`.

## Run and test
```
npm ci
npm run typecheck
npm run test:g1                      # 75 in-process acceptance tests, no network
npx vite build && node scripts/devserver.mjs 8898    # full local app on an in-memory store
node scripts/ui-e2e.mjs http://localhost:8898        # 4-device game in headless Chrome
```

## Where things are
Rules for agents: `AGENTS.md`. Product: `docs/SPEC.md`. Design and screens: `docs/DESIGN.md`. Server design: `docs/ARCHITECTURE.md`. Wire contracts: `docs/API.md`. Gates: `docs/ACCEPTANCE.md`. Threats: `SECURITY.md`. Decisions: `DECISIONS.md`. Status and evidence: `PROGRESS.md`, `evidence/`.

## Privacy
No accounts, ads or analytics. Only the nicknames and notes typed into a gift are stored, only to run that gift and build its keepsake; they are not sold or shared, and are deleted automatically (3 days after an unstarted gift closes, 7 days after a celebration) or when the organizer deletes the gift. Authors never leave the server before their reveal. Photos are Pexels-licensed stock; the people shown are not customers.
