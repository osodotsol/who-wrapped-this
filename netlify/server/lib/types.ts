export type State = 'COLLECTING' | 'LOCKED' | 'GUESSING' | 'REVEALING' | 'REVEALED' | 'FINALE' | 'EXPIRED'
export interface Timing { guessMs: number; countdownMs: number; holdMs: number }

export interface Meta {
  v: number
  state: State
  recipient: string
  occasion: string
  createdAt: number
  collectUntil: number
  expiresAt: number
  inviteHash: string
  timing: Timing
  seed: string | null
  order: string[] // noteIds in layer order (set at T2b)
  layer: number
  guessUntil: number | null
  revealAt: number | null
  holdUntil: number | null
  finaleAt: number | null
}

export interface MemberRec {
  id: string
  slot: number
  nickname: string
  role: 'host' | 'member'
  tokenHash: string
  idemHash: string | null
  joinedAt: number
}
/** Commit record of a note. Holds the author -> lives under secret/. */
export interface SlotRec { nid: string; memberId: string; text: string; mood: string | null; idemHash: string | null; createdAt: number }
export interface NoteRec { id: string; text: string; mood: string | null; createdAt: number }
export interface GuessRec { guessedId: string; at: number }
export interface ResultRec {
  layer: number
  noteId: string
  text: string
  authorId: string
  guesses: { memberId: string; guessedId: string; correct: boolean }[]
}
export interface RoomEvent { roomId: string; v: number; state: State; layer: number; revealAt: number | null; serverNow: number; meta?: Meta }
