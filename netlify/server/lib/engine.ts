import type { Store } from './store.ts'
import type { Bus, Scheduler } from './rt.ts'
import type { GuessRec, MemberRec, Meta, NoteRec, ResultRec, SlotRec, Timing } from './types.ts'
import { DAY, DEFAULT_TIMING, HttpError, LIM, pad, randId, safeEq, sha256, shuffle } from './util.ts'

/** Read-through caches for data that is immutable once written (never for anything a client can change). Per room, dropped on purge. */
export interface RoomMem { members?: MemberRec[]; layerInfo: Map<number, { note: NoteRec; authorId: string }>; results: Map<number, ResultRec> }
export interface Ctx { mem: Map<string, RoomMem>; store: Store; now: () => number; bus: Bus; sched: Scheduler | null; allowTiming: boolean; sweepCursor: number
  /** called with every meta this instance reads at rest: lets sockets learn about commits made by ANOTHER instance */
  observe?: (roomId: string, meta: Meta) => void }
type Patch = Partial<Meta>
type Loaded = { meta: Meta; etag: string }

const p3 = (n: number) => pad(n, 3)
export const K = {
  all: (r: string) => `room/${r}/`,
  meta: (r: string) => `room/${r}/meta`,
  member: (r: string, slot: number) => `room/${r}/member/${pad(slot)}`,
  members: (r: string) => `room/${r}/member/`,
  note: (r: string, n: string) => `room/${r}/note/${n}`,
  slot: (r: string, m: string, k: number) => `room/${r}/secret/slot/${m}/${k}`,
  slots: (r: string) => `room/${r}/secret/slot/`,
  author: (r: string, n: string) => `room/${r}/secret/author/${n}`,
  result: (r: string, l: number) => `room/${r}/secret/result/${p3(l)}`,
  guess: (r: string, l: number, m: string) => `room/${r}/guess/${p3(l)}/${m}`,
  guesses: (r: string, l: number) => `room/${r}/guess/${p3(l)}/`,
  index: (day: string, r: string) => `index/${day}/${r}`,
  indexAll: 'index/',
}
export const dayKey = (t: number) => new Date(t).toISOString().slice(0, 10).replace(/-/g, '')

/* ───────── commit / settle (the only code that writes meta) ───────── */

const mem = (ctx: Ctx, r: string): RoomMem => {
  let m = ctx.mem.get(r)
  if (!m) { if (ctx.mem.size >= 500) ctx.mem.delete(ctx.mem.keys().next().value!); m = { layerInfo: new Map(), results: new Map() }; ctx.mem.set(r, m) }
  return m
}

async function load(ctx: Ctx, r: string): Promise<Loaded | null> {
  const x = await ctx.store.get<Meta>(K.meta(r))
  return x ? { meta: x.value, etag: x.etag } : null
}

function nextDeadline(m: Meta, now: number): number | null {
  if (m.state === 'EXPIRED') return null
  const c = [m.expiresAt]
  if (m.state === 'COLLECTING') c.push(m.collectUntil)
  if (m.state === 'GUESSING' && m.guessUntil) c.push(m.guessUntil)
  if (m.state === 'REVEALING' && m.revealAt) c.push(m.revealAt)
  if (m.state === 'REVEALED' && m.holdUntil) c.push(m.holdUntil)
  const f = c.filter((t) => t > now)
  return f.length ? Math.min(...f) : null
}

async function commit(ctx: Ctx, r: string, cur: Loaded, patch: Patch): Promise<'ok' | 'conflict' | 'missing'> {
  const next: Meta = { ...cur.meta, ...patch, v: cur.meta.v + 1 }
  const res = await ctx.store.cas(K.meta(r), next, cur.etag)
  if (res === 'ok') {
    const now = ctx.now()
    ctx.bus.emit({ roomId: r, v: next.v, state: next.state, layer: next.layer, revealAt: next.revealAt, serverNow: now, meta: next })
    ctx.sched?.arm(r, nextDeadline(next, now))
  }
  return res
}

async function guardReady(ctx: Ctx, r: string) {
  const [mem, slots] = await Promise.all([ctx.store.list(K.members(r)), ctx.store.list(K.slots(r))])
  return { ok: mem.length >= LIM.minMembers && slots.length >= LIM.minNotes, members: mem.length, notes: slots.length }
}

