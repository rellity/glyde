// Curved shapes with a dark outline. Everybody on stage is drawn with these.

import { mix, type ColorInput, type Pen } from 'glyde'

export type Hex = `#${string}`
export const INK = '#1b1430'

/** Darker below 0, lighter above. Dusk makes shade blue and light warm. */
export const tone = (c: ColorInput, by: number): ColorInput => (by < 0 ? mix(c, '#1c1440', -by) : mix(c, '#fff0d8', by))

/** A round line through these points: x, y, x, y... */
export function curve(p: readonly number[], closed = true): number[] {
  const n = p.length / 2, out: number[] = []
  const at = (i: number, k: number) => p[(closed ? (i + n) % n : Math.max(0, Math.min(n - 1, i))) * 2 + k]
  for (let i = 0; i < (closed ? n : n - 1); i++) for (let s = 0; s < 6; s++) {
    const t = s / 6
    for (const k of [0, 1]) {
      const a = at(i - 1, k), b = at(i, k), c = at(i + 1, k), d = at(i + 2, k)
      out.push(b + (c - a) * t / 2 + (2 * a - 5 * b + 4 * c - d) * t * t / 2 + (3 * b - a - 3 * c + d) * t * t * t / 2)
    }
  }
  if (!closed) out.push(p[p.length - 2], p[p.length - 1])
  return out
}

/** A round shape with an outline. `line` is its width. */
export function form(g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = tone(fill, -0.35), line = 4.5): void {
  const c = curve(p)
  if (line) g.line(c, INK, { width: line, closed: true })
  g.polygon(c, fill, { to })
}
/** The same with corners: metal, horns, claws. */
export function plate(g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = tone(fill, -0.35), line = 4.5): void {
  if (line) g.line(p, INK, { width: line, closed: true })
  g.polygon(p, fill, { to })
}
/** Light, shade or a pattern on a form: no outline. */
export const patch = (g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = fill): void => g.polygon(curve(p), fill, { to })
export const stroke = (g: Pen, p: readonly number[], fill: ColorInput, width = 2.5): void => g.line(curve(p, false), fill, { width })
export function oval(g: Pen, x: number, y: number, rx: number, ry: number, fill: ColorInput, to: ColorInput = fill, line = 0): void {
  const p: number[] = []
  for (let i = 0; i < 24; i++) p.push(x + Math.cos(i * Math.PI / 12) * rx, y + Math.sin(i * Math.PI / 12) * ry)
  if (line) g.line(p, INK, { width: line, closed: true })
  g.polygon(p, fill, { to })
}
