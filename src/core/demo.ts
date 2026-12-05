/** Solo judge demo, driven from the judge's own page against the REAL backend (no demo endpoint exists, none is needed).
 *  The page creates a normal room, joins four clearly labelled simulated friends with their own server-issued tokens,
 *  writes their notes, and then plays the friends' side over the public API. The judge is the host and a real guesser. */
import type { Snap } from './types.ts'

export const DEMO_RECIPIENT = 'Jordan'
export const JUDGE_NICK = 'You (judge)'
export const SIMS: { name: string; notes: string[] }[] = [
  { name: 'Maya (sim)', notes: ['You turned a rainy Tuesday into a movie night and never mentioned it again.', 'Still the only person who laughs at my terrible puns.'] },
  { name: 'Theo (sim)', notes: ['Thank you for answering my 2am panic texts like they were totally normal.'] },
  { name: 'Priya (sim)', notes: ['Your playlists have carried me through three moves and one bad haircut.'] },
  { name: 'Jonas (sim)', notes: ['You make the whole group feel like the main character. Happy birthday!'] },
]
export const isSim = (nick: string) => / \(sim\)$/.test(nick)
/** note text -> simulated author, kept only on the judge's page (never sent anywhere but the API call that wrote it) */
export const authorIndex = () => Object.fromEntries(SIMS.flatMap((s) => s.notes.map((n) => [n, s.name])))

export interface BotCred { name: string; token: string }
export interface DemoBots { room: string; bots: BotCred[] }
export interface DriverState {
  firstSeen: number | null
  layerSeen: Map<number, number>
  guessed: Set<string>
  revealed: Set<number>
  advanced: Set<number>
  started: boolean
}
export const newDriverState = (): DriverState => ({ firstSeen: null, layerSeen: new Map(), guessed: new Set(), revealed: new Set(), advanced: new Set(), started: false })
export type Action =
  | { kind: 'start' }
  | { kind: 'guess'; bot: string; memberId: string; layer: number }
  | { kind: 'reveal'; layer: number }
  | { kind: 'advance'; layer: number }

export const T = { startAfter: 1500, botFirst: 1000, botStep: 800, judgeWait: 12_000, stampLinger: 3500 }

/** Pure policy: what the simulated crew and the host helper should do now. `now` is server time (snapshot.serverNow). */
export function plan(s: Snap, st: DriverState, now: number, botNames = SIMS.map((x) => x.name), authors = authorIndex()): Action[] {
  const out: Action[] = []
  if (s.state === 'COLLECTING') {
    st.firstSeen ??= now
    if (!st.started && s.counts.members >= 3 && s.counts.notes >= 3 && now - st.firstSeen >= T.startAfter) { st.started = true; out.push({ kind: 'start' }) }
    return out
  }
  if (s.state === 'GUESSING' && s.note) {
    const L = s.layer
    if (!st.layerSeen.has(L)) st.layerSeen.set(L, now)
    const since = now - st.layerSeen.get(L)!
    const author = authors[s.note.text]
    let pending = 0
    botNames.forEach((bot, i) => {
      if (bot === author) return
      const key = `${L}:${bot}`
      if (st.guessed.has(key)) return
      pending++
      if (since < T.botFirst + i * T.botStep) return
      const me = s.members.find((m) => m.nickname === bot)
      const truth = s.members.find((m) => m.nickname === author)
      if (!me || !truth) return
      const right = (L + i) % 3 !== 0
      const wrong = s.members.find((m) => m.id !== me.id && m.id !== truth.id)
      const target = right ? truth : wrong ?? truth
      st.guessed.add(key); pending--
      out.push({ kind: 'guess', bot, memberId: target.id, layer: L })
    })
    // the judge dawdles: the host helper presses "Reveal now" so a 90-second demo stays 90 seconds
    if (!pending && !st.revealed.has(L) && !s.iAmAuthor && s.myGuess === null && since >= T.judgeWait) { st.revealed.add(L); out.push({ kind: 'reveal', layer: L }) }
    return out
  }
  if (s.state === 'REVEALED' && s.revealAt !== null && !st.advanced.has(s.layer) && now - s.revealAt >= T.stampLinger) { st.advanced.add(s.layer); out.push({ kind: 'advance', layer: s.layer }) }
  return out
}
