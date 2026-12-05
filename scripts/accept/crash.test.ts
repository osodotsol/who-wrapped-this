import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Store } from '../../netlify/server/lib/store.ts'
import { world, T0, type World, type Res } from './harness.ts'

/** AT-CRASH-1: kill the "instance" before AND after every mutating store call of a complete game, restart on the same Blobs,
 *  retry the interrupted client step, and require the game to finish with correct, leak-free results. */
class Crash extends Error {}
interface Ctr { n: number; at: number; mode: 'before' | 'after'; fired: boolean }
function crasher(base: Store, c: Ctr): Store {
  const gate = async <T>(fn: () => Promise<T>): Promise<T> => {
    c.n++
    if (!c.fired && c.n === c.at) {
      c.fired = true
      if (c.mode === 'after') await fn() // write lands, acknowledgement is lost
      throw new Crash()
    }
    return fn()
  }
  return { get: (k) => base.get(k), list: (p) => base.list(p), create: (k, v) => gate(() => base.create(k, v)), cas: (k, v, e) => gate(() => base.cas(k, v, e)), del: (k) => gate(() => base.del(k)) }
}

interface P { name: string; token: string; id: string }
async function scenario(c: Ctr): Promise<{ w: World; mutations: number }> {
  const w = world()
  const silent = console.error; console.error = () => {}
  try {
    w.boot((s) => crasher(s, c))
    const step = async (f: () => Promise<Res>, okStatuses: number[] = [200, 201]): Promise<Res> => {
      for (let i = 0; i < 3; i++) {
        const r = await f()
        if (r.status === 500) { w.boot((s) => crasher(s, c)); continue } // "restart": new app instance, same Blobs
        if (okStatuses.includes(r.status)) return r
        if (i > 0 && r.status === 409) return r // retry observed the first attempt's effect
        throw new Error(`unexpected ${r.status} ${r.text}`)
      }
      throw new Error('still failing after retries')
    }
    // 1. create (response may be lost: then the room is unreachable garbage -> create again)
    let host: P | null = null, room = '', invite = ''
    for (let i = 0; i < 2 && !host; i++) {
      const r = await w.call('POST', '/api/rooms', { body: { recipient: 'Sam', occasion: 'other', nickname: 'P0' } })
      if (r.status === 201) { host = { name: 'P0', token: r.body.token, id: r.body.snapshot.me.id }; room = r.body.roomId; invite = r.body.inviteCode }
      else { assert.equal(r.status, 500); w.boot((s) => crasher(s, c)) }
    }
    // invariant for abandoned creations: no meta without its host member
    for (const k of w.raw.dump().keys()) if (k.endsWith('/meta')) assert.ok(w.raw.dump().has(k.replace('/meta', '/member/01')), 'meta without host member')
    assert.ok(host)
    const players: P[] = [host]
    const truth = new Map<string, string>()
    for (let i = 1; i < 4; i++) {
      const r = await step(() => w.call('POST', `/api/rooms/${room}/join`, { body: { inviteCode: invite, nickname: 'P' + i }, idem: 'join-key-' + i + '-xxxx' }))
      players.push({ name: 'P' + i, token: r.body.token, id: r.body.snapshot.me.id })
    }
    for (const p of players) {
      const text = `note by ${p.name} qz`
      await step(() => w.call('POST', `/api/rooms/${room}/notes`, { token: p.token, body: { text }, idem: 'note-key-' + p.name + '-x' }))
      truth.set(text, p.id)
    }
    await step(() => w.call('POST', `/api/rooms/${room}/start`, { token: host!.token, body: {} }), [200])
    const seen: string[] = []
    for (let guard = 0; guard < 200; guard++) {
      const s = await step(() => w.call('GET', `/api/rooms/${room}`, { token: host!.token })); seen.push(s.text)
      if (s.body.state === 'FINALE') break
      if (s.body.state === 'GUESSING') {
        const authorId = truth.get(s.body.note.text)!
        for (const p of players.filter((p) => p.id !== authorId)) {
          const r = await step(() => w.call('POST', `/api/rooms/${room}/guess`, { token: p.token, body: { layer: s.body.layer, memberId: authorId } }), [200]); seen.push(r.text)
        }
      }
      const m = w.metaOf(room)
      w.clock.t += s.body.state === 'REVEALED' ? m.timing.holdMs + 1 : s.body.state === 'GUESSING' ? 1 : m.timing.countdownMs + 1
    }
    const fin = await step(() => w.call('GET', `/api/rooms/${room}/results`, { token: players[1]!.token }))
    assert.equal(fin.body.finale, true)
    assert.equal(fin.body.layers.length, 4, 'one layer per distinct note')
    assert.deepEqual(fin.body.layers.map((l: { text: string }) => l.text).sort(), [...truth.keys()].sort())
    for (const l of fin.body.layers) {
      assert.equal(l.authorId, truth.get(l.text), 'graded author is the real author')
      assert.equal(l.guesses.length, 3); assert.ok(l.guesses.every((g: { correct: boolean }) => g.correct))
    }
    // hidden-author invariants must hold even after crashes: no author linkage before FINALE, none in public blobs
    assert.ok(!seen.some((t) => t.includes('authorId')), 'authorId leaked in a pre-finale body')
    const ids = players.map((p) => p.id)
    for (const [k, v] of w.raw.dump()) if (k.includes('/note/') || k.endsWith('/meta')) assert.ok(!ids.some((id) => v.includes(id)), 'member id inside ' + k)
    const meta = w.metaOf(room)
    assert.equal(new Set(meta.order).size, 4); assert.equal(meta.state, 'FINALE')
    return { w, mutations: c.n }
  } finally { console.error = silent }
}

