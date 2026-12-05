import * as E from './engine.ts'
import type { Ctx } from './engine.ts'
import { HttpError, LIM } from './util.ts'
import type { MemberRec, ResultRec } from './types.ts'

/** Minimal socket port (the @netlify/server WebSocket and the test fake both satisfy it). */
export interface Sock { send(data: string): void; close(code?: number, reason?: string): void }
export interface HubOpts { reconcileMs?: number; authMs?: number; idleMs?: number; perMember?: number; perRoom?: number; total?: number; msgBytes?: number; msgPerSec?: number }
export interface Handle { onMessage(data: string): void; onClose(): void }

interface Conn {
  sock: Sock; room: string; me: MemberRec | null; sentUpTo: number; lastV: number
  authTimer: ReturnType<typeof setTimeout> | null; idleTimer: ReturnType<typeof setTimeout> | null
  win: number; winStart: number; busy: Promise<unknown>; closed: boolean
}
interface Cache { upTo: number; layers: ResultRec[]; scores: Record<string, { correct: number; fooled: number }>; finale: boolean }

/**
 * Authenticated, read-only WebSocket subscriptions. Mutations never travel over WS (one validated HTTP path).
 * Protocol (JSON): C->S {type:'auth',token} first (within authMs) | {type:'sync'} | {type:'ping'}
 * S->C {type:'state', full, snapshot, reveals:[ResultRec], scores, finale, serverNow} | {type:'pong'} | {type:'error', error}
 * Authors only ever appear inside `reveals`, which holds layers up to the server's revealedUpTo gate.
 */
export class Hub {
  ctx: Ctx
  o: Required<HubOpts>
  rooms = new Map<string, Set<Conn>>()
  total = 0
  pending = new Set<string>()
  cache = new Map<string, Cache>()
  latest = new Map<string, import('./types.ts').Meta>() // newest meta this instance committed: pushing it needs no re-read
  constructor(ctx: Ctx, o: HubOpts = {}) {
    this.ctx = ctx
    this.o = { reconcileMs: 2500, authMs: LIM.wsAuthMs, idleMs: LIM.wsIdleMs, perMember: LIM.wsPerMember, perRoom: LIM.wsPerRoom, total: LIM.wsTotal, msgBytes: LIM.wsMsgBytes, msgPerSec: LIM.wsMsgPerSec, ...o }
    ctx.bus.subscribe((e) => { if (e.meta && (this.latest.get(e.roomId)?.v ?? 0) < e.meta.v) this.latest.set(e.roomId, e.meta); this.queue(e.roomId) })
    ctx.observe = (room, meta) => { // another instance committed a newer version: push it to our sockets too
      const set = this.rooms.get(room)
      if (set && [...set].some((c) => c.me && c.lastV > 0 && c.lastV < meta.v)) { if ((this.latest.get(room)?.v ?? 0) < meta.v) this.latest.set(room, meta); this.queue(room) }
    }
  }

  open(room: string, sock: Sock): Handle {
    const c: Conn = { sock, room, me: null, sentUpTo: -1, lastV: 0, authTimer: null, idleTimer: null, win: 0, winStart: 0, busy: Promise.resolve(), closed: false }
    const set = this.rooms.get(room) ?? new Set<Conn>()
    if (this.total >= this.o.total || set.size >= this.o.perRoom) { this.drop(c, 4429, 'capacity'); return { onMessage() {}, onClose() {} } }
    set.add(c); this.rooms.set(room, set); this.total++
    this.ensureTicker()
    c.authTimer = setTimeout(() => this.drop(c, 4408, 'auth_timeout'), this.o.authMs)
    c.authTimer.unref?.()
    return {
      onMessage: (data) => { c.busy = c.busy.then(() => this.message(c, data)).catch(() => {}) }, // per-connection ordering
      onClose: () => this.release(c),
    }
  }

  /** While sockets are open, re-read each room's meta periodically: picks up commits made by a different instance
   *  (deploy overlap, alias instances) and applies anything overdue. One read per room per tick; idle servers do nothing. */
  ticker: ReturnType<typeof setInterval> | null = null
  private ensureTicker() {
    if (this.ticker || !this.o.reconcileMs) return
    this.ticker = setInterval(() => {
      if (!this.rooms.size) { clearInterval(this.ticker!); this.ticker = null; return }
      for (const room of [...this.rooms.keys()]) E.settle(this.ctx, room).catch(() => {})
    }, this.o.reconcileMs)
    this.ticker.unref?.()
  }

