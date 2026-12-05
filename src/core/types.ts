export type State = 'COLLECTING' | 'LOCKED' | 'GUESSING' | 'REVEALING' | 'REVEALED' | 'FINALE' | 'EXPIRED'
export interface Member { id: string; nickname: string; host: boolean }
export interface Note { id: string; text: string; mood: string | null }
/** GET /api/rooms/:id and the `snapshot` of a WebSocket state frame (docs/API.md). */
export interface Snap {
  v: number; serverNow: number; state: State; recipient: string; occasion: string
  me: { id: string; nickname: string; role: 'host' | 'member' }
  members: Member[]; counts: { members: number; notes: number }
  collectUntil: number; layer: number; layerCount: number
  guessUntil: number | null; revealAt: number | null; holdUntil: number | null
  note: Note | null; iAmAuthor: boolean; progress: { guessed: number; eligible: number } | null
  myGuess: string | null; myNotes: Note[]
}
export interface Reveal { layer: number; noteId: string; text: string; authorId: string; guesses: { memberId: string; guessedId: string; correct: boolean }[] }
export type Scores = Record<string, { correct: number; fooled: number }>
export interface Frame { type: 'state'; full: boolean; snapshot: Snap; reveals: Reveal[]; scores: Scores; finale: boolean; serverNow: number }
export interface Session { room: string; token: string; nick: string; role: 'host' | 'member'; recipient: boolean; invite: string; idem: string | null; title: string; forName: string; savedAt: number; demo?: boolean }
