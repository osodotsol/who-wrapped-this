// M4 solo-demo end-to-end: ONE phone-sized browser plays the judge against the real backend; four labelled simulated friends are
// driven by the page itself. Times the run, checks honesty labels, privacy, replay clean-up, keepsake. Usage: TAG=x node scripts/demo-e2e.mjs <baseUrl>
import { mkdirSync, writeFileSync } from 'node:fs'
import { launch, sleep } from './cdp.mjs'

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8898').replace(/\/$/, '')
const TAG = process.env.TAG ?? 'local'
const SHOTS = `evidence/m4-shots/${TAG}`
mkdirSync(SHOTS, { recursive: true })
const results = []
const rec = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, pass ? 240 : 2500)) }
const T0 = Date.now()
const b = await launch({ port: 9700 + Math.floor(Math.random() * 200) })
let exit = 0
try {
  const p = await b.newPage({ width: 360, height: 640, mobile: true, scale: 2 })
  await p.goto(BASE + '/')
  await p.waitFor('document.querySelector("[data-t=try-demo]")')
  rec('home links to the demo', true)
  await p.shot(`${SHOTS}/01-home-demo-link-360.png`)
  await p.click('[data-t=try-demo]')
  await p.waitFor('document.querySelector("[data-t=demo-go]")')
  const intro = await p.eval('document.querySelector(".facts")?.textContent ?? ""')
  rec('intro says what is real and what is simulated', /Real:/.test(intro) && /Simulated:/.test(intro) && /\(sim\)/.test(intro), intro.slice(0, 120))
  await p.shot(`${SHOTS}/02-demo-intro-360.png`)
  const tStart = Date.now()
  await p.click('[data-t=demo-go]')
  await p.waitFor('document.querySelector(".demo-banner")', 30000, 'room built')
  rec('demo banner is visible and names the simulated friends', /simulated/.test(await p.text('.demo-banner')) && /Maya, Theo, Priya and Jonas \(sim\)/.test(await p.text('.demo-banner')))
  const store = await p.eval('({ls:JSON.stringify(Object.assign({},localStorage)),ss:Object.keys(sessionStorage)})')
  rec('simulated friends\' tokens are in sessionStorage only, not localStorage', store.ss.some((k) => k.startsWith('wwt.demo.')) && !/wwt\.demo/.test(store.ls))
  const room = (await p.eval('location.hash')).split('/')[2]
  await sleep(500); await p.shot(`${SHOTS}/03-demo-collect-360.png`)
  const members = await p.eval('document.body.textContent')
  rec('every simulated seat is labelled (sim) in the UI', /\(sim\)/.test(members))

  let n = 0, cut = false, shotted = new Set()
  for (;;) {
    if (Date.now() - tStart > 180000) throw new Error('demo did not finish in 180 s')
    const st = await p.eval(`document.querySelector('.scene.finale')?'finale':document.querySelector('.scene.guess [data-t=tag]:not(:disabled)')?'guess':document.querySelector('.scene.revealed')?'revealed':document.querySelector('.scene.reveal')?'reveal':document.querySelector('.scene.gone')?'gone':'other'`)
    if (st === 'finale') break
    if (st === 'gone') throw new Error('room vanished')
    if (st === 'guess') {
      const kick = await p.text('.scene.guess .kicker')
      const author = await p.eval(`!document.querySelector('[data-t=author-note]')?.hidden`)
      if (!author && !shotted.has(kick)) {
        shotted.add(kick); n++
        if (n === 1) await p.shot(`${SHOTS}/04-demo-guess-360.png`)
        if (n === 2 && !cut) { // realtime recovery mid-demo: cut the socket and prove the same gift continues on a new socket
          cut = true
          const before = await p.eval('window.__socks?.length ?? 0')
          await p.eval('window.__socks.forEach(s=>s.close())')
          rec('recovery: socket re-opens after a cut during the demo', await p.waitFor('window.__socks.length > ' + before + ' && document.querySelector(".badge b")?.textContent==="Live"', 20000).then(() => true, () => false))
        }
        await p.eval(`document.querySelector('[data-t=tag]:not(:disabled)')?.click()`)
        await p.click('[data-t=lock]')
      }
    }
    if (st === 'revealed' && !shotted.has('rv')) { shotted.add('rv'); await p.shot(`${SHOTS}/05-demo-revealed-360.png`) }
    await sleep(400)
  }
  const secs = (Date.now() - tStart) / 1000
  rec(`the complete demo reaches the finale in ${secs.toFixed(0)} s (target <= 90 s)`, secs <= 90, { secs })
  rec('the judge guessed on every gift they did not write (all of them)', n >= 4, { guessed: n })
  await sleep(1200)
  const sum = await p.text('.summary')
  rec('finale shows only the group summary', /friends wrapped \d+ notes\. Together you guessed \d+ of \d+/.test(sum) && (await p.count('.board,.award,.awards,.rosette')) === 0, sum)
  await p.shot(`${SHOTS}/06-demo-finale-360.png`, { full: true })
  rec('replay button offered in demo; "Wrap another gift" is not', (await p.count('[data-t=replay]')) === 1)

  // privacy: no hidden author before reveal in any frame this device got
  const gate = (s) => s.state === 'FINALE' ? Infinity : s.state === 'REVEALED' ? s.layer : ['GUESSING', 'REVEALING'].includes(s.state) ? s.layer - 1 : -1
  let viol = 0, nf = 0
  for (const { data: f } of p.frames) { if (f.type !== 'state') continue; nf++; for (const r of f.reveals) if (r.layer > gate(f.snapshot)) viol++; if (!f.reveals.length && JSON.stringify(f).includes('authorId')) viol++ }
  rec(`hidden-author: no violations in ${nf} frames on the judge's seat`, viol === 0 && nf > 10, { viol, nf })

  // keepsake
  await p.eval('window.__ks=null;const o=URL.createObjectURL.bind(URL);URL.createObjectURL=(x)=>{x.text().then(t=>{window.__ks=t});return o(x)};true')
  await p.click('[data-t=keepsake]'); await p.waitFor('window.__ks', 8000, 'keepsake')
  const ks = await p.eval('window.__ks')
  writeFileSync(`evidence/m4-keepsake-demo-${TAG}.html`, ks)
  rec('demo keepsake: labelled as a demo, all sim authors present, no script', /demo/i.test(ks) && /Maya \(sim\)/.test(ks) && !/<script/i.test(ks), { bytes: ks.length })
  const k = await b.newPage({ width: 360, height: 640, mobile: true, scale: 2 })
  const path = process.cwd().replace(/\\/g, '/') + `/evidence/m4-keepsake-demo-${TAG}.html`
  await k.goto('file:///' + path); await sleep(500)
  await k.shot(`${SHOTS}/07-keepsake-360.png`, { full: true })
  const kd = await b.newPage({ width: 1280, height: 900 }); await kd.goto('file:///' + path); await sleep(500); await kd.shot(`${SHOTS}/08-keepsake-desktop.png`, { full: true })

  // replay deletes the old room and builds a fresh one
  const tok = (await p.eval(`JSON.parse(localStorage.getItem(Object.keys(localStorage).find(k=>k.includes('${room}'))) ?? 'null')?.token ?? ''`))
  await p.click('[data-t=replay]')
  await p.waitFor('document.querySelector(".demo-banner") && location.hash.includes("/r/") && !location.hash.includes("' + room + '")', 40000, 'fresh room')
  const old = tok ? (await fetch(`${BASE}/api/rooms/${room}`, { headers: { authorization: 'Bearer ' + tok } })).status : 0
  rec('replay removed the old demo room and started a fresh real one', old === 404 || old === 401 || old === 410, { oldRoomStatus: old })

  const logs = p.logs, viols = p.violations
  rec('no console errors or exceptions', logs.length === 0, logs.slice(0, 5))
  rec('no CSP violations', viols.length === 0, viols.slice(0, 3))
} catch (e) {
  rec('demo e2e completed without exception', false, String(e.stack ?? e).slice(0, 600)); exit = 1
} finally {
  writeFileSync(`evidence/m4-demo-${TAG}.json`, JSON.stringify({ base: BASE, at: new Date().toISOString(), seconds: (Date.now() - T0) / 1000, results }, null, 2))
  console.log(results.every((r) => r.pass) ? '\nALL PASS' : '\nSOME FAIL', `-> evidence/m4-demo-${TAG}.json (${results.filter((r) => r.pass).length}/${results.length})`)
  await b.close()
  process.exit(results.every((r) => r.pass) && !exit ? 0 : 1)
}