/** Projects every committed note slot into note/ + secret/author/ (idempotent). Returns noteIds. */
async function healNotes(ctx: Ctx, r: string): Promise<string[]> {
  const out: string[] = []
  for (const k of await ctx.store.list(K.slots(r))) {
    const s = await ctx.store.get<SlotRec>(k)
    if (!s) continue
    await project(ctx, r, s.value)
    out.push(s.value.nid)
  }
  return out.sort()
}
async function project(ctx: Ctx, r: string, s: SlotRec) {
  const note: NoteRec = { id: s.nid, text: s.text, mood: s.mood, createdAt: s.createdAt }
  await ctx.store.create(K.note(r, s.nid), note)
  await ctx.store.create(K.author(r, s.nid), { memberId: s.memberId })
}

async function layerInfo(ctx: Ctx, r: string, m: Meta, layer: number) {
  const c = mem(ctx, r).layerInfo.get(layer)
  if (c) return c
  const nid = m.order[layer]!
  const [note, author] = await Promise.all([ctx.store.get<NoteRec>(K.note(r, nid)), ctx.store.get<{ memberId: string }>(K.author(r, nid))])
  const info = { note: { ...note!.value, id: nid }, authorId: author!.value.memberId }
  mem(ctx, r).layerInfo.set(layer, info)
  return info
}

/** Grades the current layer once (create-once; the first writer wins) and returns the stored record. */
async function ensureResult(ctx: Ctx, r: string, m: Meta): Promise<ResultRec> {
  const hit = mem(ctx, r).results.get(m.layer)
  if (hit) return hit
  const key = K.result(r, m.layer)
  const old = await ctx.store.get<ResultRec>(key)
  if (old) { mem(ctx, r).results.set(m.layer, old.value); return old.value }
  const [info, keys] = await Promise.all([layerInfo(ctx, r, m, m.layer), ctx.store.list(K.guesses(r, m.layer))])
  const recs = await Promise.all(keys.map((g) => ctx.store.get<GuessRec>(g)))
  const guesses: ResultRec['guesses'] = []
  keys.forEach((g, i) => { const rec = recs[i]; if (rec) guesses.push({ memberId: g.split('/').pop()!, guessedId: rec.value.guessedId, correct: rec.value.guessedId === info.authorId }) })
  guesses.sort((a, b) => a.memberId.localeCompare(b.memberId))
  const res: ResultRec = { layer: m.layer, noteId: info.note.id, text: info.note.text, authorId: info.authorId, guesses }
  if (!(await ctx.store.create(key, res))) { const won = (await ctx.store.get<ResultRec>(key))!.value; mem(ctx, r).results.set(m.layer, won); return won }
  mem(ctx, r).results.set(m.layer, res)
  return res
}

/** One graded layer (memory first). */
export async function readResult(ctx: Ctx, r: string, layer: number): Promise<ResultRec> {
  const c = mem(ctx, r).results.get(layer)
  if (c) return c
  const x = await ctx.store.get<ResultRec>(K.result(r, layer))
  if (!x) throw new HttpError(503, 'busy') // projection missing: settle() recreates it, the client retries
  mem(ctx, r).results.set(layer, x.value)
  return x.value
}
export function scoresOf(layers: ResultRec[]) {
  const scores: Record<string, { correct: number; fooled: number }> = {}
  const sc = (id: string) => (scores[id] ??= { correct: 0, fooled: 0 })
  for (const l of layers) for (const g of l.guesses) { if (g.correct) sc(g.memberId).correct++; else sc(l.authorId).fooled++ }
  return scores
}

const advancePatch = (m: Meta, now: number): Patch =>
  m.layer + 1 < m.order.length
    ? { state: 'GUESSING', layer: m.layer + 1, guessUntil: now + m.timing.guessMs, revealAt: null, holdUntil: null }
    : { state: 'FINALE', finaleAt: now, guessUntil: null, revealAt: null, holdUntil: null, expiresAt: now + 7 * DAY }

