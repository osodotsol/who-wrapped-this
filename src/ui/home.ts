import { clear, h, reduced, rise } from './dom.ts'
import { mark, seal, wordmark } from './art.ts'

const img = (src: string, alt: string, cls = '', eager = false, w = 0, hh = 0) => h('img', { src, alt, class: cls, loading: eager ? 'eager' : 'lazy', decoding: 'async', ...(w ? { width: w, height: hh } : {}) })
const sectionHead = (id: string, eyebrow: string, title: (Node | string)[], lede?: string, cls = '') => h('header', { class: 'sec-head rise ' + cls }, h('p', { class: 'eyebrow', text: eyebrow }), h('h2', { class: 'sec-title', id }, ...title), lede ? h('p', { class: 'sec-lede', text: lede }) : null)
const em = (t: string) => h('em', { text: t })

/** Scrolls to a homepage section and moves focus to its heading (keyboard and screen-reader users land where they asked). */
export function scrollToSection(id: string) {
  const el = document.getElementById(id)
  if (!el) return
  el.scrollIntoView({ behavior: reduced() ? 'auto' : 'smooth', block: 'start' })
  const t = el.querySelector<HTMLElement>('h2')
  if (t) { t.tabIndex = -1; t.focus({ preventScroll: true }) }
}

/* ── hero: editorial split, photo with an illustrative group chat that plays once ── */
function hero(): HTMLElement {
  const h1 = h('h1', { class: 'hero-h1', id: 'hero-title', tabindex: '-1' }, 'The best gifts aren’t ', em('things.'), h('br'), 'They’re memories.')
  const bub = (side: 'l' | 'r', who: string, text: string, i: number) => h('li', { class: `bub ${side}`, css: { '--i': String(i) } }, h('span', { class: `av t${i % 5}`, 'aria-hidden': 'true', text: who }), h('span', { class: 'bub-txt', text }))
  const chat = h('ol', { class: 'chat', 'aria-label': 'Illustration: a group chat planning a gift' },
    bub('l', 'M', 'Guys, Alex’s birthday is tomorrow.', 0),
    bub('r', 'T', 'Let’s do something different this year.', 1),
    bub('l', 'P', 'Wait… I have an idea!', 2),
    h('li', { class: 'invite-card', css: { '--i': '3' } }, mark('mark sm'), h('span', { class: 'ic-txt' }, h('b', { text: 'Write a secret note for Alex' }), h('span', { text: 'You’re invited · Who Wrapped This?' })), h('span', { class: 'ic-open', 'aria-hidden': 'true', text: 'Open' })),
    bub('r', 'J', 'Okay, this is actually cute.', 4))
  return h('section', { class: 'hero', 'aria-labelledby': 'hero-title' },
    h('div', { class: 'hero-copy' },
      h('p', { class: 'eyebrow hero-eyebrow', text: 'Secret notes from everyone · Unwrapped together' }),
      h1,
      h('p', { class: 'lede', text: 'Friends, family or colleagues each write a secret note for one person. Then you unwrap them together, guess who wrote each one, and watch the names appear on everyone’s screen.' }),
      h('div', { class: 'cta-row' },
        h('a', { class: 'btn primary lg', href: '#/new', 'data-t': 'wrap-gift' }, 'Create a free gift'),
        h('a', { class: 'btn outline lg', href: '#/demo', 'data-t': 'try-demo' }, 'Try the demo')),
      h('p', { class: 'reassure' }, h('span', { text: 'Free to use' }), h('span', { text: 'No account needed' }), h('span', { text: 'Solo demo in about 90 seconds' }))),
    h('figure', { class: 'hero-visual' },
      img('/img/hero.webp', 'Friends laughing together at a rooftop birthday party', 'hero-img', true, 1400, 933),
      chat,
      h('figcaption', { class: 'illus-tag', text: 'Illustration · stock photo, sample conversation' })))
}

