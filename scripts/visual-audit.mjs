// M4 visual polish audit: REAL rendered contrast (text made transparent, background pixels sampled from a screenshot),
// overlap of decorative elements with readable text, long-note legibility through the reveal, horizontal overflow, console/CSP errors.
// Usage: node scripts/visual-audit.mjs [baseUrl]   env TAG=<label>, ONLY=light|dark|reduced
import { mkdirSync, writeFileSync } from 'node:fs'
import { inflateSync } from 'node:zlib'
import { launch, sleep } from './cdp.mjs'

const BASE = (process.argv[2] ?? 'http://127.0.0.1:8898').replace(/\/$/, '')
const TAG = process.env.TAG ?? 'local'
const SHOTS = `evidence/m4-shots/polish-${TAG}`
mkdirSync(SHOTS, { recursive: true })
const results = [], worst = []
const rec = (name, pass, detail) => { results.push({ name, pass: !!pass, detail }); console.log(pass ? 'PASS' : 'FAIL', name, detail === undefined ? '' : JSON.stringify(detail).slice(0, 300)) }

function decodePng(buf) {
  let o = 8, w = 0, h = 0, ct = 0; const idat = []
  while (o < buf.length) { const len = buf.readUInt32BE(o), type = buf.toString('ascii', o + 4, o + 8), d = buf.subarray(o + 8, o + 8 + len); if (type === 'IHDR') { w = d.readUInt32BE(0); h = d.readUInt32BE(4); ct = d[9] } else if (type === 'IDAT') idat.push(d); o += 12 + len }
  const bpp = ct === 6 ? 4 : 3, raw = inflateSync(Buffer.concat(idat)), stride = w * bpp, px = Buffer.alloc(h * stride)
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], line = raw.subarray(y * (stride + 1) + 1, (y + 1) * (stride + 1))
    for (let x = 0; x < stride; x++) {
      const a = x >= bpp ? px[y * stride + x - bpp] : 0, b = y ? px[(y - 1) * stride + x] : 0, c = x >= bpp && y ? px[(y - 1) * stride + x - bpp] : 0
      const p = a + b - c, pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c)
      px[y * stride + x] = (line[x] + (f === 0 ? 0 : f === 1 ? a : f === 2 ? b : f === 3 ? (a + b) >> 1 : (pa <= pb && pa <= pc ? a : pb <= pc ? b : c))) & 255
    }
  }
  return { w, h, bpp, px }
}
const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4 }
const L = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b)
const ratio = (a, b) => { const [x, y] = [L(a), L(b)].sort((p, q) => q - p); return (x + 0.05) / (y + 0.05) }

const COLLECT = `(()=>{
  const out=[]; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
  for(let n;n=w.nextNode();){
    const t=n.textContent.trim(); if(!t) continue; const e=n.parentElement; if(!e||e.closest('.vh,.sr,script,style,[hidden],.hidden,.floater,.stamp,:disabled')) continue
    const cs=getComputedStyle(e); if(cs.visibility==='hidden'||cs.display==='none') continue
    let op=1; for(let x=e;x;x=x.parentElement) op*=parseFloat(getComputedStyle(x).opacity)
    if(op<.05) continue
    const m=(e instanceof SVGElement?cs.fill:cs.color).match(/[0-9.]+/g).map(Number)
    const r=document.createRange(); r.selectNodeContents(n)
    for(const b0 of r.getClientRects()){ let top0=b0.top,bot0=b0.bottom; for(let x=e;x&&x!==document.body;x=x.parentElement){const o=getComputedStyle(x).overflowY; if(o!=='visible'){const q=x.getBoundingClientRect(); top0=Math.max(top0,q.top+8); bot0=Math.min(bot0,q.bottom-8)}} if(bot0-top0<b0.height-1) continue /* clipped by a scroll container: only whole lines count */ ; const b={left:b0.left,top:b0.top,width:b0.width,height:b0.height,right:b0.right,bottom:b0.bottom}; if(b.width<2||b.height<2||b.bottom<0||b.top>innerHeight||b.right<0||b.left>innerWidth) continue
      let cov=false; for(const [fx,fy] of [[.5,.5],[.05,.1],[.95,.1],[.05,.9],[.95,.9]]){const top=document.elementFromPoint(Math.min(innerWidth-1,Math.max(0,b.left+b.width*fx)),Math.min(innerHeight-1,Math.max(0,b.top+b.height*fy))); if(top&&!e.contains(top)&&!top.contains(e)&&!e.closest('svg')) cov=true} if(cov) continue /* covered or clipped away: not visible text */
      out.push({t:t.slice(0,30),x:b.left,y:b.top,w:b.width,h:b.height,c:m.slice(0,3),a:(m[3]??1)*op,fs:parseFloat(cs.fontSize),fw:parseInt(cs.fontWeight),deco:!!e.closest('[aria-hidden=true]'),cls:e.className&&String(e.className.baseVal??e.className).slice(0,24)}) }
  } return out })()`
