import type { Store } from './lib/store.ts'
import * as E from './lib/engine.ts'
import { Bus, Limiter, Scheduler, type Rule } from './lib/rt.ts'
import { Hub, type HubOpts } from './lib/hub.ts'
import { HttpError, LIM, MOODS, OCCASIONS, cleanText } from './lib/util.ts'

export interface AppOpts {
  store: Store
  now?: () => number
  /** arm real timers (production). Tests with a fake clock turn this off. */
  scheduler?: boolean
  /** accept `timing` overrides on create (tests / demo only; never in production wiring) */
  allowTiming?: boolean
  limits?: Partial<Record<keyof typeof LIMITS, Rule>>
  hub?: HubOpts
}
const LIMITS = {
  create: { cap: 5, perMs: 3_600_000 }, createAll: { cap: 200, perMs: 3_600_000 }, /* global: bounds Blobs growth */ join: { cap: 20, perMs: 60_000 }, note: { cap: 6, perMs: 60_000 },
  guess: { cap: 30, perMs: 60_000 }, read: { cap: 120, perMs: 60_000 }, host: { cap: 30, perMs: 60_000 },
} satisfies Record<string, Rule>

const HEADERS = {
  'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', 'x-content-type-options': 'nosniff',
  'referrer-policy': 'no-referrer', 'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
}
/** bump to force a new function bundle (and therefore a new instance) on the next deploy */
export const BUILD = 'm4-b'
const BOOT = crypto.randomUUID(), BOOT_AT = Date.now()
const out = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: HEADERS })

