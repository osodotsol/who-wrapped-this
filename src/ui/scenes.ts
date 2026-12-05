import type { Feed } from '../core/feed.ts'
import type { Member, Note, Reveal, Session, Snap } from '../core/types.ts'
import { randomKey } from '../core/api.ts'
import { blob, burst, giftBox, mini, sparkle } from './art.ts'
import { clear, h, letters, reduced, sleep, span, vibrate } from './dom.ts'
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
    del(): Promise<void>
  }
  nav(hash: string): void
}
export interface SceneInst { el: HTMLElement; update(): void; tick(): void; focusEl: HTMLElement; label: string }

const snapOf = (c: Ctx) => c.feed.snap as Snap
const nameOf = (s: Snap, id: string) => s.members.find((m) => m.id === id)?.nickname ?? 'Someone'
const paper = (n: Note, cls = '') => h('article', { class: 'paper ' + cls }, n.mood ? h('span', { class: 'mood', 'aria-hidden': 'true', text: n.mood }) : null, h('p', { class: 'note-text', text: n.text }), h('span', { class: 'paper-tag', 'aria-hidden': 'true', text: 'MYSTERY NOTE' }))
const btn = (label: string, cls: string, on: (e: Event) => void, extra: Record<string, unknown> = {}) => h('button', { class: 'btn ' + cls, type: 'button', on: { click: on }, ...extra }, label)

/** Host-only "put this gift away", two-step so a stray tap cannot destroy it. */
function dangerZone(c: Ctx): HTMLElement {
  const wrap = h('div', { class: 'danger' })
  const err = h('p', { class: 'err', role: 'alert' })
  const first: HTMLElement = btn('Put this gift away', 'link', () => {
    clear(wrap)
    wrap.append(h('p', { text: 'Delete it for everyone? This cannot be undone.' }),
      btn('Yes, delete it', 'ghost warn', async () => { try { await c.act.del() } catch (e) { err.textContent = errorText(e) } }),
      btn('Keep it', 'link', () => { clear(wrap); wrap.append(first, err) }), err)
  })
  wrap.append(first, err)
  return wrap
}