/* ── concept: why this is not a group card ── */
function concept(): HTMLElement {
  return h('section', { class: 'concept stack', 'aria-labelledby': 'concept-t' },
    h('div', { class: 'wrap concept-grid' },
      h('div', { class: 'concept-copy rise' },
        h('p', { class: 'eyebrow', text: 'Why it feels different' }),
        h('h2', { class: 'sec-title', id: 'concept-t' }, 'A card gets signed. ', em('This gets unwrapped.')),
        h('p', { class: 'sec-lede', text: 'A group card is read once, alone, with every name already in plain sight. Here, every message arrives as a small mystery, and the moment you find out who wrote it is a second surprise everyone shares.' })),
      h('figure', { class: 'concept-photo rise' }, img('/img/concept.webp', 'Two people exchanging a gift wrapped in kraft paper and red ribbon', '', false, 1000, 667)),
      h('div', { class: 'compare rise' },
        h('div', { class: 'cmp old' }, h('h3', { text: 'The usual group card' }), h('ul', {}, ...['Passed around until someone remembers', 'Names next to every line', 'Read once, by one person'].map((t) => h('li', { text: t })))),
        h('div', { class: 'cmp new' }, h('h3', {}, 'A Who ', em('Wrapped'), ' This? gift'), h('ul', {}, ...['Everyone writes when it suits them', 'Every note stays anonymous until its reveal', 'Unwrapped live, together, then kept as a keepsake'].map((t) => h('li', { text: t })))))))
}

/* ── how it works: five steps, each with an illustrative product preview ── */
function how(): HTMLElement {
  const pv = (cls: string, ...kids: (Node | string)[]) => h('div', { class: 'pv ' + cls, 'aria-hidden': 'true' }, ...kids)
  const steps: [string, string, HTMLElement][] = [
    ['Create a gift for someone special', 'Their name, the occasion and how long friends have to write. No account, no payment.',
      pv('pv-create', h('span', { class: 'pv-label', text: 'Who is it for?' }), h('span', { class: 'pv-input', text: 'Alex' }), h('span', { class: 'pv-chips' }, h('i', { class: 'on', text: 'Birthday' }), h('i', { text: 'Farewell' }), h('i', { text: 'Thank you' })))],
    ['Invite their favourite people', 'Share one invitation link in the group chat. People join with a nickname.',
      pv('pv-invite', h('span', { class: 'pv-link', text: '…/#/j/your-invitation-link' }), h('span', { class: 'pv-btn', text: 'Copy link' }), h('span', { class: 'pv-faces' }, ...['M', 'T', 'P', 'J', 'S'].map((x, i) => h('i', { class: `av t${i}`, text: x }))))],
    ['Collect secret personal messages', 'Everyone writes up to three short notes. Nobody, not even the organizer, sees who wrote what.',
      pv('pv-note', h('span', { class: 'pv-paper', text: 'Still the only person who laughs at my terrible puns.' }), h('span', { class: 'pv-env' }, seal('seal sm'), h('b', { text: 'Wrapped' })))],
    ['Unwrap and guess together', 'Start the celebration when everyone is together. Each note appears for all at once: who wrote it?',
      pv('pv-guess', h('span', { class: 'pv-paper sm', text: 'Thank you for answering my 2am panic texts.' }), h('span', { class: 'pv-chips' }, h('i', { text: 'Maya' }), h('i', { class: 'on', text: 'Theo' }), h('i', { text: 'Priya' })))],
    ['Reveal authors and keep the memories', 'The server reveals each name at the same moment for everyone. Download every note as a keepsake.',
      pv('pv-stamp', h('span', { class: 'pv-paper sm', text: 'Your playlists carried me through three moves.' }), h('span', { class: 'pv-stampmark' }, h('small', { text: 'Written by' }), h('b', { text: 'Priya' })))],
  ]
  return h('section', { class: 'how', id: 'how', 'aria-labelledby': 'how-t' },
    h('div', { class: 'wrap how-grid' },
      h('div', { class: 'how-side' }, sectionHead('how-t', 'How it works', ['Five steps from ', em('“we should do something”'), ' to a gift they’ll keep.'], 'Asynchronous where it should be, live where it matters.'), h('p', { class: 'pv-note-label', text: 'Previews are illustrations of the real screens.' })),
      h('ol', { class: 'steps' }, ...steps.map(([t, d, p], i) => h('li', { class: 'step rise' + (i % 2 ? ' alt' : '') }, h('span', { class: 'step-n', 'aria-hidden': 'true', text: String(i + 1).padStart(2, '0') }), h('div', { class: 'step-copy' }, h('h3', {}, h('span', { class: 'sr', text: `Step ${i + 1}: ` }), t), h('p', { text: d })), p)))),
  )
}

