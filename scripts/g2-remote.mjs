// G2 acceptance against a RUNNING deployment (netlify dev or a draft deploy), real HTTP + WebSocket + Blobs.
// Usage: node scripts/g2-remote.mjs <phase> <baseUrlA> [baseUrlB]
//   phases: main | iso | two (needs B) | restart | caps | probe
// Writes evidence/g2-remote-<phase>-<tag>.json. Uses default production timers (no overrides exist in production wiring).
import { writeFileSync } from 'node:fs'
import http from 'node:http'
import https from 'node:https'

const [phase, A, B] = [process.argv[2], (process.argv[3] ?? '').replace(/\/$/, ''), (process.argv[4] ?? '').replace(/\/$/, '')]
const tag = process.env.G2_TAG ?? 'run'
// G2_LOCAL=1: running against `netlify dev`, whose Blobs emulator does check-then-write with awaits in between (not atomic under
// concurrency: node_modules/@netlify/blobs/dist/server.js put()). Concurrency-on-Blobs steps are then run sequentially and flagged.
const LOCAL = process.env.G2_LOCAL === '1'
const results = [], notes = []
const rec = (name, pass, detail = null) => { results.push({ name, pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail === null ? '' : JSON.stringify(detail).slice(0, 300)) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const until = async (pred, ms = 20000, label = 'cond') => { const end = Date.now() + ms; while (Date.now() < end) { try { if (pred()) return true } catch { /* keep waiting */ } await sleep(25) } throw new Error('timeout waiting for ' + label) }

async function api(base, method, path, { token, body, idem, headers } = {}) {
  const h = { ...(headers ?? {}) }
  if (token) h.authorization = 'Bearer ' + token
  if (idem) h['idempotency-key'] = idem
  if (body !== undefined) h['content-type'] = 'application/json'
  const r = await fetch(base + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) })
  const text = await r.text(); let json = null; try { json = JSON.parse(text) } catch { /* not json */ }
  return { status: r.status, body: json, text }
}

class Client {
  constructor(name, base, room, player, { reconnect = false } = {}) { Object.assign(this, { name, base, room, player, frames: [], closes: [], reconnect, ws: null, dead: false }) }
  connect() {
    return new Promise((res, rej) => {
      const ws = new WebSocket(this.base.replace(/^http/, 'ws') + '/api/ws?room=' + this.room); this.ws = ws
      let opened = false
      ws.onopen = () => { opened = true; ws.send(JSON.stringify({ type: 'auth', token: this.player.token })); clearInterval(this.pinger); this.pinger = setInterval(() => { try { ws.send('{"type":"ping"}') } catch { /* closed */ } }, 25000); res() }
      ws.onmessage = (e) => { const f = JSON.parse(String(e.data)); f.t = Date.now(); this.frames.push(f) }
      ws.onclose = (e) => { this.closes.push({ code: e.code, reason: e.reason, t: Date.now() }); clearInterval(this.pinger); if (this.reconnect && !this.dead && ![4400, 4401, 4404, 4410, 4429, 1009].includes(e.code)) setTimeout(() => this.connect().catch(() => {}), 300) }
      ws.onerror = () => { if (!opened) rej(new Error('ws connect error')) }
    })
  }
  states() { return this.frames.filter((f) => f.type === 'state') }
  last() { return this.states().at(-1) }
  drop() { this.dead = true; try { this.ws.close() } catch { /* gone */ } }
  revealLayers() { return new Set(this.states().flatMap((f) => f.reveals.map((r) => r.layer))) }
}

