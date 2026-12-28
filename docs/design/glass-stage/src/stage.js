import { art } from './art.js'
// Stage colours: green wall, near-black floor, amber instruments. Unpicked instruments fall back into the wall.
export const COLORS = { Wall: '#2f9f70', BeamC: '#55bb8d', FloorC: '#14201a', Ink: '#ffffff' }
const LIT = { ink: '#14201a', a: '#f2a63a', w: '#fbfaf4', c: '#e3bf4b', line: '#8d8a7c' }
const DIM = { ink: '#1f7450', a: '#24825a', w: '#278a60', c: '#24825a', line: '#1f7450' }
export const ORDER = ['Keys/Synth', 'Bass', 'Vocals', 'Drums', 'Guitar']
export const ART = ORDER.map(k => art[k])
const tint = (svg, set) => svg.replace(/var\(--c-(\w+)\)/g, (_, k) => set[k])
export const paint = (kind, items, [x, y, w, h], W, H) => 'data:image/svg+xml,' + encodeURIComponent(
  `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="${x} ${y} ${w} ${h}" preserveAspectRatio="none">${items.map(i => `<g transform="translate(${i.x} ${i.y}) scale(${i.u})">${tint(i.svg, kind === 'lit' ? LIT : DIM)}</g>`).join('')}</svg>`)
// Used only where WebGL is missing
export const still = i => { const [x, y, w, h] = ART[i].vb; return paint('lit', [{ svg: ART[i].svg, x: 0, y: 0, u: 1 }], [x, y, w, h], w, h) }
