import { test } from 'node:test'
import assert from 'node:assert/strict'
import { blobStore, memRaw } from '../../netlify/server/lib/store.ts'
import { get, play, post, setup, world, T0 } from './harness.ts'

const BAD = [undefined, 'Bearer', 'Bearer x', 'Bearer 1.short', 'Bearer 99.aaaaaaaaaaaaaaaaaaaaaaaaaa', 'Bearer 0.aaaaaaaaaaaaaaaaaaaaaaaaaa', 'Basic abc']

/* ───────── AT-CAS-1: storage contract (also covers the adapter's N1 404 quirk) ───────── */
test('AT-CAS-1 create-once, CAS, missing-key and races', async () => {
  const s = blobStore(memRaw())
  assert.equal(await s.create('k', { v: 1 }), true)
  assert.equal(await s.create('k', { v: 2 }), false, 'second create rejected')
  const a = (await s.get<{ v: number }>('k'))!
  assert.equal(await s.cas('k', { v: 3 }, a.etag), 'ok')
  assert.equal(await s.cas('k', { v: 4 }, a.etag), 'conflict', 'stale etag')
  assert.equal(await s.cas('nope', { v: 5 }, 'bogus'), 'missing', 'N1: conditional write on missing key throws 404 -> mapped, never a 500')
  assert.deepEqual((await s.get('k'))!.value, { v: 3 })
  // 25 parallel creators -> exactly one winner; 25 parallel CAS on one etag -> exactly one winner
  const wins = (await Promise.all(Array.from({ length: 25 }, (_, i) => s.create('race', { i })))).filter(Boolean)
  assert.equal(wins.length, 1)
  const e = (await s.get('race'))!.etag
  const cas = (await Promise.all(Array.from({ length: 25 }, (_, i) => s.cas('race', { i: 100 + i }, e)))).filter((x) => x === 'ok')
  assert.equal(cas.length, 1)
  await s.del('race'); assert.equal(await s.get('race'), null)
  assert.deepEqual(await s.list('r'), ['race'].filter(() => false))
})

/* ───────── AT-ST-1: states, transitions, layered progression ───────── */
test('AT-ST-1 out-of-state calls are rejected with 409', async () => {
  const w = world(); const g = await setup(w, 4)
  const [h, m] = [g.host, g.players[1]!]
  assert.equal((await post(g, m, 'guess', { layer: 0, memberId: h.id })).status, 409, 'guess while COLLECTING')
  assert.equal((await post(g, h, 'reveal', { layer: 0 })).status, 409)
  assert.equal((await post(g, h, 'advance', { layer: 0 })).status, 409)
  assert.equal((await get(g, h, '/results?layer=0')).status, 403)
  assert.equal((await post(g, h, 'start')).status, 200)
  assert.equal((await post(g, m, 'notes', { text: 'late' })).status, 409, 'note after start')
  assert.equal((await post(g, h, 'start')).status, 409, 'start twice')
  const late = await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'Late' } })
  assert.equal(late.status, 409, 'join after start')
  const s = (await get(g, h)).body
  assert.equal(s.state, 'GUESSING'); assert.equal(s.layer, 0); assert.equal(s.layerCount, 4)
  assert.equal((await post(g, h, 'reveal', { layer: 5 })).status, 409, 'wrong layer')
  assert.equal((await post(g, h, 'advance', { layer: 0 })).status, 409, 'advance during GUESSING')
})

test('AT-ST-1 start requires >=3 members and >=3 notes', async () => {
  const w = world(); const g = await setup(w, 2)
  const r = await post(g, g.host, 'start')
  assert.equal(r.status, 409); assert.equal(r.body.error, 'not_ready')
  assert.equal((await get(g, g.host)).body.state, 'COLLECTING')
})