const HIDE = `(()=>{const s=new CSSStyleSheet();s.replaceSync('*{color:transparent!important;-webkit-text-stroke:0!important;text-shadow:none!important;caret-color:transparent!important}text{fill:transparent!important}::placeholder{color:transparent!important}');window.__hs=s;document.adoptedStyleSheets=[...document.adoptedStyleSheets,s];return true})()`
const UNHIDE = `(()=>{document.adoptedStyleSheets=document.adoptedStyleSheets.filter(x=>x!==window.__hs);return true})()`

const PAUSE = `(()=>{const s=new CSSStyleSheet();s.replaceSync('*,*::before,*::after{animation-play-state:paused!important}');window.__ps=s;document.adoptedStyleSheets=[...document.adoptedStyleSheets,s];return true})()`
const UNPAUSE = `(()=>{document.adoptedStyleSheets=document.adoptedStyleSheets.filter(x=>x!==window.__ps);return true})()`
const STAMP_INK = [0x9E, 0x30, 0x3D], PAPER = [0xFF, 0xFD, 0xF8] // M5 tokens --stamp on --paper
async function contrast(p, label, mode) { // a scene can advance between the text query and the screenshot (timers are real): re-measure once before calling a failure
  const a = await contrastOnce(p, label, mode)
  if (!a.bad.length) return rec(`contrast ${label} [${mode}]: ${a.n} text runs, all meet AA (4.5 / large 3)`, true)
  await sleep(500)
  const b2 = await contrastOnce(p, label, mode)
  rec(`contrast ${label} [${mode}]: ${b2.n} text runs, all meet AA (4.5 / large 3)`, b2.bad.length === 0, b2.bad.slice(0, 6)); worst.push({ label, mode, runs: b2.n, failing: b2.bad.length })
}
async function contrastOnce(p, label, mode) {
  await p.eval(`new Promise(r=>{const t=Date.now();const f=()=>{const run=document.getAnimations().filter(a=>isFinite(a.effect.getComputedTiming().endTime)&&a.playState==='running');(!run.length||Date.now()-t>3000)?r(true):setTimeout(f,100)};f()})`)
  await p.eval(PAUSE)
  const items = await p.eval(COLLECT)
  await p.eval(HIDE); await sleep(120)
  const r = await p.send('Page.captureScreenshot', { format: 'png', fromSurface: true })
  await p.eval(UNHIDE); await p.eval(UNPAUSE)
  if (await p.eval(`!!document.querySelector('.stamp')`)) { const r = ratio(STAMP_INK, PAPER); if (r < 4.5) bad.push({ t: 'stamp ink on paper', ratio: +r.toFixed(2) }) }
  const img = decodePng(Buffer.from(r.data, 'base64'))
  const dpr = img.w / (await p.eval('innerWidth'))
  const bad = []; let min = 99
  for (const it of items) {
    let wc = 99
    for (let i = 0; i < 24; i++) { // glyphs live in the middle band of a line box: sample 25..75% of its height, 8..92% of its width
      const px = Math.min(img.w - 1, Math.max(0, Math.round((it.x + it.w * (.08 + .84 * ((i % 8) / 7))) * dpr))), py = Math.min(img.h - 1, Math.max(0, Math.round((it.y + it.h * (.25 + .5 * (Math.floor(i / 8) / 2))) * dpr)))
      const o = (py * img.w + px) * img.bpp, bg = [img.px[o], img.px[o + 1], img.px[o + 2]]
      const fg = it.c.map((v, k) => Math.round(v * it.a + bg[k] * (1 - it.a)))
      const q = ratio(fg, bg); if (q < wc) { wc = q; it.bg = bg }
    }
    const large = it.fs >= 24 || (it.fs >= 18.66 && it.fw >= 700), need = large ? 3 : 4.5
    min = Math.min(min, wc / need)
    if (wc < need) bad.push({ bg: it.bg, dbg: process.env.DEBUG ? JSON.stringify([it.c, it.a, it.x, it.y, it.w, it.h, dpr, img.w, img.h, img.bpp]) : undefined, t: it.t, ratio: +wc.toFixed(2), need, fs: it.fs, deco: it.deco, cls: it.cls })
  }
  { const r = ratio(STAMP_INK, PAPER); if (await p.eval(`!!document.querySelector('.stamp')`) && r < 4.5) bad.push({ t: 'stamp ink on paper', ratio: +r.toFixed(2) }) }
  if (bad.length && process.env.DEBUG) writeFileSync(`${SHOTS}/debug-${mode}-${label}-hidden.png`, Buffer.from(r.data, 'base64'))
  return { n: items.length, bad }
}

