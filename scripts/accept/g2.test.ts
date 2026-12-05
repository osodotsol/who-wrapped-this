import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createApp } from '../../netlify/server/app.ts'
import { revealedUpTo } from '../../netlify/server/lib/engine.ts'
import { blobStore } from '../../netlify/server/lib/store.ts'
import { get, play, post, setup, world, T0, type Game, type World } from './harness.ts'

/* ───────── fake socket + helpers ───────── */
class FakeSock {
  frames: any[] = []; at: number[] = []; closed: { code?: number; reason?: string } | null = null
  h!: { onMessage(d: string): void; onClose(): void }
  send(s: string) { this.frames.push(JSON.parse(s)); this.at.push(Date.now()) }
  close(code?: number, reason?: string) { if (!this.closed) { this.closed = { code, reason }; this.h?.onClose() } }
  say(o: unknown) { this.h.onMessage(typeof o === 'string' ? o : JSON.stringify(o)) }
  states() { return this.frames.filter((f) => f.type === 'state') }
  last() { return this.states().at(-1) }
}
const connect = (w: World, room: string, token?: string) => { const s = new FakeSock(); s.h = w.app.hub.open(room, s); if (token) s.say({ type: 'auth', token }); return s }
const until = async (pred: () => boolean, ms = 5000, label = 'condition') => { const end = Date.now() + ms; while (Date.now() < end) { if (pred()) return; await new Promise((r) => setTimeout(r, 10)) } throw new Error('timeout: ' + label) }
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))
const FAST = { guessMs: 200, countdownMs: 200, holdMs: 100 }

/* ───────── AT-WS-1: authentication, caps, abuse ───────── */
test('AT-WS-1 only an authenticated member of THIS room gets frames; abuse is cut off', async () => {
  const w = world({ hub: { authMs: 80, perMember: 2, perRoom: 6, msgPerSec: 5 } })
  const g = await setup(w, 3); const g2 = await setup(w, 3)
  const quiet = connect(w, g.room)
  await sleep(150); assert.equal(quiet.closed?.code, 4408, 'no auth within the deadline'); assert.equal(quiet.frames.filter((f) => f.type === 'state').length, 0)
  const cases: [string, unknown, number][] = [
    ['wrong token', { type: 'auth', token: '1.' + 'a'.repeat(32) }, 4401],
    ['token of another room', { type: 'auth', token: g2.host.token }, 4401],
    ['frame before auth', { type: 'sync' }, 4401],
    ['garbage', '{{{', 4400],
    ['token too long', { type: 'auth', token: 'x'.repeat(200) }, 4401],
    ['oversize frame', 'x'.repeat(2000), 1009],
  ]
  for (const [label, msg, code] of cases) { const s = connect(w, g.room); s.say(msg); await until(() => !!s.closed, 1000, label); assert.equal(s.closed!.code, code, label); assert.equal(s.states().length, 0, label + ': no state leaked') }
  const ghost = connect(w, 'A'.repeat(22), g.host.token); await until(() => !!ghost.closed); assert.equal(ghost.closed!.code, 4404)
  const s1 = connect(w, g.room, g.host.token); await until(() => s1.states().length === 1)
  assert.equal(s1.last().full, true); assert.equal(s1.last().snapshot.me.role, 'host'); assert.equal(s1.last().reveals.length, 0)
  const s2 = connect(w, g.room, g.host.token); await until(() => s2.states().length === 1)
  const s3 = connect(w, g.room, g.host.token); await until(() => !!s3.closed); assert.equal(s3.closed!.code, 4429, 'per-member connection cap')
  assert.equal(s1.closed, null)
  // read-only: mutations over WS are refused and change nothing
  s1.say({ type: 'start' }); s1.say({ type: 'guess', layer: 0, memberId: 'x' })
  await until(() => s1.frames.filter((f) => f.type === 'error').length === 2); assert.equal(w.metaOf(g.room).state, 'COLLECTING')
  // flood
  const f = connect(w, g.room, g.players[1]!.token); await until(() => f.states().length === 1)
  for (let i = 0; i < 20; i++) f.say({ type: 'ping' })
  await until(() => !!f.closed, 1000); assert.equal(f.closed!.code, 4429)
  // per-room cap (6): 2 live from host + fill up
  const fill: FakeSock[] = []
  for (let i = 0; i < 6; i++) fill.push(connect(w, g.room))
  assert.ok(fill.filter((s) => s.closed?.code === 4429).length >= 1, 'per-room cap enforced before auth')
  w.app.hub.closeAll()
  assert.equal(w.app.hub.stats().total, 0, 'no leaked connection slots')
})