test('AT-ST-1 full layered game: unwrap -> guess -> synchronized reveal -> hold, repeated, then FINALE', async () => {
  const w = world(); const g = await setup(w, 4)
  await post(g, g.host, 'start')
  const seen: string[] = []; const layers: number[] = []
  // step through the clock manually for the first layer to check each phase and the shared revealAt
  let s = (await get(g, g.host)).body
  assert.equal(s.state, 'GUESSING'); assert.ok(s.note.text); assert.equal(s.guessUntil, T0 + 45_000)
  const hostEarly = await post(g, g.host, 'reveal', { layer: 0 }); assert.equal(hostEarly.status, 200)
  const again = await post(g, g.host, 'reveal', { layer: 0 })
  assert.equal(again.body.revealAt, hostEarly.body.revealAt, 'double reveal is idempotent')
  for (const p of g.players) assert.equal((await get(g, p)).body.revealAt, hostEarly.body.revealAt, 'identical server reveal time for all')
  w.clock.t = hostEarly.body.revealAt - 1
  assert.equal((await get(g, g.host)).body.state, 'REVEALING'); assert.equal((await get(g, g.host, '/results?layer=0')).status, 403, 'hidden until revealAt')
  w.clock.t = hostEarly.body.revealAt
  s = (await get(g, g.host)).body; assert.equal(s.state, 'REVEALED')
  assert.equal((await get(g, g.host, '/results?layer=0')).status, 200)
  assert.equal((await get(g, g.host, '/results?layer=1')).status, 403, 'next layer still hidden')
  const adv = await post(g, g.host, 'advance', { layer: 0 }); assert.equal(adv.body.layer, 1); assert.equal(adv.body.state, 'GUESSING')
  await play(g, seen)
  const res = (await get(g, g.players[2]!, '/results')).body
  assert.equal(res.finale, true); assert.equal(res.layers.length, 4)
  for (const l of res.layers) { assert.equal(l.authorId, g.truth.get(l.text), 'author graded correctly'); layers.push(l.layer) }
  assert.deepEqual(layers, [0, 1, 2, 3])
  const total = Object.values(res.scores as Record<string, { correct: number; fooled: number }>).reduce((a, x) => a + x.correct + x.fooled, 0)
  assert.equal(total, 3 * 3, 'layers 1-3 have 3 guessers each; layer 0 was revealed early with none; every guess graded exactly once')
  assert.equal(g.w.metaOf(g.room).state, 'FINALE')
})

test('AT-ST-1 no one acts: timers alone advance every layer (lazy catch-up, no host needed)', async () => {
  const w = world(); const g = await setup(w, 3)
  await post(g, g.host, 'start')
  const m = w.metaOf(g.room)
  for (let i = 0; i < 3; i++) { // each layer: guess window -> countdown -> hold, nobody guesses
    w.clock.t += m.timing.guessMs; assert.equal((await get(g, g.host)).body.state, 'REVEALING')
    w.clock.t += m.timing.countdownMs; assert.equal((await get(g, g.host)).body.state, 'REVEALED')
    w.clock.t += m.timing.holdMs; (await get(g, g.host))
  }
  assert.equal((await get(g, g.host)).body.state, 'FINALE')
  assert.equal((await get(g, g.host, '/results')).body.layers.length, 3)
})

test('AT-ST-1 outage: one request after hours of silence resumes with a fresh reveal countdown, then fresh layer windows', async () => {
  const w = world(); const g = await setup(w, 4); await post(g, g.host, 'start')
  w.clock.t += 3 * 3_600_000
  const s = (await get(g, g.host)).body
  assert.equal(s.state, 'REVEALING'); assert.equal(s.layer, 0); assert.equal(s.revealAt, w.clock.t + 5_000, 'nobody can miss the reveal: countdown restarts from now')
  w.clock.t += 5_000; assert.equal((await get(g, g.host)).body.state, 'REVEALED')
  w.clock.t += 8_000
  const n = (await get(g, g.host)).body
  assert.equal(n.state, 'GUESSING'); assert.equal(n.layer, 1); assert.equal(n.guessUntil, w.clock.t + 45_000, 'full guess window')
})

