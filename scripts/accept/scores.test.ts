// G4 mutation gap: scoresOf must credit `correct` to the guesser and `fooled` to the note's AUTHOR (found by mutation run 2026-12-06).
import test from 'node:test'
import assert from 'node:assert/strict'
import { scoresOf } from '../../netlify/server/lib/engine.ts'

test('scoresOf: correct -> guesser, fooled -> author of the note that was missed', () => {
  const s = scoresOf([{ layer: 0, noteId: 'n', text: 't', authorId: 'A', guesses: [{ memberId: 'B', guessedId: 'A', correct: true }, { memberId: 'C', guessedId: 'B', correct: false }] }] as never)
  assert.deepEqual(s, { B: { correct: 1, fooled: 0 }, A: { correct: 0, fooled: 1 } })
})
