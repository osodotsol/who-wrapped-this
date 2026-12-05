// M4: keepsake output safety and the solo-demo driver policy (pure, no network).
import test from 'node:test'
import assert from 'node:assert/strict'
import { buildKeepsake, esc, slug } from '../../src/core/keepsake.ts'
import { SIMS, authorIndex, newDriverState, plan, isSim, T } from '../../src/core/demo.ts'
import type { Snap } from '../../src/core/types.ts'

const evil = `<script>alert(1)</script> & "q" 'a' <img src=x onerror=alert(2)>`
test('AT-KS-1 keepsake escapes all user text, has no script, no network, strict CSP, a print stylesheet', () => {
  const html = buildKeepsake({ recipient: evil, occasion: 'Birthday', date: 'May 1, 2026', crew: ['A<b>', 'B&C'], layers: [{ layer: 1, text: evil, mood: '💛', author: 'A<b>', right: 2, total: 3 }, { layer: 2, text: 'plain', mood: null, author: 'B&C', right: 0, total: 3 }] })
  assert.ok(!/<script/i.test(html)); assert.ok(!/<img/i.test(html)); assert.ok(!/onerror=/i.test(html.replace(/&lt;[^]*?&gt;/g, '')))
  assert.ok(html.includes(esc(evil))); assert.ok(html.includes('A&lt;b&gt;')); assert.ok(html.includes('B&amp;C'))
  assert.match(html, /default-src 'none'/); assert.match(html, /@media print/); assert.ok(!/https?:\/\//.test(html.replace(/<!--[^]*?-->/g, '')))
  assert.match(html, /2 of 3/); assert.ok(!/leaderboard|winner|fooled/i.test(html))
})
test('AT-KS-1 keepsake marks demo gifts honestly and slug is filename-safe', () => {
  const d = { recipient: 'Jordan', occasion: 'Birthday', date: 'x', crew: ['Maya (sim)'], layers: [] }
  assert.match(buildKeepsake({ ...d, demo: true }), /simulat|demo/i); assert.ok(!/simulat/i.test(buildKeepsake(d)))
  assert.match(slug('../Évil name?/<>'), /^[\w-]+$/); assert.equal(slug('???'), 'gift')
})

const m = (nick: string, i: number) => ({ id: 'id' + i, nickname: nick, host: i === 0 })
const members = [m('You (judge)', 0), ...SIMS.map((s, i) => m(s.name, i + 1))]
const snap = (o: Partial<Snap>): Snap => ({ v: 1, serverNow: 0, state: 'COLLECTING', recipient: 'Jordan', occasion: 'birthday', me: { id: 'id0', nickname: 'You (judge)', role: 'host' }, members, counts: { members: 5, notes: 5 }, collectUntil: 1, layer: 0, layerCount: 5, guessUntil: null, revealAt: null, holdUntil: null, note: null, iAmAuthor: false, progress: null, myGuess: null, myNotes: [], ...o })
test('AT-DEMO-1 driver starts once after a short beat, and every sim is labelled', () => {
  assert.ok(SIMS.every((s) => isSim(s.name))); assert.ok(!isSim('Maya'))
  const st = newDriverState()
  assert.deepEqual(plan(snap({}), st, 1000), [])
  assert.deepEqual(plan(snap({}), st, 1000 + T.startAfter), [{ kind: 'start' }])
  assert.deepEqual(plan(snap({}), st, 99999), [], 'never twice')
  assert.deepEqual(plan(snap({ counts: { members: 2, notes: 5 } }), newDriverState(), 99999), [])
})
test('AT-DEMO-1 sims guess every layer except their own, staggered, once, and reveal is nudged only after the judge dawdles', () => {
  const st = newDriverState(), idx = authorIndex()
  const text = SIMS[0]!.notes[0]!, note = { id: 'n', text, mood: null }
  const g0 = snap({ state: 'GUESSING', note, layer: 0, serverNow: 0 })
  assert.deepEqual(plan(g0, st, 0), [])
  const a = plan(g0, st, T.botFirst + T.botStep + 5)
  assert.ok(a.length >= 1 && a.every((x) => x.kind === 'guess'))
  const later = plan(g0, st, 20_000)
  const all = [...a, ...later].filter((x) => x.kind === 'guess') as any[]
  assert.equal(all.length, 3, 'three non-authors'); assert.ok(!all.some((x) => x.bot === idx[text]))
  assert.equal(new Set(all.map((x) => x.bot)).size, 3)
  assert.equal(later.filter((x) => x.kind === 'reveal').length, 1, 'judge dawdled past judgeWait: host helper reveals once')
  assert.deepEqual(plan(g0, st, 30_000), [], 'nothing twice')
  const judgeGuessed = plan(snap({ state: 'GUESSING', note, layer: 1, myGuess: 'id2' }), newDriverState(), 0)
  assert.deepEqual(judgeGuessed, [])
})
test('AT-DEMO-1 driver advances a revealed layer after the stamp lingers, once', () => {
  const st = newDriverState(), s = snap({ state: 'REVEALED', layer: 2, revealAt: 1000 })
  assert.deepEqual(plan(s, st, 1000 + T.stampLinger - 1), [])
  assert.deepEqual(plan(s, st, 1000 + T.stampLinger), [{ kind: 'advance', layer: 2 }])
  assert.deepEqual(plan(s, st, 99999), [])
})