test('AT-ST-1 race: 5 parallel starts + 4 late notes -> one consistent order; every acked note is in it', async () => {
  const w = world(); const g = await setup(w, 4)
  const acts = [
    ...Array.from({ length: 5 }, () => post(g, g.host, 'start')),
    ...g.players.map((p) => post(g, p, 'notes', { text: 'racer ' + p.name })),
  ]
  const rs = await Promise.all(acts)
  assert.ok(rs.slice(0, 5).filter((r) => r.status === 200).length >= 1)
  for (const r of rs.slice(0, 5)) assert.ok([200, 409].includes(r.status))
  for (const r of rs.slice(5)) assert.ok([201, 409].includes(r.status), r.text)
  const meta = w.metaOf(g.room)
  assert.equal(meta.state, 'GUESSING')
  const ok = rs.slice(5).filter((r) => r.status === 201).map((r) => r.body.noteId)
  for (const id of ok) assert.ok(meta.order.includes(id), 'acked note missing from order')
  for (const r of rs.slice(5).filter((r) => r.status === 409)) assert.equal(r.body.error, 'closed')
  assert.equal(new Set(meta.order).size, meta.order.length, 'no duplicates')
  assert.equal(meta.order.length, 4 + ok.length)
  assert.equal(meta.v, 3, 'create(1) -> LOCKED(2) -> GUESSING(3): exactly one winner per transition')
})

test('AT-ST-1 expiry: purge after TTL, 410 then 404, storage empty', async () => {
  const w = world(); const g = await setup(w, 3)
  w.clock.t += 15 * 86_400_000
  assert.equal((await get(g, g.host)).status, 410)
  assert.equal((await get(g, g.host)).status, 404)
  assert.equal([...w.raw.dump().keys()].length, 0)
})

test('AT-ST-1 host delete', async () => {
  const w = world(); const g = await setup(w, 3)
  assert.equal((await g.w.call('DELETE', `/api/rooms/${g.room}`, { token: g.players[1]!.token })).status, 403)
  assert.equal((await g.w.call('DELETE', `/api/rooms/${g.room}`, { token: g.host.token })).status, 200)
  assert.equal((await get(g, g.host)).status, 404)
  assert.equal([...w.raw.dump().keys()].length, 0)
})

/* ───────── AT-AUTH-1: token-bound identity and roles ───────── */
test('AT-AUTH-1 missing / forged / cross-room / query tokens are rejected; roles come from the server', async () => {
  const w = world(); const g = await setup(w, 3); const g2 = await setup(w, 3)
  const m = g.players[1]!
  for (const h of BAD) {
    const r = await w.call('GET', `/api/rooms/${g.room}`, { headers: h ? { authorization: h } : {} })
    assert.equal(r.status, 401, String(h))
  }
  const [slot, secret] = m.token.split('.')
  assert.equal((await get(g, { ...m, token: `${slot}.${secret!.slice(0, -1)}A` })).status, 401, 'flipped secret char')
  assert.equal((await get(g, { ...m, token: `1.${secret}` })).status, 401, 'member secret with host slot')
  assert.equal((await get(g, { ...m, token: `${slot}.${g.host.token.split('.')[1]}` })).status, 401, 'host secret with member slot')
  assert.equal((await get(g, g2.host)).status, 401, 'token of another room')
  assert.equal((await w.call('GET', `/api/rooms/${g.room}?token=${encodeURIComponent(m.token)}&authorization=${m.token}`)).status, 401, 'query tokens ignored')
  for (const sub of ['start', 'reveal', 'advance']) assert.equal((await post(g, m, sub, { layer: 0 })).status, 403, sub + ' is host-only')
  // client cannot claim a role on join
  const j = await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'Evil', role: 'host', slot: 1, token: g.host.token } })
  assert.equal(j.body.snapshot.me.role, 'member')
  assert.equal((await post(g, { name: 'Evil', id: '', token: j.body.token }, 'start')).status, 403)
  // wrong invite / wrong room invite
  assert.equal((await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g2.invite, nickname: 'Zed' } })).status, 403)
  // cross-origin write
  assert.equal((await w.call('POST', `/api/rooms/${g.room}/notes`, { token: m.token, body: { text: 'x' }, headers: { origin: 'https://evil.example' } })).status, 403)
  assert.equal((await w.call('POST', `/api/rooms/${g.room}/notes`, { token: m.token, body: { text: 'x' }, headers: { origin: 'http://t.test' } })).status, 201)
  // snapshot never carries credentials
  const s = (await get(g, m)).text
  assert.ok(!/tokenHash|inviteHash|secret/.test(s))
  assert.ok(![...w.raw.dump().values()].some((v) => v.includes(secret!)), 'raw token secret never stored')
  assert.ok(![...w.raw.dump().values()].some((v) => v.includes(g.invite)), 'raw invite code never stored')
})

