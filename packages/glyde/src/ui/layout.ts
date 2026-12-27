// Widths first, then line breaks, then heights, because text height depends on
// width. Each axis goes bottom-up for content sizes and top-down for real ones.

import { faceOf } from '../font'
import { Box, Group, Input, Layer, Text, type Span, type UINode } from './node'
import { edges, type Edges, type Style } from './style'
import { breakLines, textWidths, type FontSpec } from './text'

export const DEFAULT_FONT: FontSpec = { family: 'system-ui, sans-serif', size: 16, weight: 400, line: 24, spacing: 0 }

type Axis = 0 | 1
const sizeOf = (s: Style, a: Axis) => (a === 0 ? s.width : s.height) ?? 'fit'
const direction = (n: UINode) => n.style.direction ?? 'column'
const isMain = (n: UINode, a: Axis) => direction(n) === (a === 0 ? 'row' : 'column')

function clamp(n: UINode, a: Axis, v: number): number {
  const s = n.style
  const lo = (a === 0 ? s.minWidth : s.minHeight) ?? 0
  const hi = (a === 0 ? s.maxWidth : s.maxHeight) ?? Infinity
  return Math.max(lo, Math.min(hi, v))
}

/** The interface as a whole, or one of its layers, and what it leaves free at the edges of the screen. */
let whole: UINode | null = null
let safe: Edges = [0, 0, 0, 0]
const inside = (n: UINode): Edges => {
  const p = edges(n.style.padding)
  return n === whole ? [p[0] + safe[0], p[1] + safe[1], p[2] + safe[2], p[3] + safe[3]] : p
}

const padding = (n: UINode, a: Axis) => {
  const p = inside(n)
  return a === 0 ? p[3] + p[1] : p[0] + p[2]
}

function fonts(n: UINode, from: FontSpec): void {
  const s = n.style
  if (s.font === undefined && s.size === undefined && s.weight === undefined && s.lineHeight === undefined && s.letterSpacing === undefined) n.font = from
  else {
    const size = s.size ?? from.size
    n.font = {
      ...faceOf(s.font, s.weight, from), size,
      line: Math.round(size * (s.lineHeight ?? from.line / from.size)), spacing: s.letterSpacing ?? from.spacing,
    }
  }
  if (n instanceof Text && n.spans) {
    let at = 0
    n.marks = n.spans.map((p) => {
      const { text, font, size, weight, letterSpacing, color } = typeof p === 'string' ? { text: p } as Span : p
      const f: FontSpec = { ...faceOf(font, weight, n.font), size: size ?? n.font.size, line: n.font.line, spacing: letterSpacing ?? n.font.spacing }
      return { start: at, end: (at += text.length), font: f, color }
    })
  }
  for (const c of n.items()) fonts(c, n.font)
}

/** Content size of every element, children first. */
function measureAxis(n: UINode, a: Axis): void {
  let pref = 0
  let min = 0
  if (n instanceof Text) {
    if (a === 0) {
      [pref, min] = textWidths(n.text, n.font, n.marks)
    } else {
      n.lines = breakLines(n.text, n.font, n.size[0] - padding(n, 0), n.marks)
      pref = min = n.lines.length * n.font.line
    }
  } else if (n instanceof Input) {
    pref = a === 0 ? 200 : n.font.line
    min = a === 0 ? 40 : pref
  } else {
    const items = n.items()
    const main = isMain(n, a)
    for (const c of items) {
      measureAxis(c, a)
      pref = main ? pref + c.pref[a] : Math.max(pref, c.pref[a])
      min = main ? min + c.min[a] : Math.max(min, c.min[a])
    }
    if (main && items.length) {
      const gaps = (n.style.gap ?? 0) * (items.length - 1)
      pref += gaps
      min += gaps
    }
  }
  pref += padding(n, a)
  min += padding(n, a)
  if (a === 1 && n.style.scroll) min = 0
  const fixed = sizeOf(n.style, a)
  if (typeof fixed === 'number') pref = min = fixed
  n.pref[a] = clamp(n, a, pref)
  n.min[a] = clamp(n, a, min)
}

