// M3 UI end-to-end: drives the REAL built frontend in headless Chrome against a running backend (netlify dev, or a draft URL).
// Four isolated browser contexts play one game: Host (360px), Sam = the recipient (desktop, writes NO note), Bea and Cy (360px).
// Usage: node scripts/ui-e2e.mjs [baseUrl] ; env TAG=<label> names the evidence files.
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from './cdp.mjs'

const BASE = (process.argv[2] ?? 'http://localhost:8899').replace(/\/$/, '')
const TAG = process.env.TAG ?? 'local'
const SHOTS = `evidence/m3-shots/${TAG}`
mkdirSync(SHOTS, { recursive: true })
const results = [], notes = {}
const rec = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 240)) }
const T0 = Date.now()
const step = (s) => console.log(`\n== ${s} (${((Date.now() - T0) / 1000).toFixed(0)}s)`)

const BADGE_HOOK = `window.__badge=[];setInterval(()=>{const b=document.querySelector('.badge b');const v=b&&!document.querySelector('.badge.hidden')?b.textContent:null;if(v&&window.__badge.at(-1)!==v)window.__badge.push(v)},40);`
const b = await launch({ port: 9400 + Math.floor(Math.random() * 300) })
let exit = 0
try {
  const mk = (o) => b.newPage({ hook: BADGE_HOOK, ...o })
  const host = await mk({ width: 360, height: 640, mobile: true, scale: 2 })
  const sam = await mk({ width: 1440, height: 900 })
  const bea = await mk({ width: 360, height: 640, mobile: true, scale: 2 })
  const cy = await mk({ width: 360, height: 640, mobile: true, scale: 2 })
  const actors = [{ name: 'Host', p: host, mobile: true }, { name: 'Sam', p: sam, mobile: false }, { name: 'Bea', p: bea, mobile: true }, { name: 'Cy', p: cy, mobile: true }]
  const shot = (p, name) => p.shot(`${SHOTS}/${name}.png`)

  /* generic per-scene audit: one h1, focus moved to it, no horizontal scroll, touch targets >= 44px (mobile), every control named */
  const audit = async (p, label, mobile) => {
    const r = await p.eval(`(()=>{
      const vis=(e)=>{const r=e.getBoundingClientRect();const cs=getComputedStyle(e);return r.width>0&&r.height>0&&cs.visibility!=='hidden'&&!e.closest('[hidden],.hidden')&&!e.closest('.vh')&&r.bottom>0&&r.top<innerHeight*40};
      const ctl=[...document.querySelectorAll('button,a[href],textarea,input:not([type=hidden]),label[for],summary')].filter(vis).filter(e=>!(e.tagName==='INPUT'&&e.classList.contains('vh')));
      const small=ctl.filter(e=>{const r=e.getBoundingClientRect();return Math.min(r.width,r.height)<43.5}).map(e=>({t:e.tagName,txt:(e.textContent||e.getAttribute('aria-label')||'').trim().slice(0,24),w:Math.round(e.getBoundingClientRect().width),h:Math.round(e.getBoundingClientRect().height)}));
      const name=(e)=>(e.getAttribute('aria-label')||e.textContent||'').trim()||(e.labels&&e.labels[0]&&e.labels[0].textContent.trim())||e.getAttribute('placeholder')||'';
      const unnamed=ctl.filter(e=>!name(e)).map(e=>e.outerHTML.slice(0,80));
      return {h1:document.querySelectorAll('h1').length,focusH1:document.activeElement===document.querySelector('h1'),overflowX:document.documentElement.scrollWidth-document.documentElement.clientWidth,small,unnamed,live:(document.querySelector('[aria-live=polite].sr')||{}).textContent||'',controls:ctl.length}
    })()`)
    rec(`a11y ${label}: exactly one h1, controls named, no horizontal scroll`, r.h1 === 1 && !r.unnamed.length && r.overflowX <= 1, { h1: r.h1, unnamed: r.unnamed, overflowX: r.overflowX })
    if (mobile) rec(`360px ${label}: every control >= 44px`, !r.small.length, r.small.length ? r.small : { controls: r.controls })
    return r
  }

  /* ───────── 1. landing + create (host, 360px) ───────── */
  step('landing and create')
  await host.goto(BASE + '/')
  await host.waitFor('document.querySelector(".hero-h1")')
  rec('home: h1 is the product promise', /memories/.test(await host.eval('document.querySelector(".hero-h1").textContent')))
  await audit(host, 'home', true)
  await shot(host, '01-home-360')
  await sam.goto(BASE + '/'); await sam.waitFor('document.querySelector(".hero-h1")'); await shot(sam, '01-home-desktop')
  // keyboard: the skip link is reachable, and becomes visible when focused
  await host.eval(`document.querySelector('.skip').focus()`)
  rec('keyboard: skip link is focusable and slides into view', await host.eval(`document.activeElement.classList.contains('skip') && document.activeElement.getBoundingClientRect().top >= 0`))

  await host.click('[data-t=wrap-gift]')
  await host.waitFor('document.querySelector("[data-t=recipient]")')
  await audit(host, 'create form', true)
  await shot(host, '02-create-360')
  await host.type('[data-t=recipient]', 'Sam')
  await host.type('[data-t=nick]', 'Host')
  await host.click('[data-t=next-step]'); await sleep(200)
  await host.eval(`document.querySelector('label[for=occasion-thanks]').click()`)
  await host.click('[data-t=next-step]'); await sleep(200)
  await host.eval(`document.querySelector('label[for=hours-48]').click()`)
  await audit(host, 'create step 3', true)
  await host.click('[data-t=create]')
  await host.waitFor('document.querySelector(".scene.collect")', 15000, 'collect scene after create')
  const invite = await host.eval('document.querySelector("[data-t=invite]").value')
  const m = /#\/j\/([A-Za-z0-9_-]{22})\/([A-Za-z0-9_-]+)\?for=Sam$/.exec(invite)
  rec('create: invite link carries room, code and the recipient name (client-side only)', !!m, invite.replace(/\/j\/.*\//, '/j/…/'))
  const room = m[1]
  const sessOf = (p) => p.eval(`JSON.parse(localStorage.getItem('wwt.s.${room}')||'null')`)
  const hs = await sessOf(host)
  rec('create: session (token, invite, role=host) persisted for reload recovery', hs?.role === 'host' && hs.token?.includes('.') && hs.invite === m[2])
  await sleep(300)
  await audit(host, 'collect (host)', true)
  await shot(host, '03-collect-host-360')

  /* ───────── 2. join: recipient participates WITHOUT a note ───────── */
  step('join')
  await sam.goto(invite)
  await sam.waitFor('document.querySelector("[data-t=join-nick]")')
  rec('join: invite page names the recipient', (await sam.eval('document.querySelector("h1").getAttribute("aria-label")')).includes('Sam'))
  await shot(sam, '04-join-desktop')
  await sam.type('[data-t=join-nick]', 'Sam')
  await sam.eval(`document.querySelector('label[for=j-recipient]').click()`)
  rec('join: recipient switch is a real checkbox the keyboard can reach', await sam.eval(`document.getElementById('j-recipient').checked === true`))
  await sam.click('[data-t=join]')
  await sam.waitFor('document.querySelector(".scene.collect.as-recipient")', 15000, 'recipient collect scene')
  rec('recipient: no composer is offered (no note to write)', (await sam.count('textarea')) === 0 && (await sam.count('[data-t=wrap]')) === 0 && (await sam.count('[data-t=recipient-note]')) === 1)
  await sleep(300); await audit(sam, 'collect (recipient)', false); await shot(sam, '05-collect-recipient-desktop')

  for (const [a, nick] of [[bea, 'Bea']]) {
    await a.goto(invite); await a.waitFor('document.querySelector("[data-t=join-nick]")')
    if (nick === 'Bea') { await audit(a, 'join', true); await shot(a, '04-join-360') }
    await a.type('[data-t=join-nick]', nick); await a.click('[data-t=join]')
    await a.waitFor('document.querySelector(".scene.collect")', 15000)
  }
  rec('collect: host start is disabled until 3 people and 3 notes exist', await host.waitFor('document.querySelector("[data-t=start]")?.disabled === true && /Still needed/.test(document.querySelector(".need").textContent)', 12000).then(() => true, () => false), await host.text('.need'))

  const wrap = async (p, text, mood) => {
    await p.type('#note-text', text)
    if (mood) await p.eval(`document.querySelector('label[for=mood-${mood}]').click()`)
    await p.waitFor('!document.querySelector("[data-t=wrap]").disabled')
    const before = await p.count('.shelf-item')
    await p.click('[data-t=wrap]')
    await p.waitFor(`document.querySelectorAll('.shelf-item').length > ${before}`, 15000, 'note on the shelf')
    await p.waitFor('document.querySelector("[data-t=wrap]") ? !document.querySelector("[data-t=wrap]").classList.contains("x") : true', 3000)
  }
  await wrap(host, 'NOTE-HOST-1 the time you burned the pancakes qz', 1)
  rec('collect: your own note appears on your shelf', (await host.text('.shelf')).includes('NOTE-HOST-1'))
  await shot(host, '06-wrapped-host-360')
  await audit(host, 'collect after wrapping', true)
  // counts are not pushed (guesses/notes do not bump v), so the 3 s sync loop must carry them to other devices
  rec('collect: another device sees the new note count without a reload', await sam.waitFor('[...document.querySelectorAll(".stat b")].map(x=>x.textContent).join(",")==="3,1"', 9000).then(() => true, () => false), await sam.eval('[...document.querySelectorAll(".stat b")].map(x=>x.textContent).join(",")'))

  await cy.goto(invite); await cy.waitFor('document.querySelector("[data-t=join-nick]")'); await cy.type('[data-t=join-nick]', 'Cy'); await cy.click('[data-t=join]'); await cy.waitFor('document.querySelector(".scene.collect")', 15000)
  await wrap(bea, 'NOTE-BEA-1 you always steal the last dumpling qz', 4)
  await wrap(bea, 'NOTE-BEA-2 thank you for the 3am pep talk qz', 2)
  await wrap(cy, 'NOTE-CY-1 your karaoke voice needs a licence qz', 3)
  const truth = { 'NOTE-HOST-1': 'Host', 'NOTE-BEA-1': 'Bea', 'NOTE-BEA-2': 'Bea', 'NOTE-CY-1': 'Cy' }
  await shot(bea, '07-wrapped-bea-360'); await shot(cy, '07-collect-cy-360')
  rec('hidden: nobody sees other people notes while collecting', !(await sam.eval('document.body.innerText')).includes('NOTE-') && !(await cy.eval('document.body.innerText')).includes('NOTE-BEA') && !(await cy.eval('document.body.innerText')).includes('NOTE-HOST'))
  rec('collect: a member with 0 notes still counts as crew (4 people, 4 notes)', await host.waitFor('[...document.querySelectorAll(".stat b")].map(x=>x.textContent).join(",")==="4,4" && !document.querySelector("[data-t=start]").disabled', 9000).then(() => true, () => false), await host.eval('[...document.querySelectorAll(".stat b")].map(x=>x.textContent).join(",")'))
  await shot(host, '08-ready-host-360'); await shot(sam, '08-ready-recipient-desktop')

  /* ───────── 3. play four layers through the UI ───────── */
  step('play')
  await host.click('[data-t=start]')
  await Promise.all(actors.map((a) => a.p.waitFor('document.querySelector(".scene.guess")', 20000, `${a.name} guess scene`)))
  const nLayers = 4
  const guessLog = []
  let reloaded = false, beaReloaded = false
  for (let layer = 0; layer < nLayers; layer++) {
    step(`layer ${layer + 1}`)
    await Promise.all(actors.map((a) => a.p.waitFor(`document.querySelector('.scene.guess .kicker')?.textContent === 'Gift ${layer + 1} of ${nLayers}'`, 20000, `${a.name} gift ${layer + 1}`)))
    const noteText = await host.text('.paper .note-text')
    const authorName = truth[noteText.match(/NOTE-[A-Z]+-\d/)[0]]
    // the stamp must not exist anywhere before the reveal
    rec(`layer ${layer + 1}: no stamp/author in any DOM before the reveal`, (await Promise.all(actors.map((a) => a.p.count('[data-t=stamp],[data-author]')))).every((n) => n === 0))
    if (layer === 0) {
      await audit(host, 'guess', true); await audit(sam, 'guess (recipient)', false)
      await shot(host, '09-guess-host-360'); await shot(sam, '09-guess-recipient-desktop')
    }
    // read every device's controls BEFORE anyone locks: the last guess sweeps all devices into the countdown
    const states = await Promise.all(actors.map((a) => a.p.eval(`({author:!document.querySelector('[data-t=author-note]').hidden,tags:[...document.querySelectorAll('[data-t=tag]')].map(x=>x.textContent),lock:!!document.querySelector('[data-t=lock]')&&!document.querySelector('[data-t=lock]').hidden})`)))
    for (const [i, a] of actors.entries()) {
      const mine = a.name === authorName
      const state = states[i]
      if (mine) {
        rec(`layer ${layer + 1}: the author (${a.name}) is told to sit out and gets no guess controls`, state.author && !state.tags.length && !state.lock, state)
        if (layer === 0) await shot(a.p, '10-author-sits-out-360')
        continue
      }
      rec(`layer ${layer + 1}: ${a.name} may guess among the other ${state.tags.length} people, never themselves`, !state.author && state.tags.length === 3 && !state.tags.includes(a.name), state.tags)
      if (a.name === 'Sam' && layer === 1) { // network drop on the recipient's device: socket is cut, UI must say so and recover on its own
        const before = await a.p.eval('window.__socks.length')
        await a.p.eval('window.__socks.forEach(s=>s.close())')
        rec('reconnect: badge shows Reconnecting then Live again, on a new socket, same scene', await a.p.waitFor('window.__badge.includes("Reconnecting") && window.__badge.at(-1)==="Live" && window.__socks.length > ' + before, 15000).then(() => true, () => false), await a.p.eval('window.__badge'))
        rec('reconnect: still on the same gift', (await a.p.text('.scene.guess .kicker')) === `Gift ${layer + 1} of ${nLayers}`)
        await a.p.eval(`window.dispatchEvent(new Event('offline'))`); await sleep(150)
        rec('offline: badge says Offline', (await a.p.text('.badge b')) === 'Offline')
        await a.p.eval(`window.dispatchEvent(new Event('online'))`)
        await a.p.waitFor('document.querySelector(".badge b").textContent==="Live"', 15000)
      }
      if (a.name === 'Cy' && layer >= 2 && !reloaded) { // hard reload before guessing: session recovers from storage
        reloaded = true
        await a.p.send('Page.reload'); await sleep(300)
        await a.p.waitFor(`document.querySelector('.scene.guess .kicker')?.textContent === 'Gift ${layer + 1} of ${nLayers}'`, 20000, 'Cy recovered after reload')
        rec('reload: the guess scene is restored from the saved session, no sign-in', (await a.p.text('.paper .note-text')) === noteText && (await a.p.text('.badge b')) !== null)
      }
      const correct = (i + layer) % 2 === 0
      const target = correct ? authorName : ['Host', 'Sam', 'Bea', 'Cy'].find((n) => n !== a.name && n !== authorName)
      await a.p.clickText('[data-t=tag]', target)
      rec(`layer ${layer + 1}: ${a.name} selecting ${target} marks it pressed`, await a.p.eval(`[...document.querySelectorAll('[data-t=tag]')].find(x=>x.textContent==='${target}').getAttribute('aria-pressed')==='true'`))
      if (layer === 0 && a.name === 'Host') await shot(a.p, '11-selected-host-360')
      await a.p.click('[data-t=lock]')
      await a.p.waitFor(`/Locked in: ${target}/.test(document.querySelector('.status')?.textContent||'') || document.querySelector('.scene.reveal,.scene.revealed')`, 8000, `${a.name} locked`) // the last guesser is swept straight into the countdown
      guessLog.push({ layer, who: a.name, target, correct: target === authorName })
      if (layer === 0 && a.name === 'Host') {
        rec('progress: another device sees "1 of 3 have locked" without any push', await sam.waitFor(`/1 of 3 have locked/.test(document.querySelector('.status')?.textContent||'')`, 9000).then(() => true, () => false), await sam.text('.status'))
        await shot(host, '12-locked-host-360')
      }
      if (a.name === 'Bea' && layer >= 2 && !beaReloaded && authorName !== 'Cy') { beaReloaded = true // locked guess survives a reload
        await a.p.send('Page.reload'); await sleep(300)
        await a.p.waitFor(`/Locked in: ${target}/.test(document.querySelector('.status')?.textContent||'')`, 20000, 'locked guess restored')
        rec('reload: a locked guess stays locked (read back from the server)', await a.p.eval(`[...document.querySelectorAll('[data-t=tag]')].every(x=>x.disabled)`))
      }
    }
    // everyone locked -> early reveal: countdown on every device
    await Promise.all(actors.map((a) => a.p.waitFor('document.querySelector(".scene.reveal [data-t=count]")', 15000, `${a.name} countdown`)))
    if (layer === 0) { await audit(sam, 'countdown', false); await shot(host, '13-countdown-host-360'); await shot(sam, '13-countdown-desktop') }
    await Promise.all(actors.map((a) => a.p.waitFor('document.querySelector("[data-t=stamp]")', 15000, `${a.name} stamp`)))
    const st = await Promise.all(actors.map((a) => a.p.eval(`(()=>{const s=document.querySelector('[data-t=stamp]');return {author:s.dataset.author,ts:+s.dataset.ts,srv:+s.dataset.serverTs,at:+s.dataset.revealAt,focusH1:document.activeElement===document.querySelector('h1')}})()`)))
    const spread = Math.max(...st.map((s) => s.ts)) - Math.min(...st.map((s) => s.ts))
    const late = st.map((s) => s.srv - s.at)
    rec(`layer ${layer + 1}: every device stamps "${authorName}" (the real author)`, st.every((s) => s.author === authorName), st.map((s) => s.author))
    rec(`layer ${layer + 1}: stamp lands within 250 ms across 4 devices`, spread <= 250, { spreadMs: spread, lateVsServerRevealAtMs: late })
    notes[`layer${layer + 1}`] = { spreadMs: spread, lateVsRevealAtMs: late }
    if (layer === 0) { await sleep(900); await audit(host, 'stamped', true); await shot(host, '14-stamp-host-360'); await shot(sam, '14-stamp-desktop') }
    const verdict = await host.eval(`[document.querySelector('.tally')?.textContent, document.querySelectorAll('.guessers li').length]`)
    rec(`layer ${layer + 1}: verdict shows only the group tally of 3 guessers, no per-person ranking`, /^[0-9] of 3 friends guessed it$/.test(verdict[0]) && verdict[1] === 0, verdict)
    await host.click('[data-t=next]')
  }

  /* ───────── 4. finale ───────── */
  step('finale')
  await Promise.all(actors.map((a) => a.p.waitFor('document.querySelector(".scene.finale .wall .memory")', 20000, `${a.name} finale`)))
  await sleep(600)
  const sess = await sessOf(host)
  const api = async (path, token) => (await fetch(BASE + path, { headers: { authorization: 'Bearer ' + token } })).json()
  const srvSnap = await api(`/api/rooms/${room}`, sess.token), srvRes = await api(`/api/rooms/${room}/results`, sess.token)
  const nameOf = Object.fromEntries(srvSnap.members.map((x) => [x.id, x.nickname]))
  const tot = srvRes.layers.reduce((n, l) => n + l.guesses.length, 0), good = srvRes.layers.reduce((n, l) => n + l.guesses.filter((g) => g.correct).length, 0)
  for (const a of actors) {
    const sum = await a.p.text('.summary')
    rec(`finale (${a.name}): group summary matches the server (${good} of ${tot}), no scoreboard or awards`, sum.includes(`guessed ${good} of ${tot}`) && (await a.p.eval('document.querySelectorAll(".board,.award,.awards,.rosette").length')) === 0, sum)
    const wall = await a.p.eval(`[...document.querySelectorAll('.memory')].map(f=>({t:f.querySelector('blockquote').textContent,a:f.querySelector('figcaption b').textContent}))`)
    rec(`finale (${a.name}): memory wall has all 4 notes with the true authors`, wall.length === 4 && wall.every((w) => truth[w.t.match(/NOTE-[A-Z]+-\d/)[0]] === w.a), wall.map((w) => w.a))
  }
  rec('finale: the guesses we made through the UI are what the server graded', guessLog.every((g) => { const l = srvRes.layers.find((x) => x.layer === g.layer); const mem = Object.entries(nameOf).find(([, n]) => n === g.who)[0]; return l.guesses.find((x) => x.memberId === mem)?.correct === g.correct }), { guesses: guessLog.length })
  rec('recipient (no note) guessed on every layer and is in the crew', srvRes.layers.every((l) => l.guesses.some((g) => nameOf[g.memberId] === 'Sam')) && srvSnap.members.some((x) => x.nickname === 'Sam'))
  await audit(host, 'finale', true); await audit(sam, 'finale (desktop)', false)
  step('keepsake')
  await sam.eval('window.__ks=null;const o=URL.createObjectURL.bind(URL);URL.createObjectURL=(b)=>{b.text().then(t=>{window.__ks=t});return o(b)};true')
  await sam.click('[data-t=keepsake]'); await sam.waitFor('window.__ks', 8000, 'keepsake blob')
  const ks = await sam.eval('window.__ks')
  writeFileSync(`evidence/m4-keepsake-${TAG}.html`, ks)
  rec('keepsake: standalone html, no script, no external requests, strict CSP', !/<script/i.test(ks) && !/(src|href)=["']https?:/i.test(ks) && /default-src 'none'/.test(ks) && ks.length > 2000, { bytes: ks.length })
  rec('keepsake: contains every note and its true author', Object.keys(truth).every((k) => ks.includes(k)) && Object.values(truth).every((n) => ks.includes(n)), Object.keys(truth).length)
  rec('keepsake: no competitive framing', !/leaderboard|winner|best disguise|fooled/i.test(ks))
  await shot(host, '15-finale-host-360', { full: true }); await host.shot(`${SHOTS}/15-finale-host-360-full.png`, { full: true }); await sam.shot(`${SHOTS}/15-finale-desktop-full.png`, { full: true }); await shot(sam, '15-finale-desktop')

  /* ───────── 5. hidden-data scan over every WebSocket frame every device received ───────── */
  step('leak scan')
  const gate = (s) => s.state === 'FINALE' ? Infinity : s.state === 'REVEALED' ? s.layer : ['GUESSING', 'REVEALING'].includes(s.state) ? s.layer - 1 : -1
  const texts = Object.fromEntries(srvRes.layers.map((l) => [l.layer, l.text]))
  let viol = 0, nFrames = 0
  for (const a of actors) for (const { data: f } of a.p.frames) {
    if (f.type !== 'state') continue
    nFrames++
    for (const r of f.reveals) if (r.layer > gate(f.snapshot)) viol++
    if (!f.reveals.length && JSON.stringify(f).includes('authorId')) viol++
    const L = ['COLLECTING', 'LOCKED'].includes(f.snapshot.state) ? -1 : f.snapshot.layer
    for (const [layer, text] of Object.entries(texts)) if (Number(layer) > L && JSON.stringify(f.snapshot).includes(text) && !(f.snapshot.myNotes ?? []).some((n) => n.text === text)) viol++
  }
  rec(`hidden-author: no violations in ${nFrames} WebSocket state frames across 4 devices`, viol === 0 && nFrames > 20, { violations: viol, frames: nFrames })
  const monotone = actors.every((a) => a.p.frames.filter((x) => x.data.type === 'state').every((x, i, arr) => i === 0 || x.data.snapshot.v >= arr[i - 1].data.snapshot.v || x.data.full))
  rec('versions never regress on any device (equal versions allowed)', monotone)

  /* ───────── 6. dead ends ───────── */
  step('error paths')
  const lost = await b.newPage({ width: 360, height: 640, mobile: true })
  await lost.goto(`${BASE}/#/r/${room}`); await lost.waitFor('document.querySelector(".scene.gone")')
  rec('a device that never joined gets a clear "not signed in", not data', (await lost.text('h1')) === 'Not signed in')
  await lost.goto(`${BASE}/#/j/${room}/${m[2]}?for=Sam`); await lost.waitFor('document.querySelector("[data-t=join-nick]")')
  await lost.type('[data-t=join-nick]', 'Late'); await lost.click('[data-t=join]')
  await lost.waitFor('document.querySelector(".err")?.textContent', 10000)
  rec('late join after the start is refused with a human message', /moved on/.test(await lost.text('.err')), await lost.text('.err'))
  await lost.goto(`${BASE}/#/j/${room}/WRONGCODE12?for=Sam`); await lost.waitFor('document.querySelector("[data-t=join-nick]")')
  await lost.type('[data-t=join-nick]', 'Zed'); await lost.click('[data-t=join]'); await lost.waitFor('document.querySelector(".err")?.textContent', 10000)
  rec('wrong invite code is refused with a human message', /invite link/.test(await lost.text('.err')), await lost.text('.err'))
  await lost.close()

  /* ───────── 7. reduced motion + dark mode ───────── */
  step('reduced motion')
  const rm = await b.newPage({ width: 360, height: 640, mobile: true, reducedMotion: true })
  await rm.goto(BASE + '/'); await rm.waitFor('document.querySelector(".hero-h1")'); await sleep(500)
  const anim = await rm.eval('document.getAnimations().filter(a=>a.playState==="running").length')
  rec('reduced motion: home has no running animations', anim === 0, { running: anim, bubbleAnimation: await rm.eval('getComputedStyle(document.querySelector(".bub")).animationName') })
  await rm.click('[data-t=wrap-gift]'); await rm.waitFor('document.querySelector("[data-t=recipient]")')
  await rm.type('[data-t=recipient]', 'Kim'); await rm.type('[data-t=nick]', 'Reduced'); await rm.click('[data-t=next-step]'); await rm.click('[data-t=next-step]'); await rm.click('[data-t=create]')
  await rm.waitFor('document.querySelector(".scene.collect")', 15000); await sleep(1100)
  const anim2 = await rm.eval('document.getAnimations().filter(a=>a.playState==="running").length')
  await rm.type('#note-text', 'quiet note qz'); await rm.waitFor('!document.querySelector("[data-t=wrap]").disabled'); await rm.click('[data-t=wrap]')
  await rm.waitFor('document.querySelectorAll(".shelf-item").length===1', 8000)
  rec('reduced motion: collect scene and wrapping run without animation', anim2 === 0 && (await rm.eval('document.getAnimations().filter(a=>a.playState==="running").length')) === 0, { running: anim2 })
  await shot(rm, '16-reduced-motion-collect-360')
  await rm.close()
  const dk = await b.newPage({ width: 360, height: 640, mobile: true, scale: 2, dark: true })
  await dk.goto(BASE + '/'); await dk.waitFor('document.querySelector(".hero-h1")'); await sleep(400); await shot(dk, '17-home-dark-360')
  rec('dark scheme: the marketing page stays light (photography-led, D-M5)', (await dk.eval('getComputedStyle(document.body).backgroundColor')) === 'rgb(250, 247, 240)')
  await dk.goto(BASE + '/#/gifts'); await dk.waitFor('document.querySelector(".gifts-h1")'); await sleep(300); await shot(dk, '17-gifts-dark-360')
  rec('dark scheme: app pages (My Gifts) turn dark', (await dk.eval('getComputedStyle(document.body).backgroundColor')) === 'rgb(23, 27, 24)')
  await dk.close()

  /* ───────── 8. console hygiene ───────── */
  const all = [...actors.map((a) => a.p)]
  const logs = all.flatMap((p) => p.logs), viols = all.flatMap((p) => p.violations)
  rec('no console errors or exceptions on any device', logs.length === 0, logs.slice(0, 5))
  rec('no Content-Security-Policy violations (strict CSP, no inline script or style)', viols.length === 0, viols.slice(0, 3))
} catch (e) {
  rec('e2e completed without exception', false, String(e.stack ?? e).slice(0, 600)); exit = 1
} finally {
  writeFileSync(`evidence/m3-ui-${TAG}.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results, notes }, null, 2))
  console.log(results.every((r) => r.pass) ? '\nALL PASS' : '\nSOME FAIL', `-> evidence/m3-ui-${TAG}.json (${results.filter((r) => r.pass).length}/${results.length})`)
  await b.close()
  process.exit(results.every((r) => r.pass) && !exit ? 0 : 1)
}