/* ── seasonal campaign ── */
function holiday(): HTMLElement {
  return h('section', { class: 'holiday stack', id: 'holiday', 'aria-labelledby': 'holiday-t' },
    h('div', { class: 'holiday-in' },
      h('figure', { class: 'holiday-photo rise' }, img('/img/holiday.webp', 'Hands wrapping a present with red ribbon beside warm fairy lights', '', false, 1600, 1067)),
      h('div', { class: 'holiday-copy rise' },
        h('p', { class: 'eyebrow', text: 'Holidays 2026' }),
        h('h2', { class: 'holiday-title', id: 'holiday-t' }, 'Some gifts ', em('can’t be bought.')),
        h('p', { text: 'This year, gather secret notes from the whole family, from the office or from friends scattered across time zones. Then open them together on the day, around the table or on a video call.' }),
        h('a', { class: 'btn ivory lg', href: '#/new?occ=other' }, 'Create a Christmas surprise'),
        h('p', { class: 'fine', text: 'Holiday gifts use the “Holidays & just because” occasion. Free, like every gift.' }))))
}

/* ── occasions: an editorial mosaic, each opening the create flow with a supported occasion ── */
const OCC_TILES: [string, string, string, string, string][] = [
  ['birthday', 'Birthdays', 'Another year, a stack of secret notes.', '/img/occ-birthday.webp', 'A woman blowing out birthday candles surrounded by friends'],
  ['other', 'Christmas & holidays', 'The one present nobody can wrap alone.', '/img/occ-holiday.webp', 'A woman in a knit sweater holding a small wrapped present'],
  ['anniversary', 'Anniversaries', 'Years of stories, told by the people who saw them.', '/img/occ-anniversary.webp', 'An older couple laughing together on a sofa'],
  ['congrats', 'Congratulations & graduations', 'Big news deserves a chorus.', '/img/occ-congrats.webp', 'Graduates in gowns throwing their caps in the air'],
  ['farewell', 'Farewells', 'Send them off with everything you never said.', '/img/occ-farewell.webp', 'Friends raising glasses at a dinner under string lights'],
  ['thanks', 'Appreciation & just because', 'For the colleague, the coach, the friend who showed up.', '/img/occ-thanks.webp', 'Hands opening a handwritten letter from an envelope'],
]
function occasions(): HTMLElement {
  return h('section', { class: 'occasions', id: 'occasions', 'aria-labelledby': 'occ-t' },
    h('div', { class: 'wrap' },
      sectionHead('occ-t', 'Occasions', ['For every moment that ', em('deserves more than a signature.')]),
      h('ul', { class: 'mosaic' }, ...OCC_TILES.map(([v, t, line, src, alt], i) => h('li', { class: `tile tile-${i} rise` },
        h('a', { href: `#/new?occ=${v}`, class: 'tile-link' },
          img(src, alt, 'tile-img'),
          h('span', { class: 'tile-copy' }, h('b', { class: 'tile-t', text: t }), h('span', { class: 'tile-line', text: line }), h('span', { class: 'tile-go', text: 'Start this gift' }))))))))
}

