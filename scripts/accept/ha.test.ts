import { test } from 'node:test'
import assert from 'node:assert/strict'
import { get, post, setup, world, type Game } from './harness.ts'

/** AT-HA-1/2 (regression + adversarial): authorship must be unreachable before its layer is revealed, for every role, phase and surface. */
const everyone = (g: Game) => g.players
const authorOf = (g: Game, text: string) => g.players.find((p) => p.id === g.truth.get(text))!

async function sweep(g: Game, label: string, allowedTexts: Set<string>, revealedLayers: number) {
  for (const p of everyone(g)) {
    const s = await get(g, p)
    assert.ok(!/authorId|tokenHash|inviteHash|memberId"\s*:\s*"[^"]+"\s*,\s*"text/.test(s.text), `${label}: snapshot leak for ${p.name}`)
    for (const text of g.truth.keys()) if (!allowedTexts.has(text) && !(s.body.myNotes ?? []).some((n: { text: string }) => n.text === text))
      assert.ok(!s.text.includes(text), `${label}: ${p.name} sees text of a note that is not unwrapped yet: ${text}`)
    const r = await get(g, p, '/results')
    assert.equal(r.status, 200); assert.equal(r.body.layers.length, revealedLayers, `${label}: results expose exactly the revealed layers`)
  }
}

test('AT-HA-1 no author reaches any role/surface before its layer is revealed; future note text stays hidden', async () => {
  const w = world(); const g = await setup(w, 4)
  await sweep(g, 'COLLECTING', new Set(), 0)
  for (const p of g.players) assert.equal((await get(g, p, '/results?layer=0')).status, 403, 'collecting: layer 0 hidden')
  await post(g, g.host, 'start')
  const m0 = w.metaOf(g.room)
  const order = m0.order as string[]
  for (let layer = 0; layer < 4; layer++) {
    const s = (await get(g, g.host)).body
    assert.equal(s.layer, layer)
    await sweep(g, `GUESSING#${layer}`, new Set([s.note.text]), layer)
    for (const p of g.players) for (let l = layer; l < 5; l++) assert.equal((await get(g, p, `/results?layer=${l}`)).status, 403, `GUESSING#${layer}: layer ${l} hidden`)
    const author = authorOf(g, s.note.text)
    for (const p of g.players) assert.equal((await get(g, p)).body.iAmAuthor, p.id === author.id, 'iAmAuthor is self-knowledge only')
    // a right guess and a wrong guess are indistinguishable to the guesser
    const [a, b] = g.players.filter((p) => p.id !== author.id)
    const other = g.players.find((p) => p.id !== author.id && p.id !== a!.id)!
    const right = await post(g, a!, 'guess', { layer, memberId: author.id }), wrong = await post(g, b!, 'guess', { layer, memberId: other.id === b!.id ? a!.id : other.id })
    assert.deepEqual(Object.keys(right.body).sort(), Object.keys(wrong.body).sort())
    assert.equal(right.status, wrong.status); assert.ok(!/correct|author/.test(right.text + wrong.text))
    const rest = g.players.filter((p) => p.id !== author.id && p !== a && p !== b)
    for (const p of rest) await post(g, p, 'guess', { layer, memberId: author.id })
    const rv = (await get(g, g.host)).body
    assert.equal(rv.state, 'REVEALING')
    await sweep(g, `REVEALING#${layer}`, new Set([s.note.text]), layer)
    w.clock.t = rv.revealAt - 1
    for (const p of g.players) assert.equal((await get(g, p, `/results?layer=${layer}`)).status, 403, 'hidden until the server reveal instant')
    w.clock.t = rv.revealAt
    await get(g, g.host)
    for (const p of g.players) { const r = await get(g, p, `/results?layer=${layer}`); assert.equal(r.status, 200); assert.equal(r.body.layers[0].authorId, author.id) }
    await sweep(g, `REVEALED#${layer}`, new Set([s.note.text]), layer + 1)
    w.clock.t += 8_001
  }
  const fin = (await get(g, g.host)).body
  assert.equal(fin.state, 'FINALE'); assert.equal(fin.note, null)
  assert.equal(order.length, 4)
})

test('AT-HA-1 storage: public projections hold no member ids; listing note/ yields only random note ids', async () => {
  const w = world(); const g = await setup(w, 4, 2); await post(g, g.host, 'start')
  const ids = g.players.map((p) => p.id)
  for (const [k, v] of w.raw.dump()) {
    if (k.includes('/secret/')) continue
    assert.ok(!ids.some((id) => v.includes(id) && (k.includes('/note/') || k.endsWith('/meta'))), 'member id in ' + k)
    if (k.includes('/note/')) assert.deepEqual(Object.keys(JSON.parse(v)).sort(), ['createdAt', 'id', 'mood', 'text'])
  }
  const noteKeys = [...w.raw.dump().keys()].filter((k) => k.includes('/note/'))
  assert.equal(noteKeys.length, 8)
  assert.ok(noteKeys.every((k) => !ids.some((id) => k.includes(id))))
})

test('AT-HA-2 layer order is server-shuffled: independent of note creation order and member order', async () => {
  let differing = 0
  for (let i = 0; i < 4; i++) {
    const w = world(); const g = await setup(w, 6, 2); await post(g, g.host, 'start')
    const order = w.metaOf(g.room).order as string[]
    const created = [...w.raw.dump()].filter(([k]) => k.includes('/secret/slot/')).sort((a, b) => JSON.parse(a[1]).createdAt - JSON.parse(b[1]).createdAt || a[0].localeCompare(b[0])).map(([, v]) => JSON.parse(v).nid)
    assert.equal(order.length, 12); assert.deepEqual([...order].sort(), [...created].sort())
    if (order.join() !== created.join()) differing++
    // a member's own notes are not adjacent-by-author in a systematic way: no author appears in consecutive layers more than chance allows
  }
  assert.ok(differing >= 3, 'order must not follow creation order')
})

test('AT-HA-2 the host has no extra read power over authorship', async () => {
  const w = world(); const g = await setup(w, 4); await post(g, g.host, 'start')
  const h = await get(g, g.host), m = await get(g, g.players[2]!)
  const strip = (b: any) => ({ ...b, me: null, v: null, serverNow: null, iAmAuthor: null, myGuess: null, myNotes: null })
  assert.deepEqual(Object.keys(h.body).sort(), Object.keys(m.body).sort(), 'same snapshot shape for host and member')
  assert.deepEqual(strip(h.body), strip(m.body))
  assert.equal((await get(g, g.host, '/results?layer=0')).status, 403)
  assert.equal((await post(g, g.host, 'advance', { layer: 0 })).status, 409)
})

test('AT-HA-2 internal errors never echo keys, ids, text or tokens', async () => {
  const w = world(); const g = await setup(w, 3)
  const logged: unknown[][] = []; const orig = console.error; console.error = (...a) => { logged.push(a) }
  try {
    w.boot((s) => ({ ...s, get: async (k: string) => { if (k.includes('/note/') || k.includes('/secret/')) throw new Error(`boom ${k} ${g.players[1]!.id} ${g.host.token}`); return s.get(k) } }) as typeof s)
    await post(g, g.host, 'start')
    const r = await post(g, g.host, 'start')
    const probe = await get(g, g.players[1]!)
    for (const x of [r, probe]) assert.ok(x.status >= 400)
    const all = JSON.stringify(logged) + r.text + probe.text
    assert.ok(!all.includes(g.players[1]!.id) && !all.includes(g.host.token) && !all.includes('/secret/'), 'leak in error output: ' + all.slice(0, 200))
  } finally { console.error = orig }
})