/* ───────────────────────── collecting: wrap notes, wait for the crew ───────────────────────── */
export function collectScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const recipientMode = c.sess.recipient
  const gift = giftBox({ tag: 'FOR' }); gift.open(true)
  const h1 = h('h1', { class: 'title', tabindex: '-1', 'aria-label': `A gift for ${s0.recipient}` },
    h('span', { class: 'kicker', 'aria-hidden': 'true', text: 'A gift for' }), h('span', { class: 'name', 'aria-hidden': 'true' }, letters(s0.recipient.slice(0, 40), 'name-letters')))
  const sticker = burst((OCCASION_LABEL[s0.occasion] ?? 'Gift').toUpperCase().replace(' ', '|'), 'sticker-occ')

  const statCrew = h('b', { text: '0' }), statGifts = h('b', { text: '0' })
  const stats = h('div', { class: 'stats' },
    h('div', { class: 'stat' }, statCrew, h('span', { text: 'in the crew' })),
    h('div', { class: 'stat' }, statGifts, h('span', { text: 'notes wrapped' })))
  const when = h('p', { class: 'when' })
  const roster = h('ul', { class: 'crew', 'aria-label': 'Crew' })
  const pile = h('div', { class: 'pile', role: 'img', 'aria-label': '0 gifts wrapped so far' })

  /* composer */
  const ta = h('textarea', { id: 'note-text', rows: 4, maxlength: 280, placeholder: 'A memory, a roast, a thank-you only they would get…', 'data-t': 'note-text' })
  const count = h('span', { class: 'count', 'aria-hidden': 'true', text: '0/280' })
  const moodSet = h('fieldset', { class: 'moods' }, h('legend', { text: 'Mood stamp (optional)' }))
  let mood: string | null = null
  const addMood = (val: string | null, label: string, face: string) => {
    const id = 'mood-' + (val ? MOODS.indexOf(val) : 'none')
    const inp = h('input', { type: 'radio', name: 'mood', id, class: 'vh', ...(val === null ? { checked: true } : {}), on: { change: () => { mood = val } } })
    moodSet.append(h('span', { class: 'mood-opt' }, inp, h('label', { for: id, 'aria-label': label }, h('span', { 'aria-hidden': 'true', text: face }))))
  }
  addMood(null, 'No mood', '–'); MOODS.forEach((m, i) => addMood(m, ['Party', 'Warm', 'Funny', 'Touched', 'Fire', 'Sparkle'][i]!, m))
  const err = h('p', { class: 'err', role: 'alert' })
  const go = h('button', { class: 'btn primary wrap-btn', type: 'submit', 'data-t': 'wrap' }, 'Wrap it')
  const left = h('p', { class: 'slips' })
  const form = h('form', { class: 'composer', novalidate: true },
    h('label', { for: 'note-text', class: 'big-label' }, 'Write a note ', h('small', { text: 'Nobody sees who wrote it until the stamp lands.' })),
    ta, h('div', { class: 'row' }, moodSet, count), left, go, err)
  const done = h('div', { class: 'done-note' }, h('p', { text: 'All three slips are wrapped. Now we wait for the crew.' }))
  const recipientNote = h('div', { class: 'recipient-note', 'data-t': 'recipient-note' }, h('h2', { text: "You're the one being gifted" }), h('p', { text: "Nothing to write. Your crew is wrapping notes for you right now. When the host starts, you'll unwrap each one live and guess who wrote it." }))
  const shelf = h('ul', { class: 'shelf', 'aria-label': 'Your wrapped notes' })
  const shelfTitle = h('h2', { class: 'sub', text: 'Your wrapped notes' })

  let attempt: { text: string; mood: string | null; key: string } | null = null
  ta.addEventListener('input', () => { count.textContent = `${[...ta.value].length}/280`; go.disabled = !ta.value.trim() })
  form.addEventListener('submit', async (e) => {
    e.preventDefault()
    const text = ta.value.trim()
    if (!text || go.disabled) return
    if (!attempt || attempt.text !== text || attempt.mood !== mood) attempt = { text, mood, key: randomKey() } // same key only for a true retry
    go.disabled = true; err.textContent = ''; go.textContent = 'Wrapping…'
    try {
      await c.act.note(text, mood, attempt.key)
      attempt = null; ta.value = ''; count.textContent = '0/280'
      vibrate(25); c.announce('Note wrapped.')
      if (!reduced()) {
        root.classList.add('wrapping'); gift.open(false)
        await sleep(650); gift.tie(); await sleep(900)
        root.classList.remove('wrapping'); if (root.isConnected) gift.open(true)
      }
    } catch (e2) { err.textContent = errorText(e2) }
    go.textContent = 'Wrap it'; go.disabled = !ta.value.trim()
    update()
  })
  go.disabled = true

  /* host + invite */
  const need = h('p', { class: 'need' })
  const startErr = h('p', { class: 'err', role: 'alert' })
  const startBtn = h('button', { class: 'btn primary big', type: 'button', 'data-t': 'start', on: { click: async () => {
    startBtn.disabled = true; startErr.textContent = ''
    try { await c.act.start() } catch (e) { startErr.textContent = errorText(e); update() }
  } } }, 'Start unwrapping')
  const hostPanel = h('section', { class: 'panel host', 'aria-label': 'Host controls' }, h('h2', { text: 'Ready when you are' }), need, startBtn, startErr, dangerZone(c))
  const link = h('input', { class: 'link-in', type: 'text', readonly: true, value: c.link(), 'aria-label': 'Invite link', 'data-t': 'invite', on: { focus: (e: Event) => (e.target as HTMLInputElement).select() } })
  const copied = h('span', { class: 'sr', 'aria-live': 'polite' })
  const copy = btn('Copy link', 'ghost', async () => {
    try { await navigator.clipboard.writeText(link.value); copied.textContent = 'Link copied' } catch { link.select(); copied.textContent = 'Press copy to copy the selected link' }
  })
  const share = typeof navigator.share === 'function' ? btn('Share…', 'ghost', () => { void navigator.share({ title: 'Who Wrapped This?', text: `Help wrap a gift for ${s0.recipient}`, url: link.value }).catch(() => {}) }) : null
  const invite = h('section', { class: 'panel invite', 'aria-label': 'Invite friends' }, h('h2', { text: 'Bring the crew' }), h('div', { class: 'row' }, link, copy, share), copied)

  const art = h('div', { class: 'art-col' }, h('div', { class: 'art-wrap' }, gift.el, sticker, sparkle()), pile)
  const body = h('div', { class: 'body-col' }, h('div', { class: 'head' }, h1), stats, when, recipientMode ? recipientNote : form, recipientMode ? null : done, shelfTitle, shelf, h('h2', { class: 'sub', text: 'The crew' }), roster, invite, c.sess.role === 'host' ? hostPanel : null)
  const root = h('section', { class: 'scene collect' + (recipientMode ? ' as-recipient' : '') }, blob(), art, body)

  let pileN = -1, rosterSig = ''
  function update() {
    const s = snapOf(c)
    statCrew.textContent = String(s.counts.members); statGifts.textContent = String(s.counts.notes)
    tick()
    const sig = s.members.map((m) => m.id + m.nickname).join('|')
    if (sig !== rosterSig) {
      rosterSig = sig; clear(roster)
      for (const m of s.members) roster.append(h('li', { class: 'tag-chip' + (m.id === s.me.id ? ' me' : '') }, m.nickname, m.host ? h('span', { class: 'star', 'aria-label': 'host', text: ' ★' }) : null, m.id === s.me.id ? h('span', { class: 'you', text: ' (you)' }) : null))
    }
    if (pileN !== s.counts.notes) {
      pileN = s.counts.notes; clear(pile)
      const mine = s.myNotes.length
      for (let i = 0; i < Math.min(pileN, 18); i++) pile.append(mini(i < mine ? 'mine' : 'crew', i))
      if (pileN > 18) pile.append(h('span', { class: 'more', text: `+${pileN - 18}` }))
      pile.setAttribute('aria-label', `${pileN} ${pileN === 1 ? 'gift' : 'gifts'} wrapped so far`)
    }
    clear(shelf)
    for (const n of s.myNotes) shelf.append(h('li', { class: 'shelf-item' }, mini('mine'), h('div', {}, h('span', { class: 'yours', text: 'YOURS' }), h('p', { text: (n.mood ? n.mood + ' ' : '') + n.text }))))
    if (!s.myNotes.length) shelf.append(h('li', { class: 'empty', text: 'Nothing yet. Your first note is one tap away.' }))
    const mineN = s.myNotes.length
    form.hidden = mineN >= 3; done.hidden = mineN < 3
    left.textContent = `${3 - mineN} of 3 slips left`
    shelf.hidden = shelfTitle.hidden = recipientMode
    const missM = Math.max(0, 3 - s.counts.members), missN = Math.max(0, 3 - s.counts.notes)
    const ready = !missM && !missN
    need.textContent = ready ? 'The crew is in and the notes are wrapped. Start whenever everyone is here.' : `Still needed: ${[missM ? `${missM} more ${missM === 1 ? 'person' : 'people'}` : '', missN ? `${missN} more ${missN === 1 ? 'note' : 'notes'}` : ''].filter(Boolean).join(' and ')}.`
    startBtn.disabled = !ready
    startBtn.setAttribute('aria-disabled', String(!ready))
  }
  function tick() {
    const l = snapOf(c).collectUntil - c.now()
    const t = l > 0 ? `Notes close in ${span(l)}.` : 'The deadline passed. The host can start whenever the crew is ready.'
    if (when.textContent !== t) when.textContent = t
  }
  update()
  return { el: root, update, tick, focusEl: h1, label: 'Wrap your notes' }
}

