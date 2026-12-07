// Local full-stack dev server for UI work and the UI end-to-end test: serves dist/ and runs the REAL app (createApp + Hub) on an
// in-memory Blobs fake, with a hand-rolled RFC 6455 WebSocket endpoint at /api/ws (same contract and Origin rule as index.ts).
// Why not `netlify dev`: its proxy rewrites Host, so the (correct) same-origin guard rejects every browser POST/WebSocket locally.
// Usage: npx vite build && node scripts/devserver.mjs [port]      (rate limits are relaxed unless STRICT_LIMITS=1)
import { createServer } from 'node:http'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { extname, join, normalize } from 'node:path'
import { createApp } from '../netlify/server/app.ts'
import { blobStore, memRaw } from '../netlify/server/lib/store.ts'

const PORT = Number(process.argv[2] ?? 8898)
const DIST = join(process.cwd(), 'dist')
const BIG = { cap: 1_000_000, perMs: 1 }
const app = createApp({ store: blobStore(memRaw()), ...(process.env.STRICT_LIMITS ? {} : { limits: { create: BIG, createAll: BIG, join: BIG, note: BIG, guess: BIG, read: BIG, host: BIG } }) })
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.svg': 'image/svg+xml', '.png': 'image/png', '.ico': 'image/x-icon', '.json': 'application/json', '.webp': 'image/webp', '.woff2': 'font/woff2', '.txt': 'text/plain; charset=utf-8' }

const server = createServer(async (req, res) => {
  try {
    const url = new URL(req.url, `http://${req.headers.host}`)
    if (url.pathname.startsWith('/api/')) {
      const chunks = []; for await (const c of req) chunks.push(c)
      const headers = new Headers(); for (const [k, v] of Object.entries(req.headers)) if (v !== undefined) headers.set(k, Array.isArray(v) ? v.join(',') : v)
      headers.set('x-nf-client-connection-ip', req.socket.remoteAddress ?? '127.0.0.1')
      const init = { method: req.method, headers }
      if (!['GET', 'HEAD'].includes(req.method)) init.body = Buffer.concat(chunks)
      const r = await app.handler(new Request(url, init))
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return
    }
    const rel = url.pathname === '/' ? '/index.html' : normalize(url.pathname).replace(/^(\.\.[/\\])+/, '')
    const body = await readFile(join(DIST, rel)).catch(() => null)
    if (!body) { res.writeHead(404, { 'content-type': 'text/plain' }); res.end('not found'); return }
    res.writeHead(200, { 'content-type': MIME[extname(rel)] ?? 'application/octet-stream', 'cache-control': 'no-store' }); res.end(body)
  } catch (e) { res.writeHead(500); res.end('dev server error: ' + (e?.name ?? 'Error')) }
})

/* ── minimal WebSocket server (text frames only; enough for the hub protocol) ── */
const frame = (op, payload) => {
  const p = Buffer.isBuffer(payload) ? payload : Buffer.from(payload)
  const h = p.length < 126 ? Buffer.from([0x80 | op, p.length]) : p.length < 65536 ? Buffer.from([0x80 | op, 126, p.length >> 8, p.length & 255]) : (() => { const b = Buffer.alloc(10); b[0] = 0x80 | op; b[1] = 127; b.writeBigUInt64BE(BigInt(p.length), 2); return b })()
  return Buffer.concat([h, p])
}
server.on('upgrade', (req, socket) => {
  const url = new URL(req.url, `http://${req.headers.host}`)
  const deny = (code, text) => { socket.end(`HTTP/1.1 ${code} ${text}\r\nConnection: close\r\n\r\n`) }
  const room = url.searchParams.get('room') ?? ''
  if (url.pathname !== '/api/ws' || String(req.headers.upgrade).toLowerCase() !== 'websocket') return deny(426, 'Upgrade Required')
  if (!/^[A-Za-z0-9_-]{22}$/.test(room)) return deny(400, 'Bad Request')
  const origin = req.headers.origin
  if (origin) { try { if (new URL(origin).host !== url.host) return deny(403, 'Forbidden') } catch { return deny(403, 'Forbidden') } }
  const key = req.headers['sec-websocket-key']
  socket.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${createHash('sha1').update(key + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`)
  socket.setNoDelay(true)
  let closed = false
  const sock = {
    send: (d) => { if (!closed) socket.write(frame(1, d)) },
    close: (code = 1000, reason = '') => { if (closed) return; closed = true; const r = Buffer.from(reason); const b = Buffer.alloc(2 + r.length); b.writeUInt16BE(code); r.copy(b, 2); socket.write(frame(8, b)); socket.end() },
  }
  const h = app.hub.open(room, sock)
  let buf = Buffer.alloc(0)
  socket.on('data', (d) => {
    buf = Buffer.concat([buf, d])
    for (;;) {
      if (buf.length < 2) return
      const op = buf[0] & 15, masked = !!(buf[1] & 128)
      let len = buf[1] & 127, off = 2
      if (len === 126) { if (buf.length < 4) return; len = buf.readUInt16BE(2); off = 4 } else if (len === 127) { if (buf.length < 10) return; len = Number(buf.readBigUInt64BE(2)); off = 10 }
      if (buf.length < off + (masked ? 4 : 0) + len) return
      const mask = masked ? buf.subarray(off, off + 4) : null; off += masked ? 4 : 0
      const data = Buffer.from(buf.subarray(off, off + len)); if (mask) for (let i = 0; i < data.length; i++) data[i] ^= mask[i & 3]
      buf = buf.subarray(off + len)
      if (op === 1) h.onMessage(data.toString('utf8'))
      else if (op === 8) { if (!closed) { closed = true; socket.write(frame(8, data.subarray(0, 2))); socket.end() } h.onClose(); return }
      else if (op === 9) socket.write(frame(10, data))
    }
  })
  socket.on('close', () => { closed = true; h.onClose() })
  socket.on('error', () => { closed = true; h.onClose() })
})
server.listen(PORT, '127.0.0.1', () => console.log(`dev server http://127.0.0.1:${PORT}  (dist/ + real app on in-memory store)`))
process.on('SIGTERM', () => { app.stop(); process.exit(0) })
