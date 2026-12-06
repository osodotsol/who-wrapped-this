// M3 client logic: server-clock estimate, version gating (equal versions!), heartbeat/reconnect, session recovery, palette contrast.
import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { Clock } from '../../src/core/clock.ts'
import { Feed, sceneKey } from '../../src/core/feed.ts'
import { Connection, TIMING, type Deps, type WsLike, type Status } from '../../src/core/conn.ts'
import { dropSession, listSessions, loadSession, saveSession } from '../../src/core/session.ts'
import { span } from '../../src/ui/dom.ts'
import type { Frame, Reveal, Session, Snap } from '../../src/core/types.ts'

const snap = (o: Partial<Snap> = {}): Snap => ({
  v: 1, serverNow: 1000, state: 'COLLECTING', recipient: 'Sam', occasion: 'birthday', me: { id: 'm1', nickname: 'A', role: 'host' },
  members: [{ id: 'm1', nickname: 'A', host: true }], counts: { members: 1, notes: 0 }, collectUntil: 9e12, layer: 0, layerCount: 0,
  guessUntil: null, revealAt: null, holdUntil: null, note: null, iAmAuthor: false, progress: null, myGuess: null, myNotes: [], ...o,
})
const rev = (layer: number, authorId = 'a', guesses: Reveal['guesses'] = []): Reveal => ({ layer, noteId: 'n' + layer, text: 't' + layer, authorId, guesses })

/* ── AT-CLK-1: the countdown uses the server clock, not the device clock ── */
test('AT-CLK-1 a device clock 800 ms fast or slow still lands the server time within the round-trip error', () => {
  for (const skew of [800, -800, 5000]) {
    let local = 100_000
    const c = new Clock(() => local)
    const server = (t: number) => t - skew // server time at local time t
    // a 120 ms round trip, server stamps the response half way
    c.observe(server(100_060), 100_000, 100_120); local = 100_120
    assert.ok(Math.abs(c.now() - server(100_120)) <= 60, `skew ${skew}: off by ${c.now() - server(100_120)}`)
    local += 10_000
    assert.ok(Math.abs(c.now() - server(local)) <= 60)
  }
})
test('AT-CLK-1 the lowest round trip wins, and a slow sample cannot degrade a good estimate', () => {
  let local = 0
  const c = new Clock(() => local)
  c.observe(1000 + 10, 1000, 1020) // rtt 20, offset ~0
  const good = c.offset
  c.observe(9999, 2000, 2900) // rtt 900: ignored
  assert.equal(c.offset, good)
  c.observe(70_000, 60_000, 69_000) // 60 s later any sample may refresh
  assert.notEqual(c.offset, good)
})
test('AT-CLK-1 a pushed frame is only a coarse estimate that a real round trip replaces', () => {
  let local = 5000
  const c = new Clock(() => local)
  c.observeFrame(5100, 5000)
  c.observe(5050, 6000, 6040) // real rtt 40
  assert.ok(Math.abs(c.offset - (5050 + 20 - 6040)) < 1)
})

/* ── AT-VER-1: version gating ── */
test('AT-VER-1 an equal version with a newer serverNow is applied (guess/note counts do not bump v)', () => {
  const f = new Feed()
  assert.ok(f.offer(snap({ v: 5, serverNow: 1000, progress: { guessed: 1, eligible: 3 } })))
  assert.ok(f.offer(snap({ v: 5, serverNow: 1500, progress: { guessed: 2, eligible: 3 } })), 'equal v, newer: must apply')
  assert.equal(f.snap!.progress!.guessed, 2)
  assert.ok(!f.offer(snap({ v: 5, serverNow: 1200, progress: { guessed: 1, eligible: 3 } })), 'equal v, older (stale HTTP reply): must not regress progress')
  assert.equal(f.snap!.progress!.guessed, 2)
  assert.ok(!f.offer(snap({ v: 4, serverNow: 9999 })), 'lower v never applies, whatever its clock')
  assert.ok(f.offer(snap({ v: 6, serverNow: 100 })), 'higher v always applies')
})
test('AT-VER-1 reveals merge idempotently even when the snapshot is rejected', () => {
  const f = new Feed()
  const l0 = rev(0, 'x', [{ memberId: 'y', guessedId: 'x', correct: true }])
  f.offer(snap({ v: 9, serverNow: 5 }), [l0])
  f.offer(snap({ v: 3, serverNow: 1 }), [l0, rev(1, 'y')]) // stale snapshot, fresh layer 1 (layers are immutable once released, so a resend is identical)
  assert.equal(f.snap!.v, 9)
  assert.equal(f.reveals.size, 2)
})
test('AT-KS-2 a note mood is remembered while its layer is live, for the keepsake', () => {
  const f = new Feed()
  f.offer(snap({ v: 3, state: 'GUESSING', layer: 1, note: { id: 'n', text: 't', mood: '💛' } }))
  f.offer(snap({ v: 4, state: 'COLLECTING', note: null }))
  assert.equal(f.moods.get(1), '💛')
})
test('sceneKey maps each server state to one screen and layer changes switch scene', () => {
  assert.equal(sceneKey(snap({ state: 'COLLECTING' })), 'collect')
  assert.equal(sceneKey(snap({ state: 'LOCKED' })), 'locked')
  assert.equal(sceneKey(snap({ state: 'GUESSING', layer: 2 })), 'guess:2')
  assert.equal(sceneKey(snap({ state: 'REVEALING', layer: 2 })), 'reveal:2')
  assert.equal(sceneKey(snap({ state: 'REVEALED', layer: 2 })), 'revealed:2')
  assert.equal(sceneKey(snap({ state: 'FINALE' })), 'finale')
  assert.equal(sceneKey(snap({ state: 'EXPIRED' })), 'gone')
})

