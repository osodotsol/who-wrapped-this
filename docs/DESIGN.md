# DESIGN — visual identity and screen map (M5 frontend)

Canonical for look, structure and motion. Behaviour and contracts stay in ARCHITECTURE / API; this file never restates them.

## Positioning
A social gifting product: friends write secret notes, then unwrap and guess together. Journey: anticipation → participation → curiosity → surprise → remembrance. Not a quiz, card generator, store or dashboard.

## Information architecture (hash routes, all pre-existing links keep working)
| Environment | Route | Screen |
|---|---|---|
| A. Marketing | `#/` (`#/?s=<section>` scrolls to a section) | Home: hero, concept, how it works, holiday campaign, occasions, sample interaction, keepsake, FAQ, closing, footer |
| B. My Gifts | `#/gifts` | Records saved in this browser (`wwt.s.*`), each verified with one authenticated `GET /api/rooms/:id` |
| B. Create | `#/new[?occ=<occasion>]` | Three steps: names → occasion → collection window + preview. One `POST /api/rooms`, only on the last step |
| C. Invitation | `#/j/:room/:code?for=` | Envelope invitation, nickname, "I'm the guest of honour" switch |
| C. Gift Room | `#/r/:room` while COLLECTING | Overview · People · My notes; invite, readiness, host start |
| C. Celebration | `#/r/:room` LOCKED → REVEALED | Immersive forest stage, no site navigation; note centred, dedicated signature line for the stamp |
| C. Memories | `#/r/:room` FINALE | "Look how loved you are." collection + keepsake download |
| Demo | `#/demo` | Real backend, simulated friends labelled `(sim)` |

## Tokens (src/styles.css `:root`; test AT-A11Y-1 reads them)
Ivory `#FAF7F0` (cream), paper `#FFFDF8`, muted paper `#F1EBDD` (cream-2), ink `#242321`, muted `#5C574E`, forest `#263D32` (primary buttons, celebration stage), burgundy `#702C35`, ribbon red `#9E303D` (display accents, stamp ink), gold `#B88A3E` (decoration only). Dark scheme applies to the app environments only (B, C); marketing is always light (photography-led). Radius 6 / 14 / 28; one soft shadow level; hairlines `rgba(36,35,33,.12)`.

## Typography (self-hosted, SIL OFL, `public/fonts/`)
Bricolage Grotesque (variable 200–800): headlines (700–800, tight tracking), UI and body (400–500). Newsreader (variable, roman + italic): editorial accents, every note's text, the keepsake look. No third-party font requests.

## Assets (`public/img/`, licences in `public/img/CREDITS.md`)
Nine Pexels-licensed photos, Pexels CDN WebP renditions (28–143 KB; fetched by `scripts/fetch-photos.mjs`, not committed). People shown are stock models, never presented as customers. Brand mark, envelopes, seal, stamp and patterns are original CSS/SVG.

## Layout and responsiveness
Designed at 360×640 first, then 768 and 1280+. Desktop hero is a 2-column editorial split with both CTAs above the fold at 1280×720; sections alternate full-bleed photo / ivory / burgundy to create overlap. Touch targets ≥44 px everywhere (the e2e audit checks every visible control).

## Motion (CSS + IntersectionObserver only; all off under `prefers-reduced-motion`)
Hero chat bubbles enter in sequence (~0.9 s apart, plays once, labelled "Illustration"). Sections rise 24 px from 8 px blur to focus once. Create steps slide 16 px. Invitation envelope flap opens. Note wrap: paper folds into an envelope and a seal presses (after server confirmation only). Celebration: note unfolds in ≤600 ms (never blocks guessing). Reveal: countdown ring, then the ink stamp presses into its own signature line below the note. Finale: memory cards assemble with a stagger.

## Functional mapping (old → new)
landing `homeScreen` → marketing home · `newScreen` → 3-step create · saved list on landing → My Gifts · `joinScreen` → invitation · `collectScene` → Gift Room · `lockedScene`/`guessScene`/`revealScene`/`revealedScene` → celebration stage · `finaleScene` → Memories · keepsake HTML restyled (same escaping/CSP/print/demo label) · demo intro restyled (same Real/Simulated facts). Engine, API, sockets, session storage format and recovery are unchanged.
