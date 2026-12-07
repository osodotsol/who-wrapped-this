type Kid = Node | string | number | null | undefined | false
export interface Props {
  class?: string; text?: string; id?: string; on?: Record<string, (e: any) => void>
  css?: Record<string, string>; [k: string]: unknown
}
/** Tiny hyperscript. Strings always become text nodes (never HTML), so user text cannot inject markup. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, p: Props = {}, ...kids: Kid[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag)
  for (const [k, v] of Object.entries(p)) {
    if (v === undefined || v === null || v === false) continue
    if (k === 'class') el.className = String(v)
    else if (k === 'text') el.textContent = String(v)
    else if (k === 'on') for (const [ev, fn] of Object.entries(v as Record<string, (e: Event) => void>)) el.addEventListener(ev, fn)
    else if (k === 'css') for (const [n, val] of Object.entries(v as Record<string, string>)) el.style.setProperty(n, val) // CSSOM, allowed by a strict CSP
    else if (v === true) el.setAttribute(k, '')
    else el.setAttribute(k, String(v))
  }
  append(el, kids)
  return el
}
export function append(el: Element, kids: Kid[]) {
  for (const k of kids) if (k !== null && k !== undefined && k !== false) el.append(typeof k === 'object' ? k : document.createTextNode(String(k)))
}
export const clear = (el: Element) => { while (el.firstChild) el.firstChild.remove() }
/** Static trusted markup only (artwork). Never pass user text. */
export function svgFrom(markup: string): SVGSVGElement {
  const t = document.createElement('template')
  t.innerHTML = markup.trim()
  return t.content.firstElementChild as SVGSVGElement
}
export const reduced = () => typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches
export const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms))
/** Haptics only after the user has touched the page (browsers block it, and log a warning, before that). */
export const vibrate = (ms: number) => { try { if (navigator.userActivation?.hasBeenActive) navigator.vibrate?.(ms) } catch { /* unsupported */ } }

/** "47h 12m", "5m 03s", "12s" */
export function span(ms: number): string {
  const s = Math.max(0, Math.ceil(ms / 1000))
  const d = Math.floor(s / 86400), hr = Math.floor((s % 86400) / 3600), m = Math.floor((s % 3600) / 60), x = s % 60
  if (d >= 2) return `${d} days ${hr}h`
  if (hr >= 1 || d) return `${d * 24 + hr}h ${String(m).padStart(2, '0')}m`
  if (m >= 1) return `${m}m ${String(x).padStart(2, '0')}s`
  return `${x}s`
}
/** Floating display letters. The caller supplies a real text label, so the letters themselves are hidden from assistive tech. */
export function letters(word: string, cls = ''): HTMLElement {
  const w = h('span', { class: 'word ' + cls, 'aria-hidden': 'true', css: { '--n': String([...word].length) } })
  ;[...word].forEach((ch, i) => w.append(h('span', { class: ch === ' ' ? 'ch sp' : 'ch', css: { '--i': String(i), '--r': String(((i * 37) % 9) - 4) }, text: ch === ' ' ? ' ' : ch })))
  return w
}

/** "Maya (sim)" -> "M", "Ana Lucia" -> "AL". Decorative only: callers always show the full name as text too. */
export function initials(name: string): string {
  const w = name.replace(/\(sim\)$/i, '').trim().split(/\s+/).filter(Boolean)
  return ((w[0]?.[0] ?? '?') + (w.length > 1 ? w[w.length - 1]![0] : '')).toUpperCase()
}
const tone = (name: string) => [...name].reduce((n, c) => (n * 31 + c.codePointAt(0)!) >>> 0, 7) % 5
/** Initials avatar, hidden from assistive tech (the name is always rendered next to it). */
export const avatar = (name: string, cls = '') => h('span', { class: `av t${tone(name)} ${cls}`, 'aria-hidden': 'true', text: initials(name) })

/** Scroll emergence: `.rise` children get `.in` once visible. Without IntersectionObserver or with reduced motion, everything shows at once. */
export function rise(root: HTMLElement): () => void {
  const els = Array.from(root.querySelectorAll<HTMLElement>('.rise'))
  if (reduced() || typeof IntersectionObserver !== 'function') { els.forEach((e) => e.classList.add('in')); return () => {} }
  root.classList.add('motion')
  const io = new IntersectionObserver((es) => { for (const e of es) if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target) } }, { rootMargin: '0px 0px -8% 0px', threshold: 0.08 })
  els.forEach((e) => io.observe(e))
  return () => io.disconnect()
}
