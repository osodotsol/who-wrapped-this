import type { Feed } from '../core/feed.ts'
import type { Member, Note, Reveal, Session, Snap } from '../core/types.ts'
import { randomKey } from '../core/api.ts'
import { seal } from './art.ts'
import { avatar, clear, h, reduced, sleep, span, vibrate } from './dom.ts'
import { errorText, MOODS, OCCASION_LABEL } from './text.ts'

export interface Ctx {
  feed: Feed; sess: Session; now(): number
  announce(m: string): void
  link(): string
  act: {
    note(text: string, mood: string | null, key: string): Promise<void>
    guess(layer: number, memberId: string): Promise<void>
    start(): Promise<void>
    reveal(layer: number): Promise<void>
    advance(layer: number): Promise<void>
    del(after?: string): Promise<void>
  }
  keepsake(): void
  nav(hash: string): void
}
export interface SceneInst { el: HTMLElement; update(): void; tick(): void; focusEl: HTMLElement; label: string; mode?: 'site' | 'live' }

const snapOf = (c: Ctx) => c.feed.snap as Snap
const nameOf = (s: Snap, id: string) => s.members.find((m) => m.id === id)?.nickname ?? 'Someone'
const btn = (label: string, cls: string, on: (e: Event) => void, extra: Record<string, unknown> = {}) => h('button', { class: 'btn ' + cls, type: 'button', on: { click: on }, ...extra }, label)
const MOOD_NAMES = ['Party', 'Warm', 'Funny', 'Touched', 'Fire', 'Sparkle']
const PROMPTS = ['A moment you still laugh about', 'Something they taught you', 'What you admire and never say', 'A thank-you only they would get', 'A wish for the year ahead']

/** The note as paper. Text is always fully shown (no clipping at 280 chars, any width). */
const paper = (n: Note, cls = '', sig: HTMLElement | null = null) => h('article', { class: 'paper ' + cls, 'aria-label': 'The note' },
  h('span', { class: 'paper-kicker', 'aria-hidden': 'true' }, n.mood ? h('span', { class: 'mood', text: n.mood }) : null, 'Mystery note'),
  h('p', { class: 'note-text', text: n.text }), sig)
/** The dedicated signature line where the stamp lands: below the text, never on top of it. */
const sigLine = () => h('div', { class: 'sig' }, h('span', { class: 'sig-label', text: 'Written by' }), h('span', { class: 'sig-line', 'aria-hidden': 'true' }))

/** Host-only "delete this gift", two-step so a stray tap cannot destroy it. */
function dangerZone(c: Ctx): HTMLElement {
  const wrap = h('div', { class: 'danger' })
  const err = h('p', { class: 'err', role: 'alert' })
  const first: HTMLElement = btn('Delete this gift', 'link', () => {
    clear(wrap)
    wrap.append(h('p', { text: 'Delete it for everyone? This cannot be undone.' }),
      h('div', { class: 'row' }, btn('Yes, delete it', 'ghost warn', async () => { try { await c.act.del() } catch (e) { err.textContent = errorText(e) } }), btn('Keep it', 'link', () => { clear(wrap); wrap.append(first, err) })), err)
  })
  wrap.append(first, err)
  return wrap
}

