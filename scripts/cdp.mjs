// Minimal Chrome DevTools Protocol driver (no dependencies): isolated browser contexts, evaluate, click, type, screenshot.
// Used by scripts/ui-e2e.mjs. Node >= 22 (global WebSocket + fetch).
import { spawn } from 'node:child_process'
import { mkdtempSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

export async function launch({ port = 9333, headless = true } = {}) {
  const fs = await import('node:fs')
  const exe = [process.env.CHROME_PATH, 'C:/Program Files/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Google/Chrome/Application/chrome.exe', 'C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe'].find((p) => p && fs.existsSync(p))
  if (!exe) throw new Error('no Chrome/Edge found; set CHROME_PATH')
  const dir = mkdtempSync(join(tmpdir(), 'wwt-chrome-'))
  const proc = spawn(exe, [`--remote-debugging-port=${port}`, `--user-data-dir=${dir}`, '--no-first-run', ...(process.env.CI ? ['--no-sandbox'] : []), '--no-default-browser-check', '--disable-extensions', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', ...(headless ? ['--headless=new'] : []), 'about:blank'], { stdio: 'ignore' })
  let info
  for (let i = 0; i < 60 && !info; i++) { try { info = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json() } catch { await sleep(250) } }
  if (!info) { proc.kill(); throw new Error('chrome did not start') }
  const ws = new WebSocket(info.webSocketDebuggerUrl)
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = () => rej(new Error('cdp connect failed')) })
  let id = 0
  const pending = new Map(), listeners = new Set()
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data))
    if (m.id && pending.has(m.id)) { const p = pending.get(m.id); pending.delete(m.id); m.error ? p.rej(new Error(`${m.error.message} (${p.method})`)) : p.res(m.result) } else for (const l of listeners) l(m)
  }
  const send = (method, params = {}, sessionId) => new Promise((res, rej) => { const i = ++id; pending.set(i, { res, rej, method }); ws.send(JSON.stringify({ id: i, method, params, ...(sessionId ? { sessionId } : {}) })) })
  const browser = {
    send,
    async newPage({ width = 1440, height = 900, mobile = false, scale = 1, reducedMotion = false, dark = false, hook = '' } = {}) {
      const { browserContextId } = await send('Target.createBrowserContext')
      const { targetId } = await send('Target.createTarget', { url: 'about:blank', browserContextId })
      const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true })
      const s = (m, p) => send(m, p, sessionId)
      const logs = [], frames = [], violations = []
      listeners.add((m) => {
        if (m.sessionId !== sessionId) return
        if (m.method === 'Runtime.exceptionThrown') logs.push({ kind: 'exception', text: m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text })
        if (m.method === 'Runtime.consoleAPICalled' && ['error', 'warning'].includes(m.params.type)) logs.push({ kind: m.params.type, text: m.params.args.map((a) => a.value ?? a.description ?? '').join(' ') })
        if (m.method === 'Log.entryAdded') { const e = m.params.entry; if (e.level === 'error' || e.source === 'security') logs.push({ kind: 'log-' + e.source, text: e.text }); if (/Content Security Policy|violates/i.test(e.text)) violations.push(e.text) }
        if (m.method === 'Network.webSocketFrameReceived') { try { frames.push({ t: Date.now(), data: JSON.parse(m.params.response.payloadData) }) } catch { /* not json */ } }
      })
      await Promise.all([s('Page.enable'), s('Runtime.enable'), s('Log.enable'), s('Network.enable')])
      await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile })
      if (mobile) await s('Emulation.setTouchEmulationEnabled', { enabled: true })
      const features = [{ name: 'prefers-color-scheme', value: dark ? 'dark' : 'light' }, ...(reducedMotion ? [{ name: 'prefers-reduced-motion', value: 'reduce' }] : [])]
      await s('Emulation.setEmulatedMedia', { features })
      // record every WebSocket the page opens so the test can cut them (a network drop) without touching app code
      await s('Page.addScriptToEvaluateOnNewDocument', { source: `window.__socks=[];const W=window.WebSocket;window.WebSocket=function(u,p){const w=p?new W(u,p):new W(u);window.__socks.push(w);return w};window.WebSocket.prototype=W.prototype;Object.assign(window.WebSocket,{CONNECTING:0,OPEN:1,CLOSING:2,CLOSED:3});${hook}` })
      const page = {
        sessionId, logs, frames, violations, targetId, browserContextId,
        send: s,
        async goto(url) { await s('Page.navigate', { url }); await sleep(150); await page.waitFor('document.readyState === "complete"', 15000) },
        async eval(expr) {
          const r = await s('Runtime.evaluate', { expression: expr, returnByValue: true, awaitPromise: true })
          if (r.exceptionDetails) throw new Error('eval failed: ' + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text) + ' :: ' + expr.slice(0, 120))
          return r.result.value
        },
        async waitFor(expr, ms = 10000, label = expr) {
          const end = Date.now() + ms
          while (Date.now() < end) { try { if (await page.eval(`!!(${expr})`)) return true } catch { /* navigating */ } await sleep(60) }
          throw new Error('timeout waiting for ' + label.slice(0, 160))
        },
        click: (sel) => page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('no ${sel.replace(/'/g, '')}');e.click();return true})()`),
        clickText: (sel, text) => page.eval(`(()=>{const e=[...document.querySelectorAll(${JSON.stringify(sel)})].find(x=>x.textContent.trim()===${JSON.stringify(text)});if(!e)throw new Error('no ${sel.replace(/'/g, '')} with text ${text.replace(/'/g, '')}');e.click();return true})()`),
        type: (sel, text) => page.eval(`(()=>{const e=document.querySelector(${JSON.stringify(sel)});if(!e)throw new Error('no ${sel.replace(/'/g, '')}');e.focus();e.value=${JSON.stringify(text)};e.dispatchEvent(new Event('input',{bubbles:true}));return true})()`),
        text: (sel) => page.eval(`document.querySelector(${JSON.stringify(sel)})?.textContent ?? null`),
        count: (sel) => page.eval(`document.querySelectorAll(${JSON.stringify(sel)}).length`),
        async shot(file, { full = false } = {}) {
          const r = await s('Page.captureScreenshot', { format: 'png', captureBeyondViewport: full, fromSurface: true })
          writeFileSync(file, Buffer.from(r.data, 'base64')); return file
        },
        async resize(w, h, m = false) { await s('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: scale, mobile: m }); await sleep(250) },
        async close() { try { await send('Target.closeTarget', { targetId }); await send('Target.disposeBrowserContext', { browserContextId }) } catch { /* gone */ } },
      }
      return page
    },
    async close() { try { ws.close() } catch { /* gone */ } proc.kill(); await sleep(400); try { rmSync(dir, { recursive: true, force: true }) } catch { /* locked */ } },
  }
  return browser
}
export { sleep }