/* ── AT-CONN-1: heartbeat, watchdog, backoff, terminal codes, HTTP fallback (deterministic virtual time) ── */
class Sim {
  t = 0
  private id = 0
  private q = new Map<number, { at: number; f: () => void; every?: number }>()
  sockets: FakeWs[] = []
  deps: Deps = {
    open: () => { const s = new FakeWs(); this.sockets.push(s); return s },
    now: () => this.t, random: () => 0.5,
    setTimeout: (f, ms) => { const i = ++this.id; this.q.set(i, { at: this.t + ms, f }); return i },
    clearTimeout: (h) => { this.q.delete(h as number) },
    setInterval: (f, ms) => { const i = ++this.id; this.q.set(i, { at: this.t + ms, f, every: ms }); return i },
    clearInterval: (h) => { this.q.delete(h as number) },
  }
  advance(ms: number) {
    const end = this.t + ms
    for (;;) {
      let next: [number, { at: number; f: () => void; every?: number }] | null = null
      for (const e of this.q) if (e[1].at <= end && (!next || e[1].at < next[1].at)) next = e
      if (!next) break
      const [id, e] = next
      this.t = e.at
      if (e.every) e.at += e.every; else this.q.delete(id)
      e.f()
    }
    this.t = end
  }
}
class FakeWs implements WsLike {
  sent: any[] = []
  closed: { code?: number; reason?: string } | null = null
  onopen: WsLike['onopen'] = null; onmessage: WsLike['onmessage'] = null; onclose: WsLike['onclose'] = null; onerror: WsLike['onerror'] = null
  send(d: string) { this.sent.push(JSON.parse(d)) }
  close(code?: number, reason?: string) { this.closed = { ...(code !== undefined ? { code } : {}), ...(reason !== undefined ? { reason } : {}) } }
  open() { this.onopen?.() }
  push(o: unknown) { this.onmessage?.({ data: JSON.stringify(o) }) }
  drop(code = 1006) { this.onclose?.({ code }) }
  count(type: string) { return this.sent.filter((m) => m.type === type).length }
}
const frame = (v = 1): Frame => ({ type: 'state', full: true, snapshot: snap({ v }), reveals: [], scores: {}, finale: false, serverNow: 1 })
function rig(opts: { want?: () => boolean } = {}) {
  const sim = new Sim()
  const log = { frames: 0, status: [] as Status[], terminal: [] as number[], polls: 0, pongs: 0 }
  const c = new Connection({
    url: 'ws://x/api/ws?room=r', token: 'tok',
    onFrame: () => { log.frames++ }, onStatus: (s) => log.status.push(s), onTerminal: (code) => log.terminal.push(code),
    onPong: () => { log.pongs++ }, poll: async () => { log.polls++ }, wantSync: opts.want ?? (() => true), deps: sim.deps,
  })
  return { sim, c, log }
}
test('AT-CONN-1 authenticates first, goes Live on the first state frame, pings every 25 s and syncs every 3 s when wanted', () => {
  const { sim, c, log } = rig()
  c.start(); const ws = sim.sockets[0]!; ws.open()
  assert.deepEqual(ws.sent[0], { type: 'auth', token: 'tok' })
  assert.deepEqual(log.status, [], 'starts as Reconnecting (the initial badge), no event needed')
  assert.equal(c.status, 'reconnecting')
  ws.push(frame()); assert.deepEqual(log.status, ['live']); assert.equal(log.frames, 1)
  sim.advance(30_000)
  assert.equal(ws.count('ping'), 1)
  assert.equal(ws.count('sync'), 10)
  ws.push({ type: 'pong', serverNow: 5 }); assert.equal(log.pongs, 1)
  c.stop()
})
test('AT-CONN-1 no sync traffic when the screen does not need it (REVEALED/FINALE)', () => {
  const { sim, c } = rig({ want: () => false })
  c.start(); const ws = sim.sockets[0]!; ws.open(); ws.push(frame())
  sim.advance(20_000)
  assert.equal(ws.count('sync'), 0)
  c.stop()
})
test('AT-CONN-1 a socket that goes silent is declared dead after 45 s and replaced', () => {
  const { sim, c, log } = rig()
  c.start(); const ws = sim.sockets[0]!; ws.open(); ws.push(frame())
  sim.advance(TIMING.staleMs - 1000)
  assert.equal(ws.closed, null)
  sim.advance(8000)
  assert.deepEqual(ws.closed, { code: 4000, reason: 'stale' })
  ws.drop(4000)
  assert.equal(log.status.at(-1), 'reconnecting')
  sim.advance(1000); assert.equal(sim.sockets.length, 2, 'a new socket was opened')
  c.stop()
})
test('AT-CONN-1 backoff grows 0.4 s → 10 s with jitter, then resets after a successful hello', () => {
  const { sim, c } = rig()
  c.start()
  const waits: number[] = []
  for (let i = 0; i < 8; i++) {
    const ws = sim.sockets.at(-1)!; ws.open(); const before = sim.sockets.length; const t0 = sim.t
    ws.drop(1006)
    while (sim.sockets.length === before) sim.advance(50)
    waits.push(sim.t - t0)
  }
  assert.ok(waits[0]! >= 300 && waits[0]! <= 500, 'first retry ~400 ms: ' + waits[0])
  assert.ok(waits[1]! > waits[0]! && waits[3]! > waits[1]!, 'grows: ' + waits.join())
  assert.ok(waits[7]! <= 12_500 && waits[7]! >= 7_000, 'capped near 10 s: ' + waits[7])
  const ws = sim.sockets.at(-1)!; ws.open(); ws.push(frame()) // live again
  const before = sim.sockets.length; const t0 = sim.t; ws.drop(1006)
  while (sim.sockets.length === before) sim.advance(50)
  assert.ok(sim.t - t0 <= 500, 'reset after a hello')
  c.stop()
})
test('AT-CONN-1 refusals the server means (bad token, no room, expired, flooded) are terminal: no reconnect storm', () => {
  for (const code of [4401, 4404, 4410, 4429, 4400, 1009]) {
    const { sim, c, log } = rig()
    c.start(); sim.sockets[0]!.open(); sim.sockets[0]!.drop(code)
    sim.advance(60_000)
    assert.deepEqual(log.terminal, [code]); assert.equal(sim.sockets.length, 1, `code ${code} must not reconnect`)
    c.stop()
  }
  for (const code of [1000, 1001, 1006, 1012, 4408, 4000]) { // restarts, idle and network loss: reconnect
    const { sim, c, log } = rig()
    c.start(); sim.sockets[0]!.open(); sim.sockets[0]!.drop(code)
    sim.advance(2000)
    assert.deepEqual(log.terminal, []); assert.equal(sim.sockets.length, 2, `code ${code} must reconnect`)
    c.stop()
  }
})
test('AT-CONN-1 while the socket is down the HTTP fallback polls every 3 s, and stops once Live', () => {
  const { sim, c, log } = rig()
  c.start(); sim.sockets[0]!.open()
  sim.advance(9_100)
  assert.equal(log.polls, 3)
  sim.sockets[0]!.push(frame()); const n = log.polls
  sim.advance(10_000)
  assert.equal(log.polls, n, 'no polling while the socket is healthy')
  sim.sockets[0]!.drop(1006); sim.advance(3_100)
  assert.ok(log.polls > n, 'polling resumes while reconnecting')
  c.stop()
})
test('AT-CONN-1 sync() uses the socket when Live and HTTP otherwise; stop() ends everything', () => {
  const { sim, c, log } = rig()
  c.start(); sim.sockets[0]!.open(); c.sync(); assert.equal(log.polls, 1, 'not Live yet: HTTP')
  sim.sockets[0]!.push(frame()); c.sync(); assert.equal(sim.sockets[0]!.count('sync') > 0, true)
  c.stop(); sim.sockets[0]!.drop(1006); sim.advance(60_000)
  assert.equal(sim.sockets.length, 1, 'no reconnect after stop()')
})
test('AT-CONN-1 the Offline badge sticks until the browser says it is back', () => {
  const { sim, c, log } = rig()
  c.start(); sim.sockets[0]!.open(); sim.sockets[0]!.push(frame())
  c.setOffline(true); assert.equal(log.status.at(-1), 'offline')
  c.setOffline(false); assert.equal(log.status.at(-1), 'live')
  c.stop()
})

