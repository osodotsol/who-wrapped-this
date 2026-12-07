import { ApiError, call, randomKey } from '../core/api.ts'
import { DEMO_RECIPIENT, JUDGE_NICK, SIMS, newDriverState, plan, type DemoBots } from '../core/demo.ts'
import { saveSession } from '../core/session.ts'
import type { Session, Snap } from '../core/types.ts'
import { seal } from './art.ts'
import { clear, h } from './dom.ts'
import { errorText } from './text.ts'

const mem = new Map<string, string>()
const KEY = (room: string) => 'wwt.demo.' + room
/** The simulated friends' tokens live only in THIS tab (sessionStorage), never in localStorage and never shown. */
export const saveBots = (b: DemoBots) => { const v = JSON.stringify(b); try { sessionStorage.setItem(KEY(b.room), v) } catch { mem.set(KEY(b.room), v) } }
export const loadBots = (room: string): DemoBots | null => { let v: string | null = null; try { v = sessionStorage.getItem(KEY(room)) } catch { v = mem.get(KEY(room)) ?? null } try { return v ? (JSON.parse(v) as DemoBots) : null } catch { return null } }
export const dropBots = (room: string) => { try { sessionStorage.removeItem(KEY(room)) } catch { mem.delete(KEY(room)) } }

/** Creates the real room and its simulated crew, then hands over to the normal room screen. */
async function runDemo(say: (m: string) => void): Promise<string> {
  say('Wrapping a real gift on the real server…')
  const c = await call<{ roomId: string; inviteCode: string; token: string; snapshot: Snap }>('POST', '/api/rooms', { body: { recipient: DEMO_RECIPIENT, occasion: 'birthday', nickname: JUDGE_NICK, collectHours: 1 } })
  const bots: DemoBots = { room: c.roomId, bots: [] }
  try {
    say('Four simulated friends are joining…')
    for (const s of SIMS) {
      const j = await call<{ token: string }>('POST', `/api/rooms/${c.roomId}/join`, { body: { inviteCode: c.inviteCode, nickname: s.name }, idem: randomKey() })
      bots.bots.push({ name: s.name, token: j.token })
    }
    say('They are wrapping their notes…')
    await Promise.all(SIMS.map(async (s, i) => { for (const text of s.notes) await call('POST', `/api/rooms/${c.roomId}/notes`, { token: bots.bots[i]!.token, body: { text }, idem: randomKey() }) }))
  } catch (e) { // do not leave a half-built room behind
    await call('DELETE', `/api/rooms/${c.roomId}`, { token: c.token }).catch(() => {})
    throw e
  }
  saveBots(bots)
  const sess: Session = { room: c.roomId, token: c.token, nick: JUDGE_NICK, role: 'host', recipient: false, invite: c.inviteCode, idem: null, title: DEMO_RECIPIENT, forName: DEMO_RECIPIENT, savedAt: Date.now(), demo: true }
  saveSession(sess)
  return c.roomId
}

export function demoScreen(main: HTMLElement, nav: (hash: string) => void, auto: boolean) {
  clear(main)
  const status = h('p', { class: 'demo-status', role: 'status' })
  const err = h('p', { class: 'err', role: 'alert' })
  const go = h('button', { class: 'btn primary lg', type: 'button', 'data-t': 'demo-go' }, 'Start the demo')
  const start = async () => {
    if (go.disabled) return
    go.disabled = true; err.textContent = ''
    try { nav('#/r/' + (await runDemo((m) => { status.textContent = m }))) } catch (e) {
      go.disabled = false; status.textContent = ''
      err.textContent = e instanceof ApiError && e.status === 429 ? `The demo builds a real room, and this network has used its hourly allowance. Try again in about ${Math.max(1, Math.ceil(Number(e.body.retryAfterMs ?? 0) / 60000))} min.` : errorText(e)
    }
  }
  go.addEventListener('click', start)
  const h1 = h('h1', { class: 'demo-h1', tabindex: '-1' }, 'Try a whole celebration ', h('em', { text: 'in about 90 seconds.' }))
  main.append(h('section', { class: 'demo-intro' },
    h('div', { class: 'demo-in' },
      h('div', { class: 'demo-copy' },
        h('p', { class: 'eyebrow', text: 'Solo demo · no friends needed' }), h1,
        h('p', { class: 'sec-lede', text: `A gift for ${DEMO_RECIPIENT} is created on the real server. You are the organizer and a real guesser.` }),
        h('ul', { class: 'facts' },
          h('li', {}, h('b', { text: 'Real: ' }), 'a gift room on the real server, with real timers and server-coordinated reveals.'),
          h('li', {}, h('b', { text: 'Simulated: ' }), 'Maya, Theo, Priya and Jonas. Their names say "(sim)". This page writes their notes and makes their guesses.')),
        h('div', { class: 'demo-go' }, go, status, err),
        h('p', { class: 'fine', text: 'Nothing personal is used. The demo room is deleted when you replay it, and expires on its own otherwise.' })),
      h('div', { class: 'demo-art', 'aria-hidden': 'true' },
        h('div', { class: 'paper demo-paper' }, h('span', { class: 'paper-kicker', text: 'Sample note' }), h('p', { class: 'demo-note', text: 'Still the only person who laughs at my terrible puns.' }), h('span', { class: 'demo-sig' }, h('small', { text: 'Written by' }), h('b', { text: 'Maya (sim)' }))),
        seal('seal lg demo-seal')))))
  h1.focus({ preventScroll: true })
  if (auto) void start()
}

/** Plays the simulated friends (and nudges the host controls) from the judge's page. Stops at the finale or when disposed. */
export function startDriver(sess: Session, bots: DemoBots): () => void {
  const st = newDriverState()
  let stopped = false, busy = false
  const tok = (name: string) => bots.bots.find((b) => b.name === name)?.token
  const tick = async () => {
    if (stopped || busy) return
    busy = true
    try {
      const s = await call<Snap>('GET', `/api/rooms/${sess.room}`, { token: sess.token })
      if (s.state === 'FINALE') { stopped = true; return }
      for (const a of plan(s, st, s.serverNow)) {
        const run = a.kind === 'start' ? call('POST', `/api/rooms/${sess.room}/start`, { token: sess.token, body: {} })
          : a.kind === 'guess' ? call('POST', `/api/rooms/${sess.room}/guess`, { token: tok(a.bot), body: { layer: a.layer, memberId: a.memberId } })
          : a.kind === 'reveal' ? call('POST', `/api/rooms/${sess.room}/reveal`, { token: sess.token, body: { layer: a.layer } })
          : call('POST', `/api/rooms/${sess.room}/advance`, { token: sess.token, body: { layer: a.layer } })
        await run.catch(() => {}) // a lost race (409) means someone else already did it
      }
    } catch (e) { if (e instanceof ApiError && [401, 404, 410].includes(e.status)) stopped = true } finally { busy = false }
  }
  const t = setInterval(() => { void tick() }, 1000)
  void tick()
  return () => { stopped = true; clearInterval(t) }
}
