/** The downloadable keepsake: ONE self-contained HTML file built on the device from post-reveal data only.
 *  No script, no network, inline CSS (works offline, prints cleanly). Every piece of user text goes through esc(). */
export interface KeepLayer { layer: number; text: string; mood: string | null; author: string; right: number; total: number }
export interface KeepData { recipient: string; occasion: string; date: string; crew: string[]; layers: KeepLayer[]; demo?: boolean }

export const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;')
export const slug = (s: string) => (s.normalize('NFKD').replace(/[^\w\s-]/g, '').trim().replace(/\s+/g, '-').toLowerCase() || 'gift').slice(0, 40)
const OCC: Record<string, string> = { birthday: 'Happy birthday', anniversary: 'Happy anniversary', farewell: 'Farewell', thanks: 'Thank you', congrats: 'Congratulations', other: 'A little something' }

export function buildKeepsake(d: KeepData): string {
  const notes = d.layers.map((l, i) => `<li class="note" style="--t:${((i * 37) % 7) - 3}">
<span class="n">${String(i + 1).padStart(2, '0')}</span>${l.mood ? `<span class="mood" aria-hidden="true">${esc(l.mood)}</span>` : ''}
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
:root{--cream:#F7E6D0;--cream2:#EFD3B0;--paper:#FFF6E8;--ink:#2A1712;--red:#D21E04;--stamp:#BE1A04;--kraft:#C9985F;--kraftd:#8A5E2F;--muted:#6B4A3C}
*{box-sizing:border-box}
body{margin:0;background:var(--cream);color:var(--ink);font:500 17px/1.5 ui-rounded,"Segoe UI",system-ui,-apple-system,Roboto,Arial,sans-serif;background-image:radial-gradient(120% 50% at 50% -10%,#fff6e8 0,transparent 60%)}
.wrap{max-width:860px;margin:0 auto;padding:0 20px 64px}
.cover{position:relative;margin:28px 0 36px;padding:44px 24px 36px;text-align:center;background:var(--kraft);border:4px solid var(--ink);border-radius:26px;box-shadow:0 8px 0 var(--ink);overflow:hidden}
.cover::before,.cover::after{content:"";position:absolute;background:linear-gradient(90deg,#F9E9D2,#FFF6E8 50%,#E9CDA6)}
.cover::before{left:50%;top:0;bottom:0;width:54px;margin-left:-27px;opacity:.9}
.cover::after{left:0;right:0;top:50%;height:54px;margin-top:-27px;opacity:.9}
.plate{position:relative;z-index:1;display:inline-block;max-width:100%;padding:18px 28px 22px;background:var(--paper);border:4px solid var(--ink);border-radius:20px;box-shadow:0 6px 0 var(--ink);transform:rotate(-1.5deg)}
.kicker{margin:0;font:900 13px/1.2 system-ui,sans-serif;letter-spacing:.2em;text-transform:uppercase;color:var(--muted)}
h1{margin:6px 0 4px;font:900 clamp(40px,11vw,84px)/.95 "Cooper Black","Bookman Old Style","Rockwell Extra Bold",Georgia,serif;color:var(--red);-webkit-text-stroke:.03em var(--red);text-shadow:0 .04em 0 #A01402,0 .08em .02em rgba(42,23,18,.28);overflow-wrap:anywhere}
.occ{margin:0;font:800 18px Georgia,serif}
.meta{margin:26px 0 8px;text-align:center;font-weight:700;color:var(--muted)}
.crew{display:flex;flex-wrap:wrap;gap:8px;justify-content:center;padding:0;margin:0 0 40px;list-style:none}
.crew li{padding:6px 16px 6px 22px;border-radius:8px 16px 16px 8px;background:var(--kraft);border:2px solid var(--kraftd);font-weight:800;position:relative}
.crew li::before{content:"";position:absolute;left:8px;top:50%;width:5px;height:5px;margin-top:-4px;border-radius:50%;background:var(--cream);border:2px solid var(--kraftd);box-sizing:content-box}
h2{font:900 26px Georgia,serif;margin:0 0 18px;text-align:center}
.notes{columns:2 300px;column-gap:24px;padding:0;margin:0;list-style:none}
.note{position:relative;break-inside:avoid;margin:0 0 26px;padding:20px 22px 18px;background:var(--paper);border:2px solid #E3C79E;border-radius:6px;transform:rotate(calc(var(--t)*1deg));box-shadow:0 2px 0 rgba(42,23,18,.25),0 16px 22px -14px rgba(42,23,18,.45);background-image:repeating-linear-gradient(transparent 0 28px,rgba(201,152,95,.4) 28px 29px)}
.n{position:absolute;left:14px;top:-12px;padding:2px 10px;border-radius:99px;background:var(--ink);color:var(--paper);font:900 13px system-ui,sans-serif;letter-spacing:.1em}
.mood{position:absolute;right:12px;top:-16px;font-size:30px;transform:rotate(10deg)}
blockquote{margin:6px 0 12px;font:600 19px/29px Georgia,serif;white-space:pre-wrap;overflow-wrap:anywhere}
.by{margin:0;display:inline-block;padding:3px 12px;border:3px solid var(--stamp);border-radius:8px;color:var(--stamp);font:700 14px Georgia,serif;transform:rotate(-3deg)}
.by b{font:900 17px Georgia,serif}
.tally{margin:10px 0 0;font-size:14px;color:var(--muted);font-weight:700}
footer{margin-top:30px;text-align:center;font-size:14px;color:var(--muted);font-weight:700}
${d.demo ? '.demo{margin:0 0 20px;padding:10px 16px;text-align:center;border:3px dashed var(--ink);border-radius:14px;font-weight:800}' : ''}
@media print{body{background:#fff;background-image:none}.cover,.note{box-shadow:none}.note{break-inside:avoid}.wrap{padding:0}}
</style></head>
<body><div class="wrap">
${d.demo ? '<p class="demo">Demo keepsake: the friends in this gift were simulated by the demo.</p>' : ''}
<header class="cover"><div class="plate"><p class="kicker">A keepsake for</p><h1>${esc(d.recipient)}</h1><p class="occ">${esc(OCC[d.occasion] ?? OCC.other!)}</p></div></header>
<p class="meta">${esc(d.date)} · ${d.crew.length} friends · ${d.layers.length} ${d.layers.length === 1 ? 'note' : 'notes'}</p>
<ul class="crew" aria-label="Who was there">${crew}</ul>
<h2>Every note, and who wrapped it</h2>
<ol class="notes">
${notes}
</ol>
<footer>Wrapped with Who Wrapped This?</footer>
</div></body></html>`
}