async function due(ctx: Ctx, r: string, m: Meta, now: number): Promise<Patch | null> {
  if (m.state !== 'EXPIRED' && now >= m.expiresAt) return { state: 'EXPIRED' }
  switch (m.state) {
    case 'COLLECTING':
      if (now >= m.collectUntil && (await guardReady(ctx, r)).ok) return { state: 'LOCKED', seed: randId(8) }
      return null
    case 'LOCKED': {
      const nids = await healNotes(ctx, r)
      return { state: 'GUESSING', order: shuffle(nids, m.seed!), layer: 0, guessUntil: now + m.timing.guessMs, expiresAt: Math.max(m.expiresAt, now + 3 * 3_600_000) } // a started game always outlives its own run
    }
    case 'GUESSING': {
      if (now >= m.guessUntil!) return { state: 'REVEALING', revealAt: Math.max(m.guessUntil!, now) + m.timing.countdownMs }
      // self-heal: everyone has guessed but the instance died before the early-reveal commit
      const [g, mem] = await Promise.all([ctx.store.list(K.guesses(r, m.layer)), ctx.store.list(K.members(r))])
      return g.length >= mem.length - 1 ? { state: 'REVEALING', revealAt: now + m.timing.countdownMs } : null
    }
    case 'REVEALING':
      if (now < m.revealAt!) return null
      await ensureResult(ctx, r, m)
      return { state: 'REVEALED', holdUntil: m.revealAt! + m.timing.holdMs }
    case 'REVEALED':
      return now >= m.holdUntil! ? advancePatch(m, now) : null
    default:
      return null
  }
}

/** Read-only look at a room's meta: unauthenticated callers get this and nothing that writes. */
export const peek = (ctx: Ctx, r: string) => load(ctx, r)

/** Applies every due transition (catch-up after outages). Returns null if the room does not exist. */
export async function settle(ctx: Ctx, r: string): Promise<Loaded | null> {
  for (let i = 0; i < 500; i++) {
    const cur = await load(ctx, r)
    if (!cur) return null
    if (cur.meta.state === 'EXPIRED') { await purge(ctx, r, cur.meta.createdAt); return cur }
    const patch = await due(ctx, r, cur.meta, ctx.now())
    if (!patch) { ctx.sched?.arm(r, nextDeadline(cur.meta, ctx.now())); ctx.observe?.(r, cur.meta); return cur }
    if ((await commit(ctx, r, cur, patch)) === 'missing') return null
  }
  throw new HttpError(503, 'busy')
}

/** Settle, require `pred`, apply `mk`'s patch by CAS (retrying on conflicts). */
async function transition(ctx: Ctx, r: string, pred: (m: Meta) => boolean, mk: (m: Meta, now: number) => Patch | null): Promise<Loaded> {
  for (let i = 0; i < 8; i++) {
    const cur = await settle(ctx, r)
    if (!cur) throw new HttpError(404, 'not_found')
    if (cur.meta.state === 'EXPIRED') throw new HttpError(410, 'expired')
    if (!pred(cur.meta)) throw new HttpError(409, 'wrong_state', { state: cur.meta.state })
    const patch = mk(cur.meta, ctx.now())
    if (!patch) return cur
    const res = await commit(ctx, r, cur, patch)
    if (res === 'ok') return (await settle(ctx, r)) ?? cur
    if (res === 'missing') throw new HttpError(404, 'not_found')
  }
  throw new HttpError(503, 'busy')
}

export async function purge(ctx: Ctx, r: string, createdAt?: number) {
  ctx.mem.delete(r)
  for (const k of await ctx.store.list(K.all(r))) if (k !== K.meta(r)) await ctx.store.del(k)
  await ctx.store.del(K.meta(r)) // until now the room answers 410, afterwards 404
  if (createdAt !== undefined) await ctx.store.del(K.index(dayKey(createdAt), r)) // last; a leftover entry is swept as an orphan
}

/* ───────── identity ───────── */

export async function listMembers(ctx: Ctx, r: string): Promise<MemberRec[]> {
  const got = await Promise.all((await ctx.store.list(K.members(r))).map((k) => ctx.store.get<MemberRec>(k)))
  return got.filter((x): x is NonNullable<typeof x> => !!x).map((x) => x.value)
}
/** Membership is frozen once the room leaves COLLECTING/LOCKED (joins are refused), so it may be cached from then on. */
async function frozenMembers(ctx: Ctx, r: string, m: Meta): Promise<MemberRec[]> {
  if (m.state === 'COLLECTING' || m.state === 'LOCKED') return listMembers(ctx, r)
  const c = mem(ctx, r)
  return (c.members ??= await listMembers(ctx, r))
}

