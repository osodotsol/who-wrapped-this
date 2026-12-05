import { ApiError, call } from '../core/api.ts'
import { Clock } from '../core/clock.ts'
import { Connection, type Status } from '../core/conn.ts'
import { Feed, sceneKey } from '../core/feed.ts'
import { dropSession, saveSession } from '../core/session.ts'
import { buildKeepsake, slug } from '../core/keepsake.ts'
import { dropBots, loadBots, startDriver } from './demo.ts'
import { OCCASION_LABEL } from './text.ts'
import type { Frame, Reveal, Session, Snap } from '../core/types.ts'
import { clear, h } from './dom.ts'
import { announce, setBadge, type Shell } from './shell.ts'
import { collectScene, finaleScene, goneScene, guessScene, lockedScene, revealScene, revealedScene, type Ctx, type SceneInst } from './scenes.ts'

export const inviteLink = (s: Session) => `${location.origin}${location.pathname}#/j/${s.room}/${s.invite}?for=${encodeURIComponent(s.title || s.forName)}`

/** One live room: snapshot + socket + HTTP fallback, scene switching, and recovery. Returns a disposer. */
export function mountRoom(shell: Shell, sess0: Session, nav: (hash: string) => void): () => void {
  let sess: Session = { ...sess0 }
  const clock = new Clock(), feed = new Feed()
  let conn: Connection | null = null
  let cur: { key: string; inst: SceneInst } | null = null
  let dead = false, fetchingResults = false
  const stage = h('div', { class: 'stage' })
  clear(shell.main)
  if (sess.demo) shell.main.append(h('p', { class: 'demo-banner', 'data-t': 'demo-banner', role: 'note' }, h('b', { text: 'DEMO · ' }), 'Maya, Theo, Priya and Jonas (sim) are simulated. The room, timers and reveals are real.'))
  shell.main.append(stage)
  const say = (m: string) => announce(shell, m)
  const path = (sub = '') => `/api/rooms/${sess.room}${sub}`

  /* ── data in ── */
  const apply = (s: Snap, reveals?: Reveal[]) => {
    const changed = feed.offer(s, reveals)
    if (s.recipient && sess.title !== s.recipient) { sess = { ...sess, title: s.recipient }; saveSession(sess) }
    if (changed || reveals?.length) render()
    void ensureResults()
  }
  const refresh = async () => {
    const t0 = Date.now()
    const s = await call<Snap>('GET', path(), { token: sess.token })
    clock.observe(s.serverNow, t0, Date.now())
    apply(s)
  }
  /** Reveals normally ride on the WebSocket; if we hold a snapshot that needs more than we have, fetch them over HTTP. */
  async function ensureResults() {
    const s = feed.snap
    if (!s || fetchingResults) return
    const need = s.state === 'FINALE' ? s.layerCount : s.state === 'REVEALED' ? s.layer + 1 : 0
    if (!need || [...Array(need).keys()].every((i) => feed.reveals.has(i))) return
    fetchingResults = true
    try {
      const r = await call<{ layers: Reveal[] }>('GET', path('/results'), { token: sess.token })
      for (const l of r.layers) feed.reveals.set(l.layer, l)
      render()
    } catch { /* the next snapshot retries */ } finally { fetchingResults = false }
  }
  const onFrame = (f: Frame) => {
    clock.observeFrame(f.serverNow, Date.now())
    apply(f.snapshot, f.reveals)
  }

  /* ── scenes ── */
  const ctx: Ctx = {
    feed, sess, now: () => clock.now(), announce: say, nav,
    link: () => inviteLink(sess),
    act: {
      note: async (text, mood, key) => { await call('POST', path('/notes'), { token: sess.token, body: mood ? { text, mood } : { text }, idem: key }); await refresh() },
      guess: async (layer, memberId) => { await call('POST', path('/guess'), { token: sess.token, body: { layer, memberId } }); await refresh(); conn?.sync() },
      start: async () => { apply(await call<Snap>('POST', path('/start'), { token: sess.token, body: {} })) },
      reveal: async (layer) => { await call('POST', path('/reveal'), { token: sess.token, body: { layer } }); await refresh() },
      advance: async (layer) => { await call('POST', path('/advance'), { token: sess.token, body: { layer } }); await refresh() },
      del: async (after = '#/') => { await call('DELETE', path(), { token: sess.token }); stopDemo?.(); dropBots(sess.room); dropSession(sess.room); nav(after) },
    },
    keepsake: () => {
      const s = feed.snap
      if (!s) return
      const name = new Map(s.members.map((m) => [m.id, m.nickname]))
      const layers = [...feed.reveals.values()].sort((a, b) => a.layer - b.layer).map((r) => ({ layer: r.layer + 1, text: r.text, mood: feed.moods.get(r.layer) ?? null, author: name.get(r.authorId) ?? 'Someone', right: r.guesses.filter((g) => g.correct).length, total: r.guesses.length }))
      const date = new Date(clock.now()).toLocaleDateString('en', { year: 'numeric', month: 'long', day: 'numeric' })
      const html = buildKeepsake({ recipient: s.recipient, occasion: OCCASION_LABEL[s.occasion] ?? s.occasion, date, crew: s.members.map((m) => m.nickname), layers, demo: sess.demo === true })
      const url = URL.createObjectURL(new Blob([html], { type: 'text/html' }))
      const a = h('a', { href: url, download: `gift-for-${slug(s.recipient)}.html` })
      document.body.append(a); a.click(); a.remove()
      setTimeout(() => URL.revokeObjectURL(url), 10_000)
      say('Keepsake downloaded')
    },
  }
  let stopDemo: (() => void) | null = null
  if (sess.demo) {
    const bots = loadBots(sess.room)
    if (bots) stopDemo = startDriver(sess, bots)
    shell.main.dataset.demo = '1'
  } else delete shell.main.dataset.demo
  const swap = (key: string, inst: SceneInst) => {
    cur?.inst.el.remove()
    cur = { key, inst }
    inst.el.classList.add('enter')
    clear(stage); stage.append(inst.el)
    window.scrollTo(0, 0)
    inst.focusEl.focus({ preventScroll: true })
    say(inst.label)
  }
  const gone = (kind: 'expired' | 'missing' | 'lost' | 'busy', retry?: () => void) => {
    conn?.stop(); setBadge(shell, null)
    swap('gone:' + kind, goneScene(kind, retry, () => nav('#/')))
  }
  function render() {
    const s = feed.snap
    if (dead || !s) return
    if (s.state === 'EXPIRED') return gone('expired')
    const key = sceneKey(s)
    if (cur && cur.key === key) { cur.inst.update(); return }
    const make = { collect: () => collectScene(ctx), locked: () => lockedScene(), finale: () => finaleScene(ctx) }[key as 'collect'] ?? (key.startsWith('guess') ? () => guessScene(ctx) : key.startsWith('reveal:') ? () => revealScene(ctx) : () => revealedScene(ctx))
    swap(key, make())
  }

  /* ── recovery ── */
  /** 401: the token is gone. A join retry with our saved Idempotency-Key rotates it for the same member (works after the game started too). */
  async function recover(): Promise<boolean> {
    if (!sess.idem || !sess.invite) return false
    try {
      const j = await call<{ token: string }>('POST', path('/join'), { body: { inviteCode: sess.invite, nickname: sess.nick }, idem: sess.idem })
      sess = { ...sess, token: j.token, savedAt: Date.now() }; ctx.sess = sess; saveSession(sess)
      return true
    } catch { return false }
  }
  const fail = async (e: unknown, again: () => Promise<void>) => {
    if (!(e instanceof ApiError)) return
    if (e.status === 401 && (await recover())) return again()
    if (e.status === 401) return gone('lost')
    if (e.status === 404) { dropSession(sess.room); return gone('missing') }
    if (e.status === 410) { dropSession(sess.room); return gone('expired') }
  }

  async function boot() {
    for (let i = 0; !dead; i++) {
      try { await refresh(); break } catch (e) {
        if (e instanceof ApiError && e.status && e.status !== 429 && e.status < 500) return fail(e, boot)
        if (i === 0) { swap('wait', goneScene('busy')); stage.querySelector('h1')!.textContent = 'Reconnecting…'; stage.querySelector('p')!.textContent = "We can't reach the server yet. Trying again." }
        await new Promise((r) => setTimeout(r, Math.min(8000, 800 * (i + 1))))
      }
    }
    if (dead) return
    conn = new Connection({
      url: `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}/api/ws?room=${sess.room}`,
      token: sess.token,
      onFrame, onStatus: (st: Status) => setBadge(shell, st),
      onPong: (serverNow, sentAt, recvAt) => clock.observe(serverNow, sentAt, recvAt),
      onTerminal: async (code) => {
        if (code === 4401) { if (await recover()) { conn?.stop(); conn = null; return boot() } return gone('lost') }
        if (code === 4404) return gone('missing')
        if (code === 4410) return gone('expired')
        return gone('busy', () => { void boot() })
      },
      poll: () => refresh().catch((e) => fail(e, boot)),
      wantSync: () => { const st = feed.snap?.state; return st === 'COLLECTING' || st === 'LOCKED' || st === 'GUESSING' || st === 'REVEALING' },
    })
    setBadge(shell, 'reconnecting')
    conn.start()
  }

  /* ── environment ── */
  const tickT = setInterval(() => cur?.inst.tick(), 100)
  const onVis = () => { if (document.visibilityState === 'visible') { conn?.sync(); void refresh().catch(() => {}) } }
  const onOff = () => conn?.setOffline(true), onOn = () => { conn?.setOffline(false); conn?.sync() }
  document.addEventListener('visibilitychange', onVis); addEventListener('offline', onOff); addEventListener('online', onOn)
  if (navigator.onLine === false) setBadge(shell, 'offline')
  void boot()

  return () => {
    dead = true; stopDemo?.(); clearInterval(tickT); conn?.stop(); conn = null
    document.removeEventListener('visibilitychange', onVis); removeEventListener('offline', onOff); removeEventListener('online', onOn)
    setBadge(shell, null)
  }
}