/* ───────────────────────── Gift Room (COLLECTING): overview · people · my notes ───────────────────────── */
export function collectScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const recipientMode = c.sess.recipient
  const isHost = c.sess.role === 'host'
  const h1 = h('h1', { class: 'room-h1', tabindex: '-1' }, 'For ', h('span', { class: 'rn', text: s0.recipient }), ', ', h('em', { text: 'with love.' }))
  const statCrew = h('b', { text: '0' }), statGifts = h('b', { text: '0' })
  const crewLbl = h('span', { text: 'people' }), giftLbl = h('span', { text: 'notes wrapped' })
  const stats = h('div', { class: 'stats' }, h('div', { class: 'stat' }, statCrew, crewLbl), h('div', { class: 'stat' }, statGifts, giftLbl))
  const when = h('p', { class: 'when' })
  const roster = h('ul', { class: 'roster', 'aria-label': 'People in this gift' })

  /* ── tabs ── */
  const tabDefs: [string, string][] = [['overview', 'Overview'], ['people', 'People'], ...(recipientMode ? [] : [['notes', 'My notes'] as [string, string]])]
  const tabBtns = new Map<string, HTMLButtonElement>(), panels = new Map<string, HTMLElement>()
  const tablist = h('div', { class: 'tabs', role: 'tablist', 'aria-label': 'Gift room' })
  let tab = 'overview'
  const showTab = (k: string, focus = false) => {
    tab = k
    for (const [key, b] of tabBtns) { const on = key === k; b.setAttribute('aria-selected', String(on)); b.tabIndex = on ? 0 : -1; panels.get(key)!.hidden = !on }
    if (focus) tabBtns.get(k)!.focus()
  }
  for (const [k, label] of tabDefs) {
    const b = h('button', { class: 'tab', type: 'button', role: 'tab', id: `tab-${k}`, 'aria-controls': `panel-${k}`, on: { click: () => showTab(k) } }, h('span', { text: label }), h('span', { class: 'tab-n', 'aria-hidden': 'true' }))
    b.addEventListener('keydown', (e: KeyboardEvent) => {
      const keys = tabDefs.map((t) => t[0]), i = keys.indexOf(k)
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') { e.preventDefault(); showTab(keys[(i + (e.key === 'ArrowRight' ? 1 : keys.length - 1)) % keys.length]!, true) }
    })
    tabBtns.set(k, b); tablist.append(b)
  }

  /* ── composer ── */
  const ta = h('textarea', { id: 'note-text', rows: 6, maxlength: 280, placeholder: `Dear ${s0.recipient.slice(0, 40)}…`, 'data-t': 'note-text', 'aria-describedby': 'note-help' })
  const count = h('span', { class: 'count', 'aria-hidden': 'true', text: '0 / 280' })
  const moodSet = h('fieldset', { class: 'moods' }, h('legend', { text: 'Add a mood (optional)' }))
  let mood: string | null = null
  const addMood = (val: string | null, label: string, face: string) => {
    const id = 'mood-' + (val ? MOODS.indexOf(val) : 'none')
    const inp = h('input', { type: 'radio', name: 'mood', id, class: 'vh', ...(val === null ? { checked: true } : {}), on: { change: () => { mood = val } } })
    moodSet.append(h('span', { class: 'mood-opt' }, inp, h('label', { for: id, 'aria-label': label }, h('span', { 'aria-hidden': 'true', text: face }))))
  }
  addMood(null, 'No mood', '—'); MOODS.forEach((m, i) => addMood(m, MOOD_NAMES[i]!, m))
  const prompts = h('div', { class: 'prompts', role: 'group', 'aria-label': 'Need an idea? Tap a starting point' },
    ...PROMPTS.map((p) => h('button', { class: 'prompt', type: 'button', on: { click: () => { ta.placeholder = p + '…'; ta.focus() } } }, p)))
  const err = h('p', { class: 'err', role: 'alert' })
  const go = h('button', { class: 'btn primary wrap-btn', type: 'submit', 'data-t': 'wrap' }, 'Wrap this note')
  const left = h('p', { class: 'slips' })
  const fx = h('div', { class: 'wrap-fx', 'aria-hidden': 'true' }, h('span', { class: 'fx-paper' }), h('span', { class: 'fx-env' }), h('span', { class: 'fx-flap' }), seal('seal fx-seal'))
  const form = h('form', { class: 'composer', novalidate: true },
    h('div', { class: 'composer-head' }, h('label', { for: 'note-text', class: 'composer-label' }, 'Write a secret note'), left),
    h('p', { class: 'hint', id: 'note-help', text: `For ${s0.recipient}. Nobody sees who wrote it until it’s revealed. Once wrapped, a note can’t be edited.` }),
    h('div', { class: 'sheet' }, ta, count, fx), prompts,
    moodSet, h('div', { class: 'composer-foot' }, go), err)
  const done = h('div', { class: 'waiting-card' },
    seal('seal md'), h('h2', { text: 'All three of your notes are wrapped' }),
    h('p', { text: 'That’s the maximum. They’re sealed until the celebration, and nobody can see who wrote them.' }))
  const recipientNote = h('div', { class: 'waiting-card recipient-note', 'data-t': 'recipient-note' },
    seal('seal md'), h('h2', { text: 'You’re the guest of honour' }),
    h('p', { text: `Nothing to write. People are wrapping notes for you right now. When the celebration starts, you’ll unwrap each one with everyone and guess who wrote it.` }))
  const shelf = h('ul', { class: 'shelf', 'aria-label': 'Your wrapped notes' })
  const shelfMini = h('p', { class: 'shelf-mini' })

  let attempt: { text: string; mood: string | null; key: string } | null = null
  ta.addEventListener('input', () => { count.textContent = `${[...ta.value].length} / 280`; go.disabled = !ta.value.trim() })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const text = ta.value.trim()
    if (!text || go.disabled) return
    if (!attempt || attempt.text !== text || attempt.mood !== mood) attempt = { text, mood, key: randomKey() } // same key only for a true retry
    go.disabled = true; err.textContent = ''; go.textContent = 'Wrapping…'; ta.readOnly = true
    try {
      await c.act.note(text, mood, attempt.key) // resolves only after the server confirmed and we re-read the room
      attempt = null
      vibrate(25); c.announce('Note wrapped and saved.')
      if (!reduced()) { root.classList.add('wrapping'); await sleep(1500); root.classList.remove('wrapping') }
      ta.value = ''; count.textContent = '0 / 280'
    } catch (e2) { err.textContent = errorText(e2) + (attempt ? ' Your note is still here; nothing was saved twice.' : '') }
    ta.readOnly = false
    go.textContent = 'Wrap this note'; go.disabled = !ta.value.trim()
    update()
  })
  go.disabled = true

  /* ── readiness, invite, host ── */
  const need = h('p', { class: 'need' })
  const chkPeople = h('li'), chkNotes = h('li')
  const startErr = h('p', { class: 'err', role: 'alert' })
  const startBtn = h('button', { class: 'btn primary lg', type: 'button', 'data-t': 'start', on: { click: async () => {
    startBtn.disabled = true; startErr.textContent = ''
    try { await c.act.start() } catch (e) { startErr.textContent = errorText(e); update() }
  } } }, 'Start the celebration')
  const ready = h('section', { class: 'card ready', 'aria-labelledby': 'ready-t' }, h('h2', { id: 'ready-t', text: 'Ready to celebrate?' }), h('ul', { class: 'checks' }, chkPeople, chkNotes), need,
    isHost ? h('div', { class: 'host-ctl' }, startBtn, h('p', { class: 'hint', text: 'Start when everyone is together. Each note gets a guessing round, then its reveal.' }), startErr) : h('p', { class: 'hint', text: 'The organizer starts the celebration. Keep this page open, or come back here from My Gifts.' }))
  const link = h('input', { class: 'link-in', type: 'text', readonly: true, value: c.link(), 'aria-label': 'Invitation link', 'data-t': 'invite', on: { focus: (e: Event) => (e.target as HTMLInputElement).select() } })
  const copied = h('span', { class: 'sr', 'aria-live': 'polite' })
  const copy = btn('Copy link', 'outline', async () => {
    try { await navigator.clipboard.writeText(link.value); copied.textContent = 'Link copied'; copy.textContent = 'Copied'; setTimeout(() => { copy.textContent = 'Copy link' }, 1800) } catch { link.select(); copied.textContent = 'Press copy to copy the selected link' }
  })
  const share = typeof navigator.share === 'function' ? btn('Share…', 'outline', () => { void navigator.share({ title: 'Who Wrapped This?', text: `Write a secret note for ${s0.recipient}`, url: link.value }).catch(() => {}) }) : null
  const invite = h('section', { class: 'card invite-card-room', 'aria-labelledby': 'inv-t' }, h('h2', { id: 'inv-t', text: 'Invite people' }), h('p', { class: 'hint', text: 'Anyone with this link can join while notes are open. Share it in your group chat.' }), h('div', { class: 'link-row' }, link, h('div', { class: 'row' }, copy, share)), copied)

  const mainCol = h('div', { class: 'ov-main' }, recipientMode ? recipientNote : form, recipientMode ? null : done)
  const sideCol = h('div', { class: 'ov-side' }, ready, invite, isHost ? dangerZone(c) : null)
  const pOverview = h('div', { class: 'panel overview', role: 'tabpanel', id: 'panel-overview', 'aria-labelledby': 'tab-overview' }, mainCol, sideCol)
  const pPeople = h('div', { class: 'panel', role: 'tabpanel', id: 'panel-people', 'aria-labelledby': 'tab-people' }, h('h2', { class: 'panel-t', text: 'Who’s in' }), h('p', { class: 'hint', text: 'Everyone who joined. Who wrote what stays secret until the reveals.' }), roster)
  const pNotes = h('div', { class: 'panel', role: 'tabpanel', id: 'panel-notes', 'aria-labelledby': 'tab-notes' }, h('h2', { class: 'panel-t', text: 'Your wrapped notes' }), h('p', { class: 'hint', text: 'Only you can see these here. They can’t be edited once wrapped.' }), shelf)
  panels.set('overview', pOverview); panels.set('people', pPeople); if (!recipientMode) panels.set('notes', pNotes)
  const root = h('section', { class: 'scene collect room' + (recipientMode ? ' as-recipient' : '') },
    h('header', { class: 'room-head' },
      h('p', { class: 'eyebrow', text: `${OCCASION_LABEL[s0.occasion] ?? 'Gift'} · Collecting notes` }), h1,
      h('div', { class: 'room-meta' }, stats, when), shelfMini),
    tablist, pOverview, pPeople, recipientMode ? null : pNotes)
  showTab('overview')

  let rosterSig = ''
  function update() {
    const s = snapOf(c)
    statCrew.textContent = String(s.counts.members); statGifts.textContent = String(s.counts.notes)
    crewLbl.textContent = s.counts.members === 1 ? 'person' : 'people'; giftLbl.textContent = s.counts.notes === 1 ? 'note wrapped' : 'notes wrapped'
    tick()
    tabBtns.get('people')!.querySelector('.tab-n')!.textContent = String(s.members.length)
    const sig = s.members.map((m) => m.id + m.nickname).join('|')
    if (sig !== rosterSig) {
      rosterSig = sig; clear(roster)
      for (const m of s.members) roster.append(h('li', { class: 'person' + (m.id === s.me.id ? ' me' : '') }, avatar(m.nickname), h('span', { class: 'pname', text: m.nickname }), m.host ? h('span', { class: 'role-tag', text: 'Organizer' }) : null, m.id === s.me.id ? h('span', { class: 'you', text: '(you)' }) : null))
    }
    const mineN = s.myNotes.length
    clear(shelf)
    for (const n of s.myNotes) shelf.append(h('li', { class: 'shelf-item' }, seal('seal sm'), h('div', {}, h('span', { class: 'yours', text: 'Wrapped by you' }), h('p', { text: (n.mood ? n.mood + ' ' : '') + n.text }))))
    if (!mineN) shelf.append(h('li', { class: 'empty', text: 'Nothing yet. Your first note is waiting to be written.' }))
    if (!recipientMode) {
      tabBtns.get('notes')!.querySelector('.tab-n')!.textContent = `${mineN}/3`
      shelfMini.textContent = mineN ? `You’ve wrapped ${mineN} of 3 notes. ${mineN < 3 ? 'You can add more until notes close.' : ''}` : ''
      shelfMini.hidden = !mineN
    } else shelfMini.hidden = true
    form.hidden = mineN >= 3; done.hidden = mineN < 3
    left.textContent = `${3 - mineN} of 3 left`
    const missM = Math.max(0, 3 - s.counts.members), missN = Math.max(0, 3 - s.counts.notes)
    const ok = !missM && !missN
    chkPeople.className = missM ? '' : 'ok'; chkPeople.textContent = `At least 3 people (${s.counts.members} so far)`
    chkNotes.className = missN ? '' : 'ok'; chkNotes.textContent = `At least 3 notes (${s.counts.notes} so far)`
    need.textContent = ok ? 'Everyone needed is here. Start whenever the group is together.' : `Still needed: ${[missM ? `${missM} more ${missM === 1 ? 'person' : 'people'}` : '', missN ? `${missN} more ${missN === 1 ? 'note' : 'notes'}` : ''].filter(Boolean).join(' and ')}.`
    startBtn.disabled = !ok
    startBtn.setAttribute('aria-disabled', String(!ok))
  }
  function tick() {
    const s = snapOf(c)
    const l = s.collectUntil - c.now()
    const enough = s.counts.members >= 3 && s.counts.notes >= 3
    const t = l > 0 ? `Notes close in ${span(l)}${enough ? ', then the celebration starts automatically' : ''}.` : 'Notes are past their closing time. The organizer can start once 3 people and 3 notes are in.'
    if (when.textContent !== t) when.textContent = t
  }
  update()
  void tab
  return { el: root, update, tick, focusEl: h1, label: 'Gift room', mode: 'site' }
}

