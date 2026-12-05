import type { Session } from './types.ts'

const mem = new Map<string, string>() // used when localStorage is unavailable (private mode)
const P = 'wwt.s.'
const store = {
  get(k: string) { try { return localStorage.getItem(k) } catch { return mem.get(k) ?? null } },
  set(k: string, v: string) { try { localStorage.setItem(k, v) } catch { mem.set(k, v) } },
  del(k: string) { try { localStorage.removeItem(k) } catch { mem.delete(k) } },
  keys(): string[] { try { return Object.keys(localStorage) } catch { return [...mem.keys()] } },
}
export const loadSession = (room: string): Session | null => {
  const raw = store.get(P + room)
  if (!raw) return null
  try { const s = JSON.parse(raw) as Session; return s && s.room === room && typeof s.token === 'string' ? s : null } catch { return null }
}
export const saveSession = (s: Session) => store.set(P + s.room, JSON.stringify(s))
export const dropSession = (room: string) => store.del(P + room)
export const listSessions = (): Session[] => store.keys().filter((k) => k.startsWith(P)).map((k) => loadSession(k.slice(P.length))).filter((x): x is Session => !!x).sort((a, b) => b.savedAt - a.savedAt)
