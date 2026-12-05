import { createApp } from '../../netlify/server/app.ts'
import { blobStore, memRaw, type Store } from '../../netlify/server/lib/store.ts'
import type { HubOpts } from '../../netlify/server/lib/hub.ts'

export const T0 = 1_800_000_000_000
const BIG = { cap: 1_000_000, perMs: 1 }
export type Res = { status: number; body: any; text: string }
export interface World {
  raw: ReturnType<typeof memRaw>
  clock: { t: number }
  app: ReturnType<typeof createApp>
  boot(wrap?: (s: Store) => Store): void
  call(method: string, path: string, o?: CallOpts): Promise<Res>
  metaOf(room: string): any
}
export interface CallOpts { token?: string; body?: unknown; raw?: string; ip?: string; headers?: Record<string, string>; idem?: string }

export function world(o: { limits?: Record<string, { cap: number; perMs: number }>; real?: boolean; scheduler?: boolean; hub?: HubOpts } = {}): World {
  const raw = memRaw()
  const clock = { t: T0 }
  const w = { raw, clock } as World
  w.boot = (wrap) => {
    const base = blobStore(raw)
    w.app = createApp({
      store: wrap ? wrap(base) : base,
      ...(o.real ? {} : { now: () => clock.t }),
      scheduler: !!o.scheduler,
      allowTiming: true,
      ...(o.hub ? { hub: o.hub } : {}),
      limits: { create: BIG, createAll: BIG, join: BIG, note: BIG, guess: BIG, read: BIG, host: BIG, ...o.limits },
    })
  }
  w.boot()
  w.call = async (method, path, c = {}) => {
    const headers: Record<string, string> = { 'x-nf-client-connection-ip': c.ip ?? '9.9.9.9', ...c.headers }
    if (c.token) headers.authorization = `Bearer ${c.token}`
    if (c.idem) headers['idempotency-key'] = c.idem
    const init: RequestInit = { method, headers }
    if (c.raw !== undefined) init.body = c.raw
    else if (c.body !== undefined) init.body = JSON.stringify(c.body)
    const r = await w.app.handler(new Request('http://t.test' + path, init))
    const text = await r.text()
    let body: any = null
    try { body = JSON.parse(text) } catch { /* not json */ }
    return { status: r.status, body, text }
  }
  w.metaOf = (room) => JSON.parse(raw.dump().get(`room/${room}/meta`)!)
  return w
}

export interface Player { name: string; token: string; id: string }
export interface Game { w: World; room: string; invite: string; host: Player; players: Player[]; truth: Map<string, string> /* note text -> author id */ }

/** Creates a room, joins n-1 members, each posts `notesEach` notes. Nothing started yet. */
export async function setup(w: World, n = 4, notesEach = 1, timing?: object): Promise<Game> {
  const c = await w.call('POST', '/api/rooms', { body: { recipient: 'Sam', occasion: 'birthday', nickname: 'P0', collectHours: 48, ...(timing ? { timing } : {}) } })
  if (c.status !== 201) throw new Error('create failed ' + c.text)
  const host: Player = { name: 'P0', token: c.body.token, id: c.body.snapshot.me.id }
  const g: Game = { w, room: c.body.roomId, invite: c.body.inviteCode, host, players: [host], truth: new Map() }
  for (let i = 1; i < n; i++) {
    const j = await w.call('POST', `/api/rooms/${g.room}/join`, { body: { inviteCode: g.invite, nickname: 'P' + i } })
    if (j.status !== 200) throw new Error('join failed ' + j.text)
    g.players.push({ name: 'P' + i, token: j.body.token, id: j.body.snapshot.me.id })
  }
  for (const p of g.players) for (let k = 0; k < notesEach; k++) {
    const text = `note ${p.name}-${k} qz`
    const r = await w.call('POST', `/api/rooms/${g.room}/notes`, { token: p.token, body: { text, mood: '💛' } })
    if (r.status !== 201) throw new Error('note failed ' + r.text)
    g.truth.set(text, p.id)
  }
  return g
}

export const get = (g: Game, p: Player, sub = '') => g.w.call('GET', `/api/rooms/${g.room}${sub}`, { token: p.token })
export const post = (g: Game, p: Player, sub: string, body?: unknown) => g.w.call('POST', `/api/rooms/${g.room}/${sub}`, { token: p.token, body: body ?? {} })

/** Plays the whole game with a fake clock. Even-numbered players guess right, odd ones wrong. Returns every body seen. */
export async function play(g: Game, seen: string[] = []): Promise<void> {
  const { w } = g
  for (let guard = 0; guard < 400; guard++) {
    const s = await get(g, g.host); seen.push(s.text)
    const st = s.body.state
    if (st === 'FINALE') return
    if (st === 'GUESSING') {
      const authorId = g.truth.get(s.body.note.text)!
      for (const [i, p] of g.players.entries()) {
        if (p.id === authorId) continue
        const wrong = g.players.find((x) => x.id !== authorId && x.id !== p.id)!
        const target = i % 2 === 0 ? authorId : wrong.id
        const r = await post(g, p, 'guess', { layer: s.body.layer, memberId: target === p.id ? authorId : target }); seen.push(r.text)
      }
    }
    const m = w.metaOf(g.room)
    w.clock.t += st === 'REVEALED' ? m.timing.holdMs + 1 : st === 'GUESSING' ? 1 : m.timing.countdownMs + 1
  }
  throw new Error('game did not finish')
}