/* shared checks ------------------------------------------------------------------------------------------------ */
const gate = (snap) => snap.state === 'FINALE' ? Infinity : snap.state === 'REVEALED' ? snap.layer : ['GUESSING', 'REVEALING'].includes(snap.state) ? snap.layer - 1 : -1
function leakScan(clients, textByLayer, label) {
  let bad = 0, frames = 0
  for (const c of clients) for (const f of c.states()) {
    frames++
    for (const r of f.reveals) if (r.layer > gate(f.snapshot)) bad++
    if (!f.reveals.length && JSON.stringify(f).includes('authorId')) bad++
    const L = f.snapshot.state === 'COLLECTING' || f.snapshot.state === 'LOCKED' ? -1 : f.snapshot.layer
    for (const [layer, text] of Object.entries(textByLayer)) if (Number(layer) > L && JSON.stringify(f.snapshot).includes(text) && !(f.snapshot.myNotes ?? []).some((n) => n.text === text)) bad++
  }
  rec(`${label}: no author or future note text in any of ${frames} frames across ${clients.length} clients`, bad === 0, { violations: bad })
}
async function mkRoom(base, n, tagName) {
  const c = await api(base, 'POST', '/api/rooms', { body: { recipient: 'Sam', occasion: 'birthday', nickname: 'P0', collectHours: 48 } })
  if (c.status !== 201) throw new Error('create failed ' + c.status + ' ' + c.text)
  const players = [{ name: 'P0', token: c.body.token, id: c.body.snapshot.me.id }]
  for (let i = 1; i < n; i++) {
    const j = await api(base, 'POST', `/api/rooms/${c.body.roomId}/join`, { body: { inviteCode: c.body.inviteCode, nickname: 'P' + i }, idem: `join-${tagName}-${i}-${Date.now()}` })
    if (j.status !== 200) throw new Error('join failed ' + j.text)
    players.push({ name: 'P' + i, token: j.body.token, id: j.body.snapshot.me.id })
  }
  return { room: c.body.roomId, players, host: players[0], truth: new Map() }
}
async function addNote(base, g, p, text) { const r = await api(base, 'POST', `/api/rooms/${g.room}/notes`, { token: p.token, body: { text } }); if (r.status === 201) g.truth.set(text, p.id); return r }
const waitSnap = (c, pred, ms, label) => until(() => c.states().some((f) => pred(f.snapshot)), ms, label)

/** Plays layers until FINALE. guess(layerSnap) decides how guesses are cast. */
async function playLayers(g, clients, { earlyGuess = true, bases = [A], onLayer = async () => {} } = {}) {
  const host = clients[0]
  for (let guard = 0; guard < 200; guard++) {
    const s = host.last().snapshot
    if (s.state === 'FINALE' || host.last().finale) return
    if (s.state === 'GUESSING') {
      const L = s.layer, text = s.note.text, authorId = g.truth.get(text)
      await onLayer(L, text, authorId)
      if (earlyGuess) {
        const guessers = g.players.filter((p) => p.id !== authorId)
        const wrong = (p) => g.players.find((x) => x.id !== authorId && x.id !== p.id)
        await Promise.all(guessers.map((p, i) => api(bases[i % bases.length], 'POST', `/api/rooms/${g.room}/guess`, { token: p.token, body: { layer: L, memberId: i % 2 === 0 ? authorId : wrong(p).id } })))
      }
      await until(() => clients.filter((c) => !c.dead).every((c) => c.revealLayers().has(L)), 90000, `reveal of layer ${L} on all live clients`)
      if (earlyGuess) await api(bases[L % bases.length], 'POST', `/api/rooms/${g.room}/advance`, { token: g.host.token, body: { layer: L } }) // skip the hold
    }
    await sleep(50)
  }
  throw new Error('layers did not finish')
}
function checkAgainstResults(g, clients, res, label) {
  const ok = res.layers.every((l) => l.authorId === g.truth.get(l.text))
  rec(`${label}: every layer graded with the real author`, ok && res.layers.length === new Set(res.layers.map((l) => l.layer)).size, { layers: res.layers.length })
  for (const c of clients) {
    const seen = c.states().flatMap((f) => f.reveals.map((r) => r.layer))
    rec(`${label}: ${c.name} received every layer exactly once`, new Set(seen).size === res.layers.length && seen.length === new Set(seen).size, { got: [...new Set(seen)].sort() })
  }
  const total = Object.values(res.scores).reduce((a, x) => a + x.correct + x.fooled, 0)
  rec(`${label}: scores account for every graded guess`, total === res.layers.reduce((a, l) => a + l.guesses.length, 0), { total })
}
function revealSync(clients, label) {
  const layers = [...clients[0].revealLayers()].sort((a, b) => a - b), spreads = [], earlies = []
  for (const L of layers) {
    const rvf = clients[0].states().find((f) => f.snapshot.layer === L && f.snapshot.state === 'REVEALING')
    const first = clients[0].states()[0]; const off = first.serverNow - first.t // server - local, +/- network latency
    const arr = clients.map((c) => { const f = c.states().find((x) => x.reveals.some((r) => r.layer === L)); return f ? f.t + off : null })
    if (arr.some((a) => a === null) || !rvf) continue
    spreads.push(Math.max(...arr) - Math.min(...arr)); earlies.push(rvf.snapshot.revealAt - Math.min(...arr))
  }
  notes.push({ label, spreadsMs: spreads, earlyByMs: earlies })
  rec(`${label}: reveal reached all ${clients.length} clients within 400 ms of each other on every layer`, spreads.length > 0 && Math.max(...spreads) < 400, { spreadsMs: spreads })
  rec(`${label}: no client got a reveal before revealAt (250 ms clock-estimate tolerance)`, earlies.length > 0 && Math.max(...earlies) < 250, { earlyByMs: earlies })
}
const bootOf = async (base) => (await api(base, 'GET', '/api/health')).body

