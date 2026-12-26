// The look of everybody on stage: round shapes with a dark outline.

import { mix, type ColorInput, type Pen } from 'glyde'

export type Hex = `#${string}`
export const INK = '#1b1430'

/** Darker below 0, lighter above. Dusk makes shade blue and light warm. */
export const tone = (c: ColorInput, by: number): ColorInput => (by < 0 ? mix(c, '#1c1440', -by) : mix(c, '#fff0d8', by))
const inked = (to: ColorInput, line: number) => ({ to, border: line ? INK as Hex : undefined, borderWidth: line / 2 })

/** A round shape with an outline. `line` is its width. */
export const form = (g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = tone(fill, -0.35), line = 4.5): void => g.curve(p, fill, inked(to, line))
/** The same with corners: metal, horns, claws. */
export const plate = (g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = tone(fill, -0.35), line = 4.5): void => g.polygon(p, fill, inked(to, line))
/** Light, shade or a pattern on a form: no outline. */
export const patch = (g: Pen, p: readonly number[], fill: ColorInput, to: ColorInput = fill): void => g.curve(p, fill, { to })
export const stroke = (g: Pen, p: readonly number[], fill: ColorInput, width = 2.5): void => g.line(p, fill, { width, round: true })
export const oval = (g: Pen, x: number, y: number, rx: number, ry: number, fill: ColorInput, to: ColorInput = fill, line = 0): void => g.oval(x, y, rx * 2, ry * 2, fill, inked(to, line))