/* decorative things must not sit on top of readable text: every text run's box vs every aria-hidden painted element that is drawn above it */
const OVERLAP = `(()=>{
  const runs=[]; const w=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT)
  for(let n;n=w.nextNode();){ const t=n.textContent.trim(); const e=n.parentElement; if(!t||!e||e.closest('.vh,.sr,[hidden],.hidden,[aria-hidden=true],svg')) continue; const r=document.createRange(); r.selectNodeContents(n); const b=r.getBoundingClientRect(); if(b.width<2||b.bottom<0||b.top>innerHeight) continue; runs.push({t:t.slice(0,24),b,e}) }
  const bad=[]
  for(const r of runs){ for(const [fx,fy] of [[.15,.5],[.5,.5],[.85,.5],[.5,.2],[.5,.8]]){ const x=r.b.left+r.b.width*fx,y=r.b.top+r.b.height*fy; if(x<0||y<0||x>innerWidth||y>innerHeight) continue
    const top=document.elementFromPoint(x,y); if(top&&!(r.e.closest('.stamp')&&top.closest('.stamp')===r.e.closest('.stamp'))&&!r.e.contains(top)&&!top.contains(r.e)&&top.closest('[aria-hidden=true],svg,.stamp,.floater,.stamp-poised,.ink-ring,.burst')&&getComputedStyle(top).pointerEvents!=='none') { bad.push({t:r.t,over:(top.className?.baseVal??top.className??top.tagName)+''}); break } } }
  return bad })()`

