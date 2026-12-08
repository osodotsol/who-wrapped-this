#!/usr/bin/env node
// One-command verification for reviewers. Runs the cheap checks now, then re-reads the recorded evidence that the
// README cites and confirms each number from the file itself. It keeps the two apart: "ran now" vs "recorded".
// It creates no rooms, deploys nothing, needs no account and writes nothing except Vite's dist/ (git-ignored).
// Usage: node scripts/judge.mjs [--no-build] [--online]
//   --no-build  skip the production build
//   --online    also make read-only requests to the live site (health, headers, disabled probe, served bundle)
import { spawnSync } from 'node:child_process'
import { existsSync, readFileSync, readdirSync } from 'node:fs'

const LIVE = 'https://who-wrapped-this-n1.netlify.app'
const PROD_ASSETS = ['index-B9obaT9z.js', 'index-ksghwXvz.css'] // served by production deploy 6b170ca631845ed2a3c48480
const args = new Set(process.argv.slice(2))
const node = process.execPath
const rows = []
const add = (group, name, ok, detail) => { rows.push({ group, name, ok, detail }); console.log(`${ok === true ? 'PASS' : ok === false ? 'FAIL' : 'INFO'}  ${name}${detail ? `: ${detail}` : ''}`) }
const run = (argv) => spawnSync(node, argv, { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 })
const git = (...a) => spawnSync('git', a, { encoding: 'utf8' })

