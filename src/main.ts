import './styles.css'
import { installFilters } from './ui/art.ts'
import { demoScreen } from './ui/demo.ts'
import { homeScreen, joinScreen, newScreen } from './ui/home.ts'
import { mountRoom } from './ui/room.ts'
import { buildShell } from './ui/shell.ts'
import { loadSession } from './core/session.ts'
import { goneScene } from './ui/scenes.ts'
import { clear } from './ui/dom.ts'

const root = document.getElementById('app')!
installFilters()
const shell = buildShell(root)
const nav = (hash: string) => { if (location.hash === hash) route(); else location.hash = hash }
let dispose: (() => void) | null = null

function route() {
  dispose?.(); dispose = null
  window.scrollTo(0, 0)
  const hash = location.hash.replace(/^#/, '') || '/'
  const [path, query = ''] = hash.split('?')
  const parts = path!.split('/').filter(Boolean)
  document.body.dataset.view = parts[0] ?? 'home'
  if (parts[0] === 'demo') return demoScreen(shell.main, nav, new URLSearchParams(query).get('go') === '1')
  if (parts[0] === 'new') return newScreen(shell.main, nav)
  if (parts[0] === 'j' && parts[1] && parts[2]) return joinScreen(shell.main, nav, parts[1], parts[2], (new URLSearchParams(query).get('for') ?? '').slice(0, 40))
  if (parts[0] === 'r' && parts[1]) {
    const s = loadSession(parts[1])
    if (!s) { clear(shell.main); const g = goneScene('lost', undefined, () => nav('#/')); shell.main.append(g.el); g.focusEl.focus(); return }
    dispose = mountRoom(shell, s, nav)
    return
  }
  homeScreen(shell.main)
}
addEventListener('hashchange', route)
route()
