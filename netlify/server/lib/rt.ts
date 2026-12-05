import type { RoomEvent } from './types.ts'

/** In-process pub/sub. M2 subscribes WebSockets here so timed transitions push without client polling. */
export class Bus {
  subs = new Set<(e: RoomEvent) => void>()
  subscribe(f: (e: RoomEvent) => void) { this.subs.add(f); return () => { this.subs.delete(f) } }
  emit(e: RoomEvent) { for (const f of this.subs) { try { f(e) } catch { /* subscriber errors never affect the room */ } } }
}

/** One timer per room, armed at the next deadline; fire = settle(). Correctness never depends on it (settle is lazy),
 *  but a failed fire is retried with backoff so a transient Blobs error cannot silently stall a live room. */
export class Scheduler {
  timers = new Map<string, ReturnType<typeof setTimeout>>()
  now: () => number
  fire: (roomId: string) => Promise<unknown>
  max: number
  stopped = false
  constructor(now: () => number, fire: (roomId: string) => Promise<unknown>, max = 2000) { this.now = now; this.fire = fire; this.max = max }
  arm(roomId: string, at: number | null, attempt = 0) {
    const old = this.timers.get(roomId)
    if (old) clearTimeout(old)
    this.timers.delete(roomId)
    if (at === null || this.stopped) return
    if (this.timers.size >= this.max) return // resource cap: beyond it rooms rely on lazy settle()
    const delay = Math.min(Math.max(0, at - this.now()) + 2, 2 ** 31 - 1)
    const t = setTimeout(() => {
      this.timers.delete(roomId)
      this.fire(roomId).catch(() => { if (attempt < 6) this.arm(roomId, this.now() + Math.min(500 * 2 ** attempt, 8000), attempt + 1) })
    }, delay)
    t.unref?.()
    this.timers.set(roomId, t)
  }
  stop() { this.stopped = true; for (const t of this.timers.values()) clearTimeout(t); this.timers.clear() }
}

export interface Rule { cap: number; perMs: number }
export class Limiter {
  b = new Map<string, { tokens: number; at: number }>()
  now: () => number
  constructor(now: () => number) { this.now = now }
  /** Returns 0 if allowed, else ms until a token is available. */
  take(key: string, r: Rule): number {
    const now = this.now()
    const e = this.b.get(key) ?? { tokens: r.cap, at: now }
    const rate = r.cap / r.perMs
    const tokens = Math.min(r.cap, e.tokens + Math.max(0, now - e.at) * rate) // a clock stepping backwards must never starve callers
    if (tokens >= 1) { this.b.set(key, { tokens: tokens - 1, at: now }); this.gc(now); return 0 }
    this.b.set(key, { tokens, at: now })
    return Math.ceil((1 - tokens) / rate)
  }
  gc(now: number) {
    if (this.b.size < 5000) return
    for (const [k, v] of this.b) if (now - v.at > 3_600_000) this.b.delete(k)
  }
}
