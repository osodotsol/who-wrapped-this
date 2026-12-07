// M5 visual capture of the static/marketing screens (no game). Usage: node scripts/m5-shots.mjs [baseUrl] ; OUT=dir
import { mkdirSync } from 'node:fs'
import { launch, sleep } from './cdp.mjs'
const BASE = (process.argv[2] ?? 'http://localhost:8898').replace(/\/$/, '')
const OUT = process.env.OUT ?? 'evidence/m5-shots/static'
mkdirSync(OUT, { recursive: true })
const b = await launch({ port: 9700 + Math.floor(Math.random() * 200) })
const reveal = `(async()=>{document.querySelectorAll('img').forEach(i=>i.loading='eager');await Promise.all([...document.images].map(i=>i.complete?1:new Promise(r=>{i.onload=i.onerror=r})));document.querySelectorAll('.rise').forEach(e=>e.classList.add('in'));await new Promise(r=>setTimeout(r,1200));return true})()`
try {
  const d = await b.newPage({ width: 1440, height: 900 })
  const m = await b.newPage({ width: 360, height: 640, mobile: true, scale: 2 })
  const d2 = await b.newPage({ width: 1280, height: 720 })
  await d2.goto(BASE + '/'); await sleep(4500); await d2.shot(`${OUT}/home-1280x720-fold.png`)
  console.log('fold CTAs', await d2.eval(`[...document.querySelectorAll('.hero .cta-row .btn')].map(e=>{const r=e.getBoundingClientRect();return Math.round(r.bottom)})`))
  for (const [p, tag] of [[d, 'desktop'], [m, '360']]) {
    await p.goto(BASE + '/'); await sleep(4500); await p.shot(`${OUT}/home-${tag}-fold.png`)
    await p.eval(reveal); await p.shot(`${OUT}/home-${tag}-full.png`, { full: true })
    await p.goto(BASE + '/#/gifts'); await sleep(800); await p.shot(`${OUT}/gifts-empty-${tag}.png`)
    await p.goto(BASE + '/#/new?occ=other'); await sleep(700); await p.shot(`${OUT}/create-1-${tag}.png`)
    await p.type('[data-t=recipient]', 'Jessica'); await p.type('[data-t=nick]', 'Sam'); await p.click('[data-t=next-step]'); await sleep(500); await p.shot(`${OUT}/create-2-${tag}.png`)
    await p.click('[data-t=next-step]'); await sleep(500); await p.shot(`${OUT}/create-3-${tag}.png`, { full: true })
    await p.goto(BASE + '/#/j/AAAAAAAAAAAAAAAAAAAAAA/CODE?for=Jessica'); await sleep(2600); await p.shot(`${OUT}/invite-${tag}.png`, { full: true })
    await p.goto(BASE + '/#/demo'); await sleep(700); await p.shot(`${OUT}/demo-intro-${tag}.png`)
  }
  await m.goto(BASE + '/'); await sleep(300); await m.eval(`document.querySelector('.menu-btn').click()`); await sleep(400); await m.shot(`${OUT}/nav-open-360.png`)
  const logs = [d, m, d2].flatMap((p) => p.logs), v = [d, m, d2].flatMap((p) => p.violations)
  console.log('console errors', logs.length, JSON.stringify(logs.slice(0, 3)), 'csp violations', v.length, JSON.stringify(v.slice(0, 3)))
} finally { await b.close() }