test('AT-AUTH-1 join idempotency rotates the token for the same member (lost-response recovery)', async () => {
  const w = world(); const g = await setup(w, 3)
  const a = await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'Dup' }, idem: 'join-key-0001' })
  const b = await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'Dup' }, idem: 'join-key-0001' })
  assert.equal(b.status, 200); assert.equal(b.body.snapshot.me.id, a.body.snapshot.me.id)
  assert.notEqual(b.body.token, a.body.token)
  assert.equal((await w.call('GET', `/api/rooms/${g.room}`, { token: a.body.token })).status, 401, 'old token dead')
  assert.equal((await w.call('GET', `/api/rooms/${g.room}`, { token: b.body.token })).status, 200)
  assert.equal((await get(g, g.host)).body.counts.members, 4)
})

/* ───────── AT-GU-1 guesses ───────── */
test('AT-GU-1 one locked guess per member per layer; own note, self, unknown, stale and late guesses refused', async () => {
  const w = world(); const g = await setup(w, 4); await post(g, g.host, 'start')
  const s = (await get(g, g.host)).body
  const authorId = g.truth.get(s.note.text)!
  const author = g.players.find((p) => p.id === authorId)!
  const guesser = g.players.find((p) => p.id !== authorId)!
  const other = g.players.find((p) => p.id !== authorId && p.id !== guesser.id)!
  assert.equal((await post(g, author, 'guess', { layer: 0, memberId: other.id })).status, 409, 'author cannot guess own note')
  assert.equal((await post(g, guesser, 'guess', { layer: 0, memberId: guesser.id })).status, 400, 'self guess')
  assert.equal((await post(g, guesser, 'guess', { layer: 0, memberId: 'nobody' })).status, 400)
  assert.equal((await post(g, guesser, 'guess', { layer: 1, memberId: other.id })).status, 409, 'wrong layer')
  assert.equal((await post(g, guesser, 'guess', { layer: 'x', memberId: other.id })).status, 400)
  // 10 parallel duplicates -> exactly one stored
  const rs = await Promise.all(Array.from({ length: 10 }, () => post(g, guesser, 'guess', { layer: 0, memberId: other.id })))
  assert.equal(rs.filter((r) => r.status === 200).length, 1)
  assert.ok(rs.filter((r) => r.status !== 200).every((r) => r.body.error === 'already_guessed'))
  assert.equal((await post(g, guesser, 'guess', { layer: 0, memberId: author.id })).status, 409, 'locked: cannot change')
  assert.equal([...w.raw.dump().keys()].filter((k) => k.includes('/guess/000/')).length, 1)
  assert.equal((await get(g, guesser)).body.myGuess, other.id)
  // late: after guessUntil
  w.clock.t += 45_000
  const late = g.players.find((p) => p.id !== authorId && p.id !== guesser.id)!
  assert.equal((await post(g, late, 'guess', { layer: 0, memberId: author.id })).status, 409, 'after guess window')
})

test('AT-GU-1 everyone guessed -> reveal starts immediately and is graded at revealAt', async () => {
  const w = world(); const g = await setup(w, 4); await post(g, g.host, 'start')
  const s = (await get(g, g.host)).body, authorId = g.truth.get(s.note.text)!
  for (const p of g.players.filter((p) => p.id !== authorId)) await post(g, p, 'guess', { layer: 0, memberId: authorId })
  const r = (await get(g, g.host)).body
  assert.equal(r.state, 'REVEALING'); assert.equal(r.revealAt, T0 + 5_000)
  w.clock.t = r.revealAt
  const res = (await get(g, g.host, '/results?layer=0')).body.layers[0]
  assert.equal(res.guesses.length, 3); assert.ok(res.guesses.every((x: { correct: boolean }) => x.correct))
})

