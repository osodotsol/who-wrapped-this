import type { Frame } from './types.ts'

export type Status = 'live' | 'reconnecting' | 'offline'
export interface WsLike {
  readyState?: number
  send(d: string): void
  close(code?: number, reason?: string): void
  onopen: ((e?: unknown) => void) | null
  onmessage: ((e: { data: unknown }) => void) | null
  onclose: ((e: { code: number; reason?: string }) => void) | null
  onerror: ((e?: unknown) => void) | null
}
export interface Deps {
  open(url: string): WsLike
  now(): number
  random(): number
  setTimeout(f: () => void, ms: number): unknown
  clearTimeout(h: unknown): void
  setInterval(f: () => void, ms: number): unknown
  clearInterval(h: unknown): void
}
export interface ConnOpts {
  url: string
  token: string
  onFrame(f: Frame): void
  onStatus(s: Status): void
  /** The server refused for good (bad token, no room, expired, flood). Reconnecting would not help. */
  onTerminal(code: number, reason: string): void
  onPong(serverNow: number, sentAt: number, recvAt: number): void
  /** HTTP fallback while the socket is down. */
  poll(): Promise<void>
  /** Should the socket ask for fresh snapshots (note/guess counts do not bump `v`, so they are never pushed)? */
  wantSync(): boolean
  deps?: Partial<Deps>
}
export const TERMINAL = new Set([4400, 4401, 4404, 4410, 4429, 1009])
export const TIMING = { pingMs: 25_000, syncMs: 3_000, pollMs: 3_000, staleMs: 45_000, backoff: [400, 800, 1600, 3200, 6000, 10_000] }

const real = (): Deps => ({
  open: (u) => new WebSocket(u) as unknown as WsLike,
  now: () => Date.now(), random: () => Math.random(),
  setTimeout: (f, ms) => setTimeout(f, ms), clearTimeout: (h) => clearTimeout(h as number),
  setInterval: (f, ms) => setInterval(f, ms), clearInterval: (h) => clearInterval(h as number),
})

/** Authenticated read-only subscription with heartbeat, stale-socket watchdog, backoff reconnect and an HTTP fallback. */
export class Connection {
  private d: Deps
  private ws: WsLike | null = null
  private tries = 0
  private stopped = true
  private live = false
  private lastRx = 0
  private pingAt = 0
  private timers: unknown[] = []
  private retry: unknown = null
  private pollT: unknown = null
  status: Status = 'reconnecting'

  private o: ConnOpts
  constructor(o: ConnOpts) { this.o = o; this.d = { ...real(), ...o.deps } }

  start() { if (!this.stopped) return; this.stopped = false; this.connect() }
  stop() {
    this.stopped = true
    this.clearTimers()
    if (this.retry) this.d.clearTimeout(this.retry)
    if (this.pollT) this.d.clearInterval(this.pollT)
    this.retry = this.pollT = null
    const w = this.ws; this.ws = null
    if (w) { w.onclose = w.onmessage = w.onerror = w.onopen = null; try { w.close(1000, 'bye') } catch { /* gone */ } }
  }
  /** Ask for a fresh snapshot now (after a local mutation, on tab focus). */
  sync() {
    if (this.live && this.ws) this.raw({ type: 'sync' })
    else void this.o.poll().catch(() => {})
  }
  setOffline(off: boolean) { if (off) this.set('offline'); else if (this.status === 'offline') this.set(this.live ? 'live' : 'reconnecting') }

  private set(s: Status) { if (this.status !== s) { this.status = s; this.o.onStatus(s) } }
  private raw(m: unknown) { const w = this.ws; if (!w || (w.readyState !== undefined && w.readyState !== 1)) return; try { w.send(JSON.stringify(m)) } catch { /* closing */ } }
  private clearTimers() { for (const t of this.timers) this.d.clearInterval(t); this.timers = [] }

  private connect() {
    if (this.stopped) return
    this.live = false
    if (this.status !== 'offline') this.set('reconnecting')
    this.startPolling()
    let ws: WsLike
    try { ws = this.d.open(this.o.url) } catch { return this.scheduleRetry() }
    this.ws = ws
    ws.onopen = () => this.raw({ type: 'auth', token: this.o.token })
    ws.onmessage = (e) => {
      if (this.ws !== ws || typeof e.data !== 'string') return
      let m: any; try { m = JSON.parse(e.data) } catch { return }
      this.lastRx = this.d.now()
      if (m?.type === 'pong') return this.o.onPong(m.serverNow, this.pingAt, this.lastRx)
      if (m?.type !== 'state') return
      if (!this.live) { this.live = true; this.tries = 0; this.set('live'); this.armTimers(); this.stopPolling() }
      this.o.onFrame(m as Frame)
    }
    ws.onclose = (e) => {
      if (this.ws !== ws) return
      this.ws = null; this.live = false; this.clearTimers()
      if (TERMINAL.has(e.code)) { this.stopped = true; this.stopPolling(); return this.o.onTerminal(e.code, e.reason ?? '') }
      this.startPolling() // keep the screen fresh over HTTP for as long as the socket is away
      this.scheduleRetry()
    }
    ws.onerror = () => { /* onclose follows */ }
  }

  private armTimers() {
    this.lastRx = this.d.now()
    this.timers.push(this.d.setInterval(() => { this.pingAt = this.d.now(); this.raw({ type: 'ping' }) }, TIMING.pingMs))
    this.timers.push(this.d.setInterval(() => { if (this.o.wantSync()) this.raw({ type: 'sync' }) }, TIMING.syncMs))
    this.timers.push(this.d.setInterval(() => { // a socket that stopped talking is dead even if nobody told us
      if (this.d.now() - this.lastRx > TIMING.staleMs) { try { this.ws?.close(4000, 'stale') } catch { /* gone */ } }
    }, 5_000))
  }
  private scheduleRetry() {
    if (this.stopped || this.retry) return
    this.set(this.status === 'offline' ? 'offline' : 'reconnecting')
    const base = TIMING.backoff[Math.min(this.tries++, TIMING.backoff.length - 1)]!
    this.retry = this.d.setTimeout(() => { this.retry = null; this.connect() }, Math.round(base * (0.75 + this.d.random() * 0.5)))
  }
  private startPolling() { if (!this.pollT) this.pollT = this.d.setInterval(() => { void this.o.poll().catch(() => {}) }, TIMING.pollMs) }
  private stopPolling() { if (this.pollT) { this.d.clearInterval(this.pollT); this.pollT = null } }
}
