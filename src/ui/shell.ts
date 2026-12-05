import { h } from './dom.ts'
import type { Status } from '../core/conn.ts'

export interface Shell { main: HTMLElement; badge: HTMLElement; live: HTMLElement }
export function buildShell(root: HTMLElement): Shell {
  const badge = h('span', { class: 'badge hidden', role: 'status', 'data-status': 'live' }, h('i', { 'aria-hidden': 'true' }), h('b', { text: 'Live' }))
  const live = h('div', { class: 'sr', 'aria-live': 'polite', 'aria-atomic': 'true' })
  const main = h('main', { id: 'stage', tabindex: '-1' })
  root.append(
    h('header', { class: 'bar' },
      h('a', { class: 'brand', href: '#/', 'aria-label': 'Who Wrapped This? Home' }, h('span', { class: 'brand-mark', 'aria-hidden': 'true', text: '?' }), h('span', { text: 'Who Wrapped This?' })),
      badge),
    main, live)
  return { main, badge, live }
}
const LABEL: Record<Status, string> = { live: 'Live', reconnecting: 'Reconnecting', offline: 'Offline' }
export function setBadge(s: Shell, st: Status | null) {
  if (!st) { s.badge.classList.add('hidden'); return }
  s.badge.classList.remove('hidden')
  s.badge.dataset.status = st
  s.badge.querySelector('b')!.textContent = LABEL[st]
}
let lastMsg = ''
export function announce(s: Shell, msg: string) { if (msg === lastMsg) msg += '​'; lastMsg = msg; s.live.textContent = msg }