/* phases ------------------------------------------------------------------------------------------------------- */
async function probe() {
  for (const base of [A, B].filter(Boolean)) {
    const h = await bootOf(base); rec(`health ${base}`, !!h?.ok, { boot: h?.boot?.slice(0, 8), build: h?.build })
    for (const p of ['/api/cas?t=1', '/api/state?room=x', '/api/author?room=x', '/api/cleanup?room=zz-none', '/ws']) {
      const r = await fetch(base + p); rec(`probe route ${p} -> 404 on ${new URL(base).host}`, r.status === 404, { status: r.status })
    }
  }
}

async function main() {
  await probe()
  const g = await mkRoom(A, 4, 'main'); rec('room created, 3 joined (idempotency-keyed)', g.players.length === 4)
  const clients = g.players.map((p) => new Client(p.name, A, g.room, p)); await Promise.all(clients.map((c) => c.connect()))
  await until(() => clients.every((c) => c.states().length >= 1), 15000, 'hello frames')
  rec('4 sockets authenticated and received full state', clients.every((c) => c.states()[0].full && c.states()[0].snapshot.me.id === c.player.id))
  const P1 = g.players[1]
  const par = LOCAL ? [] : await Promise.all(Array.from({ length: 6 }, (_, i) => addNote(A, g, P1, `NOTE-P1-${i}-qz`)))
  if (LOCAL) for (let i = 0; i < 6; i++) par.push(await addNote(A, g, P1, `NOTE-P1-${i}-qz`))
  rec((LOCAL ? '[sequential: emulator] ' : '') + 'real Blobs: 6 parallel notes by one member -> exactly 3 stored (atomic per-member cap)', par.filter((r) => r.status === 201).length === 3 && par.filter((r) => r.status === 409).every((r) => r.body.error === 'note_cap'), par.map((r) => r.status))
  for (const p of [g.host, g.players[2], g.players[3]]) await addNote(A, g, p, `NOTE-${p.name}-0-qz`)
  const idemCalls = [1, 2, 3].map(() => () => api(A, 'POST', `/api/rooms/${g.room}/notes`, { token: g.host.token, body: { text: 'NOTE-IDEM-qz' }, idem: 'note-idem-key-xx' }))
  const idem = []; if (LOCAL) for (const f of idemCalls) idem.push(await f()); else idem.push(...(await Promise.all(idemCalls.map((f) => f()))))
  g.truth.set('NOTE-IDEM-qz', g.host.id)
  rec('retried note with the same Idempotency-Key -> one note', idem.every((r) => r.status === 201 && r.body.noteId === idem[0].body.noteId))
  // race: 5 parallel starts + late notes
  const late = ['P0', 'P2', 'P3'].map((n) => g.players.find((p) => p.name === n))
  const lateSeq = []; if (LOCAL) for (const [i, p] of late.entries()) lateSeq.push(await addNote(A, g, p, `NOTE-LATE-${i}-qz`))
  const race = await Promise.all([...Array.from({ length: 5 }, () => api(A, 'POST', `/api/rooms/${g.room}/start`, { token: g.host.token, body: {} })), ...(LOCAL ? [] : late.map((p, i) => addNote(A, g, p, `NOTE-LATE-${i}-qz`)))])
  if (LOCAL) race.push(...lateSeq)
  rec('parallel starts: no 5xx, at least one 200', race.slice(0, 5).every((r) => [200, 409].includes(r.status)) && race.slice(0, 5).some((r) => r.status === 200), race.slice(0, 5).map((r) => r.status))
  const acked = race.slice(5).filter((r) => r.status === 201).length, closedN = race.slice(5).filter((r) => r.status === 409).length
  notes.push({ lateNotesAcked: acked, lateNotesClosed: closedN })
  await waitSnap(clients[0], (s) => s.state === 'GUESSING', 20000, 'GUESSING')
  const layerCount = clients[0].last().snapshot.layerCount
  // before the race: P1 x3 (cap), host x2 (own + idempotent one), P2, P3 = 7 notes; each late note that was acked must be a layer too
  rec('every acked note is exactly one layer (none lost, none duplicated)', layerCount === 7 + acked, { layerCount, expected: 7 + acked, lateAcked: acked, lateClosed: closedN })
  for (const g2 of race.slice(5)) if (g2.status !== 201) rec('late note refused cleanly', ['closed', 'wrong_state', 'note_cap'].includes(g2.body.error), g2.body)
  let resumed = false
  await playLayers(g, clients, {
    onLayer: async (L, text, authorId) => {
      if (L === 1 && !resumed) { // resume test: drop a client mid-layer, bring it back after the reveal
        resumed = true; const c = clients[2]; c.drop(); await sleep(200)
        setTimeout(async () => { const n = new Client('P2-resumed', A, g.room, g.players[2]); await n.connect(); clients.push(n); clients.resumed = n }, 9000)
      }
      if (L === 2) { // concurrency on real Blobs: 10 parallel duplicate guesses
        const guesser = g.players.find((p) => p.id !== authorId), target = g.players.find((p) => p.id !== authorId && p.id !== guesser.id)
        const dup = LOCAL ? [] : await Promise.all(Array.from({ length: 10 }, () => api(A, 'POST', `/api/rooms/${g.room}/guess`, { token: guesser.token, body: { layer: L, memberId: target.id } })))
        if (!LOCAL) rec('real Blobs: 10 parallel duplicate guesses -> exactly one 200, rest already_guessed', dup.filter((r) => r.status === 200).length === 1 && dup.filter((r) => r.status !== 200).every((r) => r.body.error === 'already_guessed'), dup.map((r) => r.status))
      }
    },
  })
  const live = clients.filter((c) => !c.dead)
  await until(() => live.every((c) => c.last().finale), 30000, 'finale on live clients')
  const res = (await api(A, 'GET', `/api/rooms/${g.room}/results`, { token: g.host.token })).body
  const textByLayer = Object.fromEntries(res.layers.map((l) => [l.layer, l.text]))
  checkAgainstResults(g, live.filter((c) => c !== clients[2]), res, 'main')
  const resumed2 = clients.resumed
  if (resumed2) {
    await until(() => resumed2.states().length >= 1, 15000, 'resumed hello')
    const h = resumed2.states()[0]
    rec('resume: reconnected socket got full state + every layer revealed while away', h.full && new Set(h.reveals.map((r) => r.layer)).size === Math.max(0, gate(h.snapshot) === Infinity ? res.layers.length : gate(h.snapshot) + 1), { upTo: gate(h.snapshot), got: h.reveals.map((r) => r.layer) })
    const union = new Set([...clients[2].revealLayers(), ...resumed2.revealLayers()])
    rec('resume: dropped + resumed socket together saw every layer, no gap', union.size === res.layers.length, [...union])
  }
  leakScan(clients, textByLayer, 'main')
  revealSync(live.filter((c) => c !== clients[2] && c.name !== 'P2-resumed'), 'main')
  notes.push({ layerTexts: res.layers.map((l) => l.text) })
  rec('versions never go backwards on any socket', clients.every((c) => c.states().every((f, i, a) => i === 0 || f.snapshot.v >= a[i - 1].snapshot.v)))
  const ws = await wsAbuse(g, clients)
  void ws
  clients.forEach((c) => c.drop())
}

