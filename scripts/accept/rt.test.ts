import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { RoomEvent } from '../../netlify/server/lib/types.ts'
import { post, setup, world } from './harness.ts'

/** AT-RT-0: server-timed phases fire and broadcast on the Bus with NO client requests after Start (the hook M2's WebSockets subscribe to). */
test('AT-RT-0 timed reveals are pushed by the server clock without any polling', async () => {
  const w = world({ real: true, scheduler: true })
  const g = await setup(w, 3, 1, { guessMs: 250, countdownMs: 150, holdMs: 120 })
  const events: (RoomEvent & { at: number })[] = []
  w.app.bus.subscribe((e) => events.push({ ...e, at: Date.now() }))
  let calls = 0
  const handler = w.app.handler
  w.app.handler = (r: Request) => { calls++; return handler(r) }
  const done = new Promise<void>((res) => w.app.bus.subscribe((e) => { if (e.state === 'FINALE') res() }))
  assert.equal((await post(g, g.host, 'start')).status, 200)
  const after = calls
  await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('no FINALE event within 8 s; got ' + events.map((e) => e.state + e.layer).join(','))), 8000))])
  assert.equal(calls, after, 'no client request was needed after Start')
  const seq = events.filter((e) => e.state !== 'LOCKED').map((e) => `${e.state}${e.state === 'FINALE' ? '' : e.layer}`)
  assert.deepEqual(seq.filter((x) => !x.startsWith('GUESSING0')).slice(0, 7), ['REVEALING0', 'REVEALED0', 'GUESSING1', 'REVEALING1', 'REVEALED1', 'GUESSING2', 'REVEALING2'])
  assert.equal(seq.at(-1), 'FINALE')
  assert.ok(events.every((e, i) => i === 0 || e.v > events[i - 1]!.v), 'strictly increasing version')
  for (const e of events.filter((e) => e.state === 'REVEALED')) {
    const rv = events.find((x) => x.state === 'REVEALING' && x.layer === e.layer)!
    assert.ok(e.at >= rv.revealAt!, `REVEALED broadcast before its revealAt (layer ${e.layer})`)
    assert.ok(e.at - rv.revealAt! < 150, `REVEALED broadcast late by ${e.at - rv.revealAt!} ms (layer ${e.layer})`)
    assert.ok(e.serverNow >= rv.revealAt!)
  }
  w.app.ctx.sched?.stop()
})

test('AT-RT-0 an instance restart is repaired by the first touch: the room is re-armed and finishes', async () => {
  const w = world({ real: true, scheduler: true })
  const g = await setup(w, 3, 1, { guessMs: 200, countdownMs: 100, holdMs: 100 })
  await post(g, g.host, 'start')
  w.app.ctx.sched?.stop() // simulate: the instance died, all timers lost
  w.boot() // new instance, same Blobs, fresh scheduler
  const evs: RoomEvent[] = []
  w.app.bus.subscribe((e) => evs.push(e))
  await new Promise((r) => setTimeout(r, 400)) // nothing fires: no timers survive a restart (documented)
  assert.equal(evs.length, 0)
  const done = new Promise<void>((res) => w.app.bus.subscribe((e) => { if (e.state === 'FINALE') res() }))
  await w.call('GET', `/api/rooms/${g.room}`, { token: g.host.token }) // first touch (a reconnecting client)
  await Promise.race([done, new Promise((_, rej) => setTimeout(() => rej(new Error('did not finish after re-arm')), 8000))])
  w.app.ctx.sched?.stop()
})
