// Styles are plain typed objects that merge left to right. There are no
// selectors and no cascade. Only text properties pass down to children.

import { channels, color, rgb, type Color, type ColorInput } from '../core/color'
import type { Font } from '../font'
import type { Sheet } from '../gpu/sheet'
import { Shader } from '../gpu/shader'

/** Pixels, `fit` to the content, `grow` into free space, or a share of the parent. */
export type Size = number | 'fit' | 'grow' | `${number}%`
export type Padding = number | [vertical: number, horizontal: number] | [top: number, right: number, bottom: number, left: number]
export type Place = 'top-left' | 'top' | 'top-right' | 'left' | 'center' | 'right' | 'bottom-left' | 'bottom' | 'bottom-right'

/** 0 degrees runs left to right, 90 runs top to bottom. */
export interface Gradient { angle: number; from: Color; to: Color }
export const gradient = (angle: number, from: ColorInput, to: ColorInput): Gradient => ({ angle, from: color(from), to: color(to) })
export interface SliceOptions {
  /** How large its pixels are drawn. */
  scale?: number
  frame?: number
  tint?: ColorInput
}
/** A picture whose corners keep their size. Its edges stretch along the box, and its middle fills the rest. */
export class Slice {
  readonly edges: readonly [top: number, right: number, bottom: number, left: number]
  readonly scale: number
  readonly frame: number
  readonly tint: ColorInput
  constructor(readonly sheet: Sheet, edge: Padding, { scale = 1, frame = 0, tint = '#fff' }: SliceOptions = {}) {
    this.edges = edges(edge)
    this.scale = scale; this.frame = frame; this.tint = tint
  }
}
/** Fills a box with a picture of a frame or panel. `edge` is how much of each side belongs to the border, in pixels of the picture. */
export const slice = (sheet: Sheet, edge: Padding, options?: SliceOptions): Slice => new Slice(sheet, edge, options)
export type Fill = ColorInput | Gradient | Shader | Slice

export interface TextStyle {
  /** A family as in CSS, or a Font from a file. */
  font?: string | Font
  size?: number
  weight?: number
  /** Multiple of `size`. */
  lineHeight?: number
  letterSpacing?: number
  color?: ColorInput
}

export interface BaseStyle extends TextStyle {
  // Layout
  direction?: 'row' | 'column' | 'stack'
  width?: Size
  height?: Size
  minWidth?: number
  maxWidth?: number
  minHeight?: number
  maxHeight?: number
  padding?: Padding
  gap?: number
  /** Across the direction. */
  align?: 'start' | 'center' | 'end' | 'stretch'
  /** Along the direction. */
  justify?: 'start' | 'center' | 'end' | 'between'
  /** Position inside a parent whose direction is `stack`. */
  place?: Place
  /** Scroll vertically when the content is too tall. */
  scroll?: boolean
  textAlign?: 'left' | 'center' | 'right'

  // Paint
  fill?: Fill
  radius?: number
  border?: { width: number; color: ColorInput }
  shadow?: { x?: number; y?: number; blur?: number; color: ColorInput }
  opacity?: number
}

export interface Style extends BaseStyle {
  hover?: BaseStyle
  press?: BaseStyle
  focus?: BaseStyle
  disabled?: BaseStyle
  /** Seconds that paint changes take. */
  transition?: number
}

export type StyleInput = Style | readonly StyleInput[] | false | null | undefined

const STATES = ['focus', 'hover', 'press', 'disabled'] as const
export type StateName = (typeof STATES)[number]

/** Merge styles. Later ones win, and states merge with states. */
export function style(...parts: StyleInput[]): Style {
  const out: Style = {}
  for (const part of parts) {
    if (!part) continue
    const s = Array.isArray(part) ? style(...part) : part as Style
    for (const key in s) {
      const k = key as keyof Style
      const v = s[k]
      if (v === undefined) continue
      ;(out as any)[k] = (STATES as readonly string[]).includes(k) ? { ...(out as any)[k], ...(v as object) } : v
    }
  }
  return out
}

/** The style with the active states applied: focus, then hover, press and disabled. */
export function applyStates(s: Style, active: ReadonlySet<StateName>): Style {
  let out = s
  for (const name of STATES) if (active.has(name) && s[name]) out = { ...out, ...s[name] }
  return out
}

const PAINT = new Set(['fill', 'radius', 'border', 'shadow', 'opacity', 'color', 'transition', ...STATES])

/** Would going from `a` to `b` move anything? */
export function layoutDiffers(a: Style, b: Style): boolean {
  for (const key of new Set([...Object.keys(a), ...Object.keys(b)])) {
    const k = key as keyof Style
    if (!PAINT.has(k) && !Object.is(a[k], b[k]) && JSON.stringify(a[k]) !== JSON.stringify(b[k])) return true
  }
  return false
}

/** Top, right, bottom and left. */
export type Edges = readonly [top: number, right: number, bottom: number, left: number]
export function edges(p: Padding = 0): [top: number, right: number, bottom: number, left: number] {
  if (typeof p === 'number') return [p, p, p, p]
  return p.length === 2 ? [p[0], p[1], p[0], p[1]] : p
}

// --------------------------------------------------------------- transitions
//
// The animatable part of a style as a flat list of numbers. Colors are
// premultiplied, so fading in from nothing does not pass through black. Slots:
// 0 fill from, 1 fill to, 2 border, 3 shadow, 4 text.

export const P = { angle: 20, radius: 21, borderWidth: 22, opacity: 23, shadowX: 24, shadowY: 25, shadowBlur: 26, length: 27 }

export function paintValues(s: Style): Float64Array {
  const out = new Float64Array(P.length)
  const put = (slot: number, c: ColorInput | undefined) => {
    if (c === undefined) return
    const [r, g, b, a] = channels(color(c))
    out.set([r * a, g * a, b * a, a], slot * 4)
  }
  const { fill, border, shadow } = s
  if (fill instanceof Shader) { put(0, '#fff'); put(1, '#fff') }
  else if (fill instanceof Slice) { put(0, fill.tint); put(1, fill.tint) }
  else if (typeof fill === 'object') { put(0, fill.from); put(1, fill.to); out[P.angle] = fill.angle }
  else { put(0, fill); put(1, fill) }
  put(2, border?.color)
  put(3, shadow?.color)
  put(4, s.color)
  out[P.radius] = s.radius ?? 0
  out[P.borderWidth] = border?.width ?? 0
  out[P.opacity] = s.opacity ?? 1
  out[P.shadowX] = shadow?.x ?? 0
  out[P.shadowY] = shadow?.y ?? 0
  out[P.shadowBlur] = shadow?.blur ?? 0
  return out
}

/** Color number `slot` of a paint list, with its alpha multiplied by `opacity`. */
export function paintColor(v: Float64Array, slot: 0 | 1 | 2 | 3 | 4, opacity = 1): Color {
  const at = slot * 4
  const a = v[at + 3]
  return a <= 0 ? 0 : rgb(v[at] / a, v[at + 1] / a, v[at + 2] / a, a * opacity)
}
