import './styles.css'
import { demoScreen } from './ui/demo.ts'
import { homeScreen, scrollToSection } from './ui/home.ts'
import { createScreen } from './ui/create.ts'
import { giftsScreen } from './ui/gifts.ts'
import { joinScreen } from './ui/invite.ts'
import { mountRoom } from './ui/room.ts'
import { buildShell, setMode } from './ui/shell.ts'
import { loadSession } from './core/session.ts'
import { goneScene } from './ui/scenes.ts'
import { clear } from './ui/dom.ts'

const root = document.getElementById('app')!
const shell = buildShell(root)
const nav = (hash: string) => { if (location.hash === hash) route(); else location.hash = hash }
let dispose: (() => void) | null = null
let shown = ''

function route() {
  const hash = location.hash.replace(/^#/, '') || '/'
  const [path = '/', query = ''] = hash.split('?')
  const q = new URLSearchParams(query)
  const parts = path.split('/').filter(Boolean)
  const view = parts[0] ?? 'home'
  shell.closeMenu()
  // a section link on the page we are already showing only scrolls (no re-render, no focus jump to the top)
  if (view === 'home' && shown === 'home' && q.get('s')) { scrollToSection(q.get('s')!); return }
  dispose?.(); dispose = null
  window.scrollTo(0, 0)
  shown = view
  document.body.dataset.view = view
  setMode('site')
  for (const a of Array.from(document.querySelectorAll<HTMLAnchorElement>('[data-nav]'))) a.dataset.nav === view ? a.setAttribute('aria-current', 'page') : a.removeAttribute('aria-current')
  if (view === 'demo') return demoScreen(shell.main, nav, q.get('go') === '1')
  if (view === 'new') return createScreen(shell.main, nav, q.get('occ') ?? '')
  if (view === 'gifts') { dispose = giftsScreen(shell.main, nav); return }
  if (view === 'j' && parts[1] && parts[2]) return joinScreen(shell.main, nav, parts[1], parts[2], (q.get('for') ?? '').slice(0, 40))
  if (view === 'r' && parts[1]) {
    const s = loadSession(parts[1])
    if (!s) { clear(shell.main); const g = goneScene('lost', undefined, () => nav('#/')); shell.main.append(g.el); g.focusEl.focus(); return }
    dispose = mountRoom(shell, s, nav)
    return
  }
  document.body.dataset.view = 'home'
  dispose = homeScreen(shell.main, q.get('s'))
}
addEventListener('hashchange', route)
route()