/** Give children their size inside `n`, whose own size is known. */
function sizeAxis(n: UINode, a: Axis): void {
  if (!(n instanceof Box)) return
  const items = n.items()
  const inner = Math.max(0, n.size[a] - padding(n, a))
  // A scroll area gives its children all the height they want.
  const endless = a === 1 && n.style.scroll === true
  const percent = (c: UINode) => {
    const s = sizeOf(c.style, a)
    return typeof s === 'string' && s.endsWith('%') ? clamp(c, a, inner * parseFloat(s) / 100) : null
  }

  if (isMain(n, a)) {
    let free = inner - (n.style.gap ?? 0) * Math.max(0, items.length - 1)
    for (const c of items) free -= (c.size[a] = percent(c) ?? c.pref[a])
    if (free > 0) {
      // Growing children share the space so that they end up equal, within their limits.
      let growing = items.filter((c) => sizeOf(c.style, a) === 'grow')
      let space = free + growing.reduce((sum, c) => sum + c.size[a], 0)
      for (;;) {
        const share = space / growing.length
        const stuck = growing.filter((c) => c.pref[a] > share || clamp(c, a, share) < share)
        if (!stuck.length) {
          for (const c of growing) c.size[a] = share
          break
        }
        // Settle the ones that cannot take an equal share, then split what is left.
        for (const c of stuck) space -= (c.size[a] = Math.max(c.pref[a], clamp(c, a, share)))
        growing = growing.filter((c) => !stuck.includes(c))
        if (!growing.length) break
      }
    } else if (free < 0 && !endless) {
      const room = items.reduce((sum, c) => sum + Math.max(0, c.size[a] - c.min[a]), 0)
      const ratio = room > 0 ? Math.min(1, -free / room) : 0
      for (const c of items) c.size[a] -= Math.max(0, c.size[a] - c.min[a]) * ratio
    }
  } else {
    for (const c of items) {
      const s = sizeOf(c.style, a)
      const fills = s === 'grow' || (s === 'fit' && n.style.align === 'stretch' && direction(n) !== 'stack')
      c.size[a] = percent(c) ?? (typeof s === 'number' ? c.pref[a]
        : fills ? Math.max(c.min[a], clamp(c, a, inner)) : Math.max(c.min[a], Math.min(c.pref[a], endless ? Infinity : inner)))
    }
  }
  for (const c of items) sizeAxis(c, a)
}

const shift = (how: string | undefined, free: number) => (how === 'center' ? free / 2 : how === 'end' ? free : 0)

function position(n: UINode): void {
  if (!(n instanceof Box)) return
  const items = n.items()
  const [top, right, bottom, left] = inside(n)
  // Children of a scroll area are placed in its own document, which starts at 0.
  const at: [number, number] = n.style.scroll ? [left, top] : [n.pos[0] + left, n.pos[1] + top]
  const inner = [n.size[0] - left - right, n.size[1] - top - bottom]
  const dir = direction(n)
  if (dir === 'stack') {
    for (const c of items) {
      const place = c.style.place ?? 'top-left'
      const fx = place.includes('left') ? 0 : place.includes('right') ? 1 : 0.5
      const fy = place.includes('top') ? 0 : place.includes('bottom') ? 1 : 0.5
      c.pos = [at[0] + (inner[0] - c.size[0]) * fx, at[1] + (inner[1] - c.size[1]) * fy]
    }
    n.content = Math.max(0, ...items.map((c) => c.size[1])) + top + bottom
  } else {
    const m: Axis = dir === 'row' ? 0 : 1
    const x: Axis = m === 0 ? 1 : 0
    const gap = n.style.gap ?? 0
    const used = items.reduce((sum, c) => sum + c.size[m], 0) + gap * Math.max(0, items.length - 1)
    const free = Math.max(0, inner[m] - used)
    const between = n.style.justify === 'between' && items.length > 1 ? free / (items.length - 1) : 0
    let p = at[m] + shift(n.style.justify, free)
    for (const c of items) {
      c.pos[m] = p
      c.pos[x] = at[x] + shift(n.style.align, inner[x] - c.size[x])
      p += c.size[m] + gap + between
    }
    n.content = (m === 1 ? used : Math.max(0, ...items.map((c) => c.size[1]))) + top + bottom
  }
  n.scrollY = n.style.scroll ? Math.max(0, Math.min(n.scrollY, n.content - n.size[1])) : 0
  for (const c of items) position(c)
  n.arrange()
}

/** Everything that lies over the rest, in the order in which it is drawn. */
function layersIn(n: UINode, out: Layer[] = []): Layer[] {
  for (const c of n.children) {
    if (c instanceof Layer) out.push(c)
    layersIn(c, out)
  }
  return out
}

/** `free` is what a hole for the camera takes from each edge. */
export function layout(root: UINode, width: number, height: number, free: Edges = [0, 0, 0, 0]): void {
  safe = free
  root.layers = []
  fill(root, DEFAULT_FONT, width, height)
  const layers = layersIn(root)
  for (const l of layers) {
    let from = l.parent!
    while (from instanceof Group) from = from.parent!
    fill(l, from.font, width, height)
  }
  root.layers = layers
}

function fill(root: UINode, font: FontSpec, width: number, height: number): void {
  whole = root
  fonts(root, font)
  measureAxis(root, 0)
  root.size[0] = width
  sizeAxis(root, 0)
  measureAxis(root, 1)
  root.size[1] = height
  sizeAxis(root, 1)
  root.pos = [0, 0]
  position(root)
}