const b = await launch({ port: 9500 + Math.floor(Math.random() * 300) })
let exit = 0
try {
  const modes = [['light', { dark: false }], ['dark', { dark: true }], ['reduced', { dark: false, reducedMotion: true }]].filter(([m]) => !process.env.ONLY || process.env.ONLY === m)
  for (const [mode, opt] of modes) {
    // long-note override (test-only): the demo's Jonas note becomes a 280-char note with an unbroken 40-char token
    const LONG = 'Remember the night the van broke down outside Ljubljana and you narrated the whole rescue like a nature documentary? SUPERCALIFRAGILISTICEXPIALIDOCIOUS-level heroics. We still quote it weekly, and honestly you make the whole group feel like the main character. Happy birthday!'.slice(0, 280)
    const hook = `const F=window.fetch;window.fetch=function(u,i){try{if(i&&i.method==='POST'&&/\\/notes$/.test(String(u))){const b=JSON.parse(i.body);if(/main character/.test(b.text)){b.text=${JSON.stringify(LONG)};i={...i,body:JSON.stringify(b)}}}}catch{}return F.call(this,u,i)}`
    const phone = await b.newPage({ width: 360, height: 640, mobile: true, scale: 1, hook, ...opt })
    const desk = await b.newPage({ width: 1280, height: 800, scale: 1, ...opt })
    const settle = async (p) => { await sleep(900) }
    const audit = async (p, label) => {
      await settle(p); await p.shot(`${SHOTS}/${mode}-${label}.png`)
      await contrast(p, label, mode)
      const ov = await p.eval(OVERLAP); rec(`no decoration over readable text ${label} [${mode}]`, ov.length === 0, ov.slice(0, 5))
      const ox = await p.eval('document.documentElement.scrollWidth-document.documentElement.clientWidth'); rec(`no horizontal scroll ${label} [${mode}]`, ox <= 1, ox)
    }
    await phone.goto(BASE + '/'); await audit(phone, 'home-360')
    await desk.goto(BASE + '/'); await audit(desk, 'home-desktop')
    await phone.goto(BASE + '/#/new'); await audit(phone, 'new-360')
    await phone.goto(BASE + '/#/demo'); await audit(phone, 'demo-intro-360')
    await desk.goto(BASE + '/#/demo'); await audit(desk, 'demo-intro-desktop')
    if (!process.env.NODEMO) { // NODEMO=1: static screens only (a remote target's per-IP room-creation allowance is 5/hour)
    await phone.click('[data-t=demo-go]'); await phone.waitFor('document.querySelector(".demo-banner")', 30000)
    await audit(phone, 'demo-collect-360')
    // play to the long note: take shots at guess / countdown / stamp, checking the long note stays fully readable
    let seen = new Set(), done = false, t0 = Date.now()
    while (!done && Date.now() - t0 < 200000) {
      const st = await phone.eval(`document.querySelector('.scene.finale')?'finale':document.querySelector('.scene.guess [data-t=tag]:not(:disabled)')?'guess':document.querySelector('.scene.revealed')?'revealed':document.querySelector('.scene.reveal')?'reveal':'x'`)
      const long = await phone.eval(`!!([...document.querySelectorAll('.note-text')].find(e=>e.textContent.includes('SUPERCALIFRAGILISTIC')))`)
      if (st === 'finale') { await audit(phone, 'demo-finale-360'); done = true; break }
      if (st === 'guess' && !(await phone.eval(`!document.querySelector('[data-t=author-note]')?.hidden`))) {
        if (long && !seen.has('g')) { seen.add('g'); await audit(phone, 'long-guess-360') }
        await phone.eval(`document.querySelector('[data-t=tag]:not(:disabled)')?.click()`).catch(() => {}); await phone.click('[data-t=lock]').catch(() => {})
      }
      if (st === 'reveal' && long && !seen.has('c')) {
        seen.add('c')
        const m = await phone.eval(`(()=>{const p=document.querySelector('.reveal .paper');const r=p.getBoundingClientRect();return {scrolls:p.scrollHeight>p.clientHeight+1,overflowY:getComputedStyle(p).overflowY,visibleChars:p.textContent.length,top:r.top,bottom:r.bottom,vh:innerHeight}})()`)
        rec(`long note in countdown is reachable (scrollable or fully shown) [${mode}]`, !m.scrolls || m.overflowY === 'auto', m)
        await audit(phone, 'long-countdown-360')
      }
      if (st === 'revealed' && long && !seen.has('r')) {
        seen.add('r'); await phone.waitFor('document.querySelector(".revealed .stamp")', 15000)
        // sample DURING the slam animation and after it: the note text must never be covered by the stamp
        const samples = []
        for (let i = 0; i < 12; i++) { samples.push(await phone.eval(`(()=>{const n=document.querySelector('.revealed .note-text');const s=document.querySelector('.revealed .stamp');if(!n||!s)return null;const a=n.getBoundingClientRect(),b=s.getBoundingClientRect();const op=parseFloat(getComputedStyle(s).opacity);const ov=Math.max(0,Math.min(a.bottom,b.bottom)-Math.max(a.top,b.top))*Math.max(0,Math.min(a.right,b.right)-Math.max(a.left,b.left));return {ov:Math.round(ov),op}})()`)); await sleep(70) }
        const covered = samples.filter((x) => x && x.ov > 4 && x.op > 0.05)
        rec(`stamp never covers the note text, during or after the slam [${mode}]`, covered.length === 0 && samples.some(Boolean), { n: samples.length, covered: covered.slice(0, 3) })
        const full = await phone.eval(`(()=>{const n=document.querySelector('.revealed .note-text');const p=n.closest('.paper');return {clipped:p.scrollHeight>p.clientHeight+1,overflowY:getComputedStyle(p).overflowY,text:n.textContent.length}})()`)
        rec(`stamped long note is shown in full [${mode}]`, !full.clipped && full.text >= 270, full)
        await audit(phone, 'long-stamped-360')
      }
      await sleep(250)
    }
    rec(`demo reached the finale with the long note [${mode}]`, done && seen.has('r') && seen.has('c') && seen.has('g'), [...seen])
    }
    const errs = [...phone.logs, ...desk.logs].filter((l) => !/vibrate/i.test(l.text))
    rec(`no console errors, warnings or CSP violations [${mode}]`, errs.length === 0 && phone.violations.length === 0, errs.slice(0, 4))
    await phone.close(); await desk.close()
  }
} catch (e) { console.error('AUDIT ERROR', e); exit = 1 } finally { await b.close() }
const pass = results.filter((r) => r.pass).length
writeFileSync(`evidence/m4-visual-polish-${TAG}.json`, JSON.stringify({ at: new Date().toISOString(), base: BASE, pass, total: results.length, worst, results }, null, 1))
console.log(`\n${pass}/${results.length} passed`); process.exit(exit || (pass === results.length ? 0 : 1))
