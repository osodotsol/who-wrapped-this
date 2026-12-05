import { ApiError, call, randomKey } from '../core/api.ts'
import { dropSession, listSessions, loadSession, saveSession } from '../core/session.ts'
import type { Session, Snap } from '../core/types.ts'
import { blob, burst, giftBox, sparkle } from './art.ts'
import { clear, h, letters } from './dom.ts'
import { errorText, OCCASION_LABEL } from './text.ts'

const field = (id: string, label: string, hint: string, input: HTMLElement) => h('div', { class: 'field' }, h('label', { for: id, class: 'big-label' }, label, hint ? h('small', { text: hint }) : null), input)

/** Landing: three layers of display type wrapped around a gift, one primary action, a way back into saved gifts. */
export function homeScreen(main: HTMLElement) {
  clear(main)
  const gift = giftBox({ tag: '?' })
  const mine = listSessions()
  const lines = h('div', { class: 'hero-type' },
    h('span', { class: 'ln l1' }, letters('WHO', 'big red')),
    h('span', { class: 'ln l2' }, letters('WRAPPED', 'big brown')),
    h('span', { class: 'ln l3' }, letters('THIS?', 'big red')))
  const h1 = h('h1', { class: 'hero-h1', tabindex: '-1', 'aria-label': 'Who wrapped this?' }, lines)
  const floaters = ['?', '!', '★', '?', '✦'].map((g, i) => h('span', { class: 'floater f' + i, 'aria-hidden': 'true', text: g }))
  const art = h('div', { class: 'hero-art' }, gift.el)
  const tagA = burst('FREE|NO LOGIN', 'st-a'), tagB = h('span', { class: 'ribbon-tag', 'aria-hidden': 'true', text: 'SECRET NOTES' })
  const cta = h('a', { class: 'btn primary big', href: '#/new', 'data-t': 'wrap-gift' }, 'Wrap a gift')
  const demoLink = h('a', { class: 'btn ghost', href: '#/demo', 'data-t': 'try-demo' }, 'Try the 90-second demo')
  const lede = h('p', { class: 'lede', text: 'Friends wrap anonymous notes for one person. Then everybody guesses who wrote each one, and an ink stamp reveals the truth to everyone at the very same second.' })
  const stage = h('section', { class: 'hero' }, blob(), h1, art, ...floaters, tagA, tagB, sparkle(), h('div', { class: 'hero-copy' }, lede, cta, demoLink))
  main.append(stage)
  if (mine.length) {
    main.append(h('section', { class: 'mine-list', 'aria-label': 'Your gifts' }, h('h2', { class: 'sub', text: 'Your gifts' }),
      h('ul', {}, ...mine.map((s) => h('li', {}, h('a', { class: 'gift-link', href: `#/r/${s.room}` }, h('b', { text: s.title || s.forName || 'A gift' }), h('span', { text: s.role === 'host' ? ' · you started it' : s.recipient ? ' · for you' : ' · you joined' })))))))
  }
  h1.focus({ preventScroll: true })
}

/** Create a gift: only fields the server accepts (recipient, occasion, nickname, collection window). */
export function newScreen(main: HTMLElement, nav: (h: string) => void) {
  clear(main)
  const recipient = h('input', { id: 'f-recipient', type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'Sam', required: true, 'data-t': 'recipient' })
  const nick = h('input', { id: 'f-nick', type: 'text', maxlength: 20, autocomplete: 'nickname', placeholder: 'Your name', required: true, 'data-t': 'nick' })
  let occasion = 'birthday', hours = 48
  const chips = (name: string, opts: [string, string][], pick: (v: string) => void, initial: string) => {
    const set = h('div', { class: 'chips', role: 'radiogroup' })
    opts.forEach(([v, label]) => {
      const id = `${name}-${v}`
      const inp = h('input', { type: 'radio', name, id, value: v, class: 'vh', ...(v === initial ? { checked: true } : {}), on: { change: () => pick(v) } })
      set.append(h('span', { class: 'chip-opt' }, inp, h('label', { for: id, text: label })))
    })
    return set
  }
  const occ = chips('occasion', Object.entries(OCCASION_LABEL), (v) => { occasion = v }, 'birthday')
  const win = chips('hours', [['1', '1 hour'], ['6', '6 hours'], ['24', '1 day'], ['48', '2 days'], ['72', '3 days'], ['168', '7 days']], (v) => { hours = Number(v) }, '48')
  const err = h('p', { class: 'err', role: 'alert' })
  const go = h('button', { class: 'btn primary big', type: 'submit', 'data-t': 'create' }, 'Create the gift')
  const h1 = h('h1', { class: 'title', tabindex: '-1', 'aria-label': 'Wrap a new gift' }, h('span', { class: 'kicker', 'aria-hidden': 'true', text: 'Wrap a' }), h('span', { class: 'name', 'aria-hidden': 'true' }, letters('NEW GIFT', 'name-letters')))
  const form = h('form', { class: 'form', novalidate: true },
    field('f-recipient', 'Who is it for?', 'The person who will unwrap the notes.', recipient),
    h('fieldset', { class: 'field' }, h('legend', { class: 'big-label', text: 'What is the occasion?' }), occ),
    field('f-nick', 'And you are…', 'A nickname your friends will recognise.', nick),
    h('fieldset', { class: 'field' }, h('legend', { class: 'big-label' }, 'Notes stay open for', h('small', { text: 'You can start the unwrapping earlier, once 3 people and 3 notes are in.' })), win),
    go, err)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (go.disabled) return
    if (!recipient.value.trim() || !nick.value.trim()) { err.textContent = 'Add who it is for and your name.'; (recipient.value.trim() ? nick : recipient).focus(); return }
    go.disabled = true; go.textContent = 'Wrapping…'; err.textContent = ''
    try {
      const r = await call<{ roomId: string; inviteCode: string; token: string; snapshot: Snap }>('POST', '/api/rooms', { body: { recipient: recipient.value.trim(), occasion, nickname: nick.value.trim(), collectHours: hours } })
      const s: Session = { room: r.roomId, token: r.token, nick: nick.value.trim(), role: 'host', recipient: false, invite: r.inviteCode, idem: null, title: r.snapshot.recipient, forName: r.snapshot.recipient, savedAt: Date.now() }
      saveSession(s)
      nav(`#/r/${r.roomId}`)
    } catch (e2) { err.textContent = errorText(e2); go.disabled = false; go.textContent = 'Create the gift' }
  })
  main.append(h('section', { class: 'scene page' }, blob(), h('div', { class: 'body-col form-col' }, h1, form)))
  h1.focus({ preventScroll: true })
}

