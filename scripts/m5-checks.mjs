// M5 frontend checks that the game e2e does not cover: keyboard, anchors, menu, create-flow state, sample interaction,
// link integrity, My Gifts against real rooms, reduced motion on the homepage, and a short motion capture of the hero.
// Usage: node scripts/m5-checks.mjs [baseUrl]   (local devserver; creates 2 rooms)
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from './cdp.mjs'
const BASE = (process.argv[2] ?? 'http://localhost:8898').replace(/\/$/, '')
const OUT = 'evidence/m5-shots/checks'
mkdirSync(OUT, { recursive: true }); mkdirSync(`${OUT}/motion`, { recursive: true })
const results = []
const rec = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 240)) }
const b = await launch({ port: 9800 + Math.floor(Math.random() * 150) })
let exit = 0
try {
  const d = await b.newPage({ width: 1280, height: 800 })
  const key = async (p, k, code = k, kc = 0) => { await p.send('Input.dispatchKeyEvent', { type: 'keyDown', key: k, code, windowsVirtualKeyCode: kc }); await p.send('Input.dispatchKeyEvent', { type: 'keyUp', key: k, code, windowsVirtualKeyCode: kc }) }
  const tab = (p) => key(p, 'Tab', 'Tab', 9)
  const active = (p) => p.eval(`(()=>{const e=document.activeElement;return (e.getAttribute('aria-label')||e.textContent||e.tagName).trim().slice(0,40)})()`)

  /* motion capture: hero chat sequence, 14 frames over ~5 s */
  await d.goto(BASE + '/')
  for (let i = 0; i < 14; i++) { await d.shot(`${OUT}/motion/hero-${String(i).padStart(2, '0')}.png`); await sleep(330) }

  /* keyboard order */
  await d.goto(BASE + '/'); await sleep(300)
  rec('keyboard: focus starts on the page heading after navigation', await d.eval(`document.activeElement===document.querySelector('h1')`))
  await d.eval(`document.querySelector('.skip').focus()`)
  const order = [await active(d)]
  for (let i = 0; i < 7; i++) { await tab(d); order.push(await active(d)) }
  rec('keyboard: skip link, brand, nav links, create, then hero CTAs in reading order', order[0] === 'Skip to content' && order[1].startsWith('Who Wrapped This?') && order.includes('How it works') && order.includes('Create a free gift') && order.indexOf('Create a gift') < order.indexOf('Create a free gift'), order)
  rec('keyboard: focused control shows a visible focus ring', await d.eval(`getComputedStyle(document.activeElement).outlineStyle !== 'none'`))

  /* section anchors */
  await d.eval(`location.hash = '#/?s=faq'`); await sleep(1200)
  rec('anchor: "Questions" link scrolls to the FAQ and focuses its heading', await d.eval(`document.activeElement.id === 'faq-t' && Math.abs(document.getElementById('faq').getBoundingClientRect().top) < 140`))
  await d.eval(`location.hash = '#/?s=how'`); await sleep(1200)
  rec('anchor: "How it works" works from the homepage without a reload', await d.eval(`document.activeElement.id === 'how-t'`))

  /* link integrity: every href on the homepage is an internal route or section that exists */
  const links = await d.eval(`[...document.querySelectorAll('a[href]')].map(a=>a.getAttribute('href'))`)
  const ok = (h) => h === '#stage' || /^#\/(new(\?occ=(birthday|anniversary|farewell|thanks|congrats|other))?|demo|gifts)?$/.test(h) || (/^#\/\?s=([a-z]+)$/.test(h) && links && true)
  const sections = await d.eval(`[...document.querySelectorAll('a[href^="#/?s="]')].every(a=>document.getElementById(a.getAttribute('href').split('=')[1]))`)
  rec('links: every homepage link is a real route or an existing section (no dead links)', links.every(ok) && sections, links.filter((h) => !ok(h)))

  /* sample interaction (no room is created) */
  const before = await d.eval(`performance.getEntriesByType('resource').filter(r=>/\\/api\\//.test(r.name)).length`)
  await d.eval(`document.getElementById('showcase').scrollIntoView()`); await sleep(500)
  await d.eval(`[...document.querySelectorAll('.name-btn')].find(b=>b.textContent==='Theo').click()`)
  await d.eval(`[...document.querySelectorAll('.sc-actions .btn')].find(b=>b.textContent==='Lock my guess').click()`)
  await d.waitFor(`document.querySelector('.sc-paper .stamp')`, 6000, 'sample stamp')
  await sleep(700); await d.shot(`${OUT}/sample-reveal-desktop.png`)
  const st = await d.eval(`document.querySelector('.sc-status').textContent`)
  const after = await d.eval(`performance.getEntriesByType('resource').filter(r=>/\\/api\\//.test(r.name)).length`)
  rec('sample: pick, lock, countdown, stamp; reports the guess; makes no API call', /You guessed Theo\. It was Maya\./.test(st) && after === before, { st, apiCalls: after - before })

  /* create flow: Enter advances, Back keeps values, preset occasion from the link */
  await d.goto(BASE + '/#/new?occ=farewell'); await sleep(400)
  await d.type('[data-t=recipient]', 'Ola'); await d.type('[data-t=nick]', 'Kai')
  await d.eval(`document.getElementById('f-nick').focus()`); await key(d, 'Enter', 'Enter', 13); await sleep(300)
  const s2 = await d.eval(`({count:document.querySelector('.step-count').textContent, occ:document.querySelector('input[name=occasion]:checked').value, focus:document.activeElement.id})`)
  rec('create: Enter moves to step 2 with the occasion preset from the link and focus on it', s2.count === 'Step 2 of 3' && s2.occ === 'farewell' && s2.focus === 'occasion-farewell', s2)
  await d.eval(`[...document.querySelectorAll('.step-actions .btn')].find(b=>b.textContent==='Back').click()`); await sleep(200)
  rec('create: Back keeps what was typed', await d.eval(`document.getElementById('f-recipient').value==='Ola' && document.getElementById('f-nick').value==='Kai'`))
  rec('create: no room is created before the last step', (await d.eval(`performance.getEntriesByType('resource').filter(r=>/\\/api\\/rooms$/.test(r.name)).length`)) === 0)
  await d.click('[data-t=next-step]'); await d.click('[data-t=next-step]'); await d.click('[data-t=create]')
  await d.waitFor('document.querySelector(".scene.collect")', 15000, 'room after create')
  rec('create: one confirmed submit makes one room and enters it', (await d.eval(`performance.getEntriesByType('resource').filter(r=>/\\/api\\/rooms$/.test(r.name)).length`)) === 1)
  const room = (await d.eval('location.hash')).split('/')[2]

  /* gift room tabs by keyboard */
  await d.eval(`document.getElementById('tab-overview').focus()`); await key(d, 'ArrowRight', 'ArrowRight', 39); await sleep(100)
  rec('gift room: arrow keys move between tabs and show the right panel', await d.eval(`document.activeElement.id==='tab-people' && !document.getElementById('panel-people').hidden && document.getElementById('panel-overview').hidden`))
  await d.shot(`${OUT}/room-people-desktop.png`)

  /* My Gifts: the real room is verified; a broken record says so and can be removed */
  await d.eval(`localStorage.setItem('wwt.s.ZZZZZZZZZZZZZZZZZZZZZZ', JSON.stringify({room:'ZZZZZZZZZZZZZZZZZZZZZZ',token:'x.y',nick:'Me',role:'member',recipient:false,invite:'c',idem:null,title:'Old friend',forName:'Old friend',savedAt:1}))`)
  await d.goto(BASE + '/#/gifts'); await d.waitFor(`document.querySelectorAll('.gift-row').length===2 && !document.body.textContent.includes('Checking…')`, 10000, 'gifts verified')
  await sleep(300); await d.shot(`${OUT}/gifts-desktop.png`)
  const rows = await d.eval(`[...document.querySelectorAll('.gift-row')].map(r=>r.textContent)`)
  rec('my gifts: real room shows recipient, occasion, organizer role, live status and server counts', rows.some((t) => /For Ola/.test(t) && /Farewell/.test(t) && /Organizer/.test(t) && /Collecting notes/.test(t) && /1 person · 0 notes/.test(t)), rows)
  rec('my gifts: a record the server does not know is shown as unavailable, never as active', rows.some((t) => /Old friend/.test(t) && /(Expired|no longer signed in)/.test(t)))
  rec('my gifts: no token is ever rendered', !(await d.eval('document.body.innerHTML')).includes('x.y') && !(await d.eval(`document.body.innerHTML.includes(JSON.parse(localStorage.getItem('wwt.s.${room}')).token)`)))
  await d.eval(`[...document.querySelectorAll('.filter')].find(b=>b.textContent.startsWith('Expired')).click()`); await sleep(100)
  rec('my gifts: filters narrow the list', (await d.count('.gift-row')) === 1)
  await d.eval(`[...document.querySelectorAll('.gift-row .btn')].find(b=>b.textContent==='Remove from this browser').click()`); await sleep(200)
  rec('my gifts: remove drops only that browser record', !(await d.eval(`localStorage.getItem('wwt.s.ZZZZZZZZZZZZZZZZZZZZZZ')`)) && !!(await d.eval(`localStorage.getItem('wwt.s.${room}')`)))
  const m = await b.newPage({ width: 360, height: 640, mobile: true, scale: 2 })
  await m.goto(BASE + '/#/gifts'); await sleep(600); await m.shot(`${OUT}/gifts-empty-360.png`)

  /* mobile menu */
  await m.goto(BASE + '/'); await sleep(300)
  await m.eval(`document.querySelector('.menu-btn').click()`); await sleep(250)
  const open = await m.eval(`document.querySelector('.menu-btn').getAttribute('aria-expanded')==='true' && getComputedStyle(document.querySelector('.nav-menu')).display!=='none'`)
  await key(m, 'Escape', 'Escape', 27); await sleep(150)
  rec('mobile menu: opens, Escape closes it and returns focus to the toggle', open && (await m.eval(`document.querySelector('.menu-btn').getAttribute('aria-expanded')==='false' && document.activeElement===document.querySelector('.menu-btn')`)))
  await m.eval(`document.querySelector('.menu-btn').click()`); await sleep(150); await m.eval(`document.querySelector('.nav-menu a[href="#/gifts"]').click()`); await sleep(400)
  rec('mobile menu: a link navigates and closes the menu', await m.eval(`location.hash==='#/gifts' && !document.querySelector('.site-nav').classList.contains('open')`))

  /* reduced motion: homepage content is all visible without animation */
  const r = await b.newPage({ width: 1280, height: 800, reducedMotion: true })
  await r.goto(BASE + '/'); await sleep(600)
  rec('reduced motion: every section is visible with no scroll-reveal hiding', await r.eval(`[...document.querySelectorAll('.rise')].every(e=>getComputedStyle(e).opacity==='1') && document.getAnimations().filter(a=>a.playState==='running').length===0`))
  // the planted unknown record answers 404 by design
  const logs = [d, m, r].flatMap((p) => p.logs).filter((l) => !/status of 404/.test(l.text)), viols = [d, m, r].flatMap((p) => p.violations)
  rec('no console errors or CSP violations', !logs.length && !viols.length, { logs: logs.slice(0, 3), viols: viols.slice(0, 3) })
} catch (e) { rec('checks completed without exception', false, String(e.stack ?? e).slice(0, 500)); exit = 1 } finally {
  writeFileSync(`evidence/m5-checks-${process.env.TAG ?? 'local'}.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), results }, null, 2))
  await b.close()
  const fails = results.filter((x) => !x.pass).length
  console.log(`\n${results.length - fails}/${results.length} passed`)
  process.exit(fails ? 1 : exit)
}
