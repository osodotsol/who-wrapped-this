// Usage: node scripts/smoke.mjs <baseUrl> <phase: main|persist> [room]
import { writeFileSync } from 'node:fs'
const base = process.argv[2].replace(/\/$/, '')
const phase = process.argv[3] ?? 'main'
const room = process.argv[4] ?? 'smoke-' + new Date().toISOString().slice(0, 10)
const ws0 = base.replace(/^http/, 'ws') + '/ws?room=' + room
const results = []
const rec = (name, pass, detail) => { results.push({ name, pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, JSON.stringify(detail)) }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))
const get = async (p) => { const r = await fetch(base + p); return { status: r.status, body: await r.json().catch(() => null) } }

function client(name) {
  const c = { name, inbox: [], ws: null }
  c.connect = () => new Promise((res, rej) => {
    c.ws = new WebSocket(ws0); c.inbox = []
    c.ws.onmessage = (e) => c.inbox.push({ t: Date.now(), ...JSON.parse(e.data) })
    c.ws.onopen = () => res(); c.ws.onerror = (e) => rej(new Error('ws error'))
  })
  c.send = (o) => c.ws.send(JSON.stringify(o))
  c.wait = async (pred, ms = 8000) => { const end = Date.now() + ms; while (Date.now() < end) { const f = c.inbox.find(pred); if (f) return f; await sleep(50) } return null }
  return c
}

const health0 = await get('/api/health')
rec('health reachable', health0.status === 200, health0.body)

if (phase === 'main') {
  await get('/api/cleanup?room=' + room)
  const cas = await get('/api/cas?t=' + Date.now())
  const b = cas.body
  rec('blob onlyIfNew: 1st write succeeds, 2nd rejected', b.firstNew === true && b.secondNew === false, b)
  rec('blob onlyIfMatch: fresh etag ok, stale etag rejected, bogus on missing rejected', b.matchFresh === true && b.matchStale === false && b.matchOnMissing === false && b.final?.v === 3, b)

  const A = client('A'), B = client('B'), C = client('C')
  await Promise.all([A.connect(), B.connect(), C.connect()])
  const helloA = await A.wait((m) => m.type === 'hello')
  rec('3 clients connect over WebSocket, receive hello', !!helloA && !!(await B.wait((m) => m.type === 'hello')) && !!(await C.wait((m) => m.type === 'hello')), { boot: helloA?.boot })

  A.send({ type: 'post', text: 'secret-from-alice', author: 'ALICE_SECRET' })
  B.send({ type: 'post', text: 'secret-from-bob', author: 'BOB_SECRET' })
  await sleep(2500)
  const seen = [A, B, C].map((c) => c.inbox.filter((m) => m.type === 'msg').length)
  rec('multi-client broadcast: all clients got both messages', seen.every((n) => n === 2), seen)
  const leak = JSON.stringify([A.inbox, B.inbox, C.inbox]).match(/ALICE_SECRET|BOB_SECRET/)
  rec('hidden author: no author in any WS traffic pre-reveal', !leak, { leak: leak?.[0] ?? null })
  const st = await get('/api/state?room=' + room)
  rec('hidden author: HTTP state has no author', !/ALICE_SECRET|BOB_SECRET/.test(JSON.stringify(st.body)) && st.body.msgs.length === 2, st.body)
  const early = await get('/api/author?room=' + room)
  rec('hidden author: /api/author refused (403) pre-reveal', early.status === 403, early)

  // synchronized reveal
  C.send({ type: 'reveal' }); await sleep(100); A.send({ type: 'reveal' })
  const ra = await A.wait((m) => m.type === 'reveal'), rb = await B.wait((m) => m.type === 'reveal'), rc = await C.wait((m) => m.type === 'reveal')
  rec('synchronized reveal: all clients receive identical reveal time (double-trigger idempotent)', ra && rb && rc && ra.at === rb.at && rb.at === rc.at, { at: ra?.at, serverNow: ra?.serverNow })
  const mid = await get('/api/author?room=' + room)
  rec('hidden author: still refused before reveal time elapses', mid.status === 403 || (Date.now() >= ra.at), mid.status)
  await sleep(Math.max(0, ra.at - Date.now()) + 1500)
  const late = await get('/api/author?room=' + room)
  rec('authors available after reveal time', late.status === 200 && Object.values(late.body).sort().join() === 'ALICE_SECRET,BOB_SECRET', late.body)

  // disconnect / reconnect / state recovery
  B.ws.close(); await sleep(300)
  A.send({ type: 'post', text: 'while-B-offline', author: 'CAROL' })
  await sleep(800)
  await B.connect()
  const hb = await B.wait((m) => m.type === 'hello')
  rec('reconnect: B recovers full state incl. message sent while offline + reveal time', hb?.state.msgs.length === 3 && hb.state.revealAt === ra.at, { msgs: hb?.state.msgs.length, revealAt: hb?.state.revealAt })
  A.ws.close(); B.ws.close(); C.ws.close()
  writeFileSync('evidence/smoke-main.json', JSON.stringify({ base, room, at: new Date().toISOString(), results }, null, 2))
} else {
  const st = await get('/api/state?room=' + room)
  const prev = JSON.parse((await import('node:fs')).readFileSync('evidence/smoke-main.json', 'utf8'))
  const prevBoot = prev.results.find((r) => r.name.startsWith('3 clients')).detail.boot
  rec('instance restarted (boot id changed since main phase)', health0.body.boot !== prevBoot, { before: prevBoot, now: health0.body.boot, uptimeMs: health0.body.uptimeMs })
  rec('persistence: blob state survived restart (3 msgs + reveal)', st.body.msgs.length === 3 && !!st.body.revealAt, st.body)
  writeFileSync('evidence/smoke-persist.json', JSON.stringify({ base, room, at: new Date().toISOString(), results }, null, 2))
}
console.log(results.every((r) => r.pass) ? 'ALL PASS' : 'SOME FAIL')