/** Invite landing. The recipient can join as "the one being gifted": a normal member who simply writes no note. */
export function joinScreen(main: HTMLElement, nav: (h: string) => void, room: string, code: string, forName: string) {
  const have = loadSession(room)
  if (have) { nav(`#/r/${room}`); return }
  clear(main)
  const nick = h('input', { id: 'j-nick', type: 'text', maxlength: 20, autocomplete: 'nickname', placeholder: forName ? 'Your name' : 'Your name', required: true, 'data-t': 'join-nick' })
  const who = h('input', { id: 'j-recipient', type: 'checkbox', class: 'vh', 'data-t': 'is-recipient' })
  const err = h('p', { class: 'err', role: 'alert' })
  const go = h('button', { class: 'btn primary big', type: 'submit', 'data-t': 'join' }, 'Step inside')
  const idem = randomKey() // saved before the request: a lost response is recoverable with the same key
  const gift = giftBox({ tag: 'FOR' })
  const name = (forName || 'someone special').slice(0, 40)
  const h1 = h('h1', { class: 'title', tabindex: '-1', 'aria-label': `You're invited to wrap a gift for ${name}` }, h('span', { class: 'kicker', 'aria-hidden': 'true', text: "You're invited to wrap a gift for" }), h('span', { class: 'name', 'aria-hidden': 'true' }, letters(name, 'name-letters')))
  const form = h('form', { class: 'form', novalidate: true },
    field('j-nick', 'Your name', 'A nickname everyone will recognise.', nick),
    h('div', { class: 'switch-row' }, who, h('label', { for: 'j-recipient' }, h('span', { class: 'sw', 'aria-hidden': 'true' }), h('span', {}, h('b', { text: `I'm ${forName ? forName : 'the one being gifted'}` }), h('small', { text: "You'll unwrap and guess, but you won't write a note." })))),
    go, err)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (go.disabled) return
    if (!nick.value.trim()) { err.textContent = 'Add your name first.'; nick.focus(); return }
    go.disabled = true; go.textContent = 'Stepping in…'; err.textContent = ''
    const base: Session = { room, token: '', nick: nick.value.trim(), role: 'member', recipient: who.checked, invite: code, idem, title: forName, forName, savedAt: Date.now() }
    saveSession(base) // before the call, so a response lost on the way can be recovered with the saved Idempotency-Key
    try {
      const j = await call<{ token: string; snapshot: Snap }>('POST', `/api/rooms/${room}/join`, { body: { inviteCode: code, nickname: base.nick }, idem })
      saveSession({ ...base, token: j.token, title: j.snapshot.recipient })
      nav(`#/r/${room}`)
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status !== 0) dropSession(room)
      err.textContent = errorText(e2); go.disabled = false; go.textContent = 'Step inside'
    }
  })
  main.append(h('section', { class: 'scene page' }, blob(), h('div', { class: 'art-col' }, h('div', { class: 'art-wrap' }, gift.el, sparkle())), h('div', { class: 'body-col form-col' }, h1, h('p', { class: 'lede', text: 'Write up to three anonymous notes. Later everyone guesses who wrote each one.' }), form)))
  h1.focus({ preventScroll: true })
}