/* ───────────────────────── celebration chrome ───────────────────────── */
const progress = (layer: number, total: number) => h('ol', { class: 'layers', 'aria-label': `Note ${layer + 1} of ${total}` }, ...Array.from({ length: total }, (_, i) => h('li', { class: i < layer ? 'done' : i === layer ? 'now' : '', 'aria-hidden': 'true' })))
const liveHead = (s: Snap, title: HTMLElement) => h('header', { class: 'live-head' }, h('p', { class: 'for', text: `For ${s.recipient}` }), title, progress(s.layer, s.layerCount))

/* ───────────────────────── locked: notes are being shuffled ───────────────────────── */
export function lockedScene(): SceneInst {
  const h1 = h('h1', { class: 'live-title', tabindex: '-1', text: 'Shuffling the notes…' })
  const el = h('section', { class: 'scene locked live' },
    h('div', { class: 'shuffle', 'aria-hidden': 'true' }, h('i'), h('i'), h('i')), h1,
    h('p', { class: 'live-sub', text: 'Every note is going into a secret order. The first one opens in a moment.' }))
  return { el, update() {}, tick() {}, focusEl: h1, label: 'Shuffling the notes', mode: 'live' }
}

/* ───────────────────────── guessing ───────────────────────── */
export function guessScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const layer = s0.layer
  const h1 = h('h1', { class: 'live-title', tabindex: '-1' }, h('span', { class: 'kicker', text: `Gift ${layer + 1} of ${s0.layerCount}` }), h('span', { class: 'q', text: 'Who wrapped this?' }))
  const ring = h('span', { class: 'ring', 'aria-hidden': 'true' })
  const secs = h('span', { class: 'secs', role: 'timer', 'aria-live': 'off', 'aria-label': 'Time left to guess' })
  const timer = h('div', { class: 'timer' }, ring, secs)
  const note = paper(s0.note!, 'unfold', sigLine())
  const total = Math.max(45_000, (s0.guessUntil ?? 0) - c.now())
  const tags = h('div', { class: 'tags', role: 'group', 'aria-label': 'Who do you think wrote it?' })
  const pips = h('div', { class: 'pips', 'aria-hidden': 'true' })
  const status = h('p', { class: 'status', role: 'status' })
  const err = h('p', { class: 'err', role: 'alert' })
  let selected: string | null = null, lockedTo: string | null = null, drawn = ''
  const lock = h('button', { class: 'btn ivory lg', type: 'button', 'data-t': 'lock', on: { click: async () => {
    if (!selected || lockedTo) return
    lock.disabled = true; err.textContent = ''
    try { await c.act.guess(layer, selected); lockedTo = selected; vibrate(30); c.announce('Guess locked in.') } catch (e) { err.textContent = errorText(e) }
    update()
  } } }, 'Lock my guess')
  const early = btn('Reveal now', 'outline-ivory', async () => { try { await c.act.reveal(layer) } catch (e) { err.textContent = errorText(e) } }, { 'data-t': 'reveal-now' })
  const authorNote = h('div', { class: 'author-note', 'data-t': 'author-note' }, h('h2', { text: 'This one is yours.' }), h('p', { text: 'Sit back and keep a straight face while everyone else guesses.' }))
  const chooseHead = h('h2', { class: 'choose-t', text: 'Choose who you think wrote it' })
  const root = h('section', { class: 'scene guess live' },
    h('div', { class: 'live-top' }, liveHead(s0, h1), timer),
    h('div', { class: 'live-body' },
      h('div', { class: 'note-col' }, note),
      h('div', { class: 'choose-col' }, authorNote, chooseHead, tags, lock, h('div', { class: 'agg' }, pips, status), err, c.sess.role === 'host' ? h('div', { class: 'host-row' }, early, h('span', { class: 'hint', text: 'Host: skip the rest of the timer' })) : null)))

  function drawTags(s: Snap) {
    const final = lockedTo ?? s.myGuess
    const sig = s.members.map((m) => m.id).join() + (final ?? '') + selected + s.iAmAuthor
    if (sig === drawn) return
    drawn = sig; clear(tags)
    if (s.iAmAuthor) return // the author has nothing to guess: render no controls at all
    s.members.filter((m: Member) => m.id !== s.me.id).forEach((m, i) => {
      const pressed = (final ?? selected) === m.id
      // the initials avatar comes from CSS (data-initials) so the button's text is exactly the nickname
      tags.append(h('button', { class: 'tag-btn' + (pressed ? ' on' : '') + (final && final !== m.id ? ' dim' : '') + (final === m.id ? ' locked' : ''), type: 'button', 'aria-pressed': String(pressed), disabled: !!final || s.iAmAuthor, 'data-t': 'tag', 'data-initials': avatar(m.nickname).textContent ?? '', css: { '--i': String(i) },
        on: { click: () => { selected = m.id; vibrate(10); drawn = ''; update() } } }, m.nickname))
    })
  }
  function update() {
    const s = snapOf(c)
    const final = lockedTo ?? s.myGuess
    drawTags(s)
    authorNote.hidden = !s.iAmAuthor; tags.hidden = s.iAmAuthor; chooseHead.hidden = s.iAmAuthor || !!final
    const timeUp = s.guessUntil !== null && c.now() >= s.guessUntil
    lock.hidden = s.iAmAuthor || !!final
    lock.disabled = !selected || timeUp
    if (s.progress) {
      const { guessed, eligible } = s.progress
      if (pips.childElementCount !== eligible) { clear(pips); for (let i = 0; i < eligible; i++) pips.append(h('i')) }
      ;Array.from(pips.children).forEach((p, i) => p.classList.toggle('on', i < guessed))
      const who = final ? `Locked in: ${nameOf(s, final)}. ` : ''
      status.textContent = `${who}${guessed} of ${eligible} have locked a guess.${timeUp && !final && !s.iAmAuthor ? " Time's up." : ''}`
    }
    tick()
  }
  function tick() {
    const s = snapOf(c)
    const left = Math.max(0, (s.guessUntil ?? 0) - c.now())
    const t = `${Math.ceil(left / 1000)}s`
    if (secs.textContent !== t) secs.textContent = t
    ring.style.setProperty('--p', String(Math.min(1, left / total)))
    root.classList.toggle('urgent', left < 10_000 && left > 0)
    if (left === 0) lock.disabled = true
  }
  update()
  return { el: root, update, tick, focusEl: h1, label: `Gift ${layer + 1} of ${s0.layerCount} unwrapped. Who wrapped this?`, mode: 'live' }
}