/* ───────── AT-RL-1 limits and caps ───────── */
test('AT-RL-1 rate limits answer 429 with retryAfterMs and recover', async () => {
  const w = world({ limits: { create: { cap: 2, perMs: 3_600_000 }, join: { cap: 2, perMs: 60_000 }, note: { cap: 2, perMs: 60_000 }, guess: { cap: 1, perMs: 60_000 }, read: { cap: 3, perMs: 60_000 }, host: { cap: 2, perMs: 60_000 } } })
  const mk = (ip: string) => w.call('POST', '/api/rooms', { ip, body: { recipient: 'S', occasion: 'other', nickname: 'H' } })
  assert.equal((await mk('1.1.1.1')).status, 201); assert.equal((await mk('1.1.1.1')).status, 201)
  const r3 = await mk('1.1.1.1'); assert.equal(r3.status, 429); assert.ok(r3.body.retryAfterMs > 0)
  assert.equal((await mk('2.2.2.2')).status, 201, 'other IP unaffected')
  w.clock.t += r3.body.retryAfterMs; assert.equal((await mk('1.1.1.1')).status, 201, 'refills')
  const c = await mk('3.3.3.3'); const room = c.body.roomId, tok = c.body.token
  const j = () => w.call('POST', `/api/rooms/${room}/join`, { ip: '4.4.4.4', body: { inviteCode: c.body.inviteCode, nickname: 'n' + Math.random().toString(36).slice(2, 6) } })
  assert.equal((await j()).status, 200); assert.equal((await j()).status, 200); assert.equal((await j()).status, 429)
  const n = () => w.call('POST', `/api/rooms/${room}/notes`, { token: tok, body: { text: 'hi' } })
  assert.equal((await n()).status, 201); assert.equal((await n()).status, 201); assert.equal((await n()).status, 429)
  const rd = () => w.call('GET', `/api/rooms/${room}`, { token: tok })
  await rd(); await rd(); await rd(); assert.equal((await rd()).status, 429, 'reads limited')
  const h = () => w.call('POST', `/api/rooms/${room}/reveal`, { token: tok, body: { layer: 0 } })
  w.clock.t += 60_000
  await h(); await h(); assert.equal((await h()).status, 429, 'host actions limited')
})

