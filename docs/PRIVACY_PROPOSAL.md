# Website privacy wording (corrected 2026-12-08)

**Status: implemented in a local, unpushed commit on branch `privacy-runtime` (`src/ui/home.ts` footer and FAQ, `src/ui/create.ts`, `src/ui/scenes.ts`); not deployed.** The running site (deploy `6b170ca631845ed2a3c48480`) still shows the older wording under "Deployed today". Deploying means a new production deploy, which needs the owner's approval and a deploy budget. The Track 1 deadline passed on 2026-12-07 at 11:59 pm PT. Section 6 of the Netlify Unwrapped rules says not to publish new production deploys of an entry's site after the deadline until winners are announced (planned for 2026-12-18), so this wording should not be deployed before then. The commit is kept on the local branch `privacy-runtime`.

The fuller statement for repository readers is in [ARCHITECTURE §Privacy](ARCHITECTURE.md#privacy) and the [README](../README.md#security-and-privacy).

## What the deployed text gets wrong or leaves out
1. **Participant disclosure.** Members of a gift see the roster, and after each reveal that note's author and every guess. The keepsake names every author.
2. **Netlify.** "Not shared (the site is hosted on Netlify)" can be read as "Netlify never sees it". Netlify stores the data and handles request metadata such as IP addresses under its own policy.
3. **Guesses** are stored but not mentioned.
4. **Browser storage.** A sign-in token, invite code, nickname and idempotency key are kept in `localStorage`.
5. **Keepsake.** Once downloaded it is outside the server's control and is not deleted with the gift.
6. **Expiry is overstated.** "Deleted automatically, 3 days after... 7 days after..." reads as exact. These are times at which a gift becomes *due* for deletion; a best-effort sweeper (every 15 minutes while the server instance runs, 40 rooms per pass) removes it at or after that time. Netlify's own backups and logs are outside the project's control.
7. **"Nothing personal is used"** (demo page) is too absolute: nicknames and free-text notes can be personal.

## Deployed today (for comparison)
> Privacy: no accounts, ads or analytics. We store only the nicknames and notes people type into a gift, and use them only to run that gift and let its members download the keepsake. They are not sold or shared (the site is hosted on Netlify). They are deleted automatically, 3 days after an unstarted gift closes and 7 days after a celebration, or when the organizer deletes the gift. Your IP address is used briefly in server memory to limit abuse.

## Footer (as implemented locally)
> Privacy: no accounts, ads or analytics. A gift stores the recipient’s name, the occasion, the nicknames people choose, their notes and their guesses. Everyone in a gift sees its nicknames; after each reveal they see who wrote that note and who guessed what, and the keepsake lists every note and its author. We use this only to run the gift and let its members download the keepsake, and we do not sell it. The site is hosted on Netlify, which stores the data and handles connection details such as IP addresses under its own privacy policy. Your browser keeps a small record in local storage, including a sign-in token for each gift, so you can come back to it. A gift becomes due for deletion 3 days after an unstarted gift’s collection window closes, or 7 days after the celebration, and an automatic cleanup removes it shortly afterwards, though that cleanup can run late. The organizer can delete a gift at any time. A downloaded keepsake stays on your device, outside our control, and is not deleted with the gift.

## FAQ "What do you collect about me?"
> Only what you type: the nickname you choose, the notes you write, your guesses, and the gift’s recipient and occasion. People in the same gift see everyone’s nicknames, and after each reveal they see who wrote that note and who guessed what. It is used only to run the gift and to build your keepsake, and nothing is sold. Netlify hosts the site and the stored data and handles connection details such as IP addresses under its own privacy policy; our own code uses your IP address only briefly in server memory to limit abuse. Your browser keeps a small record in local storage, including a sign-in token for each gift, so you can return to it. There are no accounts, analytics or ads.

## FAQ "Who can see who wrote each note?"
> Nobody, the organizer included, until that note’s reveal; then everyone in the gift sees the author. Authors are kept apart on the server and a name is only sent out when its reveal time arrives. The site’s owner and its host, Netlify, can technically read stored data: notes are not end-to-end encrypted.

## FAQ "How long does a gift stay online?"
> A gift that never starts becomes due for deletion 3 days after its collection window closes. After the celebration it stays available for about 7 days, then becomes due. An automatic cleanup removes due gifts shortly afterwards, though it can run late. The organizer can delete a gift at any time. A keepsake you downloaded stays on your device.

Also changed in the same local commit: the create screen ("becomes due for deletion 3 days after the window closes") and the expired-gift message ("Rooms are due for deletion 7 days after the celebration").

## Not changed (needs a decision)
The demo page still says "Nothing personal is used." (`src/ui/demo.ts:63`). It describes the simulated demo friends, but a judge may type their own notes; the owner may want it softened.

## Notes
- Describes verified behaviour only (see [SECURITY.md](../SECURITY.md#trust-assumptions-and-assurance-level)); it makes no legal-compliance claim and has not been reviewed by a lawyer.
- The Unwrapped rules require telling users how personal data is used; the deployed text already attempts this, and this wording is more complete and accurate rather than a required fix.