/* ── interactive sample: pick an author, lock it, watch the stamp. Runs in the browser only; no room is created. ── */
const SAMPLES = [
  { text: 'You turned a rainy Tuesday into a movie night and never mentioned it again.', by: 'Maya' },
  { text: 'Thank you for answering my 2am panic texts like they were totally normal.', by: 'Theo' },
  { text: 'Your playlists have carried me through three moves and one bad haircut.', by: 'Priya' },
]
function showcase(): HTMLElement {
  const names = ['Maya', 'Theo', 'Priya', 'Jonas']
  let i = 0, pick: string | null = null, busy = false
  const text = h('p', { class: 'note-text' })
  const stampSlot = h('div', { class: 'sig' }, h('span', { class: 'sig-label', text: 'Written by' }), h('span', { class: 'sig-line', 'aria-hidden': 'true' }))
  const choices = h('div', { class: 'sc-choices', role: 'group', 'aria-label': 'Who do you think wrote it?' })
  const status = h('p', { class: 'sc-status', role: 'status' })
  const lock = h('button', { class: 'btn primary', type: 'button' }, 'Lock my guess')
  const next = h('button', { class: 'btn outline', type: 'button', hidden: true }, 'Try another note')
  const draw = () => {
    clear(choices)
    for (const n of names) choices.append(h('button', { class: 'name-btn' + (pick === n ? ' on' : ''), type: 'button', 'aria-pressed': String(pick === n), 'data-initials': n[0], disabled: busy || !!stampSlot.querySelector('.stamp'), on: { click: () => { pick = n; draw(); lock.disabled = false } } }, n))
  }
  const load = () => {
    pick = null; busy = false; text.textContent = SAMPLES[i]!.text
    stampSlot.querySelector('.stamp')?.remove(); stampSlot.classList.remove('done')
    status.textContent = 'Pick who you think wrote this note.'
    lock.hidden = false; lock.disabled = true; next.hidden = true; draw()
  }
  lock.addEventListener('click', async () => {
    if (!pick || busy) return
    busy = true; lock.disabled = true; draw()
    const fast = reduced()
    for (let n = 3; n > 0 && !fast; n--) { status.textContent = `Revealing in ${n}…`; await new Promise((r) => setTimeout(r, 650)) }
    const s = SAMPLES[i]!
    stampSlot.append(h('span', { class: 'stamp' + (fast ? ' set' : ' slam') }, h('b', { text: s.by })))
    stampSlot.classList.add('done')
    status.textContent = pick === s.by ? `You guessed ${pick}. Right!` : `You guessed ${pick}. It was ${s.by}.`
    busy = false; lock.hidden = true; next.hidden = false; draw(); next.focus()
  })
  next.addEventListener('click', () => { i = (i + 1) % SAMPLES.length; load(); (choices.firstElementChild as HTMLElement | null)?.focus() })
  load()
  return h('section', { class: 'showcase stack', id: 'showcase', 'aria-labelledby': 'sc-t' },
    h('div', { class: 'wrap sc-grid' },
      h('div', { class: 'sc-copy rise' },
        h('p', { class: 'eyebrow', text: 'Try the reveal' }),
        h('h2', { class: 'sec-title', id: 'sc-t' }, 'Who wrote ', em('this one?')),
        h('p', { class: 'sec-lede', text: 'In a real celebration every note appears on everyone’s screen together, guesses lock in, and the server reveals the author to all at the same moment.' }),
        h('p', { class: 'sample-tag', text: 'Sample interaction · runs in your browser · no gift is created' }),
        h('a', { class: 'btn outline', href: '#/demo' }, 'Play the full demo instead')),
      h('div', { class: 'sc-stage rise' },
        h('article', { class: 'paper sc-paper' }, h('span', { class: 'paper-kicker', text: 'Sample note' }), text, stampSlot),
        h('div', { class: 'sc-side' }, choices, h('div', { class: 'sc-actions' }, lock, next), status))))
}

/* ── keepsake: what the downloadable file actually looks like ── */
function keepsake(): HTMLElement {
  const n = (t: string, by: string, tilt: string) => h('li', { class: 'ks-note', css: { '--tilt': tilt } }, h('p', { text: t }), h('span', { class: 'ks-by' }, 'written by ', h('b', { text: by })))
  return h('section', { class: 'keepsake', id: 'keepsake', 'aria-labelledby': 'ks-t' },
    h('div', { class: 'wrap ks-grid' },
      h('div', { class: 'ks-doc rise', role: 'img', 'aria-label': 'Preview of a keepsake file: a cover for Alex and two notes, each signed with its author' },
        h('div', { class: 'ks-cover', 'aria-hidden': 'true' }, h('span', { class: 'ks-kicker', text: 'A keepsake for' }), h('span', { class: 'ks-name', text: 'Alex' }), h('span', { class: 'ks-occ', text: 'Happy birthday · 5 friends · 6 notes' })),
        h('ul', { class: 'ks-notes', 'aria-hidden': 'true' }, n('Still the only person who laughs at my terrible puns.', 'Maya', '-1.2'), n('You make the whole group feel like the main character.', 'Jonas', '1'))),
      h('div', { class: 'ks-copy rise' },
        h('p', { class: 'eyebrow', text: 'The keepsake' }),
        h('h2', { class: 'sec-title', id: 'ks-t' }, 'Every note. Every name. ', em('Yours to keep.')),
        h('p', { class: 'sec-lede', text: 'When the last note is revealed, anyone in the gift can download a single file with every message and who wrote it. It is made on your device, opens without internet, prints beautifully and keeps working after the online room is gone.' }),
        h('ul', { class: 'ticks' }, ...['One HTML file, no app needed', 'Works offline and prints cleanly', 'Made after the reveal, never before'].map((t) => h('li', { text: t }))))))
}