async function wsAbuse(g) {
  const url = A.replace(/^http/, 'ws') + '/api/ws?room=' + g.room
  const open = (token) => new Promise((res) => { const w = new WebSocket(url), o = { w, closes: [], msgs: [] }; w.onopen = () => { if (token) w.send(JSON.stringify({ type: 'auth', token })); res(o) }; w.onmessage = (e) => o.msgs.push(JSON.parse(String(e.data))); w.onclose = (e) => o.closes.push(e.code) ; w.onerror = () => res(o) })
  const host = g.host.token
  const keep = []; for (let i = 0; i < 5; i++) keep.push(await open(host)); await sleep(1500)
  const sixth = await open(host); await sleep(1500)
  rec('WS cap: 6th connection of one member is closed 4429', sixth.closes.includes(4429), sixth.closes)
  keep.forEach((k) => k.w.close())
  const bad = await open('1.' + 'a'.repeat(32)); await sleep(1500); rec('WS: forged token -> 4401, no state', bad.closes.includes(4401) && !bad.msgs.some((m) => m.type === 'state'), bad.closes)
  const big = await open(null); big.w.send('x'.repeat(3000)); await sleep(1500); rec('WS: oversize frame closes the socket', big.closes.length > 0, big.closes)
  const none = await open(null); await sleep(6500); rec('WS: no auth within 5 s -> 4408', none.closes.includes(4408), none.closes)
  const fl = await open(host); await sleep(800); for (let i = 0; i < 60; i++) fl.w.send('{"type":"ping"}'); await sleep(1500); rec('WS: flood (60 frames at once) -> 4429', fl.closes.includes(4429), fl.closes)
  const mut = await open(host); await sleep(1200); mut.w.send(JSON.stringify({ type: 'start' })); await sleep(800); rec('WS: mutations refused (use_http)', mut.msgs.some((m) => m.error === 'use_http')); mut.w.close()
  const u = new URL(A + '/api/ws?room=' + g.room)
  const status = await new Promise((res) => {
    const rq = (u.protocol === 'https:' ? https : http).request(u, { headers: { upgrade: 'websocket', connection: 'Upgrade', origin: 'https://evil.example', 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==', 'sec-websocket-version': '13' } }, (r) => { r.resume(); res(r.statusCode) })
    rq.on('upgrade', (r) => res('UPGRADED ' + r.statusCode)); rq.on('error', (e) => res('error ' + e.message)); rq.end()
  })
  rec('WS: foreign Origin refused before upgrade (403)', status === 403, status)
  const nr = await fetch(A + '/api/ws?room=' + g.room); rec('WS: plain GET -> 426', nr.status === 426, nr.status)
}

async function iso() {
  const X = await mkRoom(A, 3, 'isoX'), Y = await mkRoom(A, 3, 'isoY')
  for (const p of X.players) await addNote(A, X, p, `NOTE-X-${p.name}-qz`)
  for (const p of Y.players) await addNote(A, Y, p, `NOTE-Y-${p.name}-qz`)
  const cx = X.players.map((p) => new Client('X' + p.name, A, X.room, p)), cy = Y.players.map((p) => new Client('Y' + p.name, A, Y.room, p))
  await Promise.all([...cx, ...cy].map((c) => c.connect())); await until(() => [...cx, ...cy].every((c) => c.states().length >= 1), 15000)
  const cross = new Client('cross', A, Y.room, X.host); await cross.connect(); await until(() => cross.closes.length > 0, 10000, 'cross-room socket closed')
  rec('room X token on room Y socket -> 4401, nothing leaked', cross.closes.some((c) => c.code === 4401) && cross.states().length === 0, cross.closes)
  rec('room X token on room Y over HTTP -> 401 (state + results)', (await api(A, 'GET', `/api/rooms/${Y.room}`, { token: X.host.token })).status === 401 && (await api(A, 'GET', `/api/rooms/${Y.room}/results`, { token: X.host.token })).status === 401)
  const before = cy.map((c) => c.frames.length)
  await api(A, 'POST', `/api/rooms/${X.room}/start`, { token: X.host.token, body: {} })
  await playLayers(X, cx)
  rec('room Y sockets received nothing while room X ran a whole game (keepalive pongs excluded)', cy.every((c, i) => c.frames.slice(before[i]).every((f) => f.type === 'pong')), cy.map((c, i) => c.frames.slice(before[i]).map((f) => f.type)))
  rec('room Y still COLLECTING', (await api(A, 'GET', `/api/rooms/${Y.room}`, { token: Y.host.token })).body.state === 'COLLECTING')
  const resX = (await api(A, 'GET', `/api/rooms/${X.room}/results`, { token: X.host.token })).body
  rec('room X reveals contain only room X notes', resX.layers.every((l) => l.text.startsWith('NOTE-X-')))
  checkAgainstResults(X, cx, resX, 'iso'); leakScan(cx, Object.fromEntries(resX.layers.map((l) => [l.layer, l.text])), 'iso')
  ;[...cx, ...cy].forEach((c) => c.drop())
}

async function two() {
  if (!B) throw new Error('phase two needs a second base URL')
  const bA = await bootOf(A), bB = await bootOf(B)
  rec('two distinct instances (different boot ids)', bA.boot !== bB.boot, { a: bA.boot.slice(0, 8), b: bB.boot.slice(0, 8) })
  const g = await mkRoom(A, 4, 'two'); for (const p of g.players) await addNote(A, g, p, `NOTE-${p.name}-qz`)
  const clients = g.players.map((p, i) => new Client(p.name, i < 2 ? A : B, g.room, p)); await Promise.all(clients.map((c) => c.connect()))
  await until(() => clients.every((c) => c.states().length >= 1), 15000)
  await api(B, 'POST', `/api/rooms/${g.room}/start`, { token: g.host.token, body: {} }) // started on B, observed on A's sockets
  await playLayers(g, clients, { bases: [A, B] })
  await until(() => clients.every((c) => c.last().finale), 30000)
  const rA = (await api(A, 'GET', `/api/rooms/${g.room}/results`, { token: g.host.token })).body, rB = (await api(B, 'GET', `/api/rooms/${g.room}/results`, { token: g.host.token })).body
  rec('both instances serve identical results', JSON.stringify(rA) === JSON.stringify({ ...rB, serverNow: rA.serverNow, v: rA.v }) || JSON.stringify(rA.layers) === JSON.stringify(rB.layers))
  const sA = (await api(A, 'GET', `/api/rooms/${g.room}`, { token: g.host.token })).body, sB = (await api(B, 'GET', `/api/rooms/${g.room}`, { token: g.host.token })).body
  const L = rA.layers.length
  rec(`stale CAS on real Blobs: final v == 3 + 3*${L}: every transition committed exactly once across two live instances`, sA.v === 3 + 3 * L && sB.v === sA.v, { vA: sA.v, vB: sB.v, expected: 3 + 3 * L })
  checkAgainstResults(g, clients, rA, 'two'); leakScan(clients, Object.fromEntries(rA.layers.map((l) => [l.layer, l.text])), 'two'); revealSync(clients, 'two')
  clients.forEach((c) => c.drop())
}

async function restart() {
  const g = await mkRoom(A, 3, 'restart'); for (const p of g.players) await addNote(A, g, p, `NOTE-${p.name}-qz`)
  const clients = g.players.map((p) => new Client(p.name, A, g.room, p, { reconnect: true })); await Promise.all(clients.map((c) => c.connect()))
  await until(() => clients.every((c) => c.states().length >= 1), 15000)
  const boots = []; const first = await bootOf(A); boots.push({ t: Date.now(), boot: first.boot, build: first.build })
  const poll = setInterval(async () => { try { const h = await bootOf(A); if (h?.boot && h.boot !== boots.at(-1).boot) { boots.push({ t: Date.now(), boot: h.boot, build: h.build }); setTimeout(() => clients.forEach((c) => { try { c.ws.close(1000, 'client-drop') } catch { /* gone */ } }), 1500) } } catch { /* mid-switch */ } }, 1500)
  await api(A, 'POST', `/api/rooms/${g.room}/start`, { token: g.host.token, body: {} })
  console.log('RESTART_READY game started at', new Date().toISOString(), '- deploy a changed BUILD to this alias now')
  // default timers, nobody guesses: 3 layers x (45 s + 5 s + 8 s)
  try { await until(() => clients.every((c) => c.last()?.finale), 8 * 60000, 'finale (survives a redeploy)') } catch (e) {
    const rest = (await api(A, 'GET', `/api/rooms/${g.room}`, { token: g.host.token })).body
    notes.push({ timeout: true, room: g.room, restState: { v: rest.v, state: rest.state, layer: rest.layer }, boots, clients: clients.map((c) => ({ closes: c.closes, frames: c.frames.length, lastV: c.last()?.snapshot?.v, lastState: c.last()?.snapshot?.state, lastFinale: !!c.last()?.finale })) })
    throw e
  }
  clearInterval(poll)
  const res = (await api(A, 'GET', `/api/rooms/${g.room}/results`, { token: g.host.token })).body
  rec('instance replaced during the game (boot id changed)', boots.length > 1, boots.map((b) => ({ boot: b.boot.slice(0, 8), build: b.build })))
  const reconnects = clients.map((c) => c.closes.length)
  rec('sockets were cut and reconnected on their own', reconnects.some((n) => n > 0), reconnects)
  checkAgainstResults(g, clients, res, 'restart'); leakScan(clients, Object.fromEntries(res.layers.map((l) => [l.layer, l.text])), 'restart')
  rec('versions never go backwards across the instance switch', clients.every((c) => c.states().every((f, i, a) => i === 0 || f.snapshot.v >= a[i - 1].snapshot.v)))
  notes.push({ boots, closes: clients.map((c) => c.closes) })
  clients.forEach((c) => c.drop())
}

async function caps() {
  let created = 0, limited = null
  for (let i = 0; i < 8 && !limited; i++) {
    const r = await api(A, 'POST', '/api/rooms', { body: { recipient: 'S', occasion: 'other', nickname: 'H' } })
    if (r.status === 201) created++; else limited = r
  }
  rec('per-IP room creation limit answers 429 with retryAfterMs', !!limited && limited.status === 429 && limited.body.retryAfterMs > 0, { createdBeforeLimit: created, status: limited?.status, retryAfterMs: limited?.body?.retryAfterMs })
}

const PH = { main, iso, two, restart, caps, probe }
try { await PH[phase]() } catch (e) { rec('phase ' + phase + ' completed without exception', false, String(e.message ?? e)) }
const out = `evidence/g2-remote-${phase}-${tag}.json`
writeFileSync(out, JSON.stringify({ phase, A, B, at: new Date().toISOString(), results, notes }, null, 2))
console.log(results.every((r) => r.pass) ? 'ALL PASS' : 'SOME FAIL', '->', out)
process.exit(results.every((r) => r.pass) ? 0 : 1)