/* ───────────────────────── synchronized countdown ───────────────────────── */
export function revealScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const h1 = h('h1', { class: 'live-title', tabindex: '-1' }, h('span', { class: 'kicker', text: `Gift ${s0.layer + 1} of ${s0.layerCount}` }), h('span', { class: 'q', text: 'The name arrives in…' }))
  const num = h('div', { class: 'count-num', 'aria-hidden': 'true', 'data-t': 'count' })
  const sig = sigLine(); sig.classList.add('poised')
  const el = h('section', { class: 'scene reveal live' },
    h('div', { class: 'live-top' }, liveHead(s0, h1)),
    h('div', { class: 'live-body' },
      h('div', { class: 'note-col' }, paper(s0.note!, 'focus', sig)),
      h('div', { class: 'choose-col center' }, h('div', { class: 'count-wrap' }, num), h('p', { class: 'hint', text: 'The server keeps this countdown for everyone, so names appear on each screen within a moment of each other.' }))))
  function tick() {
    const s = snapOf(c), left = Math.max(0, (s.revealAt ?? 0) - c.now())
    const n = Math.ceil(left / 1000)
    const t = n > 0 ? String(n) : '…'
    if (num.textContent !== t) { num.textContent = t; num.classList.remove('pop'); void num.getBoundingClientRect(); num.classList.add('pop'); if (n > 0) vibrate(8) }
  }
  tick()
  return { el, update: tick, tick, focusEl: h1, label: 'Reveal countdown', mode: 'live' }
}