test('AT-CRASH-1 baseline game, then crash before/after every mutating write', async () => {
  const base = await scenario({ n: 0, at: Infinity, mode: 'before', fired: false })
  const N = base.mutations
  assert.ok(N > 40, `expected a meaningful number of writes, got ${N}`)
  let fired = 0
  for (const mode of ['before', 'after'] as const) {
    for (let at = 1; at <= N; at++) {
      const c: Ctr = { n: 0, at, mode, fired: false }
      try { await scenario(c) } catch (e) { throw new Error(`crash ${mode} write #${at}/${N}: ${(e as Error).message}`) }
      if (c.fired) fired++
    }
  }
  assert.equal(fired, 2 * N, 'every crash point was actually exercised')
  console.log(`AT-CRASH-1: ${fired} crash points exercised (${N} writes x before/after)`)
})

test('AT-CRASH-1 delete and expiry purge are resumable', async () => {
  for (const mode of ['before', 'after'] as const) for (let at = 1; at <= 14; at++) {
    const w = world(); const silent = console.error; console.error = () => {}
    const c: Ctr = { n: 0, at: Infinity, mode, fired: false }
    w.boot((s) => crasher(s, c))
    const r = await w.call('POST', '/api/rooms', { body: { recipient: 'S', occasion: 'other', nickname: 'H' } })
    const url = `/api/rooms/${r.body.roomId}`
    for (let i = 0; i < 3; i++) await w.call('POST', url + '/notes', { token: r.body.token, body: { text: 'n' + i } })
    c.n = 0; c.at = at
    const d = await w.call('DELETE', url, { token: r.body.token })
    if (d.status === 500) { w.boot(); }
    const d2 = await w.call('DELETE', url, { token: r.body.token }) // retry, or first request after a crash
    assert.ok([200, 404, 410].includes(d2.status) || d.status === 200, `delete retry ${d2.status}`)
    await w.call('GET', url, { token: r.body.token }); await w.call('GET', url, { token: r.body.token })
    assert.ok([...w.raw.dump().keys()].every((k) => k.startsWith('index/')), `room data left after crash ${mode} #${at}`)
    w.clock.t += 11 * 60_000; await w.app.sweep() // only the retention-index entry may survive a crash; the sweeper removes it
    assert.deepEqual([...w.raw.dump().keys()], [], `leftovers after crash ${mode} #${at}`)
    console.error = silent
  }
})

test('AT-CRASH-1 a note whose commit landed but whose projection never happened (client gone) still enters the game', async () => {
  const w = world(); const silent = console.error; console.error = () => {}
  try {
    const { setup, post, get } = await import('./harness.ts')
    const g = await setup(w, 3, 1) // 3 members, 3 notes
    let armed = true
    w.boot((s) => ({ ...s, create: async (k: string, v: unknown) => { const r = await s.create(k, v); if (armed && r && k.includes('/secret/slot/')) { armed = false; throw new Crash() } return r } }))
    const lost = await post(g, g.players[1]!, 'notes', { text: 'orphaned note qz' }) // slot committed, projection + ack lost
    assert.equal(lost.status, 500)
    assert.equal([...w.raw.dump().keys()].filter((k) => k.includes('/note/')).length, 3, 'projection really is missing')
    w.boot()
    assert.equal((await post(g, g.host, 'start')).status, 200)
    const order = w.metaOf(g.room).order as string[]
    assert.equal(order.length, 4, 'orphan slot was healed into the game at lock time')
    const texts = new Set<string>()
    for (let i = 0; i < 4; i++) { texts.add((await get(g, g.host)).body.note.text); await post(g, g.host, 'reveal', { layer: i }); w.clock.t += 5_001; await get(g, g.host); w.clock.t += 8_001 }
    assert.ok(texts.has('orphaned note qz'))
  } finally { console.error = silent }
})
