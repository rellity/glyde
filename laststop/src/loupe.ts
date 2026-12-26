// What the monocle shows: three marks on every piece. On an imitation, some of them are wrong.

import type { Pen } from 'glyde'
import { draw } from './icons'
import type { ItemId } from './items'
import { AMBER, INK, PAPER } from './look'

export interface Look { id: ItemId; fake: boolean; seed: number; /** From 0 to 5. */ skill: number }
const SPOTS = [[-62, -34], [54, -58], [8, 66], [66, 40], [-48, 58]] as const
type Mark = { x: number; y: number; kind: number; wrong: boolean }
/** Always the same for the same piece. */
export function marksOf({ fake, seed }: Look): Mark[] {
  const from = seed % SPOTS.length, wrong = fake ? 1 + seed % 2 : 0
  return [0, 1, 2].map((k) => ({ x: SPOTS[(from + k) % SPOTS.length][0], y: SPOTS[(from + k) % SPOTS.length][1], kind: (seed + k) % 3, wrong: (k + seed) % 3 < wrong }))
}
const star = (g: Pen, points: number, r: number, color: '#fff') => { const p: number[] = []; for (let i = 0; i < points * 2; i++) { const a = Math.PI * i / points - Math.PI / 2, l = i % 2 ? r * 0.45 : r; p.push(Math.cos(a) * l, Math.sin(a) * l) } g.polygon(p, color) }
/** The three marks as they should be, or not. They are 40 wide. */
export function mark(g: Pen, kind: number, wrong: boolean): void {
  if (kind === 0) { g.circle(0, 0, 17, INK); g.circle(0, 0, 14.5, AMBER); g.circle(0, 0, 12.5, '#7a4a1a'); star(g, wrong ? 6 : 5, 10, '#ffe2a0' as '#fff') }
  else if (kind === 1) { g.rect(0, 0, 44, 16, INK, { radius: 3 }); g.rect(0, 0, 41, 13, PAPER, { radius: 2 }); g.text(wrong ? 'GENUNIE' : 'GENUINE', 0, 0, { size: 8.4, color: INK, weight: 800 }) }
  else { g.rect(0, 0, 42, 18, INK, { radius: 3 }); g.rect(0, 0, 39, 15, '#c9d2d6', { radius: 2 }); for (let i = 0; i < 7; i++) g.rect(-15 + i * 5 + (wrong && i % 3 === 1 ? 1.8 : 0), 0, wrong && i === 4 ? 3 : 1.8, wrong && i === 2 ? 5 : 10, INK) }
}
/** The piece, large, and the monocle over it. The marks can only be seen through the glass. */
export function loupe(g: Pen, look: Look, x: number, y: number, time: number): void {
  const r = 40 + look.skill * 5
  g.circle(0, 0, 122, '#120d0acc'); g.circle(0, 0, 116, '#3a2d25')
  g.at({ scale: 3 }, (g) => draw(g, look.id))
  g.mask((g) => g.circle(x, y, r, '#fff'), (g) => {
    g.circle(x, y, r, '#4a3a2f')
    // Larger, around the place that is looked at.
    g.at({ x: x - x * 1.7, y: y - y * 1.7, scale: 1.7 }, (g) => {
      g.at({ scale: 3 }, (g) => draw(g, look.id))
      for (const m of marksOf(look)) g.at({ x: m.x, y: m.y }, (g) => mark(g, m.kind, m.wrong))
    })
    g.polygon([x - r, y - r * 0.2, x - r * 0.2, y - r, x + r * 0.1, y - r, x - r, y + r * 0.1], '#ffffff22')
  })
  const ring: number[] = []; for (let i = 0; i <= 40; i++) ring.push(x + Math.cos(i * 0.15708) * r, y + Math.sin(i * 0.15708) * r)
  g.line(ring, INK, { width: 9 }); g.line(ring, '#e0bb5a', { width: 5 })
  g.line([x + r * 0.7, y + r * 0.7, x + r * 0.9 + 12, y + r + 26, x + r * 0.7 + 30, y + r + 60 + Math.sin(time * 2) * 5], '#e0bb5a', { width: 2.4 })
}