/* ───────────────────────── the signature stamp ───────────────────────── */
export function revealedScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const layer = s0.layer
  const h1 = h('h1', { class: 'live-title', tabindex: '-1' }, h('span', { class: 'kicker', text: `Gift ${layer + 1} of ${s0.layerCount}` }), h('span', { class: 'q', text: 'Revealed.' }))
  const noteCol = h('div', { class: 'note-col' })
  const verdict = h('div', { class: 'verdict' })
  const holdBar = h('div', { class: 'hold-bar', 'aria-hidden': 'true' }, h('i'))
  const holdTxt = h('p', { class: 'hold-txt' })
  const err = h('p', { class: 'err', role: 'alert' })
  const nextLabel = s0.layer + 1 < s0.layerCount ? 'Next note' : 'See every note'
  const nextBtn = btn(nextLabel, 'ivory lg', async () => { try { await c.act.advance(layer) } catch (e) { err.textContent = errorText(e) } }, { 'data-t': 'next' })
  const wait = h('p', { class: 'waiting', text: 'The name is on its way…' })
  if (s0.note) noteCol.append(paper(s0.note, 'focus', sigLine()))
  const root = h('section', { class: 'scene revealed live' },
    h('div', { class: 'live-top' }, liveHead(s0, h1)),
    h('div', { class: 'live-body' }, noteCol, h('div', { class: 'choose-col' }, wait, verdict, h('div', { class: 'hold' }, holdBar, holdTxt), c.sess.role === 'host' ? nextBtn : null, err)))
  let stamped = false
  function render(r: Reveal) {
    const s = snapOf(c)
    stamped = true; wait.hidden = true
    const author = nameOf(s, r.authorId)
    const fresh = s.revealAt !== null && c.now() - s.revealAt < 2500 && !reduced()
    const stamp = h('div', { class: 'stamp' + (fresh ? ' slam' : ' set'), 'data-t': 'stamp', 'data-author': author, 'data-ts': String(Date.now()), 'data-server-ts': String(Math.round(c.now())), 'data-reveal-at': String(s.revealAt ?? 0) }, h('b', { text: author }))
    const sig = h('div', { class: 'sig done' }, h('span', { class: 'sig-label', text: 'Written by' }), stamp)
    clear(noteCol)
    noteCol.append(paper({ id: r.noteId, text: r.text, mood: s.note?.mood ?? null }, 'plain', sig))
    if (fresh) { root.classList.add('thud'); vibrate(40) }
    const right = r.guesses.filter((g) => g.correct)
    const mine = r.guesses.find((g) => g.memberId === s.me.id)
    const line = r.authorId === s.me.id ? 'You wrote this one. Did your straight face hold?' : mine ? (mine.correct ? 'You knew it.' : `You guessed ${nameOf(s, mine.guessedId)}.`) : 'You didn’t guess on this one.'
    clear(verdict)
    verdict.append(h('h2', { class: 'v-name' }, h('em', { text: author }), ' wrote it'), h('p', { class: 'mine-line', text: line }),
      h('p', { class: 'tally', text: r.guesses.length ? `${right.length} of ${r.guesses.length} friends guessed it` : 'Nobody guessed this one' }))
    c.announce(`Revealed. Written by ${author}. ${line}`)
  }
  function tick(s = snapOf(c)) {
    const left = Math.max(0, (s.holdUntil ?? 0) - c.now())
    const total = Math.max(1, (s.holdUntil ?? 0) - (s.revealAt ?? 0))
    holdBar.style.setProperty('--p', String(Math.min(1, left / total)))
    holdTxt.textContent = s.layer + 1 < s.layerCount ? `Next note in ${Math.ceil(left / 1000)}s` : `Every note in ${Math.ceil(left / 1000)}s`
  }
  function update() {
    const r = c.feed.reveals.get(layer)
    if (r && !stamped) render(r)
    tick()
  }
  update()
  return { el: root, update, tick: () => tick(), focusEl: h1, label: 'Revealed', mode: 'live' }
}

