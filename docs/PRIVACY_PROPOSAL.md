# Proposed live-site privacy wording (not deployed)

**Status: proposal only.** The running site (deploy `6b170ca631845ed2a3c48480`) still shows the wording under "Current". Changing it means editing `src/ui/home.ts` and doing a new production deploy, which needs the owner's approval and a deploy budget. Nothing in the runtime was changed for this proposal. If the Netlify Unwrapped entry has already been submitted, check the rules before any new production deploy: they say not to publish new production deploys of an entry's site after the track deadline until winners are announced.

The repository documents ([README](../README.md#security-and-privacy), [ARCHITECTURE §Privacy](ARCHITECTURE.md#privacy)) already carry the fuller statement below.

## What the current text leaves out
1. Authorized participant visibility: members of a gift see the roster, and after each reveal that note's author and every guess. The keepsake names every author.
2. The hosting provider processes more than "hosted on Netlify" implies: Netlify serves the pages, stores the data and handles request metadata such as IP addresses under its own privacy policy. "Not shared" is true of the project's own use but should not read as "Netlify never sees it".
3. Browser storage: a session token, invite code and nickname are kept in `localStorage`.
4. Guesses and the recipient's name are also stored.
5. The downloaded keepsake is outside the server's control once saved.

## Current (footer, `src/ui/home.ts:212`)
> Privacy: no accounts, ads or analytics. We store only the nicknames and notes people type into a gift, and use them only to run that gift and let its members download the keepsake. They are not sold or shared (the site is hosted on Netlify). They are deleted automatically, 3 days after an unstarted gift closes and 7 days after a celebration, or when the organizer deletes the gift. Your IP address is used briefly in server memory to limit abuse.

## Proposed footer
> Privacy: no accounts, ads or analytics. A gift stores the recipient's name, the occasion, the nicknames people choose, their notes and their guesses. Everyone in a gift sees its nicknames, and after each reveal sees who wrote that note and who guessed what. We use this only to run the gift and let its members download the keepsake, and we do not sell it. The site is hosted on Netlify, which stores the data and handles connection details such as IP addresses under its own privacy policy. Your browser keeps a small record in local storage so you can come back to your gifts. Gifts are deleted automatically 3 days after an unstarted gift closes and 7 days after a celebration, or when the organizer deletes the gift. A downloaded keepsake lists every note and its author and stays on your device.

## Current FAQ: "What do you collect about me?"
> Only what you type: the nickname you choose and the notes you write, plus the gift’s name and occasion. They are used only to run the gift and to build your keepsake, they are not sold or shared (the site is hosted on Netlify), and people in the same gift see the nicknames. There are no accounts, analytics or ads. Your IP address is used briefly in server memory to limit abuse.

## Proposed FAQ answer
> Only what you type: the nickname you choose, the notes you write, your guesses, and the gift’s recipient and occasion. People in the same gift see everyone’s nicknames, and after each reveal they see who wrote that note and who guessed what. Nothing is used for anything except running the gift and building your keepsake, and nothing is sold. Netlify hosts the site and the stored data and handles connection details such as IP addresses under its own privacy policy; our own code uses your IP address only briefly in server memory to limit abuse. Your browser keeps a small record in local storage so you can return to a gift. There are no accounts, analytics or ads.

## Proposed FAQ addition: "Who can see who wrote my note?"
> Nobody, until its reveal: not other guests, not the organizer. At the reveal, everyone in the gift sees the author. The site’s owner and its host, Netlify, can technically read stored data, as with any hosted service; the notes are not encrypted end to end.

## Notes for the owner
- Wording is plain description of behaviour verified in code and tests (see [SECURITY.md](../SECURITY.md#trust-assumptions-and-assurance-level)); it makes no legal-compliance claim and has not been reviewed by a lawyer.
- The Unwrapped rules require telling users how personal data is used; the current text already does this, and the proposal is more complete rather than a required fix.
