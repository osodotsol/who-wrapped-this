import { svgFrom } from './dom.ts'

let uid = 0
export interface Gift { el: SVGSVGElement; open(on: boolean): void; tie(): void }

/** Dimensional gift box: oblique front/side/top faces, ribbon, bow, hanging tag and a note slip that rises when the lid opens. */
export function giftBox(opts: { tag?: string } = {}): Gift {
  const n = ++uid
  const el = svgFrom(`
<svg class="gift" viewBox="0 0 440 470" role="img" aria-label="A wrapped gift box with a ribbon and a tag">
  <defs>
    <linearGradient id="gf${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#F0300F"/><stop offset="1" stop-color="#B91703"/></linearGradient>
    <linearGradient id="gl${n}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#FF4A24"/><stop offset="1" stop-color="#D4200A"/></linearGradient>
    <linearGradient id="gr${n}" x1="0" y1="0" x2="1" y2="0"><stop offset="0" stop-color="#F9E9D2"/><stop offset=".5" stop-color="#FFF6E8"/><stop offset="1" stop-color="#E9CDA6"/></linearGradient>
    <linearGradient id="gk${n}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#E2B97F"/><stop offset="1" stop-color="#BE8A4E"/></linearGradient>
  </defs>
  <ellipse class="g-shadow" cx="220" cy="414" rx="190" ry="26" fill="#2A1712" opacity=".16"/>
  <g class="g-body">
    <polygon points="330,196 376,170 376,362 330,390" fill="#8F1202"/>
    <rect x="72" y="196" width="258" height="194" rx="10" fill="url(#gf${n})"/>
    <polygon points="333,196 376,170 376,362 333,390" fill="#7C0E01" opacity=".35"/>
    <rect x="178" y="196" width="46" height="194" fill="url(#gr${n})"/>
    <polygon points="330,300 376,276 376,296 330,320" fill="#FFF6E8" opacity=".92"/>
  </g>
  <g class="g-slip"><rect x="120" y="108" width="190" height="130" rx="6" fill="#FFF6E8" stroke="#D9B98C" stroke-width="3" transform="rotate(-4 215 173)"/>
    <g stroke="#C9985F" stroke-width="5" stroke-linecap="round" transform="rotate(-4 215 173)"><line x1="142" y1="140" x2="286" y2="140"/><line x1="142" y1="164" x2="270" y2="164"/><line x1="142" y1="188" x2="240" y2="188"/></g></g>
  <g class="g-lid">
    <polygon points="348,142 394,116 394,180 348,206" fill="#9E1503"/>
    <polygon points="54,142 100,116 394,116 348,142" fill="url(#gl${n})"/>
    <rect x="54" y="142" width="294" height="64" rx="10" fill="url(#gf${n})"/>
    <rect x="178" y="142" width="46" height="64" fill="url(#gr${n})"/>
    <polygon points="178,142 224,142 270,116 224,116" fill="#F3DDBC"/>
    <g class="g-bow">
      <path d="M201 128 C150 58 92 86 128 124 C148 144 184 138 201 128Z" fill="url(#gr${n})" stroke="#C9985F" stroke-width="3"/>
      <path d="M201 128 C252 58 310 86 274 124 C254 144 218 138 201 128Z" fill="url(#gr${n})" stroke="#C9985F" stroke-width="3"/>
      <path d="M150 104 C146 118 160 124 178 124" fill="none" stroke="#C9985F" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      <path d="M252 104 C256 118 242 124 224 124" fill="none" stroke="#C9985F" stroke-width="3" stroke-linecap="round" opacity=".7"/>
      <path d="M196 134 C180 170 170 196 158 214 L184 222 C190 196 200 168 206 138Z" fill="#E9CDA6" stroke="#C9985F" stroke-width="2"/>
      <path d="M208 134 C222 170 238 190 250 210 L226 222 C220 196 210 168 204 138Z" fill="#F3DDBC" stroke="#C9985F" stroke-width="2"/>
      <ellipse cx="203" cy="128" rx="19" ry="15" fill="#FFF6E8" stroke="#C9985F" stroke-width="3"/>
    </g>
  </g>
  <g class="g-tag">
    <path d="M205 232 C260 250 292 262 318 290" fill="none" stroke="#6B4423" stroke-width="3" stroke-linecap="round"/>
    <g transform="translate(300 286) rotate(14)">
      <path d="M0 0 L46 -10 L74 8 L58 84 L8 92 L-10 56Z" fill="url(#gk${n})" stroke="#8A5E2F" stroke-width="3" stroke-linejoin="round"/>
      <circle cx="14" cy="8" r="6" fill="#F7E6D0" stroke="#8A5E2F" stroke-width="3"/>
      <text x="32" y="58" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="34" fill="#3A211A" data-tag>?</text>
    </g>
  </g>
</svg>`)
  const tag = el.querySelector('[data-tag]')!
  tag.textContent = opts.tag ?? '?'
  if (tag.textContent.length > 2) tag.setAttribute('font-size', tag.textContent.length > 4 ? '13' : '15') // long labels (DEMO) must fit inside the tag
  return {
    el,
    open(on) { el.classList.toggle('is-open', on) },
    tie() { el.classList.remove('tied'); void (el as unknown as HTMLElement).getBoundingClientRect(); el.classList.add('tied') },
  }
}