const newToken = async (slot: number) => { const secret = randId(24); return { token: `${slot}.${secret}`, hash: await sha256(secret) } }

export async function authMember(ctx: Ctx, r: string, bearer: string | null): Promise<MemberRec> {
  const m = /^Bearer (\d{1,2})\.([A-Za-z0-9_-]{20,64})$/.exec(bearer ?? '')
  const slot = m ? Number(m[1]) : 0
  if (!m || slot < 1 || slot > LIM.members) throw new HttpError(401, 'unauthorized')
  const rec = await ctx.store.get<MemberRec>(K.member(r, slot))
  if (!rec || !safeEq(await sha256(m[2]!), rec.value.tokenHash)) throw new HttpError(401, 'unauthorized')
  return rec.value
}

/* ───────── room lifecycle ───────── */

export interface CreateInput { recipient: string; occasion: string; nickname: string; collectHours: number; timing?: Partial<Timing> | undefined }

export async function createRoom(ctx: Ctx, inp: CreateInput) {
  const r = randId(16), now = ctx.now()
  const invite = randId(9)
  const { token, hash } = await newToken(1)
  const host: MemberRec = { id: randId(9), slot: 1, nickname: inp.nickname, role: 'host', tokenHash: hash, idemHash: null, joinedAt: now }
  const timing = ctx.allowTiming ? { ...DEFAULT_TIMING, ...inp.timing } : DEFAULT_TIMING
  const meta: Meta = {
    v: 1, state: 'COLLECTING', recipient: inp.recipient, occasion: inp.occasion, createdAt: now,
    collectUntil: now + inp.collectHours * 3_600_000, expiresAt: now + inp.collectHours * 3_600_000 + 3 * DAY, inviteHash: await sha256(invite),
    timing, seed: null, order: [], layer: 0, guessUntil: null, revealAt: null, holdUntil: null, finaleAt: null,
  }
  await ctx.store.create(K.index(dayKey(now), r), { createdAt: now }) // 1. retention index first: every room is findable by the sweeper
  await ctx.store.create(K.member(r, 1), host) //                      2. member: a crash leaves only an unreachable orphan
  await ctx.store.create(K.meta(r), meta) //                           3. meta is the commit point
  ctx.sched?.arm(r, nextDeadline(meta, now))
  return { roomId: r, inviteCode: invite, token, member: host }
}

export async function joinRoom(ctx: Ctx, r: string, inviteCode: string, nickname: string, idem: string | null) {
  const seen = await load(ctx, r) // no writes before the invite code is proven
  if (!seen) throw new HttpError(404, 'not_found')
  if (seen.meta.state === 'EXPIRED') { await settle(ctx, r); throw new HttpError(410, 'expired') }
  if (!safeEq(await sha256(inviteCode), seen.meta.inviteHash)) throw new HttpError(403, 'bad_invite')
  const cur = await settle(ctx, r)
  if (!cur) throw new HttpError(404, 'not_found')
  if (cur.meta.state === 'EXPIRED') throw new HttpError(410, 'expired')
  const idemHash = idem ? await sha256(idem) : null
  const members = await listMembers(ctx, r)
  const rotate = async (m: MemberRec) => { // retry of a join whose response was lost: new server-issued token for the same member
    for (let i = 0; i < 5; i++) {
      const k = K.member(r, m.slot), e = await ctx.store.get<MemberRec>(k)
      if (!e) throw new HttpError(409, 'conflict')
      const t = await newToken(m.slot)
      if ((await ctx.store.cas(k, { ...e.value, tokenHash: t.hash }, e.etag)) === 'ok') return { token: t.token, member: e.value }
    }
    throw new HttpError(409, 'conflict')
  }
  const again = idemHash ? members.find((m) => m.idemHash === idemHash) : undefined
  if (again) return rotate(again)
  if (cur.meta.state !== 'COLLECTING') throw new HttpError(409, 'wrong_state', { state: cur.meta.state })
  if (members.some((m) => m.nickname.toLowerCase() === nickname.toLowerCase())) throw new HttpError(409, 'nickname_taken')
  for (let attempt = 0; attempt < 3; attempt++) {
    const taken = new Set((attempt ? await listMembers(ctx, r) : members).map((m) => m.slot))
    for (let slot = 1; slot <= LIM.members; slot++) {
      if (taken.has(slot)) continue
      const t = await newToken(slot)
      const rec: MemberRec = { id: randId(9), slot, nickname, role: 'member', tokenHash: t.hash, idemHash, joinedAt: ctx.now() }
      if (await ctx.store.create(K.member(r, slot), rec)) { // commit
        if (idemHash) { // parallel duplicate join: the lowest slot with this key wins, mine is withdrawn
          const dup = (await listMembers(ctx, r)).find((x) => x.idemHash === idemHash && x.slot < slot)
          if (dup) { await ctx.store.del(K.member(r, slot)); return rotate(dup) }
        }
        return { token: t.token, member: rec }
      }
    }
    if (taken.size >= LIM.members) break
  }
  throw new HttpError(409, 'room_full')
}