test('AT-WS-1 total instance cap', async () => {
  const w = world({ hub: { total: 3 } }); const g = await setup(w, 3)
  const socks = Array.from({ length: 5 }, () => connect(w, g.room))
  assert.equal(socks.filter((s) => s.closed?.code === 4429).length, 2)
  w.app.hub.closeAll(); assert.equal(w.app.hub.stats().total, 0)
})

test('AT-WS-1 unauthenticated callers (HTTP, join, WebSocket) never cause a write, even on an overdue room', async () => {
  const w = world(); const g = await setup(w, 3)
  w.clock.t += 48 * 3_600_000 + 1000 // collection deadline passed: the next AUTHENTICATED touch would start the game
  const v0 = w.metaOf(g.room).v
  assert.equal((await w.call('GET', `/api/rooms/${g.room}`)).status, 401)
  assert.equal((await w.call('GET', `/api/rooms/${g.room}`, { token: '1.' + 'z'.repeat(30) })).status, 401)
  assert.equal((await w.call('GET', `/api/rooms/${g.room}/results`)).status, 401)
  assert.equal((await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: 'wrong', nickname: 'Eve' } })).status, 403)
  const bad = connect(w, g.room, '1.' + 'z'.repeat(30)); await until(() => !!bad.closed); assert.equal(bad.closed!.code, 4401)
  const none = connect(w, g.room); none.say({ type: 'sync' }); await until(() => !!none.closed); assert.equal(none.closed!.code, 4401)
  assert.equal(w.metaOf(g.room).v, v0, 'no transition was committed on behalf of an unauthenticated caller')
  assert.equal(w.metaOf(g.room).state, 'COLLECTING')
  assert.equal((await get(g, g.host)).body.state, 'GUESSING', 'the first authenticated touch does start it')
})

/* ───────── AT-WS-2: per-member pushes with a fake clock (deterministic), leak scan ───────── */
test('AT-WS-2 pushes are per member, versioned, and carry no author before the reveal instant', async () => {
  const w = world(); const g = await setup(w, 4)
  const socks = g.players.map((p) => connect(w, g.room, p.token))
  await until(() => socks.every((s) => s.states().length >= 1))
  await sleep(300); assert.ok(socks.every((s) => s.states().length === 1 && s.states()[0].full), 'exactly one hello per socket, no duplicate frames')
  await post(g, g.host, 'start')
  await until(() => socks.every((s) => s.last().snapshot.state === 'GUESSING'))
  const text = socks[0]!.last().snapshot.note.text, authorId = g.truth.get(text)!
  socks.forEach((s, i) => assert.equal(s.last().snapshot.iAmAuthor, g.players[i]!.id === authorId, 'iAmAuthor is self-knowledge only'))
  for (const p of g.players.filter((p) => p.id !== authorId)) await post(g, p, 'guess', { layer: 0, memberId: authorId })
  await until(() => socks.every((s) => s.last().snapshot.state === 'REVEALING'))
  const rv = socks[0]!.last().snapshot.revealAt
  assert.ok(socks.every((s) => s.last().snapshot.revealAt === rv), 'identical server reveal time on every socket')
  assert.ok(socks.every((s) => s.last().reveals.length === 0))
  w.clock.t = rv; await get(g, g.host) // first touch after the deadline (no timers in this deterministic test)
  await until(() => socks.every((s) => s.last().snapshot.state === 'REVEALED'))
  for (const s of socks) { const r = s.last().reveals; assert.equal(r.length, 1); assert.equal(r[0].authorId, authorId); assert.equal(r[0].layer, 0) }
  // every frame ever sent obeys the gate; versions never go backwards
  for (const s of socks) {
    let v = 0
    for (const f of s.states()) {
      assert.ok(f.snapshot.v >= v, 'version regressed'); v = f.snapshot.v
      for (const l of f.reveals) assert.ok(l.layer <= revealedUpTo({ ...w.metaOf(g.room), state: f.snapshot.state, layer: f.snapshot.layer, revealAt: f.snapshot.revealAt, order: new Array(f.snapshot.layerCount).fill('') }, Number.MAX_SAFE_INTEGER), 'reveal beyond gate')
      if (f.snapshot.state !== 'REVEALED') assert.ok(!JSON.stringify(f).includes('authorId'), 'authorId in a pre-reveal frame')
      for (const t of g.truth.keys()) if (t !== text) assert.ok(!JSON.stringify(f.snapshot).includes(t) || f.snapshot.myNotes.some((n: { text: string }) => n.text === t), 'future note text in a frame')
    }
  }
})

