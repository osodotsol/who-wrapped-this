import { h } from './dom.ts'
import { mark, wordmark } from './art.ts'
import type { Status } from '../core/conn.ts'

export interface Shell { main: HTMLElement; badge: HTMLElement; live: HTMLElement; closeMenu(): void }

/** Floating rounded navigation (hidden during the live celebration), the connection badge, and a polite live region. */
export function buildShell(root: HTMLElement): Shell {
  const badge = h('span', { class: 'badge hidden', role: 'status', 'data-status': 'live' }, h('i', { 'aria-hidden': 'true' }), h('b', { text: 'Live' }))
  const live = h('div', { class: 'sr', 'aria-live': 'polite', 'aria-atomic': 'true' })
  const main = h('main', { id: 'stage', tabindex: '-1' })
  const links: [string, string, string][] = [['How it works', '#/?s=how', 'how'], ['Occasions', '#/?s=occasions', 'occasions'], ['My Gifts', '#/gifts', 'gifts']]
  const menu = h('div', { class: 'nav-menu', id: 'nav-menu' },
    h('ul', { class: 'nav-links' }, ...links.map(([t, href, k]) => h('li', {}, h('a', { href, 'data-nav': k, text: t })))),
    h('a', { class: 'btn primary nav-cta', href: '#/new', 'data-nav': 'new' }, 'Create a gift'))
  const toggle = h('button', { class: 'menu-btn', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'nav-menu', 'aria-label': 'Menu' }, h('span', { 'aria-hidden': 'true' }), h('span', { 'aria-hidden': 'true' }))
  const nav = h('header', { class: 'site-nav' },
    h('nav', { class: 'nav-in', 'aria-label': 'Main' },
      h('a', { class: 'brand', href: '#/', 'aria-label': 'Who Wrapped This? Home' }, mark(), wordmark()),
      toggle, menu))
  const setOpen = (on: boolean) => { nav.classList.toggle('open', on); toggle.setAttribute('aria-expanded', String(on)) }
  toggle.addEventListener('click', () => setOpen(!nav.classList.contains('open')))
  menu.addEventListener('click', (e) => { if ((e.target as Element).closest('a')) setOpen(false) })
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape' && nav.classList.contains('open')) { setOpen(false); toggle.focus() } })
  root.append(nav, main, badge, live)
  return { main, badge, live, closeMenu: () => setOpen(false) }
}

/** `site` (marketing, My Gifts, create, invitation, gift room) or `live` (immersive celebration: no site navigation). */
export const setMode = (mode: 'site' | 'live') => { document.body.dataset.mode = mode }

const LABEL: Record<Status, string> = { live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' }
export function setBadge(s: Shell, st: Status | null) {
  if (!st) { s.badge.classList.add('hidden'); return }
  s.badge.classList.remove('hidden')
  s.badge.dataset.status = st
  s.badge.querySelector('b')!.textContent = LABEL[st]
}
let lastMsg = ''
export function announce(s: Shell, msg: string) { if (msg === lastMsg) msg += '​'; lastMsg = msg; s.live.textContent = msg }
