import type { Reveal, Scores, Snap } from './types.ts'

/** Latest accepted server state. Guesses and notes do not bump `v`, so an EQUAL version carrying a newer `serverNow` is real news. */
export class Feed {
  snap: Snap | null = null
  reveals = new Map<number, Reveal>()
  private at = -1
  /** Returns true if the snapshot replaced the current one. Reveals are server-gated facts, so they merge idempotently either way. */
  offer(s: Snap, reveals?: Reveal[]): boolean {
    if (reveals) for (const r of reveals) this.reveals.set(r.layer, r)
    const cur = this.snap
    if (cur && (s.v < cur.v || (s.v === cur.v && s.serverNow < this.at))) return false
    this.snap = s
    this.at = s.serverNow
    return true
  }
  /** Derived locally from the revealed layers (same rule as the server's scoresOf). */
  scores(): Scores {
    const out: Scores = {}
    const sc = (id: string) => (out[id] ??= { correct: 0, fooled: 0 })
    for (const l of this.reveals.values()) for (const g of l.guesses) { if (g.correct) sc(g.memberId).correct++; else sc(l.authorId).fooled++ }
    return out
  }
}

/** Which screen the snapshot calls for. Equal keys mean "update in place", different keys mean "change scene". */
export function sceneKey(s: Snap): string {
  switch (s.state) {
    case 'COLLECTING': return 'collect'
    case 'LOCKED': return 'locked'
    case 'GUESSING': return `guess:${s.layer}`
    case 'REVEALING': return `reveal:${s.layer}`
    case 'REVEALED': return `revealed:${s.layer}`
    case 'FINALE': return 'finale'
    default: return 'gone'
  }
}
