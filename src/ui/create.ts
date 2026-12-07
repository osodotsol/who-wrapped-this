import { call } from '../core/api.ts'
import { saveSession } from '../core/session.ts'
import type { Session, Snap } from '../core/types.ts'
import { seal } from './art.ts'
import { clear, h, reduced, sleep } from './dom.ts'
import { errorText, OCCASION_COPY, OCCASION_LABEL } from './text.ts'

const HOURS: [number, string][] = [[1, '1 hour'], [6, '6 hours'], [24, '1 day'], [48, '2 days'], [72, '3 days'], [168, '7 days']]
const OCC_ORDER = ['birthday', 'other', 'anniversary', 'congrats', 'farewell', 'thanks']

/** Three focused steps; the server room is created only by the final confirmed submit (one in-flight request, no retries). */
export function createScreen(main: HTMLElement, nav: (h: string) => void, occ0: string) {
  clear(main)
  const st = { step: 0, occasion: OCCASION_LABEL[occ0] ? occ0 : 'birthday', hours: 48, busy: false }

  /* step 1: names */
  const recipient = h('input', { id: 'f-recipient', type: 'text', maxlength: 40, autocomplete: 'off', placeholder: 'e.g. Alex', required: true, 'data-t': 'recipient' })
  const nick = h('input', { id: 'f-nick', type: 'text', maxlength: 20, autocomplete: 'nickname', placeholder: 'Your first name', required: true, 'data-t': 'nick' })
  const field = (id: string, label: string, hint: string, input: HTMLElement) => h('div', { class: 'field' }, h('label', { for: id }, label), input, h('small', { class: 'hint', id: id + '-h', text: hint }))
  recipient.setAttribute('aria-describedby', 'f-recipient-h'); nick.setAttribute('aria-describedby', 'f-nick-h')

  /* step 2: occasion (only the six values the server accepts) */
  const occSet = h('div', { class: 'occ-grid', role: 'radiogroup', 'aria-label': 'Occasion' })
  for (const v of OCC_ORDER) {
    const id = `occasion-${v}`
    const inp = h('input', { type: 'radio', name: 'occasion', id, value: v, class: 'vh', ...(v === st.occasion ? { checked: true } : {}), on: { change: () => { st.occasion = v; preview() } } })
    occSet.append(h('span', { class: `occ-opt tone-${OCCASION_COPY[v]!.tone}` }, inp, h('label', { for: id }, h('b', { text: OCCASION_LABEL[v]! }), h('span', { text: OCCASION_COPY[v]!.line }))))
  }

  /* step 3: collection window */
  const winSet = h('div', { class: 'win-grid', role: 'radiogroup', 'aria-label': 'Notes stay open for' })
  const until = h('p', { class: 'until' })
  for (const [n, label] of HOURS) {
    const id = `hours-${n}`
    const inp = h('input', { type: 'radio', name: 'hours', id, value: String(n), class: 'vh', ...(n === st.hours ? { checked: true } : {}), on: { change: () => { st.hours = n; preview() } } })
    winSet.append(h('span', { class: 'win-opt' }, inp, h('label', { for: id, text: label })))
  }

  const err = h('p', { class: 'err', role: 'alert' })
  const panels = [
    h('fieldset', { class: 'step-panel' }, h('legend', { class: 'step-q', text: 'Who is this gift for?' }),
      field('f-recipient', 'Their name', 'Shown on the invitation and in the room.', recipient),
      field('f-nick', 'Your name', 'How the people you invite will recognise you. You’ll be the organizer.', nick)),
    h('fieldset', { class: 'step-panel' }, h('legend', { class: 'step-q', text: 'What are you celebrating?' }), occSet,
      h('p', { class: 'hint', text: 'The occasion sets the wording on the invitation and keepsake.' })),
    h('fieldset', { class: 'step-panel' }, h('legend', { class: 'step-q', text: 'How long should notes stay open?' }), winSet, until,
      h('ul', { class: 'rules' },
        h('li', { text: 'You can start the celebration as soon as 3 people and 3 notes are in.' }),
        h('li', { text: 'If nobody starts it, it begins when the window closes, provided that minimum is met.' }),
        h('li', { text: 'A gift that never starts is removed 3 days after the window closes.' }))),
  ]
  const back = h('button', { class: 'btn ghost', type: 'button', on: { click: () => go(st.step - 1) } }, 'Back')
  const next = h('button', { class: 'btn primary', type: 'button', 'data-t': 'next-step', on: { click: () => go(st.step + 1) } }, 'Continue')
  const create = h('button', { class: 'btn primary', type: 'submit', 'data-t': 'create' }, 'Create the gift')
  const dots = h('ol', { class: 'stepper', 'aria-hidden': 'true' }, ...['Names', 'Occasion', 'Timing'].map((t) => h('li', { text: t })))
  const count = h('p', { class: 'step-count', 'aria-live': 'polite' })
  const h1 = h('h1', { class: 'create-h1', tabindex: '-1' }, 'Create a gift')

  /* preview card: reflects only what the user entered, nothing invented */
  const pvName = h('span', { class: 'gp-name' }), pvOcc = h('span', { class: 'gp-occ' }), pvFrom = h('span', { class: 'gp-from' }), pvWhen = h('span', { class: 'gp-when' })
  const card = h('div', { class: 'gift-preview', 'aria-hidden': 'true' }, h('span', { class: 'gp-kicker', text: 'You’re invited to write a note for' }), pvName, pvOcc, h('span', { class: 'gp-rule' }), pvFrom, pvWhen, seal('seal gp-seal'))
  function preview() {
    const r = recipient.value.trim() || 'someone special'
    pvName.textContent = r
    pvOcc.textContent = OCCASION_LABEL[st.occasion]!
    pvFrom.textContent = nick.value.trim() ? `Organized by ${nick.value.trim()}` : 'Organized by you'
    pvWhen.textContent = `Notes open for ${HOURS.find(([n]) => n === st.hours)![1]}`
    card.className = `gift-preview tone-${OCCASION_COPY[st.occasion]!.tone}`
    const d = new Date(Date.now() + st.hours * 3600_000)
    until.textContent = `Notes close around ${d.toLocaleString(undefined, { weekday: 'long', hour: 'numeric', minute: '2-digit' })} (counted from when you create it).`
  }
  recipient.addEventListener('input', preview); nick.addEventListener('input', preview)

  function valid(step: number): boolean {
    if (step !== 0) return true
    if (!recipient.value.trim() || !nick.value.trim()) { err.textContent = 'Add who it’s for and your name.'; (recipient.value.trim() ? nick : recipient).focus(); return false }
    return true
  }
  function go(n: number, focus = true) {
    if (n > st.step && !valid(st.step)) return
    err.textContent = ''
    st.step = Math.max(0, Math.min(2, n))
    panels.forEach((p, i) => { p.hidden = i !== st.step; p.classList.toggle('enter', i === st.step) })
    ;Array.from(dots.children).forEach((d, i) => { d.className = i < st.step ? 'done' : i === st.step ? 'now' : '' })
    count.textContent = `Step ${st.step + 1} of 3`
    back.hidden = st.step === 0; next.hidden = st.step === 2; create.hidden = st.step !== 2
    if (focus) (st.step === 0 ? recipient : panels[st.step]!.querySelector<HTMLElement>('input:checked'))?.focus()
  }

  const form = h('form', { class: 'create-form', novalidate: true }, count, dots, ...panels, h('div', { class: 'step-actions' }, back, next, create), err)
  form.addEventListener('keydown', (e) => { // Enter in a text field moves forward instead of submitting early
    if (e.key === 'Enter' && (e.target as HTMLElement).tagName === 'INPUT' && st.step < 2) { e.preventDefault(); go(st.step + 1) }
  })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    if (st.step !== 2) return go(st.step + 1)
    if (st.busy) return // one request at a time: the create endpoint has no idempotency key
    if (!valid(0)) return go(0)
    st.busy = true; create.disabled = true; create.textContent = 'Creating…'; back.disabled = true; err.textContent = ''
    try {
      const r = await call<{ roomId: string; inviteCode: string; token: string; snapshot: Snap }>('POST', '/api/rooms', { body: { recipient: recipient.value.trim(), occasion: st.occasion, nickname: nick.value.trim(), collectHours: st.hours } })
      const s: Session = { room: r.roomId, token: r.token, nick: nick.value.trim(), role: 'host', recipient: false, invite: r.inviteCode, idem: null, title: r.snapshot.recipient, forName: r.snapshot.recipient, savedAt: Date.now() }
      saveSession(s)
      if (!reduced()) { page.classList.add('sealed'); await sleep(1100) }
      nav(`#/r/${r.roomId}`)
    } catch (e2) {
      err.textContent = errorText(e2); st.busy = false; create.disabled = false; back.disabled = false; create.textContent = 'Create the gift'
    }
  })

  const page = h('section', { class: 'create' },
    h('div', { class: 'create-in' },
      h('div', { class: 'create-main' }, h('p', { class: 'eyebrow', text: 'Free · No account needed' }), h1, form),
      h('div', { class: 'create-side' }, card, h('p', { class: 'fine', text: 'Preview of your invitation. Nothing is created until you press “Create the gift”.' }))),
    h('div', { class: 'sealed-fx', 'aria-hidden': 'true' }, seal('seal xl'), h('p', { text: 'Wrapped. Opening your gift room…' })))
  main.append(page)
  preview(); go(0, false)
  h1.focus({ preventScroll: true })
}