/* ── 1. ran now, on this machine ── */
console.log('\n1. Checks run now on this machine\n')
{
  const t0 = Date.now(), r = run(['node_modules/typescript/bin/tsc', '-p', '.'])
  add('fresh', 'TypeScript typecheck', r.status === 0, r.status === 0 ? `clean (${((Date.now() - t0) / 1000).toFixed(1)} s)` : (r.stdout + r.stderr).trim().split('\n').slice(0, 5).join(' | '))
}
{
  const r = run(['--test', 'scripts/accept/*.test.ts']), out = r.stdout + r.stderr
  const n = (k) => Number(out.match(new RegExp(`^ℹ ${k} (\\d+)`, 'm'))?.[1] ?? NaN)
  const tests = n('tests'), pass = n('pass'), fail = n('fail')
  add('fresh', 'Acceptance tests (in-process, in-memory Blobs fake)', r.status === 0 && fail === 0 && tests === pass, `${pass}/${tests} passed`)
  const crash = out.match(/AT-CRASH-1: (\d+) crash points exercised \((\d+) writes/)
  add('fresh', 'Crash injection (AT-CRASH-1)', crash ? Number(crash[1]) === 2 * Number(crash[2]) : false, crash ? `${crash[1]} crash points over ${crash[2]} mutating writes of a full game, each recovered` : 'count not printed')
}
if (!args.has('--no-build')) {
  const r = run(['node_modules/vite/bin/vite.js', 'build', '--logLevel', 'error'])
  const assets = existsSync('dist/assets') ? readdirSync('dist/assets') : []
  add('fresh', 'Production build', r.status === 0 && assets.length > 0, r.status === 0 ? assets.join(', ') : (r.stdout + r.stderr).trim().split('\n')[0])
  if (r.status === 0) {
    const same = PROD_ASSETS.every((a) => assets.includes(a))
    add('fresh', 'Bundle names equal production deploy', same ? true : null, same ? 'same content-hashed files as the live site' : 'differ: this checkout\'s client code is not the released one')
  }
}
{
  const r = run(['scripts/fetch-photos.mjs', '--check'])
  add('fresh', 'Pexels photos present for a complete local build', r.status === 0 ? true : null, r.status === 0 ? '9/9 verified by SHA-256' : 'not fetched yet: run node scripts/fetch-photos.mjs (pages still build; photos are blank)')
}

/* ── 2. recorded evidence, re-read from committed files ── */
console.log('\n2. Recorded results, re-read from the committed evidence files (not re-run)\n')
const unchanged = (f) => git('diff', '--quiet', 'HEAD', '--', f).status === 0 && git('ls-files', '--error-unmatch', f).status === 0
const committed = (f) => git('log', '--diff-filter=A', '--format=%cs', '--', f).stdout.trim().split('\n').pop()
const load = (f) => JSON.parse(readFileSync(`evidence/${f}`, 'utf8'))
const tally = (j) => { const r = j.results ?? []; return [r.filter((x) => x.pass).length, r.length] }
const claims = [ // file, what the README says, expected pass/total, environment
  ['m3-ui-m5-final-2.json', 'Four-browser multiplayer game', [108, 108], 'local'],
  ['m3-ui-m5-draft.json', 'Four-browser multiplayer game', [106, 106], 'Netlify draft deploy, real Blobs'],
  ['m4-demo-m5-draft.json', 'Solo judge demo', [15, 15], 'Netlify draft deploy'],
  ['m4-visual-polish-m5-final.json', 'Visual audit, light/dark/reduced motion', [105, 105], 'local'],
  ['m4-visual-polish-m5-draft-2.json', 'Visual audit (room-free pages)', [48, 48], 'Netlify draft deploy'],
  ['m5-checks-m5-final.json', 'Frontend interaction checks', [21, 21], 'local'],
  ['g2-remote-iso-ci-47903202662.json', 'Cross-room isolation, WS + HTTP', [11, 11], 'Netlify draft deploy, from GitHub Actions'],
  ['m5-prod-demo-m5-prod.json', 'Solo judge demo, recorded as 13/15', [13, 15], 'production'],
]
for (const [f, what, [p, t], env] of claims) {
  const path = `evidence/${f}`
  if (!existsSync(path)) { add('recorded', `${what} (${env})`, false, `${f} missing`); continue }
  const j = load(f)
  const [gp, gt] = j.pass !== undefined && j.total !== undefined && !j.results?.length ? [j.pass, j.total] : tally(j)
  const intact = unchanged(path)
  add('recorded', `${what} (${env})${gp < gt ? ', matches the README' : ''}`, gp === p && gt === t && intact, `${gp}/${gt} in ${f}, recorded ${committed(path)}${intact ? '' : ', FILE CHANGED SINCE COMMIT'}`)
}
{ // the two production demo checks that fail, and why the finale check still matters
  const j = load('m5-prod-demo-m5-prod.json')
  const failed = j.results.filter((r) => !r.pass).map((r) => r.name)
  const fin = j.results.find((r) => /reaches the finale/.test(r.name))?.name.match(/in (\d+) s/)?.[1]
  add('recorded', 'Production demo: what the 2 failures are', failed.length === 2 && failed.every((n) => /console|CSP/.test(n)), `${failed.join('; ')} (Netlify-injected HUD script blocked by the site's CSP); finale reached in ${fin} s, whole script ${Math.round(j.seconds)} s`)
}
{ // synchronization, from the per-layer notes
  for (const [f, env] of [['m3-ui-m5-final-2.json', 'local'], ['m3-ui-m5-draft.json', 'draft deploy']]) {
    const n = Object.values(load(f).notes ?? {})
    const spread = n.map((x) => x.spreadMs), late = n.flatMap((x) => x.lateVsRevealAtMs ?? [])
    add('recorded', `Reveal timing, 4 browsers (${env})`, null, `spread between devices ${Math.min(...spread)}–${Math.max(...spread)} ms; stamp after server revealAt ${Math.min(...late)}–${Math.max(...late)} ms`)
  }
}
{
  const f = 'evidence/manual-production-2026-12-08.md'
  add('recorded', 'Owner\'s manual production celebration (3 browser sessions + phone finale + offline keepsake)', existsSync(f) && unchanged(f) ? true : false, existsSync(f) ? f : 'record missing')
}

/* ── 3. optional, read-only requests to the live site ── */
if (args.has('--online')) {
  console.log('\n3. Read-only checks against the live site (no rooms created)\n')
  const get = async (p, init) => { try { return await fetch(LIVE + p, { redirect: 'manual', ...init }) } catch (e) { return { ok: false, status: 0, headers: new Headers(), text: async () => String(e) } } }
  const h = await get('/api/health'), hj = h.ok ? await h.json() : null
  add('online', 'Netlify Server answers /api/health', !!hj?.ok, hj ? `ok, uptime ${Math.round(hj.uptimeMs / 60000)} min` : `HTTP ${h.status}`)
  const home = await get('/'), html = await home.text(), csp = home.headers.get('content-security-policy') ?? ''
  add('online', 'Security headers on the page', csp.includes("frame-ancestors 'none'") && home.headers.get('x-content-type-options') === 'nosniff', csp ? 'CSP with frame-ancestors none, nosniff' : 'CSP missing')
  add('online', 'Live site serves the released bundle', PROD_ASSETS.every((a) => html.includes(a)), PROD_ASSETS.join(', '))
  const probe = await get('/api/state')
  add('online', 'Feasibility probe disabled in production', probe.status === 404, `/api/state → ${probe.status}`)
}

const failed = rows.filter((r) => r.ok === false)
const fresh = rows.filter((r) => r.group === 'fresh' && r.ok === true).length
const rec = rows.filter((r) => r.group === 'recorded' && r.ok === true).length
console.log(`\n${failed.length ? 'FAIL' : 'PASS'}: ${fresh} checks passed now, ${rec} recorded results confirmed from their files${args.has('--online') ? `, ${rows.filter((r) => r.group === 'online' && r.ok === true).length} live checks passed` : ''}; ${failed.length} failed.`)
process.exit(failed.length ? 1 : 0)