/* ───────── AT-REV-3: synchronized per-layer reveals driven by server timers, over sockets ───────── */
test('AT-REV-3 every layer: all sockets get the same revealAt and receive the reveal together, never early', async () => {
  const w = world({ real: true, scheduler: true }); const g = await setup(w, 4, 1, FAST)
  const socks = g.players.map((p) => connect(w, g.room, p.token))
  await until(() => socks.every((s) => s.states().length === 1))
  await post(g, g.host, 'start')
  await until(() => socks.every((s) => s.last().finale), 8000, 'finale')
  for (let layer = 0; layer < 4; layer++) {
    const rvAt = socks.map((s) => s.states().find((f) => f.snapshot.state === 'REVEALING' && f.snapshot.layer === layer)?.snapshot.revealAt)
    assert.ok(rvAt.every((x) => x && x === rvAt[0]), `layer ${layer}: identical revealAt`)
    const arrivals = socks.map((s) => { const i = s.states().findIndex((f) => f.reveals.some((r: { layer: number }) => r.layer === layer)); return s.at[s.frames.indexOf(s.states()[i])]! })
    assert.ok(arrivals.every((a) => a >= rvAt[0]!), `layer ${layer}: reveal delivered before revealAt`)
    assert.ok(Math.max(...arrivals) - Math.min(...arrivals) < 120, `layer ${layer}: spread ${Math.max(...arrivals) - Math.min(...arrivals)} ms`)
    assert.ok(Math.max(...arrivals) - rvAt[0]! < 200, `layer ${layer}: late by ${Math.max(...arrivals) - rvAt[0]!} ms`)
  }
  const all = socks.map((s) => s.last().reveals)
  for (const s of socks) { const seen = new Set<number>(); for (const f of s.states()) for (const l of f.reveals) { assert.ok(!seen.has(l.layer), 'layer delivered twice'); seen.add(l.layer); assert.equal(l.authorId, g.truth.get(l.text)) } assert.equal(seen.size, 4, 'no layer missed') }
  void all; w.app.stop()
})

