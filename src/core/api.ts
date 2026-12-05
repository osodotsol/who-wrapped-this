export class ApiError extends Error {
  status: number
  code: string
  body: Record<string, unknown>
  constructor(status: number, code: string, body: Record<string, unknown> = {}) { super(code); this.status = status; this.code = code; this.body = body }
}
export interface CallOpts { token?: string; body?: unknown; idem?: string }

export async function call<T = any>(method: string, path: string, o: CallOpts = {}): Promise<T> {
  const headers: Record<string, string> = {}
  if (o.token) headers.authorization = 'Bearer ' + o.token
  if (o.idem) headers['idempotency-key'] = o.idem
  const init: RequestInit = { method, headers, cache: 'no-store' }
  if (o.body !== undefined) { headers['content-type'] = 'application/json'; init.body = JSON.stringify(o.body) }
  let r: Response
  try { r = await fetch(path, init) } catch { throw new ApiError(0, 'network') }
  let b: any = null
  try { b = await r.json() } catch { /* empty or not json */ }
  if (!r.ok) throw new ApiError(r.status, typeof b?.error === 'string' ? b.error : 'http_' + r.status, b ?? {})
  return b as T
}
export const randomKey = () => { const a = new Uint8Array(12); crypto.getRandomValues(a); return [...a].map((x) => x.toString(16).padStart(2, '0')).join('') }
