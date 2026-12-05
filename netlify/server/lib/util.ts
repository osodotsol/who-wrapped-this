export const LIM = {
  members: 30, notesPerMember: 3, noteChars: 280, nickChars: 20, recipientChars: 40,
  bodyBytes: 2048, minMembers: 3, minNotes: 3,
  wsPerMember: 5, wsPerRoom: 150, wsTotal: 1000, wsMsgBytes: 1024, wsMsgPerSec: 20, wsAuthMs: 5000, wsIdleMs: 120_000,
} as const
export const DAY = 86_400_000
export const DEFAULT_TIMING = { guessMs: 45_000, countdownMs: 5_000, holdMs: 8_000 }
export const OCCASIONS = ['birthday', 'anniversary', 'farewell', 'thanks', 'congrats', 'other']
export const MOODS = ['🎉', '💛', '😂', '🥹', '🔥', '✨']

export class HttpError extends Error {
  status: number
  code: string
  extra: Record<string, unknown>
  constructor(status: number, code: string, extra: Record<string, unknown> = {}) {
    super(code)
    this.status = status
    this.code = code
    this.extra = extra
  }
}

const enc = new TextEncoder()
export const b64u = (b: Uint8Array) =>
  btoa(String.fromCharCode(...b)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
export const randId = (bytes = 16) => b64u(crypto.getRandomValues(new Uint8Array(bytes)))
export async function sha256(s: string): Promise<string> {
  const d = await crypto.subtle.digest('SHA-256', enc.encode(s))
  return [...new Uint8Array(d)].map((x) => x.toString(16).padStart(2, '0')).join('')
}
export function safeEq(a: string, b: string): boolean {
  if (a.length !== b.length) return false
  let r = 0
  for (let i = 0; i < a.length; i++) r |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return r === 0
}
export const pad = (n: number, w = 2) => String(n).padStart(w, '0')

/** Deterministic seeded shuffle (FNV-1a -> mulberry32 -> Fisher-Yates). */
export function shuffle<T>(arr: T[], seed: string): T[] {
  let h = 2166136261
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619) }
  let a = h >>> 0
  const rnd = () => { a = (a + 0x6d2b79f5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296 }
  const out = arr.slice()
  for (let i = out.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [out[i], out[j]] = [out[j]!, out[i]!] }
  return out
}

/** Trim, strip control chars (keeps \n), enforce length. Returns null if invalid. */
export function cleanText(v: unknown, min: number, max: number, multiline = false): string | null {
  if (typeof v !== 'string') return null
  // eslint-disable-next-line no-control-regex
  const s = v.replace(multiline ? /[\u0000-\u0009\u000b-\u001f\u007f]/g : /[\u0000-\u001f\u007f]/g, '').trim()
  const len = [...s].length
  return len >= min && len <= max ? s : null
}