/* ───────── AT-RESUME-1 ───────── */
test('AT-RESUME-1 a reconnecting socket receives the full state and every layer revealed while it was away', async () => {
  const w = world({ real: true, scheduler: true }); const g = await setup(w, 3, 1, { guessMs: 150, countdownMs: 150, holdMs: 80 })
  const a = connect(w, g.room, g.host.token), b0 = connect(w, g.room, g.players[1]!.token)
  await until(() => a.states().length === 1 && b0.states().length === 1)
  await post(g, g.host, 'start')
  await until(() => b0.states().some((f) => f.reveals.length === 1), 3000, 'first reveal')
  b0.close(1006, 'network') // drops; layers keep going
  await until(() => a.states().some((f) => f.snapshot.layer >= 2 || f.finale), 4000, 'game moved on')
  const b = connect(w, g.room, g.players[1]!.token)
  await until(() => b.states().length >= 1)
  const hello = b.states()[0]
  assert.equal(hello.full, true)
  const have = new Set(b0.states().flatMap((f) => f.reveals.map((r: { layer: number }) => r.layer)))
  for (const l of hello.reveals) have.add(l.layer)
  const upTo = revealedUpTo({ ...w.metaOf(g.room) }, Date.now())
  assert.ok([...Array(Math.max(0, hello.snapshot.layer + (hello.finale ? 1 : 0))).keys()].every((i) => have.has(i) || i > upTo), 'gap in revealed layers after resume')
  await until(() => b.last().finale, 6000, 'finale after resume')
  assert.deepEqual([...new Set([...have, ...b.states().flatMap((f) => f.reveals.map((r: { layer: number }) => r.layer))])].sort(), [0, 1, 2])
  assert.ok(b.states().every((f, i, arr) => i === 0 || f.snapshot.v >= arr[i - 1].snapshot.v))
  w.app.stop()
})

/* ───────── AT-ISO-1 ───────── */
test('AT-ISO-1 rooms are isolated: no cross-room frames, tokens, or reveals', async () => {
  const w = world({ real: true, scheduler: true }); const A = await setup(w, 3, 1, FAST), B = await setup(w, 3, 1, FAST)
  const sa = A.players.map((p) => connect(w, A.room, p.token)), sb = B.players.map((p) => connect(w, B.room, p.token))
  await until(() => [...sa, ...sb].every((s) => s.states().length === 1))
  const x = connect(w, B.room, A.host.token); await until(() => !!x.closed); assert.equal(x.closed!.code, 4401, 'room A token on room B socket')
  assert.equal((await w.call('GET', `/api/rooms/${B.room}`, { token: A.host.token })).status, 401)
  assert.equal((await w.call('GET', `/api/rooms/${B.room}/results`, { token: A.host.token })).status, 401)
  const before = sb.map((s) => s.frames.length)
  await post(A, A.host, 'start')
  await until(() => sa.every((s) => s.last().finale), 8000)
  assert.deepEqual(sb.map((s) => s.frames.length), before, 'room B sockets received nothing from room A')
  const textsA = new Set(A.truth.keys()); for (const s of sb) assert.ok(!JSON.stringify(s.frames).match(/note P\d-0 qz/) || ![...textsA].some((t) => JSON.stringify(s.frames).includes(t) && !B.truth.has(t)), 'room A text in room B')
  await post(B, B.host, 'start')
  await until(() => sb.every((s) => s.last().finale), 8000)
  for (const s of sb) for (const f of s.states()) for (const l of f.reveals) assert.ok(B.truth.has(l.text) && !A.truth.has(l.text) || A.truth.has(l.text) === B.truth.has(l.text), 'reveal from the wrong room')
  for (const s of sa) for (const f of s.states()) for (const l of f.reveals) assert.equal(l.authorId, A.truth.get(l.text))
  w.app.stop()
})

/* ───────── AT-TIMER-1: restart, two instances, interrupted writes ───────── */
test('AT-TIMER-1 restart: sockets reconnect, the first touch re-arms the room, the game still finishes', async () => {
  const w = world({ real: true, scheduler: true }); const g = await setup(w, 3, 1, FAST)
  let socks = g.players.map((p) => connect(w, g.room, p.token))
  await until(() => socks.every((s) => s.states().length === 1))
  await post(g, g.host, 'start')
  await until(() => socks[0]!.last().snapshot.state === 'REVEALING')
  w.app.stop() // instance dies: timers gone, sockets closed
  assert.ok(socks.every((s) => s.closed))
  w.boot() // brand-new instance, same Blobs, nothing armed
  await sleep(500) // nothing happens on its own (documented); the room is overdue
  assert.equal(w.metaOf(g.room).state, 'REVEALING')
  socks = g.players.map((p) => connect(w, g.room, p.token)) // clients reconnect and re-authenticate
  await until(() => socks.every((s) => s.last()?.finale), 8000, 'finale after restart')
  assert.equal(w.metaOf(g.room).state, 'FINALE')
  w.app.stop()
})