/* ───────────────────────── memories: every note and its author, and the keepsake ───────────────────────── */
export function finaleScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const h1 = h('h1', { class: 'finale-h1', tabindex: '-1' }, 'Look how ', h('em', { text: 'loved' }), ' you are.')
  const sum = h('p', { class: 'summary' })
  const wall = h('div', { class: 'wall', 'aria-label': 'Every note and who wrote it' })
  const keep = h('button', { class: 'btn primary lg', type: 'button', 'data-t': 'keepsake', on: { click: () => c.keepsake() } }, 'Download the keepsake')
  const demo = c.sess.demo === true
  const again = demo ? h('button', { class: 'btn outline lg', type: 'button', 'data-t': 'replay', on: { click: () => { void c.act.del('#/demo?go=1') } } }, 'Replay the demo') : h('a', { class: 'btn outline lg', href: '#/new' }, 'Create another gift')
  const root = h('section', { class: 'scene finale memories' },
    h('header', { class: 'finale-head' },
      h('p', { class: 'eyebrow', text: `${OCCASION_LABEL[s0.occasion] ?? 'Gift'} · For ${s0.recipient}` }), h1, sum,
      h('div', { class: 'cta-row center' }, keep, again),
      h('p', { class: 'hint center', text: 'One file with every note and name, made on this device. It opens offline, prints well and keeps working after this room is deleted, 7 days after the celebration.' })),
    wall, h('div', { class: 'finale-foot' }, h('a', { class: 'btn ghost', href: '#/gifts' }, 'Back to My Gifts'), c.sess.role === 'host' && !demo ? dangerZone(c) : null))
  let sig = ''
  function update() {
    const s = snapOf(c)
    const layers = [...c.feed.reveals.values()].sort((a, b) => a.layer - b.layer)
    const next = layers.map((l) => l.layer).join()
    if (next === sig) return
    sig = next
    const total = layers.reduce((n, l) => n + l.guesses.length, 0), right = layers.reduce((n, l) => n + l.guesses.filter((g) => g.correct).length, 0)
    sum.textContent = layers.length >= s.layerCount ? `${s.members.length} friends wrapped ${s.layerCount} notes. Together you guessed ${right} of ${total}.` : 'Gathering the notes…'
    keep.disabled = layers.length < s.layerCount
    clear(wall)
    layers.forEach((l, i) => wall.append(h('figure', { class: 'memory', css: { '--i': String(i), '--tilt': String(((l.layer * 37) % 5) - 2) } }, h('blockquote', { text: l.text }), h('figcaption', {}, h('span', { class: 'by', text: 'with love, ' }), h('b', { text: nameOf(s, l.authorId) })))))
    if (layers.length < s.layerCount) wall.append(h('p', { class: 'hint', text: 'Loading the rest of the notes…' }))
    else c.announce('Every note is revealed. The keepsake is ready to download.')
  }
  update()
  return { el: root, update, tick() {}, focusEl: h1, label: 'Memories', mode: 'site' }
}

/* ───────────────────────── dead ends ───────────────────────── */
export function goneScene(kind: 'expired' | 'missing' | 'lost' | 'busy', retry?: () => void, home?: () => void): SceneInst {
  const t = ({ expired: ['Put away', 'This gift has been deleted or has expired. Online rooms close 7 days after the celebration.'], missing: ["Can't find it", 'There is no gift at this link. It may have expired or the link is wrong.'], lost: ['Not signed in', 'This browser is not part of that gift. Open your invitation link to join, or use the browser you joined on.'], busy: ['Too many windows', 'This gift is open in too many places, or the server is full. Close extra tabs and try again.'] } as Record<string, [string, string]>)[kind]!
  const h1 = h('h1', { class: 'gone-h1', tabindex: '-1', text: t[0] })
  const el = h('section', { class: 'scene gone' }, h('div', { class: 'gone-in' }, seal('seal lg'), h1, h('p', { text: t[1] }), h('div', { class: 'cta-row center' }, retry ? btn('Try again', 'primary', retry) : null, btn('My Gifts', 'outline', () => { location.hash = '#/gifts' }), btn('Home', 'ghost', () => home?.()))))
  return { el, update() {}, tick() {}, focusEl: h1, label: t[1], mode: 'site' }
}
