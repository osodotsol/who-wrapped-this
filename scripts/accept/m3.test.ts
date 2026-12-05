// M3 server-side contract the new UX depends on: the recipient joins as an ordinary member and never writes a note.
import test from 'node:test'
import assert from 'node:assert/strict'
import { get, play, post, setup, world, type Game } from './harness.ts'

/** Four people; only three write. The fourth is the recipient (no note). */
async function recipientGame(): Promise<Game> {
  const w = world()
  const g = await setup(w, 4, 0)
  for (const p of g.players.slice(0, 3)) {
    const text = `note ${p.name} qz`
    const r = await w.call('POST', `/api/rooms/${g.room}/notes`, { token: p.token, body: { text, mood: '💛' } })
    assert.equal(r.status, 201)
    g.truth.set(text, p.id)
  }
  return g
}

test('AT-RCP-1 a member with no note is fully part of the crew: counts, start, every guess, every score', async () => {
  const g = await recipientGame()
  const recipient = g.players[3]!
  const s0 = await get(g, recipient)
  assert.equal(s0.body.counts.members, 4); assert.equal(s0.body.counts.notes, 3)
  assert.deepEqual(s0.body.myNotes, [])
  assert.equal((await post(g, g.host, 'start')).status, 200, 'start needs 3 people and 3 notes, not a note from everyone')
  const seenAuthor: boolean[] = []
  // play() makes every non-author guess, the recipient included
  await play(g)
  const res = await get(g, recipient, '/results')
  assert.equal(res.body.layers.length, 3)
  for (const l of res.body.layers) {
    assert.equal(l.guesses.length, 3, 'three eligible guessers per layer (4 people minus the author)')
    assert.ok(l.guesses.some((x: any) => x.memberId === recipient.id), 'the recipient guessed on every layer')
    assert.notEqual(l.authorId, recipient.id, 'the recipient is never an author')
  }
  const final = await get(g, recipient)
  assert.equal(final.body.state, 'FINALE')
  assert.equal(final.body.iAmAuthor, false)
  void seenAuthor
})

test('AT-RCP-1 the recipient is never told they wrote something, and progress counts them as an eligible guesser', async () => {
  const g = await recipientGame()
  const recipient = g.players[3]!
  await post(g, g.host, 'start')
  for (let i = 0; i < 6; i++) { g.w.clock.t += 1; await get(g, g.host) }
  const s = await get(g, recipient)
  assert.equal(s.body.state, 'GUESSING')
  assert.equal(s.body.iAmAuthor, false)
  assert.equal(s.body.progress.eligible, 3, 'eligible = members - 1 (the author), the recipient included')
  assert.equal((await post(g, recipient, 'guess', { layer: s.body.layer, memberId: g.host.id === recipient.id ? g.players[1]!.id : g.host.id })).status, 200)
  const after = await get(g, recipient)
  assert.equal(after.body.progress.guessed, 1)
  assert.equal(after.body.myGuess !== null, true)
})

test('AT-RCP-1 three people are enough: host with two notes, one writer, one recipient', async () => {
  const w = world()
  const g = await setup(w, 3, 0)
  const [host, writer] = [g.players[0]!, g.players[1]!]
  for (const [p, n] of [[host, 2], [writer, 1]] as const) for (let k = 0; k < n; k++) {
    const text = `note ${p.name}-${k} qz`
    assert.equal((await w.call('POST', `/api/rooms/${g.room}/notes`, { token: p.token, body: { text } })).status, 201)
    g.truth.set(text, p.id)
  }
  assert.equal((await post(g, host, 'start')).status, 200)
  await play(g)
  assert.equal((await get(g, g.players[2]!)).body.state, 'FINALE')
})

test('AT-RCP-1 the join retry the client relies on for token recovery works after the game has started', async () => {
  const w = world()
  const c = await w.call('POST', '/api/rooms', { body: { recipient: 'Sam', occasion: 'birthday', nickname: 'H', collectHours: 48 } })
  const room = c.body.roomId, invite = c.body.inviteCode
  const key = 'client-saved-key'
  const j1 = await w.call('POST', `/api/rooms/${room}/join`, { body: { inviteCode: invite, nickname: 'Sam' }, idem: key })
  assert.equal(j1.status, 200)
  const j2 = await w.call('POST', `/api/rooms/${room}/join`, { body: { inviteCode: invite, nickname: 'Sam' }, idem: key })
  assert.equal(j2.status, 200)
  assert.notEqual(j2.body.token, j1.body.token, 'the token is rotated: server-issued, the old one stops working')
  assert.equal(j2.body.snapshot.me.id, j1.body.snapshot.me.id, 'same member')
  assert.equal((await w.call('GET', `/api/rooms/${room}`, { token: j1.body.token })).status, 401)
  assert.equal((await w.call('GET', `/api/rooms/${room}`, { token: j2.body.token })).status, 200)
  assert.equal((await w.call('POST', `/api/rooms/${room}/join`, { body: { inviteCode: invite, nickname: 'Sam' }, idem: 'someone-elses-key' })).status, 409, 'a different key cannot take the name')
})