export async function submitNote(ctx: Ctx, r: string, me: MemberRec, text: string, mood: string | null, idem: string | null) {
  const cur = await settle(ctx, r)
  if (!cur) throw new HttpError(404, 'not_found')
  if (cur.meta.state === 'EXPIRED') throw new HttpError(410, 'expired')
  // With an Idempotency-Key the note id is derived from (member, key): parallel duplicates and later retries agree on one id.
  const idemHash = idem ? await sha256(me.id + ':' + idem) : null
  const nid = idemHash ? idemHash.slice(0, 18) : randId(9)
  let rec: SlotRec | null = null
  for (let k = 1; k <= LIM.notesPerMember; k++) { // own slots; also detects an idempotent retry
    const s = await ctx.store.get<SlotRec>(K.slot(r, me.id, k))
    if (s && idemHash && s.value.nid === nid) { rec = s.value; break }
  }
  if (!rec) {
    if (cur.meta.state !== 'COLLECTING') throw new HttpError(409, 'wrong_state', { state: cur.meta.state })
    const fresh: SlotRec = { nid, memberId: me.id, text, mood, idemHash, createdAt: ctx.now() }
    let at = 0
    for (let k = 1; k <= LIM.notesPerMember && !rec; k++) if (await ctx.store.create(K.slot(r, me.id, k), fresh)) { rec = fresh; at = k } // commit
    if (!rec && idemHash) for (let k = 1; k <= LIM.notesPerMember && !rec; k++) { // slots full of this very note (parallel duplicates)? then it already exists
      const s2 = await ctx.store.get<SlotRec>(K.slot(r, me.id, k))
      if (s2?.value.nid === nid) rec = s2.value
    }
    if (!rec) throw new HttpError(409, 'note_cap')
    if (idemHash && at) for (let k = 1; k < at; k++) { // a parallel duplicate may have committed a lower slot with the same id: lowest slot wins
      const other = await ctx.store.get<SlotRec>(K.slot(r, me.id, k))
      if (other?.value.nid === nid) { await ctx.store.del(K.slot(r, me.id, at)); rec = other.value; break }
    }
  }
  await project(ctx, r, rec)
  // Did the room lock while we were writing? Then the note only counts if the start included it.
  let m = (await load(ctx, r))?.meta
  if (m && m.state !== 'COLLECTING') m = (await settle(ctx, r))?.meta
  if (m && m.state !== 'COLLECTING' && !m.order.includes(rec.nid)) throw new HttpError(409, 'closed')
  return { noteId: rec.nid }
}

export async function hostStart(ctx: Ctx, r: string) {
  const cur = await settle(ctx, r) // guard first so a not-ready room stays COLLECTING
  if (cur?.meta.state === 'COLLECTING') {
    const g = await guardReady(ctx, r)
    if (!g.ok) throw new HttpError(409, 'not_ready', { members: g.members, notes: g.notes })
  }
  return transition(ctx, r, (m) => m.state === 'COLLECTING' || m.state === 'LOCKED', (m) => (m.state === 'LOCKED' ? null : { state: 'LOCKED', seed: randId(8) }))
}

export async function hostReveal(ctx: Ctx, r: string, layer: number) {
  const cur = await transition(ctx, r, (m) => m.layer === layer && (m.state === 'GUESSING' || m.state === 'REVEALING'),
    (m, now) => m.state === 'REVEALING' ? null : { state: 'REVEALING', revealAt: now + m.timing.countdownMs })
  return cur
}