test('AT-RL-1 durable caps: 30 members, 3 notes/member, text/body/nickname sizes', async () => {
  const w = world(); const g = await setup(w, 3, 0)
  const m = g.players[1]!
  for (let i = 0; i < 3; i++) assert.equal((await post(g, m, 'notes', { text: 'n' + i })).status, 201)
  const cap = await post(g, m, 'notes', { text: 'fourth' }); assert.equal(cap.status, 409); assert.equal(cap.body.error, 'note_cap')
  assert.equal((await post(g, g.host, 'notes', { text: 'x'.repeat(281) })).status, 400)
  assert.equal((await post(g, g.host, 'notes', { text: 'x'.repeat(280) })).status, 201)
  assert.equal((await post(g, g.host, 'notes', { text: '   ' })).status, 400)
  assert.equal((await post(g, g.host, 'notes', { text: 'ok', mood: 'bad' })).status, 400)
  assert.equal((await post(g, g.host, 'notes', { text: 42 })).status, 400)
  assert.equal((await g.w.call('POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, raw: JSON.stringify({ text: 'a'.repeat(2100) }) })).status, 413)
  assert.equal((await g.w.call('POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, raw: '{nope' })).status, 400)
  assert.equal((await g.w.call('POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, raw: '[1]' })).status, 400)
  // 3 slots in parallel for one member (cap holds under races)
  const p = g.players[2]!
  const rs = await Promise.all(Array.from({ length: 8 }, (_, i) => post(g, p, 'notes', { text: 'par' + i })))
  assert.equal(rs.filter((r) => r.status === 201).length, 3)
  // members: fill to 30 concurrently, 31st refused
  const rj = await Promise.all(Array.from({ length: 35 }, (_, i) => g.w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'J' + i } })))
  assert.equal(rj.filter((r) => r.status === 200).length, 27, '3 existing + 27 = 30')
  assert.ok(rj.filter((r) => r.status !== 200).every((r) => r.body.error === 'room_full'))
  assert.equal((await get(g, g.host)).body.counts.members, 30)
  assert.equal((await g.w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'p1' } })).status, 409, 'duplicate nickname (case-insensitive)')
  assert.equal((await g.w.call('POST', '/api/rooms', { body: { recipient: 'S', occasion: 'nope', nickname: 'H' } })).status, 400)
  assert.equal((await g.w.call('POST', '/api/rooms', { body: { recipient: 'S', occasion: 'other', nickname: 'H'.repeat(21) } })).status, 400)
  assert.equal((await g.w.call('POST', '/api/rooms', { body: { recipient: 'S', occasion: 'other', nickname: 'H', collectHours: 169 } })).status, 400)
})

test('AT-RL-1 note idempotency: a retried note is not duplicated and does not use a second slot', async () => {
  const w = world(); const g = await setup(w, 3, 0)
  const a = await g.w.call('POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, body: { text: 'once' }, idem: 'note-key-0001' })
  const b = await g.w.call('POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, body: { text: 'once' }, idem: 'note-key-0001' })
  assert.equal(a.status, 201); assert.equal(b.status, 201); assert.equal(a.body.noteId, b.body.noteId)
  assert.equal((await get(g, g.host)).body.myNotes.length, 1)
})

/* ───────── AT-PROBE-1 ───────── */
test('AT-PROBE-1 probe mutation routes are disabled unless N1_PROBE_ENABLED=1', async () => {
  assert.notEqual(process.env.N1_PROBE_ENABLED, '1')
  const { default: handler } = await import('../../netlify/server/index.ts')
  for (const [m, p] of [['GET', '/api/cas?t=1'], ['GET', '/api/cleanup?room=x'], ['GET', '/api/state?room=x'], ['GET', '/api/author?room=x'], ['GET', '/ws'], ['POST', '/api/cleanup']] as const) {
    const r = await handler(new Request('http://t.test' + p, { method: m, headers: { upgrade: 'websocket' } }))
    assert.equal(r.status, 404, `${m} ${p}`)
  }
  assert.equal((await handler(new Request('http://t.test/api/health'))).status, 200)
})

test('AT-RL-1 PARALLEL duplicates with one Idempotency-Key collapse to one note / one member (found by the E2E dry run)', async () => {
  const w = world(); const g = await setup(w, 3, 0)
  const rs = await Promise.all(Array.from({ length: 6 }, () => g.w.call('POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, body: { text: 'double submit' }, idem: 'parallel-key-01' })))
  assert.ok(rs.every((r) => r.status === 201 && r.body.noteId === rs[0]!.body.noteId), rs.map((r) => r.status + ' ' + (r.body.noteId ?? r.body.error)).join())
  assert.equal((await get(g, g.host)).body.myNotes.length, 1)
  assert.equal([...w.raw.dump().keys()].filter((k) => k.includes('/secret/slot/')).length, 1, 'losing duplicates released their slots')
  await post(g, g.host, 'notes', { text: 'second' }); await post(g, g.host, 'notes', { text: 'third' })
  assert.equal((await post(g, g.host, 'notes', { text: 'fourth' })).status, 409, 'cap still exactly 3')
  const js = await Promise.all(Array.from({ length: 5 }, () => g.w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'Dup' }, idem: 'join-parallel-01' })))
  assert.ok(js.every((r) => r.status === 200), js.map((r) => r.status).join())
  assert.equal((await get(g, g.host)).body.counts.members, 4, 'one member, not five')
  const ids = new Set(js.map((r) => r.body.snapshot.me.id)); assert.equal(ids.size, 1)
  const valid = await Promise.all(js.map((r) => w.call('GET', `/api/rooms/${g.room}`, { token: r.body.token })))
  assert.ok(valid.some((r) => r.status === 200), 'at least the last-issued token works')
})