/* ── AT-REC-1: session persistence for reload recovery ── */
test('AT-REC-1 sessions survive without localStorage (private mode) and list newest first', () => {
  const s = (room: string, at: number): Session => ({ room, token: '1.abc', nick: 'N', role: 'member', recipient: true, invite: 'inv', idem: 'k', title: 'Sam', forName: 'Sam', savedAt: at })
  saveSession(s('r1', 1)); saveSession(s('r2', 2))
  assert.equal(loadSession('r1')!.recipient, true)
  assert.deepEqual(listSessions().map((x) => x.room), ['r2', 'r1'])
  dropSession('r1'); assert.equal(loadSession('r1'), null)
  assert.equal(loadSession('missing'), null)
  dropSession('r2')
})
test('span() formats countdowns people can read', () => {
  assert.equal(span(47 * 3600_000 + 12 * 60_000), '47h 12m')
  assert.equal(span(5 * 60_000 + 3_000), '5m 03s')
  assert.equal(span(12_000), '12s')
  assert.equal(span(-5), '0s')
  assert.equal(span(3 * 86400_000), '3 days 0h')
})

/* ── AT-A11Y-1: palette contrast (WCAG AA) asserted from the real CSS tokens ── */
const css = readFileSync(new URL('../../src/styles.css', import.meta.url), 'utf8')
const tokens = (block: string) => Object.fromEntries([...block.matchAll(/--([a-z0-9-]+):\s*(#[0-9a-fA-F]{6})/g)].map((m) => [m[1]!, m[2]!]))
const light = tokens(css.slice(css.indexOf(':root'), css.indexOf('@media (prefers-color-scheme: dark)')))
const darkBlock = css.slice(css.indexOf('@media (prefers-color-scheme: dark) {'), css.indexOf('*, *::before'))
const dark = { ...light, ...tokens(darkBlock) }
const lum = (hex: string) => { const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)); return 0.2126 * r! + 0.7152 * g! + 0.0722 * b! }
const ratio = (a: string, b: string) => { const [x, y] = [lum(a), lum(b)].sort((p, q) => q - p); return (x! + 0.05) / (y! + 0.05) }
test('AT-A11Y-1 text pairs meet AA 4.5:1 in light and dark; large display type meets 3:1', () => {
  const normal: [string, string][] = [['ink', 'cream'], ['muted', 'cream'], ['ink', 'cream-2'], ['muted', 'cream-2'], ['paper-ink', 'paper'], ['btn-ink', 'btn'], ['stamp', 'paper'], ['focus', 'cream']]
  for (const [name, t] of [['light', light], ['dark', dark]] as const) for (const [fg, bg] of normal) {
    if (name === 'dark' && fg === 'stamp') continue // stamp ink sits on the (light) paper in both schemes
    assert.ok(ratio(t[fg]!, t[bg]!) >= 4.5, `${name}: ${fg} on ${bg} = ${ratio(t[fg]!, t[bg]!).toFixed(2)}`)
  }
  for (const [name, t] of [['light', light], ['dark', dark]] as const) assert.ok(ratio(t.red!, t.cream!) >= 3, `${name}: display red on cream = ${ratio(t.red!, t.cream!).toFixed(2)}`)
  assert.ok(ratio(light.warn!, light.cream!) >= 4.5 && ratio(dark.warn!, dark.cream!) >= 4.5, 'error text')
})
test('AT-A11Y-1 the page ships a strict CSP with no inline script or style and no external origins', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const m = /Content-Security-Policy" content="([^"]+)"/.exec(html)!
  assert.ok(m, 'CSP meta present')
  assert.ok(/script-src 'self'(;|$)/.test(m[1]!) && /style-src 'self'(;|$)/.test(m[1]!) && !/unsafe-inline|unsafe-eval/.test(m[1]!))
  assert.ok(!/https?:\/\/(?!www\.w3\.org)/.test(html.replace(/xmlns='[^']+'/g, '')), 'no external URLs in index.html')
  assert.ok(!/<script(?![^>]*src=)[^>]*>/.test(html) && !/ style="/.test(html), 'no inline script or style attribute')
})
test('AT-HDR-1 public/_headers sends the meta CSP plus frame-ancestors, nosniff, no-referrer, X-Frame-Options', () => {
  const html = readFileSync(new URL('../../index.html', import.meta.url), 'utf8')
  const meta = /Content-Security-Policy" content="([^"]+)"/.exec(html)![1]!
  const h = readFileSync(new URL('../../public/_headers', import.meta.url), 'utf8')
  const csp = /Content-Security-Policy: (.+)/.exec(h)![1]!.trim()
  assert.equal(csp, `${meta}; frame-ancestors 'none'`, 'header CSP = meta CSP + frame-ancestors (no drift)')
  assert.match(h, /X-Content-Type-Options: nosniff/); assert.match(h, /Referrer-Policy: no-referrer/); assert.match(h, /X-Frame-Options: DENY/)
  assert.ok(!/unsafe-inline|unsafe-eval/.test(h) && /^\/\*/.test(h))
})