/* ── FAQ: accurate to the real limits ── */
const FAQ: [string, string][] = [
  ['Do I need an account, or to pay?', 'No. Every gift is free and there is nothing to sign up for. You choose a nickname for each gift you create or join.'],
  ['How many people and notes do we need?', 'At least 3 people (the organizer counts) and 3 notes before the celebration can start. A gift holds up to 30 people, and each person can write up to 3 notes of up to 280 characters.'],
  ['How do I invite people?', 'After you create the gift, copy or share its invitation link in any messaging app. Anyone with the link can join while notes are being collected.'],
  ['Can the person we are celebrating take part?', 'Yes. They open the same invitation and choose “I’m the guest of honour”. They join the celebration and guess like everyone else, without writing a note. Nobody sees anyone’s notes while they are being collected.'],
  ['When does the celebration begin?', 'The organizer can start it as soon as 3 people and 3 notes are in. If nobody starts it, it begins when the collection window you picked (1 hour to 7 days) closes, as long as that minimum has been reached. Open the gift to watch with everyone.'],
  ['Who can see who wrote each note?', 'Nobody, the organizer included, until that note’s reveal. Authors are kept apart on the server and a name is only sent out when its reveal time arrives.'],
  ['What do you collect about me?', 'Only what you type: the nickname you choose and the notes you write, plus the gift’s name and occasion. They are used only to run the gift and to build your keepsake, they are not sold or shared (the site is hosted on Netlify), and people in the same gift see the nicknames. There are no accounts, analytics or ads. Your IP address is used briefly in server memory to limit abuse.'],
  ['How long does a gift stay online?', 'A gift that never starts is removed 3 days after its collection window closes. After the celebration the room stays available for 7 days, then it is deleted. The organizer can delete it at any time.'],
  ['Can I open my gifts on another device?', 'No. There are no accounts: My Gifts lists the gifts created or joined in this browser. Clearing browser data or switching devices removes access, and it cannot be restored for you.'],
  ['How do we keep the notes?', 'Download the keepsake at the end. It is one file with every note and its author that works offline, prints well and stays yours after the room is deleted.'],
]
function faq(): HTMLElement {
  return h('section', { class: 'faq stack', id: 'faq', 'aria-labelledby': 'faq-t' },
    h('div', { class: 'wrap faq-grid' },
      sectionHead('faq-t', 'Questions', ['Good to ', em('know.')], 'Short answers, accurate to how the product works today.'),
      h('div', { class: 'faq-list rise' }, ...FAQ.map(([q, a]) => h('details', { class: 'qa' }, h('summary', {}, h('span', { text: q }), h('i', { 'aria-hidden': 'true' })), h('p', { text: a }))))))
}

function closing(): HTMLElement {
  return h('section', { class: 'closing', 'aria-labelledby': 'close-t' },
    h('div', { class: 'wrap closing-in rise' },
      seal('seal lg'),
      h('h2', { class: 'closing-title', id: 'close-t' }, 'Someone you love ', em('deserves this.')),
      h('p', { text: 'It takes a minute to set up, and every note is a small surprise waiting to be opened.' }),
      h('div', { class: 'cta-row center' }, h('a', { class: 'btn ivory lg', href: '#/new' }, 'Create a free gift'), h('a', { class: 'btn outline-ivory lg', href: '#/demo' }, 'Try the demo'))))
}

export function footer(): HTMLElement {
  const link = (t: string, href: string) => h('li', {}, h('a', { href, text: t }))
  return h('footer', { class: 'site-foot' },
    h('div', { class: 'wrap foot-grid' },
      h('div', { class: 'foot-brand' }, h('a', { class: 'brand', href: '#/', 'aria-label': 'Who Wrapped This? Home' }, mark(), wordmark()), h('p', { text: 'Secret notes from the people who love them, unwrapped together.' })),
      h('nav', { 'aria-label': 'Footer' }, h('ul', { class: 'foot-links' }, link('How it works', '#/?s=how'), link('Occasions', '#/?s=occasions'), link('Questions', '#/?s=faq'), link('My Gifts', '#/gifts'), link('Create a gift', '#/new'), link('Try the demo', '#/demo'))),
      h('div', { class: 'foot-fine' },
        h('p', { text: 'Privacy: no accounts, ads or analytics. We store only the nicknames and notes people type into a gift, and use them only to run that gift and let its members download the keepsake. They are not sold or shared (the site is hosted on Netlify). They are deleted automatically, 3 days after an unstarted gift closes and 7 days after a celebration, or when the organizer deletes the gift. Your IP address is used briefly in server memory to limit abuse.' }),
        h('p', { text: 'Photography: Pexels-licensed stock; people shown are not customers. Runs on Netlify.' }))))
}

/** Marketing homepage. Returns a disposer for its observers. */
export function homeScreen(main: HTMLElement, section: string | null): () => void {
  clear(main)
  const page = h('div', { class: 'home' }, hero(), concept(), how(), holiday(), occasions(), showcase(), keepsake(), faq(), closing(), footer())
  main.append(page)
  const stop = rise(page)
  if (section) requestAnimationFrame(() => scrollToSection(section))
  else (page.querySelector('h1') as HTMLElement).focus({ preventScroll: true })
  return stop
}
