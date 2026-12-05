import { onShutdown, upgradeWebSocket, type Config } from '@netlify/server'
import { getStore } from '@netlify/blobs'
import { createApp } from './app.ts'
import { blobStore, type RawBlobs } from './lib/store.ts'

export const config: Config = { size: 'small', scale: { max: 1 } }

// Production wiring: real Blobs, real clock, real timers, no timing overrides. Lazy so importing this module never needs Blobs credentials.
let app: ReturnType<typeof createApp> | null = null
const blobs = () => getStore({ name: 'wwt', consistency: 'strong' }) // cheap handle; env is resolved on first call
const lazy: RawBlobs = {
  async getWithMetadata(key, o) {
    const r = await blobs().getWithMetadata(key, o)
    return r && r.etag ? { data: r.data, etag: r.etag } : null
  },
  async setJSON(key, value, o) {
    const b = blobs()
    const r = o?.onlyIfMatch !== undefined ? await b.setJSON(key, value, { onlyIfMatch: o.onlyIfMatch }) : o?.onlyIfNew ? await b.setJSON(key, value, { onlyIfNew: true }) : await b.setJSON(key, value)
    return r.etag === undefined ? { modified: r.modified } : { modified: r.modified, etag: r.etag }
  },
  async delete(key) { await blobs().delete(key) },
  async list(o) { return { blobs: (await blobs().list(o)).blobs.map((b) => ({ key: b.key })) } },
}
const getApp = () => {
  if (!app) { app = createApp({ store: blobStore(lazy) }); app.startBackground() }
  return app
}
onShutdown(() => { app?.hub.closeAll(1012, 'restarting') })

/** GET /api/ws?room=<id> -> authenticated read-only subscription (first frame must be {type:'auth', token}). */
function handleWs(req: Request): Response {
  const url = new URL(req.url)
  const room = url.searchParams.get('room') ?? ''
  const origin = req.headers.get('origin')
  const json = (status: number, error: string) => new Response(JSON.stringify({ error }), { status, headers: { 'content-type': 'application/json' } })
  if (req.headers.get('upgrade')?.toLowerCase() !== 'websocket') return json(426, 'upgrade_required')
  if (!/^[A-Za-z0-9_-]{22}$/.test(room)) return json(400, 'invalid_room')
  if (origin) { try { if (new URL(origin).host !== url.host) return json(403, 'bad_origin') } catch { return json(403, 'bad_origin') } }
  const { socket, response } = upgradeWebSocket(req, { idleTimeout: 30 })
  const h = getApp().hub.open(room, socket)
  socket.onmessage = (ev) => h.onMessage(typeof ev.data === 'string' ? ev.data : '')
  socket.onclose = () => h.onClose()
  socket.onerror = () => h.onClose()
  return response
}

// N1 probe: unauthenticated and mutating. Reachable ONLY when N1_PROBE_ENABLED=1 (never on a public deploy).
const PROBE_PATHS = new Set(['/api/cas', '/api/state', '/api/author', '/api/cleanup', '/ws'])
let probe: ((req: Request) => Promise<Response>) | null = null

export default async (req: Request): Promise<Response> => {
  const { pathname } = new URL(req.url)
  if (PROBE_PATHS.has(pathname)) {
    if (process.env.N1_PROBE_ENABLED !== '1') return new Response(JSON.stringify({ error: 'not_found' }), { status: 404, headers: { 'content-type': 'application/json' } })
    probe ??= (await import('./probe.ts')).default
    return probe(req)
  }
  if (pathname === '/api/ws') return handleWs(req)
  return getApp().handler(req)
}