export async function hostAdvance(ctx: Ctx, r: string, layer: number) {
  return transition(ctx, r, (m) => m.layer === layer && m.state === 'REVEALED', (m, now) => advancePatch(m, now))
}

export async function submitGuess(ctx: Ctx, r: string, me: MemberRec, layer: number, targetId: string) {
  const cur = await settle(ctx, r)
  if (!cur) throw new HttpError(404, 'not_found')
  const m = cur.meta
  if (m.state === 'EXPIRED') throw new HttpError(410, 'expired')
  if (m.state !== 'GUESSING' || m.layer !== layer || ctx.now() >= m.guessUntil!) throw new HttpError(409, 'wrong_state', { state: m.state })
  const nid = m.order[layer]!
  const author = await ctx.store.get<{ memberId: string }>(K.author(r, nid))
  if (author!.value.memberId === me.id) throw new HttpError(409, 'own_note')
  const members = await listMembers(ctx, r)
  if (targetId === me.id || !members.some((x) => x.id === targetId)) throw new HttpError(400, 'bad_target')
  const key = K.guess(r, layer, me.id)
  if (!(await ctx.store.create(key, { guessedId: targetId, at: ctx.now() } satisfies GuessRec))) throw new HttpError(409, 'already_guessed')
  const after = (await load(ctx, r))?.meta
  if (!after || after.state !== 'GUESSING' || after.layer !== layer) { // layer closed while writing: the guess is void
    await ctx.store.del(key)
    throw new HttpError(409, 'wrong_state', { state: after?.state })
  }
  const guessed = (await ctx.store.list(K.guesses(r, layer))).length
  if (guessed >= members.length - 1) { // everybody (except the author) has guessed: start the reveal now
    await transition(ctx, r, (x) => x.layer === layer && (x.state === 'GUESSING' || x.state === 'REVEALING' || x.state === 'REVEALED'),
      (x, now) => x.state === 'GUESSING' ? { state: 'REVEALING', revealAt: now + x.timing.countdownMs } : null).catch((e) => { if (!(e instanceof HttpError)) throw e })
  }
  return { locked: true }
}

export async function deleteRoom(ctx: Ctx, r: string) {
  for (let i = 0; i < 8; i++) {
    const cur = await load(ctx, r)
    if (!cur) throw new HttpError(404, 'not_found')
    if (cur.meta.state === 'EXPIRED' || (await commit(ctx, r, cur, { state: 'EXPIRED' })) === 'ok') { await purge(ctx, r, cur.meta.createdAt); return }
  }
  throw new HttpError(503, 'busy')
}

/* ───────── reads ───────── */

export function revealedUpTo(m: Meta, now: number): number {
  if (m.state === 'FINALE') return m.order.length - 1
  if (m.state === 'REVEALED' && now >= (m.revealAt ?? Infinity)) return m.layer
  if (m.state === 'GUESSING' || m.state === 'REVEALING' || m.state === 'REVEALED') return m.layer - 1
  return -1
}

