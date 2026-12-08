#!/usr/bin/env node
// Downloads the nine Pexels photographs the site uses into public/img/ from Pexels' own image CDN and checks each
// file's SHA-256, so a clean checkout builds a byte-identical site without this repository redistributing the photos.
// Licence and sources: public/img/CREDITS.md, THIRD_PARTY_NOTICES.md. Usage: node scripts/fetch-photos.mjs [--check]
//   --check  only verify files already present; download nothing (exit 1 if any is missing or differs).
import { createHash } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'

const PHOTOS = [ // file, Pexels photo id, rendition width, SHA-256 of the exact rendition the live site serves
  ['hero.webp', 5935249, 1400, '5f0ed7d7709705c12c3915ddd481b2b00c71c6ad4d5a62ac1b4a232bf2ffe0e1'],
  ['holiday.webp', 1687045, 1600, 'd89b973f51d1c4c38d06be3c2149a15b474612aefd951d1ca0c3aab8f1aa42f1'],
  ['concept.webp', 5810673, 1000, '45ba624c4df26bb214ec73ccc3ad7c43405a2468e7c65add592560985a2a4b30'],
  ['occ-birthday.webp', 32333375, 760, '2c6a881cc9f4933ed2cb7f6a7c156f23b10ef65333faca70336787c62860b722'],
  ['occ-holiday.webp', 6334837, 760, 'eafba05eb87c319abdc73ad0643f4f5277c0504eef78536fe0ca9627f7f441fa'],
  ['occ-anniversary.webp', 8770143, 760, '873058aba2f50bad7ea032a5a4eb70f0868e27d2c1d3e739c72a2c4b06338ad0'],
  ['occ-congrats.webp', 7944232, 760, '317a04fa84322e6da28b4f0f3200e2762ebf4e465a647a8d409ffe6105078acf'],
  ['occ-farewell.webp', 5638813, 760, 'f46fa3165c12a747ab4fcd8d67ea3ce2f97af19b1d4a34fc01bf018d7e961552'],
  ['occ-thanks.webp', 10660565, 760, '5d6a9486ea18901cced63008e7fe44e92adb1ebb539d5a7711fc347e2112bb5e'],
]
const DIR = 'public/img'
const checkOnly = process.argv.includes('--check')
const sha = (b) => createHash('sha256').update(b).digest('hex')
const url = (id, w) => `https://images.pexels.com/photos/${id}/pexels-photo-${id}.jpeg?auto=compress&cs=tinysrgb&w=${w}&fm=webp`

mkdirSync(DIR, { recursive: true })
let bad = 0
for (const [file, id, w, want] of PHOTOS) {
  const path = `${DIR}/${file}`
  if (existsSync(path) && sha(readFileSync(path)) === want) { console.log(`ok       ${file}`); continue }
  if (checkOnly) { console.log(`${existsSync(path) ? 'DIFFERS ' : 'MISSING '} ${file}`); bad++; continue }
  try {
    const res = await fetch(url(id, w), { headers: { 'user-agent': 'who-wrapped-this-fetch-photos' } })
    if (!res.ok) throw new Error(`HTTP ${res.status}`)
    const buf = Buffer.from(await res.arrayBuffer())
    const got = sha(buf)
    if (got !== want) throw new Error(`checksum ${got.slice(0, 12)}… does not match ${want.slice(0, 12)}…`)
    writeFileSync(path, buf)
    console.log(`fetched  ${file} (Pexels ${id}, ${buf.length} bytes)`)
  } catch (e) {
    console.log(`FAILED   ${file}: ${e.message}`)
    bad++
  }
}
console.log(bad ? `\n${bad} of ${PHOTOS.length} photos missing or different` : `\nall ${PHOTOS.length} photos present and verified`)
process.exit(bad ? 1 : 0)