export function createApp(opts: AppOpts) {
  const now = opts.now ?? Date.now
  const bus = new Bus()
  const ctx: E.Ctx = { mem: new Map(), store: opts.store, now, bus, sched: null, allowTiming: opts.allowTiming ?? false, sweepCursor: 0 }
  if (opts.scheduler !== false) ctx.sched = new Scheduler(now, (id) => E.settle(ctx, id))
  const limiter = new Limiter(now)
  const hub = new Hub(ctx, opts.hub)
  const rules = { ...LIMITS, ...opts.limits }
  const limit = (name: keyof typeof LIMITS, key: string) => {
    const wait = limiter.take(`${name}:${key}`, rules[name])
    if (wait) throw new HttpError(429, 'rate_limited', { retryAfterMs: wait })
  }

  async function body(req: Request): Promise<Record<string, unknown>> {
    const t = await req.text()
    if (new TextEncoder().encode(t).length > LIM.bodyBytes) throw new HttpError(413, 'too_large')
    if (!t) return {}
    try { const j = JSON.parse(t); if (j && typeof j === 'object' && !Array.isArray(j)) return j } catch { /* fallthrough */ }
    throw new HttpError(400, 'invalid_json')
  }
  const idemOf = (req: Request) => {
    const v = req.headers.get('idempotency-key')
    if (v === null) return null
    if (!/^[\w-]{8,64}$/.test(v)) throw new HttpError(400, 'bad_idempotency_key')
    return v
  }
  const int = (v: unknown) => (typeof v === 'number' && Number.isInteger(v) ? v : null)

  async function handle(req: Request): Promise<Response> {
    const url = new URL(req.url)
    if (url.pathname === '/api/health') return out(200, { ok: true, boot: BOOT, build: BUILD, uptimeMs: now() - BOOT_AT })
    const route = /^\/api\/rooms(?:\/([A-Za-z0-9_-]{22}))?(?:\/([a-z]+))?\/?$/.exec(url.pathname)
    if (!route) throw new HttpError(404, 'not_found')
    const [, id, sub] = route
    const method = req.method
    const ip = req.headers.get('x-nf-client-connection-ip') ?? 'unknown'
    if (method !== 'GET' && method !== 'HEAD') { // CSRF-style guard: browsers always send Origin on cross-origin writes
      const o = req.headers.get('origin')
      if (o && new URL(o).host !== url.host) throw new HttpError(403, 'bad_origin')
    }

    if (!id) { // POST /api/rooms
      if (method !== 'POST' || sub) throw new HttpError(404, 'not_found')
      limit('create', ip); limit('createAll', 'all')
      const b = await body(req)
      const recipient = cleanText(b.recipient, 1, LIM.recipientChars), nickname = cleanText(b.nickname, 1, LIM.nickChars)
      const hours = b.collectHours === undefined ? 48 : int(b.collectHours)
      if (!recipient || !nickname || typeof b.occasion !== 'string' || !OCCASIONS.includes(b.occasion) || hours === null || hours < 1 || hours > 168)
        throw new HttpError(400, 'invalid_input')
      const timing = ctx.allowTiming && b.timing && typeof b.timing === 'object' ? (b.timing as Partial<E.CreateInput['timing']>) : undefined
      const c = await E.createRoom(ctx, { recipient, occasion: b.occasion, nickname, collectHours: hours, timing })
      const cur = await E.settle(ctx, c.roomId)
      return out(201, { roomId: c.roomId, inviteCode: c.inviteCode, token: c.token, snapshot: await E.snapshot(ctx, c.roomId, c.member, cur!) })
    }

    if (sub === 'join') {
      if (method !== 'POST') throw new HttpError(404, 'not_found')
      limit('join', ip)
      const b = await body(req)
      const nickname = cleanText(b.nickname, 1, LIM.nickChars)
      if (!nickname || typeof b.inviteCode !== 'string' || b.inviteCode.length > 64) throw new HttpError(400, 'invalid_input')
      const j = await E.joinRoom(ctx, id, b.inviteCode, nickname, idemOf(req))
      const cur = await E.settle(ctx, id)
      return out(200, { token: j.token, snapshot: await E.snapshot(ctx, id, j.member, cur!) })
    }

    // everything below is authenticated: load room (404/410), then identity
    const seen = await E.peek(ctx, id) // unauthenticated callers cost one read and never cause a write
    if (!seen) throw new HttpError(404, 'not_found')
    if (seen.meta.state === 'EXPIRED') { await E.settle(ctx, id); throw new HttpError(410, 'expired') } // purge removes member records, so answer before auth
    const me = await E.authMember(ctx, id, req.headers.get('authorization'))
    const cur0 = await E.settle(ctx, id)
    if (!cur0) throw new HttpError(404, 'not_found')
    if (cur0.meta.state === 'EXPIRED') throw new HttpError(410, 'expired')
    const host = () => { if (me.role !== 'host') throw new HttpError(403, 'host_only'); limit('host', me.id) }
    const snap = async () => { const c = (await E.settle(ctx, id))!; return { ...(await E.snapshot(ctx, id, me, c)) } }

    if (!sub) {
      if (method === 'GET') { limit('read', me.id); return out(200, await snap()) }
      if (method === 'DELETE') { host(); await E.deleteRoom(ctx, id); return out(200, { deleted: true }) }
      throw new HttpError(404, 'not_found')
    }
    if (sub === 'results' && method === 'GET') {
      limit('read', me.id)
      const q = url.searchParams.get('layer')
      const only = q === null ? null : /^\d{1,3}$/.test(q) ? Number(q) : -1
      return out(200, await E.results(ctx, id, (await E.settle(ctx, id))!, only))
    }
    if (method !== 'POST') throw new HttpError(404, 'not_found')
    switch (sub) {
      case 'notes': {
        limit('note', me.id)
        const b = await body(req)
        const text = cleanText(b.text, 1, LIM.noteChars, true)
        const mood = b.mood === undefined || b.mood === null ? null : typeof b.mood === 'string' && MOODS.includes(b.mood) ? b.mood : undefined
        if (!text || mood === undefined) throw new HttpError(400, 'invalid_input')
        return out(201, await E.submitNote(ctx, id, me, text, mood, idemOf(req)))
      }
      case 'start': host(); await E.hostStart(ctx, id); return out(200, await snap())
      case 'reveal': {
        host()
        const layer = int((await body(req)).layer)
        if (layer === null) throw new HttpError(400, 'invalid_input')
        const c = await E.hostReveal(ctx, id, layer)
        return out(200, { revealAt: c.meta.revealAt, serverNow: now(), v: c.meta.v })
      }
      case 'advance': {
        host()
        const layer = int((await body(req)).layer)
        if (layer === null) throw new HttpError(400, 'invalid_input')
        await E.hostAdvance(ctx, id, layer)
        return out(200, await snap())
      }
      case 'guess': {
        limit('guess', me.id)
        const b = await body(req)
        const layer = int(b.layer)
        if (layer === null || typeof b.memberId !== 'string' || b.memberId.length > 32) throw new HttpError(400, 'invalid_input')
        return out(200, { ...(await E.submitGuess(ctx, id, me, layer, b.memberId)), serverNow: now() })
      }
      default: throw new HttpError(404, 'not_found')
    }
  }

  const handler = async (req: Request): Promise<Response> => {
    try {
      return await handle(req)
    } catch (e) {
      if (e instanceof HttpError) return out(e.status, { error: e.code, ...e.extra })
      console.error('internal', (e as Error)?.name ?? 'Error') // name only: messages/keys may link notes to authors
      return out(500, { error: 'internal' })
    }
  }
  /** Long-lived instance only: retention sweeper (orphans, expired-but-untouched rooms). Unref'd, bounded per pass. */
  let sweeper: ReturnType<typeof setInterval> | null = null
  const startBackground = (everyMs = 15 * 60_000) => {
    if (sweeper) return
    sweeper = setInterval(() => { E.sweep(ctx).catch(() => {}) }, everyMs)
    sweeper.unref?.()
    setTimeout(() => { E.sweep(ctx).catch(() => {}) }, 30_000).unref?.()
  }
  const stop = () => { if (sweeper) clearInterval(sweeper); sweeper = null; ctx.sched?.stop(); hub.closeAll() }
  return { handler, ctx, bus, limiter, hub, startBackground, stop, sweep: () => E.sweep(ctx) }
}
