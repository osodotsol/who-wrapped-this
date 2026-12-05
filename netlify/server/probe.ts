// N1 THROWAWAY PROBE - not production code. Loaded by index.ts ONLY when N1_PROBE_ENABLED=1.
// restart-marker: 1796421068
import { upgradeWebSocket, getWebSockets, onShutdown } from '@netlify/server'
import { getStore } from '@netlify/blobs'


const BOOT_ID = crypto.randomUUID()
const BOOT_AT = Date.now()
const store = getStore({ name: 'n1-probe', consistency: 'strong' })
type Sock = { readyState: number; send(s: string): void }
const rooms = new Map<string, Set<Sock>>()
const json = (o: unknown, status = 200) =>
  new Response(JSON.stringify(o), { status, headers: { 'content-type': 'application/json', 'cache-control': 'no-store' } })

async function publicState(room: string) {
  const { blobs } = await store.list({ prefix: `${room}/msg/` })
  const msgs = []
  for (const b of blobs.sort((a, b) => a.key.localeCompare(b.key))) {
    const m = (await store.get(b.key, { type: 'json' })) as { seq: number; id: string; text: string } | null
    if (m) msgs.push({ seq: m.seq, id: m.id, text: m.text }) // NEVER includes author
  }
  const reveal = (await store.get(`${room}/reveal`, { type: 'json' })) as { at: number } | null
  return { msgs, revealAt: reveal?.at ?? null }
}

async function addMessage(room: string, text: string, author: string) {
  for (let seq = 1; seq < 200; seq++) {
    const key = `${room}/msg/${String(seq).padStart(5, '0')}`
    const id = crypto.randomUUID()
    const r = await store.setJSON(key, { seq, id, text, author }, { onlyIfNew: true })
    if (r.modified) return { seq, id, text }
  }
  throw new Error('no slot')
}

async function revealAuthors(room: string) {
  const at = Date.now() + 2000
  const r = await store.setJSON(`${room}/reveal`, { at }, { onlyIfNew: true })
  if (!r.modified) return (await store.get(`${room}/reveal`, { type: 'json' })) as { at: number }
  return { at }
}

async function authors(room: string) {
  const { blobs } = await store.list({ prefix: `${room}/msg/` })
  const out: Record<string, string> = {}
  for (const b of blobs) {
    const m = (await store.get(b.key, { type: 'json' })) as { id: string; author: string }
    out[m.id] = m.author
  }
  return out
}

function broadcast(room: string, payload: unknown) {
  const s = JSON.stringify(payload)
  for (const ws of rooms.get(room) ?? []) if (ws.readyState === 1) ws.send(s)
}

export default async function probe(req: Request) {
  const url = new URL(req.url)
  if (url.pathname === '/api/health') return json({ ok: true, boot: BOOT_ID, bootAt: BOOT_AT, uptimeMs: Date.now() - BOOT_AT })

  if (url.pathname === '/api/cas') {
    const k = `cas/${url.searchParams.get('t') ?? Date.now()}`
    const a = await store.setJSON(k, { v: 1 }, { onlyIfNew: true })
    const b = await store.setJSON(k, { v: 2 }, { onlyIfNew: true })
    const stale = a.etag!
    const c = await store.setJSON(k, { v: 3 }, { onlyIfMatch: stale })
    const d = await store.setJSON(k, { v: 4 }, { onlyIfMatch: stale }) // stale now
    let e: { modified: boolean } = { modified: true }; let missingErr: string | null = null
    try { e = await store.setJSON(`${k}-missing`, { v: 5 }, { onlyIfMatch: 'bogus' }) } catch (err) { e = { modified: false }; missingErr = String((err as Error).message).slice(0, 80) }
    const final = await store.get(k, { type: 'json' })
    await store.delete(k)
    return json({ firstNew: a.modified, secondNew: b.modified, matchFresh: c.modified, matchStale: d.modified, matchOnMissing: e.modified, missingErr, final })
  }

  if (url.pathname === '/api/state') return json(await publicState(url.searchParams.get('room') ?? 'r1'))

  if (url.pathname === '/api/author') { // must be refused until reveal time has passed
    const room = url.searchParams.get('room') ?? 'r1'
    const st = await publicState(room)
    if (!st.revealAt || Date.now() < st.revealAt) return json({ error: 'hidden until reveal' }, 403)
    return json(await authors(room))
  }

  if (url.pathname === '/api/cleanup') {
    const room = url.searchParams.get('room') ?? 'r1'
    const { blobs } = await store.list({ prefix: `${room}/` })
    for (const b of blobs) await store.delete(b.key)
    return json({ deleted: blobs.length })
  }

  if (url.pathname === '/ws' && req.headers.get('upgrade') === 'websocket') {
    const room = url.searchParams.get('room') ?? 'r1'
    const { socket, response } = upgradeWebSocket(req)
    const set: Set<Sock> = rooms.get(room) ?? new Set(); rooms.set(room, set); set.add(socket)
    socket.onopen = async () => socket.send(JSON.stringify({ type: 'hello', boot: BOOT_ID, state: await publicState(room) }))
    socket.onmessage = async (ev) => {
      try {
        const m = JSON.parse(String(ev.data))
        if (m.type === 'post') {
          const saved = await addMessage(room, String(m.text).slice(0, 200), String(m.author))
          broadcast(room, { type: 'msg', ...saved })
        } else if (m.type === 'reveal') {
          const r = await revealAuthors(room)
          broadcast(room, { type: 'reveal', at: r.at, serverNow: Date.now() })
        } else if (m.type === 'sync') socket.send(JSON.stringify({ type: 'state', state: await publicState(room) }))
      } catch (e) { socket.send(JSON.stringify({ type: 'error', error: String(e) })) }
    }
    socket.onclose = () => set.delete(socket)
    return response
  }
  return new Response('N1 probe', { status: 200 })
}

onShutdown(() => { for (const ws of getWebSockets()) ws.close(1012, 'Server restarting') })