/* ───────────────────────── locked: the box is shaken ───────────────────────── */
export function lockedScene(): SceneInst {
  const gift = giftBox({ tag: '?' })
  const h1 = h('h1', { class: 'title center', tabindex: '-1', text: 'Shaking the box…' })
  const el = h('section', { class: 'scene locked' }, blob(), h('div', { class: 'art-wrap shake' }, gift.el), h1, h('p', { class: 'center', text: 'Notes are being shuffled into a secret order.' }))
  return { el, update() {}, tick() {}, focusEl: h1, label: 'Shuffling the notes' }
}

/* ───────────────────────── guessing ───────────────────────── */
const dots = (layer: number, total: number) => h('ol', { class: 'dots', 'aria-hidden': 'true' }, ...Array.from({ length: total }, (_, i) => h('li', { class: i < layer ? 'done' : i === layer ? 'now' : '' })))

export function guessScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const layer = s0.layer
  const gift = giftBox({ tag: String(layer + 1) }); gift.open(true)
  const h1 = h('h1', { class: 'title sm', tabindex: '-1' }, h('span', { class: 'kicker', text: `Gift ${layer + 1} of ${s0.layerCount}` }), h('span', { class: 'q', text: 'Who wrapped this?' }))
  const bar = h('div', { class: 'bar-time', 'aria-hidden': 'true' }, h('i'))
  const secs = h('span', { class: 'secs', role: 'timer', 'aria-live': 'off', 'aria-label': 'Time left to guess' })
  const timer = h('div', { class: 'timer-row' }, h('span', { class: 'lbl', text: 'Guess within' }), secs, bar)
  const note = paper(s0.note!, 'drop-in')
  const total = Math.max(45_000, (s0.guessUntil ?? 0) - c.now())
  const tags = h('div', { class: 'tags', role: 'group', 'aria-label': 'Who do you think wrote it?' })
  const pips = h('div', { class: 'pips', 'aria-hidden': 'true' })
  const status = h('p', { class: 'status', role: 'status' })
  const err = h('p', { class: 'err', role: 'alert' })
  let selected: string | null = null, lockedTo: string | null = null, drawn = ''
  const lock = h('button', { class: 'btn primary big', type: 'button', 'data-t': 'lock', on: { click: async () => {
    if (!selected || lockedTo) return
    lock.disabled = true; err.textContent = ''
    try { await c.act.guess(layer, selected); lockedTo = selected; vibrate(30); c.announce('Guess locked in.') } catch (e) { err.textContent = errorText(e) }
    update()
  } } }, 'Lock my guess')
  const early = btn('Reveal now', 'ghost', async () => { try { await c.act.reveal(layer) } catch (e) { err.textContent = errorText(e) } }, { 'data-t': 'reveal-now' })
  const authorNote = h('div', { class: 'author-note', 'data-t': 'author-note' }, h('h2', { text: 'This one is yours.' }), h('p', { text: 'Poker face on. Everyone else is guessing right now.' }))

  const art = h('div', { class: 'art-col' }, h('div', { class: 'art-wrap' }, gift.el), note)
  const body = h('div', { class: 'body-col' }, h1, dots(layer, s0.layerCount), timer, authorNote, tags, lock, pips, status, err, c.sess.role === 'host' ? early : null)
  const root = h('section', { class: 'scene guess' }, blob(), art, body)

  function drawTags(s: Snap) {
    const final = lockedTo ?? s.myGuess
    const sig = s.members.map((m) => m.id).join() + (final ?? '') + selected + s.iAmAuthor
    if (sig === drawn) return
    drawn = sig; clear(tags)
    if (s.iAmAuthor) return // the author has nothing to guess: render no controls at all
    s.members.filter((m: Member) => m.id !== s.me.id).forEach((m, i) => {
      const pressed = (final ?? selected) === m.id
      tags.append(h('button', { class: 'tag-btn' + (pressed ? ' on' : '') + (final && final !== m.id ? ' dim' : ''), type: 'button', 'aria-pressed': String(pressed), disabled: !!final || s.iAmAuthor, 'data-t': 'tag', css: { '--i': String(i), '--t': String(((i * 53) % 11) - 5) },
        on: { click: () => { selected = m.id; vibrate(10); drawn = ''; update() } } }, h('i', { class: 'hole', 'aria-hidden': 'true' }), h('span', { text: m.nickname })))
    })
  }
  function update() {
    const s = snapOf(c)
    const final = lockedTo ?? s.myGuess
    drawTags(s)
    authorNote.hidden = !s.iAmAuthor; tags.hidden = s.iAmAuthor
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
    bar.style.setProperty('--p', String(Math.min(1, left / total)))
    root.classList.toggle('urgent', left < 10_000 && left > 0)
    if (left === 0) lock.disabled = true
  }
  update()
  return { el: root, update, tick, focusEl: h1, label: `Gift ${layer + 1} of ${s0.layerCount} unwrapped. Who wrapped this?` }
}