/** Per-member snapshots for several members; everything shared is read once (used by HTTP and by the WebSocket hub). */
export async function snapshotFor(ctx: Ctx, r: string, cur: Loaded, who: MemberRec[]): Promise<Map<string, ReturnType<typeof viewOf>>> {
  const m = cur.meta, now = ctx.now()
  const members = await frozenMembers(ctx, r, m)
  const live = m.state === 'GUESSING' || m.state === 'REVEALING' || m.state === 'REVEALED'
  let note: { id: string; text: string; mood: string | null } | null = null
  let authorId: string | null = null
  if (live) {
    const info = await layerInfo(ctx, r, m, m.layer)
    note = { id: info.note.id, text: info.note.text, mood: info.note.mood }
    authorId = info.authorId // used only to compute the caller's own `iAmAuthor`
  }
  const guessing = m.state === 'GUESSING' || m.state === 'REVEALING'
  const progress = guessing ? { guessed: (await ctx.store.list(K.guesses(r, m.layer))).length, eligible: members.length - 1 } : null
  const collecting = m.state === 'COLLECTING' || m.state === 'LOCKED'
  const notes = collecting ? (await ctx.store.list(K.slots(r))).length : m.order.length
  const shared = {
    v: m.v, serverNow: now, state: m.state, recipient: m.recipient, occasion: m.occasion,
    members: members.map((x) => ({ id: x.id, nickname: x.nickname, host: x.role === 'host' })),
    counts: { members: members.length, notes },
    collectUntil: m.collectUntil, layer: m.layer, layerCount: m.order.length,
    guessUntil: m.guessUntil, revealAt: m.revealAt, holdUntil: m.holdUntil, note, progress,
  }
  const out = new Map<string, ReturnType<typeof viewOf>>()
  await Promise.all(who.map(async (me) => {
    const myGuess = guessing ? (await ctx.store.get<GuessRec>(K.guess(r, m.layer, me.id)))?.value.guessedId ?? null : null
    const myNotes: { id: string; text: string; mood: string | null }[] = []
    if (collecting) {
      const mine = await Promise.all([1, 2, 3].map((k) => ctx.store.get<SlotRec>(K.slot(r, me.id, k))))
      for (const x of mine) if (x) myNotes.push({ id: x.value.nid, text: x.value.text, mood: x.value.mood })
    }
    out.set(me.id, viewOf(shared, me, live && authorId === me.id, myGuess, myNotes))
  }))
  return out
}
function viewOf<S extends object>(shared: S, me: MemberRec, iAmAuthor: boolean, myGuess: string | null, myNotes: { id: string; text: string; mood: string | null }[]) {
  return { ...shared, me: { id: me.id, nickname: me.nickname, role: me.role }, iAmAuthor, myGuess, myNotes }
}
export async function snapshot(ctx: Ctx, r: string, me: MemberRec, cur: Loaded) {
  return (await snapshotFor(ctx, r, cur, [me])).get(me.id)!
}

/* ───────── retention sweeper (orphans, expired-but-untouched rooms) ───────── */

/** Expire + purge a room only if its retention deadline passed (or it is already EXPIRED). */
async function reap(ctx: Ctx, r: string): Promise<'alive' | 'purged' | 'gone'> {
  const cur = await load(ctx, r)
  if (!cur) return 'gone'
  if (cur.meta.state !== 'EXPIRED') {
    if (ctx.now() < cur.meta.expiresAt) return 'alive'
    if ((await commit(ctx, r, cur, { state: 'EXPIRED' })) !== 'ok') return 'alive' // somebody else moved it; look again next pass
  }
  await purge(ctx, r, cur.meta.createdAt)
  return 'purged'
}
const ORPHAN_GRACE_MS = 10 * 60_000 // an index entry younger than this may belong to a creation still in flight
export interface SweepStats { checked: number; purged: number; orphans: number }
/** Bounded pass over the retention index, rotating through it. Safe to run concurrently and after crashes. */
export async function sweep(ctx: Ctx, max = 40): Promise<SweepStats> {
  const stats: SweepStats = { checked: 0, purged: 0, orphans: 0 }
  const keys = await ctx.store.list(K.indexAll)
  if (!keys.length) return stats
  const start = ctx.sweepCursor % keys.length
  const batch = [...keys.slice(start), ...keys.slice(0, start)].slice(0, max)
  ctx.sweepCursor = start + batch.length
  for (const key of batch) {
    const r = key.split('/')[2]!
    stats.checked++
    const entry = await ctx.store.get<{ createdAt: number }>(key)
    if (!entry) continue
    const res = await reap(ctx, r) // expiry only: the sweeper must never advance a game nobody is watching
    if (res === 'alive') continue
    if (res === 'gone') { // no meta: finished purge, or a creation that crashed before its commit
      if (ctx.now() - entry.value.createdAt < ORPHAN_GRACE_MS) continue
      for (const k of await ctx.store.list(K.all(r))) await ctx.store.del(k)
      stats.orphans++
    } else stats.purged++
    await ctx.store.del(key)
  }
  return stats
}

export async function results(ctx: Ctx, r: string, cur: Loaded, only: number | null) {
  const m = cur.meta, upTo = revealedUpTo(m, ctx.now())
  if (only !== null && (only < 0 || only > upTo)) throw new HttpError(403, 'hidden')
  const all = await Promise.all(Array.from({ length: upTo + 1 }, (_, i) => readResult(ctx, r, i)))
  return { v: m.v, serverNow: ctx.now(), layers: only === null ? all : all.filter((l) => l.layer === only), scores: scoresOf(all), finale: m.state === 'FINALE' }
}
