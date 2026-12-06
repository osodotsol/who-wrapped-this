// M4 remote checks against a deployed draft. Usage: node scripts/m4-remote-checks.mjs <pong|ratelimit> <baseUrl>
//  pong      one room, one idle socket pinging for ~32 s: the only frames after the opening state must be {type:'pong'} (explains the
//            g2-remote iso "received nothing" count, which counted keepalive replies). Costs 1 of the 5/hour per-IP room creations.
//  ratelimit run AFTER the allowance is spent: creating a room answers 429 + retryAfterMs and creates nothing; the demo screen shows the human message.
import { writeFileSync } from 'node:fs'
import { launch, sleep } from './cdp.mjs'

const [mode, BASE] = [process.argv[2], (process.argv[3] ?? '').replace(/\/$/, '')]
const results = []
const rec = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 300)) }
const api = async (method, path, { token, body } = {}) => {
  const r = await fetch(BASE + path, { method, headers: { ...(token ? { authorization: 'Bearer ' + token } : {}), ...(body ? { 'content-type': 'application/json' } : {}) }, body: body ? JSON.stringify(body) : undefined })
  const t = await r.text(); let j = null; try { j = JSON.parse(t) } catch { /* text */ } return { status: r.status, body: j, text: t }
}
const NEW = { recipient: 'Sam', occasion: 'birthday', nickname: 'P0', collectHours: 1 }

if (mode === 'pong') {
  const c = await api('POST', '/api/rooms', { body: NEW })
  if (c.status !== 201) { console.log('create failed', c.status, c.text.slice(0, 120)); process.exit(1) }
  const frames = []
  const ws = new WebSocket(BASE.replace(/^http/, 'ws') + '/api/ws?room=' + c.body.roomId)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('ws')) })
  ws.onmessage = (e) => { const f = JSON.parse(String(e.data)); frames.push({ t: Date.now(), type: f.type }) }
  ws.send(JSON.stringify({ type: 'auth', token: c.body.token }))
  const T0 = Date.now(); const pinger = setInterval(() => ws.send('{"type":"ping"}'), 10000)
  await sleep(32000); clearInterval(pinger); ws.close()
  const types = frames.map((f) => f.type), later = frames.filter((f) => f.t - T0 > 3000)
  rec('idle collecting room: after the opening state the only frames are keepalive pongs (no state/author frames)', types[0] === 'state' && later.length >= 2 && later.every((f) => f.type === 'pong'), types)
  await api('DELETE', `/api/rooms/${c.body.roomId}`, { token: c.body.token })
} else if (mode === 'ratelimit') {
  const r = await api('POST', '/api/rooms', { body: NEW })
  rec('create past the per-IP hourly allowance answers 429 with retryAfterMs and no room', r.status === 429 && typeof r.body?.retryAfterMs === 'number' && !r.body?.roomId, { status: r.status, retryAfterMs: r.body?.retryAfterMs })
  const b = await launch({ port: 9800 + Math.floor(Math.random() * 100) })
  try {
    const p = await b.newPage({ width: 360, height: 640, mobile: true, scale: 1 })
    await p.goto(BASE + '/#/demo'); await p.waitFor('document.querySelector("[data-t=demo-go]")')
    await p.click('[data-t=demo-go]'); await p.waitFor('document.querySelector(".err")?.textContent.length>0', 20000)
    const msg = await p.text('.err')
    rec('the demo shows a human message with minutes to wait, stays on the intro, button usable again', /hourly allowance/.test(msg) && /\d+ min/.test(msg) && await p.eval('!document.querySelector("[data-t=demo-go]").disabled'), msg)
    rec('no console errors from the 429 path', p.logs.filter((l) => !/429|Failed to load resource/i.test(l.text)).length === 0, p.logs.slice(0, 3))
  } finally { await b.close() }
} else { console.log('usage: pong|ratelimit <base>'); process.exit(2) }
const pass = results.filter((r) => r.pass).length
writeFileSync(`evidence/m4-remote-${mode}-${process.env.TAG ?? 'draft3'}.json`, JSON.stringify({ at: new Date().toISOString(), base: BASE, mode, pass, total: results.length, results }, null, 1))
process.exit(pass === results.length ? 0 : 1)