/* ───────────────────────── synchronized countdown ───────────────────────── */
export function revealScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const h1 = h('h1', { class: 'title sm', tabindex: '-1' }, h('span', { class: 'kicker', text: `Gift ${s0.layer + 1} of ${s0.layerCount}` }), h('span', { class: 'q', text: 'The stamp lands in…' }))
  const num = h('div', { class: 'count-num', 'aria-hidden': 'true', 'data-t': 'count' })
  const gift = giftBox({ tag: String(s0.layer + 1) }); gift.open(true)
  const poised = h('div', { class: 'stamp-poised', 'aria-hidden': 'true' }, h('span', { text: 'WRITTEN' }), h('span', { text: 'BY' }))
  const el = h('section', { class: 'scene reveal' }, blob(), h('div', { class: 'art-col' }, h('div', { class: 'art-wrap' }, gift.el), paper(s0.note!, 'small'), poised), h('div', { class: 'body-col center' }, h1, num, h('p', { class: 'hint', text: 'Everyone sees it at the same moment.' })))
  function tick() {
    const s = snapOf(c), left = Math.max(0, (s.revealAt ?? 0) - c.now())
    const n = Math.ceil(left / 1000)
    const t = n > 0 ? String(n) : '…'
    if (num.textContent !== t) { num.textContent = t; num.classList.remove('pop'); void num.getBoundingClientRect(); num.classList.add('pop'); if (n > 0) vibrate(8) }
    el.classList.toggle('lift', left < 700)
  }
  tick()
  return { el, update: tick, tick, focusEl: h1, label: 'Reveal countdown' }
}

