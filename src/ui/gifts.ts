import { ApiError, call } from '../core/api.ts'
import { dropSession, listSessions } from '../core/session.ts'
import type { Session, Snap } from '../core/types.ts'
import { seal } from './art.ts'
import { clear, h, span } from './dom.ts'
import { footer } from './home.ts'
import { OCCASION_COPY, OCCASION_LABEL } from './text.ts'

type Kind = 'checking' | 'collecting' | 'live' | 'done' | 'expired' | 'signedout' | 'pending' | 'unknown'
type Filter = 'all' | 'active' | 'done' | 'expired'
interface Rec { s: Session; kind: Kind; snap: Snap | null; at: number }
const GROUP: Record<Kind, Filter> = { checking: 'active', collecting: 'active', live: 'active', pending: 'active', unknown: 'active', done: 'done', expired: 'expired', signedout: 'expired' }

/** Gifts created or joined in THIS browser (localStorage `wwt.s.*`). Each status is read from the server with that gift's own token. */
export function giftsScreen(main: HTMLElement, nav: (h: string) => void): () => void {
  clear(main)
  let alive = true, filter: Filter = 'all'
  const recs: Rec[] = listSessions().map((s) => ({ s, kind: s.token ? 'checking' : 'pending', snap: null, at: 0 }))
  const h1 = h('h1', { class: 'gifts-h1', tabindex: '-1', text: 'My Gifts' })
  const list = h('ul', { class: 'gift-list', 'aria-live': 'polite' })
  const filters = h('div', { class: 'filters', role: 'group', 'aria-label': 'Show' })
  const FILTERS: [Filter, string][] = [['all', 'All'], ['active', 'Active'], ['done', 'Completed'], ['expired', 'Expired']]

  const statusOf = (r: Rec): [string, string] => {
    const s = r.snap
    switch (r.kind) {
      case 'checking': return ['Checking…', 'muted']
      case 'pending': return ['Joining not finished', 'warn']
      case 'collecting': return [s && s.collectUntil > r.at ? `Collecting notes · closes in ${span(s.collectUntil - r.at)}` : 'Collecting notes · ready to start', 'open']
      case 'live': return ['Celebration in progress', 'live']
      case 'done': return ['Completed', 'done']
      case 'expired': return ['Expired or deleted', 'muted']
      case 'signedout': return ['This browser is no longer signed in', 'muted']
      default: return ['Couldn’t check right now', 'warn']
    }
  }
  const action = (r: Rec): HTMLElement | null => {
    const open = (t: string) => h('a', { class: 'btn primary sm', href: `#/r/${r.s.room}` }, t)
    switch (r.kind) {
      case 'collecting': return open(r.s.role === 'host' ? 'Open gift room' : 'Open gift')
      case 'live': return open('Join the celebration')
      case 'done': return open('View memories')
      case 'pending': return open('Finish joining')
      case 'unknown': return open('Open anyway')
      case 'expired': case 'signedout': return h('button', { class: 'btn ghost sm', type: 'button', on: { click: () => { dropSession(r.s.room); recs.splice(recs.indexOf(r), 1); draw() } } }, 'Remove from this browser')
      default: return null
    }
  }
  function card(r: Rec): HTMLElement {
    const s = r.snap
    const occ = s?.occasion ?? ''
    const name = s?.recipient ?? (r.s.title || r.s.forName || 'A gift')
    const role = r.s.role === 'host' ? 'Organizer' : r.s.recipient ? 'Guest of honour' : 'Contributor'
    const [label, tone] = statusOf(r)
    const counts = s ? `${s.counts.members} ${s.counts.members === 1 ? 'person' : 'people'} · ${s.counts.notes} ${s.counts.notes === 1 ? 'note' : 'notes'}` : ''
    return h('li', { class: `gift-row tone-${OCCASION_COPY[occ]?.tone ?? 'ink'}` },
      h('span', { class: 'gr-mono', 'aria-hidden': 'true', text: [...name][0]?.toUpperCase() ?? '?' }),
      h('div', { class: 'gr-main' },
        h('h2', { class: 'gr-title' }, 'For ', h('em', { text: name })),
        h('p', { class: 'gr-meta' }, ...[occ ? OCCASION_LABEL[occ] : null, role, r.s.demo ? 'Demo' : null].filter(Boolean).flatMap((x, i) => i ? [h('span', { class: 'sep', 'aria-hidden': 'true', text: '·' }), x!] : [x!])),
        h('p', { class: `gr-status st-${tone}` }, h('i', { 'aria-hidden': 'true' }), label),
        counts ? h('p', { class: 'gr-counts', text: counts }) : null),
      h('div', { class: 'gr-act' }, action(r)))
  }
  function draw() {
    if (!alive) return
    clear(filters)
    for (const [f, t] of FILTERS) {
      const n = f === 'all' ? recs.length : recs.filter((r) => GROUP[r.kind] === f).length
      filters.append(h('button', { class: 'filter' + (filter === f ? ' on' : ''), type: 'button', 'aria-pressed': String(filter === f), on: { click: () => { filter = f; draw() } } }, t, h('span', { class: 'n', text: String(n) })))
    }
    clear(list)
    const shown = recs.filter((r) => filter === 'all' || GROUP[r.kind] === filter)
    for (const r of shown) list.append(card(r))
    if (recs.length && !shown.length) list.append(h('li', { class: 'gift-none', text: 'Nothing in this view.' }))
    filters.hidden = !recs.length; empty.hidden = !!recs.length
  }
  async function check(r: Rec) {
    if (!r.s.token) return
    try {
      const t0 = Date.now()
      const s = await call<Snap>('GET', `/api/rooms/${r.s.room}`, { token: r.s.token })
      r.snap = s; r.at = s.serverNow + (Date.now() - t0) / 2
      r.kind = s.state === 'COLLECTING' ? 'collecting' : s.state === 'FINALE' ? 'done' : s.state === 'EXPIRED' ? 'expired' : 'live'
    } catch (e) {
      r.kind = e instanceof ApiError && (e.status === 404 || e.status === 410) ? 'expired' : e instanceof ApiError && e.status === 401 ? (r.s.idem ? 'pending' : 'signedout') : 'unknown'
    }
    draw()
  }

  const empty = h('div', { class: 'gifts-empty' }, seal('seal lg'),
    h('h2', { text: 'No gifts on this browser yet' }),
    h('p', { text: 'Gifts you create or join here will appear on this page, so you can come back to them later.' }),
    h('div', { class: 'cta-row center' }, h('a', { class: 'btn primary', href: '#/new' }, 'Create a gift'), h('a', { class: 'btn outline', href: '#/demo' }, 'Try the demo')))
  main.append(h('div', { class: 'gifts-page' },
    h('section', { class: 'gifts' },
      h('header', { class: 'gifts-head' },
        h('div', {}, h('p', { class: 'eyebrow', text: 'Your gifting space' }), h1, h('p', { class: 'sec-lede', text: 'Gifts you organized, joined or are being celebrated with, on this browser.' })),
        h('a', { class: 'btn primary', href: '#/new' }, 'Create another gift')),
      filters, list, empty,
      h('aside', { class: 'gifts-note' },
        h('h2', { text: 'Saved on this browser only' }),
        h('p', { text: 'There are no accounts, so this list lives in this browser. Another device, a private window or clearing site data won’t show these gifts. Online rooms are deleted automatically: 3 days after an unstarted gift closes, 7 days after a celebration. Download the keepsake to keep the notes for good.' }))),
    footer()))
  draw()
  void Promise.all(recs.map(check))
  h1.focus({ preventScroll: true })
  void nav
  return () => { alive = false }
}