export const sparkle = () => svgFrom(`<svg class="sparkle" viewBox="0 0 64 64" aria-hidden="true"><path d="M30 4 C32 22 38 28 56 30 C38 34 32 40 30 58 C28 40 22 34 4 30 C22 28 28 22 30 4Z" fill="#FF2A06" stroke="#FFF6E8" stroke-width="5" stroke-linejoin="round"/><circle cx="52" cy="10" r="4" fill="#E07B2E"/></svg>`)

/** Orange scalloped sticker. `label` is set via textContent. */
export function burst(label: string, cls = ''): SVGSVGElement {
  const pts: string[] = []
  for (let i = 0; i < 24; i++) { const a = (i / 24) * Math.PI * 2, r = i % 2 ? 46 : 58; pts.push(`${(60 + r * Math.cos(a)).toFixed(1)},${(60 + r * Math.sin(a)).toFixed(1)}`) }
  const s = svgFrom(`<svg class="burst ${cls}" viewBox="0 0 120 120" aria-hidden="true"><polygon points="${pts.join(' ')}" fill="#D97A36" stroke="#FFF6E8" stroke-width="3" stroke-linejoin="round"/><text x="60" y="64" text-anchor="middle" font-family="Georgia,serif" font-weight="900" font-size="15" fill="#2A1712" data-l></text></svg>`)
  const lines = label.split('|')
  const t = s.querySelector('[data-l]')!
  if (lines.length === 1) t.textContent = label
  else lines.forEach((ln, i) => { const sp = document.createElementNS('http://www.w3.org/2000/svg', 'tspan'); sp.setAttribute('x', '60'); sp.setAttribute('dy', i ? '17' : String(-4)); sp.textContent = ln; t.append(sp) })
  return s
}

export const blob = () => svgFrom(`<svg class="blob" viewBox="0 0 800 600" aria-hidden="true" preserveAspectRatio="none"><path d="M-20 340 C120 180 330 250 420 360 C520 480 700 420 820 300 L820 620 L-20 620Z" fill="#EFD3B0"/><path d="M-20 120 C140 20 300 110 380 60 C500 -10 680 40 820 -10 L820 40 C700 90 520 60 420 120 C300 190 140 130 -20 190Z" fill="#F2D9B9" opacity=".7"/></svg>`)

/** Tiny wrapped box for the shelf / pile. */
export function mini(kind: 'mine' | 'crew', i = 0): SVGSVGElement {
  const cols = [['#E52207', '#FFF6E8'], ['#D97A36', '#FFF6E8'], ['#3A211A', '#F7E6D0'], ['#C9985F', '#FFF6E8']][i % 4]!
  return svgFrom(`<svg class="mini ${kind}" viewBox="0 0 60 60" aria-hidden="true"><rect x="8" y="22" width="44" height="32" rx="4" fill="${cols[0]}"/><rect x="5" y="15" width="50" height="12" rx="4" fill="${cols[0]}" stroke="#2A1712" stroke-opacity=".18" stroke-width="2"/><rect x="26" y="15" width="8" height="39" fill="${cols[1]}"/><path d="M30 15 C20 2 10 10 18 15Z M30 15 C40 2 50 10 42 15Z" fill="${cols[1]}"/></svg>`)
}

/** SVG filter giving ink edges a rough, stamped look (referenced from CSS as url(#rough)). */
export function installFilters() {
  if (document.getElementById('wwt-defs')) return
  const d = svgFrom(`<svg id="wwt-defs" class="defs" width="0" height="0" aria-hidden="true" focusable="false"><defs><filter id="rough" x="-5%" y="-5%" width="110%" height="110%"><feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2"/></filter></defs></svg>`)
  document.body.prepend(d)
}