/* ───────────────────────── the stamp ───────────────────────── */
export function revealedScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const layer = s0.layer
  const h1 = h('h1', { class: 'title sm', tabindex: '-1' }, h('span', { class: 'kicker', text: `Gift ${layer + 1} of ${s0.layerCount}` }), h('span', { class: 'q', text: 'Stamped.' }))
  const stage = h('div', { class: 'card-stage' })
  const verdict = h('div', { class: 'verdict' })
  const holdBar = h('div', { class: 'bar-time hold', 'aria-hidden': 'true' }, h('i'))
  const holdTxt = h('p', { class: 'hold-txt' })
  const err = h('p', { class: 'err', role: 'alert' })
  const nextLabel = s0.layer + 1 < s0.layerCount ? 'Next gift' : 'See the finale'
  const nextBtn = btn(nextLabel, 'primary big', async () => { try { await c.act.advance(layer) } catch (e) { err.textContent = errorText(e) } }, { 'data-t': 'next' })
  const wait = h('p', { class: 'waiting', text: 'The stamp is on its way…' })
  const root = h('section', { class: 'scene revealed' }, blob(), h('div', { class: 'art-col' }, stage), h('div', { class: 'body-col' }, h1, wait, verdict, holdBar, holdTxt, c.sess.role === 'host' ? nextBtn : null, err))
  let stamped = false
  function render(r: Reveal) {
    const s = snapOf(c)
    stamped = true; wait.hidden = true
    const author = nameOf(s, r.authorId)
    const fresh = s.revealAt !== null && c.now() - s.revealAt < 2500 && !reduced()
    const stamp = h('div', { class: 'stamp' + (fresh ? ' slam' : ' set'), 'data-t': 'stamp', 'data-author': author, 'data-ts': String(Date.now()), 'data-server-ts': String(Math.round(c.now())), 'data-reveal-at': String(s.revealAt ?? 0) }, h('span', { class: 'by', text: 'WRITTEN BY' }), h('b', { text: author }))
    clear(stage)
    stage.append(h('div', { class: 'art-wrap' }, paper({ id: r.noteId, text: r.text, mood: s.note?.mood ?? null }, 'plain'), stamp, h('i', { class: 'ink-ring', 'aria-hidden': 'true' })))
    if (fresh) { root.classList.add('thud'); vibrate(40) }
    const right = r.guesses.filter((g) => g.correct), wrong = r.guesses.filter((g) => !g.correct)
    const mine = r.guesses.find((g) => g.memberId === s.me.id)
    const line = r.authorId === s.me.id ? `You wrote this one. ${wrong.length} of ${r.guesses.length} were fooled.` : mine ? (mine.correct ? 'You nailed it.' : `You guessed ${nameOf(s, mine.guessedId)}. Not this time.`) : 'You did not lock a guess this round.'
    clear(verdict)
    verdict.append(h('h2', { text: `${author} wrote it` }), h('p', { class: 'mine-line', text: line }),
      h('p', { class: 'tally', text: `${right.length} of ${r.guesses.length} guessed right` }),
      h('ul', { class: 'guessers', 'aria-label': 'Guesses' }, ...r.guesses.map((g) => h('li', { class: g.correct ? 'ok' : 'no' }, h('span', { class: 'who', text: nameOf(s, g.memberId) }), h('span', { class: 'res', text: g.correct ? ' ✓ right' : ` ✗ guessed ${nameOf(s, g.guessedId)}` })))))
    c.announce(`Stamped. Written by ${author}. ${line}`)
  }
  function tick(s = snapOf(c)) {
    const left = Math.max(0, (s.holdUntil ?? 0) - c.now())
    const total = Math.max(1, (s.holdUntil ?? 0) - (s.revealAt ?? 0))
    holdBar.style.setProperty('--p', String(Math.min(1, left / total)))
    holdTxt.textContent = s.layer + 1 < s.layerCount ? `Next gift in ${Math.ceil(left / 1000)}s` : `Finale in ${Math.ceil(left / 1000)}s`
  }
  function update() {
    const r = c.feed.reveals.get(layer)
    if (r && !stamped) render(r)
    tick()
  }
  update()
  return { el: root, update, tick: () => tick(), focusEl: h1, label: 'Stamped' }
}

