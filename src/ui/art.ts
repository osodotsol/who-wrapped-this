import { h, svgFrom } from './dom.ts'

/** Brand mark: an envelope closed with a ribbon-red seal. Original artwork, constant markup only. */
export const mark = (cls = 'mark') => svgFrom(`<svg class="${cls}" viewBox="0 0 40 40" aria-hidden="true" focusable="false"><rect x="1" y="1" width="38" height="38" rx="11" fill="#263D32"/><path d="M8.5 13h23v14.5a1.5 1.5 0 0 1-1.5 1.5H10a1.5 1.5 0 0 1-1.5-1.5z" fill="#FAF7F0"/><path d="M8.8 13.4 20 22l11.2-8.6" fill="none" stroke="#263D32" stroke-width="1.6" stroke-linejoin="round"/><circle cx="20" cy="22" r="4.4" fill="#9E303D"/><path d="M18.3 22h3.4" stroke="#FAF7F0" stroke-width="1.2" stroke-linecap="round"/></svg>`)

/** Wordmark: sans with an italic serif accent. The visible text is the brand name, so it reads correctly. */
export const wordmark = () => h('span', { class: 'wordmark' }, 'Who ', h('em', { text: 'Wrapped' }), ' This?')

/** A wax seal (decorative). */
export const seal = (cls = 'seal') => svgFrom(`<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true" focusable="false"><path d="M32 3l5 4.2 6.4-1.4 2.8 5.9 6.3 1.9-.2 6.5 4.8 4.5-3 5.8 3 5.8-4.8 4.5.2 6.5-6.3 1.9-2.8 5.9-6.4-1.4L32 61l-5-4.2-6.4 1.4-2.8-5.9-6.3-1.9.2-6.5-4.8-4.5 3-5.8-3-5.8 4.8-4.5-.2-6.5 6.3-1.9 2.8-5.9 6.4 1.4z" fill="#9E303D"/><circle cx="32" cy="32" r="17" fill="none" stroke="#FAF7F0" stroke-opacity=".55" stroke-width="1.5"/><path d="M24 30c4-5 12-5 16 0M26 36c3 3 9 3 12 0" fill="none" stroke="#FAF7F0" stroke-opacity=".8" stroke-width="2" stroke-linecap="round"/></svg>`)