  private async message(c: Conn, data: string) {
    if (c.closed) return
    if (typeof data !== 'string' || Buffer.byteLength(data) > this.o.msgBytes) return this.drop(c, 1009, 'too_big')
    const now = Date.now()
    if (now - c.winStart >= 1000) { c.winStart = now; c.win = 0 }
    if (++c.win > this.o.msgPerSec) return this.drop(c, 4429, 'flood')
    let m: { type?: unknown; token?: unknown }
    try { m = JSON.parse(data) } catch { return this.drop(c, 4400, 'bad_json') }
    if (!m || typeof m !== 'object') return this.drop(c, 4400, 'bad_json')
    if (!c.me) {
      if (m.type !== 'auth' || typeof m.token !== 'string' || m.token.length > 80) return this.drop(c, 4401, 'unauthorized')
      try {
        const seen = await E.peek(this.ctx, c.room) // cheap and write-free until the token is proven
        if (!seen) return this.drop(c, 4404, 'not_found')
        if (seen.meta.state === 'EXPIRED') { await E.settle(this.ctx, c.room); return this.drop(c, 4410, 'expired') }
        const me = await E.authMember(this.ctx, c.room, `Bearer ${m.token}`)
        const cur = await E.settle(this.ctx, c.room) // a reconnecting member is the "first touch": settles and re-arms the room's timer
        if (!cur) return this.drop(c, 4404, 'not_found')
        if (cur.meta.state === 'EXPIRED') return this.drop(c, 4410, 'expired')
        const mine = [...(this.rooms.get(c.room) ?? [])].filter((x) => x.me?.id === me.id).length
        if (mine >= this.o.perMember) return this.drop(c, 4429, 'too_many_connections')
        if (c.closed) return
        c.me = me
        if (c.authTimer) clearTimeout(c.authTimer)
        c.authTimer = null
      } catch (e) { return this.drop(c, e instanceof HttpError && e.status === 401 ? 4401 : 4500, e instanceof HttpError ? e.code : 'internal') }
      this.touch(c)
      return this.sendState(c, true)
    }
    this.touch(c)
    if (m.type === 'ping') return this.send(c, { type: 'pong', serverNow: this.ctx.now() })
    if (m.type === 'sync') return this.sendState(c, true)
    this.send(c, { type: 'error', error: 'use_http' }) // mutations are HTTP-only
  }

  private touch(c: Conn) {
    if (c.idleTimer) clearTimeout(c.idleTimer)
    c.idleTimer = setTimeout(() => this.drop(c, 4408, 'idle'), this.o.idleMs)
    c.idleTimer.unref?.()
  }
  private send(c: Conn, o: unknown) { try { c.sock.send(JSON.stringify(o)) } catch { this.release(c) } }
  private drop(c: Conn, code: number, reason: string) {
    if (!c.closed && code !== 1009) { try { c.sock.send(JSON.stringify({ type: 'error', error: reason })) } catch { /* gone */ } }
    try { c.sock.close(code, reason) } catch { /* gone */ }
    this.release(c)
  }
  private release(c: Conn) {
    if (c.closed) return
    c.closed = true
    if (c.authTimer) clearTimeout(c.authTimer)
    if (c.idleTimer) clearTimeout(c.idleTimer)
    const set = this.rooms.get(c.room)
    if (set?.delete(c)) { this.total--; if (!set.size) { this.rooms.delete(c.room); this.cache.delete(c.room); this.latest.delete(c.room) } }
  }

  /** Coalesce bursts of transitions into one push of the latest state. */
  queue(room: string) {
    if (!this.rooms.has(room) || this.pending.has(room)) return
    this.pending.add(room)
    setTimeout(() => { this.pending.delete(room); this.push(room).catch(() => setTimeout(() => this.queue(room), 500)) }, 0)
  }

  private async revealData(room: string, cur: { meta: import('./types.ts').Meta; etag: string }): Promise<Cache> {
    const upTo = E.revealedUpTo(cur.meta, this.ctx.now())
    const hit = this.cache.get(room)
    if (hit && hit.upTo === upTo && hit.finale === (cur.meta.state === 'FINALE')) return hit
    const have = hit?.layers ?? []
    const more = upTo > have.length - 1 ? await Promise.all(Array.from({ length: upTo - have.length + 1 }, (_, i) => E.readResult(this.ctx, room, have.length + i))) : [] // only layers we do not hold yet
    const layers = [...have, ...more]
    const c: Cache = { upTo, layers, scores: E.scoresOf(layers), finale: cur.meta.state === 'FINALE' }
    this.cache.set(room, c)
    return c
  }

  private async frame(room: string, conns: Conn[], full: boolean) {
    const live = conns.filter((c) => c.me && !c.closed && (full || c.lastV > 0)) // a socket is pushed to only after its hello
    if (!live.length) return
    const known = !full ? this.latest.get(room) : undefined // a push right after our own commit uses it directly (no re-read)
    const cur = known ? { meta: known, etag: '' } : await E.settle(this.ctx, room)
    if (!cur || cur.meta.state === 'EXPIRED') { for (const c of live) this.drop(c, 4410, 'expired'); return }
    const views = await E.snapshotFor(this.ctx, room, cur, live.map((c) => c.me!))
    const rev = await this.revealData(room, cur)
    for (const c of live) {
      if (!full && cur.meta.v <= c.lastV) continue
      const reveals = rev.layers.filter((l) => l.layer > (full ? -1 : c.sentUpTo))
      this.send(c, { type: 'state', full, snapshot: views.get(c.me!.id), reveals, scores: rev.scores, finale: rev.finale, serverNow: this.ctx.now() })
      c.sentUpTo = Math.max(c.sentUpTo, rev.upTo); c.lastV = cur.meta.v
    }
  }
  private sendState(c: Conn, full: boolean) { return this.frame(c.room, [c], full) }
  async push(room: string) { await this.frame(room, [...(this.rooms.get(room) ?? [])], false) }

  closeAll(code = 1012, reason = 'restarting') {
    if (this.ticker) { clearInterval(this.ticker); this.ticker = null }
    for (const set of [...this.rooms.values()]) for (const c of [...set]) this.drop(c, code, reason) }
  stats() { return { total: this.total, rooms: this.rooms.size } }
}