/* ───────────────────────── finale: scoreboard and memory wall ───────────────────────── */
export function finaleScene(c: Ctx): SceneInst {
  const s0 = snapOf(c)
  const h1 = h('h1', { class: 'title', tabindex: '-1', 'aria-label': 'That was every gift' }, h('span', { class: 'kicker', 'aria-hidden': 'true', text: "That's every" }), h('span', { class: 'name', 'aria-hidden': 'true' }, letters('GIFT!', 'name-letters')))
  const awards = h('div', { class: 'awards' })
  const board = h('ol', { class: 'board', 'aria-label': 'Scoreboard' })
  const wall = h('div', { class: 'wall', 'aria-label': 'Every note and who wrote it' })
  const again = btn('Wrap another gift', 'primary big', () => c.nav('#/new'))
  const root = h('section', { class: 'scene finale' }, blob(), h('div', { class: 'body-col wide' }, h1, h('p', { class: 'lede center', text: `For ${s0.recipient}, from everyone. This room stays for 7 days.` }), awards, h('h2', { class: 'sub', text: 'Scoreboard' }), board, h('h2', { class: 'sub', text: 'Every note, stamped' }), wall, h('div', { class: 'actions' }, again), c.sess.role === 'host' ? dangerZone(c) : null))
  let sig = ''
  function update() {
    const s = snapOf(c)
    const layers = [...c.feed.reveals.values()].sort((a, b) => a.layer - b.layer)
    const next = layers.map((l) => l.layer).join()
    if (next === sig) return
    sig = next
    const sc = c.feed.scores()
    const rows = s.members.map((m) => ({ m, correct: sc[m.id]?.correct ?? 0, fooled: sc[m.id]?.fooled ?? 0 })).sort((a, b) => b.correct - a.correct || b.fooled - a.fooled || a.m.nickname.localeCompare(b.m.nickname))
    const top = (k: 'correct' | 'fooled') => { const mx = Math.max(0, ...rows.map((r) => r[k])); return mx ? rows.filter((r) => r[k] === mx).map((r) => r.m.nickname) : [] }
    const award = (title: string, who: string[], sub: string) => h('div', { class: 'award' }, h('span', { class: 'rosette', 'aria-hidden': 'true' }), h('h3', { text: title }), h('b', { text: who.length ? who.join(' & ') : '—' }), h('span', { text: who.length ? sub : 'Nobody scored' }))
    clear(awards); awards.append(award('Best detective', top('correct'), 'most correct guesses'), award('Best disguise', top('fooled'), 'fooled the most people'))
    clear(board)
    rows.forEach((r, i) => board.append(h('li', { class: r.m.id === s.me.id ? 'me' : '' }, h('span', { class: 'rank', text: String(i + 1) }), h('span', { class: 'nm', text: r.m.nickname + (r.m.id === s.me.id ? ' (you)' : '') }), h('span', { class: 'pts', text: `${r.correct} right · ${r.fooled} fooled` }))))
    clear(wall)
    for (const l of layers) wall.append(h('figure', { class: 'memory', css: { '--tilt': String(((l.layer * 37) % 7) - 3) } }, h('blockquote', { text: l.text }), h('figcaption', {}, h('b', { text: nameOf(s, l.authorId) }), h('span', { text: ` · ${l.guesses.filter((g) => g.correct).length} of ${l.guesses.length} guessed it` }))))
    if (layers.length < s.layerCount) wall.append(h('p', { class: 'hint', text: 'Loading the rest of the notes…' }))
    c.announce(`Finale. Best detective: ${top('correct').join(' and ') || 'nobody'}.`)
  }
  update()
  return { el: root, update, tick() {}, focusEl: h1, label: 'Finale' }
}

/* ───────────────────────── dead ends ───────────────────────── */
export function goneScene(kind: 'expired' | 'missing' | 'lost' | 'busy', retry?: () => void, home?: () => void): SceneInst {
  const t = ({ expired: ['Put away', 'This gift has been put away.'], missing: ["Can't find it", 'There is no gift at this link. It may have expired or the link is wrong.'], lost: ['Not signed in', 'This device is not part of that gift. Open your invite link to join, or use the device you joined on.'], busy: ['Too many windows', 'This gift is open in too many places, or the server is full. Close extra tabs and try again.'] } as Record<string, [string, string]>)[kind]!
  const h1 = h('h1', { class: 'title sm', tabindex: '-1', text: t[0] })
  const el = h('section', { class: 'scene gone' }, blob(), h('div', { class: 'body-col center' }, h1, h('p', { text: t[1] }), retry ? btn('Try again', 'primary', retry) : null, btn('Back to the start', 'ghost', () => home?.())))
  return { el, update() {}, tick() {}, focusEl: h1, label: t[1] }
}
