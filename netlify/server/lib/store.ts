/** Minimal storage port. Commit points are `create` (once) and `cas` (versioned). */
export interface Store {
  get<T>(key: string): Promise<{ value: T; etag: string } | null>
  /** onlyIfNew. true = this call created it. */
  create(key: string, value: unknown): Promise<boolean>
  /** onlyIfMatch. 'missing' also covers the N1 quirk (Blobs throws 404 for a conditional write on a missing key). */
  cas(key: string, value: unknown, etag: string): Promise<'ok' | 'conflict' | 'missing'>
  del(key: string): Promise<void>
  list(prefix: string): Promise<string[]>
}

/** The subset of @netlify/blobs `Store` used here (also implemented by the in-memory fake). */
export interface RawBlobs {
  getWithMetadata(key: string, opts: { type: 'json' }): Promise<{ data: unknown; etag: string } | null>
  setJSON(key: string, value: unknown, opts?: { onlyIfNew?: boolean; onlyIfMatch?: string }): Promise<{ modified: boolean; etag?: string }>
  delete(key: string): Promise<void>
  list(opts: { prefix: string }): Promise<{ blobs: { key: string }[] }>
}

const is404 = (e: unknown) => {
  const x = e as { status?: number; message?: string }
  return x?.status === 404 || /\b404\b/.test(String(x?.message ?? ''))
}

export function blobStore(raw: RawBlobs): Store {
  return {
    async get<T>(key: string) {
      const r = await raw.getWithMetadata(key, { type: 'json' })
      return r ? { value: r.data as T, etag: r.etag } : null
    },
    async create(key, value) {
      return (await raw.setJSON(key, value, { onlyIfNew: true })).modified
    },
    async cas(key, value, etag) {
      try {
        return (await raw.setJSON(key, value, { onlyIfMatch: etag })).modified ? 'ok' : 'conflict'
      } catch (e) {
        if (is404(e)) return 'missing'
        throw e
      }
    },
    async del(key) { await raw.delete(key) },
    async list(prefix) { return (await raw.list({ prefix })).blobs.map((b) => b.key).sort() },
  }
}

/** In-memory fake mirroring the Blobs semantics observed in N1 (evidence/smoke-main.log), incl. the 404 quirk. */
export function memRaw(): RawBlobs & { dump(): Map<string, string> } {
  const m = new Map<string, { d: string; e: number }>()
  let c = 0
  const tick = () => new Promise<void>((r) => setImmediate(r)) // let parallel callers interleave
  return {
    dump: () => new Map([...m].map(([k, v]) => [k, v.d])),
    async getWithMetadata(key) {
      await tick()
      const x = m.get(key)
      return x ? { data: JSON.parse(x.d), etag: String(x.e) } : null
    },
    async setJSON(key, value, o = {}) {
      await tick()
      const x = m.get(key)
      if (o.onlyIfNew && x) return { modified: false }
      if (o.onlyIfMatch !== undefined) {
        if (!x) throw Object.assign(new Error('BlobsInternalError: Netlify Blobs has generated an internal error (404 status code)'), { status: 404 })
        if (String(x.e) !== o.onlyIfMatch) return { modified: false }
      }
      const e = ++c
      m.set(key, { d: JSON.stringify(value), e })
      return { modified: true, etag: String(e) }
    },
    async delete(key) { await tick(); m.delete(key) },
    async list({ prefix }) { await tick(); return { blobs: [...m.keys()].filter((k) => k.startsWith(prefix)).map((key) => ({ key })) } },
  }
}
