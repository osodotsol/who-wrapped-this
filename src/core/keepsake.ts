/** The downloadable keepsake: ONE self-contained HTML file built on the device from post-reveal data only.
 *  No script, no network, inline CSS (works offline, prints cleanly). Every piece of user text goes through esc(). */
export interface KeepLayer { layer: number; text: string; mood: string | null; author: string; right: number; total: number }
export interface KeepData { recipient: string; occasion: string; date: string; crew: string[]; layers: KeepLayer[]; demo?: boolean }

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
export const slug = (s: string) => (s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'gift').slice(0, 40)
const OCC: Record<string, string> = { birthday: 'Happy birthday', anniversary: 'Happy anniversary', farewell: 'Farewell, and thank you', thanks: 'Thank you', congrats: 'Congratulations', other: 'With love' }

export function buildKeepsake(d: KeepData): string {
  const notes = d.layers.map((l, i) => `<li class="note">
<p class="n">${String(i + 1).padStart(2, '0')}${l.mood ? ` <span class="mood">${esc(l.mood)}</span>` : ''}</p>
<blockquote>${esc(l.text)}</blockquote>
<p class="by">written by <b>${esc(l.author)}</b></p>
<p class="tally">${l.total ? `${l.right} of ${l.total} friends guessed it` : 'nobody guessed this one'}</p></li>`).join('\n')
  const crew = d.crew.map((n) => `<li>${esc(n)}</li>`).join('')
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'">
<title>A keepsake for ${esc(d.recipient)}</title>
<style>
:root{--ivory:#FAF7F0;--paper:#FFFDF8;--paper2:#F1EBDD;--ink:#242321;--muted:#5C574E;--forest:#263D32;--burgundy:#702C35;--ribbon:#9E303D;--gold:#B88A3E}
*{box-sizing:border-box}
body{margin:0;background:var(--ivory);color:var(--ink);font:400 17px/1.6 "Iowan Old Style","Palatino Linotype",Palatino,Georgia,serif}
.wrap{max-width:900px;margin:0 auto;padding:0 22px 72px}
.cover{position:relative;margin:28px 0 40px;padding:64px 28px 56px;text-align:center;background:var(--forest);color:var(--ivory);border-radius:20px;overflow:hidden}
.cover::before{content:"";position:absolute;inset:14px;border:1px solid rgba(250,247,240,.35);border-radius:12px;pointer-events:none}
.cover::after{content:"";position:absolute;left:50%;top:0;bottom:0;width:22px;margin-left:-11px;background:var(--ribbon);opacity:.9}
.plate{position:relative;z-index:1;display:inline-block;max-width:100%;padding:26px 34px 28px;background:var(--paper);color:var(--ink);border-radius:6px;box-shadow:0 18px 40px -20px rgba(0,0,0,.6)}
.kicker{margin:0;font:600 12px/1.2 system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.22em;text-transform:uppercase;color:var(--muted)}
h1{margin:10px 0 6px;font:italic 400 clamp(44px,10vw,88px)/1 "Iowan Old Style","Palatino Linotype",Georgia,serif;color:var(--burgundy);overflow-wrap:anywhere}
.occ{margin:0;font:600 17px system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--forest)}
.meta{margin:0 0 10px;text-align:center;font:500 14px system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.06em;text-transform:uppercase;color:var(--muted)}
.crew{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:0;margin:0 0 48px;list-style:none}
.crew li{padding:5px 14px;border-radius:999px;border:1px solid rgba(36,35,33,.2);background:var(--paper);font:500 15px system-ui,-apple-system,"Segoe UI",sans-serif}
h2{font:italic 400 30px/1.2 "Iowan Old Style",Georgia,serif;margin:0 0 22px;text-align:center;color:var(--forest)}
.notes{columns:2 320px;column-gap:26px;padding:0;margin:0;list-style:none}
.note{position:relative;break-inside:avoid;margin:0 0 26px;padding:24px 26px 22px;background:var(--paper);border:1px solid rgba(36,35,33,.12);border-radius:4px;box-shadow:0 14px 26px -22px rgba(36,35,33,.55)}
.n{margin:0 0 6px;font:600 12px system-ui,-apple-system,"Segoe UI",sans-serif;letter-spacing:.18em;color:var(--gold)}
.mood{font-size:18px;letter-spacing:0}
blockquote{margin:0 0 16px;font:400 20px/1.5 "Iowan Old Style","Palatino Linotype",Georgia,serif;white-space:pre-wrap;overflow-wrap:anywhere}
.by{display:inline-block;margin:0;padding:4px 12px 5px;border:2px solid var(--ribbon);border-radius:4px;color:var(--ribbon);font:italic 400 15px Georgia,serif;transform:rotate(-2deg)}
.by b{font:700 16px system-ui,-apple-system,"Segoe UI",sans-serif;font-style:normal;letter-spacing:.02em}
.tally{margin:12px 0 0;font:500 13px system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--muted)}
footer{margin-top:36px;padding-top:20px;border-top:1px solid rgba(36,35,33,.15);text-align:center;font:500 13px system-ui,-apple-system,"Segoe UI",sans-serif;color:var(--muted)}
${d.demo ? '.demo{margin:20px 0 0;padding:12px 16px;text-align:center;border:1px dashed var(--ink);border-radius:10px;font:600 15px system-ui,sans-serif}' : ''}
@media print{body{background:#fff}.cover{background:#fff;color:var(--ink);border:2px solid var(--forest)}.cover::after{display:none}.plate,.note{box-shadow:none}.note{break-inside:avoid}.wrap{padding:0}}
</style></head>
<body><div class="wrap">
${d.demo ? '<p class="demo">Demo keepsake: the friends in this gift were simulated by the demo.</p>' : ''}
<header class="cover"><div class="plate"><p class="kicker">A keepsake for</p><h1>${esc(d.recipient)}</h1><p class="occ">${esc(OCC[d.occasion] ?? OCC.other!)}</p></div></header>
<p class="meta">${esc(d.date)} · ${d.crew.length} friends · ${d.layers.length} ${d.layers.length === 1 ? 'note' : 'notes'}</p>
<ul class="crew" aria-label="Who was there">${crew}</ul>
<h2>Every note, and who wrote it</h2>
<ol class="notes">
${notes}
</ol>
<footer>Made with Who Wrapped This? · saved on ${esc(d.date)}</footer>
</div></body></html>`
}