test('AT-TIMER-1 stale CAS: two live instances settle the same room concurrently, every transition is committed exactly once', async () => {
  const w = world({ real: true, scheduler: true }); const g = await setup(w, 4, 1, FAST)
  const B = createApp({ store: blobStore(w.raw), scheduler: true, allowTiming: true, hub: { reconcileMs: 100 } })
  const sa = g.players.slice(0, 2).map((p) => connect(w, g.room, p.token))
  const sb = g.players.slice(2).map((p) => { const s = new FakeSock(); s.h = B.hub.open(g.room, s); s.say({ type: 'auth', token: p.token }); return s })
  await until(() => [...sa, ...sb].every((s) => s.states().length === 1))
  await post(g, g.host, 'start')
  await until(() => [...sa, ...sb].every((s) => s.last().finale), 10000, 'finale on both instances')
  const meta = w.metaOf(g.room)
  assert.equal(meta.state, 'FINALE')
  assert.equal(meta.v, 3 + 3 * 4, 'v = create + LOCKED + GUESSING(0) + 3 per layer: no transition applied twice, none lost')
  const res = (await get(g, g.host, '/results')).body
  assert.equal(res.layers.length, 4); for (const l of res.layers) assert.equal(l.authorId, g.truth.get(l.text))
  for (const s of [...sa, ...sb]) { const seen = s.states().flatMap((f) => f.reveals.map((r: { layer: number }) => r.layer)); assert.deepEqual([...new Set(seen)].sort(), [0, 1, 2, 3]) }
  w.app.stop(); B.stop()
})

test('AT-TIMER-1 interrupted write: with NO sockets and NO requests, a failed timer-driven commit is retried and the room finishes', async () => {
  const w = world({ real: true, scheduler: true }); const g = await setup(w, 3, 1, FAST)
  let failed = 0
  w.boot((s) => ({ ...s, cas: async (k: string, v: any, e: string) => { if (failed < 2 && v?.state === 'REVEALED') { failed++; throw new Error('blob outage') } return s.cas(k, v, e) } }))
  const silent = console.error; console.error = () => {}
  try {
    assert.equal((await post(g, g.host, 'start')).status, 200) // the last request: from here on only the server's own timers act
    await until(() => w.metaOf(g.room).state === 'FINALE', 15000, 'finale despite write failures (read straight from storage, no API traffic)')
  } finally { console.error = silent }
  assert.equal(failed, 2); w.app.stop()
})

test('AT-TIMER-1 interrupted write with sockets attached: pushes still arrive after the outage', async () => {
  const w = world({ real: true, scheduler: true }); const g = await setup(w, 3, 1, FAST)
  let failed = 0
  w.boot((s) => ({ ...s, cas: async (k: string, v: any, e: string) => { if (failed < 1 && v?.state === 'REVEALED') { failed++; throw new Error('blob outage') } return s.cas(k, v, e) } }))
  const socks = g.players.map((p) => connect(w, g.room, p.token)); await until(() => socks.every((s) => s.states().length === 1))
  const silent = console.error; console.error = () => {}
  try { await post(g, g.host, 'start'); await until(() => socks.every((s) => s.last().finale), 12000, 'finale') } finally { console.error = silent }
  assert.equal(failed, 1); w.app.stop()
})

