import { ApiError, call, randomKey } from '../core/api.ts'
import { dropSession, loadSession, saveSession } from '../core/session.ts'
import type { Session, Snap } from '../core/types.ts'
import { seal } from './art.ts'
import { clear, h } from './dom.ts'
import { errorText } from './text.ts'

/** Invitation. Only the name carried in the link (`?for=`, client-side) is shown: the room's details need a member token.
 *  The guest of honour joins as a normal member who simply writes no note. */
export function joinScreen(main: HTMLElement, nav: (h: string) => void, room: string, code: string, forName: string) {
  if (loadSession(room)) { nav(`#/r/${room}`); return }
  clear(main)
  const name = (forName || 'someone special').slice(0, 40)
  const nick = h('input', { id: 'j-nick', type: 'text', maxlength: 20, autocomplete: 'nickname', placeholder: 'Your first name', required: true, 'data-t': 'join-nick', 'aria-describedby': 'j-nick-h' })
  const who = h('input', { id: 'j-recipient', type: 'checkbox', class: 'vh', 'data-t': 'is-recipient' })
  const err = h('p', { class: 'err', role: 'alert' })
  const go = h('button', { class: 'btn primary lg', type: 'submit', 'data-t': 'join' }, 'Join the gift')
  const idem = randomKey() // saved before the request: a lost response is recoverable with the same key
  const h1 = h('h1', { class: 'invite-h1', tabindex: '-1', 'aria-label': `You're invited to write a secret note for ${name}` }, h('span', { class: 'ik', 'aria-hidden': 'true', text: 'You’re invited to write a secret note for' }), h('span', { class: 'iname', 'aria-hidden': 'true', text: name }))
  const form = h('form', { class: 'join-form', novalidate: true },
    h('div', { class: 'field' }, h('label', { for: 'j-nick', text: 'Your name' }), nick, h('small', { class: 'hint', id: 'j-nick-h', text: 'A nickname everyone will recognise. It’s shown when names are revealed.' })),
    h('div', { class: 'switch-row' }, who, h('label', { for: 'j-recipient' }, h('span', { class: 'sw', 'aria-hidden': 'true' }), h('span', {}, h('b', { text: forName ? `I’m ${forName}, the guest of honour` : 'I’m the guest of honour' }), h('small', { text: 'You’ll unwrap and guess with everyone. No note needed.' })))),
    go, err)
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (go.disabled) return
    if (!nick.value.trim()) { err.textContent = 'Add your name first.'; nick.focus(); return }
    go.disabled = true; go.textContent = 'Joining…'; err.textContent = ''
    const base: Session = { room, token: '', nick: nick.value.trim(), role: 'member', recipient: who.checked, invite: code, idem, title: forName, forName, savedAt: Date.now() }
    saveSession(base) // before the call, so a response lost on the way can be recovered with the saved Idempotency-Key
    try {
      const j = await call<{ token: string; snapshot: Snap }>('POST', `/api/rooms/${room}/join`, { body: { inviteCode: code, nickname: base.nick }, idem })
      saveSession({ ...base, token: j.token, title: j.snapshot.recipient })
      nav(`#/r/${room}`)
    } catch (e2) {
      if (e2 instanceof ApiError && e2.status !== 0) dropSession(room)
      err.textContent = errorText(e2); go.disabled = false; go.textContent = 'Join the gift'
    }
  })
  const env = h('div', { class: 'envelope', 'aria-hidden': 'true' },
    h('span', { class: 'env-back' }),
    h('span', { class: 'env-letter' }, h('span', { class: 'el-k', text: 'A gift for' }), h('span', { class: 'el-n', text: name }), h('span', { class: 'el-l' }), h('span', { class: 'el-l short' })),
    h('span', { class: 'env-front' }), h('span', { class: 'env-flap' }), seal('seal env-seal'))
  main.append(h('section', { class: 'invite' },
    h('div', { class: 'invite-in' },
      h('div', { class: 'invite-art' }, env),
      h('div', { class: 'invite-copy' },
        h1,
        h('p', { class: 'sec-lede', text: 'Friends are collecting secret notes. Later you’ll unwrap them together, guess who wrote each one, and see the names revealed.' }),
        form,
        h('ol', { class: 'next-steps', 'aria-label': 'What happens next' },
          h('li', {}, h('b', { text: 'Write up to 3 notes.' }), ' Nobody sees who wrote them, not even the organizer.'),
          h('li', {}, h('b', { text: 'Come back for the celebration.' }), ' This browser remembers you, and the gift appears in My Gifts.'),
          h('li', {}, h('b', { text: 'Guess, reveal, keep.' }), ' Every note can be downloaded at the end.'))))))
  h1.focus({ preventScroll: true })
}