/* ───────── AT-RET-1: retention and orphans ───────── */
test('AT-RET-1 sweeper removes orphans and expired-but-untouched rooms; never touches live or in-flight ones', async () => {
  const w = world(); const sweep = () => w.app.sweep()
  const live = await setup(w, 3), dead = await setup(w, 3)
  // in-flight creation (index only, 1 min old): must be left alone
  await w.raw.setJSON(`index/20270115/INFLIGHT${'x'.repeat(16)}`, { createdAt: w.clock.t - 60_000 })
  // crashed creation (index + member, no meta, 20 min old): must be removed
  const orphan = 'ORPHAN' + 'x'.repeat(16)
  await w.raw.setJSON(`index/20270115/${orphan}`, { createdAt: w.clock.t - 20 * 60_000 }); await w.raw.setJSON(`room/${orphan}/member/01`, { id: 'm' })
  let st = await sweep(); assert.equal(st.orphans, 1)
  assert.ok(w.raw.dump().has(`index/20270115/INFLIGHT${'x'.repeat(16)}`) && !w.raw.dump().has(`room/${orphan}/member/01`))
  // unstarted room: dies collectUntil(48h) + 3 d after creation, even though nobody ever touches it again
  w.clock.t += 48 * 3_600_000 + 3 * 86_400_000 - 1000; st = await sweep(); assert.equal(st.purged, 0, 'not yet')
  w.clock.t += 2000; st = await sweep(); assert.equal(st.purged, 2, 'both unstarted rooms purged by the sweeper alone')
  const keys = [...w.raw.dump().keys()].filter((k) => !k.includes('INFLIGHT'))
  assert.deepEqual(keys, [], 'no room data and no index entries left'); void live; void dead
})

test('AT-RET-1 finished rooms keep their keepsake window (7 d after FINALE), then are purged; bounded sweeps rotate', async () => {
  const w = world(); const g = await setup(w, 3); await post(g, g.host, 'start'); await play(g)
  assert.equal(w.metaOf(g.room).expiresAt - w.clock.t < 7 * 86_400_000 + 1000, true)
  w.clock.t += 6 * 86_400_000; await w.app.sweep(); assert.equal((await get(g, g.host)).status, 200, 'still available on day 6')
  w.clock.t += 2 * 86_400_000; await w.app.sweep(); assert.deepEqual([...w.raw.dump().keys()], [])
  // rotation: 100 abandoned rooms, 40 per pass -> all examined within 3 passes
  const w2 = world(); const ids: string[] = []
  for (let i = 0; i < 100; i++) { const r = await w2.call('POST', '/api/rooms', { body: { recipient: 'S', occasion: 'other', nickname: 'H', collectHours: 1 }, ip: 'ip' + i }); ids.push(r.body.roomId) }
  w2.clock.t += 5 * 86_400_000
  let purged = 0; for (let i = 0; i < 3; i++) purged += (await w2.app.sweep()).purged
  assert.equal(purged, 100); assert.deepEqual([...w2.raw.dump().keys()], [])
})

test('AT-RET-1 a late-started game is never cut off by retention', async () => {
  const w = world(); const g = await setup(w, 3, 1, undefined)
  w.clock.t += 48 * 3_600_000 + 3 * 86_400_000 - 60_000 // one minute before the unstarted-room deadline
  assert.equal((await get(g, g.host)).body.state, 'GUESSING', 'first touch after collectUntil auto-starts a ready room and extends retention')
  assert.ok(w.metaOf(g.room).expiresAt > w.clock.t + 2 * 3_600_000)
  await play(g)
  assert.equal(w.metaOf(g.room).state, 'FINALE')
})

/* ───────── AT-CAP-1 ───────── */
test('AT-CAP-1 global creation cap, scheduler cap, per-room storage is bounded', async () => {
  const w = world({ limits: { createAll: { cap: 3, perMs: 3_600_000 } } })
  const mk = (ip: string) => w.call('POST', '/api/rooms', { ip, body: { recipient: 'S', occasion: 'other', nickname: 'H' } })
  for (let i = 0; i < 3; i++) assert.equal((await mk('ip' + i)).status, 201)
  const r = await mk('ip-new'); assert.equal(r.status, 429); assert.ok(r.body.retryAfterMs > 0, 'different IPs cannot bypass the global cap')
  const w2 = world({ scheduler: true }); w2.app.ctx.sched!.max = 2
  for (let i = 0; i < 5; i++) await w2.call('POST', '/api/rooms', { body: { recipient: 'S', occasion: 'other', nickname: 'H' }, ip: 'x' + i })
  assert.ok(w2.app.ctx.sched!.timers.size <= 2); w2.app.stop()
  // worst-case keys of one room stay bounded: 30 members, 90 notes
  const w3 = world(); const g = await setup(w3, 30, 3)
  const keys = [...w3.raw.dump().keys()].filter((k) => k.startsWith('room/')).length
  assert.ok(keys <= 1 + 30 + 90 * 3, `keys before start: ${keys}`)
})

/* ───────── surviving mutant: `now >= revealAt` in revealedUpTo ───────── */
test('EQUIV-1 revealedUpTo keeps results hidden while the server clock is before revealAt, even if REVEALED was committed (clock regression / skewed instance)', async () => {
  const w = world(); const g = await setup(w, 3); await post(g, g.host, 'start')
  await post(g, g.host, 'reveal', { layer: 0 })
  const m = w.metaOf(g.room); w.clock.t = m.revealAt; await get(g, g.host)
  assert.equal(w.metaOf(g.room).state, 'REVEALED')
  assert.equal((await get(g, g.host, '/results?layer=0')).status, 200)
  w.clock.t = m.revealAt - 400 // this instance's clock is behind the one that committed REVEALED
  assert.equal((await get(g, g.host, '/results?layer=0')).status, 403, 'gate follows the serving instance clock')
  assert.equal((await get(g, g.host, '/results')).body.layers.length, 0)
  void T0
})

/* ───────── AT-REV-4: reveal latency does not grow with the game (found on the real draft: reveals were 0.2-2.9 s late) ───────── */
test('AT-REV-4 store reads between a reveal commit and its push are O(1): independent of layer count and room size', async () => {
  const w = world({ real: true, scheduler: true })
  let reads = 0
  w.boot((s) => ({ ...s, get: async (k: string) => { reads++; return s.get(k) }, list: async (p: string) => { reads++; return s.list(p) } }))
  const g = await setup(w, 5, 2, { guessMs: 120, countdownMs: 120, holdMs: 60 }) // 10 layers, 5 members
  const socks = g.players.map((p) => connect(w, g.room, p.token)); await until(() => socks.every((s) => s.states().length === 1))
  const atCommit = new Map<number, number>(), atFrame = new Map<number, number>()
  w.app.bus.subscribe((e) => { if (e.state === 'REVEALED') atCommit.set(e.layer, reads) })
  const orig = socks[0]!.send.bind(socks[0]); socks[0]!.send = (d: string) => { const f = JSON.parse(d); if (f.type === 'state' && f.reveals?.length) for (const r of f.reveals) if (!atFrame.has(r.layer) && atCommit.has(r.layer)) atFrame.set(r.layer, reads); orig(d) }
  await post(g, g.host, 'start')
  await until(() => socks.every((s) => s.last().finale), 20000, 'finale')
  const costs = [...atCommit.keys()].filter((l) => atFrame.has(l)).map((l) => atFrame.get(l)! - atCommit.get(l)!)
  assert.ok(costs.length >= 8, 'measured ' + costs.length + ' layers')
  assert.ok(Math.max(...costs) <= 4, `reads after the reveal commit: ${costs.join(',')}`)
  assert.ok(costs.at(-1)! <= costs[0]! + 1, 'cost grew with the number of layers: ' + costs.join(','))
  w.app.stop()
})
